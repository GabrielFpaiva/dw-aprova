import type { ApplicationErrors } from '@dispositivo/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DispositivoRepository } from '@dispositivo/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RemoverDispositivoInputSchema = z.object({ token: z.string().min(1).max(4096) })

export const RemoverDispositivoOutputSchema = z.object({ removido: z.literal(true) })

/**
 * O app diz que aquele aparelho não é mais daquele cliente — sair da conta, trocar de
 * pessoa, desligar a notificação.
 *
 * Apaga a linha em vez de marcar. Token revogado não entrega nada, e manter o par
 * cliente-aparelho depois do logout é dado pessoal sem finalidade. O rastro de que houve
 * remoção fica na auditoria, que é append-only.
 *
 * Remover token de outra pessoa responde `DISPOSITIVO_NAO_ENCONTRADO`, e não 403, pelo mesmo
 * motivo do interesse: 403 confirmaria que aquele token existe.
 */
@injectable()
export class RemoverDispositivo extends Handler<
	typeof RemoverDispositivoInputSchema,
	typeof RemoverDispositivoOutputSchema
> {
	readonly name = 'remover_dispositivo'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = RemoverDispositivoInputSchema
	readonly outputSchema = RemoverDispositivoOutputSchema

	constructor(private readonly dispositivos: DispositivoRepository) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			if (!ctx.clienteId) {
				throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
			}

			const removido = await this.dispositivos.remover(ctx.clienteId, input.token, tx)
			if (!removido) {
				throw new BaseError<ApplicationErrors>('DISPOSITIVO_NAO_ENCONTRADO')
			}

			await this.auditar(tx, ctx, {
				entidade: 'dispositivo',
				entidadeId: ctx.clienteId,
				clienteId: ctx.clienteId,
				dados: { plataforma: removido.plataforma },
			})

			return { removido: true as const }
		})
	}
}
