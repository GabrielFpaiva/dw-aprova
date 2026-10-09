import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ListaDocumentos } from './ListaDocumentos'

/** Task 97: na C02, o pedido que o correspondente pode cancelar ganha o "Cancelar pedido" na linha. */
describe('hub · lista de documentos da C02', () => {
	it('o pedido com aoCancelar mostra "Cancelar pedido"; o outro não', () => {
		const html = renderToStaticMarkup(
			<ListaDocumentos
				documentos={[
					{ id: 'v1', nome: 'Declaração do empregador', situacao: 'PEDIDO', aoCancelar: () => undefined },
					{ id: 'v2', nome: 'Certidão de casamento', situacao: 'PEDIDO' },
				]}
			/>,
		)

		expect(html.split('>Cancelar pedido<').length - 1).toBe(1)
		expect(html).toContain('aria-label="Cancelar pedido: Declaração do empregador"')
	})
})
