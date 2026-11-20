import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { clienteAbreviado, ehPedidoVelho, mensagemDoAcolhimento } from './pedidoDoApp'

describe('hub · pedidos de exclusão feitos no app', () => {
	it('abrevia o clienteId aos 8 primeiros caracteres', () => {
		expect(clienteAbreviado('0b9d6c1e-aaaa-bbbb-cccc-1234567890ab')).toBe('0b9d6c1e')
	})

	it('o 404 é linha velha: a tela relê, não mostra erro', () => {
		expect(ehPedidoVelho(new ErroDaApi(404, 'PEDIDO_DO_APP_NAO_ENCONTRADO'))).toBe(true)
		expect(ehPedidoVelho(new ErroDaApi(500, null))).toBe(false)
	})

	it('erro genérico cai no texto padrão do Hub', () => {
		expect(mensagemDoAcolhimento(new ErroDaApi(422, 'OUTRO'))).toBe(
			'Não foi possível acolher. Tente de novo.',
		)
		expect(mensagemDoAcolhimento(new ErroDaApi(403, null))).toBe('Você não tem permissão para fazer isso.')
	})
})
