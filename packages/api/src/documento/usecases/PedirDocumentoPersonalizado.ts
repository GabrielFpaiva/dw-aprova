// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { DocumentoPersonalizado } from '@documento/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoPersonalizadoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { DescricaoDaVagaSchema, NomeDaVagaSchema, negociacaoParaVaga } from './vagaPersonalizada'

export const PedirDocumentoPersonalizadoInputSchema = z.object({
	negociacaoId: z.uuid(),
	nome: NomeDaVagaSchema,
	descricao: DescricaoDaVagaSchema,
})
export const PedirDocumentoPersonalizadoOutputSchema = z.object({ id: z.string() })

/**
 * "Pedir documento" (task 89, reunião de 08/10): o corretor, o correspondente ou o Gerente abre, numa
 * negociação viva, a vaga de um documento fora da lista padrão, com nome e descrição. Sem arquivo, ela
 * fica pendente na lista de documentos do cliente (B09, C02) e na fila do corretor até alguém anexar
 * (`IniciarAnexoPersonalizado`). Não conta em leva nenhuma: o envio ao banco não espera por ela.
 *
 * O evento não leva o nome nem a descrição (texto livre pode trazer dado pessoal): a regra do aviso lê
 * a vaga pelo id.
 */
@injectable()
export class PedirDocumentoPersonalizado extends Handler<
	typeof PedirDocumentoPersonalizadoInputSchema,
	typeof PedirDocumentoPersonalizadoOutputSchema
> {
	readonly name = 'pedir_documento_personalizado'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = PedirDocumentoPersonalizadoInputSchema
	readonly outputSchema = PedirDocumentoPersonalizadoOutputSchema

	constructor(
		private readonly vagas: DocumentoPersonalizadoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const negociacao = await negociacaoParaVaga(
				this.negociacoes,
				this.clientes,
				input.negociacaoId,
				usuario,
				transaction,
			)
			const vaga = DocumentoPersonalizado.criar({
				clienteId: negociacao.clienteId.value,
				negociacaoId: negociacao.id.value,
				nome: input.nome,
				descricao: input.descricao,
				criadoPor: usuario.id,
			})
			await this.vagas.insert(vaga, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'documento_personalizado',
				entidadeId: vaga.id.value,
				clienteId: vaga.clienteId.value,
				dados: { negociacaoId: negociacao.id.value },
			})
			return { id: vaga.id.value }
		})
	}
}
