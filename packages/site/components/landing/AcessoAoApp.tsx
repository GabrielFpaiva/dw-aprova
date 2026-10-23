'use client'

import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'
import { FormularioDeCaptura } from '@/components/captura/FormularioDeCaptura'
import { CAMPANHA_DO_ACESSO, ehIphone, gravarLiberado, lerLiberado, linksDoAcesso } from '@/lib/acessoAoApp'

/** Sem a captura ligada (LGPD, `capturaLigada()`), não há formulário: os links já nascem liberados. */
export function estadoDoAcesso(liberado: boolean, userAgent: string, captura = true, maxTouchPoints = 0) {
	const livre = liberado || !captura
	return { liberado: livre, iphone: livre && ehIphone(userAgent, maxTouchPoints) }
}

export const PASSOS_IPHONE = [
	'Toque em Usar versão web.',
	'No app que abrir, toque em Compartilhar e em Adicionar à tela de início (o app mostra os passos).',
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
 * Servidor e primeira pintura mostram o bloqueado (ou, sem captura, os links); quem já liberou
 * (localStorage) troca para o liberado no `useEffect`, sem divergir na hidratação.
 */
export function AcessoAoApp({ captura }: { captura: boolean }) {
	const [estado, setEstado] = useState(() => estadoDoAcesso(false, '', captura))
	const [links, setLinks] = useState<{ apk?: string; web: string } | null>(() =>
		captura ? null : linksDoAcesso(),
	)
	const regiao = useRef<HTMLDivElement>(null)
	const focar = useRef(false)

	const liberar = useCallback(() => {
		setLinks(linksDoAcesso())
		setEstado(estadoDoAcesso(true, navigator.userAgent, captura, navigator.maxTouchPoints))
	}, [captura])

	useEffect(() => {
		if (lerLiberado() || !captura) liberar()
	}, [liberar, captura])

	// o 201 desmonta o formulário com o foco no botão: leva o foco ao primeiro link liberado
	useEffect(() => {
		if (estado.liberado && focar.current) {
			focar.current = false
			regiao.current?.querySelector<HTMLElement>('a')?.focus()
		}
	}, [estado.liberado])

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
					{captura ? 'Libere seu acesso ao app' : 'Baixe o app'}
				</h2>
				<p>Acompanhe sua aprovação e fale com seu corretor pelo celular.</p>
				<div ref={regiao} aria-live="polite">
					{estado.liberado && links ? (
						<AcessoLiberado links={links} iphone={estado.iphone} />
					) : (
						<FormularioDeCaptura
							campanhaDoLead={CAMPANHA_DO_ACESSO}
							semConversa
							aoReceber={async () => {
								gravarLiberado()
								focar.current = true
								liberar()
							}}
						/>
					)}
				</div>
			</div>
		</section>
	)
}
