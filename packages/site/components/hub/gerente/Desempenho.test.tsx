import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/desempenho' })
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

	/**
	 * Task 118: a venda da Gerente conta e a linha dela aparece, mas `PUT /metas` só aceita corretor. Sem
	 * "Definir meta" nem "Tirar a meta" para quem a API marca com `recebeMeta: false`; a linha sem o
	 * campo (API de antes) segue como era.
	 */
	it('a linha da gerente (recebeMeta falso) não oferece meta; as outras seguem com a ação', () => {
		const comGerente = renderToStaticMarkup(
			<Desempenho
				{...props}
				corretores={[
					...props.corretores,
					{
						id: '6',
						nome: 'Gabriela Gerente',
						ativo: true,
						recebeMeta: false,
						progresso: '1 · sem meta',
						metaBatida: false,
						temMeta: false,
						vgv: 'R$ 300.000',
						comissao: 'R$ 15.000',
					},
				]}
			/>,
		)

		expect(comGerente).toContain('Gabriela Gerente')
		expect(comGerente.match(/Definir meta/g)).toHaveLength(3)
		expect(comGerente).not.toMatch(/Gabriela Gerente(?:(?!<\/tr>)[\s\S])*(?:Definir meta|Tirar a meta)/)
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
