import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/auditoria', useRouter: () => ({}) }))
const { Padrao } = await import('./Auditoria.stories')
const { Auditoria } = await import('./Auditoria')

describe('hub · A12 auditoria', () => {
	/**
	 * #134: sem o seletor de período, "1.284 eventos no período" não dizia qual período. A API corta
	 * nos últimos 7 dias quando a leitura não manda `de`; o rótulo diz isso, sem virar controle.
	 */
	it('diz qual é o período, num rótulo que não é botão', () => {
		const props = { ...(Padrao.args as ComponentProps<typeof Auditoria>), periodo: 'Últimos 7 dias' }
		const html = renderToStaticMarkup(<Auditoria {...props} />)
		expect(html).toContain('Últimos 7 dias')
		const botoes = [...html.matchAll(/<button[\s\S]*?<\/button>/g)].map(m => m[0])
		expect(botoes.some(b => b.includes('Últimos 7 dias'))).toBe(false)
	})
})
