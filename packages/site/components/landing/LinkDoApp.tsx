'use client'

import { type ReactNode, useEffect, useState } from 'react'
import { linkDoAparelho, linksDoAcesso } from '@/lib/acessoAoApp'

/** O servidor não sabe o aparelho: o link nasce na versão web, que abre em qualquer um, e vira o da loja no navegador. */
export function LinkDoApp({ className, children }: { className?: string; children: ReactNode }) {
	const [href, setHref] = useState(linksDoAcesso().web)
	useEffect(() => setHref(linkDoAparelho(navigator.userAgent, navigator.maxTouchPoints)), [])
	return (
		<a className={className} href={href}>
			{children}
		</a>
	)
}
