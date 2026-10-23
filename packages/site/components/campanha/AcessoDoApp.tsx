'use client'

import { useEffect, useState } from 'react'
import { AcessoLiberado } from '@/components/landing/AcessoAoApp'
import { ehIphone, lerLiberado, linksDoAcesso } from '@/lib/acessoAoApp'
import { EVENTO_ABRIR_VIDEO } from '@/lib/videoDeLancamento'

/**
 * Fecho da seção do app na LP de anúncio: o vídeo sempre, e os links do app só para quem já deixou o contato no
 * formulário da página (`gravarLiberado` em `CapturaDaCampanha`). Servidor e primeira pintura mostram o bloqueado.
 */
export function AcessoDoApp() {
	const [liberado, setLiberado] = useState<{
		links: ReturnType<typeof linksDoAcesso>
		iphone: boolean
	} | null>(null)

	useEffect(() => {
		if (lerLiberado())
			setLiberado({ links: linksDoAcesso(), iphone: ehIphone(navigator.userAgent, navigator.maxTouchPoints) })
	}, [])

	return (
		<>
			<div className="campanha-app-acesso">
				{liberado ? (
					<AcessoLiberado links={liberado.links} iphone={liberado.iphone} />
				) : (
					<a href="#cadastro">Quero liberar meu acesso ao app</a>
				)}
				{process.env.NEXT_PUBLIC_VIDEO_URL && (
					<button type="button" onClick={() => dispatchEvent(new Event(EVENTO_ABRIR_VIDEO))}>
						Assistir ao vídeo
					</button>
				)}
			</div>
			{!liberado && (
				<span>
					Deixe seu contato no formulário para liberar o acesso. A gente também apresenta o app a você.
				</span>
			)}
		</>
	)
}
