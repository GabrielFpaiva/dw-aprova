import { describe, expect, it } from 'bun:test'
import { discoverPending, type Journal } from './pending'

const journal: Journal = {
	entries: [
		{ idx: 0, when: 100, tag: '0000_base' },
		{ idx: 1, when: 200, tag: '0001_extra' },
		{ idx: 2, when: 300, tag: '0002_nova' },
	],
}

describe('discoverPending', () => {
	it('nada pendente quando a última aplicada é a última do journal', () => {
		expect(discoverPending(journal, { count: 3, lastCreatedAt: 300 })).toEqual({ kind: 'none' })
	})

	it('devolve a migration que falta, na ordem do journal', () => {
		expect(discoverPending(journal, { count: 2, lastCreatedAt: 200 })).toEqual({
			kind: 'pending',
			migrations: [{ idx: 2, when: 300, tag: '0002_nova' }],
		})
	})

	it('devolve várias pendentes', () => {
		const resultado = discoverPending(journal, { count: 1, lastCreatedAt: 100 })
		expect(resultado.kind === 'pending' && resultado.migrations.map(m => m.tag)).toEqual([
			'0001_extra',
			'0002_nova',
		])
	})

	it('ordena pelo `when` mesmo se o journal vier embaralhado', () => {
		const embaralhado: Journal = { entries: [...journal.entries].reverse() }
		const resultado = discoverPending(embaralhado, { count: 1, lastCreatedAt: 100 })
		expect(resultado.kind === 'pending' && resultado.migrations.map(m => m.tag)).toEqual([
			'0001_extra',
			'0002_nova',
		])
	})

	it('divergência: produção à frente do journal', () => {
		const resultado = discoverPending(journal, { count: 4, lastCreatedAt: 400 })
		expect(resultado.kind).toBe('drift')
		expect(resultado.kind === 'drift' && resultado.reason).toMatch(/à frente/)
	})

	it('divergência: a contagem registrada não bate com o que o journal prevê', () => {
		const resultado = discoverPending(journal, { count: 2, lastCreatedAt: 300 })
		expect(resultado.kind).toBe('drift')
		expect(resultado.kind === 'drift' && resultado.reason).toMatch(/prevê 3/)
	})

	it('divergência: tabela de migrations vazia ou inexistente em produção', () => {
		for (const applied of [
			{ count: 0, lastCreatedAt: null },
			{ count: 0, lastCreatedAt: 100 },
		]) {
			const resultado = discoverPending(journal, applied)
			expect(resultado.kind).toBe('drift')
			expect(resultado.kind === 'drift' && resultado.reason).toMatch(/vazia/)
		}
	})
})
