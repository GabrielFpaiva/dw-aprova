import { useEffect, useState } from 'react'

/** Mais que o segundo clique de quem clicou duas vezes; menos que o tempo de ler o nome do lead novo. */
export const ESPERA_DO_TOQUE_MS = 1_000

/**
 * O que aparece ou muda de lugar sozinho não responde ao toque no primeiro segundo: o dedo pode já estar a caminho.
 * Com dois envios abertos, o segundo toque no Aceitar do primeiro caía no Aceitar do seguinte, e o corretor aceitava um
 * lead que não leu (review da #442 na folha do celular; depois, no painel do computador).
 *
 * `lugar` diz onde o elemento está; a troca recomeça a espera já no mesmo render, sem um quadro em que o clique passe.
 */
export function useAssentado(lugar: string | number = 0): boolean {
	const [assentadoEm, setAssentadoEm] = useState<string | number | null>(null)
	useEffect(() => {
		const espera = setTimeout(() => setAssentadoEm(lugar), ESPERA_DO_TOQUE_MS)
		return () => clearTimeout(espera)
	}, [lugar])
	return assentadoEm === lugar
}
