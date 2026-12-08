import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { linksDoAcesso } from '@/lib/acessoAoApp'
import { AcessoAoApp, AcessoLiberado } from './AcessoAoApp'

const LINKS = { android: 'https://x.test/play', ios: 'https://x.test/ios', web: 'https://x.test/web' }

describe('AcessoAoApp', () => {
	it('a seção da home é aberta a todos: diz que o app está nas lojas e traz os três links, sem formulário', () => {
		const html = renderToStaticMarkup(<AcessoAoApp />)
		const texto = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
		expect(html).toContain('aria-labelledby="acesso-titulo"')
		expect(texto).toContain('Baixe o app')
		expect(texto).toContain('Já disponível na Google Play e na App Store.')
		for (const href of Object.values(linksDoAcesso())) expect(html).toContain(`href="${href}"`)
		expect(html).not.toContain('<form')
	})

	it('liberado em Android: baixa na Play e usa a web, sem passos', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone={false} />)
		expect(html).toContain(`href="${LINKS.android}"`)
		expect(html).toContain('Baixar na Google Play')
		expect(html).toContain(`href="${LINKS.web}"`)
		expect(html).toContain('Usar versão web')
		expect(html).not.toContain('<ol')
	})

	it('liberado no iPhone: a App Store vem primeiro e não há passos de instalar o site', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone />)
		expect(html).toContain(`href="${LINKS.ios}"`)
		expect(html).toContain('Baixar na App Store')
		expect(html.indexOf('Baixar na App Store')).toBeLessThan(html.indexOf('Baixar na Google Play'))
		expect(html).not.toContain('<ol')
	})

	it('liberado fora do iPhone também oferece a App Store, depois da Play', () => {
		const html = renderToStaticMarkup(<AcessoLiberado links={LINKS} iphone={false} />)
		expect(html).toContain('Baixar na App Store')
		expect(html.indexOf('Baixar na Google Play')).toBeLessThan(html.indexOf('Baixar na App Store'))
	})
})
