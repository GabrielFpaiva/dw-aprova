import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoVisita } from '@visita/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarVisitaNoAlcance } from './carregarNoAlcance'

export const RegistrarDesfechoInputSchema = z.object({
	id: z.uuid(),
	compareceu: z.boolean(),
})

export const RegistrarDesfechoOutputSchema = z.object({ estado: z.enum(EstadoVisita) })

/**
 * O desfecho da visita, que as telas 26 e 27 não pedem e a 22 precisa: sem ele nada
 * distingue visita futura de visita que passou.
 *
 * `REALIZADA` **não** avança o interesse para `UNIDADE_ESCOLHIDA` — quem escolhe a unidade é
 * o cliente, e visitar sem escolher é justamente o que `NAO_SELECIONADO` existe para contar.
 *
 * A fila de lembretes não é tocada: chegando ao desfecho, os avisos ou já passaram ou
 * perderam o sentido junto com a data.
 */
@injectable()
export class RegistrarDesfecho extends Handler<
	typeof RegistrarDesfechoInputSchema,
	typeof RegistrarDesfechoOutputSchema
> {
	readonly name = 'registrar_desfecho_da_visita'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = RegistrarDesfechoInputSchema
	readonly outputSchema = RegistrarDesfechoOutputSchema

	constructor(private readonly visitas: VisitaRepository) {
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

			if (input.compareceu) visita.realizar()
			else visita.registrarAusencia()

			await this.visitas.save(visita, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'visita',
				entidadeId: visita.id.value,
				clienteId: visita.clienteId.value,
				dados: { compareceu: input.compareceu, estado: visita.estado },
			})

			return { estado: visita.estado }
		})
	}
}
