import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { linksDoAcesso } from '@/lib/acessoAoApp'
import { BotaoDoApp } from './BotaoDoApp'
import { BotoesDasLojas, LojasNaOrdem } from './BotoesDasLojas'

const LINKS = { android: 'https://x.test/play', ios: 'https://x.test/ios', web: 'https://x.test/web' }
const texto = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')

describe('BotoesDasLojas', () => {
	it('fora do iPhone: a Play primeiro, depois a App Store, e a versão web por último', () => {
		const html = renderToStaticMarkup(<LojasNaOrdem links={LINKS} iphone={false} />)
		const t = texto(html)
		expect(t.indexOf('Baixar na Google Play')).toBeGreaterThanOrEqual(0)
		expect(t.indexOf('Baixar na Google Play')).toBeLessThan(t.indexOf('Baixar na App Store'))
		expect(t.indexOf('Baixar na App Store')).toBeLessThan(t.indexOf('Usar versão web'))
		for (const href of Object.values(LINKS)) expect(html).toContain(`href="${href}"`)
	})

	it('no iPhone a App Store vem primeiro', () => {
		const t = texto(renderToStaticMarkup(<LojasNaOrdem links={LINKS} iphone />))
		expect(t.indexOf('Baixar na App Store')).toBeLessThan(t.indexOf('Baixar na Google Play'))
	})

	it('o servidor manda os três links de verdade, sem formulário e sem nada escondido', () => {
		const html = renderToStaticMarkup(<BotoesDasLojas />)
		for (const href of Object.values(linksDoAcesso())) expect(html).toContain(`href="${href}"`)
		expect(html).not.toContain('<form')
		expect(html).not.toMatch(/\shidden[\s=>]/)
		expect(html).not.toContain('data-mv')
	})
})

describe('BotaoDoApp', () => {
	it('nasce levando à seção #baixar da página, que funciona sem JavaScript', () => {
		const html = renderToStaticMarkup(<BotaoDoApp className="x">Baixar o app</BotaoDoApp>)
		expect(html).toContain('href="#baixar"')
		expect(texto(html)).toBe('Baixar o app')
	})
})
