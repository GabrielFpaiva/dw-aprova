'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NAVEGACAO, WHATSAPP } from '@/lib/conteudo'

/**
 * Barra de navegação.
 *
 * A landing é da imobiliária e só dela. O DW Aprova não aparece em lugar nenhum aqui
 * enquanto o aplicativo não for lançado, e o botão leva ao WhatsApp dos corretores —
 * não a download, não a cadastro.
 *
 * Dois temas porque ela vive em dois fundos: sobre o vídeo da dobra e sobre o bege das
 * páginas internas. É o mesmo componente para que a página atual continue marcada onde
 * quer que a pessoa esteja.
 */
export function Barra({ tema = 'escuro' }: { tema?: 'escuro' | 'claro' }) {
	const rota = usePathname()

	return (
		<div className="barra" data-tema={tema}>
			<div className="barra-conteudo">
				<Link href="/" className="marca-dw">
					<i />
					dwimoveisjp
				</Link>

				<nav aria-label="Seções">
					{NAVEGACAO.map(item => (
						<Link key={item.href} href={item.href} aria-current={rota === item.href ? 'page' : undefined}>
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
