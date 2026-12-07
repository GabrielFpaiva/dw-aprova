import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from '@/lib/hub/api'
import {
	conversasDaResposta,
	conversasSoltasDaCopia,
	mensagemDoErroDoPedido,
	quemFoiAvisado,
} from './PedidoDoTitularConectada'

describe('hub · A16 o envio da resposta recusado', () => {
	/**
	 * Decisão 12 de 29/09: a resposta sugerida de "com quem compartilhamos" traz "[nome do banco]", e
	 * a API recusa o envio enquanto ele estiver no texto. A tela diz o que trocar, não "tente de novo".
	 */
	it('sem o nome do banco, pede para trocar o marcador', () => {
		const texto = mensagemDoErroDoPedido(new ErroDaApi(422, 'RESPOSTA_SEM_NOME_DO_BANCO'))
		expect(texto).toContain('[nome do banco]')
		expect(texto).not.toContain('Tente de novo')
	})
})

describe('hub · A16 quem foi avisado', () => {
	it('o aviso gravado antes da 0048 diz DONO e aparece como Gerente', () => {
		expect(quemFoiAvisado({ avisados: [{ id: 'u1', papel: 'DONO' }] })).toBe('Gerente avisado')
	})

	it('DONO e GERENTE no mesmo aviso contam como um papel só', () => {
		expect(
			quemFoiAvisado({
				avisados: [
					{ id: 'u1', papel: 'DONO' },
					{ id: 'u2', papel: 'GERENTE' },
				],
			}),
		).toBe('Gerente avisado')
	})
})

describe('hub · A16 as conversas da Duda por tipo de pedido', () => {
	const conversasDaDuda = { ligadas: 2, soltas: 1 }

	it('só a eliminação leva a contagem ao diálogo de resposta: na cópia, ele diria que a resposta apaga a conversa', () => {
		expect(conversasDaResposta({ pedido: { tipo: 'ELIMINACAO' }, conversasDaDuda })).toEqual(conversasDaDuda)
		expect(conversasDaResposta({ pedido: { tipo: 'COPIA' }, conversasDaDuda })).toBeNull()
	})

	it('o painel da cópia recebe só as soltas, e a API de antes, sem a contagem, não quebra', () => {
		expect(conversasSoltasDaCopia({ pedido: { tipo: 'COPIA' }, conversasDaDuda })).toBe(1)
		expect(conversasSoltasDaCopia({ pedido: { tipo: 'ELIMINACAO' }, conversasDaDuda })).toBeUndefined()
		expect(conversasSoltasDaCopia({ pedido: { tipo: 'COPIA' } })).toBeUndefined()
	})
})
