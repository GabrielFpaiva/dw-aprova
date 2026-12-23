import { describe, expect, it } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const PASTA = join(import.meta.dir, 'migrations')

interface Entrada {
	idx: number
	when: number
	tag: string
}

const journal = JSON.parse(readFileSync(join(PASTA, 'meta', '_journal.json'), 'utf8')) as {
	entries: Entrada[]
}
const snapshot = (tag: string) =>
	JSON.parse(readFileSync(join(PASTA, 'meta', `${tag.slice(0, 4)}_snapshot.json`), 'utf8')) as {
		id: string
		prevId: string
	}

/**
 * A ordem das migrations (junção da #439 com a #441, 22/12): o `drizzle-kit migrate` aplica só as de `when` maior que o
 * da última aplicada, e pula em silêncio a que vem depois no journal com `when` menor. Duas branches com a mesma
 * numeração se juntam renumerando uma delas; renomear sem refazer o `when` e o snapshot deixaria a migration de fora em
 * todo banco que já tem a outra.
 */
describe('journal das migrations', () => {
	it('o `when` cresce junto com o número, e cada tag tem o seu .sql', () => {
		journal.entries.forEach((e, i) => {
			const anterior = journal.entries[i - 1]
			if (anterior) expect([e.tag, e.when > anterior.when]).toEqual([e.tag, true])
			expect(e.tag.startsWith(String(e.idx).padStart(4, '0'))).toBe(true)
			expect(existsSync(join(PASTA, `${e.tag}.sql`))).toBe(true)
		})
	})

	it('o snapshot da última aponta para o da anterior', () => {
		const [anterior, ultima] = journal.entries.slice(-2)
		expect(snapshot(ultima!.tag).prevId).toBe(snapshot(anterior!.tag).id)
	})
})
