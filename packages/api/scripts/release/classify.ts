export type Verdict = 'auto' | 'hold'

export interface Classification {
	verdict: Verdict
	reasons: string[]
}

const HOLD_MARKER = /--\s*release:\s*hold\b/i

function closeQuote(sql: string, start: number): number {
	let i = start + 1
	while (i < sql.length) {
		if (sql[i] === "'") {
			if (sql[i + 1] === "'") {
				i += 2
				continue
			}
			return i + 1
		}
		i++
	}
	return sql.length
}

/**
 * Parte o SQL em comandos: tira comentários, separa por `--> statement-breakpoint` e por `;`, e não
 * parte texto entre aspas simples nem blocos `$$ ... $$` (corpo de função, `DO`, `cron.schedule`).
 */
export function splitStatements(sql: string): string[] {
	const statements: string[] = []
	let current = ''
	const flush = () => {
		const statement = current.replace(/\s+/g, ' ').trim()
		if (statement) statements.push(statement)
		current = ''
	}

	let i = 0
	while (i < sql.length) {
		if (sql.startsWith('-->', i)) {
			const breakpoint = /^-->\s*statement-breakpoint/.exec(sql.slice(i, i + 40))
			if (breakpoint) {
				flush()
				i += breakpoint[0].length
				continue
			}
		}
		if (sql.startsWith('--', i)) {
			const end = sql.indexOf('\n', i)
			i = end === -1 ? sql.length : end
			continue
		}
		if (sql.startsWith('/*', i)) {
			const end = sql.indexOf('*/', i + 2)
			i = end === -1 ? sql.length : end + 2
			continue
		}
		const char = sql.charAt(i)
		if (char === "'") {
			const end = closeQuote(sql, i)
			current += sql.slice(i, end)
			i = end
			continue
		}
		if (char === '$') {
			const tag = /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 40))
			if (tag) {
				const close = sql.indexOf(tag[0], i + tag[0].length)
				const stop = close === -1 ? sql.length : close + tag[0].length
				current += sql.slice(i, stop)
				i = stop
				continue
			}
		}
		if (char === ';') {
			flush()
			i++
			continue
		}
		current += char
		i++
	}
	flush()
	return statements
}

const DESTRUCTIVE = /\b(DROP\s+(TABLE|COLUMN|TYPE|SCHEMA)|TRUNCATE|DELETE\s+FROM)\b/i

// Só adicionam ou afrouxam: a API velha, que ainda roda durante o deploy, não percebe.
const SAFE_KINDS =
	/^(CREATE|ALTER TABLE|ALTER TYPE|ALTER POLICY|ALTER FUNCTION|ALTER SEQUENCE|DROP INDEX|INSERT|COMMENT|GRANT|REVOKE|DO)\b/i

function holdReason(statement: string): string | null {
	const quoted = statement.length > 70 ? `${statement.slice(0, 70)}…` : statement

	if (/^DO\b/i.test(statement) && statement.includes('$')) {
		return DESTRUCTIVE.test(statement) ? `bloco DO com comando destrutivo: ${quoted}` : null
	}
	if (/\bDROP\s+(TABLE|COLUMN|TYPE|SCHEMA|FUNCTION|TRIGGER|POLICY)\b/i.test(statement)) {
		return `apaga objeto: ${quoted}`
	}
	if (/\bDROP\s+DEFAULT\b/i.test(statement)) return `remove valor padrão: ${quoted}`
	if (/\bALTER\s+COLUMN\b.*\b(SET\s+DATA\s+TYPE|TYPE)\s/i.test(statement)) {
		return `muda o tipo de uma coluna: ${quoted}`
	}
	if (/\bSET\s+NOT\s+NULL\b/i.test(statement)) return `torna coluna obrigatória: ${quoted}`
	if (/\bRENAME\b/i.test(statement)) return `renomeia objeto: ${quoted}`
	if (/^(DELETE\s+FROM|TRUNCATE)\b/i.test(statement)) return `apaga dados: ${quoted}`
	if (/^UPDATE\b/i.test(statement)) {
		return /\bWHERE\b/i.test(statement) ? null : `UPDATE sem WHERE: ${quoted}`
	}
	if (/^CREATE\s+OR\s+REPLACE\s+FUNCTION\b/i.test(statement)) {
		return `redefine função que já está em uso: ${quoted}`
	}
	if (/\bcron\./i.test(statement)) return `mexe em agendamento (pg_cron): ${quoted}`
	if (
		/\bADD\s+COLUMN\b/i.test(statement) &&
		/\bNOT\s+NULL\b/i.test(statement) &&
		!/\bDEFAULT\b/i.test(statement)
	) {
		return `coluna obrigatória sem valor padrão: ${quoted}`
	}
	if (SAFE_KINDS.test(statement)) return null
	return `comando não reconhecido: ${quoted}`
}

export function classifyMigration(sql: string): Classification {
	const reasons: string[] = []
	if (HOLD_MARKER.test(sql)) reasons.push('marcador `-- release: hold` no arquivo')
	for (const statement of splitStatements(sql)) {
		const reason = holdReason(statement)
		if (reason) reasons.push(reason)
	}
	return { verdict: reasons.length ? 'hold' : 'auto', reasons }
}
