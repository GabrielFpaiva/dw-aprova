import { chaveDoDesde } from '@rotina/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { SinalOutputSchema, sinalizarUmaVez } from './sinalizar'

export const SinalizarProcessoParadoInputSchema = z.object({
	processoId: z.uuid(),
	clienteId: z.uuid(),
	desde: z.coerce.date(),
	dias: z.number().int().positive(),
})

/**
 * Registra que o processo está parado desde `desde`. A notificação sai do evento, pela regra
 * `sinalizar_processo_parado` — o mesmo caminho das outras ações que avisam alguém.
 */
@injectable()
export class SinalizarProcessoParado extends Handler<
	typeof SinalizarProcessoParadoInputSchema,
	typeof SinalOutputSchema
> {
	readonly name = 'sinalizar_processo_parado'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = SinalizarProcessoParadoInputSchema
	readonly outputSchema = SinalOutputSchema

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return sinalizarUmaVez(() =>
			this.withTransaction(ctx, tx =>
				this.auditar(tx, ctx, {
					entidade: 'processo_caixa',
					entidadeId: input.processoId,
					clienteId: input.clienteId,
					dados: { desde: chaveDoDesde(input.desde), dias: input.dias },
				}),
			),
		)
	}
}
