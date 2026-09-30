import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/desempenho', useRouter: () => ({}) }))
const { Padrao, MesEncerrado } = await import('./Desempenho.stories')
const { Desempenho } = await import('./Desempenho')
const { DialogoDeMeta } = await import('./DialogoDeMeta')

const props = Padrao.args as ComponentProps<typeof Desempenho>
const html = renderToStaticMarkup(<Desempenho {...props} />)

/** Task 73: o painel de metas e desempenho do Gerente. */
describe('hub · metas e desempenho', () => {
	it('mostra por corretor as vendas contra a meta, o VGV e a comissão', () => {
		expect(html).toContain('Marina Souza')
		expect(html).toContain('2 de 6 · 33%')
		expect(html).toContain('R$ 335.000,50')
		expect(html).toContain('R$ 9.025,03 · 1 sem percentual')
	})

	it('a meta batida ganha o selo verde; o desativado, o selo dele e nenhuma ação', () => {
		expect(html).toContain('data-tom="green">4 de 4 · 100%')
		expect(html).toContain('data-tom="neutro">Desativado')
		expect(html.match(/Definir meta/g)).toHaveLength(3)
	})

	/**
	 * Review da #193: o desativado com meta num mês aberto (desativado depois de o Gerente definir a
	 * de outubro) segue somando na meta da equipe. A API deixa tirar; a tela oferece só isso.
	 */
	it('o desativado com meta oferece "Tirar a meta", e só ele', () => {
		expect(html.match(/Tirar a meta/g)).toHaveLength(1)
		expect(html).toMatch(/Paulo Nunes(?:(?!<\/tr>)[\s\S])*Tirar a meta/)
		expect(html).not.toMatch(/Rafael Lima(?:(?!<\/tr>)[\s\S])*Tirar a meta/)
	})

	it('o mês que acabou não oferece "Definir meta"', () => {
		const encerrado = renderToStaticMarkup(
			<Desempenho {...(MesEncerrado.args as ComponentProps<typeof Desempenho>)} />,
		)
		expect(encerrado).not.toContain('Definir meta')
		expect(encerrado).not.toContain('Tirar a meta')
	})

	describe('diálogo da meta', () => {
		const dialogo = (texto: string, atual: number | null) =>
			renderToStaticMarkup(
				<DialogoDeMeta corretor="Diego" mes="setembro de 2026" texto={texto} atual={atual} />,
			)

		it('o Salvar só liga quando a meta muda; vazio vira "Tirar a meta"', () => {
			expect(dialogo('6', 6)).toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[\s\S])*Salvar meta/)
			expect(dialogo('8', 6)).not.toMatch(/<button[^>]*disabled[^>]*>(?:(?!<\/button>)[\s\S])*Salvar meta/)
			expect(dialogo('', 6)).toContain('Tirar a meta')
		})

		it('fora de 1 a 999 diz o limite', () => {
			expect(dialogo('1000', null)).toContain('A meta vai de 1 a 999 vendas.')
		})
	})
})
