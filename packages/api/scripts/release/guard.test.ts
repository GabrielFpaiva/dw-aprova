import { describe, expect, it } from 'bun:test'
import { assertProductionDatabase, isLocalDatabase } from './guard'

describe('guard', () => {
	it.each([
		'postgres://u:p@localhost:5432/db',
		'postgres://u:p@127.0.0.1:5437/postgres',
		'postgres://u:p@[::1]:5432/db',
	])('%s é local', url => expect(isLocalDatabase(url)).toBe(true))

	it('o pooler do Supabase não é local', () => {
		expect(
			isLocalDatabase('postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres'),
		).toBe(false)
	})

	it('assertProductionDatabase devolve a URL de um banco remoto', () => {
		const url = 'postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres'
		expect(assertProductionDatabase(url)).toBe(url)
	})

	it('recusa banco local', () => {
		expect(() => assertProductionDatabase('postgres://u:p@127.0.0.1:5437/postgres')).toThrow('local')
	})

	it('recusa URL ausente e explica que não lê DATABASE_URL', () => {
		expect(() => assertProductionDatabase(undefined)).toThrow('RELEASE_DATABASE_URL')
		expect(() => assertProductionDatabase('')).toThrow('DATABASE_URL')
	})
})

describe('guard: o driver pg deixa a query valer sobre o host da URL', () => {
	const remoto = 'postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres'

	it.each([
		'?host=127.0.0.1',
		'?hostaddr=127.0.0.1',
		'?host=%2Fvar%2Frun%2Fpostgresql',
		'?sslmode=require&host=localhost',
	])('recusa uma URL remota com %s (o pg conectaria em outro lugar)', query => {
		expect(() => assertProductionDatabase(`${remoto}${query}`)).toThrow('host=')
	})

	it('parâmetros comuns da query continuam valendo', () => {
		expect(assertProductionDatabase(`${remoto}?sslmode=require`)).toBe(`${remoto}?sslmode=require`)
	})
})
