import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/financiamentos', useRouter: () => ({}) }))
const { Padrao } = await import('./Financiamentos.stories')
const { Financiamentos } = await import('./Financiamentos')
const { ETAPA_BANCARIA } = await import('../etapas')

describe('hub · A07 financiamentos', () => {
	/**
	 * P2 do N4: a aba dizia "Não está em conformidade" e o selo da linha que ela filtra, "Não conforme".
	 * A aba usa o nome curto da lista, o mesmo do selo; o longo fica no cabeçalho do detalhe.
	 */
	it('a aba da inconformidade tem o nome do selo das linhas', () => {
		const props = Padrao.args as ComponentProps<typeof Financiamentos>
		const html = renderToStaticMarkup(<Financiamentos {...props} />)
		expect(html).toContain(`data-aba="INCONFORME">${ETAPA_BANCARIA.INCONFORME.rotulo}`)
		expect(html).not.toContain('Não está em conformidade')
	})
})

/** Task 92 (reunião de 08/10): o WhatsApp do cliente à vista na fila de financiamentos. */
describe('hub · A07 WhatsApp do cliente', () => {
	type Props = ComponentProps<typeof Financiamentos>
	const base = Padrao.args as Props

	it('com a API que manda o número, a coluna CONTATO leva ao WhatsApp', () => {
		const [primeiro, ...resto] = base.processos
		const html = renderToStaticMarkup(
			<Financiamentos
				{...base}
				processos={[
					{ ...(primeiro as (typeof base.processos)[number]), whatsapp: '83999124477' },
					...resto.map(p => ({ ...p, whatsapp: null })),
				]}
			/>,
		)

		expect(html).toContain('CONTATO')
		expect(html).toContain('href="https://wa.me/5583999124477"')
	})

	it('com a API de antes (sem o campo), a A07 fica como no pen', () => {
		const html = renderToStaticMarkup(<Financiamentos {...base} />)

		expect(html).not.toContain('CONTATO')
	})
})

/** Task 42, primeira PR: a fila que passou de 50 diz que parou, abaixo da tabela. */
describe('hub · A07 com a lista cortada', () => {
	it('mostra o aviso que recebe, e sem ele nada', () => {
		const args = Padrao.args as ComponentProps<typeof Financiamentos>
		const corte = 'Mostrando 50 de 132. Refine pela aba.'
		expect(renderToStaticMarkup(<Financiamentos {...args} corte={corte} />)).toContain(
			`<p class="dwhub-corte">${corte}</p>`,
		)
		expect(renderToStaticMarkup(<Financiamentos {...args} />)).not.toContain('dwhub-corte')
	})
})
