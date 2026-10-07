import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { lerVersao } from './versao'

function poolComContagem(count: number) {
	return { query: async () => ({ rows: [{ count }] }) } as never
}

describe('lerVersao', () => {
	it('devolve o commit do ambiente e a contagem de migrations aplicadas', async () => {
		expect(await lerVersao(poolComContagem(64), 'abc123')).toEqual({ commit: 'abc123', migrations: 64 })
	})

	it('sem commit no ambiente (rodando local), devolve null', async () => {
		expect(await lerVersao(poolComContagem(3), undefined)).toEqual({ commit: null, migrations: 3 })
	})

	it('deixa o erro do banco subir: sem banco, o release precisa enxergar a falha', async () => {
		const pool = {
			query: async () => {
				throw new Error('banco fora')
			},
		} as never
		expect((await erroDe(lerVersao(pool, 'abc'))).message).toContain('banco fora')
	})
})
