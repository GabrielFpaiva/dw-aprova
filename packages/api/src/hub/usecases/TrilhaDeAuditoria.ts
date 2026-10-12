// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { CATEGORIAS_DA_TRILHA, LeiturasDoHub } from '@hub/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PaginaInput, PaginaOutput } from './pagina'

const DIA_MS = 24 * 60 * 60 * 1000
const SEMANA_MS = 7 * DIA_MS

/**
 * "Gerente" no filtro de perfil da A12 inclui os nomes antigos do papel: `DONO` (até a 0048, task 59)
 * e quem era administrador antes da fase 2 (0036). Nenhuma das duas migrations toca
 * `evento_auditoria`, que guarda o papel da época (review da #153). `DONO` pedido pelo nome é o
 * mesmo filtro: é o que o site de antes do deploy da task 59 manda. Os papéis de admin pedidos um a
 * um continuam valendo sozinhos.
 */
const DO_GERENTE = ['GERENTE', 'DONO', 'ADMIN_GERAL', 'ADMIN_IMOVEIS'] as const
const PAPEIS_DO_FILTRO: Partial<Record<string, readonly string[]>> = {
	GERENTE: DO_GERENTE,
	DONO: DO_GERENTE,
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
	 * Os papéis de hoje, o `DONO` de antes da 0048 e os de admin de antes da fase 2: as migrations
	 * 0036 e 0048 não tocam `evento_auditoria`, que guarda o papel da época.
	 */
	papel: z.enum([...PAPEIS_INTERNOS, 'DONO', 'ADMIN_GERAL', 'ADMIN_IMOVEIS']).optional(),
	pagina: PaginaInput,
})

export const TrilhaDeAuditoriaOutputSchema = z.object({
	/** Igual a `pagina.total`; fica pelo site de antes da task 42, e sai numa PR seguinte. */
	total: z.number(),
	/** Task 42: a trilha pára em 50 eventos por página. */
	pagina: PaginaOutput,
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
	override readonly papeis = [Papel.GERENTE] as const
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
			pagina: input.pagina,
		})
	}
}
