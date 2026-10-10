import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { AVISO_DO_PEDIDO_DE_ACESSO, mensagemDoPedidoDeAcesso } from './pedidoDeAcesso'

/** Anexo B, item 32: o pedido não dava retorno, e o segundo clique virava o erro genérico. */
describe('hub · "Pedir acesso ao Gerente" da B09', () => {
	it('o pedido que deu certo avisa', () => {
		expect(AVISO_DO_PEDIDO_DE_ACESSO).toBe('Pedido de acesso enviado ao Gerente.')
	})

	it('o segundo pedido diz que o primeiro está esperando', () => {
		expect(mensagemDoPedidoDeAcesso(new ErroDaApi(409, 'SOLICITACAO_PENDENTE_EXISTE'))).toBe(
			'Você já pediu acesso a esta negociação. O pedido está com o Gerente.',
		)
	})

	it('o acesso que ainda vale, a negociação fora do alcance e a sessão expirada têm texto próprio', () => {
		expect(mensagemDoPedidoDeAcesso(new ErroDaApi(409, 'NEGOCIACAO_NAO_ENCERRADA'))).toBe(
			'O seu acesso a este documento ainda está valendo. Atualize a página.',
		)
		expect(mensagemDoPedidoDeAcesso(new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA'))).toBe(
			'A negociação deste documento não está mais com você.',
		)
		expect(mensagemDoPedidoDeAcesso(new ErroDaApi(401, 'NAO_AUTENTICADO'))).toBe(
			// o texto de toda ação (`textoGeralDaAcao`, task 48)
			'A sua sessão expirou. Entre de novo.',
		)
	})

	it('o resto cai no genérico', () => {
		expect(mensagemDoPedidoDeAcesso(new Error('rede'))).toBe(
			'Não foi possível pedir o acesso agora. Tente de novo.',
		)
	})
})
