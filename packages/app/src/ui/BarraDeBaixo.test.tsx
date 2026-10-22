import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BarraDeBaixo } from './BarraDeBaixo'

/** Task 109: a aba ativa é a pílula cheia em `green-dark`, com ícone e nome brancos. */
describe('BarraDeBaixo', () => {
	it('só a aba da rota é verde cheia', () => {
		const html = renderToStaticMarkup(<BarraDeBaixo ativa="perfil" aoIr={() => {}} />)
		expect(html.match(/bg-green-dark/g)).toHaveLength(1)
		expect(html).not.toContain('bg-green-soft')
		expect(html).toMatch(/aria-current="page"[^>]*bg-green-dark|bg-green-dark[^>]*aria-current="page"/)
	})
})
