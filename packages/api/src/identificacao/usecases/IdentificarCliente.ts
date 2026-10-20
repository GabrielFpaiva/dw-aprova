// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LimiteDeIdentificacao } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { DesafioDeIdentificacao } from '@identificacao/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
import { AceiteSchema, versaoAceitaNaEntrada } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository } from '@identificacao/repositories'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { type EntregaDoCodigo, entregarCodigo, prepararEnvioDoCodigo } from './enviarCodigoDoDesafio'

export const IdentificarClienteInputSchema = z.object({
	cpf: CPFSchema,
	/** Aceito para o app de antes não quebrar; quem usa é o `VerificarCodigo`, onde o cliente nasce. */
	codigoCorretor: z.string().min(1).max(16).optional(),
	/**
	 * O aceite da 03 · Consentimento. Opcional no schema de propósito: a ausência é a mesma recusa da versão velha
	 * (`TERMOS_DESATUALIZADOS`, 422), e não um 400 `ENTRADA_INVALIDA` que o app não saberia tratar.
	 */
	aceite: AceiteSchema.optional(),
})

export const IdentificarClienteOutputSchema = z.discriminatedUnion('situacao', [
	z.object({ situacao: z.literal('CODIGO_ENVIADO'), desafioId: z.string(), destino: z.string() }),
	z.object({ situacao: z.literal('INFORME_CONTATO'), desafioId: z.string() }),
	z.object({ situacao: z.literal('FALE_COM_A_DW') }),
])

/**
 * A porta do app (task 29, frente 1): o CPF entra, e **nenhum token sai**. Antes, saber o CPF de alguém bastava
 * para ler a jornada dessa pessoa.
 *
 * - CPF com e-mail no cadastro: o código vai para **esse** e-mail, nunca para um que o chamador escolha.
 * - CPF cadastrado sem e-mail: "fale com a DW" (decisão de 15/10). O corretor cadastra o e-mail no Hub.
 * - CPF desconhecido: o app pede um e-mail (`InformarContato`). O cliente só nasce na verificação.
 *
 * O `situacao` revela a quem digita o CPF se ele tem cadastro, e isso não tem como evitar: o desconhecido segue
 * outro caminho. É o mesmo vazamento que a spec da 52 aceitou no destino mascarado.
 *
 * O aceite dos termos (task 29, frente 3) vem antes de tudo: sem ele, ou com outra versão que não a vigente, a
 * resposta é `TERMOS_DESATUALIZADOS` e nada se grava nem se conta no limite. O desafio guarda a versão aceita, e o
 * `VerificarCodigo` a copia para o cliente. O `FALE_COM_A_DW` não abre desafio: o aceite dele fica só no evento.
 *
 * Os limites: os 5 por CPF por hora da camada 2 (`LimiteDeIdentificacao`) antes de tocar o banco, e os 3 envios
 * por CPF por hora antes de mandar e-mail.
 *
 * Auditoria: o `Handler` exige um evento por execução de usecase `registra`, então os três caminhos deixam um.
 * Só o que mandou código tem `clienteId` no evento; nos outros dois ele é nulo. O CPF nunca entra. O autor é o
 * sistema (`semPosse`): sem o código, quem digitou o CPF não é o cliente.
 */
@injectable()
export class IdentificarCliente extends Handler<
	typeof IdentificarClienteInputSchema,
	typeof IdentificarClienteOutputSchema
> {
	readonly name = 'identificar_cliente'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = IdentificarClienteInputSchema
	readonly outputSchema = IdentificarClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly desafios: DesafioRepository,
		private readonly envio: EnvioDeCodigo,
		private readonly limite: LimiteDeIdentificacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const termosVersao = input.aceite?.versao
		if (!versaoAceitaNaEntrada(termosVersao)) throw new BaseError<ApplicationErrors>('TERMOS_DESATUALIZADOS')
		if (this.limite.tentativa(input.cpf) === 'excesso')
			throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
		const agora = new Date()
		const { resposta, entrega } = await this.withTransaction(
			ctx,
			async (
				tx,
			): Promise<{
				resposta: z.infer<typeof IdentificarClienteOutputSchema>
				entrega?: EntregaDoCodigo
			}> => {
				const existente = await this.clientes.findByCpf(input.cpf, tx)
				if (existente && !existente.email) {
					await this.auditar(tx, ctx, {
						entidade: 'cliente',
						entidadeId: existente.id.value,
						clienteId: null,
						dados: { situacao: 'FALE_COM_A_DW', termosVersao },
					})
					return { resposta: { situacao: 'FALE_COM_A_DW' as const } }
				}

				const desafio = DesafioDeIdentificacao.abrir({
					cpf: input.cpf,
					clienteId: existente?.id.value ?? null,
					destino: existente?.email ?? null,
					agora,
					termosVersao,
				})
				if (!existente) {
					await this.desafios.save(desafio, tx)
					await this.auditar(tx, ctx, {
						entidade: 'desafio_de_identificacao',
						entidadeId: desafio.id.value,
						clienteId: null,
						dados: {
							situacao: 'INFORME_CONTATO',
							desafioId: desafio.id.value,
							canal: desafio.canal,
							termosVersao,
						},
					})
					return { resposta: { situacao: 'INFORME_CONTATO' as const, desafioId: desafio.id.value } }
				}

				const preparado = await prepararEnvioDoCodigo(desafio, this.desafios, agora, tx)
				await this.auditar(tx, ctx, {
					entidade: 'cliente',
					entidadeId: existente.id.value,
					clienteId: existente.id.value,
					// o evento entra no histórico do cliente, mas quem pediu o código ainda não provou ser ele
					semPosse: true,
					dados: {
						situacao: 'CODIGO_ENVIADO',
						desafioId: desafio.id.value,
						canal: desafio.canal,
						termosVersao,
					},
				})
				return preparado
			},
		)
		// depois do commit: o provedor não segura a transação, e o código entregue é um código gravado
		if (entrega) await entregarCodigo(this.envio, entrega)
		return resposta
	}
}
