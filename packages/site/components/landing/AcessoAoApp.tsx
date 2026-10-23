'use client'

import Image from 'next/image'
import { useCallback, useEffect, useState } from 'react'
import { FormularioDeCaptura } from '@/components/captura/FormularioDeCaptura'
import { CAMPANHA_DO_ACESSO, ehIphone, gravarLiberado, lerLiberado, linksDoAcesso } from '@/lib/acessoAoApp'

export function estadoDoAcesso(liberado: boolean, userAgent: string) {
	return { liberado, iphone: liberado && ehIphone(userAgent) }
}

const PASSOS_IPHONE = [
	'Abra esta página no Safari.',
	'Toque em Compartilhar.',
	'Escolha Adicionar à tela de início.',
]

export function AcessoLiberado({ links, iphone }: { links: { apk?: string; web: string }; iphone: boolean }) {
	return (
		<div className="lp-acesso-liberado">
			<div className="lp-acesso-botoes">
				{links.apk && (
					<a className="btn btn-cta btn-pill lp-acesso-btn" href={links.apk}>
						Baixar para Android
					</a>
				)}
				<a className="btn btn-pill lp-acesso-btn" href={links.web}>
					Usar versão web
				</a>
			</div>
			{iphone && (
				<ol className="lp-acesso-passos" aria-label="Como instalar no iPhone">
					{PASSOS_IPHONE.map(p => (
						<li key={p}>{p}</li>
					))}
				</ol>
			)}
		</div>
	)
}

/**
 * Servidor e primeira pintura sempre mostram o bloqueado; quem já liberou (localStorage) troca para
 * o liberado no `useEffect`, sem divergir na hidratação.
 */
export function AcessoAoApp() {
	const [estado, setEstado] = useState({ liberado: false, iphone: false })
	const [links, setLinks] = useState<{ apk?: string; web: string } | null>(null)

	const liberar = useCallback(() => {
		setLinks(linksDoAcesso())
		setEstado(estadoDoAcesso(true, navigator.userAgent))
	}, [])

	useEffect(() => {
		if (lerLiberado()) liberar()
	}, [liberar])

	return (
		<section id="acesso-ao-app" className="lp-secao lp-acesso" aria-labelledby="acesso-titulo">
			<div className="lp-acesso-texto">
				<Image
					className="lp-acesso-marca"
					src="/brand/monograma-cores.png"
					alt="DW Imóveis"
					width={79}
					height={44}
				/>
				<h2 id="acesso-titulo" className="lp-titulo">
					Libere seu acesso ao app
				</h2>
				<p>Acompanhe sua aprovação e fale com seu corretor pelo celular.</p>
				{estado.liberado && links ? (
					<AcessoLiberado links={links} iphone={estado.iphone} />
				) : (
					<FormularioDeCaptura
						campanhaDoLead={CAMPANHA_DO_ACESSO}
						semConversa
						aoReceber={async () => {
							gravarLiberado()
							liberar()
						}}
					/>
				)}
			</div>
		</section>
	)
}
