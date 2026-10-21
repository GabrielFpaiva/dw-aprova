// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NotificacaoRepository } from '@notificacao/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { TIPOS_NOTIFICACAO } from '@shared/notificacao'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const MarcarTodasComoLidasInputSchema = z.object({
	/**
	 * Só estes tipos: o "Marcar estas como lidas" da G02 com filtro (filtros de 20/10). Vazio é erro, nunca
	 * "todas": é a interseção de filtros que não deixou tipo nenhum.
	 */
	tipos: z.array(z.enum(TIPOS_NOTIFICACAO)).min(1).optional(),
})
export const MarcarTodasComoLidasOutputSchema = z.object({ quantidade: z.number() })

/** O "Marcar todas como lidas" da `G02`: um evento de auditoria por clique, não um por notificação. */
@injectable()
export class MarcarTodasComoLidas extends Handler<
	typeof MarcarTodasComoLidasInputSchema,
	typeof MarcarTodasComoLidasOutputSchema
> {
	readonly name = 'marcar_todas_como_lidas'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = MarcarTodasComoLidasInputSchema
	readonly outputSchema = MarcarTodasComoLidasOutputSchema

	constructor(private readonly notificacoes: NotificacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const destinatarioId = ctx.usuario!.id
		return this.withTransaction(ctx, async tx => {
			const quantidade = await this.notificacoes.marcarTodasLidas(destinatarioId, { tipos: input.tipos }, tx)
			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: destinatarioId,
				clienteId: null,
				dados: input.tipos ? { quantidade, tipos: input.tipos } : { quantidade },
			})
			return { quantidade }
		})
	}
}
