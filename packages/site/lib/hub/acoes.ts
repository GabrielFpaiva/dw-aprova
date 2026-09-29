'use client'

import { chamarApi } from './api'

export type DecisaoDaSolicitacao = { tipo: 'aprovar' } | { tipo: 'recusar'; motivo: string }

/**
 * A rota e o corpo de uma decisão. Recusar sem motivo não vira pedido: o `RecusarSolicitacao`
 * exige o motivo (422), e o diálogo já não confirma em branco.
 */
export function pedidoDaDecisao(
	id: string,
	decisao: DecisaoDaSolicitacao,
): { caminho: string; corpo: Record<string, string> } | null {
	if (decisao.tipo === 'aprovar') return { caminho: `/solicitacoes/${id}/aprovar`, corpo: {} }
	const motivo = decisao.motivo.trim()
	return motivo ? { caminho: `/solicitacoes/${id}/recusar`, corpo: { motivo } } : null
}

/**
 * Decide uma solicitação. Devolve `false` quando não havia o que mandar (recusa sem motivo). O motivo
 * vem do `DialogoDeMotivo`; até o anexo B (P2 do N6, A06) vinha de um `window.prompt`.
 */
export async function decidirSolicitacao(id: string, decisao: DecisaoDaSolicitacao): Promise<boolean> {
	const pedido = pedidoDaDecisao(id, decisao)
	if (!pedido) return false
	await chamarApi(pedido.caminho, { metodo: 'POST', corpo: pedido.corpo })
	return true
}
