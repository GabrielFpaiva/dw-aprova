'use client'

import { useEffect, useState } from 'react'
import { formatarReais, IMOVEIS, INTERVALO_IMOVEL } from '@/lib/conteudo'
import { IconeCheque, IconeSeta } from './icones'

const ORDEM = ['frente', 'tras', 'fora'] as const
/** quanto tempo o avanço automático espera depois de alguém usar as setas */
const PAUSA_APOS_CLIQUE = 8000

/**
 * Pilha de empreendimentos: o card de trás é o próximo, não decoração.
 *
 * O que sai recebe z-index alto pelo CSS — sem isso ele cai atrás do card branco que veio
 * à frente e a animação acontece escondida, que foi o defeito da primeira versão.
 */
export function PilhaImoveis() {
	const [giro, setGiro] = useState(0)

	// Quem clica nas setas ganha uma pausa no avanço automático — sem isso o carrossel
	// troca por cima da intenção de quem acabou de escolher um card.
	const [pausaAte, setPausaAte] = useState(0)

	// trava o adiantamento de hover em uma troca por entrada do cursor
	const [entrou, setEntrou] = useState(false)

	useEffect(() => {
		const id = window.setInterval(() => {
			// o cursor sobre a pilha segura o avanco por tempo indeterminado; a pausa por
			// clique e so uma janela. Sem o `entrou`, ficar 8s com o mouse parado em cima
			// fazia o card trocar sozinho embaixo do cursor.
			if (entrou || Date.now() < pausaAte) return
			setGiro(g => (g + 1) % IMOVEIS.length)
		}, INTERVALO_IMOVEL)
		return () => window.clearInterval(id)
	}, [pausaAte, entrou])

	const mover = (passo: number) => {
		setGiro(g => (g + passo + IMOVEIS.length) % IMOVEIS.length)
		setPausaAte(Date.now() + PAUSA_APOS_CLIQUE)
	}

	// O mouse entrando adianta UMA vez e segura o automatico enquanto o cursor estiver ali.
	// Girar em loop sob o cursor trocaria o card bem na hora de ler, que e o oposto do que
	// a pilha existe para fazer.
	const aoEntrar = () => {
		if (entrou) return
		setEntrou(true)
		mover(1)
	}

	const aoSair = () => {
		setEntrou(false)
		setPausaAte(0)
	}

	return (
		<div className="flex flex-col gap-[0.9rem]">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: dica visual redundante — as setas abaixo fazem o mesmo por teclado */}
			<div className="pilha" onMouseEnter={aoEntrar} onMouseLeave={aoSair}>
				{IMOVEIS.map((imovel, i) => (
					<article
						key={imovel.id}
						className="imovel"
						data-pos={ORDEM[(i - giro + IMOVEIS.length * 2) % IMOVEIS.length]}
						aria-hidden={i !== giro}
					>
						<div className="imovel-foto" style={{ backgroundImage: `url(${imovel.foto})` }}>
							<div className="absolute inset-x-[0.6rem] top-[0.6rem] flex flex-wrap gap-[0.4rem]">
								{imovel.selos.map(selo => (
									<span key={selo.rotulo} className={selo.tipo === 'obra' ? 'selo selo-obra' : 'selo'}>
										{selo.tipo === 'ok' && <IconeCheque />}
										{selo.rotulo}
									</span>
								))}
							</div>
						</div>

						<p className="mt-[0.7rem] mb-[0.25rem] text-apoio font-semibold tracking-[0.2px] text-ink-soft">
							{imovel.bairro}
						</p>
						<h3 className="mb-[0.3rem] text-[1.32rem]">{imovel.nome}</h3>
						<p className="text-[16px] text-ink-soft">
							{imovel.quartos} quartos · {imovel.area} m² · {imovel.situacao}
						</p>

						{/* regra fixa: parcela mensal estimada, nunca preço total */}
						<p className="parcela mt-[0.65rem]">
							<b className="money">{formatarReais(imovel.parcela)}</b>
							<span className="text-legenda text-ink-mute">por mês, parcela estimada</span>
						</p>
					</article>
				))}
			</div>

			<div className="pilha-nav">
				<button type="button" aria-label="Empreendimento anterior" onClick={() => mover(-1)}>
					<IconeSeta lado="esquerda" />
				</button>
				<span
					className="money min-w-[3.4rem] text-center text-legenda font-bold text-[#c6d2e3]"
					aria-live="polite"
				>
					{giro + 1} / {IMOVEIS.length}
				</span>
				<button type="button" aria-label="Próximo empreendimento" onClick={() => mover(1)}>
					<IconeSeta />
				</button>
			</div>
		</div>
	)
}
