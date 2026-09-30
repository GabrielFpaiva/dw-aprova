import { escopoDe } from '@cliente/objects'
import { EstadoLead } from '@lead/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** Mesma paginação de `ListarClientes`, com os mesmos defaults. */
export const ListarLeadsInputSchema = PaginaSchema

export const LeadResumoSchema = z.object({
	id: z.string(),
	/** Nulo no lead da captura, que chega antes do CPF (task 60). */
	clienteId: z.string().nullable(),
	estado: z.enum(EstadoLead),
	motivoLiberacao: z.string().nullable(),
	liberadoPor: z.string().nullable(),
	liberadoEm: z.date().nullable(),
})

export const ListarLeadsOutputSchema = z.object({
	leads: z.array(LeadResumoSchema),
	limite: z.number(),
	offset: z.number(),
})

/**
 * A fila de bloqueados da tela B02.
 *
 * O escopo do lead é o do cliente dele: o corretor vê os leads da própria carteira. O
 * correspondente entra na lista de papéis para que a resposta seja vazia por escopo, e não
 * 403 — ele tem a tela, só não tem processo atribuído enquanto `Negociacao` não existe.
 */
@injectable()
export class ListarLeads extends Handler<typeof ListarLeadsInputSchema, typeof ListarLeadsOutputSchema> {
	readonly name = 'listar_leads'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarLeadsInputSchema
	readonly outputSchema = ListarLeadsOutputSchema

	constructor(private readonly leadRepository: LeadRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDe(ctx.usuario!)
		const leads = await this.leadRepository.findMany(escopo, input, ctx.tx)

		return {
			limite: input.limite,
			offset: input.offset,
			leads: leads.map(lead => ({
				id: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				estado: lead.estado,
				motivoLiberacao: lead.motivoLiberacao,
				liberadoPor: lead.liberadoPor?.value ?? null,
				liberadoEm: lead.liberadoEm,
			})),
		}
	}
}
