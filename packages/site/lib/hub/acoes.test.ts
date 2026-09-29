import { describe, expect, it } from 'bun:test'
import { pedidoDaDecisao } from './acoes'

/**
 * Anexo B, P2 do N6 (A06): a recusa vinha de um `window.prompt`, que não dizia que o motivo era
 * obrigatório e sumia calado com ele em branco. O motivo agora vem do diálogo, e a decisão sem ele
 * não vira pedido — o `RecusarSolicitacao` recusaria (422).
 */
describe('hub · decisão da solicitação', () => {
	it('aprovar vai sem corpo de motivo', () => {
		expect(pedidoDaDecisao('s1', { tipo: 'aprovar' })).toEqual({
			caminho: '/solicitacoes/s1/aprovar',
			corpo: {},
		})
	})

	it('recusar leva o motivo, sem os espaços das pontas', () => {
		expect(pedidoDaDecisao('s1', { tipo: 'recusar', motivo: '  Prazo já passou  ' })).toEqual({
			caminho: '/solicitacoes/s1/recusar',
			corpo: { motivo: 'Prazo já passou' },
		})
	})

	it('recusar sem motivo não vira pedido', () => {
		expect(pedidoDaDecisao('s1', { tipo: 'recusar', motivo: '   ' })).toBeNull()
	})
})
