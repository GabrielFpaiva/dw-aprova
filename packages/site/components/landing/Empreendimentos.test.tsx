import { expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { IMOVEIS } from '@/lib/conteudo'
import { Empreendimentos } from './Empreendimentos'

it('renderiza só três cards e leva ao app, sem mandar os demais cards ao HTML', () => {
	const imoveis = Array.from({ length: 8 }, (_, i) => ({
		...IMOVEIS[0],
		id: `imovel-${i}`,
		nome: `Imóvel ${i}`,
	}))
	const html = renderToStaticMarkup(<Empreendimentos imoveis={imoveis} />)
	expect(html.match(/class="lp-card"/g)).toHaveLength(3)
	expect(html).toContain('Baixar o app e ver todos')
	expect(html).toContain('Imóvel 2')
	expect(html).not.toContain('Imóvel 3')
	expect(html).not.toContain('Imóvel 7')
})
