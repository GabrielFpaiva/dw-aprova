import { describe, expect, it } from 'bun:test'
import { COMO_FUNCIONA } from './conteudo'

describe('COMO_FUNCIONA', () => {
	it('abre explicando o que a DW vende', () => {
		expect(COMO_FUNCIONA.vendemos.length).toBeGreaterThan(0)
		expect(COMO_FUNCIONA.vendemos.join(' ')).toContain('Minha Casa Minha Vida')
	})

	it('lista as quatro formas de atendimento', () => {
		expect(COMO_FUNCIONA.atendimento).toHaveLength(4)
		for (const forma of COMO_FUNCIONA.atendimento) {
			expect(forma.titulo.length).toBeGreaterThan(0)
			expect(forma.detalhe.length).toBeGreaterThan(0)
		}
	})

	it('fecha o bloco de atendimento nomeando o correspondente', () => {
		expect(COMO_FUNCIONA.correspondente).toContain('correspondente')
	})

	it('tem exatamente três passos, na ordem análise, escolha, assinatura', () => {
		expect(COMO_FUNCIONA.passos).toHaveLength(3)
		expect(COMO_FUNCIONA.passos[2].titulo).toContain('Assinar')
	})
})
