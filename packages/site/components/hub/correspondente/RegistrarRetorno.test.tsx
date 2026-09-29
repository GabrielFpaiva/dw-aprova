import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({
	usePathname: () => '/dwhub/financiamentos/p1',
	useRouter: () => ({}),
}))
const { Padrao } = await import('./RegistrarRetorno.stories')
const { RegistrarRetorno } = await import('./RegistrarRetorno')

type Props = ComponentProps<typeof RegistrarRetorno>

describe('hub · C05 quem é avisado', () => {
	/**
	 * Achado do percurso de 29/09: "Marina Souza é avisada … no Hub" fixava o gênero de quem atende e
	 * prometia um aviso no Hub, que não tem central de notificações (#134). O aviso é o e-mail.
	 */
	it('o texto do aviso não fixa gênero nem promete aviso no Hub', () => {
		const html = renderToStaticMarkup(
			<RegistrarRetorno {...(Padrao.args as Props)} tipo="CONFORMIDADE" corretor="Marcos Lima" />,
		)
		expect(html).toContain('Marcos Lima recebe o aviso por e-mail')
		expect(html).not.toMatch(/avisada|no Hub/)
	})
})
