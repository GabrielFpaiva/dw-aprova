import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ApagarLeadSemContatoInputSchema = z.object({
	leadId: z.uuid(),
	/** O limite da guarda: o lead com contato desde esta hora fica. */
	antesDe: z.coerce.date(),
	/** O relógio da rotina: é com ele que o envio ao corretor ainda espera aceite. */
	agora: z.coerce.date(),
})

export const ApagarLeadSemContatoOutputSchema = z.object({
	conversas: z.number().int(),
	envios: z.number().int(),
	notificacoes: z.number().int(),
	pedidos: z.number().int(),
})

/**
 * Apaga de vez o lead sem cliente sem contato desde `antesDe` (D-35, decisão do Gabriel de 04/12), com as conversas da Duda,
 * os envios ao corretor e as notificações dele. Os pedidos do titular, todos encerrados, ficam sem titular: são a prova de que a
 * DW respondeu. A auditoria fica, porque só guarda ids. A rotina das 8 h chama, um lead por vez, e só no modo que apaga.
 *
 * A régua é conferida de novo depois das travas: o contato que chegou enquanto a rotina lia a lista (a equipe mexendo no lead, a
 * pessoa escrevendo na conversa) segura o lead, e a resposta é `LEAD_AINDA_EM_USO`.
 */
@injectable()
export class ApagarLeadSemContato extends Handler<
	typeof ApagarLeadSemContatoInputSchema,
	typeof ApagarLeadSemContatoOutputSchema
> {
	readonly name = 'apagar_lead_sem_contato'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = ApagarLeadSemContatoInputSchema
	readonly outputSchema = ApagarLeadSemContatoOutputSchema

	constructor(private readonly leads: LeadRepository) {
		super()
	}

	protected handle(
		{ leadId, antesDe, agora }: this['input'],
		ctx: ExecutionContext,
	): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const lead = await this.leads.travarParaApagar(leadId, agora, tx)
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO', { id: leadId })
			if (lead.comCliente || lead.envioVivo || lead.pedidosAbertos > 0 || lead.ultimoContato >= antesDe) {
				throw new BaseError<ApplicationErrors>('LEAD_AINDA_EM_USO', { id: leadId })
			}
			const apagado = await this.leads.apagarSemCliente(leadId, agora, tx)
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: leadId,
				clienteId: null,
				dados: { ...apagado, antesDe: antesDe.toISOString() },
			})
			return apagado
		})
	}
}
