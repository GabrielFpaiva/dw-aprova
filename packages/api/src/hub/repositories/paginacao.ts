import { db } from '@shared/db/drizzle'
import { type SQL, sql } from 'drizzle-orm'

/**
 * Task 42: o tamanho da página das listas do Hub (A03, B04, A07, A12). Fixo, sem parâmetro: ninguém
 * precisa escolher, e um `porPagina=10000` traria o corte de volta ao contrário. É o corte de antes.
 */
export const POR_PAGINA = 50

/**
 * Task 121: Leads (A02, B02) e Clientes (A03, B04) vêm de 10 em 10. Fixo como o `POR_PAGINA`, e pelo mesmo
 * motivo: a resposta diz o tamanho em `pagina.porPagina`, e a tela lê de lá.
 */
export const POR_PAGINA_DE_LEADS_E_CLIENTES = 10

/** Onde a tela está e quanto o recorte tem: a aba, os filtros e a busca, todos aplicados. */
export interface PaginaLida {
	atual: number
	porPagina: number
	total: number
}

/**
 * Uma página de `consulta` (sem `order by` nem `limit`) na `ordem` dada, e o total do recorte. A ordem
 * tem de terminar num desempate único (o `id`): sem ele, duas linhas no mesmo instante trocam de lugar
 * entre duas leituras e uma aparece em duas páginas enquanto outra some. Página depois do fim devolve
 * lista vazia com o total certo, e a tela volta para a última.
 */
export async function lerPagina<T extends Record<string, unknown>>(
	consulta: SQL,
	ordem: SQL,
	pagina: number,
	porPagina = POR_PAGINA,
): Promise<{ linhas: T[]; pagina: PaginaLida }> {
	const [contada] = (
		await db.execute<{ total: number }>(sql`select count(*)::int as total from (${consulta}) as recorte`)
	).rows
	const { rows } = await db.execute<T>(
		sql`${consulta} ${ordem} limit ${porPagina} offset ${(pagina - 1) * porPagina}`,
	)
	return { linhas: rows as T[], pagina: { atual: pagina, porPagina, total: contada?.total ?? 0 } }
}
