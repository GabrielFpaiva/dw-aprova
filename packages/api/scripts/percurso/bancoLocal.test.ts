import { describe, expect, it } from 'bun:test'
import { exigirBancoLocal } from './bancoLocal'

describe('exigirBancoLocal (a trava da semente do percurso, que faz TRUNCATE)', () => {
	it('aceita o Postgres local', () => {
		const url = 'postgres://postgres:postgres@127.0.0.1:5437/dw_a1'
		expect(exigirBancoLocal(url)).toBe(url)
		expect(exigirBancoLocal('postgres://postgres:postgres@localhost:5437/dw_a1')).toBeString()
		expect(exigirBancoLocal('postgres://postgres:postgres@[::1]:5437/dw_a1')).toBeString()
	})

	it('recusa host remoto e URL ausente', () => {
		expect(() => exigirBancoLocal('postgres://u:p@db.abc.supabase.co:5432/postgres')).toThrow('não é local')
		expect(() => exigirBancoLocal('')).toThrow('Defina DATABASE_URL')
	})

	// O `pg` lê a URL com o `pg-connection-string`, que deixa o `?host=` da query valer sobre o host
	// da autoridade: `new URL(...).hostname` diz 127.0.0.1 e a conexão vai para o remoto.
	it('recusa host remoto escondido na query, que é onde o pg de fato conecta', () => {
		expect(() => exigirBancoLocal('postgres://u:p@127.0.0.1:5437/postgres?host=db.abc.supabase.co')).toThrow(
			'não é local',
		)
		expect(() => exigirBancoLocal('postgres://u:p@localhost:5437/postgres?hostaddr=10.0.0.9')).toThrow(
			'não é local',
		)
	})

	it('recusa URL sem host, que cairia no PGHOST do ambiente', () => {
		expect(() => exigirBancoLocal('postgres:///postgres')).toThrow('não é local')
	})
})
