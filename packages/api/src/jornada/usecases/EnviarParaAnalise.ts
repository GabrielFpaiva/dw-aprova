// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { primeiraLevaDoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { telaNoApp } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { reavaliarPreAnalise, trocaNaTrilha } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EnviarParaAnaliseInputSchema = z.object({})
export const EnviarParaAnaliseOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * O "Mandar para a análise" da 05F (task 29, frente 4). Confere os contracheques pela contagem da jornada e o
 * comprovante pela primeira leva do app (`primeiraLevaDoApp`, a régua de `exigencias`). Repetido em `EM_ANALISE`
 * (toque duplo, recarga) devolve o estado sem erro (Review Focus 5) e audita a repetição.
 *
 * Travas: o cliente (`FOR NO KEY UPDATE`) e depois a jornada, na ordem do `InformarRenda` e da revisão (J2): a renda
 * lida aqui é a de agora, e a troca de renda de outra aba espera.
 *
 * A transição para `EM_ANALISE` cria (ou reavalia) a pré-análise do correspondente na mesma transação (task 106.5,
 * E-4), antes do `auditar`, e a troca vai aos `dados` (E-12). A escolha roda aqui, no contexto do cliente, pela função
 * (E-5), e trava `usuario` antes da `pre_analise` (E-9). Sem ninguém disponível, a pré-análise fica órfã e o envio
 * segue (E-3b). A repetição não reavalia.
 */
@injectable()
export class EnviarParaAnalise extends Handler<
	typeof EnviarParaAnaliseInputSchema,
	typeof EnviarParaAnaliseOutputSchema
> {
	readonly name = 'enviar_para_analise'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EnviarParaAnaliseInputSchema
	readonly outputSchema = EnviarParaAnaliseOutputSchema

	constructor(
		private readonly jornadas: JornadaRepository,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly processosCaixa: ProcessoCaixaRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
		private readonly provaDeVida: ProvaDeVidaProvider,
	) {
		super()
	}

	protected handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			await this.clientes.travarSemChave(clienteId, tx)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			// o cliente nas duas saídas: a renda do envio e o contato da tela (task 119, D-2)
			const cliente = await this.clientes.findById(clienteId, tx)
			const contato = { nome: cliente?.nome ?? null, telefone: cliente?.telefone ?? null }
			const repetida = jornada.estado === EstadoJornada.EM_ANALISE
			if (repetida) {
				await this.auditar(tx, ctx, {
					entidade: 'jornada',
					entidadeId: jornada.id.value,
					clienteId,
					dados: { repetida },
				})
				return {
					estado: jornada.estado,
					telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, contato),
				}
			}
			const renda = cliente?.renda?.tipo ?? null
			const leva = primeiraLevaDoApp(await this.documentos.findDoCliente(clienteId, tx), renda)
			jornada.enviarParaAnalise(renda, leva.comprovanteEnviado, leva.rendaCompleta)
			await this.jornadas.save(jornada, tx)
			const troca = await reavaliarPreAnalise(
				{
					documentos: this.documentos,
					negociacoes: this.negociacoes,
					processosCaixa: this.processosCaixa,
					jornadas: this.jornadas,
					preAnalises: this.preAnalises,
					usuarios: this.usuarios,
					processosDoCorrespondente: this.processosDoCorrespondente,
				},
				clienteId,
				tx,
			)
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId,
				dados: { repetida, preAnalise: trocaNaTrilha(troca) },
			})
			return { estado: jornada.estado, telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, contato) }
		})
	}
}
