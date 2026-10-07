import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { formatarReais, IMOVEIS } from '@/lib/conteudo'
import { CardImovel } from './CardImovel'

describe('CardImovel', () => {
	it('sem parcela não mostra valor nenhum', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={{ ...IMOVEIS[0], parcela: null }} />)
		expect(html).not.toContain('R$')
		expect(html).toContain(IMOVEIS[0].nome)
	})

	it('com parcela mostra o valor mensal, nunca o total', () => {
		const imovel = IMOVEIS[0]
		const html = renderToStaticMarkup(<CardImovel imovel={imovel} />)
		// o único valor do card é a parcela, seguida do "/mês"
		const valores = html.match(/R\$\s?[\d.]+/g) ?? []
		expect(valores).toHaveLength(1)
		expect(html).toContain(`${formatarReais(imovel.parcela ?? 0)}</b><span class="parcela-mes">/mês</span>`)
	})
})
