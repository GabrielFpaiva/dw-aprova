'use client'

import { motion, useTransform } from 'motion/react'
import { useRef } from 'react'
import { FotoDeCapa } from '@/components/landing/Capa'
import { Magnetico } from '@/components/motion/Magnetico'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { TexturaDeAbertura } from '@/components/motion/TexturaDeAbertura'
import { useCapaAoRolar } from '@/components/motion/useCapaAoRolar'
import { TAMANHOS_DO_HERO } from '@/lib/capas'
import { HOME } from '@/lib/home'
import { useMovimento } from '@/lib/useMovimento'
import { EVENTO_ABRIR_VIDEO } from '@/lib/videoDeLancamento'

/** Abaixo disto o botão já não se vê: sai do foco e do clique, em vez de ficar invisível e ativo. */
export function visibilidadeDoBotao(opacidade: number): 'visible' | 'hidden' {
	return opacidade < 0.01 ? 'hidden' : 'visible'
}

/**
 * Abertura da home: uma foto real de ponta a ponta, sob um véu navy, com o título branco.
 *
 * Na carga (CSS, desde a primeira pintura, só debaixo da `html.js-motion`): a grade da
 * `TexturaDeAbertura` se desenha do centro sobre o navy, e a foto abre de um
 * retângulo no meio da tela até a tela inteira enquanto sai de um zoom lento; depois o título
 * sobe linha a linha de trás da máscara, e por fim o subtítulo e o botão. Ao rolar
 * (`useCapaAoRolar`): a foto vira um cartão de cantos redondos e anda mais devagar que a página,
 * o texto some subindo e "Por que a DW" passa por cima. Uma tela de altura, nada preso.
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
					<RevelaLinhas texto={titulo} como="h1" className="lp-display" id="hero-titulo" carga atraso={0.9} />
					<div className="lp-hero-rodape">
						<p className="lp-hero-sub mv-sobe-carga">{subtitulo}</p>
						<span className="lp-hero-acao-caixa mv-sobe-carga">
							<Magnetico>
								<motion.a
									className="btn btn-cta btn-pill lp-hero-acao"
									href="#acesso-ao-app"
									style={{ visibility: movimento ? botaoVisibilidade : 'visible' }}
								>
									{acao}
									<span className="lp-hero-seta" aria-hidden="true">
										→
									</span>
								</motion.a>
							</Magnetico>
							{process.env.NEXT_PUBLIC_VIDEO_URL && (
								<motion.button
									type="button"
									className="btn btn-pill lp-hero-video"
									style={{ visibility: movimento ? botaoVisibilidade : 'visible' }}
									onClick={() => dispatchEvent(new Event(EVENTO_ABRIR_VIDEO))}
								>
									Assistir ao vídeo
								</motion.button>
							)}
						</span>
					</div>
				</motion.div>
			</motion.div>
			<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
		</section>
	)
}
