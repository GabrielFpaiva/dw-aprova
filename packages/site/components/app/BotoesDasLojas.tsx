'use client'

import { useEffect, useState } from 'react'
import { ehIphone, linksDoAcesso } from '@/lib/acessoAoApp'
import { IconeApple, IconePlay } from './icones'

type Links = ReturnType<typeof linksDoAcesso>

/**
 * As duas lojas no formato que o público reconhece (o selo preto "Baixar na / App Store"), grandes, e a versão web
 * por baixo, mais discreta. O nome acessível é a frase inteira ("Baixar na Google Play"), como antes.
 *
 * No iPhone a App Store vem primeiro; fora dele, a Google Play. Nenhum botão anima nem nasce escondido: é a ação
 * principal da página (pedido do Gabriel, 11/12).
 */
export function LojasNaOrdem({ links, iphone }: { links: Links; iphone: boolean }) {
	const appStore = (
		<a className="loja" href={links.ios} key="ios">
			<IconeApple />
			<span>
				<small>Baixar na </small>
				<strong>App Store</strong>
			</span>
		</a>
	)
	const play = (
		<a className="loja" href={links.android} key="android">
			<IconePlay />
			<span>
				<small>Baixar na </small>
				<strong>Google Play</strong>
			</span>
		</a>
	)
	return (
		<div className="lojas">
			<div className="lojas-botoes">{iphone ? [appStore, play] : [play, appStore]}</div>
			<a className="lojas-web" href={links.web}>
				Usar versão web
			</a>
		</div>
	)
}

/** O servidor não sabe o aparelho: nasce na ordem de fora do iPhone e troca no navegador. */
export function BotoesDasLojas() {
	const [iphone, setIphone] = useState(false)
	useEffect(() => setIphone(ehIphone(navigator.userAgent, navigator.maxTouchPoints)), [])
	return <LojasNaOrdem links={linksDoAcesso()} iphone={iphone} />
}
