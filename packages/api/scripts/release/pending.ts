export interface JournalEntry {
	idx: number
	when: number
	tag: string
}

export interface Journal {
	entries: JournalEntry[]
}

/** O que `drizzle.__drizzle_migrations` registra em produção. */
export interface AppliedState {
	count: number
	lastCreatedAt: number | null
}

export type Discovery =
	| { kind: 'none' }
	| { kind: 'pending'; migrations: JournalEntry[] }
	| { kind: 'drift'; reason: string }

/**
 * Faz a mesma conta do migrator do Drizzle: aplica as entradas do journal cujo `when` é maior que o
 * `created_at` da última migration registrada. Se o banco e o journal não contam a mesma história, não
 * adivinha: devolve `drift`.
 */
export function discoverPending(journal: Journal, applied: AppliedState): Discovery {
	const entries = [...journal.entries].sort((a, b) => a.when - b.when)
	const last = applied.lastCreatedAt

	if (last === null || applied.count === 0) {
		return {
			kind: 'drift',
			reason: 'a tabela drizzle.__drizzle_migrations está vazia ou não existe em produção',
		}
	}

	const newest = entries.at(-1)
	if (newest && last > newest.when) {
		return { kind: 'drift', reason: 'produção está à frente do journal do repositório' }
	}

	const pending = entries.filter(entry => entry.when > last)
	const expectedApplied = entries.length - pending.length
	if (applied.count !== expectedApplied) {
		return {
			kind: 'drift',
			reason: `produção registra ${applied.count} migrations aplicadas, o journal prevê ${expectedApplied} até a última aplicada`,
		}
	}

	return pending.length ? { kind: 'pending', migrations: pending } : { kind: 'none' }
}
