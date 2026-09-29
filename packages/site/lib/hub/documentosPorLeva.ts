import { diaMes } from './formatar'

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

interface ItemComAcesso {
	documento: { negociacaoId: string | null } | null
	acesso: { alcanca: boolean; porque?: string } | null
	acessoTerminaEm: Date | null
}

/**
 * Os documentos de fora das vagas que a lista do corretor mostra. Com negociação aberta, o de uma
 * negociação anterior sai quando o checklist atual tem vaga do tipo: a vaga vazia já pede o anexo
 * para esta, e ele aparecia como uma segunda linha "Pendente" do mesmo tipo (anexo B, item 28).
 * O de um tipo sem vaga (carteira de trabalho, imposto de renda) fica: é a única linha que o mostra
 * (review da #133). O do onboarding e o da ativa ficam.
 */
export function foraDasVagasVisiveis<
	Item extends { tipo: string; documento: { negociacaoId: string | null } | null },
>(outros: readonly Item[], ativa: string | null, tiposComVaga: Iterable<string>): Item[] {
	if (!ativa) return [...outros]
	const comVaga = new Set(tiposComVaga)
	return outros.filter(
		i => !i.documento?.negociacaoId || i.documento.negociacaoId === ativa || !comVaga.has(i.tipo),
	)
}

/**
 * O selo do prazo de acesso da B09, lido **só das vagas**: um documento de negociação anterior, fora
 * delas, punha "já saíram do seu acesso" com a negociação aberta (anexo B, item 28).
 *
 * A data é a real em que o acesso termina, gravada no encerramento com o prazo da G05 daquele
 * instante — nunca um "30 dias" fixo. Enquanto a negociação vive, o acesso não tem fim marcado.
 */
export function seloDoAcesso(vagas: readonly ItemComAcesso[], ativa: string | null): string {
	const ATIVO = 'Acesso ativo enquanto a negociação estiver aberta'
	if (vagas.some(i => i.acesso?.alcanca === false)) return 'Alguns documentos já saíram do seu acesso'
	if (ativa || vagas.some(i => i.acesso?.alcanca === true && i.acesso.porque === 'NEGOCIACAO_ABERTA'))
		return ATIVO
	const negociacaoId = vagas.find(i => i.documento?.negociacaoId)?.documento?.negociacaoId ?? null
	const fim = vagas.find(i => i.documento?.negociacaoId === negociacaoId)?.acessoTerminaEm ?? null
	return fim ? `Acesso até ${diaMes(fim)}` : ATIVO
}
