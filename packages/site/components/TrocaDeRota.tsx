'use client'

import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { descartarSaida, iniciarSaida } from '@/lib/saida'
import { anotarVoltaDoNavegador, type Entrada, tomarEntrada } from '@/lib/transicao'

/**
 * O Hub inteiro divide uma chave só: remontar a árvore a cada rota refazia o guard e a leitura do
 * perfil (a splash voltava) e desmontava a navbar. Ele anima a troca por conta própria (`TelaHub`).
 */
export function chaveDaRota(rota: string): string {
	return rota === '/dwhub' || rota.startsWith('/dwhub/') ? '/dwhub' : rota
}

/**
 * A entrada deslizante de cada rota.
 *
 * O `key` é o caminho: quando ele muda, o React monta uma árvore nova, e uma árvore nova é
 * o que faz o CSS tocar a animação de novo. Sem isso o navegador reusa os nós e nada se
 * move.
 *
 * A animação é só de entrada, e é de propósito. Duas tentativas de deslizar a página que sai
 * junto com a que entra ficaram no caminho:
 *
 * - A API nativa (`document.startViewTransition` à mão) congelava o clique por mais de meio
 *   segundo: ela suspende a pintura do documento, e o router do App Router nunca commitava a
 *   rota nova enquanto isso — a promessa só era solta pelo tempo limite.
 * - O `<ViewTransition>` do React, que o Next 16.3 já entrega pelo React canary do App Router,
 *   não congela desse jeito, mas também não começa no clique: medido em 29/09 (build de
 *   produção, Chromium headless, 1280×800), o primeiro quadro com movimento veio 170 a 300 ms
 *   depois do clique, e nesse intervalo a tela ficou parada — nenhum quadro pintado. Sem
 *   transição nenhuma, a rota nova pinta 21 a 27 ms depois do clique. A pausa é da própria API:
 *   ela precisa pintar e capturar a página velha antes de trocar, e uma transição vazia, sem
 *   React, já custava de 55 a 170 ms na mesma máquina.
 *
 * A página nova começa a se mover no quadro em que pinta e nunca segura a navegação. A que sai
 * não é guardada pelo React: a barra a copia no clique (`lib/saida.ts`), e a cópia desliza para
 * o lado oposto no mesmo quadro em que esta entra. O sentido vem da barra (`anotarTroca`): a
 * página nova entra pelo lado do item clicado. Voltar e avançar do navegador só esmaecem, sem
 * cópia, e a primeira carga não anima.
 */
export function TrocaDeRota({ children }: { children: ReactNode }) {
	const rota = usePathname()

	useEffect(() => {
		window.addEventListener('popstate', anotarVoltaDoNavegador)
		return () => window.removeEventListener('popstate', anotarVoltaDoNavegador)
	}, [])

	return <Moldura key={chaveDaRota(rota)}>{children}</Moldura>
}

function Moldura({ children }: { children: ReactNode }) {
	const moldura = useRef<HTMLDivElement>(null)
	// `undefined` = ainda não tomou. O ref sobrevive ao efeito duplo do modo estrito, que
	// senão tomaria a entrada na primeira passada e acharia vazio na segunda.
	const entrada = useRef<Entrada | null | undefined>(undefined)

	// Antes da primeira pintura da rota nova: o atributo já está lá quando o navegador calcula o
	// estilo, e a animação começa no mesmo quadro em que a página aparece.
	useLayoutEffect(() => {
		if (entrada.current === undefined) entrada.current = tomarEntrada()
		const el = moldura.current
		if (el && entrada.current) el.dataset.entrada = entrada.current
		// a cópia da página que saiu (`lib/saida.ts`) anda junto com esta; sem sentido, não há cópia
		if (entrada.current === 'avanca' || entrada.current === 'volta') iniciarSaida()
		else descartarSaida()
	}, [])

	return (
		<div ref={moldura} className="troca-rota">
			{children}
		</div>
	)
}
