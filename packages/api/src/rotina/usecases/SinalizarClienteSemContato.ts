import { chaveDoDesde } from '@rotina/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { SinalOutputSchema, sinalizarUmaVez } from './sinalizar'

export const SinalizarClienteSemContatoInputSchema = z.object({
	clienteId: z.uuid(),
	desde: z.coerce.date(),
	dias: z.number().int().positive(),
})

/** Registra que ninguém da equipe registrou nada sobre o cliente desde `desde`. */
@injectable()
export class SinalizarClienteSemContato extends Handler<
	typeof SinalizarClienteSemContatoInputSchema,
	typeof SinalOutputSchema
> {
	readonly name = 'sinalizar_cliente_sem_contato'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = SinalizarClienteSemContatoInputSchema
	readonly outputSchema = SinalOutputSchema

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return sinalizarUmaVez(() =>
			this.withTransaction(ctx, tx =>
				this.auditar(tx, ctx, {
					entidade: 'cliente',
					entidadeId: input.clienteId,
					clienteId: input.clienteId,
					dados: { desde: chaveDoDesde(input.desde), dias: input.dias },
				}),
			),
		)
	}
}
