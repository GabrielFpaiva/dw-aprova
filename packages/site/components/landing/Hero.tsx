'use client'

import { motion, useTransform } from 'motion/react'
import { useRef } from 'react'
import { BotaoDoApp } from '@/components/app/BotaoDoApp'
import { Celular } from '@/components/app/Celular'
import { FotoDeCapa } from '@/components/landing/Capa'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { TexturaDeAbertura } from '@/components/motion/TexturaDeAbertura'
import { useCapaAoRolar } from '@/components/motion/useCapaAoRolar'
import { APP, TELAS } from '@/lib/app'
import { TAMANHOS_DO_HERO } from '@/lib/capas'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { useMovimento } from '@/lib/useMovimento'

/** Abaixo disto o botão já não se vê: sai do foco e do clique, em vez de ficar invisível e ativo. */
export function visibilidadeDoBotao(opacidade: number): 'visible' | 'hidden' {
	return opacidade < 0.01 ? 'hidden' : 'visible'
}

/**
 * Abertura da home: uma foto real de ponta a ponta, sob um véu navy, com o título branco e o app da DW na mão.
 *
 * Desde a task da LP (14/12) a ação principal é baixar o app (`BotaoDoApp`: a loja do aparelho, ou a seção
 * `#baixar` no computador), e falar com um corretor vem ao lado, como segunda. Os celulares mostram duas telas do
 * app: no computador à direita do texto, no celular acima dele (somem em tela baixa, para o texto e os botões
 * caberem).
 *
 * Na carga (CSS, desde a primeira pintura, só debaixo da `html.js-motion`): a grade da
 * `TexturaDeAbertura` se desenha do centro sobre o navy, e a foto abre de um
 * retângulo no meio da tela até a tela inteira enquanto sai de um zoom lento; depois o título
 * sobe linha a linha de trás da máscara, o subtítulo e os botões, e por fim os celulares sobem e assentam. Nada fica
 * se mexendo depois disso, e os botões não andam. Ao rolar (`useCapaAoRolar`): a foto vira um cartão de cantos
 * redondos e anda mais devagar que a página, o texto some subindo e a seção do app passa por cima. Uma tela de
 * altura, nada preso.
 *
 * O `h1` é texto o tempo todo (o `RevelaLinhas` guarda a frase inteira para o leitor de tela).
 * Com movimento reduzido ou `?motion=0` é o estado final, parado.
 *
 * `movimento` só existe para a story fixar o estado parado; a página usa o padrão.
 */
export function Hero({ movimento: forcado }: { movimento?: boolean } = {}) {
	const { titulo, subtitulo, acao, foto } = HOME.hero
	const doUsuario = useMovimento()
	const movimento = forcado ?? doUsuario
	const secao = useRef<HTMLElement>(null)
	const rolar = useCapaAoRolar(secao)
	const botaoVisibilidade = useTransform(rolar.textoOpacidade, visibilidadeDoBotao)

	return (
		<section
			ref={secao}
			className="lp-hero"
			data-movimento={movimento ? 'sim' : 'nao'}
			aria-labelledby="hero-titulo"
		>
			<TexturaDeAbertura />
			<motion.div className="lp-hero-palco" style={{ y: movimento ? rolar.palcoY : 0 }}>
				<motion.div className="lp-hero-moldura" style={{ clipPath: movimento ? rolar.recorte : 'none' }}>
					<div className="lp-hero-abre mv-abre">
						<motion.div className="lp-hero-foto" style={{ scale: movimento ? rolar.fotoEscala : 1 }}>
							{/* pelo otimizador, com o mesmo srcSet que a barra aquece nas outras rotas depois do
							    `load`, fora de conexão lenta (`lib/capas.ts`), como as capas das internas; o `sizes`
							    é a largura em que a foto é desenhada na caixa do hero, com o teto de 828 w da F-8 no
							    celular (`TAMANHOS_DO_HERO`) */}
							<FotoDeCapa className="lp-hero-img mv-abre-zoom" src={foto} sizes={TAMANHOS_DO_HERO} />
						</motion.div>
						<div className="lp-hero-veu" />
					</div>
				</motion.div>
				<motion.div
					className="lp-hero-texto"
					style={movimento ? { opacity: rolar.textoOpacidade, y: rolar.textoY } : { opacity: 1, y: 0 }}
				>
					<div className="lp-hero-celulares mv-sobe-carga">
						<Celular
							tela={TELAS.preAprovacao}
							className="lp-hero-celular-atras"
							sizes="(max-width: 819px) 140px, 240px"
							logo
						/>
						<Celular
							tela={TELAS.explorar}
							className="lp-hero-celular-frente"
							sizes="(max-width: 819px) 170px, 290px"
							logo
						/>
					</div>
					<div className="lp-hero-chamada">
						<RevelaLinhas
							texto={titulo}
							como="h1"
							className="lp-display"
							id="hero-titulo"
							carga
							atraso={0.5}
						/>
						<p className="lp-hero-sub mv-sobe-carga">{subtitulo}</p>
						<motion.div
							className="lp-hero-acoes"
							style={{ visibility: movimento ? botaoVisibilidade : 'visible' }}
						>
							<BotaoDoApp className="btn btn-cta btn-pill lp-hero-acao">{APP.botao}</BotaoDoApp>
							<a className="btn btn-pill lp-hero-acao lp-hero-acao-2" href={WHATSAPP}>
								{acao}
							</a>
						</motion.div>
					</div>
				</motion.div>
			</motion.div>
			<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
		</section>
	)
}
