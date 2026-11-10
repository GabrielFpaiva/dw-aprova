import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/clientes/c1' })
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
