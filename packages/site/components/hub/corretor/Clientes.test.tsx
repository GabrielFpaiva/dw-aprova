import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes', useRouter: () => ({}) }))
const { Padrao } = await import('./Clientes.stories')
const { ClientesDoCorretor } = await import('./Clientes')

describe('hub · B04 meus clientes', () => {
	/** WCAG 2.4.4: o leitor de tela lista os links sem a linha; um "WhatsApp" por cliente não diz de quem é. */
	it('o WhatsApp de cada linha leva o nome do cliente', () => {
		const html = renderToStaticMarkup(
			<ClientesDoCorretor {...(Padrao.args as ComponentProps<typeof ClientesDoCorretor>)} />,
		)
		expect(html).toContain('aria-label="WhatsApp de Ana Paula Santos"')
		expect(html).toContain('aria-label="WhatsApp de Carlos Henrique Lima"')
	})
})
