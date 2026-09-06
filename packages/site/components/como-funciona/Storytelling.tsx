'use client'

import { useEffect, useRef, useState } from 'react'
import { Barra } from '@/components/hero/Barra'
import { IconeZap } from '@/components/hero/icones'
import { COMO_FUNCIONA, WHATSAPP } from '@/lib/conteudo'

function Revela({
	children,
	className = '',
	style,
}: {
	children?: React.ReactNode
	className?: string
	style?: React.CSSProperties
}) {
	return (
		<div className={`story-revela ${className}`} style={style}>
			{children}
		</div>
	)
}

export function Storytelling() {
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
		<div className="story-page">
			<div className="story-nav">
				<Barra />
			</div>
			<section className="story-hero" aria-labelledby="story-titulo">
				<div
					className="story-hero-media"
					style={{ backgroundImage: `url(${COMO_FUNCIONA.midia.abertura})` }}
				/>
				<div className="story-hero-scrim" />
				<div className="shell story-hero-copy">
					<p className="story-kicker">dwimoveisjp</p>
					<h1 id="story-titulo">Como funciona</h1>
					<p>Do CPF à chave, três passos para sair do aluguel com o Minha Casa Minha Vida.</p>
				</div>
				<a className="story-scroll-hint" href="#modelo">
					<span className="so-leitor">Role para entender</span>
					<span aria-hidden>↓</span>
				</a>
			</section>

			<section id="modelo" className="story-section story-modelo shell">
				<Revela className="story-copy">
					<p className="story-kicker">O que a DW faz</p>
					<h2>Você escolhe a casa. A gente acompanha o caminho.</h2>
					{COMO_FUNCIONA.vendemos.map(paragrafo => (
						<p key={paragrafo}>{paragrafo}</p>
					))}
				</Revela>
				<Revela className="story-photo" style={{ backgroundImage: `url(${COMO_FUNCIONA.midia.modelo})` }} />
			</section>

			<section className="story-section story-atendimento">
				<div className="shell">
					<Revela>
						<p className="story-kicker">Perto de você</p>
						<h2>{COMO_FUNCIONA.titulos.atendimento}</h2>
					</Revela>
					<div className="story-atendimento-grid">
						{COMO_FUNCIONA.atendimento.map((forma, indice) => (
							<Revela className="story-atendimento-item" key={forma.titulo}>
								<span className="story-item-number">0{indice + 1}</span>
								<h3>{forma.titulo}</h3>
								<p>{forma.detalhe}</p>
							</Revela>
						))}
					</div>
					<Revela className="story-correspondente">{COMO_FUNCIONA.correspondente}</Revela>
				</div>
			</section>

			<section ref={passosRef} className="story-section story-passos" aria-labelledby="passos-titulo">
				<div className="shell">
					<Revela>
						<p className="story-kicker">Do CPF à chave</p>
						<h2 id="passos-titulo">{COMO_FUNCIONA.titulos.passos}</h2>
					</Revela>
					<div className="story-passos-layout">
						<div
							className="story-passos-list"
							role="tablist"
							aria-label="Etapas para comprar seu apartamento"
						>
							{COMO_FUNCIONA.passos.map((passo, indice) => (
								<button
									type="button"
									key={passo.titulo}
									className="story-passo-tab"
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
						<div className="story-passo-detail" id="passo-detalhe" role="tabpanel">
							<div
								className="story-passo-image"
								style={{ backgroundImage: `url(${COMO_FUNCIONA.midia.passos[passoAtivo]})` }}
							/>
							<div className="story-passo-text">
								<h3>{COMO_FUNCIONA.passos[passoAtivo].titulo}</h3>
								<p>{COMO_FUNCIONA.passos[passoAtivo].detalhe}</p>
							</div>
						</div>
					</div>
					<div className="story-step-observers" aria-hidden="true">
						{COMO_FUNCIONA.passos.map((passo, indice) => (
							<span key={passo.titulo} data-passo={indice} />
						))}
					</div>
				</div>
			</section>

			<section className="story-final">
				<div className="shell story-final-inner">
					<div>
						<p className="story-kicker">Pronto para começar?</p>
						<h2>{COMO_FUNCIONA.convite}</h2>
					</div>
					<a className="btn btn-cta" href={WHATSAPP}>
						<IconeZap tamanho={20} />
						Falar conosco
					</a>
				</div>
			</section>
		</div>
	)
}
