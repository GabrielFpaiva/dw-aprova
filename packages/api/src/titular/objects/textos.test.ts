import { describe, expect, it } from 'bun:test'
import { RESPOSTA_COMPARTILHAMENTO } from './textos'

describe('titular · a resposta sugerida de "com quem compartilhamos"', () => {
	/**
	 * P2 do N4: a resposta sugerida (que aparece na A16 para o Dono editar) dizia "Caixa Econômica
	 * Federal", e o processo pode ser de outro banco. Nada de "Caixa" no que a tela mostra.
	 */
	it('diz o banco do financiamento sem nomear a Caixa', () => {
		expect(RESPOSTA_COMPARTILHAMENTO).not.toContain('Caixa')
		expect(RESPOSTA_COMPARTILHAMENTO).toContain('banco')
	})
})
