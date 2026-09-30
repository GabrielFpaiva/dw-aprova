import { describe, expect, it } from 'bun:test'
import { CANAL_DA_RESPOSTA, ENTREGA_DA_RESPOSTA } from './rotulosDoPedido'

describe('hub · A16 como a resposta chegou ao titular', () => {
	/** P2 do N4: o subtítulo dizia "entregue por whatsapp", o enum em minúsculas. */
	it('cada canal tem a sua frase, com o nome escrito como na tela', () => {
		expect(ENTREGA_DA_RESPOSTA.WHATSAPP).toBe('entregue por WhatsApp')
		expect(ENTREGA_DA_RESPOSTA.TELEFONE).toBe('entregue por telefone')
		expect(ENTREGA_DA_RESPOSTA.PRESENCIAL).toBe('entregue pessoalmente')
		expect(Object.keys(ENTREGA_DA_RESPOSTA).sort()).toEqual(Object.keys(CANAL_DA_RESPOSTA).sort())
	})
})
