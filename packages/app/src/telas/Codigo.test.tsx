import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Codigo } from './Codigo'

const base = {
	destino: 'm***@gmail.com',
	valor: '123456',
	aoMudar: () => {},
	aoEntrar: () => {},
	aoReenviar: () => {},
	aoVoltar: () => {},
	segundosParaReenviar: 0,
	ocupado: false,
}
const botao = (html: string, rotulo: string) =>
	new RegExp(`<button[^>]*>(?:<span[^>]*></span>)?${rotulo}</button>`).exec(html)?.[0] ??
	`(sem botão "${rotulo}")`

describe('04.2 · Código: um pedido por vez entre "Entrar" e "Reenviar" (review da #285)', () => {
	it('com o "Entrar" em voo, o "Reenviar" fica sem ação', () => {
		const html = renderToStaticMarkup(<Codigo {...base} ocupado />)
		expect(botao(html, 'Reenviar código')).toContain('aria-disabled="true"')
		expect(botao(html, 'Entrar')).toContain('aria-busy="true"')
	})

	it('com o reenvio em voo, o "Entrar" fica sem ação', () => {
		const html = renderToStaticMarkup(<Codigo {...base} reenviando />)
		expect(botao(html, 'Entrar')).toContain('aria-disabled="true"')
		expect(botao(html, 'Reenviar código')).toContain('aria-busy="true"')
	})

	it('sem nada em voo, os dois agem', () => {
		const html = renderToStaticMarkup(<Codigo {...base} />)
		expect(botao(html, 'Entrar')).not.toContain('aria-disabled')
		expect(botao(html, 'Reenviar código')).not.toContain('aria-disabled')
	})
})
