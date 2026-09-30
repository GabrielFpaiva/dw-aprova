import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { Padrao } = await import('./VisaoGeral.stories')
const { VisaoGeral } = await import('./VisaoGeral')

type Props = ComponentProps<typeof VisaoGeral>

describe('hub · C01 sua fila', () => {
	/**
	 * Achado do percurso de 29/09: a linha da fila não abria o processo. Ela abre a C02 pela Tabela,
	 * e o nome do cliente é o link que dá o Tab e o "abrir em nova aba" (contrato da `Tabela`).
	 */
	it('a linha abre a C02 do processo, com o nome do cliente como link', () => {
		const base = Padrao.args as Props
		const [primeiro] = base.processos
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				processos={[
					{ ...(primeiro as Props['processos'][number]), processoHref: '/dwhub/financiamentos/p1' },
				]}
			/>,
		)
		expect(html).toMatch(/<tr[^>]*data-clicavel/)
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/financiamentos\/p1"[^>]*>Carlos Henrique Lima<\/a>/)
	})
})

describe('hub · C01 navbar (task 55)', () => {
	it('sem "Nova simulação", e com a Disponibilidade no menu', () => {
		const html = renderToStaticMarkup(<VisaoGeral {...(Padrao.args as Props)} />)
		expect(html).not.toContain('Nova simulação')
		expect(html).toMatch(
			/<a[^>]*href="\/dwhub\/disponibilidade"[^>]*><span[^>]*>Disponibilidade<\/span><\/a>/,
		)
	})
})
