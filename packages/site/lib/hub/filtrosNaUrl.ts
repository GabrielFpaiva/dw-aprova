/**
 * Os filtros e as buscas das listas do Hub moram na URL (`?etapa=FINANCIAMENTO&busca=Ana`): recarregar,
 * voltar e mandar o link mantêm o recorte (task 20). A tela lê daqui, e o recorte vai à API como
 * parâmetro — a lista de 50 linhas não é filtrada no navegador.
 */

/** O que a tela lê da URL: `URLSearchParams` ou o `ReadonlyURLSearchParams` do Next. */
export interface ConsultaDaUrl {
	get(chave: string): string | null
	toString(): string
}

/** O valor do filtro, se é uma das opções; fora da lista (URL editada, opção que sumiu), nenhum. */
export function lerFiltro<T extends string>(consulta: ConsultaDaUrl, chave: string, aceitos: readonly T[]): T | null {
	const valor = consulta.get(chave)
	return valor !== null && (aceitos as readonly string[]).includes(valor) ? (valor as T) : null
}

/** O texto livre (a busca), aparado; sem a chave, vazio. */
export function lerTexto(consulta: ConsultaDaUrl, chave: string): string {
	return consulta.get(chave)?.trim() ?? ''
}

/** Uma mudança de filtro: valor novo, `null` (ou vazio) para tirar, `undefined` para não mexer. */
export type MudancaDeFiltros = Record<string, string | null | undefined>

/** A URL da tela com os filtros trocados; os outros parâmetros ficam como estavam. */
export function comFiltros(rota: string, consulta: ConsultaDaUrl, mudancas: MudancaDeFiltros): string {
	const nova = new URLSearchParams(consulta.toString())
	for (const [chave, valor] of Object.entries(mudancas)) {
		if (valor === undefined) continue
		const texto = valor?.trim() ?? ''
		if (texto) nova.set(chave, texto)
		else nova.delete(chave)
	}
	const texto = nova.toString()
	return texto ? `${rota}?${texto}` : rota
}

/**
 * O caminho da leitura na API com os filtros que têm valor. Sem nenhum, o caminho puro: é a chave
 * do cache que as outras telas (e os `page.route` do e2e) já usam.
 */
export function caminhoComFiltros(base: string, filtros: MudancaDeFiltros): string {
	const parametros = new URLSearchParams()
	for (const [chave, valor] of Object.entries(filtros)) {
		const texto = valor?.trim()
		if (texto) parametros.set(chave, texto)
	}
	const texto = parametros.toString()
	return texto ? `${base}?${texto}` : base
}

/** O rótulo do seletor: o da opção escolhida, ou o de "todos" quando nada (válido) está escolhido. */
export function rotuloDoFiltro(
	opcoes: readonly { id: string; rotulo: string }[],
	escolhido: string | null,
	todos: string,
): string {
	return opcoes.find(o => o.id === escolhido)?.rotulo ?? todos
}
