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
