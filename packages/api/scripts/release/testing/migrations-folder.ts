import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE_WHEN = 1_700_000_000_000

/**
 * Escreve uma pasta de migrations no formato do drizzle (journal + SQL). O `when` de cada entrada é
 * `BASE_WHEN + idx * 1000`, então uma pasta com só as N primeiras entradas aplicadas e a pasta completa
 * concordam sobre o que já foi aplicado. `when` próprio só para simular a migration de outra branch.
 */
export function writeMigrations(
	folder: string,
	entries: { tag: string; sql: string; when?: number }[],
): void {
	mkdirSync(join(folder, 'meta'), { recursive: true })
	const journal = {
		version: '7',
		dialect: 'postgresql',
		entries: entries.map((entry, idx) => ({
			idx,
			version: '7',
			when: entry.when ?? BASE_WHEN + idx * 1000,
			tag: entry.tag,
			breakpoints: true,
		})),
	}
	writeFileSync(join(folder, 'meta', '_journal.json'), JSON.stringify(journal, null, 2))
	for (const entry of entries) writeFileSync(join(folder, `${entry.tag}.sql`), entry.sql)
}
