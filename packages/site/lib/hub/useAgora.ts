'use client'

import { useEffect, useState } from 'react'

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
