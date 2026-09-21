import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoVisita } from '@visita/enums'
import { lembretesDoCancelamento } from '@visita/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LembreteRepository, VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarVisitaNoAlcance } from './carregarNoAlcance'

export const CancelarVisitaInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().trim().min(3).max(500),
})

export const CancelarVisitaOutputSchema = z.object({ estado: z.enum(EstadoVisita) })

/**
 * A `B13`, que nasceu porque a tela de reagendar oferecia cancelar sem estado próprio.
 *
 * O motivo é obrigatório: é o que o cliente lê no aviso, e cancelamento sem motivo vira
 * "sua visita foi cancelada" sem nada depois.
 */
@injectable()
export class CancelarVisita extends Handler<
	typeof CancelarVisitaInputSchema,
	typeof CancelarVisitaOutputSchema
> {
	readonly name = 'cancelar_visita'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = CancelarVisitaInputSchema
	readonly outputSchema = CancelarVisitaOutputSchema

	constructor(
		private readonly visitas: VisitaRepository,
		private readonly lembretes: LembreteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const visita = await carregarVisitaNoAlcance(
				this.visitas,
				input.id,
				ctx.usuario as AuthenticatedUser,
				transaction,
			)

			visita.cancelar(input.motivo)
			await this.visitas.save(visita, transaction)

			await this.lembretes.cancelarPendentes(visita.id.value, transaction)
			await this.lembretes.agendar(visita.id.value, lembretesDoCancelamento(), transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'visita',
				entidadeId: visita.id.value,
				clienteId: visita.clienteId.value,
				dados: { estado: visita.estado, motivo: input.motivo },
			})

			return { estado: visita.estado }
		})
	}
}
