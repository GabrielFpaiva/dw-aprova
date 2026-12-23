import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { garantirQueNaoFoiRetirado } from './envioRetirado'

export const RecusarLeadInputSchema = z.object({
	/** O envio, pelo caminho (`/leads/envios/:id/recusa`). */
	id: z.uuid(),
})

export const RecusarLeadOutputSchema = z.object({ leadId: z.string() })

/**
 * O corretor recusa o lead que o Gerente enviou (task 63). O lead fica como estava, na fila do Gerente,
 * que manda a outro. Trava o lead e depois o envio, a ordem do aceite: aceite e recusa do mesmo envio se
 * enfileiram, e o segundo recebe `ENVIO_JA_RESPONDIDO`.
 */
@injectable()
export class RecusarLead extends Handler<typeof RecusarLeadInputSchema, typeof RecusarLeadOutputSchema> {
	readonly name = 'recusar_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = RecusarLeadInputSchema
	readonly outputSchema = RecusarLeadOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly envios: EnvioDoLeadRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const visto = await this.envios.findById(input.id, tx)
			if (!visto || visto.corretorId.value !== ctx.usuario!.id) {
				throw new BaseError<ApplicationErrors>('ENVIO_NAO_ENCONTRADO')
			}

			const lead = await this.leads.findById(visto.leadId.value, { tipo: 'TODOS' }, tx)
			const envio = await this.envios.findByIdTravado(input.id, tx)
			if (!lead || !envio) throw new BaseError<ApplicationErrors>('ENVIO_NAO_ENCONTRADO')

			/** A hora de depois das travas, como no aceite (review do Codex na #189). */
			const agora = new Date()
			await garantirQueNaoFoiRetirado(envio, agora, this.envios, tx)
			envio.recusar(agora)
			await this.envios.save(envio, tx)

			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: { envioId: envio.id.value },
			})

			return { leadId: lead.id.value }
		})
	}
}
