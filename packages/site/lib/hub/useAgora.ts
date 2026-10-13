'use client'

import { useEffect, useState } from 'react'
import { agoraPeloServidor, type BaseDoRelogio } from './envioDoLead'

/**
 * O relógio da tela, que anda sozinho a cada `intervaloMs`: o prazo de 5 minutos do envio do lead (task 63)
 * some da tela quando passa, sem esperar a próxima leitura, e a ação que a API já recusaria sai junto.
 */
export function useAgora(intervaloMs: number): Date {
	const [agora, setAgora] = useState(() => new Date())
	useEffect(() => {
		const relogio = setInterval(() => setAgora(new Date()), intervaloMs)
		return () => clearInterval(relogio)
	}, [intervaloMs])
	return agora
}

/**
 * Quando cada `agora` de leitura foi visto pela primeira vez nesta aba (`performance.now()`): a leitura em
 * cache que outra tela montar depois conta do instante em que chegou, não do render novo. Poucas entradas:
 * uma por leitura viva.
 */
const vistoEm = new Map<string, number>()
const TETO_DE_BASES = 20

function baseDe(agoraDoServidor: string | Date | undefined): BaseDoRelogio | null {
	if (!agoraDoServidor) return null
	const chave = agoraDoServidor instanceof Date ? agoraDoServidor.toISOString() : agoraDoServidor
	const servidorMs = new Date(chave).getTime()
	if (Number.isNaN(servidorMs)) return null
	let recebidoEmMs = vistoEm.get(chave)
	if (recebidoEmMs === undefined) {
		recebidoEmMs = performance.now()
		vistoEm.set(chave, recebidoEmMs)
		if (vistoEm.size > TETO_DE_BASES) vistoEm.delete(vistoEm.keys().next().value as string)
	}
	return { servidorMs, recebidoEmMs }
}

/**
 * O relógio da tela contado a partir do `agora` que a leitura trouxe (review da #189): o prazo de 5 minutos
 * do envio do lead não depende do relógio do aparelho. Sem o `agora` (a API de antes), o do aparelho.
 */
export function useAgoraDoServidor(agoraDoServidor: string | Date | undefined, intervaloMs: number): Date {
	// o `useAgora` só faz a tela andar a cada volta; o instante é o do render. O dele chegava até uma volta
	// atrasado, e logo depois de um envio a A02 mostrava "6 min" para um prazo de 5 (task 100)
	useAgora(intervaloMs)
	return agoraPeloServidor(baseDe(agoraDoServidor), performance.now(), new Date())
}
