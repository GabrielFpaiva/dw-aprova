'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { aquecerCapas } from '@/lib/capas'
import { NAVEGACAO, WHATSAPP } from '@/lib/conteudo'
import { prepararSaida } from '@/lib/saida'
import { anotarTroca } from '@/lib/transicao'
import { IndicadorDeCarga } from './IndicadorDeCarga'

/**
 * Barra de navegação.
 *
 * A landing é da imobiliária e só dela. O DW Aprova não aparece em lugar nenhum aqui
 * enquanto o aplicativo não for lançado, e o botão leva ao WhatsApp dos corretores —
 * não a download, não a cadastro.
 *
 * Fundo branco em todas as rotas (spec da landing de 06/10): a home deixou de abrir sobre
 * imagem escura. É o mesmo componente em todas elas para que a página atual continue marcada
 * onde quer que a pessoa esteja.
 *
 * É também o único lugar do site com link interno, e por isso é daqui que sai o sentido da
 * troca de página: o clique anota o sentido (`anotarTroca`) e a navegação segue normal. A
 * animação em si é da `TrocaDeRota`, que lê a anotação quando a rota nova monta. Anotar é
 * síncrono e acontece antes de o `Link` navegar, e é também aí que a página atual é copiada
 * para poder sair deslizando (`prepararSaida`).
 *
 * Por estar em toda rota, ela também baixa adiantado a foto de capa das outras (`aquecerCapas`),
 * para a página nova não entrar deslizando sem a foto.
 */
export function Barra() {
	const rota = usePathname()
	useEffect(() => aquecerCapas(rota), [rota])
	const marcar = (destino: string) => () => {
		anotarTroca(rota, destino)
		prepararSaida(rota, destino)
	}

	return (
		<div className="barra">
			<div className="barra-conteudo">
				<Link href="/" className="marca-dw" onClick={marcar('/')}>
					<Image
						src="/brand/logo-marca-claro.png"
						alt="DW Imóveis — Início"
						width={91}
						height={44}
						priority
					/>
					<IndicadorDeCarga />
				</Link>

				<nav aria-label="Seções">
					{NAVEGACAO.map(item => (
						<Link
							key={item.href}
							href={item.href}
							aria-current={rota === item.href ? 'page' : undefined}
							onClick={marcar(item.href)}
						>
							{item.rotulo}
							<IndicadorDeCarga />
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
