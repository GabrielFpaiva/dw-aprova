// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DA_FILA, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const FilaDeLeadsInputSchema = z.object({ estado: z.enum(ESTADOS_DA_FILA).optional() })

const contagem = z.object({
	TODOS: z.number(),
	...Object.fromEntries(ESTADOS_DA_FILA.map(e => [e, z.number()])),
} as Record<'TODOS' | (typeof ESTADOS_DA_FILA)[number], z.ZodNumber>)

export const FilaDeLeadsOutputSchema = z.object({
	indicadores: z.object({
		naFila: z.number(),
		novosNaSemana: z.number(),
		contatoPendente: z.number(),
		contatoParado: z.number(),
		recuperadosNoMes: z.number(),
		recuperadosSobreContatados: z.number(),
	}),
	contagem,
	leads: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			nome: z.string(),
			cpf: z.string(),
			motivo: z.null(),
			corretor: z.string().nullable(),
			desdeEm: z.date(),
			estado: z.enum(ESTADOS_DA_FILA),
		}),
	),
})

/** A02 · Leads para recuperar. */
@injectable()
export class FilaDeLeads extends Handler<typeof FilaDeLeadsInputSchema, typeof FilaDeLeadsOutputSchema> {
	readonly name = 'hub_fila_de_leads'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = FilaDeLeadsInputSchema
	readonly outputSchema = FilaDeLeadsOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		return this.leituras.filaDeLeads(this.relogio.agora(), input.estado)
	}
}
