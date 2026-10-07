/**
 * A forma abstrata de casa da cena 4: duas diagonais e uma base.
 *
 * `pathLength="1"` normaliza o comprimento para que o CSS possa consumir `--p-casa`
 * diretamente em `stroke-dashoffset`, sem precisar medir o path em JavaScript.
 * Decorativa: quem não vê a tela não perde informação nenhuma.
 */
export function TracoCasa() {
	return (
		<svg className="traco-casa" viewBox="0 0 100 100" fill="none" aria-hidden="true">
			<path
				d="M4 66 L50 20 L96 66 M14 94 H86"
				pathLength="1"
				stroke="var(--color-navy)"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	)
}
