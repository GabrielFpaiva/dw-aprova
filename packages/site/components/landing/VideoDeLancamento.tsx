'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { EVENTO_ABRIR_VIDEO, gravarVisto, lerVisto } from '@/lib/videoDeLancamento'

export function deveAbrirSozinho({ visto, reduzirMovimento }: { visto: boolean; reduzirMovimento: boolean }) {
	return !visto && !reduzirMovimento
}

/** `<source media>` dentro de `<video>` é ignorado pelos navegadores: a escolha é feita em JS, antes de abrir. */
export function escolherFonte({
	estreito,
	vertical,
	horizontal,
}: {
	estreito: boolean
	vertical?: string
	horizontal: string
}) {
	return estreito && vertical ? vertical : horizontal
}

type Props = { url?: string; verticalUrl?: string; legendaUrl?: string }

/**
 * Vídeo de lançamento num `<dialog>` modal. Servidor e primeira pintura renderizam fechado (sem
 * baixar nada: `preload="none"`); a primeira visita abre no `useEffect`. Sem `NEXT_PUBLIC_VIDEO_URL`
 * não renderiza nada. Esc fecha (nativo); a flag grava ao fechar e ao terminar.
 */
export function VideoDeLancamento({
	url = process.env.NEXT_PUBLIC_VIDEO_URL,
	verticalUrl = process.env.NEXT_PUBLIC_VIDEO_VERTICAL_URL,
	legendaUrl = process.env.NEXT_PUBLIC_VIDEO_LEGENDA_URL,
}: Props) {
	const dialogo = useRef<HTMLDialogElement>(null)
	const video = useRef<HTMLVideoElement>(null)
	const [aberto, setAberto] = useState(false)
	const [mudo, setMudo] = useState(true)
	const [fonte, setFonte] = useState<string>()

	const abrir = useCallback(() => {
		if (!url) return
		setFonte(
			escolherFonte({
				estreito: matchMedia('(max-width: 600px)').matches,
				vertical: verticalUrl,
				horizontal: url,
			}),
		)
		setMudo(true)
		setAberto(true)
	}, [url, verticalUrl])

	useEffect(() => {
		if (!url) return
		const reduzirMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches
		if (deveAbrirSozinho({ visto: lerVisto(), reduzirMovimento })) abrir()
		addEventListener(EVENTO_ABRIR_VIDEO, abrir)
		return () => removeEventListener(EVENTO_ABRIR_VIDEO, abrir)
	}, [url, abrir])

	useEffect(() => {
		const d = dialogo.current
		if (!aberto || !d) return
		if (!d.open) d.showModal()
		video.current?.play().catch(() => {})
	}, [aberto])

	// fechado: solta o arquivo carregado (sem `src`, `load()` zera a mídia)
	useEffect(() => {
		if (!fonte) video.current?.load()
	}, [fonte])

	if (!url) return null

	const fechar = () => {
		gravarVisto()
		setAberto(false)
		video.current?.pause()
		setFonte(undefined)
	}

	return (
		<dialog ref={dialogo} className="lp-video" aria-labelledby="video-titulo" onClose={fechar}>
			<h2 id="video-titulo" className="lp-video-titulo">
				Veja como funciona
			</h2>
			<video
				ref={video}
				src={fonte}
				poster={
					fonte && /lancamento-[^/]+\.mp4$/.test(fonte)
						? fonte.replace(/lancamento-([^/]+)\.mp4$/, 'poster-$1.jpg')
						: undefined
				}
				className="lp-video-player"
				muted={mudo}
				crossOrigin="anonymous"
				autoPlay
				playsInline
				controls
				preload={aberto ? 'auto' : 'none'}
				onEnded={() => gravarVisto()}
			>
				{legendaUrl && fonte && (
					<track kind="captions" src={legendaUrl} srcLang="pt-BR" label="Português" default />
				)}
			</video>
			<div className="lp-video-barra">
				{mudo && (
					<button
						type="button"
						className="btn btn-cta btn-pill lp-video-btn"
						onClick={() => {
							setMudo(false)
							if (video.current) video.current.muted = false
						}}
					>
						Ligar som
					</button>
				)}
				<button
					type="button"
					className="btn btn-pill lp-video-btn"
					aria-label="Fechar vídeo"
					onClick={() => dialogo.current?.close()}
				>
					Fechar
				</button>
			</div>
		</dialog>
	)
}
