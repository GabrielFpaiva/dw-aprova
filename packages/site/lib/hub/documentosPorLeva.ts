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

/** O que conta para a sinalização: chegou e ninguém recusou (`documentacaoQueFalta`, na API). */
const CONTA_PARA_SINALIZAR = new Set(['AGUARDANDO_REVISAO', 'APROVADO'])

/**
 * O subtítulo da lista da B09. Separa o que falta para sinalizar a documentação anexada (a primeira
 * leva, com arquivo que chegou e não foi devolvido) do contador de aprovados das duas levas: sozinho,
 * o "0 de 7 aprovados" desmentia o "documentos completos" do próximo passo (anexo B, item 31).
 */
export function resumoDaB09(
	dados: { levas: { leva: string; itens: { documento: { situacao: string } | null }[] }[] },
	aprovados: number,
	exigidos: number,
): string {
	const primeira = dados.levas.find(l => l.leva === 'PRIMEIRA')?.itens ?? []
	const faltam = primeira.filter(i => !i.documento || !CONTA_PARA_SINALIZAR.has(i.documento.situacao)).length
	const leva =
		faltam === 0 ? 'Primeira leva anexada' : `Primeira leva: faltam ${faltam} de ${primeira.length}`
	return `${leva} · ${aprovados} de ${exigidos} aprovados pelo correspondente`
}
