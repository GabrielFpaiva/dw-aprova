import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao } = await import('./Negociacao.stories')
const { NegociacaoDoCorretor } = await import('./Negociacao')

type Props = ComponentProps<typeof NegociacaoDoCorretor>
const comSimulacao = (extra: Partial<Props>): Props => {
	const base = Padrao.args as Props
	return {
		...base,
		financiamento: [{ rotulo: 'Parcela estimada', valor: 'R$ 735,61' }],
		acoes: { ...base.acoes, aceitarSimulacao: true },
		pdfDaSimulacao: {},
		...extra,
	}
}

/** Teste de 28/09: a simulação só aparecia na lateral da aba Negociação. */
describe('hub · B08 aba Financiamento', () => {
	it('embutida no cliente, mostra só o financiamento: simulação, PDF e aceite, sem a jornada', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor {...comSimulacao({ embutido: true, soFinanciamento: true })} />,
		)
		expect(html).toContain('R$ 735,61')
		expect(html).toContain('Ver PDF')
		expect(html).toContain('Cliente aceitou a simulação')
		expect(html).not.toContain('Etapa comercial')
	})

	it('na própria B08, a aba Financiamento deixa de ser "em construção"', () => {
		const html = renderToStaticMarkup(
			<NegociacaoDoCorretor
				{...comSimulacao({ abaAtiva: 'FINANCIAMENTO', conteudoDaAba: <p>em construção</p> })}
			/>,
		)
		expect(html).toContain('Cliente aceitou a simulação')
		expect(html).not.toContain('em construção')
	})
})
