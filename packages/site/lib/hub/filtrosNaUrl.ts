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
export function lerFiltro<T extends string>(
	consulta: ConsultaDaUrl,
	chave: string,
	aceitos: readonly T[],
): T | null {
	const valor = consulta.get(chave)
	return valor !== null && (aceitos as readonly string[]).includes(valor) ? (valor as T) : null
}

/**
 * A mesma regra do `z.uuid()` da API (zod 4, `uuid()` em `zod/v4/core/regexes`): versão de 1 a 8,
 * variante do RFC 9562, mais o nil e o max. O site não depende do zod; a regra é copiada, e o teste
 * prende os casos que a forma solta (8-4-4-4-12) deixava passar e a API recusava (#153).
 */
const UUID =
	/^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/

/**
 * O id de um filtro por registro (empreendimento, corretor, pessoa), se tem forma de uuid. Outro
 * texto iria à API, que recusa (400), e a tela ficaria no erro em vez de na lista sem filtro.
 */
export function lerId(consulta: ConsultaDaUrl, chave: string): string | null {
	const valor = consulta.get(chave)
	return valor !== null && UUID.test(valor) ? valor : null
}

/** O que as buscas da API aceitam (`busca: z.string().trim().max(100)`, nas leituras do Hub). */
export const MAXIMO_DA_BUSCA = 100

/** O texto que a busca manda: aparado e cortado no que a API aceita, senão ela recusa (400). */
export function textoDaBusca(texto: string): string {
	return texto.trim().slice(0, MAXIMO_DA_BUSCA)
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

/**
 * O rótulo do seletor: o da opção escolhida, ou o de "todos" sem escolha. Quando as opções vêm da
 * leitura, o escolhido sai delas ao ficar sem resultado (o último processo do empreendimento
 * encerrou): com `ausente`, o rótulo diz isso, em vez de "todos" com o filtro valendo (revisar-pr
 * da #153).
 */
export function rotuloDoFiltro(
	opcoes: readonly { id: string; rotulo: string }[],
	escolhido: string | null,
	todos: string,
	ausente?: string,
): string {
	const opcao = opcoes.find(o => o.id === escolhido)
	if (opcao) return opcao.rotulo
	return escolhido && ausente ? ausente : todos
}

/**
 * As opções do seletor com a de "todos" no topo, de id vazio: escolhê-la tira o filtro da URL
 * (`comFiltros` apaga a chave vazia).
 */
export function comTodos(
	todos: string,
	opcoes: readonly { id: string; rotulo: string }[],
): { id: string; rotulo: string }[] {
	return [{ id: '', rotulo: todos }, ...opcoes]
}

/** As opções do seletor de período (B01, A12): as janelas que a API aceita, em dias até agora. */
export function opcoesDePeriodo(dias: readonly string[]): { id: string; rotulo: string }[] {
	return dias.map(id => ({ id, rotulo: id === '1' ? 'Últimas 24 horas' : `Últimos ${id} dias` }))
}

/** O texto sem acento e em minúsculas, para a busca local comparar "Mônica" com "monica". */
const normalizar = (texto: string) =>
	texto
		.normalize('NFD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()

/**
 * A busca local: algum dos campos contém o texto. Só para lista que vem inteira e é curta (a equipe,
 * as unidades de um empreendimento); lista cortada na API busca na API.
 */
export function casaComTexto(campos: readonly (string | null | undefined)[], busca: string): boolean {
	const texto = normalizar(busca.trim())
	if (!texto) return true
	return campos.some(campo => campo != null && normalizar(campo).includes(texto))
}

/**
 * As opções que a leitura manda (`{ id, nome }`) no formato do seletor. Sem a lista — a API de antes
 * do deploy, que ainda não a manda —, nenhuma opção: o seletor fica só com o "todos", e a tela não
 * quebra.
 */
export function opcoesDaLeitura(
	lista: readonly { id: string; nome: string }[] | undefined,
): { id: string; rotulo: string }[] {
	return (lista ?? []).map(item => ({ id: item.id, rotulo: item.nome }))
}

/**
 * A troca de filtros de uma tela. O router demora a pôr na URL o que se mandou: trocar um filtro
 * enquanto o `replace` da busca não chegou partia da URL velha e apagava a busca (revisar-pr da
 * #153). Por isso a troca guarda a fila do que mandou e parte do último destino dela.
 *
 * O hook avisa cada URL nova (`observar`). A URL que chega a um destino da fila descarta só os
 * anteriores a ele (até a última vez que ele foi mandado) — uma segunda escrita em voo continua valendo. A URL fora da fila (a navbar, o
 * Voltar) descarta a fila inteira, mesmo que volte ao que era antes da primeira escrita (revisar-pr
 * da #165).
 *
 * Toda troca que não é de página tira a `?pagina=` (task 42): a página 3 de uma aba não é a 3 de outra.
 *
 * Devolve o destino, ou null quando a troca não muda nada.
 */
export interface TrocaDeFiltros {
	(rota: string, consulta: ConsultaDaUrl, mudancas: MudancaDeFiltros): string | null
	observar(consulta: ConsultaDaUrl): void
}

export function criarTrocaDeFiltros(): TrocaDeFiltros {
	/** As consultas mandadas que a URL ainda não mostrou, em ordem. */
	let fila: string[] = []
	let vista: string | null = null
	const observar = (consulta: ConsultaDaUrl) => {
		const naUrl = consulta.toString()
		if (naUrl === vista) return
		vista = naUrl
		const chegou = fila.lastIndexOf(naUrl)
		fila = chegou >= 0 ? fila.slice(chegou + 1) : []
	}
	const trocar = (rota: string, consulta: ConsultaDaUrl, pedidas: MudancaDeFiltros) => {
		observar(consulta)
		// task 42: trocar aba, filtro ou busca volta à primeira página; a página só muda por ela
		const mudancas = 'pagina' in pedidas ? pedidas : { ...pedidas, pagina: null }
		const ultimo = fila.at(-1)
		const base = ultimo === undefined ? consulta : new URLSearchParams(ultimo)
		const destino = comFiltros(rota, base, mudancas)
		if (destino === comFiltros(rota, base, {})) return null
		fila = [...fila, destino.split('?')[1] ?? '']
		return destino
	}
	return Object.assign(trocar, { observar })
}
