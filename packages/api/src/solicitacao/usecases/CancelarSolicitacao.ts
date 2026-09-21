// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarSolicitacao, devolverUnidadeNova } from './AprovarSolicitacao'

export const CancelarSolicitacaoInputSchema = z.object({ id: z.uuid() })
export const CancelarSolicitacaoOutputSchema = z.object({ estado: z.enum(EstadoSolicitacao) })

/**
 * A desistência do próprio solicitante, sem passar pelo administrador.
 *
 * É a saída que impede a solicitação esquecida de prender apartamento até alguém notar —
 * enquanto não existir a expiração automática, que depende de `pg_cron`.
 */
@injectable()
export class CancelarSolicitacao extends Handler<
	typeof CancelarSolicitacaoInputSchema,
	typeof CancelarSolicitacaoOutputSchema
> {
	readonly name = 'cancelar_solicitacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = CancelarSolicitacaoInputSchema
	readonly outputSchema = CancelarSolicitacaoOutputSchema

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

			/**
			 * 404, e não 403, pelo mesmo motivo dos outros agregados: 403 confirmaria a
			 * existência daquele id para quem não devia enxergá-lo.
			 */
			if (solicitacao.solicitanteId.value !== usuario.id) {
				throw new BaseError<ApplicationErrors>('SOLICITACAO_NAO_ENCONTRADA', { id: input.id })
			}

			solicitacao.cancelar(usuario.id)
			await devolverUnidadeNova(this.unidades, solicitacao, usuario.id, transaction)
			await this.solicitacoes.save(solicitacao, transaction)

			const negociacao = await this.negociacoes.findById(solicitacao.negociacaoId.value, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'solicitacao',
				entidadeId: solicitacao.id.value,
				clienteId: negociacao?.clienteId.value ?? null,
				dados: { tipo: solicitacao.tipo, estado: solicitacao.estado },
			})

			return { estado: solicitacao.estado }
		})
	}
}
