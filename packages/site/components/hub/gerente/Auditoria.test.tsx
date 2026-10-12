import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/auditoria', useRouter: () => ({}) }))
const { Padrao } = await import('./Auditoria.stories')
const { Auditoria, PERIODOS_DA_A12 } = await import('./Auditoria')

describe('hub · A12 auditoria', () => {
	/**
	 * #134 tirou o seletor de período e deixou um rótulo fixo ("Últimos 7 dias"), porque o seletor não
	 * fazia nada. Com a task 20 ele volta como controle, com as janelas que a API aceita
	 * (`PERIODOS_DA_TRILHA`), e o rótulo é o da janela escolhida.
	 */
	it('o período é um seletor com a janela escolhida, e as janelas são as da API', () => {
		const props = Padrao.args as ComponentProps<typeof Auditoria>
		const html = renderToStaticMarkup(<Auditoria {...props} filtros={{ ...props.filtros, periodo: '30' }} />)
		const botoes = [...html.matchAll(/<button[\s\S]*?<\/button>/g)].map(m => m[0])
		expect(botoes.some(b => b.includes('aria-label="Período: Últimos 30 dias"'))).toBe(true)
		expect(PERIODOS_DA_A12).toEqual(['1', '7', '30', '90'])
	})
})

/** Task 42: a paginação abaixo da trilha, contando eventos (C · Paginação). */
describe('hub · A12 com mais de uma página', () => {
	it('mostra a paginação que recebe, e sem ela nada', () => {
		const args = Padrao.args as ComponentProps<typeof Auditoria>
		const pagina = { atual: 3, porPagina: 50, total: 132 }
		expect(
			renderToStaticMarkup(<Auditoria {...args} paginacao={{ pagina, unidade: 'eventos' }} />),
		).toContain('<p>Mostrando 101–132 de 132 eventos</p>')
		expect(renderToStaticMarkup(<Auditoria {...args} />)).not.toContain('dwhub-paginacao')
	})
})
