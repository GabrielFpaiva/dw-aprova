import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeCancelarPedido } from './DialogoDeCancelarPedido'

/** Task 97: a confirmação antes de cancelar o pedido de documento personalizado. */
describe('hub · diálogo de cancelar pedido', () => {
	it('diz o que some e que não se desfaz, com "Voltar" no lugar de "Cancelar"', () => {
		const html = renderToStaticMarkup(<DialogoDeCancelarPedido nome="Declaração do empregador" />)

		expect(html).toContain('Cancelar pedido')
		expect(html).toContain('Declaração do empregador')
		expect(html).toContain('some das pendências')
		expect(html).toContain('>Voltar<')
		expect(html).not.toContain('>Cancelar<')
	})

	it('enviando, o botão gira e o diálogo não fecha; a recusa aparece', () => {
		const html = renderToStaticMarkup(
			<DialogoDeCancelarPedido nome="Declaração do empregador" enviando erro="Tente de novo." />,
		)

		expect(html).toContain('aria-busy="true"')
		expect(html).toContain('Tente de novo.')
	})
})
