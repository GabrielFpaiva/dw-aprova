import Link from 'next/link'
import { NAVEGACAO, WHATSAPP } from '@/lib/conteudo'

/**
 * Barra da dobra.
 *
 * A landing é da imobiliária e só dela. O DW Aprova não aparece em lugar nenhum aqui
 * enquanto o aplicativo não for lançado, e o botão leva ao WhatsApp dos corretores —
 * não a download, não a cadastro.
 */
export function Barra() {
	return (
		<div className="barra">
			<div className="barra-conteudo">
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
		</div>
	)
}
