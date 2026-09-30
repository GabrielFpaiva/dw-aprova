// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DA_VISITA, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VisitasDoClienteInputSchema = z.object({ id: z.uuid() })

/** A lista da aba Visitas, a mesma no cliente e na negociação. */
export const VisitasOutputSchema = z.object({
	visitas: z.array(
		z.object({
			id: z.string(),
			unidade: z.string(),
			inicioEm: z.date(),
			fimEm: z.date(),
			local: z.string(),
			estado: z.enum(ESTADOS_DA_VISITA),
			motivo: z.string().nullable(),
			remarcacoes: z.number(),
			corretor: z.string().nullable(),
		}),
	),
})

/** Aba Visitas do cliente (D05 e B16): todas as visitas dele, da mais nova à mais antiga. */
@injectable()
export class VisitasDoCliente extends Handler<
	typeof VisitasDoClienteInputSchema,
	typeof VisitasOutputSchema
> {
	readonly name = 'hub_visitas_do_cliente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = VisitasDoClienteInputSchema
	readonly outputSchema = VisitasOutputSchema

	constructor(private readonly leituras: LeiturasDoHub) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const quem = ctx.usuario!
		const visitas = await this.leituras.visitas(
			{ clienteId: input.id },
			quem.papel === Papel.CORRETOR ? quem.id : undefined,
		)
		if (!visitas) throw new BaseError('CLIENTE_NAO_ENCONTRADO', { id: input.id })
		return { visitas }
	}
}
