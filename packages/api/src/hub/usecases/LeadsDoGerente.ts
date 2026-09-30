// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DA_FILA, LeiturasDoHub } from '@hub/repositories'
import { TriagemDoLead } from '@lead/enums'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const LeadsDoGerenteInputSchema = z.object({
	estado: z.enum(ESTADOS_DA_FILA).optional(),
	/** O corretor dono da carteira: recorta a lista, a contagem e os indicadores. */
	corretor: z.uuid().optional(),
	/** Trecho do nome ou dígitos do CPF. */
	busca: z.string().trim().max(100).optional(),
})

const contagem = z.object({
	TODOS: z.number(),
	...Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, z.number()])),
} as Record<'TODOS' | (typeof ESTADOS_DA_FILA)[number], z.ZodNumber>)

export const LeadsDoGerenteOutputSchema = z.object({
	indicadores: z.object({
		naFila: z.number(),
		novosNaSemana: z.number(),
		contatoPendente: z.number(),
		vencendoOPrazo: z.number(),
		recuperadosNoMes: z.number(),
		recuperadosSobreContatados: z.number(),
	}),
	prazoDeContatoDias: z.number(),
	contagem,
	corretores: z.array(z.object({ id: z.string(), nome: z.string() })),
	/** Para quem delegar a triagem (task 62): os correspondentes ativos. */
	correspondentes: z.array(z.object({ id: z.string(), nome: z.string() })),
	leads: z.array(
		z.object({
			id: z.string(),
			/** Nulo no lead da captura (task 60), que chega antes do CPF: não há cliente para abrir. */
			clienteId: z.string().nullable(),
			cliente: z.string(),
			/** Mascarado; nulo no lead da captura. */
			cpf: z.string().nullable(),
			corretor: z.string().nullable(),
			motivoDoBloqueio: z.null(),
			esperandoDesdeEm: z.date(),
			estado: z.enum(ESTADOS_DA_FILA),
			vencendoOPrazo: z.boolean(),
			origem: z.string().nullable(),
			/** O WhatsApp, só dígitos (task 62): o do cliente, ou o que a pessoa deixou na captura. */
			telefone: z.string().nullable(),
			/** A triagem (task 62, decisão 5); nula enquanto ninguém triou. */
			triagem: z.enum(TriagemDoLead).nullable(),
			triagemDescricao: z.string().nullable(),
			/** Com quem a triagem está; nulo quando está com o Gerente. */
			triagemDelegadaA: z.object({ id: z.string(), nome: z.string() }).nullable(),
		}),
	),
})

/**
 * A02 · Leads para recuperar, na visão do Gerente (task 53): a fila de leads da imobiliária inteira, com
 * os vencendo o prazo de contato no topo. Registrar contato e liberar são do corretor, na B02; a triagem
 * (task 62) é do Gerente, pelas rotas do lead (`PUT /leads/:id/triagem` e a delegação).
 */
@injectable()
export class LeadsDoGerente extends Handler<
	typeof LeadsDoGerenteInputSchema,
	typeof LeadsDoGerenteOutputSchema
> {
	readonly name = 'hub_leads_do_gerente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = LeadsDoGerenteInputSchema
	readonly outputSchema = LeadsDoGerenteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		return this.leituras.leadsDoGerente(this.relogio.agora(), {
			estado: input.estado,
			corretorId: input.corretor,
			busca: input.busca,
		})
	}
}
