# Pipeline de release — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Depois do CI verde na `main`, aplicar sozinho as migrations seguras em produção, deployar o commit exato no Render, conferir o que ficou no ar e voltar a API atrás se algo falhar; migration que não é segura espera o clique do Gabriel.

**Architecture:** Um workflow do GitHub Actions (`release.yml`) roda um CLI em Bun (`packages/api/scripts/release/`). A lógica de decisão é pura e testada (verificador de migrations, descoberta de pendentes, orquestrador com banco e Render injetados); os adaptadores reais (Postgres, API do Render, sondagem da API) são finos. A API ganha `GET /version` (commit + contagem de migrations) para o release conferir o que subiu.

**Tech Stack:** Bun, TypeScript, `bun:test`, `pg`, `drizzle-orm/node-postgres/migrator`, GitHub Actions, API do Render.

**Spec:** `docs/superpowers/specs/2026-10-07-pipeline-de-release-design.md`

**Ajuste em relação à spec (decidido ao ler o repo):** o código fica em `packages/api/scripts/release/`, não em `scripts/release/` na raiz. Motivo: o bun isola as dependências por pacote, então `pg` e `drizzle-orm` só resolvem a partir de `packages/api`, e o alvo `test` do `api` já cobre `packages/api/scripts/**` no CI (os testes de `scripts/` na raiz nunca rodam no CI hoje).

## Global Constraints

- Estilo do Biome: tabs, aspas simples, sem ponto e vírgula, vírgula final, `arrowParentheses: asNeeded`, linha de até 110 colunas. Testes com `bun:test`.
- Infraestrutura em inglês (identificadores); texto para o usuário (resumo do release, mensagens de erro) em português.
- Rodar teste e `tsc` **de dentro de `packages/api`**. Nunca `bun run test` da raiz (o `.env` da raiz aponta para o Supabase remoto e já truncou o banco).
- O código de `scripts/release/` **nunca lê `.env` nem `DATABASE_URL`**: só `RELEASE_DATABASE_URL`, e recusa host local.
- Banco de produção só é tocado por: o workflow `release.yml`, com segredos do repo. Nenhum teste fala com produção.
- Commits em inglês, atômicos. Nunca `Co-Authored-By`, `Claude-Session:` nem rodapé "Generated with Claude Code" em commit ou PR. O último commit de cada push tem autor Gabriel (o git do worktree já está configurado com o nome e e-mail dele).
- Trabalhar só no worktree `.worktrees/pipeline` (branch `feat/release-pipeline`). A pasta principal pertence a outra sessão.
- `biome check --write` só nos caminhos tocados, nunca na raiz.
- Toda PR passa por `/revisar-pr` antes de abrir.

## Review Focus

Pontos que a spec implica e nenhum teste de tarefa exercita sozinho; cada um tem o teste que o prende na tarefa dona:

1. **Primeiro `dry-run` em produção acusa divergência** (migrations aplicadas à mão sem registro em `drizzle.__drizzle_migrations`): o release deve parar com a razão, nunca adivinhar. Tarefa 2 (`pending`) e Tarefa 4 (`release`).
2. **`;` e `--` dentro de texto entre aspas ou de bloco `$$ … $$`** não podem partir um comando nem ser lidos como comentário. Tarefa 1.
3. **Status novo ou desconhecido da API do Render** conta como "em andamento" até esgotar o tempo, e então volta atrás, sem travar. Tarefa 4.
4. **`/version` falhando (banco fora do ar)** deve virar rollback, não esperar para sempre. Tarefa 4.
5. **Release interrompido depois da migration e antes do deploy:** o release seguinte não vê nada pendente e **ainda assim faz o deploy**. Tarefa 4.

---

## Estrutura de arquivos

```
packages/api/
  src/shared/http/versao.ts              lerVersao(pool): { commit, migrations }
  src/shared/http/App.ts                 (modifica) rota GET /version opcional
  src/index.ts                           (modifica) liga lerVersao ao createApp
  tsconfig.json                          (modifica) inclui scripts/release no tsc
  scripts/release/
    classify.ts                          splitStatements, classifyMigration (puro)
    pending.ts                           discoverPending (puro)
    render.ts                            RenderClient, DeployStatus, Render
    api.ts                               HttpApiProbe
    release.ts                           release(): orquestrador
    summary.ts                           summarize(), exitCode()
    guard.ts                             isLocalDatabase, assertProductionDatabase
    config.ts                            parseConfig(env)
    files.ts                             MigrationFiles (journal + SQL do disco)
    database.ts                          PostgresDatabase (applied, apply)
    cli.ts                               cola tudo; roda no Actions
    testing/scratch-db.ts                cria/derruba banco descartável (só teste)
    testing/migrations-folder.ts         escreve pasta de migrations sintética (só teste)
    testing/fake-platform.ts             Render + API de mentira por HTTP (só teste)
    *.test.ts                            um por módulo + rehearsal.test.ts
.github/workflows/release.yml            o workflow
.github/workflows/ci.yml                 (modifica) job actionlint
render.yaml                              (modifica) autoDeployTrigger: off, sem preDeployCommand
docs/release-pipeline.md                 runbook
CLAUDE.md                                (modifica) parágrafo da migration manual
```

---

### Task 1: Verificador de migrations (`classify`)

**Files:**
- Create: `packages/api/scripts/release/classify.ts`
- Test: `packages/api/scripts/release/classify.test.ts`
- Modify: `packages/api/tsconfig.json` (incluir `"scripts/release/**/*.ts"`)

**Interfaces:**
- Produces: `type Verdict = 'auto' | 'hold'`; `interface Classification { verdict: Verdict; reasons: string[] }`; `splitStatements(sql: string): string[]`; `classifyMigration(sql: string): Classification`.

- [ ] **Step 0: Preparar o worktree**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
bun install --frozen-lockfile
git status -sb
```

Expected: instalação sem erro; branch `feat/release-pipeline`, árvore limpa.

- [ ] **Step 1: Write the failing test**

`packages/api/scripts/release/classify.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classifyMigration, splitStatements } from './classify'

const auto = (sql: string) => expect(classifyMigration(sql).verdict).toBe('auto')

function hold(sql: string, reason?: RegExp) {
	const resultado = classifyMigration(sql)
	expect(resultado.verdict).toBe('hold')
	if (reason) expect(resultado.reasons.join('\n')).toMatch(reason)
}

describe('splitStatements', () => {
	it('separa por breakpoint do drizzle e por ponto e vírgula', () => {
		const sql = 'CREATE TABLE "a" ("id" int);--> statement-breakpoint\nCREATE TABLE "b" ("id" int);\nSELECT 1;'
		expect(splitStatements(sql)).toEqual(['CREATE TABLE "a" ("id" int)', 'CREATE TABLE "b" ("id" int)', 'SELECT 1'])
	})

	it('tira comentários de linha e de bloco', () => {
		expect(splitStatements('-- um comentário\nSELECT 1; /* outro; com ponto e vírgula */ SELECT 2;')).toEqual([
			'SELECT 1',
			'SELECT 2',
		])
	})

	it('não parte ponto e vírgula nem lê traço duplo dentro de texto entre aspas', () => {
		expect(splitStatements("INSERT INTO t VALUES ('a;b -- c', 'it''s');")).toEqual([
			"INSERT INTO t VALUES ('a;b -- c', 'it''s')",
		])
	})

	it('não parte blocos entre dólares', () => {
		const sql = 'DO $$ BEGIN IF true THEN SELECT 1; END IF; END $$;\nSELECT cron.schedule(\'x\', \'* * * * *\', $job$ SELECT 1; $job$);'
		expect(splitStatements(sql)).toHaveLength(2)
	})
})

describe('classifyMigration: passa sozinha', () => {
	it.each([
		['criar tabela', 'CREATE TABLE "a" ("id" uuid PRIMARY KEY);'],
		['coluna anulável', 'ALTER TABLE "a" ADD COLUMN "b" text;'],
		['coluna obrigatória com valor padrão', 'ALTER TABLE "a" ADD COLUMN "b" text NOT NULL DEFAULT \'x\';'],
		['valor novo de enum', 'ALTER TYPE "estado" ADD VALUE \'NOVO\';'],
		['CHECK em tabela existente', 'ALTER TABLE "a" ADD CONSTRAINT "a_b_check" CHECK (b > 0);'],
		['índice único', 'CREATE UNIQUE INDEX "ix" ON "a" ("b");'],
		['UPDATE com WHERE', 'UPDATE "a" SET "b" = \'x\' WHERE "b" IS NULL;'],
		['REVOKE', 'REVOKE UPDATE ON TABLE "a" FROM authenticated;'],
		['apagar índice', 'DROP INDEX "ix";'],
		['apagar constraint', 'ALTER TABLE "a" DROP CONSTRAINT "c";'],
		['afrouxar obrigatoriedade', 'ALTER TABLE "a" ALTER COLUMN "b" DROP NOT NULL;'],
		[
			'bloco DO sem comando destrutivo',
			'DO $$ BEGIN IF EXISTS (SELECT 1) THEN ALTER TABLE a ADD CONSTRAINT c FOREIGN KEY (b) REFERENCES t(id); END IF; END $$;',
		],
	])('%s', (_nome, sql) => auto(sql))
})

describe('classifyMigration: espera o clique', () => {
	it.each([
		['DROP TABLE', 'DROP TABLE "a" CASCADE;', /apaga objeto/],
		['DROP COLUMN', 'ALTER TABLE "a" DROP COLUMN "b";', /apaga objeto/],
		['DROP TYPE', 'DROP TYPE "estado";', /apaga objeto/],
		['mudar tipo (SET DATA TYPE)', 'ALTER TABLE "a" ALTER COLUMN "b" SET DATA TYPE integer;', /tipo/],
		['mudar tipo (TYPE ... USING)', 'ALTER TABLE "a" ALTER COLUMN "b" TYPE integer USING b::integer;', /tipo/],
		['SET NOT NULL', 'ALTER TABLE "a" ALTER COLUMN "b" SET NOT NULL;', /obrigatória/],
		['coluna obrigatória sem padrão', 'ALTER TABLE "a" ADD COLUMN "b" text NOT NULL;', /sem valor padrão/],
		['remover valor padrão', 'ALTER TABLE "a" ALTER COLUMN "b" DROP DEFAULT;', /valor padrão/],
		['RENAME', 'ALTER TABLE "a" RENAME COLUMN "b" TO "c";', /renomeia/],
		['DELETE', 'DELETE FROM "a";', /apaga dados/],
		['TRUNCATE', 'TRUNCATE "a";', /apaga dados/],
		['UPDATE sem WHERE', 'UPDATE "a" SET "b" = 1;', /UPDATE sem WHERE/],
		['redefinir função', 'CREATE OR REPLACE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;', /redefine função/],
		['agendar cron', "SELECT cron.schedule('x', '* * * * *', $job$ SELECT 1 $job$);", /pg_cron/],
		['bloco DO com DROP TABLE dentro', 'DO $$ BEGIN DROP TABLE "a"; END $$;', /bloco DO/],
		['comando desconhecido (falha fechada)', 'VACUUM "a";', /não reconhecido/],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('marcador `-- release: hold` força a espera, mesmo com SQL inofensivo', () => {
		hold('-- release: hold\nCREATE TABLE "a" ("id" int);', /marcador/)
	})

	it('uma migration com um comando seguro e um perigoso fica retida, listando só o perigoso', () => {
		const resultado = classifyMigration('CREATE TABLE "a" ("id" int);--> statement-breakpoint\nDROP TABLE "b";')
		expect(resultado.verdict).toBe('hold')
		expect(resultado.reasons).toHaveLength(1)
	})
})

describe('histórico: o veredito das migrations até a 0063 está travado', () => {
	const PASTA = join(import.meta.dir, '../../src/shared/db/drizzle/migrations')
	const ULTIMA_TRAVADA = 63
	const RETIDAS = [
		'0017_careless_shriek',
		'0021_cron_lembretes_de_visita',
		'0030_cron_reconsulta_de_credito',
		'0037_papel_no_auth',
		'0038_carteira_de_corretor_ativo',
		'0039_conformidade',
		'0041_renda_sai_da_jornada',
		'0043_simulacao_sem_proponentes',
		'0052_analise_de_credito',
		'0055_envio_de_lead',
	]

	it('52 passam sozinhas e exatamente 10 ficam retidas', () => {
		const tags = readdirSync(PASTA)
			.filter(arquivo => /^\d{4}_.*\.sql$/.test(arquivo))
			.map(arquivo => arquivo.replace(/\.sql$/, ''))
			.filter(tag => Number(tag.slice(0, 4)) <= ULTIMA_TRAVADA)
			.sort()
		expect(tags).toHaveLength(62)

		const retidas = tags.filter(tag => classifyMigration(readFileSync(join(PASTA, `${tag}.sql`), 'utf8')).verdict === 'hold')
		expect(retidas).toEqual(RETIDAS)
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/api && bun test scripts/release/classify.test.ts`
Expected: FAIL com "Cannot find module './classify'".

- [ ] **Step 3: Write minimal implementation**

`packages/api/scripts/release/classify.ts`:

```ts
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
	if (/\bADD\s+COLUMN\b/i.test(statement) && /\bNOT\s+NULL\b/i.test(statement) && !/\bDEFAULT\b/i.test(statement)) {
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
```

`packages/api/tsconfig.json`, no array `include`, acrescentar depois de `"scripts/api-percurso.ts"`:

```json
		"scripts/api-percurso.ts",
		"scripts/release/**/*.ts"
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/api && bun test scripts/release/classify.test.ts && bun x tsc -p tsconfig.json --noEmit`
Expected: todos os testes PASS (incluindo "52 passam sozinhas e exatamente 10 ficam retidas"); `tsc` sem erro. Se a lista de retidas divergir, **investigue qual regra mudou o veredito de qual migration**; não edite `RETIDAS` para fazer passar.

- [ ] **Step 5: Lint dos arquivos tocados e commit**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
bun x biome check --write packages/api/scripts/release/classify.ts packages/api/scripts/release/classify.test.ts
bun x biome check --diagnostic-level=error packages/api/scripts/release
git add packages/api/scripts/release packages/api/tsconfig.json
git commit -m "feat(release): classify migrations as auto or hold"
```

---

### Task 2: Descoberta de pendentes e divergência (`pending`)

**Files:**
- Create: `packages/api/scripts/release/pending.ts`
- Test: `packages/api/scripts/release/pending.test.ts`

**Interfaces:**
- Produces: `interface JournalEntry { idx: number; when: number; tag: string }`; `interface Journal { entries: JournalEntry[] }`; `interface AppliedState { count: number; lastCreatedAt: number | null }`; `type Discovery = { kind: 'none' } | { kind: 'pending'; migrations: JournalEntry[] } | { kind: 'drift'; reason: string }`; `discoverPending(journal: Journal, applied: AppliedState): Discovery`.

- [ ] **Step 1: Write the failing test**

`packages/api/scripts/release/pending.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { discoverPending, type Journal } from './pending'

const journal: Journal = {
	entries: [
		{ idx: 0, when: 100, tag: '0000_base' },
		{ idx: 1, when: 200, tag: '0001_extra' },
		{ idx: 2, when: 300, tag: '0002_nova' },
	],
}

describe('discoverPending', () => {
	it('nada pendente quando a última aplicada é a última do journal', () => {
		expect(discoverPending(journal, { count: 3, lastCreatedAt: 300 })).toEqual({ kind: 'none' })
	})

	it('devolve a migration que falta, na ordem do journal', () => {
		expect(discoverPending(journal, { count: 2, lastCreatedAt: 200 })).toEqual({
			kind: 'pending',
			migrations: [{ idx: 2, when: 300, tag: '0002_nova' }],
		})
	})

	it('devolve várias pendentes', () => {
		const resultado = discoverPending(journal, { count: 1, lastCreatedAt: 100 })
		expect(resultado.kind === 'pending' && resultado.migrations.map(m => m.tag)).toEqual(['0001_extra', '0002_nova'])
	})

	it('ordena pelo `when` mesmo se o journal vier embaralhado', () => {
		const embaralhado: Journal = { entries: [...journal.entries].reverse() }
		const resultado = discoverPending(embaralhado, { count: 1, lastCreatedAt: 100 })
		expect(resultado.kind === 'pending' && resultado.migrations.map(m => m.tag)).toEqual(['0001_extra', '0002_nova'])
	})

	it('divergência: produção à frente do journal', () => {
		const resultado = discoverPending(journal, { count: 4, lastCreatedAt: 400 })
		expect(resultado.kind).toBe('drift')
		expect(resultado.kind === 'drift' && resultado.reason).toMatch(/à frente/)
	})

	it('divergência: a contagem registrada não bate com o que o journal prevê', () => {
		const resultado = discoverPending(journal, { count: 2, lastCreatedAt: 300 })
		expect(resultado.kind).toBe('drift')
		expect(resultado.kind === 'drift' && resultado.reason).toMatch(/prevê 3/)
	})

	it('divergência: tabela de migrations vazia ou inexistente em produção', () => {
		for (const applied of [
			{ count: 0, lastCreatedAt: null },
			{ count: 0, lastCreatedAt: 100 },
		]) {
			const resultado = discoverPending(journal, applied)
			expect(resultado.kind).toBe('drift')
			expect(resultado.kind === 'drift' && resultado.reason).toMatch(/vazia/)
		}
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/api && bun test scripts/release/pending.test.ts`
Expected: FAIL com "Cannot find module './pending'".

- [ ] **Step 3: Write minimal implementation**

`packages/api/scripts/release/pending.ts`:

```ts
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
		return { kind: 'drift', reason: 'a tabela drizzle.__drizzle_migrations está vazia ou não existe em produção' }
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/api && bun test scripts/release/pending.test.ts && bun x tsc -p tsconfig.json --noEmit`
Expected: 7 testes PASS; `tsc` sem erro.

- [ ] **Step 5: Lint e commit**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
bun x biome check --write packages/api/scripts/release/pending.ts packages/api/scripts/release/pending.test.ts
bun x biome check --diagnostic-level=error packages/api/scripts/release
git add packages/api/scripts/release
git commit -m "feat(release): discover pending migrations and detect drift"
```

---

### Task 3: Endpoint `GET /version` na API

**Files:**
- Create: `packages/api/src/shared/http/versao.ts`
- Test: `packages/api/src/shared/http/versao.test.ts`, `packages/api/src/shared/http/App.versao.test.ts`
- Modify: `packages/api/src/shared/http/App.ts` (opção `versao` e a rota), `packages/api/src/index.ts` (linha do `{ origens },` e imports)

**Interfaces:**
- Produces: `interface Versao { commit: string | null; migrations: number }`; `type LerVersao = () => Promise<Versao>`; `lerVersao(pool: Pick<Pool, 'query'>, commit?: string): Promise<Versao>`; `AppOptions.versao?: LerVersao`; rota `GET /version` → JSON `Versao` (só existe quando a opção é passada).

- [ ] **Step 1: Write the failing tests**

`packages/api/src/shared/http/versao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { lerVersao } from './versao'

function poolComContagem(count: number) {
	return { query: async () => ({ rows: [{ count }] }) } as never
}

describe('lerVersao', () => {
	it('devolve o commit do ambiente e a contagem de migrations aplicadas', async () => {
		expect(await lerVersao(poolComContagem(64), 'abc123')).toEqual({ commit: 'abc123', migrations: 64 })
	})

	it('sem commit no ambiente (rodando local), devolve null', async () => {
		expect(await lerVersao(poolComContagem(3), undefined)).toEqual({ commit: null, migrations: 3 })
	})

	it('deixa o erro do banco subir: sem banco, o release precisa enxergar a falha', async () => {
		const pool = {
			query: async () => {
				throw new Error('banco fora')
			},
		} as never
		await expect(lerVersao(pool, 'abc')).rejects.toThrow('banco fora')
	})
})
```

`packages/api/src/shared/http/App.versao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { createApp } from './App'

describe('GET /version', () => {
	it('responde com o commit e as migrations, sem exigir login', async () => {
		const app = createApp([], { versao: async () => ({ commit: 'abc', migrations: 64 }) })
		const resposta = await app.request('/version')
		expect(resposta.status).toBe(200)
		expect(await resposta.json()).toEqual({ commit: 'abc', migrations: 64 })
	})

	it('sem a opção, a rota não existe', async () => {
		const resposta = await createApp([]).request('/version')
		expect(resposta.status).toBe(404)
	})

	it('se ler a versão falhar, responde 500 (o release trata como falha)', async () => {
		const app = createApp([], {
			versao: async () => {
				throw new Error('banco fora')
			},
		})
		expect((await app.request('/version')).status).toBe(500)
	})

	it('o /health continua igual e sem dependência do banco', async () => {
		const resposta = await createApp([]).request('/health')
		expect(await resposta.json()).toEqual({ status: 'ok' })
	})
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/api && bun test src/shared/http/versao.test.ts src/shared/http/App.versao.test.ts`
Expected: FAIL (`./versao` não existe; `/version` responde 404 no primeiro caso do `App.versao.test.ts`).

- [ ] **Step 3: Write minimal implementation**

`packages/api/src/shared/http/versao.ts`:

```ts
import type { Pool } from 'pg'

export interface Versao {
	commit: string | null
	migrations: number
}

export type LerVersao = () => Promise<Versao>

/**
 * O que está rodando e se o banco acompanhou. O release usa isso para conferir o deploy: o commit tem que ser
 * o que ele pediu, e a contagem tem que bater com o journal. O Render preenche `RENDER_GIT_COMMIT`.
 */
export async function lerVersao(
	pool: Pick<Pool, 'query'>,
	commit: string | undefined = process.env.RENDER_GIT_COMMIT,
): Promise<Versao> {
	const { rows } = await pool.query<{ count: number }>(
		'select count(*)::int as count from drizzle.__drizzle_migrations',
	)
	return { commit: commit ?? null, migrations: rows[0]?.count ?? 0 }
}
```

`packages/api/src/shared/http/App.ts`: importar o tipo e a opção, e registrar a rota logo depois do `/health`.

```ts
import type { LerVersao } from './versao'
```

Em `AppOptions`, depois de `origens`:

```ts
	/** Quando passado, expõe `GET /version`. O `/health` não muda: o Render o usa para decidir se a instância serve. */
	versao?: LerVersao
```

Depois de `app.get('/health', c => c.json({ status: 'ok' }))`:

```ts
	if (opcoes.versao) {
		const versao = opcoes.versao
		app.get('/version', async c => c.json(await versao()))
	}
```

`packages/api/src/index.ts`: acrescentar os imports (em ordem alfabética com os vizinhos `@shared/...`):

```ts
import { pool } from '@shared/db/drizzle/client'
import { lerVersao } from '@shared/http/versao'
```

e trocar a linha `{ origens },` (linha 118, último argumento do `createApp`) por:

```ts
	{ origens, versao: () => lerVersao(pool) },
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/api && bun test src/shared/http/versao.test.ts src/shared/http/App.versao.test.ts && bun x tsc -p tsconfig.json --noEmit`
Expected: 7 testes PASS; `tsc` sem erro.

- [ ] **Step 5: Rodar a suíte da API (banco local de pé) e commitar**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline/packages/api"
bun test 2>&1 | tail -5
cd .. && cd ..
bun x biome check --write packages/api/src/shared/http/versao.ts packages/api/src/shared/http/versao.test.ts packages/api/src/shared/http/App.versao.test.ts packages/api/src/shared/http/App.ts packages/api/src/index.ts
git diff --stat
git add packages/api/src
git commit -m "feat(api): add GET /version with commit and applied migrations"
```

Expected: a suíte completa passa com o Postgres local na 5437 (se o banco não estiver de pé, suba com `bun run stack:up` e rode `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts` de dentro de `packages/api`). Confira no `git diff --stat` que o Biome não reescreveu imports de outros módulos em `index.ts` (CLAUDE.md, armadilha do `useImportType`); se reescreveu, desfaça essas linhas.

---

### Task 4: Cliente do Render, sondagem da API, resumo e orquestrador

**Files:**
- Create: `packages/api/scripts/release/render.ts`, `api.ts`, `summary.ts`, `release.ts`
- Test: `render.test.ts`, `api.test.ts`, `summary.test.ts`, `release.test.ts` (todos em `packages/api/scripts/release/`)

**Interfaces:**
- Consumes: `classifyMigration`, `Verdict` (Tarefa 1); `discoverPending`, `Journal`, `AppliedState` (Tarefa 2).
- Produces:
  - `render.ts`: `type DeployStatus`, `TERMINAL_STATUSES: readonly DeployStatus[]`, `interface Render { liveDeployId(): Promise<string | null>; createDeploy(commit: string): Promise<string>; deployStatus(deployId: string): Promise<DeployStatus>; rollback(deployId: string): Promise<string> }`, `class RenderClient implements Render` (`constructor(cfg: { apiKey: string; serviceId: string; baseUrl?: string; fetchFn?: typeof fetch })`).
  - `api.ts`: `class HttpApiProbe implements ApiProbe` (`constructor(baseUrl: string, fetchFn?: typeof fetch)`).
  - `release.ts`: `Database`, `ApiProbe`, `Files`, `ReleaseDeps`, `ReleaseOptions`, `PendingReport`, `ReleaseResult`, `release(deps, options)`.
  - `summary.ts`: `summarize(result: ReleaseResult, commit: string): string`, `exitCode(result: ReleaseResult): 0 | 1`.

- [ ] **Step 1: Write the failing tests**

`packages/api/scripts/release/render.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { RenderClient } from './render'

interface Chamada {
	url: string
	init: RequestInit
}

function cliente(resposta: { status?: number; body: unknown }) {
	const chamadas: Chamada[] = []
	const fetchFn = (async (url: string, init: RequestInit) => {
		chamadas.push({ url, init })
		const status = resposta.status ?? 200
		return {
			ok: status < 400,
			status,
			json: async () => resposta.body,
			text: async () => JSON.stringify(resposta.body),
		}
	}) as unknown as typeof fetch
	return { chamadas, render: new RenderClient({ apiKey: 'KEY', serviceId: 'srv-1', fetchFn }) }
}

const headers = (c: Chamada) => c.init.headers as Record<string, string>

describe('RenderClient', () => {
	it('liveDeployId pede só o deploy no ar e devolve o id', async () => {
		const { chamadas, render } = cliente({ body: [{ deploy: { id: 'dep-1', status: 'live' }, cursor: 'c' }] })
		expect(await render.liveDeployId()).toBe('dep-1')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys?limit=1&status=live')
		expect(chamadas[0]?.init.method).toBe('GET')
		expect(headers(chamadas[0]!).authorization).toBe('Bearer KEY')
	})

	it('liveDeployId devolve null quando não há deploy no ar', async () => {
		expect(await cliente({ body: [] }).render.liveDeployId()).toBeNull()
	})

	it('createDeploy manda o commit exato, sem limpar cache, e devolve o id', async () => {
		const { chamadas, render } = cliente({ status: 201, body: { id: 'dep-2', status: 'created' } })
		expect(await render.createDeploy('abc')).toBe('dep-2')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys')
		expect(chamadas[0]?.init.method).toBe('POST')
		expect(JSON.parse(chamadas[0]?.init.body as string)).toEqual({ commitId: 'abc', clearCache: 'do_not_clear' })
		expect(headers(chamadas[0]!)['content-type']).toBe('application/json')
	})

	it('createDeploy falha se o Render não devolver o id (deploy enfileirado)', async () => {
		await expect(cliente({ status: 202, body: {} }).render.createDeploy('abc')).rejects.toThrow('id do deploy')
	})

	it('deployStatus lê o status do deploy', async () => {
		const { chamadas, render } = cliente({ body: { id: 'dep-2', status: 'update_in_progress' } })
		expect(await render.deployStatus('dep-2')).toBe('update_in_progress')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys/dep-2')
	})

	it('rollback pede a volta ao deploy anterior e devolve o id do novo deploy', async () => {
		const { chamadas, render } = cliente({ status: 201, body: { id: 'dep-3' } })
		expect(await render.rollback('dep-1')).toBe('dep-3')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/rollback')
		expect(JSON.parse(chamadas[0]?.init.body as string)).toEqual({ deployId: 'dep-1' })
	})

	it('erro da API vira exceção com status e trecho da resposta, sem vazar a chave', async () => {
		const { render } = cliente({ status: 401, body: { message: 'unauthorized' } })
		const erro = await render.liveDeployId().catch((e: Error) => e)
		expect((erro as Error).message).toMatch(/render 401 em GET/)
		expect((erro as Error).message).not.toContain('KEY')
	})
})
```

`packages/api/scripts/release/api.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { HttpApiProbe } from './api'

function sonda(rotas: Record<string, { status: number; body: unknown }>) {
	const urls: string[] = []
	const fetchFn = (async (url: string) => {
		urls.push(url)
		const rota = rotas[new URL(url).pathname] ?? { status: 404, body: {} }
		return { ok: rota.status < 400, status: rota.status, json: async () => rota.body }
	}) as unknown as typeof fetch
	return { urls, probe: new HttpApiProbe('https://api.exemplo.com/', fetchFn) }
}

describe('HttpApiProbe', () => {
	it('healthy é true quando /health responde 2xx, tirando a barra final da base', async () => {
		const { urls, probe } = sonda({ '/health': { status: 200, body: { status: 'ok' } } })
		expect(await probe.healthy()).toBe(true)
		expect(urls[0]).toBe('https://api.exemplo.com/health')
	})

	it('healthy é false quando /health responde erro', async () => {
		expect(await sonda({ '/health': { status: 503, body: {} } }).probe.healthy()).toBe(false)
	})

	it('version devolve commit e migrations', async () => {
		const { probe } = sonda({ '/version': { status: 200, body: { commit: 'abc', migrations: 64 } } })
		expect(await probe.version()).toEqual({ commit: 'abc', migrations: 64 })
	})

	it('version lança quando /version responde erro (banco fora do ar)', async () => {
		await expect(sonda({ '/version': { status: 500, body: {} } }).probe.version()).rejects.toThrow('500')
	})
})
```

`packages/api/scripts/release/summary.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { ReleaseResult } from './release'
import { exitCode, summarize } from './summary'

const COMMIT = 'abcdef1234567890abcdef1234567890abcdef12'
const pendente = { tag: '0064_nova', verdict: 'hold' as const, reasons: ['apaga objeto: DROP TABLE "a"'] }

describe('summarize', () => {
	it('release ok lista as migrations aplicadas e o commit curto', () => {
		const texto = summarize({ status: 'ok', migrated: ['0064_nova'], deployId: 'dep-9' }, COMMIT)
		expect(texto).toContain('Release concluído')
		expect(texto).toContain('abcdef1')
		expect(texto).toContain('0064_nova')
	})

	it('release ok sem migration diz que não havia pendente', () => {
		expect(summarize({ status: 'ok', migrated: [], deployId: 'dep-9' }, COMMIT)).toContain('Nenhuma migration pendente')
	})

	it('retida mostra a tabela e o nome exato a digitar em approve_hold', () => {
		const texto = summarize({ status: 'held', pending: [pendente], approveWith: '0064_nova' }, COMMIT)
		expect(texto).toContain('espera o ok')
		expect(texto).toContain('approve_hold')
		expect(texto).toContain('`0064_nova`')
		expect(texto).toContain('Nada foi aplicado')
	})

	it('motivo com barra vertical não quebra a tabela', () => {
		const texto = summarize(
			{ status: 'dry-run', pending: [{ tag: '0064_x', verdict: 'hold', reasons: ['a | b\nc'] }] },
			COMMIT,
		)
		expect(texto).toContain('a \\| b c')
	})

	it('dry-run avisa que nada foi aplicado', () => {
		expect(summarize({ status: 'dry-run', pending: [] }, COMMIT)).toContain('nada foi aplicado')
	})

	it('divergência, deploy falho e rollback têm texto próprio', () => {
		expect(summarize({ status: 'drift', reason: 'prod à frente' }, COMMIT)).toContain('divergem')
		expect(summarize({ status: 'deploy-failed', deployStatus: 'build_failed' }, COMMIT)).toContain('build_failed')
		expect(summarize({ status: 'rolled-back', reason: 'commit errado' }, COMMIT)).toContain('voltou')
		expect(summarize({ status: 'rollback-failed', reason: 'sem deploy anterior' }, COMMIT)).toContain('Atenção')
	})
})

describe('exitCode', () => {
	it('0 para ok e dry-run, 1 para todo o resto', () => {
		const resultados: ReleaseResult[] = [
			{ status: 'ok', migrated: [], deployId: 'd' },
			{ status: 'dry-run', pending: [] },
			{ status: 'held', pending: [], approveWith: 'x' },
			{ status: 'drift', reason: 'r' },
			{ status: 'deploy-failed', deployStatus: 'build_failed' },
			{ status: 'rolled-back', reason: 'r' },
			{ status: 'rollback-failed', reason: 'r' },
		]
		expect(resultados.map(exitCode)).toEqual([0, 0, 1, 1, 1, 1, 1])
	})
})
```

`packages/api/scripts/release/release.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { AppliedState, Journal } from './pending'
import type { DeployStatus, Render } from './render'
import { type ApiProbe, type Database, type Files, release, type ReleaseDeps } from './release'

const COMMIT = 'a'.repeat(40)
const OUTRO_COMMIT = 'b'.repeat(40)

const journal: Journal = {
	entries: [
		{ idx: 0, when: 100, tag: '0000_base' },
		{ idx: 1, when: 200, tag: '0001_extra' },
		{ idx: 2, when: 300, tag: '0002_nova' },
	],
}

const SQL: Record<string, string> = {
	'0000_base': 'CREATE TABLE "a" ("id" uuid);',
	'0001_extra': 'ALTER TABLE "a" ADD COLUMN "b" text;',
	'0002_nova': 'ALTER TABLE "a" ADD COLUMN "c" text;',
}

const PERIGOSA: Record<string, string> = { ...SQL, '0002_nova': 'ALTER TABLE "a" DROP COLUMN "b";' }

interface Cenario {
	applied: AppliedState
	sql: Record<string, string>
	statuses: DeployStatus[]
	versions: Array<{ commit: string | null; migrations: number } | Error>
	healthy: boolean
	previous: string | null
	rollbackStatuses: DeployStatus[]
	countDepoisDeAplicar: number
}

function montar(sobrescrever: Partial<Cenario> = {}) {
	const o: Cenario = {
		applied: { count: 3, lastCreatedAt: 300 },
		sql: SQL,
		statuses: ['build_in_progress', 'live'],
		versions: [{ commit: COMMIT, migrations: 3 }],
		healthy: true,
		previous: 'dep-old',
		rollbackStatuses: ['live'],
		countDepoisDeAplicar: 3,
		...sobrescrever,
	}
	const events: string[] = []
	let clock = 0
	let applied = o.applied
	const statuses = [...o.statuses]
	const versions = [...o.versions]
	const rollbackStatuses = [...o.rollbackStatuses]

	const database: Database = {
		applied: async () => applied,
		apply: async () => {
			events.push('apply')
			applied = { count: o.countDepoisDeAplicar, lastCreatedAt: 300 }
		},
	}
	const render: Render = {
		liveDeployId: async () => o.previous,
		createDeploy: async commit => {
			events.push(`createDeploy:${commit.slice(0, 7)}`)
			return 'dep-new'
		},
		deployStatus: async id => {
			events.push(`status:${id}`)
			const lista = id === 'dep-new' ? statuses : rollbackStatuses
			return (lista.length > 1 ? lista.shift() : lista[0]) as DeployStatus
		},
		rollback: async id => {
			events.push(`rollback:${id}`)
			return 'dep-rollback'
		},
	}
	const api: ApiProbe = {
		healthy: async () => o.healthy,
		version: async () => {
			const v = (versions.length > 1 ? versions.shift() : versions[0]) as { commit: string | null; migrations: number } | Error
			if (v instanceof Error) throw v
			return v
		},
	}
	const files: Files = { journal: () => journal, migrationSql: tag => o.sql[tag] ?? '' }
	const deps: ReleaseDeps = {
		database,
		render,
		api,
		files,
		log: () => {},
		now: () => clock,
		sleep: async ms => {
			clock += ms
		},
	}
	return { deps, events }
}

const opcoes = { commit: COMMIT, dryRun: false, deployTimeoutMs: 60_000, pollMs: 1_000, verifyAttempts: 3 }

describe('release: caminho feliz', () => {
	it('sem migration pendente, ainda faz o deploy (release interrompido antes retoma)', async () => {
		const { deps, events } = montar()
		expect(await release(deps, opcoes)).toEqual({ status: 'ok', migrated: [], deployId: 'dep-new' })
		expect(events).not.toContain('apply')
		expect(events).toContain('createDeploy:aaaaaaa')
	})

	it('migration segura: aplica ANTES de pedir o deploy', async () => {
		const { deps, events } = montar({ applied: { count: 2, lastCreatedAt: 200 } })
		const resultado = await release(deps, opcoes)
		expect(resultado).toEqual({ status: 'ok', migrated: ['0002_nova'], deployId: 'dep-new' })
		expect(events.indexOf('apply')).toBeGreaterThanOrEqual(0)
		expect(events.indexOf('apply')).toBeLessThan(events.indexOf('createDeploy:aaaaaaa'))
	})

	it('a versão certa que só aparece na segunda tentativa não dispara rollback', async () => {
		const { deps, events } = montar({
			versions: [{ commit: OUTRO_COMMIT, migrations: 3 }, { commit: COMMIT, migrations: 3 }],
		})
		expect((await release(deps, opcoes)).status).toBe('ok')
		expect(events.some(e => e.startsWith('rollback'))).toBe(false)
	})
})

describe('release: trava de migration', () => {
	const retida = { applied: { count: 2, lastCreatedAt: 200 }, sql: PERIGOSA }

	it('retida sem aprovação: para, sem aplicar e sem deploy', async () => {
		const { deps, events } = montar(retida)
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'held', approveWith: '0002_nova' })
		expect(events).toEqual([])
	})

	it('aprovação com o nome errado não libera', async () => {
		const { deps, events } = montar(retida)
		expect((await release(deps, { ...opcoes, approveHold: '0001_extra' })).status).toBe('held')
		expect(events).toEqual([])
	})

	it('aprovação com o nome da última migration pendente libera', async () => {
		const { deps, events } = montar(retida)
		expect((await release(deps, { ...opcoes, approveHold: '0002_nova' })).status).toBe('ok')
		expect(events).toContain('apply')
	})

	it('divergência: para sem aplicar e sem deploy', async () => {
		const { deps, events } = montar({ applied: { count: 5, lastCreatedAt: 300 } })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'drift' })
		expect(events).toEqual([])
	})

	it('contagem que não bate depois de aplicar: divergência, sem deploy', async () => {
		const { deps, events } = montar({ applied: { count: 2, lastCreatedAt: 200 }, countDepoisDeAplicar: 2 })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'drift' })
		expect(events).not.toContain('createDeploy:aaaaaaa')
	})
})

describe('release: dry-run', () => {
	it('só mostra o plano, mesmo com migration retida, sem aplicar nem fazer deploy', async () => {
		const { deps, events } = montar({ applied: { count: 2, lastCreatedAt: 200 }, sql: PERIGOSA })
		const resultado = await release(deps, { ...opcoes, dryRun: true })
		expect(resultado).toMatchObject({ status: 'dry-run', pending: [{ tag: '0002_nova', verdict: 'hold' }] })
		expect(events).toEqual([])
	})

	it('também denuncia divergência', async () => {
		const { deps } = montar({ applied: { count: 0, lastCreatedAt: null } })
		expect(await release(deps, { ...opcoes, dryRun: true })).toMatchObject({ status: 'drift' })
	})
})

describe('release: deploy e volta atrás', () => {
	it('deploy que falha sozinho: registra e não faz rollback (o Render mantém a versão antiga)', async () => {
		const { deps, events } = montar({ statuses: ['build_failed'] })
		expect(await release(deps, opcoes)).toEqual({ status: 'deploy-failed', deployStatus: 'build_failed' })
		expect(events.some(e => e.startsWith('rollback'))).toBe(false)
	})

	it('commit errado no ar: volta ao deploy anterior', async () => {
		const { deps, events } = montar({ versions: [{ commit: OUTRO_COMMIT, migrations: 3 }] })
		const resultado = await release(deps, opcoes)
		expect(resultado).toMatchObject({ status: 'rolled-back' })
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('commit')
		expect(events).toContain('rollback:dep-old')
	})

	it('banco desatualizado no ar: volta ao deploy anterior', async () => {
		const { deps } = montar({ versions: [{ commit: COMMIT, migrations: 2 }] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('migrations')
	})

	it('/health fora: volta ao deploy anterior', async () => {
		const { deps } = montar({ healthy: false })
		expect((await release(deps, opcoes)).status).toBe('rolled-back')
	})

	it('/version que falha (banco fora do ar) vira rollback, não espera para sempre', async () => {
		const { deps } = montar({ versions: [new Error('banco fora')] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('banco fora')
	})

	it('tempo esgotado esperando o deploy: volta ao deploy anterior', async () => {
		const { deps, events } = montar({ statuses: ['build_in_progress'] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rolled-back' && resultado.reason).toContain('tempo')
		expect(events).toContain('rollback:dep-old')
	})

	it('status desconhecido do Render conta como em andamento até esgotar o tempo', async () => {
		const { deps } = montar({ statuses: ['status_novo_do_render' as DeployStatus] })
		expect((await release(deps, opcoes)).status).toBe('rolled-back')
	})

	it('sem deploy anterior não há para onde voltar', async () => {
		const { deps } = montar({ previous: null, versions: [{ commit: OUTRO_COMMIT, migrations: 3 }] })
		expect(await release(deps, opcoes)).toMatchObject({ status: 'rollback-failed' })
	})

	it('rollback que não fica no ar é reportado', async () => {
		const { deps } = montar({ versions: [{ commit: OUTRO_COMMIT, migrations: 3 }], rollbackStatuses: ['update_failed'] })
		const resultado = await release(deps, opcoes)
		expect(resultado.status === 'rollback-failed' && resultado.reason).toContain('update_failed')
	})
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/api && bun test scripts/release/render.test.ts scripts/release/api.test.ts scripts/release/summary.test.ts scripts/release/release.test.ts`
Expected: FAIL, "Cannot find module" nos quatro arquivos.

- [ ] **Step 3: Write minimal implementation**

`packages/api/scripts/release/render.ts`:

```ts
export type DeployStatus =
	| 'created'
	| 'queued'
	| 'build_in_progress'
	| 'update_in_progress'
	| 'live'
	| 'deactivated'
	| 'build_failed'
	| 'update_failed'
	| 'canceled'
	| 'pre_deploy_in_progress'
	| 'pre_deploy_failed'

/** Estados em que o deploy não muda mais. Qualquer outro, inclusive um valor novo do Render, é "em andamento". */
export const TERMINAL_STATUSES: readonly DeployStatus[] = [
	'live',
	'deactivated',
	'build_failed',
	'update_failed',
	'canceled',
	'pre_deploy_failed',
]

export interface Render {
	liveDeployId(): Promise<string | null>
	createDeploy(commit: string): Promise<string>
	deployStatus(deployId: string): Promise<DeployStatus>
	rollback(deployId: string): Promise<string>
}

const BASE_URL = 'https://api.render.com/v1'

export class RenderClient implements Render {
	constructor(private cfg: { apiKey: string; serviceId: string; baseUrl?: string; fetchFn?: typeof fetch }) {}

	private async call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
		const f = this.cfg.fetchFn ?? fetch
		const method = init.method ?? 'GET'
		const res = await f(`${this.cfg.baseUrl ?? BASE_URL}/services/${this.cfg.serviceId}${path}`, {
			method,
			signal: AbortSignal.timeout(30_000),
			headers: {
				authorization: `Bearer ${this.cfg.apiKey}`,
				accept: 'application/json',
				...(init.body ? { 'content-type': 'application/json' } : {}),
			},
			body: init.body ? JSON.stringify(init.body) : undefined,
		})
		if (!res.ok) {
			const detail = await res.text().catch(() => '')
			throw new Error(`render ${res.status} em ${method} ${path}${detail ? `: ${detail.slice(0, 200)}` : ''}`)
		}
		return (await res.json()) as T
	}

	async liveDeployId(): Promise<string | null> {
		const items = await this.call<{ deploy: { id: string } }[]>('/deploys?limit=1&status=live')
		return items[0]?.deploy.id ?? null
	}

	async createDeploy(commit: string): Promise<string> {
		const deploy = await this.call<{ id?: string }>('/deploys', {
			method: 'POST',
			body: { commitId: commit, clearCache: 'do_not_clear' },
		})
		if (!deploy.id) throw new Error('o Render não devolveu o id do deploy (talvez na fila)')
		return deploy.id
	}

	async deployStatus(deployId: string): Promise<DeployStatus> {
		const deploy = await this.call<{ status: DeployStatus }>(`/deploys/${deployId}`)
		return deploy.status
	}

	async rollback(deployId: string): Promise<string> {
		const deploy = await this.call<{ id?: string }>('/rollback', { method: 'POST', body: { deployId } })
		if (!deploy.id) throw new Error('o Render não devolveu o id do deploy do rollback')
		return deploy.id
	}
}
```

`packages/api/scripts/release/api.ts`:

```ts
import type { ApiProbe } from './release'

export class HttpApiProbe implements ApiProbe {
	private base: string

	constructor(
		baseUrl: string,
		private fetchFn: typeof fetch = fetch,
	) {
		this.base = baseUrl.replace(/\/+$/, '')
	}

	async healthy(): Promise<boolean> {
		const res = await this.fetchFn(`${this.base}/health`, { signal: AbortSignal.timeout(10_000) })
		return res.ok
	}

	async version(): Promise<{ commit: string | null; migrations: number }> {
		const res = await this.fetchFn(`${this.base}/version`, { signal: AbortSignal.timeout(10_000) })
		if (!res.ok) throw new Error(`/version respondeu ${res.status}`)
		return (await res.json()) as { commit: string | null; migrations: number }
	}
}
```

`packages/api/scripts/release/release.ts`:

```ts
import { classifyMigration, type Verdict } from './classify'
import { type AppliedState, discoverPending, type Journal } from './pending'
import { type DeployStatus, type Render, TERMINAL_STATUSES } from './render'

export interface Database {
	applied(): Promise<AppliedState>
	/** Aplica todas as pendentes, na ordem do journal, numa transação só. */
	apply(): Promise<void>
}

export interface ApiProbe {
	healthy(): Promise<boolean>
	version(): Promise<{ commit: string | null; migrations: number }>
}

export interface Files {
	journal(): Journal
	migrationSql(tag: string): string
}

export interface ReleaseDeps {
	database: Database
	render: Render
	api: ApiProbe
	files: Files
	log(line: string): void
	now(): number
	sleep(ms: number): Promise<void>
}

export interface ReleaseOptions {
	commit: string
	dryRun: boolean
	/** Nome da última migration pendente, digitado pelo Gabriel para liberar uma retida. */
	approveHold?: string
	deployTimeoutMs?: number
	pollMs?: number
	verifyAttempts?: number
}

export interface PendingReport {
	tag: string
	verdict: Verdict
	reasons: string[]
}

export type ReleaseResult =
	| { status: 'ok'; migrated: string[]; deployId: string }
	| { status: 'dry-run'; pending: PendingReport[] }
	| { status: 'held'; pending: PendingReport[]; approveWith: string }
	| { status: 'drift'; reason: string }
	| { status: 'deploy-failed'; deployStatus: string }
	| { status: 'rolled-back'; reason: string }
	| { status: 'rollback-failed'; reason: string }

const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
const short = (sha: string | null) => (sha ? sha.slice(0, 7) : 'nenhum')

async function waitForDeploy(
	deps: ReleaseDeps,
	deployId: string,
	timeoutMs: number,
	pollMs: number,
): Promise<DeployStatus | 'timeout'> {
	const start = deps.now()
	while (true) {
		const status = await deps.render.deployStatus(deployId)
		if (TERMINAL_STATUSES.includes(status)) return status
		if (deps.now() - start >= timeoutMs) return 'timeout'
		await deps.sleep(pollMs)
	}
}

/** `null` quando o que está no ar é o que foi pedido; senão, o motivo. */
async function verify(
	deps: ReleaseDeps,
	expected: { commit: string; migrations: number },
	attempts: number,
	pollMs: number,
): Promise<string | null> {
	let last = 'sem resposta da API'
	for (let attempt = 0; attempt < attempts; attempt++) {
		try {
			const healthy = await deps.api.healthy()
			const version = await deps.api.version()
			if (!healthy) last = '/health não respondeu ok'
			else if (version.commit !== expected.commit) {
				last = `no ar está o commit ${short(version.commit)}, o esperado era ${short(expected.commit)}`
			} else if (version.migrations !== expected.migrations) {
				last = `o banco está com ${version.migrations} migrations, o esperado era ${expected.migrations}`
			} else return null
		} catch (error) {
			last = `falha ao consultar a API: ${message(error)}`
		}
		if (attempt < attempts - 1) await deps.sleep(pollMs)
	}
	return last
}

async function rollBack(
	deps: ReleaseDeps,
	previous: string | null,
	reason: string,
	timeoutMs: number,
	pollMs: number,
): Promise<ReleaseResult> {
	if (!previous) return { status: 'rollback-failed', reason: `${reason}; não havia deploy anterior no ar` }
	try {
		const rollbackId = await deps.render.rollback(previous)
		const status = await waitForDeploy(deps, rollbackId, timeoutMs, pollMs)
		if (status !== 'live') return { status: 'rollback-failed', reason: `${reason}; o rollback terminou como ${status}` }
		return { status: 'rolled-back', reason }
	} catch (error) {
		return { status: 'rollback-failed', reason: `${reason}; o rollback falhou: ${message(error)}` }
	}
}

export async function release(deps: ReleaseDeps, options: ReleaseOptions): Promise<ReleaseResult> {
	const { database, render, files, log } = deps
	const timeoutMs = options.deployTimeoutMs ?? 10 * 60_000
	const pollMs = options.pollMs ?? 5_000
	const attempts = options.verifyAttempts ?? 6

	const journal = files.journal()
	const found = discoverPending(journal, await database.applied())
	if (found.kind === 'drift') return { status: 'drift', reason: found.reason }

	const pending: PendingReport[] =
		found.kind === 'pending'
			? found.migrations.map(migration => ({
					tag: migration.tag,
					...classifyMigration(files.migrationSql(migration.tag)),
				}))
			: []
	log(`migrations pendentes: ${pending.map(p => `${p.tag} (${p.verdict})`).join(', ') || 'nenhuma'}`)

	if (options.dryRun) return { status: 'dry-run', pending }

	const approveWith = pending.at(-1)?.tag ?? ''
	if (pending.some(p => p.verdict === 'hold') && options.approveHold !== approveWith) {
		return { status: 'held', pending, approveWith }
	}

	if (pending.length) {
		await database.apply()
		const after = await database.applied()
		if (after.count !== journal.entries.length) {
			return {
				status: 'drift',
				reason: `depois de aplicar, o banco registra ${after.count} migrations e o journal tem ${journal.entries.length}`,
			}
		}
		log('migrations aplicadas')
	}

	const previous = await render.liveDeployId()
	const deployId = await render.createDeploy(options.commit)
	log(`deploy ${deployId} pedido para o commit ${short(options.commit)}`)

	const outcome = await waitForDeploy(deps, deployId, timeoutMs, pollMs)
	if (outcome === 'timeout') {
		return rollBack(deps, previous, 'tempo esgotado esperando o deploy ficar no ar', timeoutMs, pollMs)
	}
	// Se o deploy falha sozinho, o Render mantém a versão antiga no ar: não há o que desfazer.
	if (outcome !== 'live') return { status: 'deploy-failed', deployStatus: outcome }

	const problem = await verify(deps, { commit: options.commit, migrations: journal.entries.length }, attempts, pollMs)
	if (problem) return rollBack(deps, previous, problem, timeoutMs, pollMs)

	return { status: 'ok', migrated: pending.map(p => p.tag), deployId }
}
```

`packages/api/scripts/release/summary.ts`:

```ts
import type { PendingReport, ReleaseResult } from './release'

const short = (sha: string) => sha.slice(0, 7)
const cell = (text: string) => text.replace(/\s+/g, ' ').replace(/\|/g, '\\|')

function table(pending: PendingReport[]): string {
	if (!pending.length) return 'Nenhuma migration pendente.'
	return [
		'| Migration | Veredito | Motivo |',
		'| --- | --- | --- |',
		...pending.map(
			p => `| \`${p.tag}\` | ${p.verdict === 'auto' ? 'passa sozinha' : 'espera o ok'} | ${cell(p.reasons.join('; ') || '-')} |`,
		),
	].join('\n')
}

export function exitCode(result: ReleaseResult): 0 | 1 {
	return result.status === 'ok' || result.status === 'dry-run' ? 0 : 1
}

export function summarize(result: ReleaseResult, commit: string): string {
	switch (result.status) {
		case 'ok':
			return [
				'## Release concluído',
				'',
				`Commit \`${short(commit)}\` no ar (deploy \`${result.deployId}\`).`,
				result.migrated.length
					? `Migrations aplicadas: ${result.migrated.map(tag => `\`${tag}\``).join(', ')}.`
					: 'Nenhuma migration pendente.',
			].join('\n')
		case 'dry-run':
			return ['## Ensaio (dry-run): nada foi aplicado', '', table(result.pending)].join('\n')
		case 'held':
			return [
				'## Release parado: há migration que espera o seu ok',
				'',
				table(result.pending),
				'',
				'Para liberar, abra **Actions → Release → Run workflow** e digite em `approve_hold`:',
				'',
				`\`${result.approveWith}\``,
				'',
				'O nome precisa ser o da última migration pendente, para o ok não valer para uma migration que você não viu.',
				'Nada foi aplicado e a API não foi atualizada.',
			].join('\n')
		case 'drift':
			return [
				'## Release parado: banco e repositório divergem',
				'',
				result.reason,
				'',
				'Nada foi aplicado e a API não foi atualizada. Confira `drizzle.__drizzle_migrations` em produção contra o `_journal.json`.',
			].join('\n')
		case 'deploy-failed':
			return [
				'## Deploy falhou',
				'',
				`O Render terminou o deploy como \`${result.deployStatus}\` e manteve a versão anterior no ar. As migrations seguras já aplicadas só adicionam, então a versão anterior continua funcionando.`,
			].join('\n')
		case 'rolled-back':
			return ['## Release falhou e a API voltou à versão anterior', '', result.reason].join('\n')
		case 'rollback-failed':
			return [
				'## Atenção: o release falhou e a volta automática também',
				'',
				result.reason,
				'',
				'Confira o serviço no painel do Render agora.',
			].join('\n')
	}
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/api && bun test scripts/release && bun x tsc -p tsconfig.json --noEmit`
Expected: todos PASS (classify, pending, render, api, summary, release); `tsc` sem erro.

- [ ] **Step 5: Lint e commit**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
bun x biome check --write packages/api/scripts/release
bun x biome check --diagnostic-level=error packages/api/scripts/release
git add packages/api/scripts/release
git commit -m "feat(release): add the release orchestrator, Render client and summary"
```

---

### Task 5: Adaptadores reais, CLI, workflow e `dry-run`

**Files:**
- Create: `packages/api/scripts/release/guard.ts`, `config.ts`, `files.ts`, `database.ts`, `cli.ts`, `.github/workflows/release.yml`
- Create (só teste): `packages/api/scripts/release/testing/scratch-db.ts`, `testing/migrations-folder.ts`
- Test: `guard.test.ts`, `config.test.ts`, `files.test.ts`, `database.test.ts`

**Interfaces:**
- Consumes: `Database`, `Files`, `release`, `ReleaseDeps` (Tarefa 4); `Journal`, `AppliedState` (Tarefa 2); `RenderClient`, `HttpApiProbe`, `summarize`, `exitCode`.
- Produces: `isLocalDatabase(url)`, `assertProductionDatabase(url)`; `parseConfig(env): Config`; `MigrationFiles implements Files` (`constructor(folder: string)`); `PostgresDatabase implements Database` (`constructor(connectionString: string, migrationsFolder: string)`, mais `close()`); testing: `createScratchDatabase(): Promise<{ url: string; drop(): Promise<void> }>`, `writeMigrations(folder, entries)`.

- [ ] **Step 1: Write the failing tests**

`packages/api/scripts/release/guard.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { assertProductionDatabase, isLocalDatabase } from './guard'

describe('guard', () => {
	it.each(['postgres://u:p@localhost:5432/db', 'postgres://u:p@127.0.0.1:5437/postgres', 'postgres://u:p@[::1]:5432/db'])(
		'%s é local',
		url => expect(isLocalDatabase(url)).toBe(true),
	)

	it('o pooler do Supabase não é local', () => {
		expect(isLocalDatabase('postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres')).toBe(false)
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
```

`packages/api/scripts/release/config.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { parseConfig } from './config'

const COMMIT = 'a'.repeat(40)
const base = {
	RELEASE_DATABASE_URL: 'postgres://postgres.abc:pw@aws-0-sa-east-1.pooler.supabase.com:5432/postgres',
	RENDER_API_KEY: 'rnd_key',
	RENDER_SERVICE_ID: 'srv-1',
	API_BASE_URL: 'https://api.exemplo.com',
	COMMIT,
}

describe('parseConfig', () => {
	it('lê tudo do ambiente', () => {
		expect(parseConfig({ ...base, DRY_RUN: 'false', APPROVE_HOLD: ' 0064_nova ' })).toEqual({
			databaseUrl: base.RELEASE_DATABASE_URL,
			renderApiKey: 'rnd_key',
			renderServiceId: 'srv-1',
			apiBaseUrl: 'https://api.exemplo.com',
			commit: COMMIT,
			dryRun: false,
			approveHold: '0064_nova',
		})
	})

	it('approve_hold vazio vira indefinido', () => {
		expect(parseConfig({ ...base, APPROVE_HOLD: '  ' }).approveHold).toBeUndefined()
	})

	it('nunca usa DATABASE_URL, mesmo que exista', () => {
		const { RELEASE_DATABASE_URL: _removida, ...semUrl } = base
		expect(() => parseConfig({ ...semUrl, DATABASE_URL: 'postgres://u:p@db.remoto.com/x' })).toThrow('RELEASE_DATABASE_URL')
	})

	it('recusa banco local', () => {
		expect(() => parseConfig({ ...base, RELEASE_DATABASE_URL: 'postgres://u:p@127.0.0.1:5437/postgres' })).toThrow('local')
	})

	it('exige as variáveis do Render e da API quando não é dry-run, dizendo qual falta', () => {
		for (const nome of ['RENDER_API_KEY', 'RENDER_SERVICE_ID', 'API_BASE_URL'] as const) {
			expect(() => parseConfig({ ...base, [nome]: undefined })).toThrow(nome)
		}
	})

	it('no dry-run, só o banco e o commit são necessários', () => {
		const config = parseConfig({
			RELEASE_DATABASE_URL: base.RELEASE_DATABASE_URL,
			COMMIT,
			DRY_RUN: 'true',
		})
		expect(config.dryRun).toBe(true)
		expect(config.renderApiKey).toBe('')
	})

	it('recusa commit que não é um sha completo', () => {
		expect(() => parseConfig({ ...base, COMMIT: 'main' })).toThrow('COMMIT')
		expect(() => parseConfig({ ...base, COMMIT: undefined })).toThrow('COMMIT')
	})
})
```

`packages/api/scripts/release/files.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MigrationFiles } from './files'
import { writeMigrations } from './testing/migrations-folder'

describe('MigrationFiles', () => {
	let pasta: string

	beforeEach(() => {
		pasta = mkdtempSync(join(tmpdir(), 'release-files-'))
	})

	afterEach(() => {
		rmSync(pasta, { recursive: true, force: true })
	})

	it('lê o journal e o SQL de cada migration do disco', () => {
		writeMigrations(pasta, [
			{ tag: '0000_base', sql: 'CREATE TABLE a (id int);' },
			{ tag: '0001_extra', sql: 'ALTER TABLE a ADD COLUMN b text;' },
		])
		const files = new MigrationFiles(pasta)
		expect(files.journal().entries.map(e => e.tag)).toEqual(['0000_base', '0001_extra'])
		expect(files.migrationSql('0001_extra')).toBe('ALTER TABLE a ADD COLUMN b text;')
	})
})
```

`packages/api/scripts/release/database.test.ts`:

```ts
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { PostgresDatabase } from './database'
import { createScratchDatabase, type ScratchDatabase } from './testing/scratch-db'
import { writeMigrations } from './testing/migrations-folder'

const ENTRADAS = [
	{ tag: '0000_base', sql: 'CREATE TABLE "db_test_a" ("id" integer PRIMARY KEY);' },
	{ tag: '0001_extra', sql: 'ALTER TABLE "db_test_a" ADD COLUMN "b" text;' },
]

describe('PostgresDatabase (Postgres local, banco descartável)', () => {
	let scratch: ScratchDatabase
	let pasta: string
	let banco: PostgresDatabase

	beforeAll(async () => {
		scratch = await createScratchDatabase()
		pasta = mkdtempSync(join(tmpdir(), 'release-db-'))
		writeMigrations(pasta, ENTRADAS)
		banco = new PostgresDatabase(scratch.url, pasta)
	})

	afterAll(async () => {
		await banco.close()
		await scratch.drop()
		rmSync(pasta, { recursive: true, force: true })
	})

	it('banco virgem: zero migrations registradas, sem erro por tabela inexistente', async () => {
		expect(await banco.applied()).toEqual({ count: 0, lastCreatedAt: null })
	})

	it('apply aplica todas as pendentes e applied reflete a última', async () => {
		await banco.apply()
		const estado = await banco.applied()
		expect(estado.count).toBe(2)
		expect(estado.lastCreatedAt).toBe(1_700_000_001_000)

		const pool = new Pool({ connectionString: scratch.url })
		const colunas = await pool.query("select column_name from information_schema.columns where table_name = 'db_test_a'")
		await pool.end()
		expect(colunas.rows.map(r => r.column_name).sort()).toEqual(['b', 'id'])
	})

	it('apply de novo não faz nada (idempotente)', async () => {
		await banco.apply()
		expect((await banco.applied()).count).toBe(2)
	})
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd packages/api && bun test scripts/release/guard.test.ts scripts/release/config.test.ts scripts/release/files.test.ts scripts/release/database.test.ts`
Expected: FAIL, "Cannot find module" nos quatro.

- [ ] **Step 3: Write minimal implementation**

`packages/api/scripts/release/guard.ts`:

```ts
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

export function isLocalDatabase(url: string): boolean {
	return LOCAL_HOSTS.has(new URL(url).hostname)
}

/**
 * O release roda contra produção e só contra produção. Não lê `DATABASE_URL` nem o `.env` da raiz (que aponta
 * para o remoto e já truncou o banco em 21/09): quem decide o alvo é o segredo explícito.
 */
export function assertProductionDatabase(url: string | undefined): string {
	if (!url) {
		throw new Error('RELEASE_DATABASE_URL não está definida (o release nunca lê DATABASE_URL nem o .env da raiz)')
	}
	if (isLocalDatabase(url)) {
		throw new Error('RELEASE_DATABASE_URL aponta para um banco local: o release só roda contra produção')
	}
	return url
}
```

`packages/api/scripts/release/config.ts`:

```ts
import { assertProductionDatabase } from './guard'

export interface Config {
	databaseUrl: string
	renderApiKey: string
	renderServiceId: string
	apiBaseUrl: string
	commit: string
	dryRun: boolean
	approveHold?: string
}

function required(env: Record<string, string | undefined>, name: string): string {
	const value = env[name]?.trim()
	if (!value) throw new Error(`${name} não está definida`)
	return value
}

export function parseConfig(env: Record<string, string | undefined>): Config {
	const dryRun = env.DRY_RUN === 'true'

	const commit = env.COMMIT?.trim() ?? ''
	if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('COMMIT precisa ser o sha completo de 40 caracteres')

	return {
		databaseUrl: assertProductionDatabase(env.RELEASE_DATABASE_URL?.trim()),
		// No dry-run só se lê o banco: as variáveis do Render e da API não são necessárias.
		renderApiKey: dryRun ? (env.RENDER_API_KEY ?? '') : required(env, 'RENDER_API_KEY'),
		renderServiceId: dryRun ? (env.RENDER_SERVICE_ID ?? '') : required(env, 'RENDER_SERVICE_ID'),
		apiBaseUrl: dryRun ? (env.API_BASE_URL ?? '') : required(env, 'API_BASE_URL'),
		commit,
		dryRun,
		approveHold: env.APPROVE_HOLD?.trim() || undefined,
	}
}
```

`packages/api/scripts/release/files.ts`:

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Journal } from './pending'
import type { Files } from './release'

export class MigrationFiles implements Files {
	constructor(private folder: string) {}

	journal(): Journal {
		return JSON.parse(readFileSync(join(this.folder, 'meta', '_journal.json'), 'utf8')) as Journal
	}

	migrationSql(tag: string): string {
		return readFileSync(join(this.folder, `${tag}.sql`), 'utf8')
	}
}
```

`packages/api/scripts/release/database.ts`:

```ts
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'
import type { AppliedState } from './pending'
import type { Database } from './release'

/**
 * Usa o migrator do drizzle-orm em vez do `drizzle-kit migrate`: o kit lê `.env`, e o `.env` da raiz aponta
 * para o remoto. Aqui a única entrada é a URL recebida no construtor.
 */
export class PostgresDatabase implements Database {
	private pool: Pool

	constructor(
		connectionString: string,
		private migrationsFolder: string,
	) {
		this.pool = new Pool({ connectionString, max: 1 })
	}

	async applied(): Promise<AppliedState> {
		const exists = await this.pool.query<{ table_name: string | null }>(
			"select to_regclass('drizzle.__drizzle_migrations') as table_name",
		)
		if (!exists.rows[0]?.table_name) return { count: 0, lastCreatedAt: null }

		const { rows } = await this.pool.query<{ count: number; last: string | null }>(
			'select count(*)::int as count, max(created_at)::text as last from drizzle.__drizzle_migrations',
		)
		const row = rows[0]
		return { count: row?.count ?? 0, lastCreatedAt: row?.last == null ? null : Number(row.last) }
	}

	async apply(): Promise<void> {
		await migrate(drizzle(this.pool), { migrationsFolder: this.migrationsFolder })
	}

	async close(): Promise<void> {
		await this.pool.end()
	}
}
```

`packages/api/scripts/release/testing/migrations-folder.ts`:

```ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BASE_WHEN = 1_700_000_000_000

/**
 * Escreve uma pasta de migrations no formato do drizzle (journal + SQL). O `when` de cada entrada é
 * `BASE_WHEN + idx * 1000`, então uma pasta com só as N primeiras entradas aplicadas e a pasta completa
 * concordam sobre o que já foi aplicado.
 */
export function writeMigrations(folder: string, entries: { tag: string; sql: string }[]): void {
	mkdirSync(join(folder, 'meta'), { recursive: true })
	const journal = {
		version: '7',
		dialect: 'postgresql',
		entries: entries.map((entry, idx) => ({
			idx,
			version: '7',
			when: BASE_WHEN + idx * 1000,
			tag: entry.tag,
			breakpoints: true,
		})),
	}
	writeFileSync(join(folder, 'meta', '_journal.json'), JSON.stringify(journal, null, 2))
	for (const entry of entries) writeFileSync(join(folder, `${entry.tag}.sql`), entry.sql)
}
```

`packages/api/scripts/release/testing/scratch-db.ts`:

```ts
import { Pool } from 'pg'

export interface ScratchDatabase {
	url: string
	drop(): Promise<void>
}

/** Banco descartável no Postgres LOCAL (o `DATABASE_URL` do ambiente de teste, já travado em host local). */
export async function createScratchDatabase(): Promise<ScratchDatabase> {
	const base = process.env.DATABASE_URL
	if (!base) throw new Error('DATABASE_URL (do Postgres local) não está definida')

	const admin = new Pool({ connectionString: base, max: 1 })
	const name = `release_rehearsal_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`
	await admin.query(`CREATE DATABASE ${name}`)

	const url = new URL(base)
	url.pathname = `/${name}`
	return {
		url: url.toString(),
		drop: async () => {
			await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
			await admin.end()
		},
	}
}
```

`packages/api/scripts/release/cli.ts`:

```ts
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { HttpApiProbe } from './api'
import { parseConfig } from './config'
import { PostgresDatabase } from './database'
import { MigrationFiles } from './files'
import { release } from './release'
import { RenderClient } from './render'
import { exitCode, summarize } from './summary'

const MIGRATIONS = join(import.meta.dir, '../../src/shared/db/drizzle/migrations')

async function main(): Promise<number> {
	const config = parseConfig(process.env)
	const database = new PostgresDatabase(config.databaseUrl, MIGRATIONS)
	try {
		const result = await release(
			{
				database,
				render: new RenderClient({ apiKey: config.renderApiKey, serviceId: config.renderServiceId }),
				api: new HttpApiProbe(config.apiBaseUrl),
				files: new MigrationFiles(MIGRATIONS),
				log: line => console.log(line),
				now: () => Date.now(),
				sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
			},
			{ commit: config.commit, dryRun: config.dryRun, approveHold: config.approveHold },
		)
		const text = summarize(result, config.commit)
		console.log(text)
		if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`)
		return exitCode(result)
	} finally {
		await database.close()
	}
}

process.exit(
	await main().catch(error => {
		console.error(error instanceof Error ? error.message : error)
		return 1
	}),
)
```

`.github/workflows/release.yml`:

```yaml
name: Release

# Depois do CI verde na main: aplica as migrations seguras em produção, faz o deploy do commit exato no
# Render, confere o que ficou no ar e volta a API atrás se algo falhar. Migration que não é segura espera o
# clique manual (Run workflow, digitando o nome da migration em approve_hold). Desenho em
# docs/superpowers/specs/2026-10-07-pipeline-de-release-design.md e runbook em docs/release-pipeline.md.
on:
  workflow_run:
    workflows: [CI]
    types: [completed]
    branches: [main]
  workflow_dispatch:
    inputs:
      approve_hold:
        description: 'Nome da última migration pendente (ex.: 0064_nome), para liberar migration retida'
        required: false
      dry_run:
        description: 'Só mostrar o plano, sem aplicar migration nem fazer deploy'
        type: boolean
        default: false

# Dois releases nunca rodam juntos, e um em andamento nunca é cancelado no meio da migration.
concurrency:
  group: release
  cancel-in-progress: false

jobs:
  release:
    # O disparo automático só vale com RELEASE_ENABLED=true (variável do repo, ligada depois do primeiro
    # dry-run bom). O manual vale sempre.
    if: >-
      github.event_name == 'workflow_dispatch' ||
      (github.event.workflow_run.conclusion == 'success' && vars.RELEASE_ENABLED == 'true')
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.workflow_run.head_sha || github.sha }}
      - uses: oven-sh/setup-bun@v2
        with: { bun-version: latest }
      - run: bun install --frozen-lockfile
      - name: Release
        working-directory: packages/api
        env:
          RELEASE_DATABASE_URL: ${{ secrets.PROD_DATABASE_URL }}
          RENDER_API_KEY: ${{ secrets.RENDER_API_KEY }}
          RENDER_SERVICE_ID: ${{ secrets.RENDER_SERVICE_ID }}
          API_BASE_URL: ${{ vars.API_BASE_URL }}
          COMMIT: ${{ github.event.workflow_run.head_sha || github.sha }}
          APPROVE_HOLD: ${{ inputs.approve_hold }}
          DRY_RUN: ${{ inputs.dry_run }}
        run: bun scripts/release/cli.ts
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd packages/api && bun test scripts/release && bun x tsc -p tsconfig.json --noEmit`
Expected: todos PASS, incluindo `database.test.ts` contra o Postgres local (precisa estar de pé na 5437); `tsc` sem erro. O `bun test` aplica o preload `tests/setup.ts`, que recusa `DATABASE_URL` não local.

- [ ] **Step 5: Lint e commit**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
bun x biome check --write packages/api/scripts/release
bun x biome check --diagnostic-level=error packages/api/scripts/release
git add packages/api/scripts/release .github/workflows/release.yml
git commit -m "feat(release): add real adapters, CLI and the release workflow"
```

---

### Task 6: Ensaio completo (banco local real + Render de mentira)

**Files:**
- Create: `packages/api/scripts/release/testing/fake-platform.ts`
- Test: `packages/api/scripts/release/rehearsal.test.ts`

**Interfaces:**
- Consumes: todos os adaptadores reais (Tarefa 5), `release` (Tarefa 4), `writeMigrations`, `createScratchDatabase`.
- Produces: `FakePlatform` (`constructor(opts: { outcome?: 'live' | 'build_failed'; wrongCommit?: string; countMigrations: () => Promise<number> })`, `start(): string` devolve a URL base, `stop(): void`, `requests: string[]`, `liveCommit(): string`).

- [ ] **Step 1: Write the failing test**

`packages/api/scripts/release/rehearsal.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Pool } from 'pg'
import { HttpApiProbe } from './api'
import { PostgresDatabase } from './database'
import { MigrationFiles } from './files'
import { type ReleaseResult, release } from './release'
import { RenderClient } from './render'
import { FakePlatform } from './testing/fake-platform'
import { writeMigrations } from './testing/migrations-folder'
import { createScratchDatabase, type ScratchDatabase } from './testing/scratch-db'

const BASE = { tag: '0000_base', sql: 'CREATE TABLE "rehearsal_a" ("id" integer PRIMARY KEY);' }
const EXTRA = { tag: '0001_extra', sql: 'ALTER TABLE "rehearsal_a" ADD COLUMN "b" text;' }
const SEGURA = { tag: '0002_segura', sql: 'ALTER TABLE "rehearsal_a" ADD COLUMN "c" text;' }
const DESTRUTIVA = { tag: '0002_destrutiva', sql: 'ALTER TABLE "rehearsal_a" DROP COLUMN "b";' }

const COMMIT_NOVO = 'c'.repeat(40)

/**
 * O ensaio do release inteiro sem tocar em produção: Postgres local de verdade (banco descartável), os adaptadores
 * reais conversando por HTTP com um Render de mentira, e migrations sintéticas.
 */
describe('ensaio do release', () => {
	let scratch: ScratchDatabase
	let pastas: string[]
	let plataforma: FakePlatform | undefined
	let banco: PostgresDatabase | undefined

	beforeEach(async () => {
		scratch = await createScratchDatabase()
		pastas = []
	})

	afterEach(async () => {
		plataforma?.stop()
		await banco?.close()
		await scratch.drop()
		for (const pasta of pastas) rmSync(pasta, { recursive: true, force: true })
	})

	function pasta(entradas: { tag: string; sql: string }[]): string {
		const dir = mkdtempSync(join(tmpdir(), 'release-rehearsal-'))
		pastas.push(dir)
		writeMigrations(dir, entradas)
		return dir
	}

	/** Banco já nas duas primeiras migrations; a terceira é a pendente. Roda o release de verdade. */
	async function ensaiar(
		terceira: { tag: string; sql: string },
		opcoes: { outcome?: 'live' | 'build_failed'; wrongCommit?: string; approveHold?: string; dryRun?: boolean } = {},
	): Promise<ReleaseResult> {
		const completa = pasta([BASE, EXTRA, terceira])
		const preparo = new PostgresDatabase(scratch.url, pasta([BASE, EXTRA]))
		await preparo.apply()
		await preparo.close()

		banco = new PostgresDatabase(scratch.url, completa)
		plataforma = new FakePlatform({
			outcome: opcoes.outcome,
			wrongCommit: opcoes.wrongCommit,
			countMigrations: async () => (await banco!.applied()).count,
		})
		const url = plataforma.start()

		return release(
			{
				database: banco,
				render: new RenderClient({ apiKey: 'k', serviceId: 'srv-test', baseUrl: `${url}/v1` }),
				api: new HttpApiProbe(url),
				files: new MigrationFiles(completa),
				log: () => {},
				now: () => Date.now(),
				sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
			},
			{
				commit: COMMIT_NOVO,
				dryRun: opcoes.dryRun ?? false,
				approveHold: opcoes.approveHold,
				pollMs: 10,
				deployTimeoutMs: 5_000,
				verifyAttempts: 3,
			},
		)
	}

	async function colunas(): Promise<string[]> {
		const pool = new Pool({ connectionString: scratch.url })
		const { rows } = await pool.query("select column_name from information_schema.columns where table_name = 'rehearsal_a'")
		await pool.end()
		return rows.map(r => r.column_name).sort()
	}

	it('caminho feliz: migration segura aplicada, deploy do commit novo, versão conferida', async () => {
		const resultado = await ensaiar(SEGURA)
		expect(resultado).toMatchObject({ status: 'ok', migrated: ['0002_segura'] })
		expect(await colunas()).toEqual(['b', 'c', 'id'])
		expect(plataforma?.liveCommit()).toBe(COMMIT_NOVO)
	})

	it('migration destrutiva sem ok: nada é aplicado e nenhum deploy é pedido', async () => {
		const resultado = await ensaiar(DESTRUTIVA)
		expect(resultado).toMatchObject({ status: 'held', approveWith: '0002_destrutiva' })
		expect(await colunas()).toEqual(['b', 'id'])
		expect(plataforma?.requests.some(r => r.startsWith('POST') && r.includes('/deploys'))).toBe(false)
	})

	it('migration destrutiva com o ok digitado: aplica e faz o deploy', async () => {
		const resultado = await ensaiar(DESTRUTIVA, { approveHold: '0002_destrutiva' })
		expect(resultado.status).toBe('ok')
		expect(await colunas()).toEqual(['id'])
	})

	it('dry-run contra o banco: mostra o plano e não muda nada', async () => {
		const resultado = await ensaiar(DESTRUTIVA, { dryRun: true })
		expect(resultado).toMatchObject({ status: 'dry-run', pending: [{ tag: '0002_destrutiva', verdict: 'hold' }] })
		expect(await colunas()).toEqual(['b', 'id'])
	})

	it('deploy que falha: registra, mantém a versão antiga e não pede rollback', async () => {
		const resultado = await ensaiar(SEGURA, { outcome: 'build_failed' })
		expect(resultado).toEqual({ status: 'deploy-failed', deployStatus: 'build_failed' })
		expect(plataforma?.requests.some(r => r.includes('/rollback'))).toBe(false)
		expect(plataforma?.liveCommit()).not.toBe(COMMIT_NOVO)
	})

	it('versão errada no ar: pede o rollback e a plataforma volta ao commit anterior', async () => {
		const resultado = await ensaiar(SEGURA, { wrongCommit: 'd'.repeat(40) })
		expect(resultado).toMatchObject({ status: 'rolled-back' })
		expect(plataforma?.requests.some(r => r.startsWith('POST') && r.includes('/rollback'))).toBe(true)
		expect(plataforma?.liveCommit()).not.toBe(COMMIT_NOVO)
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd packages/api && bun test scripts/release/rehearsal.test.ts`
Expected: FAIL, "Cannot find module './testing/fake-platform'".

- [ ] **Step 3: Write minimal implementation**

`packages/api/scripts/release/testing/fake-platform.ts`:

```ts
const OLD_COMMIT = '0'.repeat(40)

export interface FakePlatformOptions {
	/** Como o deploy novo termina. Por padrão, `live`. */
	outcome?: 'live' | 'build_failed'
	/** Quando o deploy novo fica no ar, a API de mentira diz estar neste commit (simula versão errada). */
	wrongCommit?: string
	/** Quantas migrations o banco registra: lê do Postgres de verdade. */
	countMigrations: () => Promise<number>
}

interface Deploy {
	status: string
	commit: string
	polls: number
}

/**
 * Imita, por HTTP, os endpoints do Render que o release usa (`/v1/services/:id/deploys`, `/deploys/:id`,
 * `/rollback`) e a API do app (`/health`, `/version`). Só existe para o ensaio: nada aqui fala com a rede.
 */
export class FakePlatform {
	readonly requests: string[] = []
	private server?: ReturnType<typeof Bun.serve>
	private deploys = new Map<string, Deploy>([['dep-old', { status: 'live', commit: OLD_COMMIT, polls: 0 }]])
	private live = 'dep-old'

	constructor(private opts: FakePlatformOptions) {}

	liveCommit(): string {
		return this.deploys.get(this.live)?.commit ?? OLD_COMMIT
	}

	start(): string {
		this.server = Bun.serve({ port: 0, fetch: req => this.handle(req) })
		return `http://127.0.0.1:${this.server.port}`
	}

	stop(): void {
		this.server?.stop(true)
	}

	private async handle(req: Request): Promise<Response> {
		const url = new URL(req.url)
		this.requests.push(`${req.method} ${url.pathname}`)
		const json = (body: unknown, status = 200) => Response.json(body, { status })

		if (url.pathname === '/health') return json({ status: 'ok' })
		if (url.pathname === '/version') {
			const reported = this.live === 'dep-new' && this.opts.wrongCommit ? this.opts.wrongCommit : this.liveCommit()
			return json({ commit: reported, migrations: await this.opts.countMigrations() })
		}

		const base = '/v1/services/srv-test'
		if (req.method === 'GET' && url.pathname === `${base}/deploys`) {
			return json([{ deploy: { id: this.live, status: 'live' }, cursor: 'c' }])
		}
		if (req.method === 'POST' && url.pathname === `${base}/deploys`) {
			const body = (await req.json()) as { commitId: string }
			this.deploys.set('dep-new', { status: 'build_in_progress', commit: body.commitId, polls: 0 })
			return json({ id: 'dep-new', status: 'created' }, 201)
		}
		if (req.method === 'POST' && url.pathname === `${base}/rollback`) {
			const body = (await req.json()) as { deployId: string }
			const target = this.deploys.get(body.deployId)
			this.deploys.set('dep-rollback', { status: 'build_in_progress', commit: target?.commit ?? OLD_COMMIT, polls: 0 })
			return json({ id: 'dep-rollback', status: 'created' }, 201)
		}
		const match = url.pathname.match(/^\/v1\/services\/srv-test\/deploys\/([\w-]+)$/)
		if (req.method === 'GET' && match?.[1]) {
			const id = match[1]
			const deploy = this.deploys.get(id)
			if (!deploy) return json({ message: 'not found' }, 404)
			deploy.polls += 1
			// O primeiro acompanhamento ainda vê "em andamento"; o segundo já vê o desfecho.
			if (deploy.polls >= 2 && deploy.status === 'build_in_progress') {
				deploy.status = id === 'dep-new' ? (this.opts.outcome ?? 'live') : 'live'
				if (deploy.status === 'live') this.live = id
			}
			return json({ id, status: deploy.status })
		}
		return json({ message: `rota não prevista: ${req.method} ${url.pathname}` }, 404)
	}
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd packages/api && bun test scripts/release && bun x tsc -p tsconfig.json --noEmit`
Expected: os 6 testes do ensaio PASS, junto com os de antes; `tsc` sem erro. Se "versão errada no ar" falhar porque o `liveCommit()` após o rollback ainda é o novo, o defeito está no `FakePlatform` (o rollback precisa mudar `this.live` para `dep-rollback` quando o deploy de rollback fica `live`), não no `release`.

- [ ] **Step 5: Lint e commit**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
bun x biome check --write packages/api/scripts/release
bun x biome check --diagnostic-level=error packages/api/scripts/release
git add packages/api/scripts/release
git commit -m "test(release): rehearse the whole release against a local database and a fake Render"
```

---

### Task 7: Limpar o `render.yaml`, `actionlint`, runbook e `CLAUDE.md`

**Files:**
- Modify: `render.yaml`, `.github/workflows/ci.yml`, `CLAUDE.md`, `docs/superpowers/specs/2026-10-07-pipeline-de-release-design.md` (caminho do código)
- Create: `docs/release-pipeline.md`

**Interfaces:**
- Consumes: o workflow `release.yml` e o CLI (Tarefa 5).
- Produces: nada que outras tarefas usem.

- [ ] **Step 1: `render.yaml` sem o `preDeployCommand` que não roda**

Em `render.yaml`, trocar estas três linhas:

```yaml
    autoDeployTrigger: commit
    # Roda a migration antes de trocar para a nova versão, contra o mesmo DATABASE_URL da API.
    preDeployCommand: bun x drizzle-kit migrate --config=packages/api/drizzle.config.ts
```

por:

```yaml
    # O deploy é comandado pelo GitHub Actions (.github/workflows/release.yml), depois da migration: com o
    # auto-deploy ligado, a API nova podia subir antes do banco. Ver docs/release-pipeline.md.
    autoDeployTrigger: off
```

Verificar:

```bash
grep -n "autoDeployTrigger\|preDeployCommand" render.yaml
```

Expected: só a linha `autoDeployTrigger: off`; nenhuma menção a `preDeployCommand` no `render.yaml`.

- [ ] **Step 2: Job `actionlint` no CI**

Em `.github/workflows/ci.yml`, dentro de `jobs:`, antes de `api-docker-build:`, acrescentar:

```yaml
  # Os workflows de release mexem em produção: um erro de sintaxe ou de expressão só apareceria no merge.
  actionlint:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
      - run: bash <(curl -s https://raw.githubusercontent.com/rhysd/actionlint/main/scripts/download-actionlint.bash) 1.7.7
      - run: ./actionlint -color
```

Verificar localmente, se o `actionlint` estiver instalado (`brew install actionlint`):

```bash
actionlint .github/workflows/*.yml
```

Expected: sem saída (nenhum problema). Se não estiver instalado, a verificação roda no CI da PR.

- [ ] **Step 3: Runbook**

`docs/release-pipeline.md`:

```markdown
# Pipeline de release

Depois que o CI da `main` fica verde, o workflow **Release** (`.github/workflows/release.yml`) aplica as migrations
seguras em produção, faz o deploy do commit exato no Render, confere o que ficou no ar e volta a API atrás se algo
falhar. Desenho e decisões em `docs/superpowers/specs/2026-10-07-pipeline-de-release-design.md`.

## O que ele faz, nesta ordem

1. Lê em produção (só leitura) a última migration registrada e compara com o `_journal.json`.
2. Classifica cada migration pendente: `auto` (só adiciona) ou `hold` (pode apagar ou mudar algo que a API velha usa).
3. Alguma `hold`? **Para**, sem aplicar e sem deploy, e escreve no resumo qual e por quê.
4. Todas `auto`? Aplica, confere a contagem e pede o deploy do commit ao Render.
5. Espera o deploy ficar `live` (até 10 min) e confere `GET /version`: o commit tem que ser o pedido e as migrations
   têm que bater com o journal. Falhou? Pede o rollback ao deploy que estava no ar.

## Liberar uma migration retida

**Actions → Release → Run workflow**, e em `approve_hold` digite o nome da **última migration pendente** (o resumo do
release parado mostra o texto exato, ex.: `0064_renda_sai_do_cliente`). O nome digitado impede que o clique valha para
uma migration que você não viu. Para forçar a espera de uma migration que o verificador deixaria passar (ela reescreve
dados com sentido novo, por exemplo), escreva `-- release: hold` em qualquer linha do arquivo `.sql`.

## Ensaio: `dry_run`

**Run workflow** com `dry_run` ligado só mostra o plano (pendentes e veredito de cada uma), sem aplicar nem fazer deploy.
Se acusar **divergência**, produção e repositório não contam a mesma história (por exemplo, migration aplicada à mão sem
registro em `drizzle.__drizzle_migrations`): nada roda até alguém alinhar o registro, com o ok do Gabriel.

## Configuração (uma vez)

Segredos do repositório: `PROD_DATABASE_URL` (pooler do Supabase em modo sessão, porta 5432), `RENDER_API_KEY`,
`RENDER_SERVICE_ID` (`srv-...`). Variáveis do repositório: `API_BASE_URL` (URL pública da API) e `RELEASE_ENABLED`.

Ordem de ligar:
1. Criar os segredos e a variável `API_BASE_URL`.
2. Depois do merge desta PR, rodar o workflow com `dry_run` ligado. Corrigir qualquer divergência.
3. No painel do Render, **Settings → Build & Deploy → Auto-Deploy: No**.
4. Criar a variável `RELEASE_ENABLED=true`. Até aqui o disparo automático fica desligado.
5. Rodar o workflow sem `dry_run` uma vez, com você acompanhando, para o primeiro deploy comandado.

## Voltar atrás à mão

Painel do Render → serviço `dw-aprova-api` → **Events** → o deploy anterior → **Rollback**. Migration não tem rollback:
o que passa sozinho só adiciona, então a API anterior continua funcionando com o banco novo.

## Fora do escopo

Backup de dados (um dump subiria dado de cliente para o GitHub; confira o backup do plano do Supabase à parte),
rollback de migration e deploy do site (Vercel segue como está).
```

- [ ] **Step 4: Atualizar o `CLAUDE.md`**

Em `CLAUDE.md`, substituir o item inteiro que começa com `- **Produção: o Render NÃO roda o `preDeployCommand`**` (da linha `- **Produção:` até `…Spec de migration que diga que o deploy aplica sozinho está errada.`) por:

```markdown
- **Produção: o release é do GitHub Actions** (`.github/workflows/release.yml`, runbook em
  `docs/release-pipeline.md`). Depois do CI verde na `main`, ele aplica sozinho a migration que só adiciona
  (`CREATE`, `ADD COLUMN` anulável, etc.), faz o deploy do commit no Render, confere `GET /version` e volta a API
  atrás se falhar. Migration que apaga ou muda tipo (`DROP`, `ALTER COLUMN … TYPE`, `NOT NULL` sem padrão,
  função, cron) **para** o release e espera o Gabriel: **Actions → Release → Run workflow**, digitando a migration
  em `approve_hold`. O Render **não** roda `preDeployCommand` e o auto-deploy fica desligado: nunca aplique
  migration em produção à mão pelo pooler, e nunca por `bun x nx run api:migrate:dev` (o `.env` da raiz é o remoto).
  Para segurar uma migration que o verificador deixaria passar, escreva `-- release: hold` no `.sql`.
```

- [ ] **Step 5: Alinhar a spec ao layout final**

Em `docs/superpowers/specs/2026-10-07-pipeline-de-release-design.md`, trocar a frase `Código em `scripts/release/` (Bun, como `scripts/fidelity`).` por:

```
Código em `packages/api/scripts/release/` (Bun). Fica na API, e não em `scripts/` na raiz, porque `pg` e `drizzle-orm` só resolvem a partir de `packages/api` e o alvo `test` da API já cobre essa pasta no CI.
```

e trocar a linha de testes `Os testes de `scripts/release` entram no CI (`bun test scripts/release`), verificando antes como os de `scripts/escala` rodam hoje.` por `Os testes de `packages/api/scripts/release` rodam com a suíte da API (`api:test`), que já os cobre no CI.`

- [ ] **Step 6: Verificação final e commit**

```bash
cd "/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova/.worktrees/pipeline"
(cd packages/api && bun test 2>&1 | tail -6 && bun x tsc -p tsconfig.json --noEmit && echo "tsc ok")
bun x biome check --diagnostic-level=error packages/api/scripts packages/api/src/shared/http packages/api/src/index.ts
git add render.yaml .github/workflows/ci.yml CLAUDE.md docs
git commit -m "docs(release): runbook, CLAUDE.md and render.yaml for the release pipeline"
git log --oneline origin/main..HEAD
```

Expected: suíte completa da API verde (com o Postgres local), `tsc ok`, Biome sem erro; `git log` lista os commits de cada tarefa.

---

## Passos que são só do Gabriel (depois do merge)

Estão no runbook (`docs/release-pipeline.md`, "Configuração"): criar os segredos `PROD_DATABASE_URL`, `RENDER_API_KEY`, `RENDER_SERVICE_ID` e a variável `API_BASE_URL`; rodar o primeiro `dry_run`; desligar o auto-deploy no Render; criar `RELEASE_ENABLED=true`; acompanhar o primeiro release real. Nenhum desses passos passa pelo Claude: ele nunca vê as credenciais.
