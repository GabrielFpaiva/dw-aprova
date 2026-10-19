import { describe, expect, it } from 'bun:test'
import { assertProductionDatabase, assertVerifiedTls, isLocalDatabase } from './guard'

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

describe('guard: a migração à mão só fala com o certificado do pooler conferido', () => {
	const pooler = 'postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres'
	const ca = '/tmp/supabase-ca.crt'
	const existe = (caminho: string) => caminho === ca

	it('aceita verify-full com o sslrootcert de um arquivo que existe', () => {
		const url = `${pooler}?sslmode=verify-full&sslrootcert=${ca}`
		expect(assertVerifiedTls(url, existe)).toBe(url)
	})

	it.each([
		['sem sslmode', `${pooler}?sslrootcert=${ca}`],
		['sslmode=require (cifra, mas não confere quem responde)', `${pooler}?sslmode=require&sslrootcert=${ca}`],
		['sslmode=verify-ca (não confere o nome)', `${pooler}?sslmode=verify-ca&sslrootcert=${ca}`],
		['sslmode=no-verify', `${pooler}?sslmode=no-verify&sslrootcert=${ca}`],
		// o pg-connection-string fica com o ÚLTIMO valor repetido, e o `searchParams.get` leria o primeiro
		['sslmode repetido', `${pooler}?sslmode=verify-full&sslmode=disable&sslrootcert=${ca}`],
	])('recusa %s', (_, url) => {
		expect(() => assertVerifiedTls(url, existe)).toThrow('sslmode=verify-full')
	})

	it.each([
		['sem sslrootcert', `${pooler}?sslmode=verify-full`],
		['sslrootcert vazio', `${pooler}?sslmode=verify-full&sslrootcert=`],
		[
			'sslrootcert de um arquivo que não existe',
			`${pooler}?sslmode=verify-full&sslrootcert=/tmp/nao-existe.crt`,
		],
		['sslrootcert repetido', `${pooler}?sslmode=verify-full&sslrootcert=${ca}&sslrootcert=/tmp/outro.crt`],
	])('recusa %s, e diz de onde baixar a CA', (_, url) => {
		expect(() => assertVerifiedTls(url, existe)).toThrow('prod-ca-2021.crt')
	})

	it('recusa o pooler de transação (6543): migration é no de sessão, na 5432', () => {
		const url = `${pooler.replace(':5432', ':6543')}?sslmode=verify-full&sslrootcert=${ca}`
		expect(() => assertVerifiedTls(url, existe)).toThrow('5432')
	})
})
