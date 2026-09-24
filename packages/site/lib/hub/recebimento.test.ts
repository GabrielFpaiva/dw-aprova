import { describe, expect, it } from 'bun:test'
import { recebidoEmParaApi } from './recebimento'

describe('recebidoEmParaApi', () => {
	it('pedido de hoje, registrado de manhã, não manda data: a API usa agora', () => {
		const hojeDeManha = new Date('2026-09-24T08:30:00-03:00')
		expect(recebidoEmParaApi('24/09/2026', hojeDeManha)).toEqual({})
	})

	it('pedido de hoje, registrado à noite, também não manda', () => {
		const hojeANoite = new Date('2026-09-24T23:30:00-03:00')
		expect(recebidoEmParaApi('24/09/2026', hojeANoite)).toEqual({})
	})

	it('pedido de outro dia vai como o meio-dia de Fortaleza daquele dia', () => {
		const agora = new Date('2026-09-24T08:30:00-03:00')
		expect(recebidoEmParaApi('20/09/2026', agora)).toEqual({ recebidoEm: '2026-09-20T15:00:00.000Z' })
	})

	it('data inválida é null', () => {
		expect(recebidoEmParaApi('31/02/2026')).toBeNull()
		expect(recebidoEmParaApi('ontem')).toBeNull()
	})
})
