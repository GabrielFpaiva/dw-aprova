import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { EstadoDaTela } from './EstadoDaTela'

describe('hub · EstadoDaTela', () => {
	/** G03: "nunca troca a tela inteira: só o corpo vira esqueleto". */
	it('carregando, a navbar fica e só o corpo vira esqueleto', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} />)
		expect(html).toContain('data-slot="navbar"')
		expect(html).toContain('data-slot="esqueleto"')
		expect(html).toContain('role="status"')
		expect(html).toContain('Carregando')
		expect(html).not.toContain('role="alert"')
	})
	it('com erro, avisa e não desenha esqueleto', () => {
		const html = renderToStaticMarkup(<EstadoDaTela navbar={{ iniciais: 'GP' }} erro={new Error('x')} />)
		expect(html).toContain('role="alert"')
		expect(html).toContain('Não foi possível carregar esta tela')
		expect(html).not.toContain('data-slot="esqueleto"')
	})
})
