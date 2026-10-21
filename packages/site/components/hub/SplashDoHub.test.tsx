import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { esperaDaSplash, SplashDoHub } from './SplashDoHub'

describe('hub · SplashDoHub', () => {
	it('anuncia o carregamento com a marca do Hub', () => {
		const html = renderToStaticMarkup(<SplashDoHub />)
		expect(html).toContain('role="status"')
		expect(html).toContain('dwhub-splash-orbita')
		expect(html).not.toContain('DW HUB')
		expect(html).toContain('Carregando o Hub')
	})
	/** Sem o mínimo, uma sessão em cache faz a splash piscar por um quadro. */
	it('segura a splash até o mínimo, e não espera nada depois dele', () => {
		expect(esperaDaSplash(1000, 1100, 400)).toBe(300)
		expect(esperaDaSplash(1000, 1400, 400)).toBe(0)
		expect(esperaDaSplash(1000, 2000, 400)).toBe(0)
	})
})
