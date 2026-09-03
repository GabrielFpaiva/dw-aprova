'use client'

import type { ReactNode } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CREDENCIAIS, FRASES, IMAGENS_CAPA, INTERVALO_CAPA, SUBTITULO, VIDEO, WHATSAPP } from '@/lib/conteudo'
import { useIntervalo, useMovimento } from '@/lib/useMovimento'
import { IconeZap } from './icones'

type Midia = 'imagem' | 'video' | 'tubo'

/**
 * Capa da dobra: mídia de fundo e a frase que gira com ela.
 *
 * Três modos, decididos na montagem. Vídeo só onde ele não custa caro — tela larga, sem
 * pedido de menos movimento, sem economia de dados. Nos demais fica a imagem, que é de graça.
 */
export function Capa({
	barra,
	pilha,
	rodape,
}: {
	barra: ReactNode
	pilha: ReactNode
	/** fica dentro do herói: precisa do degradê da base para as logos terem contraste */
	rodape: ReactNode
}) {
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

		if (VIDEO.fonte === 'youtube') {
			// o YouTube recusa embed sem origem HTTP; em file:// ficamos nas imagens
			if (window.location.protocol === 'file:') return
			setMidia('tubo')
			return
		}

		const el = video.current
		if (!el) return
		el.load()
		el.play()
			.then(() => setMidia('video'))
			.catch(() => setMidia('imagem')) // autoplay bloqueado pelo navegador
	}, [movimento])

	const avancar = useCallback(() => setIndice(i => (i + 1) % FRASES.length), [])
	useIntervalo(avancar, INTERVALO_CAPA, true)

	const tubo = `https://www.youtube-nocookie.com/embed/${VIDEO.youtubeId}?autoplay=1&mute=1&loop=1&playlist=${VIDEO.youtubeId}&controls=0&disablekb=1&modestbranding=1&rel=0&playsinline=1&iv_load_policy=3`

	return (
		<header className="hero" data-midia={midia}>
			{midia === 'video' && (
				// biome-ignore lint/a11y/useMediaCaption: vídeo decorativo, mudo e sem fala
				<video ref={video} className="video" muted playsInline loop preload="none" poster={VIDEO.poster}>
					<source src={VIDEO.arquivo.webm} type="video/webm" />
					<source src={VIDEO.arquivo.mp4} type="video/mp4" />
				</video>
			)}

			{midia === 'tubo' && (
				<div className="tubo" aria-hidden="true">
					<iframe src={tubo} title="Vídeo de fundo" allow="autoplay; encrypted-media" />
				</div>
			)}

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
				<div>
					<p className="kicker" style={{ marginBottom: '1.1rem' }}>
						Minha Casa Minha Vida · João Pessoa
					</p>
					<h1>{FRASES[indice]}</h1>
					<p className="dobra-sub" style={{ margin: '1.2rem 0 1.7rem' }}>
						{SUBTITULO}
					</p>

					<a className="btn btn-cta" href={WHATSAPP}>
						<IconeZap tamanho={20} />
						Falar conosco
					</a>

					<p className="cred" style={{ marginTop: '1.5rem' }}>
						{CREDENCIAIS.map((c, i) => (
							<span key={c.termo} style={{ display: 'contents' }}>
								{i > 0 && <i aria-hidden="true" />}
								<span>
									<b>{c.termo}</b> · {c.detalhe}
								</span>
							</span>
						))}
					</p>

					{/* biome-ignore lint/a11y/useSemanticElements: fieldset só cabe em formulário; aqui é um grupo de controles */}
					<div
						className="pontos"
						style={{ marginTop: '1.5rem' }}
						role="group"
						aria-label="Trocar a frase da capa"
					>
						{FRASES.map((frase, i) => (
							<button
								key={frase}
								type="button"
								aria-current={i === indice}
								aria-label={`Mostrar frase ${i + 1} de ${FRASES.length}`}
								onClick={() => setIndice(i)}
							/>
						))}
					</div>
				</div>

				{pilha}
			</div>

			{rodape}
		</header>
	)
}
