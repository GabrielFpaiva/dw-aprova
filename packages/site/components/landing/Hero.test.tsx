import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { HOME } from '@/lib/home'
import { Hero } from './Hero'

describe('Hero', () => {
	it('o título é o h1 que nomeia a seção', () => {
		const html = renderToStaticMarkup(<Hero />)
		expect(html).toContain('aria-labelledby="hero-titulo"')
		expect(html).toMatch(/<h1[^>]*id="hero-titulo"/)
		expect(html).toContain(HOME.hero.titulo.forte)
	})

	it('sem movimento a seção não prende a tela e a marca do fim não existe', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		expect(html).toContain('data-movimento="nao"')
		expect(html).not.toContain('lp-hero-marca')
	})

	it('com movimento a marca do fim é enfeite, fora da árvore de acessibilidade', () => {
		const html = renderToStaticMarkup(<Hero movimento />)
		expect(html).toContain('data-movimento="sim"')
		expect(html).toMatch(
			/class="lp-hero-marca"[^>]*aria-hidden="true"|aria-hidden="true"[^>]*class="lp-hero-marca"/,
		)
	})

	it('as camadas de imagem são decorativas', () => {
		const html = renderToStaticMarkup(<Hero movimento={false} />)
		const imgs = html.match(/<img[^>]*>/g) ?? []
		expect(imgs).toHaveLength(3)
		for (const img of imgs) expect(img).toContain('alt=""')
	})
})
