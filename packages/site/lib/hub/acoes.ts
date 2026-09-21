'use client'

import { chamarApi } from './api'

/**
 * Decide uma troca ou um cancelamento. Devolve `false` quando a pessoa desistiu (recusar sem
 * motivo). O motivo vem de um `prompt` nativo: o pen não desenha onde escrevê-lo — lacuna de
 * desenho registrada na PR, a trocar por um diálogo quando ele existir.
 */
export async function decidirSolicitacao(id: string, decisao: 'aprovar' | 'recusar'): Promise<boolean> {
	if (decisao === 'aprovar') {
		await chamarApi(`/solicitacoes/${id}/aprovar`, { metodo: 'POST', corpo: {} })
		return true
	}
	const motivo = window.prompt('Motivo da recusa')?.trim()
	if (!motivo) return false
	await chamarApi(`/solicitacoes/${id}/recusar`, { metodo: 'POST', corpo: { motivo } })
	return true
}
