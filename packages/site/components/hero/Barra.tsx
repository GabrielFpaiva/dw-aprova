import Link from 'next/link'
import { NAVEGACAO, WHATSAPP } from '@/lib/conteudo'

/**
 * Barra da dobra. A marca do cabeçalho é a imobiliária — DW Aprova é o aplicativo,
 * destino do botão, não dono do site.
 */
export function Barra() {
	return (
		<div className="barra">
			<span className="marca-dw">
				<i />
				dwimoveisjp
			</span>

			<nav aria-label="Seções" className="hidden gap-[1.85rem] font-semibold text-[#c9d5e6]">
				{NAVEGACAO.map(item => (
					<Link key={item.href} href={item.href}>
						{item.rotulo}
					</Link>
				))}
			</nav>

			<a className="btn btn-cta btn-pill" href={WHATSAPP}>
				Falar conosco
			</a>
		</div>
	)
}
