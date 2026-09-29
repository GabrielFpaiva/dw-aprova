'use client'

import { CircleCheck } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect } from 'react'

/** Quanto tempo o aviso fica na tela antes de sumir sozinho. */
export const DURACAO_DO_AVISO_MS = 5000

/**
 * O aviso de sucesso do Hub, no mesmo lugar do aviso de erro (`dwhub-erro-flutuante`: embaixo, no
 * centro), em verde. Sobe de baixo com uma mola curta, some sozinho em 5 s e anuncia o texto por
 * `role="status"` para o leitor de tela.
 *
 * `chave` muda a cada aviso novo: um segundo anexo com o mesmo texto reinicia o tempo em vez de
 * sumir antes da hora.
 */
export function AvisoFlutuante({
	texto,
	chave,
	aoSumir,
}: {
	/** Sem texto, nada na tela. */
	texto: string | null
	chave?: number
	aoSumir: () => void
}) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: `chave` reinicia o tempo de um aviso repetido
	useEffect(() => {
		if (!texto) return
		const tempo = setTimeout(aoSumir, DURACAO_DO_AVISO_MS)
		return () => clearTimeout(tempo)
	}, [texto, chave, aoSumir])

	return (
		<div className="dwhub-aviso-flutuante-lugar" role="status" aria-live="polite">
			<AnimatePresence>
				{texto ? (
					<motion.p
						key={chave ?? texto}
						className="dwhub-aviso-flutuante"
						data-tom="green"
						initial={{ opacity: 0, y: 16, scale: 0.96 }}
						animate={{ opacity: 1, y: 0, scale: 1 }}
						exit={{ opacity: 0, y: 8, transition: { duration: 0.18 } }}
						transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.7 }}
					>
						<CircleCheck size={19} aria-hidden />
						<span>{texto}</span>
					</motion.p>
				) : null}
			</AnimatePresence>
		</div>
	)
}

/**
 * O erro de uma ação da tela, no mesmo lugar do aviso (`dwhub-erro-flutuante`, que a B08, a C02 e a
 * D03 já usavam). Fica até a próxima ação: uma falha não some antes de ser lida.
 */
export function ErroFlutuante({ texto }: { texto?: string | null }) {
	return texto ? (
		<p className="dwhub-erro dwhub-erro-flutuante" role="alert">
			{texto}
		</p>
	) : null
}
