'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { type ConsultaDaUrl, comFiltros, lerTexto, type MudancaDeFiltros } from './filtrosNaUrl'
import { navegar } from './navegacao'
import { useAtrasado } from './useAtrasado'

/**
 * Os filtros da tela, lidos da URL, e como trocá-los. A troca é pelo router (`navegar`), sem recarregar
 * a página, e substitui a entrada do histórico: o Voltar leva à tela anterior, não ao filtro anterior.
 *
 * Usa `useSearchParams`: a página que monta a tela embrulha em `<Suspense>`.
 */
export function useFiltrosNaUrl(): { consulta: ConsultaDaUrl; trocar: (mudancas: MudancaDeFiltros) => void } {
	const consulta = useSearchParams()
	const rota = usePathname()
	/** A consulta da vez: a troca que chega atrasada (a busca) não pode apagar um filtro trocado antes. */
	const atual = useRef<ConsultaDaUrl>(consulta)
	atual.current = consulta
	const trocar = useCallback(
		(mudancas: MudancaDeFiltros) => {
			const destino = comFiltros(rota, atual.current, mudancas)
			const agora = comFiltros(rota, atual.current, {})
			if (destino !== agora) navegar(destino, { substituir: true })
		},
		[rota],
	)
	return { consulta, trocar }
}

/**
 * A busca da lista: o campo responde a cada letra; a URL e a leitura, só depois de parar de digitar
 * (`useAtrasado`). `aplicada` é o texto que vai à API.
 */
export function useBuscaNaUrl(
	consulta: ConsultaDaUrl,
	trocar: (mudancas: MudancaDeFiltros) => void,
	chave = 'busca',
): { texto: string; aoMudar: (texto: string) => void; aplicada: string } {
	const [texto, aoMudar] = useState(() => lerTexto(consulta, chave))
	const aplicada = useAtrasado(texto.trim())
	const naUrl = lerTexto(consulta, chave)
	const trocarAtual = useRef(trocar)
	trocarAtual.current = trocar
	useEffect(() => {
		if (aplicada !== naUrl) trocarAtual.current({ [chave]: aplicada || null })
	}, [aplicada, naUrl, chave])
	return { texto, aoMudar, aplicada }
}
