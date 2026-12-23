'use client'

import { CircleCheck } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { useEffect } from 'react'
import { ENTRADA_DO_AVISO, semDeslize } from '@/lib/hub/movimento'

/** Quanto tempo o aviso fica na tela antes de sumir sozinho. */
export const DURACAO_DO_AVISO_MS = 5000

/**
 * O aviso de sucesso do Hub, no mesmo lugar do aviso de erro (`dwhub-erro-flutuante`: embaixo, no
 * centro), em verde. Sobe de baixo (`ENTRADA_DO_AVISO`), some sozinho em 5 s e anuncia o texto por
 * `role="status"` para o leitor de tela.
 *
 * `chave` muda a cada aviso novo: um segundo anexo com o mesmo texto reinicia o tempo em vez de
 * sumir antes da hora.
 */
export function AvisoFlutuante({
	texto,
	chave,
	aoSumir,
	semPapel = false,
	acao,
}: {
	/** Sem texto, nada na tela. */
	texto: string | null
	chave?: number
	aoSumir: () => void
	/**
	 * A região viva sem o `role="status"` (só `aria-live`), para o aviso do layout (`AvisoDoHub`), que
	 * está em toda tela: o leitor de tela anuncia igual, e o "status" da tela continua um só.
	 */
	semPapel?: boolean
	/** Um botão no aviso, como o "Desfazer" da pausa na distribuição (21/12). Some junto com o aviso. */
	acao?: { rotulo: string; aoClicar: () => void }
}) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: `chave` reinicia o tempo de um aviso repetido
	useEffect(() => {
		if (!texto) return
		const tempo = setTimeout(aoSumir, DURACAO_DO_AVISO_MS)
		return () => clearTimeout(tempo)
	}, [texto, chave, aoSumir])
	// com o movimento reduzido, só esmaece: o deslize viria na hora, num pulo (`semDeslize`)
	const reduzido = useReducedMotionConfig()

	return (
		<div className="dwhub-aviso-flutuante-lugar" role={semPapel ? undefined : 'status'} aria-live="polite">
			<AnimatePresence>
				{texto ? (
					<motion.p
						key={chave ?? texto}
						className="dwhub-aviso-flutuante"
						data-tom="green"
						{...(reduzido ? AVISO_SEM_DESLIZE : ENTRADA_DO_AVISO)}
					>
						<CircleCheck size={19} aria-hidden />
						<span>{texto}</span>
						{acao ? (
							<button type="button" className="dwhub-aviso-flutuante-acao" onClick={acao.aoClicar}>
								{acao.rotulo}
							</button>
						) : null}
					</motion.p>
				) : null}
			</AnimatePresence>
		</div>
	)
}

const AVISO_SEM_DESLIZE = semDeslize(ENTRADA_DO_AVISO)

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
