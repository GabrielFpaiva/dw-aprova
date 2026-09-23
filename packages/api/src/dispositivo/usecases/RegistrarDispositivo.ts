// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DispositivoRepository } from '@dispositivo/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RegistrarDispositivoInputSchema = z.object({
	token: z.string().min(1).max(4096),
	plataforma: z.enum(['ANDROID', 'IOS', 'WEB']),
})

export const RegistrarDispositivoOutputSchema = z.object({ registrado: z.literal(true) })

/**
 * O app diz onde o cliente recebe push.
 *
 * **O cliente vem do token curto, nunca do corpo.** Aceitar `clienteId` do chamador deixaria
 * qualquer um apontar o próprio aparelho para a conta de outra pessoa e passar a receber os
 * avisos dela — pelo mesmo caminho que o handoff de cliente e lead já apontou como buraco
 * aberto no onboarding. Aqui o dado é de visita, mas a natureza do furo é a mesma.
 *
 * Registrar duas vezes o mesmo token é esperado: o FCM rotaciona, e o app manda no início de
 * cada sessão. A segunda vez reaponta o aparelho e carimba `visto_em`, sem criar linha nova.
 */
@injectable()
export class RegistrarDispositivo extends Handler<
	typeof RegistrarDispositivoInputSchema,
	typeof RegistrarDispositivoOutputSchema
> {
	readonly name = 'registrar_dispositivo'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = RegistrarDispositivoInputSchema
	readonly outputSchema = RegistrarDispositivoOutputSchema

	constructor(private readonly dispositivos: DispositivoRepository) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			if (!ctx.clienteId) {
				throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
			}

			const reaproveitado = await this.dispositivos.registrar(
				ctx.clienteId,
				input.token,
				input.plataforma,
				tx,
			)

			/** O token do aparelho não entra no dado auditado: é credencial de entrega. */
			await this.auditar(tx, ctx, {
				entidade: 'dispositivo',
				entidadeId: ctx.clienteId,
				clienteId: ctx.clienteId,
				dados: { plataforma: input.plataforma, reaproveitado },
			})

			return { registrado: true as const }
		})
	}
}
