'use client'

import { useSyncExternalStore } from 'react'

/**
 * O que está em andamento no Hub sem esqueleto na tela: uma ação que chama a API, ou uma leitura que
 * relê com o dado anterior à vista (depois de uma ação, ou ao trocar de aba). A `TelaHub` desenha a
 * barra fina do topo enquanto houver alguma — sem ela, a tela velha fica parada e parece que o
 * clique não foi (varredura de 28/09).
 */
let emAndamento = 0
const ouvintes = new Set<() => void>()

function avisar() {
	for (const ouvir of ouvintes) ouvir()
}

/** Marca o começo de uma atividade; a função devolvida marca o fim (chamar mais de uma vez não conta). */
export function comecarAtividade(): () => void {
	emAndamento += 1
	avisar()
	let terminou = false
	return () => {
		if (terminou) return
		terminou = true
		emAndamento -= 1
		avisar()
	}
}

export function haAtividade(): boolean {
	return emAndamento > 0
}

function assinar(ouvir: () => void) {
	ouvintes.add(ouvir)
	return () => {
		ouvintes.delete(ouvir)
	}
}

/** Se há alguma atividade em andamento agora, para a barra do topo. */
export function useAtividade(): boolean {
	return useSyncExternalStore(assinar, haAtividade, () => false)
}
