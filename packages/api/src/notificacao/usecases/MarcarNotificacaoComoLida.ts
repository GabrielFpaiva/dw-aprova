import type { ApplicationErrors } from '@notificacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NotificacaoRepository } from '@notificacao/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const MarcarNotificacaoComoLidaInputSchema = z.object({ id: z.uuid() })
export const MarcarNotificacaoComoLidaOutputSchema = z.object({ id: z.string(), lida: z.literal(true) })

/**
 * O clique numa notificação da `G02`. A primeira leitura é a que vale; repetir é pedido que
 * aconteceu e fica na auditoria com `retomada: true`, pelo precedente de `iniciar_anexo`.
 */
@injectable()
export class MarcarNotificacaoComoLida extends Handler<
	typeof MarcarNotificacaoComoLidaInputSchema,
	typeof MarcarNotificacaoComoLidaOutputSchema
> {
	readonly name = 'marcar_notificacao_como_lida'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = MarcarNotificacaoComoLidaInputSchema
	readonly outputSchema = MarcarNotificacaoComoLidaOutputSchema

	constructor(private readonly notificacoes: NotificacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const destinatarioId = ctx.usuario!.id
		return this.withTransaction(ctx, async tx => {
			const atual = await this.notificacoes.lidaEm(input.id, destinatarioId, tx)
			if (!atual) throw new BaseError<ApplicationErrors>('NOTIFICACAO_NAO_ENCONTRADA', { id: input.id })

			const retomada = atual.lidaEm !== null
			if (!retomada) await this.notificacoes.marcarLida(input.id, destinatarioId, tx)

			await this.auditar(tx, ctx, {
				entidade: 'notificacao',
				entidadeId: input.id,
				clienteId: null,
				dados: { retomada },
			})
			return { id: input.id, lida: true as const }
		})
	}
}
