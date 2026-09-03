'use client'

import { useEffect, useState } from 'react'
import { formatarReais, IMOVEIS, INTERVALO_IMOVEL } from '@/lib/conteudo'
import { IconeCheque } from './icones'

const ORDEM = ['frente', 'tras', 'fora'] as const

/**
 * Pilha de empreendimentos: o card de trás é o próximo, não decoração.
 *
 * O que sai recebe z-index alto pelo CSS — sem isso ele cai atrás do card branco que veio
 * à frente e a animação acontece escondida, que foi o defeito da primeira versão.
 *
 * Sem setas: o giro automático é o único caminho até o segundo e o terceiro card para quem
 * não usa mouse. Ele para enquanto o cursor está sobre a pilha e volta quando o cursor sai;
 * desligá-lo de vez esconderia dois terços do conteúdo.
 */
export function PilhaImoveis() {
	const [giro, setGiro] = useState(0)

	// segura o giro enquanto o cursor está sobre a pilha, e limita o adiantamento do hover
	// a uma troca por entrada
	const [entrou, setEntrou] = useState(false)

	const avancar = () => setGiro(g => (g + 1) % IMOVEIS.length)

	useEffect(() => {
		if (entrou) return
		// inline de proposito: `avancar` nasce de novo a cada render, e coloca-la nas deps
		// recriaria o intervalo junto, reiniciando a contagem sem parar
		const id = window.setInterval(() => setGiro(g => (g + 1) % IMOVEIS.length), INTERVALO_IMOVEL)
		return () => window.clearInterval(id)
	}, [entrou])

	// O mouse entrando adianta UMA vez. Girar em loop sob o cursor trocaria o card bem na
	// hora de ler, que é o oposto do que a pilha existe para fazer.
	const aoEntrar = () => {
		if (entrou) return
		setEntrou(true)
		avancar()
	}

	return (
		<div className="flex flex-col gap-[0.9rem]">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: adiantar o giro é conveniência de mouse; o conteúdo aparece sozinho sem ela */}
			<div className="pilha" onMouseEnter={aoEntrar} onMouseLeave={() => setEntrou(false)}>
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

			{/*
			 * Indicador de posicao, sem controles: as setas sairam a pedido.
			 * Quem nao usa mouse depende do giro automatico para ver os tres cards, por isso
			 * ele nao pode ser desligado — e o unico caminho que sobrou ate o segundo e o
			 * terceiro empreendimento.
			 */}
			<p className="pilha-nav" aria-live="polite">
				<span className="money min-w-[3.4rem] text-center text-legenda font-bold text-[#c6d2e3]">
					{giro + 1} / {IMOVEIS.length}
				</span>
			</p>
		</div>
	)
}
