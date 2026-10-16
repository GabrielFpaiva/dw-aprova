import { useCallback, useRef, useState } from 'react'

export type ResultadoDaAcao<T> = { executou: true; valor: T } | { executou: false }

/**
 * Uma ação por vez, com a trava **síncrona**: dois toques no mesmo tick passam por um `isPending` (que é estado e só
 * muda no render seguinte), e dois `identificar` mandariam dois e-mails, matando o primeiro código (I6 da revisão).
 */
export function criarTravaUnica() {
	let ocupada = false
	return {
		ocupada: () => ocupada,
		async executar<T>(acao: () => Promise<T>): Promise<ResultadoDaAcao<T>> {
			if (ocupada) return { executou: false }
			ocupada = true
			try {
				return { executou: true, valor: await acao() }
			} finally {
				ocupada = false
			}
		},
	}
}

/** O botão que chama a API: `ocupado` gira o controle, e o segundo toque não passa. */
export function useAcaoUnica<A extends unknown[], T>(acao: (...args: A) => Promise<T>) {
	const trava = useRef(criarTravaUnica())
	const [ocupado, setOcupado] = useState(false)
	const executar = useCallback(
		async (...args: A): Promise<ResultadoDaAcao<T>> => {
			if (trava.current.ocupada()) return { executou: false }
			setOcupado(true)
			try {
				return await trava.current.executar(() => acao(...args))
			} finally {
				setOcupado(false)
			}
		},
		[acao],
	)
	return { executar, ocupado }
}
