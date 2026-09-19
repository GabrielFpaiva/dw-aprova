import { escopoDe } from '@cliente/objects'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoVisita } from '@visita/enums'
import { linkDoGoogleAgenda, TITULO_DO_EVENTO } from '@visita/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { VisitaRepository } from '@visita/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarVisitasInputSchema = PaginaSchema.extend({
	clienteId: z.uuid().optional(),
	interesseId: z.uuid().optional(),
	de: z.coerce.date().optional(),
	ate: z.coerce.date().optional(),
})

export const ListarVisitasOutputSchema = z.object({
	visitas: z.array(
		z.object({
			id: z.string(),
			interesseId: z.string(),
			clienteId: z.string(),
			unidadeId: z.string(),
			estado: z.enum(EstadoVisita),
			inicioEm: z.date(),
			fimEm: z.date(),
			local: z.string(),
			observacao: z.string().nullable(),
			linkDaAgenda: z.string(),
		}),
	),
})

/** A agenda do corretor e o histórico de visitas do cliente (tela 22), ordenados por data. */
@injectable()
export class ListarVisitas extends Handler<
	typeof ListarVisitasInputSchema,
	typeof ListarVisitasOutputSchema
> {
	readonly name = 'listar_visitas'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarVisitasInputSchema
	readonly outputSchema = ListarVisitasOutputSchema

	constructor(private readonly visitas: VisitaRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDe(ctx.usuario as AuthenticatedUser)
		const encontradas = await this.visitas.findMany(
			escopo,
			{ clienteId: input.clienteId, interesseId: input.interesseId, de: input.de, ate: input.ate },
			{ limite: input.limite, offset: input.offset },
			ctx.tx,
		)

		return {
			visitas: encontradas.map(visita => ({
				id: visita.id.value,
				interesseId: visita.interesseId.value,
				clienteId: visita.clienteId.value,
				unidadeId: visita.unidadeId.value,
				estado: visita.estado,
				inicioEm: visita.inicioEm,
				fimEm: visita.fimEm,
				local: visita.local,
				observacao: visita.observacao,
				linkDaAgenda: linkDoGoogleAgenda({
					titulo: TITULO_DO_EVENTO,
					inicioEm: visita.inicioEm,
					fimEm: visita.fimEm,
					local: visita.local,
					descricao: visita.observacao,
				}),
			})),
		}
	}
}
