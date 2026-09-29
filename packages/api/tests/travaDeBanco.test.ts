import { describe, expect, it } from 'bun:test'
import { hostNaoLocal } from './travaDeBanco'

/**
 * Achado do percurso de 29/09: a trava conferia só `new URL(valor).hostname`, e o `pg` conecta no
 * `?host=` (ou `?hostaddr=`) da query quando ele vem — uma URL "local" levava ao banco remoto.
 */
describe('trava de banco dos testes', () => {
	it('host local passa', () => {
		expect(hostNaoLocal('postgres://postgres:postgres@127.0.0.1:5437/dw_ap')).toBeUndefined()
		expect(hostNaoLocal('postgres://postgres:postgres@localhost:5437/dw_ap')).toBeUndefined()
		expect(hostNaoLocal('postgres://postgres:postgres@[::1]:5437/dw_ap')).toBeUndefined()
		expect(hostNaoLocal('postgres://u:s@127.0.0.1:5437/db?host=localhost')).toBeUndefined()
	})

	it('host remoto na autoridade é recusado', () => {
		expect(hostNaoLocal('postgres://u:s@db.exemplo.supabase.co:5432/postgres')).toBe('db.exemplo.supabase.co')
	})

	it('host remoto no ?host= ou ?hostaddr= da query é recusado, mesmo com a autoridade local', () => {
		expect(hostNaoLocal('postgres://u:s@127.0.0.1:5437/db?host=db.exemplo.supabase.co')).toBe(
			'db.exemplo.supabase.co',
		)
		expect(hostNaoLocal('postgres://u:s@localhost:5437/db?hostaddr=203.0.113.7')).toBe('203.0.113.7')
		expect(hostNaoLocal('postgres://u:s@localhost/db?host=localhost&host=10.0.0.9')).toBe('10.0.0.9')
	})

	it('URL sem host é recusada: o pg cairia no PGHOST, que ninguém conferiu', () => {
		expect(hostNaoLocal('postgres:///db')).toBe('')
	})
})
