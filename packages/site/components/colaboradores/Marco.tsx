import type { ReactNode } from 'react'

/**
 * Uma parada da trilha.
 *
 * O ponto e a numeração são decorativos — a hierarquia que o leitor de tela percorre é o
 * `<h3>` do capítulo. `data-lado` alterna os marcos no desktop (o eixo no meio, o corpo de um
 * lado e o vazio do outro, como no pen L04.3), o que dá a leitura de mapa; no mobile todos caem
 * à direita da linha.
 *
 * Sem estado e sem controle: o capítulo inteiro está aqui, e quem decide quando ele aparece
 * é a rolagem. Um `Veja mais` encurtava os cards a ponto de caberem três na tela de uma vez,
 * que é justamente o contrário de revelar um por vez.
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
				<p className="lp-rotulo">{kicker}</p>
				<h3>{titulo}</h3>
				{children}
			</div>
		</article>
	)
}
