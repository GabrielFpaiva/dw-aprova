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

export function IconeSeta({ tamanho = 20, lado = 'direita' }: Props & { lado?: 'esquerda' | 'direita' }) {
	return (
		<svg {...traco} width={tamanho} height={tamanho} strokeWidth={2.4} aria-hidden="true">
			<path d={lado === 'esquerda' ? 'M15 18 9 12l6-6' : 'm9 18 6-6-6-6'} />
		</svg>
	)
}

/**
 * Marca do WhatsApp, do arquivo oficial (svgrepo). Não segue o traço do Lucide de
 * propósito: é logo de terceiro, e redesenhar marca alheia no nosso traço descaracteriza
 * o sinal que a pessoa reconhece de longe.
 */
export function MarcaWhatsApp({ tamanho = 56 }: Props) {
	return (
		<svg viewBox="0 0 32 32" width={tamanho} height={tamanho} fill="none" aria-hidden="true">
			<title>WhatsApp</title>
			<path
				d="M28 16c0 6.6274-5.3726 12-12 12-2.5278 0-4.8731-.7816-6.80734-2.1163L5.09091 26.9091 6.16576 22.8784C4.80092 20.9307 4 18.5589 4 16 4 9.37258 9.37258 4 16 4c6.6274 0 12 5.37258 12 12z"
				fill="url(#zap-verde)"
			/>
			<path
				fillRule="evenodd"
				clipRule="evenodd"
				d="M16 30c7.732 0 14-6.268 14-14S23.732 2 16 2 2 8.26801 2 16c0 2.5109.661 4.8674 1.81847 6.905L2 30l7.31486-1.6962C11.3014 29.3854 13.5789 30 16 30zm0-2.1538c6.5425 0 11.8462-5.3037 11.8462-11.8462 0-6.54245-5.3037-11.84615-11.8462-11.84615C9.45755 4.15385 4.15385 9.45755 4.15385 16c0 2.5261.79065 4.8675 2.13799 6.7902L5.23077 26.7692l4.04916-1.0123C11.1894 27.0746 13.5046 27.8462 16 27.8462z"
				fill="#fff"
			/>
			<path
				d="M12.5 9.49989c-.3328-.66858-.8435-.60939-1.3593-.60939-.9219 0-2.35935 1.10428-2.35935 3.1595 0 1.6843.7422 3.528 3.24315 6.2861 2.4136 2.6618 5.585 4.0387 8.2178 3.9918 2.6328-.0468 3.1745-2.3125 3.1745-3.0776 0-.3391-.2105-.5083-.3554-.5543-.8972-.4306-2.552-1.2329-2.9285-1.3836-.3765-.1507-.5731.0532-.6953.1641-.3414.3253-1.0182 1.2843-1.25 1.5-.2317.2157-.5772.1065-.721.025-.5291-.2123-1.9636-.8504-3.107-1.9589-1.4142-1.3708-1.4972-1.8425-1.7636-2.2623-.2131-.3359-.0567-.5419.0213-.632.3047-.3515.7254-.8943.9141-1.164.1886-.2698.0389-.6793-.051-.9343-.3865-1.097-.714-2.01531-.9803-2.55011z"
				fill="#fff"
			/>
			<defs>
				<linearGradient id="zap-verde" x1="26.5" y1="7" x2="4" y2="28" gradientUnits="userSpaceOnUse">
					<stop stopColor="#5BD066" />
					<stop offset="1" stopColor="#27B43E" />
				</linearGradient>
			</defs>
		</svg>
	)
}
