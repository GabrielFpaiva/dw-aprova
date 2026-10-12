import type { ConsultaDaUrl } from './filtrosNaUrl'

/** A página que as listas do Hub recebem da API desde a task 42 (A03, B04, A07, A12). */
export interface PaginaDaLista {
	atual: number
	porPagina: number
	total: number
}

/** O texto da paginação e as páginas dos dois botões; `null` é o botão desligado. */
export interface EstadoDaPaginacao {
	texto: string
	anterior: number | null
	proxima: number | null
}

const ultimaPagina = (p: PaginaDaLista) => Math.max(1, Math.ceil(p.total / p.porPagina))

/**
 * A paginação abaixo da tabela (task 42, C · Paginação no pen): "Mostrando 51–100 de 132" e as páginas de
 * Anterior e Próxima. Só quando a lista passa de uma página. Sem `pagina` (a API de antes do deploy), ou
 * numa página depois do fim (a tela volta para a última, `paginaDeVolta`), nada.
 *
 * `unidade`: a A12 conta eventos; as outras listas, sem unidade, como o total das abas.
 */
export function estadoDaPaginacao(
	pagina: PaginaDaLista | undefined,
	unidade?: string,
): EstadoDaPaginacao | null {
	if (!pagina || pagina.total <= pagina.porPagina) return null
	const ultima = ultimaPagina(pagina)
	if (pagina.atual > ultima) return null
	const de = (pagina.atual - 1) * pagina.porPagina + 1
	const ate = Math.min(pagina.atual * pagina.porPagina, pagina.total)
	return {
		texto: `Mostrando ${de}–${ate} de ${pagina.total}${unidade ? ` ${unidade}` : ''}`,
		anterior: pagina.atual > 1 ? pagina.atual - 1 : null,
		proxima: pagina.atual < ultima ? pagina.atual + 1 : null,
	}
}

/**
 * A página para onde a tela volta quando a pedida veio vazia depois do fim (o link antigo, um filtro que
 * encolheu o recorte): a última que tem linha. `null` quando não há para onde voltar.
 *
 * `relendo`: a leitura ainda vai à API. A página vazia pode ser a do cache, de quando a lista era menor;
 * voltar por ela levava para trás antes de a resposta da vez mostrar a página já com linhas (review da #247).
 */
export function paginaDeVolta(
	pagina: PaginaDaLista | undefined,
	linhas: number,
	relendo = false,
): number | null {
	if (relendo || !pagina || linhas > 0 || pagina.atual <= 1) return null
	const ultima = ultimaPagina(pagina)
	return pagina.atual > ultima ? ultima : null
}

/**
 * A `?pagina=` da URL: inteiro a partir de 1, como a API aceita. O resto é a primeira, inclusive o número
 * acima do inteiro seguro, que a API recusa (`z.number().int()`) e derrubava a tela (review da #247).
 */
export function lerPagina(consulta: ConsultaDaUrl): number {
	const valor = consulta.get('pagina') ?? ''
	const n = /^[1-9]\d*$/.test(valor) ? Number(valor) : 1
	return Number.isSafeInteger(n) ? n : 1
}
