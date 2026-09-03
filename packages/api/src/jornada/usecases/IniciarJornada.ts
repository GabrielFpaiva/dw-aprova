import { Jornada } from '@jornada/entities'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarJornadaInputSchema = z.object({
	clienteId: z.uuid(),
})

export const IniciarJornadaOutputSchema = z.object({
	jornadaId: z.string(),
})

@injectable()
export class IniciarJornada extends Handler<
	typeof IniciarJornadaInputSchema,
	typeof IniciarJornadaOutputSchema
> {
	readonly name = 'iniciar_jornada'
	/** Roda antes de existir conta: o cliente só informa o CPF no app. */
	override readonly publico = true
	readonly inputSchema = IniciarJornadaInputSchema
	readonly outputSchema = IniciarJornadaOutputSchema

	constructor(private readonly jornadaRepository: JornadaRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const existente = await this.jornadaRepository.findByClienteId(input.clienteId, transaction)

			if (existente) {
				throw new BaseError<ApplicationErrors>('JORNADA_JA_INICIADA')
			}

			const jornada = Jornada.create({ clienteId: input.clienteId })
			await this.jornadaRepository.save(jornada, transaction)

			return { jornadaId: jornada.id.value }
		})
	}
}
