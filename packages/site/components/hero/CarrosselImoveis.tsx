'use client'

import { useEffect, useRef, useState } from 'react'
import { avancarNoLaco, copiasDoLaco, distanciaNoLaco, noLaco } from '@/lib/carrossel'
import { conversaSobreImovel, formatarReais, type Imovel, VELOCIDADE_CARROSSEL } from '@/lib/conteudo'
import { useMovimento } from '@/lib/useMovimento'
import { IconeCheque, IconeZap } from './icones'

/**
 * Depois de soltar o dedo, e depois da última rolagem que não foi dela (a inércia do dedo, a
 * roda, as setas), a faixa espera isto antes de voltar a andar sozinha.
 */
const ESPERA_APOS_TOQUE = 2500

/**
 * Carrossel de empreendimentos: uma faixa embaixo da dobra que desfila da direita para a
 * esquerda, em laço.
 *
 * Substitui a pilha que girava ao lado do título. O que a pilha ensinou e continua valendo:
 *
 * - **Hover não existe no toque.** A pilha segurava a troca com `onMouseEnter`, e quem estava
 *   no celular — o público desta página — lia o card trocando embaixo do dedo. Aqui a faixa é
 *   uma área de rolagem de verdade: o dedo arrasta com a rolagem nativa, e enquanto ele está
 *   na faixa ela não anda sozinha.
 * - **Teclado e leitor de tela não podem ficar reféns do relógio.** A faixa recebe foco (é uma
 *   região rolável), e com o foco de teclado ela para; as setas rolam. As cópias do laço são `inert` e
 *   `aria-hidden`: o leitor de tela ouve cada empreendimento uma vez só.
 * - **Movimento reduzido desliga o desfile de vez**, sem esconder nada: a faixa fica parada e
 *   rola à mão, o mesmo caminho do toque.
 *
 * E o defeito da primeira versão da pilha (o card saindo atrás do outro) não tem como voltar:
 * aqui nenhum card passa por cima de outro.
 *
 * Os cards chegam prontos da página, que os lê da vitrine da API ou do conteúdo fixo
 * (`lib/vitrine.ts`, task 74).
 */
export function CarrosselImoveis({ imoveis }: { imoveis: Imovel[] }) {
	const movimento = useMovimento()
	const janela = useRef<HTMLElement>(null)
	const periodo = useRef(0)
	const [copias, setCopias] = useState(2)

	// Pausas vivem em ref, não em estado: mudam a cada hover e não pedem nova pintura do React,
	// só que o laço de quadros pare de escrever o `scrollLeft`.
	const mouse = useRef(false)
	const foco = useRef(false)
	const toqueAte = useRef(0)

	// Período = do começo de uma cópia ao começo da seguinte (já conta o espaço entre elas).
	useEffect(() => {
		const el = janela.current
		if (!el) return
		const medir = () => {
			const grupos = el.querySelectorAll<HTMLElement>('[data-grupo]')
			if (grupos.length < 2) return
			periodo.current = grupos[1].offsetLeft - grupos[0].offsetLeft
			setCopias(copiasDoLaco(periodo.current, el.clientWidth))
		}
		medir()
		const observador = new ResizeObserver(medir)
		observador.observe(el)
		return () => observador.disconnect()
	}, [])

	// Rolagem à mão (toque, roda, setas, e o modo parado): chegando ao fim de um período, volta
	// um período inteiro, e do começo para trás reaparece no fim. A cópia é idêntica, então
	// o salto não se vê.
	useEffect(() => {
		const el = janela.current
		if (!el) return
		const aoRolar = () => {
			const p = periodo.current
			if (!(p > 0)) return
			if (el.scrollLeft >= p || el.scrollLeft <= 0) {
				const alvo = noLaco(el.scrollLeft, p) || p
				if (Math.abs(alvo - el.scrollLeft) > 1) el.scrollLeft = alvo
			}
		}
		el.addEventListener('scroll', aoRolar, { passive: true })
		return () => el.removeEventListener('scroll', aoRolar)
	}, [])

	// O desfile: a cada quadro, o `scrollLeft` anda um pouco. A posição fica num número com
	// fração (o navegador arredonda o `scrollLeft`, e 0,5 px por quadro arredondado não anda).
	useEffect(() => {
		const el = janela.current
		if (!el || !movimento) return
		let posicao = el.scrollLeft
		let escrito = el.scrollLeft
		let antes = performance.now()
		let quadro = 0
		let rolagemAlheiaAte = 0

		const passo = (agora: number) => {
			const ms = agora - antes
			antes = agora
			const p = periodo.current
			// Alguém rolou a faixa desde o último quadro — o dedo, a inércia dele, a roda, as setas:
			// o laço parte de onde a pessoa deixou, e só depois de a rolagem assentar. A inércia do
			// iOS passa da espera do `touchend` numa varrida forte, e escrever o `scrollLeft` no
			// meio dela corta a inércia e dá tranco. A comparação é no laço: o salto de um período
			// inteiro que a emenda dá não é de ninguém (ver `distanciaNoLaco`).
			if (p > 0 && Math.abs(distanciaNoLaco(el.scrollLeft, escrito, p)) > 1) {
				posicao = el.scrollLeft
				escrito = el.scrollLeft
				rolagemAlheiaAte = agora + ESPERA_APOS_TOQUE
			}
			const parado = mouse.current || foco.current || agora < toqueAte.current || agora < rolagemAlheiaAte
			if (!parado && p > 0) {
				posicao = avancarNoLaco(posicao, ms, VELOCIDADE_CARROSSEL, p)
				el.scrollLeft = posicao
				escrito = el.scrollLeft
			}
			quadro = requestAnimationFrame(passo)
		}
		quadro = requestAnimationFrame(passo)
		return () => cancelAnimationFrame(quadro)
	}, [movimento])

	return (
		<div className="carrossel">
			<section
				ref={janela}
				className="carrossel-janela"
				aria-label="Empreendimentos à venda. Role para os lados para ver todos."
				// biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco para o teclado rolar e pausar
				tabIndex={0}
				data-movimento={movimento}
				onPointerEnter={e => {
					if (e.pointerType === 'mouse') mouse.current = true
				}}
				onPointerLeave={e => {
					if (e.pointerType === 'mouse') mouse.current = false
				}}
				// Só o foco de teclado pausa. O toque também dá foco a uma região com `tabIndex`, e
				// com ele a faixa parava no primeiro toque até a pessoa tocar fora dela; o toque já
				// tem a própria pausa (`toqueAte`), que acaba sozinha. O foco pode estar na faixa ou
				// num card (que é link): o `focus` sobe do card, e é o `target` que o recebeu.
				onFocus={e => {
					foco.current = (e.target as Element).matches(':focus-visible')
				}}
				onBlur={() => {
					foco.current = false
				}}
				onTouchStart={() => {
					toqueAte.current = Number.POSITIVE_INFINITY
				}}
				onTouchEnd={() => {
					toqueAte.current = performance.now() + ESPERA_APOS_TOQUE
				}}
				onTouchCancel={() => {
					toqueAte.current = performance.now() + ESPERA_APOS_TOQUE
				}}
			>
				<div className="carrossel-faixa">
					{Array.from({ length: copias }, (_, copia) => (
						<ul
							// a posição da cópia é a identidade dela: as cópias não se reordenam
							// biome-ignore lint/suspicious/noArrayIndexKey: idem
							key={copia}
							data-grupo={copia}
							className="carrossel-grupo"
							aria-hidden={copia > 0 || undefined}
							inert={copia > 0}
						>
							{imoveis.map(imovel => (
								<CardImovel key={imovel.id} imovel={imovel} />
							))}
						</ul>
					))}
				</div>
			</section>
		</div>
	)
}

/**
 * O card inteiro é o link para a conversa sobre aquele imóvel: é o que a pessoa quer fazer
 * depois de ver a foto e a parcela, e um alvo grande é o que o dedo acerta com a faixa andando.
 *
 * A resposta ao toque vem no `:active` (a pressão), não no fim do toque — ver o CSS de `.imovel`.
 * Os selos moram no pé da foto, sobre um degradê: no topo eles caíam dentro da borda que
 * esmaece nas pontas da faixa e apareciam cortados.
 */
function CardImovel({ imovel }: { imovel: Imovel }) {
	return (
		<li className="imovel-item">
			<a className="imovel" href={conversaSobreImovel(imovel)} target="_blank" rel="noopener">
				<div className="imovel-foto">
					{/* entre aspas: a foto da vitrine é URL do storage, normalizada em `lib/vitrine.ts` */}
					<div className="imovel-foto-img" style={{ backgroundImage: `url("${imovel.foto}")` }} />
					<div className="imovel-selos">
						{imovel.selos.map(selo => (
							<span key={selo.rotulo} className={selo.tipo === 'obra' ? 'selo selo-obra' : 'selo'}>
								{selo.tipo === 'ok' && <IconeCheque />}
								{selo.rotulo}
							</span>
						))}
					</div>
				</div>

				<div className="imovel-texto">
					<p className="imovel-bairro">{imovel.bairro}</p>
					<h3 className="imovel-nome">{imovel.nome}</h3>
					{/*
					 * Metragem e entrega ficam separadas de propósito: uma é o que a unidade é hoje, a
					 * outra é uma promessa de data. Empilhar as duas na mesma linha de pontos apaga essa
					 * diferença justamente para quem está comprando o primeiro imóvel e não sabe que
					 * obra atrasa.
					 */}
					{imovel.detalhe && <p className="imovel-detalhe">{imovel.detalhe}</p>}
					{imovel.situacao && <p className="imovel-situacao">{imovel.situacao}</p>}

					<div className="imovel-pe">
						{/* regra fixa: parcela mensal estimada, nunca preço total; sem parcela, nenhum valor */}
						{imovel.parcela !== null && (
							<p className="parcela">
								<span>
									<b className="money">{formatarReais(imovel.parcela)}</b>
									<span className="parcela-mes">/mês</span>
								</span>
								<span className="parcela-nota">parcela estimada</span>
							</p>
						)}
						<span className="imovel-acao" aria-hidden="true">
							<IconeZap tamanho={16} />
							Conversar
						</span>
					</div>
				</div>
			</a>
		</li>
	)
}
