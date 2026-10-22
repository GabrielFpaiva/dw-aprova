'use client'

import { useEffect, useRef, useState } from 'react'
import { Barra } from '@/components/hero/Barra'
import { Capa, FotoDeCapa } from '@/components/landing/Capa'
import { FechoDaRota } from '@/components/landing/FechoDaRota'
import { Escalona } from '@/components/motion/Escalona'
import { RevelaImagem } from '@/components/motion/RevelaImagem'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { COMO_FUNCIONA, WHATSAPP } from '@/lib/conteudo'
import { emDoisTons } from '@/lib/home'

const TITULO = emDoisTons('Como funciona', 'Como')
const MODELO = emDoisTons('Você escolhe a casa. A gente acompanha o caminho.', 'Você escolhe a casa.')
/** A foto de passo mais larga: `passo-academia.jpg`, 1400 × 933. Foto mais larga que esta reprova o
 * teste de densidade do `Storytelling.test.tsx` a 820 px. */
const PROPORCAO_MAIS_LARGA = 1400 / 933

/** A largura em que a foto mais larga é desenhada na caixa de 400 px de altura (a partir de 820 px). */
const DESENHADA_A_400 = Math.ceil(400 * PROPORCAO_MAIS_LARGA)

/** A largura em que a foto mais larga é desenhada na caixa de 240 px de altura (abaixo de 820 px). */
const DESENHADA_A_240 = Math.ceil(240 * PROPORCAO_MAIS_LARGA)

/**
 * A foto do passo ocupa a coluna da direita do `.lp-passos-layout` (landing.css), por faixa:
 * - a partir de 1152 px, o `.lp-dentro` trava em 1120 e a coluna é 1120 − 420 das abas − 64 de vão = 636;
 * - de 820 a 1151 px, o `.lp-dentro` é 100vw − 32 e a coluna é 100vw − 32 − 484 = 100vw − 516;
 * - abaixo de 820 px, a coluna é o `.lp-dentro` inteiro (100vw − 32).
 *
 * Mas a `.lp-passo-foto` tem 400 px de altura a partir de 820 px, com `cover`, e as fotos são
 * horizontais (proporção 1,42 a 1,50): onde a coluna é mais estreita que 400 × a proporção (de 820 a
 * 1116 px), a foto é desenhada com 601 px, mais larga que a coluna. O `sizes` pede essa largura: com
 * a coluna, a 820 px e densidade 2 o navegador pedia o de 640 w para 567 a 601 px desenhados (1,1
 * px por px; a crua dava de 1,5 a 2,5, conforme a foto). Abaixo de 820 px a caixa tem 240 px de
 * altura e a foto é desenhada com 361 px onde a coluna é mais estreita que isso (tela até 392 px): a
 * 320 px e densidade 2, a coluna de 288 px pedia o de 640 w (1,78 px por px). Os passos não têm zoom.
 */
export const TAMANHOS_DO_PASSO = `(min-width: 1152px) 636px, (min-width: ${516 + DESENHADA_A_400}px) calc(100vw - 516px), (min-width: 820px) ${DESENHADA_A_400}px, (max-width: ${31 + DESENHADA_A_240}px) ${DESENHADA_A_240}px, calc(100vw - 32px)`
const CORRESPONDENTE = emDoisTons(
	COMO_FUNCIONA.correspondente,
	'Além do corretor, a DW é correspondente da Caixa.',
)

/** A abertura de /como-funciona (pen L03.2). */
export function CapaComoFunciona() {
	return (
		<Capa
			id="story-titulo"
			rotulo="dwimoveisjp"
			titulo={TITULO}
			frase="Do CPF à chave, três passos para sair do aluguel com o Minha Casa Minha Vida."
			foto={COMO_FUNCIONA.midia.abertura}
		/>
	)
}

/** O que a DW faz (pen L03.3): texto à esquerda, foto 480×600 à direita. */
export function ModeloDaDw() {
	return (
		<section id="modelo" className="lp-banda" aria-labelledby="modelo-titulo">
			<div className="lp-dentro lp-modelo">
				<div className="lp-modelo-texto">
					<RevelaLinhas texto="O que a DW faz" como="p" className="lp-rotulo" />
					<RevelaLinhas texto={MODELO} className="lp-titulo" id="modelo-titulo" atraso={0.1} />
					<Escalona className="lp-modelo-paragrafos">
						{COMO_FUNCIONA.vendemos.map(paragrafo => (
							<p key={paragrafo}>{paragrafo}</p>
						))}
					</Escalona>
				</div>
				<RevelaImagem
					className="lp-modelo-foto"
					src={COMO_FUNCIONA.midia.modelo}
					alt=""
					sizes="(min-width: 820px) 480px, 100vw"
				/>
			</div>
		</section>
	)
}

/** Perto de você (pen L03.4): a faixa bege da página, quatro itens e o correspondente em dois tons. */
export function PertoDeVoce() {
	return (
		<section className="lp-banda lp-faixa-bege" aria-labelledby="atendimento-titulo">
			<div className="lp-dentro lp-atendimento">
				<RevelaLinhas
					texto={COMO_FUNCIONA.titulos.atendimento}
					className="lp-titulo"
					id="atendimento-titulo"
				/>
				<Escalona className="lp-itens lp-itens-4">
					{COMO_FUNCIONA.atendimento.map((forma, indice) => (
						<article className="lp-item" key={forma.titulo}>
							<span className="lp-item-numero">0{indice + 1}</span>
							<h3>{forma.titulo}</h3>
							<p>{forma.detalhe}</p>
						</article>
					))}
				</Escalona>
				<div className="lp-foto-linha lp-correspondente">
					<RevelaLinhas texto={CORRESPONDENTE} como="p" className="lp-dois-tons" />
				</div>
			</div>
		</section>
	)
}

/** Os três passos (pen L03.5): as abas de hoje, sem caixa. */
export function TresPassos() {
	const [passoAtivo, setPassoAtivo] = useState(0)
	const passosRef = useRef<HTMLElement>(null)
	const reduzido = useRef(false)

	useEffect(() => {
		reduzido.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches
		const root = passosRef.current
		if (!root) return
		const itens = Array.from(root.querySelectorAll<HTMLElement>('[data-passo]'))
		const observer = new IntersectionObserver(
			entries => {
				if (reduzido.current) return
				const visivel = entries.find(entry => entry.isIntersecting)
				if (visivel) setPassoAtivo(Number((visivel.target as HTMLElement).dataset.passo))
			},
			{ rootMargin: '-35% 0px -45% 0px', threshold: 0 },
		)
		itens.forEach(item => {
			observer.observe(item)
		})
		return () => observer.disconnect()
	}, [])

	const mudaPasso = (indice: number) =>
		setPassoAtivo((indice + COMO_FUNCIONA.passos.length) % COMO_FUNCIONA.passos.length)

	return (
		<section ref={passosRef} className="lp-banda" aria-labelledby="passos-titulo">
			<div className="lp-dentro lp-passos-rota">
				<RevelaLinhas texto="Do CPF à chave" como="p" className="lp-rotulo" />
				<RevelaLinhas
					texto={COMO_FUNCIONA.titulos.passos}
					className="lp-titulo"
					id="passos-titulo"
					atraso={0.1}
				/>
				<div className="lp-passos-layout">
					<div className="lp-abas" role="tablist" aria-label="Etapas para comprar seu apartamento">
						{COMO_FUNCIONA.passos.map((passo, indice) => (
							<button
								type="button"
								key={passo.titulo}
								className="lp-aba"
								data-slot="aba"
								role="tab"
								aria-selected={passoAtivo === indice}
								aria-controls="passo-detalhe"
								tabIndex={passoAtivo === indice ? 0 : -1}
								onClick={() => mudaPasso(indice)}
								onKeyDown={event => {
									if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
										event.preventDefault()
										mudaPasso(indice + 1)
									}
									if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
										event.preventDefault()
										mudaPasso(indice - 1)
									}
								}}
							>
								<span>0{indice + 1}</span>
								<strong>{passo.titulo}</strong>
							</button>
						))}
					</div>
					<div className="lp-passo-detalhe" id="passo-detalhe" role="tabpanel">
						{/* otimizada, e baixa na troca de passo, como antes (nada aquece os passos) */}
						<div className="lp-passo-foto">
							<FotoDeCapa
								src={COMO_FUNCIONA.midia.passos[passoAtivo]}
								sizes={TAMANHOS_DO_PASSO}
								acimaDaDobra={false}
							/>
						</div>
						<h3>{COMO_FUNCIONA.passos[passoAtivo].titulo}</h3>
						<p>{COMO_FUNCIONA.passos[passoAtivo].detalhe}</p>
					</div>
				</div>
				<div className="story-step-observers" aria-hidden="true">
					{COMO_FUNCIONA.passos.map((passo, indice) => (
						<span key={passo.titulo} data-passo={indice} />
					))}
				</div>
			</div>
		</section>
	)
}

export function FechoComoFunciona() {
	return (
		<FechoDaRota
			rotulo="Pronto para começar?"
			titulo={COMO_FUNCIONA.convite}
			acao="Falar conosco"
			href={WHATSAPP}
		/>
	)
}

/**
 * /como-funciona na linguagem da home (pen L03): a capa de foto em tela cheia, depois fundo branco,
 * títulos de 56 em dois tons, itens numerados sem caixa, uma faixa bege e o fecho navy.
 */
export function Storytelling() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="escuro" />
			</div>
			<CapaComoFunciona />
			<ModeloDaDw />
			<PertoDeVoce />
			<TresPassos />
			<FechoComoFunciona />
		</main>
	)
}
