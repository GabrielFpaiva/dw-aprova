'use client'

import { useSyncExternalStore } from 'react'
import { LARGURA_DA_GAVETA } from './gavetaDaNavbar'

const CONSULTA = `(max-width: ${LARGURA_DA_GAVETA}px)`

function assinar(mudou: () => void) {
	const media = window.matchMedia(CONSULTA)
	media.addEventListener('change', mudou)
	return () => media.removeEventListener('change', mudou)
}

/**
 * Se a janela tem a largura do celular (até 900 px, a mesma da gaveta e dos cartões). Só para o que existe ou não
 * conforme a largura, como a folha do lead novo: um diálogo escondido pelo CSS prenderia o foco sem ninguém ver.
 */
export function useNoCelular(): boolean {
	return useSyncExternalStore(
		assinar,
		() => window.matchMedia(CONSULTA).matches,
		() => false,
	)
}
