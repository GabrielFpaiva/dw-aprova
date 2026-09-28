/**
 * A B09 lê a resposta por leva da API (spec `2026-09-28-documentos-em-duas-levas-design.md`) e,
 * até o desenho das duas seções passar pelo pen, mostra uma lista só: as vagas das duas levas e,
 * no fim, os documentos de fora da regra. O contador soma só as levas: os de fora não contam.
 */
export function achatarLevas<Item>(dados: {
	levas: { leva: string; itens: Item[]; aprovados: number; exigidos: number }[]
	outros: Item[]
}): { itens: Item[]; aprovados: number; exigidos: number } {
	return {
		itens: [...dados.levas.flatMap(l => l.itens), ...dados.outros],
		aprovados: dados.levas.reduce((total, l) => total + l.aprovados, 0),
		exigidos: dados.levas.reduce((total, l) => total + l.exigidos, 0),
	}
}

/**
 * A chave da linha: o id do documento, ou tipo e posição na vaga vazia. Com duas vagas de
 * contracheque, o tipo sozinho repete — e a ação da segunda linha agiria sobre a primeira.
 */
export function chaveDaLinha(
	item: { tipo: string; documento: { id: string } | null },
	indice: number,
): string {
	return item.documento?.id ?? `${item.tipo}-${indice}`
}
