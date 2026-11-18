/**
 * O botão "Mais recentes / Mais antigos" das listas de leads (A02 do Gerente e B02 do Corretor, pedido da Jhulyenne
 * em 17/11): o lead cadastrado por último ficava na última página. A ordem é pela entrada do lead e quem ordena é a
 * API; ela mora na URL (`?ordem=ANTIGOS`) e, sem ela, a lista vem pelos mais recentes, que é o que se procura.
 * A lista e a ordem do `ORDENS_DA_FILA` da API (`leadsDoGerente.test.ts` compara).
 */
export const ORDENS_DOS_LEADS = [
	{ id: 'RECENTES', rotulo: 'Mais recentes' },
	{ id: 'ANTIGOS', rotulo: 'Mais antigos' },
] as const
export type OrdemDosLeads = (typeof ORDENS_DOS_LEADS)[number]['id']

export const ORDEM_PADRAO_DOS_LEADS: OrdemDosLeads = 'RECENTES'

/** A ordem da URL; sem ela, ou com uma que a tela não conhece, a padrão. */
export const lerOrdemDosLeads = (valor: string | null): OrdemDosLeads =>
	ORDENS_DOS_LEADS.find(o => o.id === valor)?.id ?? ORDEM_PADRAO_DOS_LEADS

/** O que vai na URL da tela: a padrão não vai, e o link da lista fica como era. */
export const ordemNaUrl = (ordem: OrdemDosLeads): OrdemDosLeads | null =>
	ordem === ORDEM_PADRAO_DOS_LEADS ? null : ordem

/** Um clique no botão troca para a outra. */
export const outraOrdem = (ordem: OrdemDosLeads): OrdemDosLeads =>
	ordem === 'RECENTES' ? 'ANTIGOS' : 'RECENTES'

/** O texto do botão: a ordem em que a lista está. */
export const rotuloDaOrdem = (ordem: OrdemDosLeads): string =>
	ORDENS_DOS_LEADS.find(o => o.id === ordem)?.rotulo ?? ''
