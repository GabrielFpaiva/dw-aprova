import { describe, expect, it, mock } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { Navbar } = await import('./Navbar')
const { Sino } = await import('./SinoDeNotificacoes')

/**
 * Task 23: o sino volta à navbar com a central (G02) existindo. A #134 o tirou porque "uma bolinha sempre
 * acesa não diz nada a quem usa": agora ela acende só com não lidas, e o sino leva à central.
 */
describe('hub · o sino da navbar', () => {
	it('leva à central de notificações', () => {
		const html = renderToStaticMarkup(<Sino naoLidas={0} />)
		expect(html).toContain('href="/dwhub/notificacoes"')
	})

	it('com não lidas, o marcador acende e o nome diz quantas', () => {
		const html = renderToStaticMarkup(<Sino naoLidas={3} />)
		expect(html).toContain('dwhub-notificacoes-marcador')
		expect(html).toContain('aria-label="Notificações, 3 não lidas"')
	})

	it('sem não lidas, ou antes de a contagem chegar, o marcador fica apagado', () => {
		for (const naoLidas of [0, undefined]) {
			const html = renderToStaticMarkup(<Sino naoLidas={naoLidas} />)
			expect(html).not.toContain('dwhub-notificacoes-marcador')
			expect(html).toContain('aria-label="Notificações"')
		}
	})

	/** No desktop, onde o pen o desenha (b001Qn, frame D6DlQD): entre a busca e a ação, antes do avatar. */
	it('fica nas ações da navbar, antes do avatar', () => {
		const html = renderToStaticMarkup(<Navbar iniciais="GP" notificacoes={{ naoLidas: 2 }} />)
		const acoes = html.slice(html.indexOf('dwhub-navbar-acoes'))
		expect(acoes.indexOf('dwhub-notificacoes')).toBeGreaterThan(-1)
		expect(acoes.indexOf('dwhub-notificacoes')).toBeLessThan(acoes.indexOf('dwhub-perfil'))
	})

	/** Fora do layout do Hub (as stories) não há papel: sem leitura, sem sino, como a busca global. */
	it('fora do layout, sem papel e sem contagem fixa, não aparece', () => {
		expect(renderToStaticMarkup(<Navbar iniciais="GP" />)).not.toContain('dwhub-notificacoes')
	})
})
