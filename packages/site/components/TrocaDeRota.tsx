'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'

/**
 * A entrada deslizante de cada rota.
 *
 * O `key` é o caminho: quando ele muda, o React monta uma árvore nova, e uma árvore nova é
 * o que faz o CSS tocar a animação de novo. Sem isso o navegador reusa os nós e nada se
 * move.
 *
 * A animação é só de entrada, e é de propósito. A tentativa anterior usava a API nativa de
 * view transitions para deslizar a página que sai junto com a que entra; ela trava, porque
 * o `startViewTransition` suspende o paint do documento e o router do App Router nunca
 * commita a rota nova enquanto isso — a promessa só era solta pelo tempo limite, e o clique
 * ficava mais de meio segundo congelado antes de qualquer movimento. O caminho oficial para
 * animar as duas ao mesmo tempo é o `<ViewTransition>` do React, que o React 19.2 estável
 * ainda não exporta. Até lá, entrada só: começa no mesmo quadro do clique e nunca segura a
 * navegação.
 */
export function TrocaDeRota({ children }: { children: ReactNode }) {
	const rota = usePathname()

	return (
		<div key={rota} className="troca-rota">
			{children}
		</div>
	)
}
