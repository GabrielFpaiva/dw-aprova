import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BarraDeBaixo, ChatLigado } from './BarraDeBaixo'

/** Task 109: a aba ativa é a pílula cheia em `green-dark`, com ícone e nome brancos. */
describe('BarraDeBaixo', () => {
	it('só a aba da rota é verde cheia', () => {
		const html = renderToStaticMarkup(<BarraDeBaixo ativa="perfil" aoIr={() => {}} />)
		expect(html.match(/bg-green-dark/g)).toHaveLength(1)
		expect(html).not.toContain('bg-green-soft')
		expect(html).toMatch(/aria-current="page"[^>]*bg-green-dark|bg-green-dark[^>]*aria-current="page"/)
	})

	it('a aba da Duda só entra com o chat ligado, entre a compra e o perfil', () => {
		const rotulos = (ligado: boolean) =>
			[
				...renderToStaticMarkup(
					<ChatLigado value={ligado}>
						<BarraDeBaixo ativa="explorar" aoIr={() => {}} />
					</ChatLigado>,
				).matchAll(/<span[^>]*>([^<]+)</g),
			].map(m => m[1])
		expect(rotulos(false)).toEqual(['Explorar', 'Minha compra', 'Perfil'])
		expect(rotulos(true)).toEqual(['Explorar', 'Minha compra', 'Duda', 'Perfil'])
	})
})
