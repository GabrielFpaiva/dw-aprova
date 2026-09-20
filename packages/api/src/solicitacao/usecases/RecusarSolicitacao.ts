// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoSolicitacao } from '@solicitacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarSolicitacao, devolverUnidadeNova } from './AprovarSolicitacao'

export const RecusarSolicitacaoInputSchema = z.object({
	id: z.uuid(),
	/** Obrigatório: fila de recusas sem motivo é lista que ninguém explica depois. */
	motivo: z.string().trim().min(1).max(500),
})
export const RecusarSolicitacaoOutputSchema = z.object({ estado: z.enum(EstadoSolicitacao) })

/** A negociação não muda; o que muda é a unidade nova voltar ao estoque. */
@injectable()
export class RecusarSolicitacao extends Handler<
	typeof RecusarSolicitacaoInputSchema,
	typeof RecusarSolicitacaoOutputSchema
> {
	readonly name = 'recusar_solicitacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = RecusarSolicitacaoInputSchema
	readonly outputSchema = RecusarSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly unidades: UnidadeRepository,
		/** Só para achar o cliente do evento: a solicitação guarda a negociação, não o cliente. */
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const solicitacao = await carregarSolicitacao(this.solicitacoes, input.id, transaction)

			solicitacao.recusar(usuario.id, input.motivo)
			await devolverUnidadeNova(this.unidades, solicitacao, usuario.id, transaction)
			await this.solicitacoes.save(solicitacao, transaction)

			const negociacao = await this.negociacoes.findById(solicitacao.negociacaoId.value, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'solicitacao',
				entidadeId: solicitacao.id.value,
				clienteId: negociacao?.clienteId.value ?? null,
				dados: { tipo: solicitacao.tipo, estado: solicitacao.estado, motivo: input.motivo },
			})

			return { estado: solicitacao.estado }
		})
	}
}
