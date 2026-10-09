export type Verdict = 'auto' | 'hold'

export interface Classification {
	verdict: Verdict
	reasons: string[]
}

const HOLD_MARKER = /--\s*release:\s*hold\b/i

function closeQuote(sql: string, start: number, quote: string): number {
	let i = start + 1
	while (i < sql.length) {
		if (sql[i] === quote) {
			if (sql[i + 1] === quote) {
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
		// Texto entre aspas simples e identificador entre aspas duplas: `;` e `--` dentro deles não valem nada.
		if (char === "'" || char === '"') {
			const end = closeQuote(sql, i, char)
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

// Só adicionam ou afrouxam: a API velha, que ainda roda durante o deploy, não percebe.
const SAFE_KINDS =
	/^(CREATE\s+(?:TABLE|UNIQUE\s+INDEX|INDEX|TYPE|SEQUENCE|SCHEMA|VIEW|MATERIALIZED\s+VIEW|FUNCTION|EXTENSION|DOMAIN|STATISTICS)|ALTER TABLE|ALTER TYPE|ALTER SEQUENCE|DROP INDEX|INSERT|COMMENT|GRANT|REVOKE|DO|WITH)\b/i

// As únicas formas de DROP que não apagam nada que a API velha use. Tirando elas, qualquer `DROP` que sobre
// no texto é perigoso: assim `DROP "b"`, `DROP IF EXISTS "b"` e `DROP COLUMN` caem na mesma regra.
const SAFE_DROPS = /\bDROP\s+(INDEX|CONSTRAINT|NOT\s+NULL)\b/gi

function shorten(text: string): string {
	return text.length > 70 ? `${text.slice(0, 70)}…` : text
}

/** Há um `WHERE` fora de qualquer parêntese? Ignora o que está entre aspas e dentro de CTE ou subconsulta. */
function hasTopLevelWhere(text: string): boolean {
	let depth = 0
	let i = 0
	while (i < text.length) {
		const char = text.charAt(i)
		if (char === "'" || char === '"') {
			i = closeQuote(text, i, char)
			continue
		}
		if (char === '(') depth++
		else if (char === ')') depth = Math.max(0, depth - 1)
		else if (depth === 0 && /^WHERE\b/i.test(text.slice(i, i + 6)) && !/\w/.test(text.charAt(i - 1)))
			return true
		i++
	}
	return false
}

// `UPDATE [ONLY] tabela[*] [[AS] alias] SET`: as formas que o Postgres aceita antes do SET.
const UPDATE_TARGET = /\bUPDATE\s+(?:ONLY\s+)?[\w."]+\*?(?:\s+(?:AS\s+)?[\w"]+)?\s+SET\b/i

const UPDATE_TARGET_ALL = new RegExp(UPDATE_TARGET.source, 'gi')

/** Onde termina o trecho que começa em `start`: no `)` que fecha o grupo em que ele está, ou no `;`, ou no fim. */
function endOfScope(text: string, start: number): number {
	let depth = 0
	let i = start
	while (i < text.length) {
		const char = text.charAt(i)
		if (char === "'" || char === '"') {
			i = closeQuote(text, i, char)
			continue
		}
		if (char === '(') depth++
		else if (char === ')') {
			if (depth === 0) return i
			depth--
		} else if (char === ';' && depth === 0) return i
		i++
	}
	return text.length
}

function updateWithoutWhere(text: string): boolean {
	for (const match of text.matchAll(UPDATE_TARGET_ALL)) {
		const start = match.index ?? 0
		if (!hasTopLevelWhere(text.slice(start, endOfScope(text, start)))) return true
	}
	return false
}

/**
 * As regras que valem para qualquer texto SQL: um comando solto ou o corpo inteiro de um bloco `DO`, inclusive o
 * que está escrito dentro de `EXECUTE '...'`. Não são ancoradas no começo do comando, justamente para enxergar o
 * perigo escondido no meio.
 */
function structuralReason(text: string): string | null {
	const quoted = shorten(text)

	if (/\bDROP\s+DEFAULT\b/i.test(text)) return `remove valor padrão: ${quoted}`
	if (/\bDROP\b/i.test(text.replace(SAFE_DROPS, ''))) return `apaga objeto: ${quoted}`
	if (/\bALTER\s+(?:COLUMN\s+)?(?:"[^"]+"|\w+)\s+(?:SET\s+DATA\s+)?TYPE\b/i.test(text)) {
		return `muda o tipo de uma coluna: ${quoted}`
	}
	if (/\bSET\s+NOT\s+NULL\b/i.test(text)) return `torna coluna obrigatória: ${quoted}`
	if (/\bRENAME\b/i.test(text)) return `renomeia objeto: ${quoted}`
	if (/\b(DELETE\s+FROM|TRUNCATE)\b/i.test(text)) return `apaga dados: ${quoted}`
	if (updateWithoutWhere(text)) return `UPDATE sem WHERE: ${quoted}`

	const redefined = /\bCREATE\s+OR\s+REPLACE\s+(FUNCTION|VIEW|TRIGGER|PROCEDURE)\b/i.exec(text)
	if (redefined) {
		const kind = redefined[1]?.toUpperCase() === 'FUNCTION' ? 'função' : redefined[1]?.toLowerCase()
		return `redefine ${kind} que já está em uso: ${quoted}`
	}
	if (/\bSECURITY\s+DEFINER\b/i.test(text)) {
		return `função com SECURITY DEFINER (roda com os privilégios do dono e nasce executável por todos): ${quoted}`
	}
	if (/\bcron\./i.test(text)) return `mexe em agendamento (pg_cron): ${quoted}`

	// Trigger e regra passam a valer na hora, com a API velha ainda no ar, e podem recusar ou mudar escritas dela.
	if (
		/\bCREATE\s+(?:CONSTRAINT\s+|EVENT\s+)?TRIGGER\b/i.test(text) ||
		/\bCREATE\s+(?:OR\s+REPLACE\s+)?RULE\b/i.test(text)
	) {
		return `cria trigger ou regra, que muda o comportamento do banco na hora: ${quoted}`
	}

	// Afrouxar segurança importa mais que quebrar a API velha: as tabelas do Hub dependem de RLS.
	if (
		/\bDISABLE\s+ROW\s+LEVEL\s+SECURITY\b/i.test(text) ||
		/\b(ALTER|CREATE)\s+POLICY\b/i.test(text) ||
		/\bGRANT\b[^;]*\bTO\b[^;]*\b(anon|authenticated|public)\b/i.test(text)
	) {
		return `mexe em segurança (RLS, policy ou permissão): ${quoted}`
	}
	if (/\bOWNER\s+TO\b/i.test(text)) return `muda o dono de um objeto (permissões): ${quoted}`
	if (/\bSET\s+SCHEMA\b/i.test(text)) return `muda o schema de um objeto: ${quoted}`

	return null
}

const TABLE_NAME = String.raw`((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)`
// `CREATE TABLE IF NOT EXISTS` não prova que a tabela é nova: ela pode já existir em produção.
const CREATES_TABLE = new RegExp(String.raw`^CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS\b)${TABLE_NAME}`, 'i')
const ALTERS_TABLE = new RegExp(
	String.raw`^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${TABLE_NAME}`,
	'i',
)
const UNIQUE_INDEX_ON = new RegExp(
	String.raw`^CREATE\s+UNIQUE\s+INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:"[^"]+"|\w+)\s+ON\s+(?:ONLY\s+)?${TABLE_NAME}`,
	'i',
)
const ADDS_RULE = /\bADD\s+(?:CONSTRAINT\b[\s\S]*?\b)?(?:CHECK|UNIQUE|FOREIGN\s+KEY|PRIMARY\s+KEY|EXCLUDE)\b/i

/** Texto sem o conteúdo de identificadores e de strings, para procurar palavra-chave sem confundir com nome. */
function stripQuoted(text: string): string {
	return text.replace(/"[^"]*"/g, '""').replace(/'[^']*'/g, "''")
}

// `ADD COLUMN ... UNIQUE|CHECK|REFERENCES|PRIMARY KEY`: a regra nasce junto com a coluna e vale na hora.
const ADDS_INLINE_RULE = /\bADD\s+COLUMN\b[\s\S]*?\b(?:CHECK|UNIQUE|PRIMARY\s+KEY|REFERENCES|EXCLUDE)\b/i

/** Nome da tabela sem aspas e sem schema, para comparar `"public"."a"` com `a`. */
function bareName(qualified: string | undefined): string {
	return (qualified ?? '').replace(/"/g, '').split('.').pop() ?? ''
}

/** Tabelas que a própria migration cria: nelas, constraint e índice único não têm API velha para recusar. */
function tablesCreatedBy(statements: string[]): Set<string> {
	return new Set(statements.map(statement => bareName(CREATES_TABLE.exec(statement)?.[1])).filter(Boolean))
}

/**
 * CHECK, UNIQUE, chave estrangeira, chave primária e índice único passam a valer assim que a migration confirma: a API
 * velha, que ainda roda até o deploy terminar (ou para sempre, se ele falhar), pode ter escritas recusadas. Só é seguro
 * quando a tabela nasce na mesma migration.
 */
function enforcementReason(statement: string, created: Set<string>): string | null {
	const quoted = shorten(statement)
	const why = 'impõe regra nova numa tabela que já existia: a API velha pode ter escrita recusada'

	if (/^DO\b/i.test(statement)) {
		const addsRule =
			ADDS_RULE.test(statement) ||
			ADDS_INLINE_RULE.test(stripQuoted(statement)) ||
			/\bCREATE\s+UNIQUE\s+INDEX\b/i.test(statement)
		if (!addsRule) return null
		// Dentro do bloco só dá para olhar as tabelas que ele nomeia: todas têm que ter nascido na própria migration.
		const targets = [
			...statement.matchAll(
				new RegExp(String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?${TABLE_NAME}`, 'gi'),
			),
			...statement.matchAll(
				new RegExp(String.raw`\bCREATE\s+UNIQUE\s+INDEX\b[\s\S]*?\bON\s+(?:ONLY\s+)?${TABLE_NAME}`, 'gi'),
			),
		].map(match => bareName(match[1]))
		const allCreated = targets.length > 0 && targets.every(name => created.has(name))
		return allCreated ? null : `dentro de bloco DO, ${why}: ${quoted}`
	}
	const alter = ALTERS_TABLE.exec(statement)
	if (
		alter &&
		(ADDS_RULE.test(statement) || ADDS_INLINE_RULE.test(stripQuoted(statement))) &&
		!created.has(bareName(alter[1]))
	) {
		return `${why}: ${quoted}`
	}
	const index = UNIQUE_INDEX_ON.exec(statement)
	if (index && !created.has(bareName(index[1]))) return `${why}: ${quoted}`
	return null
}

// As únicas ações de ALTER TABLE que o release aceita sozinho. Qualquer outra (DISABLE/ENABLE TRIGGER, CLUSTER, SET (...),
// REPLICA IDENTITY...) pode mudar o comportamento do banco na hora e espera o ok.
const ALLOWED_ALTER_ACTIONS = [
	/^ADD\s+COLUMN\b/i,
	/^ADD\s+(?:CONSTRAINT|CHECK|UNIQUE|FOREIGN\s+KEY|PRIMARY\s+KEY|EXCLUDE)\b/i,
	/^DROP\s+CONSTRAINT\b/i,
	/^VALIDATE\s+CONSTRAINT\b/i,
	/^ENABLE\s+ROW\s+LEVEL\s+SECURITY\b/i,
	/^ALTER\s+(?:COLUMN\s+)?(?:"[^"]+"|\w+)\s+(?:DROP\s+NOT\s+NULL|SET\s+DEFAULT)\b/i,
]

/** Parte por vírgula só no nível de fora: `numeric(10,2)` e strings com vírgula ficam inteiros. */
function splitTopLevel(text: string): string[] {
	const parts: string[] = []
	let depth = 0
	let current = ''
	let i = 0
	while (i < text.length) {
		const char = text.charAt(i)
		if (char === "'" || char === '"') {
			const end = closeQuote(text, i, char)
			current += text.slice(i, end)
			i = end
			continue
		}
		if (char === '(') depth++
		else if (char === ')') depth = Math.max(0, depth - 1)
		if (char === ',' && depth === 0) {
			parts.push(current)
			current = ''
		} else current += char
		i++
	}
	parts.push(current)
	return parts.map(part => part.trim()).filter(Boolean)
}

function unknownAlterAction(statement: string): string | null {
	const alter = ALTERS_TABLE.exec(statement)
	if (!alter) return null
	const actions = splitTopLevel(statement.slice(alter[0].length))
	return actions.find(action => !ALLOWED_ALTER_ACTIONS.some(allowed => allowed.test(action))) ?? null
}

function holdReason(statement: string, created: Set<string>): string | null {
	const structural = structuralReason(statement)
	if (structural) return /^DO\b/i.test(statement) ? `dentro de bloco DO: ${structural}` : structural

	const enforcement = enforcementReason(statement, created)
	if (enforcement) return enforcement

	// Um bloco DO que passou nas regras estruturais não tem o que classificar além disso.
	if (/^DO\b/i.test(statement)) return null

	if (
		/\bADD\s+COLUMN\b/i.test(statement) &&
		/\bNOT\s+NULL\b/i.test(statement) &&
		!/\bDEFAULT\b/i.test(statement)
	) {
		return `coluna obrigatória sem valor padrão: ${shorten(statement)}`
	}
	// Com WHERE próprio, o UPDATE passa; sem WHERE, já parou em structuralReason. Forma que não dá para ler: falha fechada.
	if (/^UPDATE\b/i.test(statement)) {
		return UPDATE_TARGET.test(statement)
			? null
			: `UPDATE que o verificador não consegue ler: ${shorten(statement)}`
	}
	const unknownAction = unknownAlterAction(statement)
	if (unknownAction) return `ação de ALTER TABLE que o verificador não reconhece: ${shorten(unknownAction)}`
	if (SAFE_KINDS.test(statement)) return null
	return `comando não reconhecido: ${shorten(statement)}`
}

export function classifyMigration(sql: string): Classification {
	const reasons: string[] = []
	if (HOLD_MARKER.test(sql)) reasons.push('marcador `-- release: hold` no arquivo')
	const statements = splitStatements(sql)
	const created = tablesCreatedBy(statements)
	for (const statement of statements) {
		const reason = holdReason(statement, created)
		if (reason) reasons.push(reason)
	}
	return { verdict: reasons.length ? 'hold' : 'auto', reasons }
}
