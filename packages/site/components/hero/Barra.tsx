'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { BotaoDoApp } from '@/components/app/BotaoDoApp'
import { APP } from '@/lib/app'
import { aquecerCapas } from '@/lib/capas'
import { NAVEGACAO, WHATSAPP } from '@/lib/conteudo'
import { prepararSaida } from '@/lib/saida'
import { anotarTroca } from '@/lib/transicao'
import { IndicadorDeCarga } from './IndicadorDeCarga'

/**
 * Barra de navegação.
 *
 * A barra é da imobiliária: o botão leva ao WhatsApp dos corretores. Na home (`acao="app"`, task da LP de 14/12)
 * ele é "Baixar o app": a home leva a baixar o app, e a barra fica sempre à vista. No celular abre a loja do aparelho;
 * no computador desce até a seção do app (`BotaoDoApp`).
 *
 * Sem fundo enquanto a imagem do topo está na tela (rodada "menos branco" de 06/10): `tom="claro"`
 * sobre o céu da home (logo e links escuros), `tom="escuro"` sobre a foto de capa das internas
 * (logo branco e links brancos). Quando a imagem do topo sai da tela, ganha o fundo branco
 * translúcido do quadro "Barra · rolada" do pen. Quem diz isso é um `IntersectionObserver` no
 * sentinela `[data-fim-da-capa]` que a página põe no fim da imagem do topo, sem ouvir a rolagem;
 * sem JavaScript a barra fica no estado do topo. É o mesmo componente em todas as rotas para
 * que a página atual continue marcada onde quer que a pessoa esteja.
 *
 * É também o único lugar do site com link interno, e por isso é daqui que sai o sentido da
 * troca de página: o clique anota o sentido (`anotarTroca`) e a navegação segue normal. A
 * animação em si é da `TrocaDeRota`, que lê a anotação quando a rota nova monta. Anotar é
 * síncrono e acontece antes de o `Link` navegar, e é também aí que a página atual é copiada
 * para poder sair deslizando (`prepararSaida`).
 *
 * Por estar em toda rota, ela também baixa adiantado a foto de capa das outras (`aquecerCapas`),
 * para a página nova não entrar deslizando sem a foto: o mesmo `srcSet` e o mesmo `sizes` que a
 * capa pede ao otimizador, depois do `load` e fora de economia de dados e de conexão lenta. O
 * efeito devolve o cancelamento: trocar de rota antes do `load` não deixa aquecimento pendurado.
 */
export function Barra({
	tom = 'claro',
	acao = 'whatsapp',
}: {
	tom?: 'claro' | 'escuro'
	acao?: 'whatsapp' | 'app'
}) {
	const rota = usePathname()
	const raiz = useRef<HTMLDivElement>(null)
	const [rolada, setRolada] = useState(false)
	useEffect(() => aquecerCapas(rota), [rota])
	useEffect(() => {
		const barra = raiz.current
		// o sentinela da própria página: na troca pela barra, a cópia da página que sai
		// (`lib/saida.ts`) fica no começo do `body` com o dela, que some quando a troca acaba
		const fim = (barra?.closest('main') ?? document).querySelector('[data-fim-da-capa]')
		if (!fim || !barra) return
		// a capa "saiu" quando o fim dela passa por baixo da barra, e não do topo da janela
		const altura = barra.offsetHeight
		const vigia = new IntersectionObserver(
			([e]) => setRolada(!e.isIntersecting && e.boundingClientRect.top < altura),
			{ rootMargin: `-${altura}px 0px 0px 0px` },
		)
		vigia.observe(fim)
		return () => vigia.disconnect()
	}, [])
	const marcar = (destino: string) => () => {
		anotarTroca(rota, destino)
		prepararSaida(rota, destino)
	}

	return (
		<div ref={raiz} className="barra" data-tom={tom} data-rolada={rolada ? '' : undefined}>
			<div className="barra-conteudo">
				<Link href="/" className="marca-dw" onClick={marcar('/')}>
					{/* as duas marcas ficam montadas e o CSS mostra a do estado: trocar o `src` piscava */}
					<Image
						className="marca-clara"
						src="/brand/dw-imoveis-horizontal-cores.png"
						alt="DW Imóveis — Início"
						width={175}
						height={44}
						priority={tom === 'claro'}
					/>
					{tom === 'escuro' && (
						<Image
							className="marca-branca"
							src="/brand/dw-imoveis-horizontal-branco.png"
							alt="DW Imóveis — Início"
							width={175}
							height={44}
							priority
						/>
					)}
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

				{acao === 'app' ? (
					<BotaoDoApp className="btn btn-cta btn-pill barra-app">{APP.botaoCurto}</BotaoDoApp>
				) : (
					<a className="btn btn-cta btn-pill" href={WHATSAPP}>
						Falar conosco
					</a>
				)}
			</div>
		</div>
	)
}
