import { describe, expect, it } from 'bun:test'
import { comLimite, TempoEsgotado } from './comLimite'

describe('comLimite', () => {
	it('devolve o valor quando a promessa termina a tempo', async () => {
		expect(await comLimite(Promise.resolve(7), 50)).toBe(7)
	})

	it('rejeita com TempoEsgotado quando a promessa não termina', async () => {
		const nunca = new Promise<number>(() => {})
		const erro = await comLimite(nunca, 10).catch(e => e)
		expect(erro).toBeInstanceOf(TempoEsgotado)
		expect((erro as Error).message).toBe('sem resposta em 10 ms')
	})

	it('repassa o erro da própria promessa', async () => {
		const erro = await comLimite(Promise.reject(new Error('caiu')), 50).catch(e => e)
		expect((erro as Error).message).toBe('caiu')
	})
})
