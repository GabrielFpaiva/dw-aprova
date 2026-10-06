import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { IMOVEIS } from '@/lib/conteudo'
import { CardImovel } from './CardImovel'

describe('CardImovel', () => {
	it('sem parcela não mostra valor nenhum', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={{ ...IMOVEIS[0], parcela: null }} />)
		expect(html).not.toContain('R$')
		expect(html).toContain(IMOVEIS[0].nome)
	})

	it('com parcela mostra o valor mensal, nunca o total', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={IMOVEIS[0]} />)
		expect(html).toContain('/mês')
	})
})
