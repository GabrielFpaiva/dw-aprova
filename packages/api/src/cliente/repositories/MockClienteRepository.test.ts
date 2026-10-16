import { describe, expect, it } from 'bun:test'
import { MockClienteRepository } from './MockClienteRepository'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const T1 = new Date('2026-10-16T12:00:00Z')
const T2 = new Date('2026-10-16T12:05:00Z')

describe('MockClienteRepository', () => {
	it('o aceite dos termos mais velho não sobrescreve o mais recente, como no Drizzle (review do Codex na #272)', async () => {
		const repo = new MockClienteRepository()
		await repo.registrarAceiteDosTermos(CLIENTE_ID, { versao: '2026-10', em: T2 })
		await repo.registrarAceiteDosTermos(CLIENTE_ID, { versao: '2026-09', em: T1 })
		expect(repo.aceites.get(CLIENTE_ID)).toEqual({ versao: '2026-10', em: T2 })
	})
})
