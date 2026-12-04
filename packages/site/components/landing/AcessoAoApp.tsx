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

type Links = ReturnType<typeof linksDoAcesso>

/** No iPhone a App Store vem primeiro; fora dele, a Google Play. */
export function AcessoLiberado({ links, iphone }: { links: Links; iphone: boolean }) {
	const android = (
		<a className={`btn btn-pill lp-acesso-btn${iphone ? '' : ' btn-cta'}`} href={links.android}>
			Baixar na Google Play
		</a>
	)
	const appStore = (
		<a className={`btn btn-pill lp-acesso-btn${iphone ? ' btn-cta' : ''}`} href={links.ios}>
			Baixar na App Store
		</a>
	)
	return (
		<div className="lp-acesso-liberado">
			<div className="lp-acesso-botoes">
				{iphone ? appStore : android}
				{iphone ? android : appStore}
				<a className="btn btn-pill lp-acesso-btn" href={links.web}>
					Usar versão web
				</a>
			</div>
		</div>
	)
}

/**
 * Servidor e primeira pintura mostram o bloqueado (ou, sem captura, os links); quem já liberou
 * (localStorage) troca para o liberado no `useEffect`, sem divergir na hidratação.
 */
export function AcessoAoApp({ captura }: { captura: boolean }) {
	const [estado, setEstado] = useState(() => estadoDoAcesso(false, '', captura))
	const [links, setLinks] = useState<Links | null>(() => (captura ? null : linksDoAcesso()))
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
					src="/brand/dw-aprova-horizontal-cores.png"
					alt="DW Aprova"
					width={200}
					height={50}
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
