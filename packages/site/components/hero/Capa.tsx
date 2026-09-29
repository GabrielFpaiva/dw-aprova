'use client'

import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CREDENCIAIS, FRASES, IMAGENS_CAPA, INTERVALO_CAPA, SUBTITULO, VIDEO, WHATSAPP } from '@/lib/conteudo'
import { useIntervalo, useMovimento } from '@/lib/useMovimento'
import { IconeZap } from './icones'

type Midia = 'imagem' | 'video'

/**
 * Capa da dobra: mídia de fundo e a frase que gira com ela.
 *
 * O bloco do texto (título, subtítulo, botão e credenciais) fica centrado na dobra, e os
 * empreendimentos desfilam numa faixa embaixo dele: o `carrossel` é o último filho do hero,
 * e não uma coluna ao lado do título.
 *
 * Dois modos de mídia, decididos na montagem. Vídeo só onde ele não custa caro — tela larga, sem
 * pedido de menos movimento, sem economia de dados. Nos demais fica a imagem, que é de graça.
 */
export function Capa({ barra, carrossel }: { barra: ReactNode; carrossel: ReactNode }) {
	const movimento = useMovimento()
	const [indice, setIndice] = useState(0)
	const [midia, setMidia] = useState<Midia>('imagem')
	const video = useRef<HTMLVideoElement>(null)

	useEffect(() => {
		if (!movimento) return
		const largo = window.matchMedia('(min-width: 820px)').matches
		// `connection` não existe em todos os navegadores; ausência significa "não sei"
		const con = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } })
			.connection
		const economica = con?.saveData === true || /(^|-)(2g|slow-2g)$/.test(con?.effectiveType ?? '')
		if (!largo || economica) return

		const el = video.current
		if (!el) return
		el.load()
		el.play()
			.then(() => setMidia('video'))
			.catch(() => setMidia('imagem')) // autoplay bloqueado pelo navegador
	}, [movimento])

	const avancar = useCallback(() => setIndice(i => (i + 1) % FRASES.length), [])
	useIntervalo(avancar, INTERVALO_CAPA, true)

	return (
		<header className="hero" data-midia={midia}>
			{/*
			 * O vídeo fica montado desde a primeira pintura, mesmo no modo imagem: quem decide
			 * se a mídia vira vídeo é o `play()`, que precisa do ref — montar o elemento só
			 * depois de `midia === 'video'` deixa o ref nulo e o vídeo nunca começa. Com
			 * `preload="none"` estar montado não baixa nada; o CSS o esconde até ele tocar.
			 */}
			<video ref={video} className="video" muted playsInline loop preload="none" poster={VIDEO.poster}>
				<source src={VIDEO.arquivo.webm} type="video/webm" />
				<source src={VIDEO.arquivo.mp4} type="video/mp4" />
			</video>

			{midia === 'imagem' &&
				IMAGENS_CAPA.map((url, i) => (
					<div
						key={url}
						className="slide"
						data-ativo={i === indice}
						style={{ backgroundImage: `url(${url})` }}
					/>
				))}

			<div className="scrim" />
			{barra}

			<div className="shell dobra">
				<h1 key={indice}>{FRASES[indice]}</h1>
				<p className="dobra-sub">{SUBTITULO}</p>

				<a className="btn btn-cta" href={WHATSAPP}>
					<IconeZap tamanho={20} />
					Falar conosco
				</a>

				<p className="cred">
					{CREDENCIAIS.map((c, i) => (
						<span key={c.termo} style={{ display: 'contents' }}>
							{i > 0 && <i aria-hidden="true" />}
							<span>
								<b>{c.termo}</b>
								{c.detalhe && ` ${c.detalhe}`}
							</span>
						</span>
					))}
				</p>
			</div>

			{carrossel}
		</header>
	)
}
