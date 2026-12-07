'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import { RevelaLinhas } from '@/components/motion/RevelaLinhas'
import { ehIphone, linksDoAcesso } from '@/lib/acessoAoApp'
import { HOME } from '@/lib/home'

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

/** "Baixe o app" da home: aberta a todos. O servidor não sabe o aparelho; no iPhone a ordem troca no navegador. */
export function AcessoAoApp() {
	const { titulo, frase } = HOME.app
	const [iphone, setIphone] = useState(false)
	useEffect(() => setIphone(ehIphone(navigator.userAgent, navigator.maxTouchPoints)), [])

	return (
		<section className="lp-secao lp-acesso" aria-labelledby="acesso-titulo">
			<div className="lp-acesso-texto">
				<Image
					className="lp-acesso-marca"
					src="/brand/dw-aprova-horizontal-cores.png"
					alt="DW Aprova"
					width={200}
					height={50}
				/>
				<RevelaLinhas texto={titulo} className="lp-titulo" id="acesso-titulo" />
				<p>{frase}</p>
				<AcessoLiberado links={linksDoAcesso()} iphone={iphone} />
			</div>
		</section>
	)
}
