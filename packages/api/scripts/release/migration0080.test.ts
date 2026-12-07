import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classifyMigration, splitStatements } from './classify'

const sql = readFileSync(
	join(import.meta.dir, '../../src/shared/db/drizzle/migrations/0080_pedido_eliminacao_do_app.sql'),
	'utf8',
)

/** O Actions está parado e o `manual.ts` não aplica `hold` sem o código do Gabriel: a 0080 tem de passar sozinha, statement por statement. */
describe('migration 0080 · pedido de exclusão pelo app', () => {
	it('a migration inteira é auto', () => {
		expect(classifyMigration(sql)).toMatchObject({ verdict: 'auto' })
	})

	/** Sozinho, FK e índice único são `hold`; passam porque a tabela nasce na mesma migration. */
	it('os statements com FK e índice único só passam junto do CREATE TABLE', () => {
		const comRestricao = splitStatements(sql).filter(st => /FOREIGN KEY|UNIQUE INDEX/.test(st))
		expect(comRestricao).toHaveLength(4)
		for (const st of comRestricao) expect(classifyMigration(st).verdict).toBe('hold')
	})

	it('só cria: nenhum DROP, SET NOT NULL, CHECK novo em tabela antiga nem IF NOT EXISTS', () => {
		expect(sql).not.toMatch(/DROP |SET NOT NULL|CHECK|IF NOT EXISTS/i)
		expect(sql).toMatch(/CREATE TABLE "pedido_eliminacao_do_app"/)
	})
})
