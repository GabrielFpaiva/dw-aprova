'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NAVEGACAO, WHATSAPP } from '@/lib/conteudo'
import { sentidoEntre } from '@/lib/transicao'

/**
 * Barra de navegação.
 *
 * A landing é da imobiliária e só dela. O DW Aprova não aparece em lugar nenhum aqui
 * enquanto o aplicativo não for lançado, e o botão leva ao WhatsApp dos corretores —
 * não a download, não a cadastro.
 *
 * Vive sempre sobre imagem escura — o vídeo da dobra e as capas sangrando das rotas
 * internas —, e por isso tem um desenho só. É o mesmo componente em todas elas para que a
 * página atual continue marcada onde quer que a pessoa esteja.
 *
 * É também o único lugar do site com link interno, e por isso é daqui que sai o sentido da
 * troca de página: o clique escreve `data-sentido` no `<html>` e a navegação segue normal.
 * A animação em si é da `TrocaDeRota`. Escrever o atributo é síncrono e acontece antes de o
 * `Link` navegar, então a rota nova já nasce sabendo de que lado entrar.
 */
export function Barra() {
	const rota = usePathname()

	const marcarSentido = (destino: string) => {
		const sentido = sentidoEntre(rota, destino)
		if (sentido) document.documentElement.dataset.sentido = sentido
	}

	return (
		<div className="barra">
			<div className="barra-conteudo">
				<Link href="/" className="marca-dw" onClick={() => marcarSentido('/')}>
					<Image src="/brand/logo.png" alt="DW Imóveis — Início" width={56} height={56} priority />
				</Link>

				<nav aria-label="Seções">
					{NAVEGACAO.map(item => (
						<Link
							key={item.href}
							href={item.href}
							aria-current={rota === item.href ? 'page' : undefined}
							onClick={() => marcarSentido(item.href)}
						>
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
