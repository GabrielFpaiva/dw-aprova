'use client'

import { type ReactNode, useEffect, useId, useState } from 'react'

/**
 * Uma parada da trilha.
 *
 * O ponto e a numeração são decorativos — a hierarquia que o leitor de tela percorre é o
 * `<h3>` do capítulo. `data-lado` alterna os marcos no desktop, o que dá a leitura de mapa;
 * no mobile todos caem à direita da linha.
 *
 * O `Veja mais` só aparece depois que o componente monta, e só então a parte longa passa a
 * ficar recolhida. Sem JavaScript não há botão e o texto inteiro aparece de uma vez —
 * botão que não faz nada é pior que botão nenhum. Quem é a pessoa nunca depende de clique:
 * retrato, cargo e frase ficam sempre visíveis, e só a história longa espera ser pedida.
 *
 * O recolhimento não depende de `prefers-reduced-motion`: quem pede menos movimento perde a
 * transição de altura, não o controle.
 */
export function Marco({
	indice,
	kicker,
	titulo,
	resumo,
	children,
	lado,
}: {
	indice: number
	kicker: string
	titulo: string
	/** o que fica sempre visível: identifica a pessoa sem exigir gesto nenhum */
	resumo: ReactNode
	/** o que o `Veja mais` revela */
	children: ReactNode
	lado: 'esquerda' | 'direita'
}) {
	const [montado, setMontado] = useState(false)
	const [aberto, setAberto] = useState(false)
	const id = useId()

	useEffect(() => setMontado(true), [])

	return (
		<article className="marco" data-marco={indice} data-lado={lado}>
			<span className="marco-ponto" aria-hidden="true">
				{String(indice + 1).padStart(2, '0')}
			</span>
			<div className="marco-corpo">
				<p className="story-kicker">{kicker}</p>
				<h3>{titulo}</h3>
				{resumo}

				<div className="marco-extra" id={id} data-recolhivel={montado} data-aberto={aberto}>
					{children}
				</div>

				{montado ? (
					<button
						type="button"
						className="marco-mais"
						aria-expanded={aberto}
						aria-controls={id}
						onClick={() => setAberto(a => !a)}
					>
						{aberto ? 'Ver menos' : 'Veja mais'}
						<span aria-hidden>{aberto ? '↑' : '↓'}</span>
					</button>
				) : null}
			</div>
		</article>
	)
}
