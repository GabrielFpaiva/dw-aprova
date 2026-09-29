/**
 * Ícones desenhados no traço do Lucide (stroke 2, cantos redondos).
 * O handoff restringe a biblioteca a Lucide; enquanto `lucide-react` não entra como
 * dependência, estes três seguem a mesma métrica para não destoar.
 *
 * `aria-hidden` fica explícito em cada svg, e não vindo de um objeto espalhado, porque
 * o lint precisa enxergar que são decorativos sem `<title>`.
 */

type Props = { tamanho?: number }

const traco = {
	viewBox: '0 0 24 24',
	fill: 'none',
	stroke: 'currentColor',
	strokeLinecap: 'round' as const,
	strokeLinejoin: 'round' as const,
}

export function IconeZap({ tamanho = 24 }: Props) {
	return (
		<svg {...traco} width={tamanho} height={tamanho} strokeWidth={2} aria-hidden="true">
			<path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.9-.9L3 21l1.9-5a8.4 8.4 0 0 1-.9-3.9 8.5 8.5 0 0 1 8.4-9 8.5 8.5 0 0 1 8.6 8.4z" />
		</svg>
	)
}

export function IconeCheque({ tamanho = 14 }: Props) {
	return (
		<svg {...traco} width={tamanho} height={tamanho} strokeWidth={2.6} aria-hidden="true">
			<path d="M20 6 9 17l-5-5" />
		</svg>
	)
}
