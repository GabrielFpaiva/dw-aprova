import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterJornadaInputSchema = z.object({
	clienteId: z.uuid(),
})

export const ObterJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
	tipoRenda: z.enum(TipoRenda).nullable(),
	documentosEnviados: z.number(),
	documentosExigidos: z.number(),
})

@injectable()
export class ObterJornada extends Handler<typeof ObterJornadaInputSchema, typeof ObterJornadaOutputSchema> {
	readonly name = 'obter_jornada'
	/** Roda antes de existir conta: o cliente só informa o CPF no app. */
	override readonly publico = true
	readonly inputSchema = ObterJornadaInputSchema
	readonly outputSchema = ObterJornadaOutputSchema

	constructor(private readonly jornadaRepository: JornadaRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const jornada = await this.jornadaRepository.findByClienteId(input.clienteId, ctx.tx)

		if (!jornada) {
			throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
		}

		return {
			estado: jornada.estado,
			telaAtual: jornada.telaAtual(),
			tipoRenda: jornada.tipoRenda,
			documentosEnviados: jornada.documentosEnviados,
			documentosExigidos: jornada.documentosExigidos,
		}
	}
}
