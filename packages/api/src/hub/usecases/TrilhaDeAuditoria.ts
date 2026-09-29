// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { CATEGORIAS_DA_TRILHA, LeiturasDoHub } from '@hub/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS

/**
 * "Dono" no filtro de perfil da A12 inclui quem era administrador antes da fase 2: a migration 0036
 * não toca `evento_auditoria`, que guarda o papel da época (review da #153). Os papéis antigos
 * pedidos um a um continuam valendo sozinhos.
 */
const PAPEIS_DO_FILTRO: Partial<Record<string, readonly string[]>> = {
	DONO: ['DONO', 'ADMIN_GERAL', 'ADMIN_IMOVEIS'],
}

/** As janelas do seletor de período da A12, em dias até agora. */
export const PERIODOS_DA_TRILHA = ['1', '7', '30', '90'] as const
const CATEGORIAS = Object.keys(CATEGORIAS_DA_TRILHA) as [
	keyof typeof CATEGORIAS_DA_TRILHA,
	...(keyof typeof CATEGORIAS_DA_TRILHA)[],
]

export const TrilhaDeAuditoriaInputSchema = z.object({
	/** Período; o padrão é a última semana, como o filtro do pen abre. */
	de: z.coerce.date().optional(),
	ate: z.coerce.date().optional(),
	/** O seletor de período da barra (task 20): os últimos N dias. `de` explícito vence. */
	dias: z.enum(PERIODOS_DA_TRILHA).optional(),
	/** "Todos os eventos": uma categoria de `CATEGORIAS_DA_TRILHA`. */
	categoria: z.enum(CATEGORIAS).optional(),
	/** "Cliente ou unidade": trecho do nome ou do CPF do cliente, ou da unidade. */
	busca: z.string().trim().max(100).optional(),
	autorId: z.uuid().optional(),
	/**
	 * Os papéis de hoje e os de admin de antes da fase 2: a migration 0036 não toca
	 * `evento_auditoria`, que guarda o papel da época.
	 */
	papel: z.enum([...PAPEIS_INTERNOS, 'ADMIN_GERAL', 'ADMIN_IMOVEIS']).optional(),
})

export const TrilhaDeAuditoriaOutputSchema = z.object({
	total: z.number(),
	autores: z.array(z.object({ id: z.string(), nome: z.string() })),
	eventos: z.array(
		z.object({
			id: z.string(),
			em: z.date(),
			acao: z.string(),
			entidade: z.string(),
			entidadeId: z.string(),
			autor: z.string().nullable(),
			papel: z.string().nullable(),
			cliente: z.string().nullable(),
			dados: z.record(z.string(), z.unknown()),
		}),
	),
})

/**
 * A12 · Auditoria: o registro imutável, em leitura. É o "repositório de leitura" que a spec da
 * auditoria (2026-09-18) deixou fora do escopo dela.
 */
@injectable()
export class TrilhaDeAuditoria extends Handler<
	typeof TrilhaDeAuditoriaInputSchema,
	typeof TrilhaDeAuditoriaOutputSchema
> {
	readonly name = 'hub_trilha_de_auditoria'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.DONO] as const
	readonly inputSchema = TrilhaDeAuditoriaInputSchema
	readonly outputSchema = TrilhaDeAuditoriaOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(input: this['input']): Promise<this['output']> {
		const ate = input.ate ?? this.relogio.agora()
		const janela = input.dias ? Number(input.dias) * DIA_MS : SEMANA_MS
		const de = input.de ?? new Date(ate.getTime() - janela)
		return this.leituras.trilha({
			de,
			ate,
			autorId: input.autorId,
			papeis: input.papel ? (PAPEIS_DO_FILTRO[input.papel] ?? [input.papel]) : undefined,
			categoria: input.categoria,
			busca: input.busca,
		})
	}
}
