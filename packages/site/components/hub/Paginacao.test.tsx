import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Paginacao } from './Paginacao'

const P = (atual: number, total: number) => ({ atual, porPagina: 50, total })
const botao = (html: string, rotulo: string) =>
	html.match(new RegExp(`<button[^>]*>${rotulo}</button>`))?.[0] ?? ''

describe('hub · C · Paginação (task 42)', () => {
	it('no meio: o texto e os dois botões ligados', () => {
		const html = renderToStaticMarkup(<Paginacao pagina={P(2, 342)} />)
		expect(html).toContain('<p>Mostrando 51–100 de 342</p>')
		expect(botao(html, 'Anterior')).not.toContain('disabled')
		expect(botao(html, 'Próxima')).not.toContain('disabled')
	})
	it('na primeira, a Anterior desligada; na última, a Próxima', () => {
		expect(botao(renderToStaticMarkup(<Paginacao pagina={P(1, 342)} />), 'Anterior')).toContain('disabled')
		expect(botao(renderToStaticMarkup(<Paginacao pagina={P(7, 342)} />), 'Próxima')).toContain('disabled')
	})
	it('numa página só, nada', () => {
		expect(renderToStaticMarkup(<Paginacao pagina={P(1, 12)} />)).toBe('')
		expect(renderToStaticMarkup(<Paginacao pagina={undefined} />)).toBe('')
	})
	it('os botões são do catálogo (a régua conta controle fora dele)', () => {
		const html = renderToStaticMarkup(<Paginacao pagina={P(2, 342)} />)
		expect(botao(html, 'Anterior')).toContain('data-slot="botao"')
	})
})
