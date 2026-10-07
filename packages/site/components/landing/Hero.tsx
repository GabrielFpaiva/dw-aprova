'use client'

import { motion, useScroll, useTransform } from 'motion/react'
import { useRef } from 'react'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { useMovimento } from '@/lib/useMovimento'
import { DoisTons } from './DoisTons'

/**
 * Onde o prédio começa e até onde sobe, em % da própria altura. O recorte (`predio.webp`) termina
 * acima da grade da quadra, então a base dele tem que ficar sempre atrás das nuvens da frente: começa
 * 3,33% acima da base do palco (o topo cai onde o pen põe, y 613 de 960) e sobe só até −20%, que as
 * nuvens subindo ainda cobrem. O resto da subida vem da escala, que cresce a partir da base.
 */
const PREDIO_INICIO = '-3.33%'
const PREDIO_FIM = '-20%'

/** Abaixo disto o botão já não se vê: sai do foco e do clique, em vez de ficar invisível e ativo. */
export function visibilidadeDoBotao(opacidade: number): 'visible' | 'hidden' {
	return opacidade < 0.01 ? 'hidden' : 'visible'
}

/**
 * Abertura no céu, como a do FIND: o palco fica preso enquanto a página rola, o prédio sobe e
 * cresce saindo das nuvens, o texto some, e no fim o prédio aparece por dentro do logo DW.
 *
 * O `h1` continua no DOM o tempo todo; a marca do fim é enfeite (`aria-hidden`). Com movimento
 * reduzido a seção tem a altura da tela, nada fica preso e só o estado inicial aparece.
 *
 * `movimento` só existe para a story da régua fixar o estado inicial; a página usa o padrão
 * (`useMovimento`, que lê o movimento reduzido e o `?motion`).
 */
export function Hero({ movimento: forcado }: { movimento?: boolean } = {}) {
	const { titulo, subtitulo, acao, ceu, nuvens, predio } = HOME.hero
	const doUsuario = useMovimento()
	const movimento = forcado ?? doUsuario
	const trilho = useRef<HTMLElement>(null)
	const { scrollYProgress: p } = useScroll({ target: trilho, offset: ['start start', 'end end'] })

	// Toda faixa vai de 0 a 1 de ponta a ponta. A opacidade o motion acelera com uma animação do
	// navegador presa à rolagem, e numa faixa parcial ([0, 0.25]) ela volta ao valor de base no fim
	// do trilho: medido no Chromium, o texto reaparecia a partir da metade.
	const textoOpacidade = useTransform(p, [0, 0.25, 1], [1, 0, 0])
	const botaoVisibilidade = useTransform(textoOpacidade, visibilidadeDoBotao)
	const textoY = useTransform(p, [0, 0.25, 1], ['0%', '-30%', '-30%'])
	const predioY = useTransform(p, [0, 0.6, 1], [PREDIO_INICIO, PREDIO_FIM, PREDIO_FIM])
	const predioEscala = useTransform(p, [0, 0.6, 1], [1, 1.25, 1.25])
	const predioOpacidade = useTransform(p, [0, 0.6, 0.8, 1], [1, 1, 0, 0])
	// o pen (L01.2b) sobe as nuvens só ~70px até o fim: 9% da camada de 800
	const nuvensY = useTransform(p, [0, 1], ['0%', '-9%'])
	const marcaOpacidade = useTransform(p, [0, 0.6, 0.85, 1], [0, 0, 1, 1])

	return (
		<section
			ref={trilho}
			className="lp-hero"
			data-movimento={movimento ? 'sim' : 'nao'}
			aria-labelledby="hero-titulo"
		>
			<div className="lp-hero-palco">
				{/* biome-ignore lint/performance/noImgElement: camada de fundo do palco, sem layout próprio */}
				<img className="lp-hero-ceu" src={ceu} alt="" fetchPriority="high" />

				{/* biome-ignore lint/performance/noImgElement: o motion anima o <img> nativo; camada decorativa */}
				<motion.img
					className="lp-hero-predio"
					src={predio}
					alt=""
					style={movimento ? { y: predioY, scale: predioEscala, opacity: predioOpacidade } : undefined}
				/>

				{movimento && (
					<motion.div className="lp-hero-marca" aria-hidden="true" style={{ opacity: marcaOpacidade }}>
						<div className="lp-hero-logo" style={{ backgroundImage: `url(${predio})` }} />
					</motion.div>
				)}

				{/* biome-ignore lint/performance/noImgElement: o motion anima o <img> nativo; camada decorativa */}
				<motion.img
					className="lp-hero-nuvens"
					src={nuvens}
					alt=""
					style={movimento ? { y: nuvensY } : undefined}
				/>

				<motion.div
					className="lp-hero-texto"
					style={movimento ? { opacity: textoOpacidade, y: textoY } : undefined}
				>
					<DoisTons texto={titulo} como="h1" className="lp-display" id="hero-titulo" />
					<p className="lp-hero-sub">{subtitulo}</p>
					<motion.a
						className="btn btn-cta btn-pill lp-hero-acao"
						href={WHATSAPP}
						style={movimento ? { visibility: botaoVisibilidade } : undefined}
					>
						{acao}
					</motion.a>
				</motion.div>
			</div>
			<span className="fim-da-capa" data-fim-da-capa aria-hidden="true" />
		</section>
	)
}
