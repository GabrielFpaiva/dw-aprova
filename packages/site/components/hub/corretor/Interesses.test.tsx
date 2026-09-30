import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Interesses.stories')
const { Interesses } = await import('./Interesses')

type Props = ComponentProps<typeof Interesses>

describe('hub · B16 interesses', () => {
	/** Task 56 (reunião de 29/09, noite): "Iniciar negociação" em verde cheio com texto branco. */
	it('"Iniciar negociação" sai no botão verde', () => {
		const html = renderToStaticMarkup(<Interesses {...(Padrao.args as Props)} />)
		expect(html).toMatch(/<button[^>]*data-variante="verde"[^>]*>(?:(?!<\/button>).)*Iniciar negociação/)
		expect(html).not.toContain('data-variante="aprovar"')
	})
})
