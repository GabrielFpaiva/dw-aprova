'use client'

import { useEffect, useState } from 'react'

/**
 * O valor, só depois de parar de mudar por `ms`. A busca da A15 ia à API a cada letra — e, com o
 * esqueleto de antes, desmontava o próprio campo no meio da digitação (varredura de 28/09).
 */
export function useAtrasado<T>(valor: T, ms = 300): T {
	const [atrasado, setAtrasado] = useState(valor)
	useEffect(() => {
		const tempo = setTimeout(() => setAtrasado(valor), ms)
		return () => clearTimeout(tempo)
	}, [valor, ms])
	return atrasado
}
