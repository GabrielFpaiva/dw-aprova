'use client'

import type { PointerEvent } from 'react'
import { useCallback, useState } from 'react'
import { formatarReais, IMOVEIS, INTERVALO_IMOVEL } from '@/lib/conteudo'
import { useIntervalo, useMovimento } from '@/lib/useMovimento'
import { IconeCheque } from './icones'

const ORDEM = ['frente', 'tras', 'fora'] as const

/**
 * Pilha de empreendimentos: o card de trás é o próximo, não decoração.
 *
 * O que sai recebe z-index alto pelo CSS — sem isso ele cai atrás do card branco que veio
 * à frente e a animação acontece escondida, que foi o defeito da primeira versão.
 *
 * As setas saíram a pedido, e por um tempo o `onMouseEnter` foi o único jeito de segurar
 * a troca. Isso deixava de fora justamente quem mais importa aqui: o público desta página
 * está em celular, e no toque não existe hover. A pessoa lia e o card trocava embaixo do
 * dedo, sem nada a fazer. Teclado e leitor de tela ficavam na mesma situação.
 *
 * Agora a pilha inteira é um controle. Passar o mouse adianta uma vez e segura; tocar ou
 * apertar Enter adianta e segura; sair ou tirar o foco solta. Sem seta nova na tela, e
 * quem não usa ponteiro deixa de ficar refém do relógio.
 */
export function PilhaImoveis() {
	const [giro, setGiro] = useState(0)
	const [pausado, setPausado] = useState(false)
	const movimento = useMovimento()

	// estavel de proposito: `useIntervalo` tem `passo` nas deps, e uma funcao nova a cada
	// render recriaria o intervalo junto, reiniciando a contagem sem nunca chegar ao fim
	const avancar = useCallback(() => setGiro(g => (g + 1) % IMOVEIS.length), [])

	// com a troca manual disponível, `prefers-reduced-motion` finalmente pode desligar o
	// giro de vez: antes isso esconderia dois terços dos empreendimentos de quem pediu
	// menos movimento, porque não havia outro caminho até eles
	useIntervalo(avancar, INTERVALO_IMOVEL, !pausado && movimento)

	// O mouse entrando adianta UMA vez. Girar em laço sob o cursor trocaria o card bem na
	// hora de ler, que é o oposto do que a pilha existe para fazer. O toque cai no clique
	// logo abaixo, então aqui só o mouse entra — senão um toque adiantaria duas vezes.
	const aoEntrar = (e: PointerEvent) => {
		if (e.pointerType !== 'mouse' || pausado) return
		setPausado(true)
		avancar()
	}

	const aoSair = (e: PointerEvent) => {
		if (e.pointerType !== 'mouse') return
		setPausado(false)
	}

	const aoAcionar = () => {
		setPausado(true)
		avancar()
	}

	return (
		<div className="pilha">
			{/*
			 * O controle e um botao de verdade, esticado por cima da pilha, em vez de um
			 * `role` pendurado na div. Botao ja e focavel, ja responde a Enter e a espaco e
			 * ja se anuncia como controle — nada disso precisa ser reimplementado, e o que
			 * nao se reimplementa nao quebra.
			 */}
			<button
				type="button"
				className="pilha-toque"
				aria-label={`Empreendimento ${giro + 1} de ${IMOVEIS.length}. Ver o próximo.`}
				onPointerEnter={aoEntrar}
				onPointerLeave={aoSair}
				onFocus={() => setPausado(true)}
				onBlur={() => setPausado(false)}
				onClick={aoAcionar}
			/>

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
					{/*
					 * Metragem e entrega ficam separadas de proposito: uma e o que a unidade e
					 * hoje, a outra e uma promessa de data. Empilhar as duas na mesma linha de
					 * pontos apaga essa diferenca justamente para quem esta comprando o primeiro
					 * imovel e nao sabe que obra atrasa.
					 */}
					<p className="text-[16px] text-ink-soft">
						{imovel.quartos} quartos, {imovel.area} m²
					</p>
					<p className="mt-[0.15rem] text-apoio font-semibold text-ink-mute">{imovel.situacao}</p>

					{/* regra fixa: parcela mensal estimada, nunca preço total */}
					<p className="parcela mt-[0.65rem]">
						<b className="money">{formatarReais(imovel.parcela)}</b>
						<span className="text-legenda text-ink-mute">por mês, parcela estimada</span>
					</p>
				</article>
			))}
		</div>
	)
}
