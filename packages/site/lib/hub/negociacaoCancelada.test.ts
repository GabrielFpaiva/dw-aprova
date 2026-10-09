import { describe, expect, it } from 'bun:test'
import { textoSemNegociacao } from './negociacaoCancelada'

/**
 * Task 44, item 4: as abas Negociação e Financiamento do cliente diziam "ainda não tem negociação
 * aberta" a quem teve uma, cancelada.
 */
describe('hub · B16/A04 a aba sem negociação que conta', () => {
	it('quem teve uma cancelada: qual, e quando', () => {
		expect(
			textoSemNegociacao({
				id: 'n1',
				unidade: 'Reserva do Vale · T2 · 704',
				canceladaEm: '2026-08-20T13:00:00.000Z',
			}),
		).toBe('A negociação de Reserva do Vale · T2 · 704 foi cancelada em 20/08/2026.')
	})

	it('quem nunca teve: sem o "aberta", que sugeria uma fechada', () => {
		expect(textoSemNegociacao(null)).toBe('Este cliente ainda não tem negociação.')
		// a API de antes não manda o campo
		expect(textoSemNegociacao(undefined)).toBe('Este cliente ainda não tem negociação.')
	})
})
