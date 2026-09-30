import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from '@/lib/hub/api'
import { mensagemDoErroDoPedido } from './PedidoDoTitularConectada'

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
