import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/leads', useRouter: () => ({}) }))
const { Padrao } = await import('./Leads.stories')
const { LeadsParaRecuperar } = await import('./Leads')

const props = Padrao.args as ComponentProps<typeof LeadsParaRecuperar>
const html = renderToStaticMarkup(<LeadsParaRecuperar {...props} />)

/** Task 53: a fila de leads do Dono. */
describe('hub · A02 leads do Dono', () => {
	it('é só leitura: nem "Registrar", nem "Liberar", nem o botão verde (decisão 11)', () => {
		expect(html).not.toContain('Registrar')
		expect(html).not.toContain('Liberar')
		expect(html).not.toContain('Novo lead')
	})

	it('a linha vencendo o prazo tem o selo e a espera em destaque; a do prazo, o selo do estado', () => {
		expect(html.match(/Vencendo o prazo<\/span>/g)).toHaveLength(2)
		expect(html.match(/dwhub-espera-vencida/g)).toHaveLength(2)
		expect(html).toContain('data-tom="warn">Contato pendente')
	})

	it('a linha leva à A04 do cliente e mostra o corretor da carteira', () => {
		expect(html).toContain('href="/dwhub/clientes/1"')
		expect(html).toContain('Camila Rocha')
	})

	it('o menu do Dono tem Leads, em destaque nesta tela', () => {
		expect(html).toMatch(
			/href="\/dwhub\/leads"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/dwhub\/leads"/,
		)
	})
})
