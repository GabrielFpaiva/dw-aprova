// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ABAS_DE_FINANCIAMENTO, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PaginaInput, PaginaOutput } from './pagina'
import { recorteDoCorrespondente } from './recorte'

const ABAS = Object.keys(ABAS_DE_FINANCIAMENTO) as (keyof typeof ABAS_DE_FINANCIAMENTO)[]

export const FilaDeProcessosInputSchema = z.object({
	etapa: z.enum(ABAS).optional(),
	/** "Buscar cliente ou protocolo" (task 20): recorta só a lista, como a aba. */
	busca: z.string().trim().max(100).optional(),
	pagina: PaginaInput,
})

export const FilaDeProcessosOutputSchema = z.object({
	indicadores: z.object({
		abertos: z.number(),
		diasMediosEmAnalise: z.number(),
		emPendencia: z.number(),
		pendenciasAbertas: z.number(),
		conformesNoMes: z.number(),
		contratosNoMes: z.number(),
	}),
	contagem: z.object({ TODOS: z.number(), ...Object.fromEntries(ABAS.map(a => [a, z.number()])) } as Record<
		'TODOS' | (typeof ABAS)[number],
		z.ZodNumber
	>),
	processos: z.array(
		z.object({
			id: z.string(),
			cliente: z.string(),
			unidade: z.string(),
			correspondente: z.string().nullable(),
			protocolo: z.string().nullable(),
			paradoDesdeEm: z.date(),
			etapa: z.string(),
			/** Com DDD, só dígitos, para o WhatsApp (task 92); nulo sem telefone. */
			clienteWhatsapp: z.string().nullable(),
		}),
	),
	/** Task 42: a lista pára em 50; o total é o do recorte dela (aba e busca). */
	pagina: PaginaOutput,
})

/**
 * A07 · Financiamentos: os processos Caixa abertos, contagens e indicadores inclusive. O correspondente vê
 * só os dele; o Gerente, os da imobiliária inteira, só leitura (alterações de 01/10). O detalhe (C02) segue
 * só do correspondente.
 */
@injectable()
export class FilaDeProcessos extends Handler<
	typeof FilaDeProcessosInputSchema,
	typeof FilaDeProcessosOutputSchema
> {
	readonly name = 'hub_fila_de_processos'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.GERENTE] as const
	readonly inputSchema = FilaDeProcessosInputSchema
	readonly outputSchema = FilaDeProcessosOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.leituras.filaDeProcessos(
			this.relogio.agora(),
			recorteDoCorrespondente(ctx),
			input.etapa,
			input.busca,
			input.pagina,
		)
	}
}
