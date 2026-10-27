'use client'

import Image from 'next/image'
import { useState } from 'react'
import { IconeCheque, IconeZap } from '@/components/hero/icones'
import { conversaSobreImovel, formatarReais, type Imovel } from '@/lib/conteudo'
import { IMAGENS_LIBERADAS, type ImagemLiberada } from '@/lib/imagensLiberadas'
import { fotoOtimizavel } from '@/lib/vitrine'

/**
 * A largura real do card (`.lp-grade`, `styles/landing.css`): uma coluna até 819px (a seção tem 16px de
 * margem de cada lado), duas até 1179px e três depois; a margem da seção é `100vw / 9` de cada lado
 * (`--spacing-margem-larga`) e a seção para de crescer em 1120px, o que dá 358px por coluna.
 */
const SIZES_DO_CARD =
	'(max-width: 819px) calc(100vw - 32px), (max-width: 1179px) calc((77.78vw - 24px) / 2), (max-width: 1439px) calc((77.78vw - 48px) / 3), 358px'

/**
 * A foto do card: `next/image` `fill` dentro do `.imovel-foto` (que guarda recorte e selos). Otimizada
 * quando é do site ou do bucket liberado; crua quando não. Se o otimizador falhar (fora do ar, cota da
 * Vercel estourada), o `onError` troca uma vez para a foto crua.
 */
export function FotoDoCard({
	foto,
	liberadas = IMAGENS_LIBERADAS,
}: {
	foto: string
	/** Os hosts do otimizador; o teste passa a lista, sem depender da variável do build. */
	liberadas?: readonly ImagemLiberada[]
}) {
	const [crua, setCrua] = useState(false)
	return (
		<Image
			className="imovel-foto-img"
			src={foto}
			alt=""
			fill
			sizes={SIZES_DO_CARD}
			// sob demanda (o padrão sem `preload`) e com prioridade baixa: no celular a 1,6 Mbps, a foto
			// do primeiro card dividia a banda com a do hero, o LCP (medido em 22/10)
			fetchPriority="low"
			unoptimized={crua || !fotoOtimizavel(foto, liberadas)}
			onError={() => setCrua(true)}
		/>
	)
}

/**
 * O card inteiro é o link para a conversa sobre aquele imóvel: é o que a pessoa quer fazer
 * depois de ver a foto e a parcela, e um alvo grande é o que o dedo acerta.
 *
 * A resposta ao toque vem no `:active` (a pressão), não no fim do toque — ver o CSS de `.imovel`.
 */
export function CardImovel({ imovel }: { imovel: Imovel }) {
	return (
		<li className="lp-card">
			<a className="imovel" href={conversaSobreImovel(imovel)} target="_blank" rel="noopener">
				<div className="imovel-foto">
					<FotoDoCard foto={imovel.foto} />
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
					{imovel.bairro && <p className="imovel-bairro">{imovel.bairro}</p>}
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
