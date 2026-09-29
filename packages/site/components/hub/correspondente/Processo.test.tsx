import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({
	usePathname: () => '/dwhub/financiamentos/p1',
	useRouter: () => ({}),
}))
const { Padrao } = await import('./Processo.stories')
const { Processo } = await import('./Processo')

type Props = ComponentProps<typeof Processo>

/** O painel "O que fazer agora" da lateral, até o painel seguinte. */
const painelDeAcoes = (html: string) =>
	html.slice(html.indexOf('O que fazer agora'), html.indexOf('Ver todos'))

describe('hub · C02 o que fazer agora', () => {
	/**
	 * Achado do percurso de 29/09: em "Enviado" a API manda só AVANCAR_ETAPA, que o painel não
	 * desenhava, e a frase de "nada a fazer" só saía com a lista vazia — o painel ficava em branco.
	 */
	it('em documentação enviada, o painel oferece avançar a etapa', () => {
		const html = renderToStaticMarkup(<Processo {...(Padrao.args as Props)} acoes={['AVANCAR_ETAPA']} />)
		expect(painelDeAcoes(html)).toContain('Avançar etapa')
	})

	it('sem ação nenhuma, o painel diz que não há nada a fazer', () => {
		const html = renderToStaticMarkup(<Processo {...(Padrao.args as Props)} acoes={[]} />)
		expect(painelDeAcoes(html)).toContain('Nada a fazer agora')
	})

	it('inconforme, o painel reenvia e não oferece o avançar genérico', () => {
		const html = renderToStaticMarkup(
			<Processo {...(Padrao.args as Props)} acoes={['REGISTRAR_INCONFORMIDADE', 'REENVIAR']} />,
		)
		expect(painelDeAcoes(html)).toContain('Corrigido: reenviar para análise')
		expect(painelDeAcoes(html)).not.toContain('Avançar etapa')
	})
})
