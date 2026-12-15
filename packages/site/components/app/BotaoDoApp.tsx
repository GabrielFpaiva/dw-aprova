'use client'

import { Smartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { linkDoBotao, SECAO_DE_BAIXAR } from '@/lib/acessoAoApp'

/**
 * Um botão "Baixar o app" que abre a loja do aparelho num toque (`linkDoBotao`). O servidor não sabe o aparelho: o
 * link nasce na seção `#baixar` da própria página, que funciona em qualquer um e sem JavaScript, e vira o da loja no
 * navegador do celular.
 */
export function BotaoDoApp({ className, children }: { className?: string; children: string }) {
	const [href, setHref] = useState(SECAO_DE_BAIXAR)
	useEffect(() => setHref(linkDoBotao(navigator.userAgent, navigator.maxTouchPoints)), [])
	return (
		<a className={className} href={href}>
			<Smartphone size={22} aria-hidden="true" />
			{children}
		</a>
	)
}
