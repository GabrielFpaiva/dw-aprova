import type { ReactNode } from 'react'

/**
 * Uma parada da trilha.
 *
 * O ponto e a numeracao sao decorativos — a hierarquia que o leitor de tela percorre e o
 * `<h3>` do capitulo. `data-lado` alterna os marcos no desktop, o que da a leitura de mapa;
 * no mobile todos caem a direita da linha.
 */
export function Marco({
	indice,
	kicker,
	titulo,
	children,
	lado,
}: {
	indice: number
	kicker: string
	titulo: string
	children: ReactNode
	lado: 'esquerda' | 'direita'
}) {
	return (
		<article className="marco" data-marco={indice} data-lado={lado}>
			<span className="marco-ponto" aria-hidden="true">
				{String(indice + 1).padStart(2, '0')}
			</span>
			<div className="marco-corpo">
				<p className="story-kicker">{kicker}</p>
				<h3>{titulo}</h3>
				{children}
			</div>
		</article>
	)
}
