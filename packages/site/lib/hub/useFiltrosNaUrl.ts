'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
	type ConsultaDaUrl,
	criarTrocaDeFiltros,
	lerTexto,
	type MudancaDeFiltros,
	textoDaBusca,
} from './filtrosNaUrl'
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
	/** Parte do que já foi mandado e ainda não chegou à URL (`criarTrocaDeFiltros`). */
	const troca = useRef(criarTrocaDeFiltros())
	// cada URL nova chega à troca: é como ela sabe o que das escritas dela já chegou
	useEffect(() => troca.current.observar(consulta), [consulta])
	const trocar = useCallback(
		(mudancas: MudancaDeFiltros) => {
			const destino = troca.current(rota, atual.current, mudancas)
			if (destino) navegar(destino, { substituir: true, rolar: false })
		},
		[rota],
	)
	return { consulta, trocar }
}

/**
 * A busca da lista: o campo responde a cada letra; a URL e a leitura, só depois de parar de digitar
 * (`useAtrasado`). `aplicada` é o texto que vai à API, cortado no que ela aceita (`textoDaBusca`).
 *
 * O campo segue a URL quando outro a muda — o "Clientes" da navbar na própria tela, o Voltar —, senão
 * ele devolveria à URL o texto antigo e a busca não sairia nunca (revisão da task 20).
 */
export function useBuscaNaUrl(
	consulta: ConsultaDaUrl,
	trocar: (mudancas: MudancaDeFiltros) => void,
	chave = 'busca',
): { texto: string; aoMudar: (texto: string) => void; aplicada: string } {
	const naUrl = lerTexto(consulta, chave)
	const [texto, aoMudar] = useState(naUrl)
	/** O valor da URL no render anterior: quando muda, alguém escreveu nela. */
	const vista = useRef(naUrl)
	/** O que esta busca mandou escrever e a URL ainda não mostrou, em ordem. */
	const aCaminho = useRef<string[]>([])
	if (naUrl !== vista.current) {
		vista.current = naUrl
		const minha = aCaminho.current.indexOf(naUrl)
		// a própria escrita chegando (e as anteriores a ela, que o router já passou)
		if (minha >= 0) aCaminho.current = aCaminho.current.slice(minha + 1)
		else {
			// outro mudou a URL: o campo a segue, e o que ainda ia ser escrito não vale mais
			aCaminho.current = []
			if (textoDaBusca(texto) !== naUrl) aoMudar(naUrl)
		}
	}
	const aplicada = useAtrasado(textoDaBusca(texto))
	const trocarAtual = useRef(trocar)
	trocarAtual.current = trocar
	useEffect(() => {
		const ultimo = aCaminho.current.at(-1) ?? vista.current
		if (aplicada === ultimo) return
		aCaminho.current = [...aCaminho.current, aplicada]
		trocarAtual.current({ [chave]: aplicada || null })
	}, [aplicada, chave])
	return { texto, aoMudar, aplicada }
}
