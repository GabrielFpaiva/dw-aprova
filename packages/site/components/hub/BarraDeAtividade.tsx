'use client'

import { AnimatePresence, motion } from 'motion/react'
import { useAtividade } from '@/lib/hub/atividade'

/**
 * A barra fina do topo enquanto o Hub trabalha sem esqueleto na tela: uma ação chamando a API, ou
 * uma leitura relendo com o dado anterior à vista (varredura de 28/09). É o trilho do splash
 * (`dwhub-trilho`) esticado na largura da janela. Entra com 150 ms de atraso, para uma leitura
 * instantânea não piscar.
 */
export function BarraDeAtividade() {
	const ativa = useAtividade()
	return (
		<AnimatePresence>
			{ativa ? (
				<motion.div
					className="dwhub-barra-de-atividade"
					role="progressbar"
					aria-label="Atualizando"
					initial={{ opacity: 0 }}
					animate={{ opacity: 1, transition: { delay: 0.15, duration: 0.15 } }}
					exit={{ opacity: 0, transition: { duration: 0.2 } }}
				>
					<span className="dwhub-barra-de-atividade-trilho" />
				</motion.div>
			) : null}
		</AnimatePresence>
	)
}
