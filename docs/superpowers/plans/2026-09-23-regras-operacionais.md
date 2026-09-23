# Regras operacionais (G05) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tela `G05` do Hub e a escrita auditada dos três prazos editáveis (lead sem contato, processo parado, cliente sem contato), só para o administrador geral.

**Architecture:** Agregado novo `packages/api/src/regra/` (entidade, erros, repositório que se muda de `rotina/`, dois usecases, rotas internas). As leituras A02/B01 passam a ler o prazo de contato da tabela. No site, uma tela apresentacional com story medida contra o pen (`RbIGx`) e uma versão conectada que fala com `GET/PUT /regras-operacionais`.

**Tech Stack:** Bun, Hono, Drizzle (Postgres), Zod 4, tsyringe-neo, Next.js + Storybook, régua `bun fidelity`.

**Spec:** `docs/superpowers/specs/2026-09-23-regras-operacionais-design.md`

---

## Regras do repositório que valem para todas as tasks

- **Worktree:** tudo roda em `C:\Users\detup\Desktop\dw-aprova-g05` (branch `feat/hub-regras-operacionais`). Nunca na pasta `dw-aprova`, que tem `design/dw-hub.pen` com mudança não commitada de outra frente.
- **Banco de teste:** esta máquina não roda Docker. Os testes da API rodam **de dentro de `packages/api`** com `bun --env-file=.env.test.local test <arquivo>` — o arquivo aponta para o Postgres do Railway, schema `dw_aprova`, com `TESTE_NA_NUVEM=1`. Nunca `bun run test` da raiz: o `.env` da raiz é o Supabase remoto e a bateria trunca tabelas.
- **DI:** todo import de token injetado leva, na linha de cima, `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. Sem ele o Biome converte para `import type` e a injeção quebra em runtime (`TypeInfo not known for "Object"`).
- **Biome:** `bun x biome check --write <caminhos que você mexeu>`. Nunca na raiz.
- **Idioma:** domínio em português, infraestrutura em inglês, texto de tela em português. Commits em inglês, **sem** `Co-Authored-By`.

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `packages/api/src/shared/db/drizzle/schema/regraOperacional.ts` | colunas novas e `CHECK` 1–365 |
| `packages/api/src/shared/db/drizzle/migrations/0019_*.sql` | gerada pelo drizzle-kit |
| `packages/api/src/regra/entities/RegraOperacional.ts` (+ `.test.ts`) | validação e diferença antes/depois |
| `packages/api/src/regra/errors/index.ts` | códigos de erro do agregado |
| `packages/api/src/regra/repositories/RegrasOperacionais.ts` | token, `prazosVigentes`, Drizzle (movido de `rotina/`) |
| `packages/api/src/regra/usecases/VerRegrasOperacionais.ts` | leitura da G05 |
| `packages/api/src/regra/usecases/EditarRegrasOperacionais.ts` | escrita auditada com conflito |
| `packages/api/src/regra/usecases/RegrasOperacionais.test.ts` | testes dos dois usecases |
| `packages/api/src/regra/handlers/internal.ts` (+ `rotas.test.ts`) | `GET`/`PUT /regras-operacionais` |
| `packages/api/src/regra/registry.ts` | wiring |
| `packages/api/src/shared/auditoria/acoes.ts` | formato de `editar_regras_operacionais` |
| `packages/api/src/index.ts` | registra o módulo |
| `packages/api/src/rotina/*` | passa a importar de `@regra/repositories` |
| `packages/api/src/hub/repositories/DrizzleLeituras{DoHub,DoCorretor}.ts` | prazo de contato lido da tabela |
| `packages/site/lib/hub/api.ts` | `chamarApi` aceita `PUT` |
| `packages/site/components/hub/admin/RegrasOperacionais.tsx` (+ `.stories.tsx`) | tela apresentacional |
| `packages/site/components/hub/admin/conectadas/RegrasOperacionaisConectada.tsx` | tela ligada à API |
| `packages/site/components/hub/catalogo.css` | estilos da G05 |
| `packages/site/app/dwhub/(protegido)/regras/page.tsx` | rota com `ExigePapel` |
| `fidelity.config.json` | G05 no grupo `admin` |

---

### Task 0: Preparar o worktree

**Files:** nenhum versionado.

- [ ] **Step 1: Instalar dependências**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun install
```
Expected: termina sem erro.

- [ ] **Step 2: Copiar o env de teste (gitignored) da pasta principal**

```bash
cp /c/Users/detup/Desktop/dw-aprova/packages/api/.env.test.local /c/Users/detup/Desktop/dw-aprova-g05/packages/api/.env.test.local
```

- [ ] **Step 3: Aplicar as migrations já existentes no schema da nuvem**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local scripts/migrar-no-schema.ts
```
Expected: lista as migrations aplicadas (ou "nada a aplicar"), sem erro.

- [ ] **Step 4: Linha de base das rotinas**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/rotina/usecases/Rotinas.test.ts
```
Expected: PASS. Se falhar aqui, pare e reporte — o problema é anterior a esta task.

---

### Task 1: Colunas novas e `CHECK` (migration 0019)

**Files:**
- Modify: `packages/api/src/shared/db/drizzle/schema/regraOperacional.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/rotinas.constraints.test.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0019_*.sql` (gerada)

- [ ] **Step 1: Escrever os testes de constraint que falham**

Em `rotinas.constraints.test.ts`, logo depois do teste `'regra_operacional tem uma linha só'`, acrescentar:

```ts
	it('regra_operacional recusa prazo fora de 1 a 365 dias, nas três colunas', async () => {
		for (const coluna of ['leadSemContatoDias', 'processoParadoDias', 'clienteSemContatoDias'] as const) {
			for (const valor of [0, 366]) {
				await truncar(['regra_operacional'])
				const { error } = await tryCatchAsync(() => db.insert(regraOperacional).values({ [coluna]: valor }))
				expect({ coluna, valor, recusou: Boolean(error) }).toEqual({ coluna, valor, recusou: true })
			}
		}
	})

	it('regra_operacional aceita os extremos 1 e 365, e nasce com os padrões do pen', async () => {
		await db.insert(regraOperacional).values({ leadSemContatoDias: 1, processoParadoDias: 365 })
		await truncar(['regra_operacional'])
		await db.insert(regraOperacional).values({})
		const [linha] = await db.select().from(regraOperacional)
		expect(linha).toMatchObject({
			leadSemContatoDias: 2,
			processoParadoDias: 10,
			clienteSemContatoDias: 7,
			atualizadaPor: null,
		})
	})
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/shared/db/drizzle/schema/rotinas.constraints.test.ts
```
Expected: FAIL nos dois testes novos (erro de tipo/coluna `leadSemContatoDias` inexistente). O teste do `pg_cron` pode falhar no Railway por falta da extensão — isso é do ambiente, não desta task; anote e siga.

- [ ] **Step 3: Alterar o schema**

Substituir o conteúdo de `regraOperacional.ts` por:

```ts
import { sql } from 'drizzle-orm'
import { check, integer, pgTable, smallint, timestamp, uuid } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * Os prazos da tela `G05 · Regras operacionais`, que o administrador geral edita. Uma linha só
 * (`id = 1`): a regra vale para a imobiliária inteira.
 *
 * Sem linha, quem lê aplica os padrões do pen — lead sem contato 2 dias, processo parado 10,
 * cliente sem contato 7. Só as regras que alguém lê; as outras da `G05` entram quando alguém as
 * ler. Specs `2026-09-22-rotinas-periodicas-design.md` e `2026-09-23-regras-operacionais-design.md`.
 *
 * O teto de 365 dias não é arbitrário: prazo de alerta acima de um ano não é regra operacional, é
 * desligar o alerta — e isso é a `G04`.
 *
 * `atualizada_por` é nulo enquanto ninguém salvou a tela. Sem cascata: quem saiu da equipe
 * continua sendo quem alterou (o nome também fica no evento de auditoria).
 */
export const regraOperacional = pgTable(
	'regra_operacional',
	{
		id: smallint('id').primaryKey().default(1),
		leadSemContatoDias: integer('lead_sem_contato_dias').notNull().default(2),
		processoParadoDias: integer('processo_parado_dias').notNull().default(10),
		clienteSemContatoDias: integer('cliente_sem_contato_dias').notNull().default(7),
		atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
		atualizadaPor: uuid('atualizada_por').references(() => usuario.id),
	},
	t => [
		check('regra_operacional_linha_unica', sql`${t.id} = 1`),
		check(
			'regra_operacional_prazos_positivos',
			sql`${t.leadSemContatoDias} between 1 and 365 and ${t.processoParadoDias} between 1 and 365 and ${t.clienteSemContatoDias} between 1 and 365`,
		),
	],
).enableRLS()
```

- [ ] **Step 4: Gerar a migration**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun x drizzle-kit generate --config=drizzle.config.ts
```
Expected: cria `src/shared/db/drizzle/migrations/0019_<nome>.sql`. Abra o arquivo e confira que ele contém: `ADD COLUMN "lead_sem_contato_dias" integer DEFAULT 2 NOT NULL`, `ADD COLUMN "atualizada_por" uuid`, a FK para `usuario`, `DROP CONSTRAINT "regra_operacional_prazos_positivos"` e o `ADD CONSTRAINT` novo com `between 1 and 365`. Se o drizzle-kit não gerar o DROP/ADD do check, acrescente à mão no fim do arquivo:

```sql
ALTER TABLE "regra_operacional" DROP CONSTRAINT "regra_operacional_prazos_positivos";--> statement-breakpoint
ALTER TABLE "regra_operacional" ADD CONSTRAINT "regra_operacional_prazos_positivos" CHECK ("regra_operacional"."lead_sem_contato_dias" between 1 and 365 and "regra_operacional"."processo_parado_dias" between 1 and 365 and "regra_operacional"."cliente_sem_contato_dias" between 1 and 365);
```

- [ ] **Step 5: Aplicar no schema da nuvem e rodar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local scripts/migrar-no-schema.ts && bun --env-file=.env.test.local test src/shared/db/drizzle/schema/rotinas.constraints.test.ts src/rotina/usecases/Rotinas.test.ts
```
Expected: os testes de `regra_operacional` e das rotinas PASS (o do `pg_cron`, se falhou no Step 2, continua como antes).

- [ ] **Step 6: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/api/src/shared/db/drizzle/schema/regraOperacional.ts packages/api/src/shared/db/drizzle/schema/rotinas.constraints.test.ts && git add packages/api/src/shared/db/drizzle && git commit -m "feat(regra): add the lead contact deadline and who changed the rules"
```

---

### Task 2: Entidade `RegraOperacional` e erros

**Files:**
- Create: `packages/api/src/regra/errors/index.ts`
- Create: `packages/api/src/regra/entities/RegraOperacional.ts`
- Create: `packages/api/src/regra/entities/RegraOperacional.test.ts`
- Create: `packages/api/src/regra/entities/index.ts`

- [ ] **Step 1: Erros**

`packages/api/src/regra/errors/index.ts`:

```ts
/** O que a própria regra recusa, sem consultar nada. */
export type DomainErrors = 'REGRA_FORA_DO_INTERVALO' | 'REGRAS_SEM_MUDANCA'

/**
 * O que só se descobre no banco: outro administrador salvou entre a leitura e o Salvar. Sem isto
 * o segundo Salvar desfaria o primeiro sem que ninguém visse.
 */
export type ApplicationErrors = 'REGRAS_ALTERADAS_POR_OUTRO'
```

- [ ] **Step 2: Teste da entidade (falhando)**

`packages/api/src/regra/entities/RegraOperacional.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { PRAZOS_PADRAO, RegraOperacional } from './RegraOperacional'

const ADMIN = '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59'
const EM = new Date('2026-09-23T14:10:00-03:00')

describe('RegraOperacional', () => {
	it('nasce com os padrões do pen e sem autor', () => {
		const regra = RegraOperacional.padrao()
		expect(regra.prazos).toEqual({ leadSemContatoDias: 2, processoParadoDias: 10, clienteSemContatoDias: 7 })
		expect(regra.atualizadaEm).toBeNull()
		expect(regra.atualizadaPor).toBeNull()
	})

	it('alterar devolve antes e depois só dos campos que mudaram, e carimba quem e quando', () => {
		const regra = RegraOperacional.padrao()
		const mudanca = regra.alterar({ ...PRAZOS_PADRAO, processoParadoDias: 14 }, ADMIN, EM)
		expect(mudanca).toEqual({ antes: { processoParadoDias: 10 }, depois: { processoParadoDias: 14 } })
		expect(regra.prazos.processoParadoDias).toBe(14)
		expect(regra.atualizadaPor).toBe(ADMIN)
		expect(regra.atualizadaEm).toEqual(EM)
	})

	it('sem mudança recusa com REGRAS_SEM_MUDANCA e não toca em nada', () => {
		const regra = RegraOperacional.padrao()
		const { error } = tryCatch(() => regra.alterar({ ...PRAZOS_PADRAO }, ADMIN, EM))
		expect((error as BaseError).code).toBe('REGRAS_SEM_MUDANCA')
		expect(regra.atualizadaEm).toBeNull()
	})

	it('aceita 1 e 365; recusa 0, 366 e fração, dizendo o campo', () => {
		for (const valor of [1, 365]) {
			const regra = RegraOperacional.padrao()
			expect(() => regra.alterar({ ...PRAZOS_PADRAO, leadSemContatoDias: valor }, ADMIN, EM)).not.toThrow()
		}
		for (const valor of [0, 366, 2.5]) {
			const regra = RegraOperacional.padrao()
			const { error } = tryCatch(() => regra.alterar({ ...PRAZOS_PADRAO, clienteSemContatoDias: valor }, ADMIN, EM))
			expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
			expect((error as BaseError).details).toEqual({ campo: 'clienteSemContatoDias', valor })
			expect(regra.prazos).toEqual(PRAZOS_PADRAO)
		}
	})
})
```

Confira antes que `tryCatch` (síncrono) existe em `@shared/utils/TryCatch`: `grep -n "export function tryCatch\b\|export const tryCatch\b" packages/api/src/shared/utils/TryCatch.ts`. Se só existir `tryCatchAsync`, use `const { error } = await tryCatchAsync(async () => regra.alterar(...))` e marque os `it` como `async`.

- [ ] **Step 3: Rodar e ver falhar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun test src/regra/entities/RegraOperacional.test.ts
```
Expected: FAIL — `Cannot find module './RegraOperacional'`. (Este teste não toca banco; não precisa do env.)

- [ ] **Step 4: Implementar**

`packages/api/src/regra/entities/RegraOperacional.ts`:

```ts
import { BaseError } from '@shared/types/BaseError'
import type { DomainErrors } from '../errors'

/** Os prazos da `G05` que alguma regra lê — os únicos editáveis. */
export interface Prazos {
	leadSemContatoDias: number
	processoParadoDias: number
	clienteSemContatoDias: number
}

export const CAMPOS_DOS_PRAZOS = ['leadSemContatoDias', 'processoParadoDias', 'clienteSemContatoDias'] as const

/** Os padrões da tela `G05` no pen, que valem enquanto ninguém salvou a tela. */
export const PRAZOS_PADRAO: Prazos = { leadSemContatoDias: 2, processoParadoDias: 10, clienteSemContatoDias: 7 }

/** O mesmo intervalo do `CHECK` da migration 0019. */
export const PRAZO_MINIMO_DIAS = 1
export const PRAZO_MAXIMO_DIAS = 365

/**
 * `evento_auditoria.entidade_id` é `uuid not null`, e a linha única da tabela tem `id = 1`
 * (smallint). Trocar o id por uuid mexeria na migration 0017 e no `CHECK` da linha única para
 * ganhar nada — então o evento aponta para este uuid fixo, que só existe para isso.
 */
export const REGRA_OPERACIONAL_ID = '00000000-0000-4000-8000-000000000001'

export interface Mudanca {
	antes: Partial<Prazos>
	depois: Partial<Prazos>
}

interface Props {
	prazos: Prazos
	atualizadaEm: Date | null
	atualizadaPor: string | null
}

/**
 * A regra da imobiliária inteira. Só valida e diz o que mudou; quem decide se o Salvar chegou
 * atrasado (outro administrador salvou no meio) é o usecase, que é quem enxerga o banco.
 */
export class RegraOperacional {
	private constructor(private props: Props) {}

	static padrao(): RegraOperacional {
		return new RegraOperacional({ prazos: { ...PRAZOS_PADRAO }, atualizadaEm: null, atualizadaPor: null })
	}

	static restaurar(props: Props): RegraOperacional {
		return new RegraOperacional({ ...props, prazos: { ...props.prazos } })
	}

	get prazos(): Prazos {
		return { ...this.props.prazos }
	}

	get atualizadaEm(): Date | null {
		return this.props.atualizadaEm
	}

	get atualizadaPor(): string | null {
		return this.props.atualizadaPor
	}

	/**
	 * Troca os prazos e devolve só o que mudou, no formato do evento de auditoria. Salvar sem
	 * mudança é recusado: o `Handler` de um usecase que `registra` não termina sem evento, e evento
	 * de "mudou nada" é ruído na A12.
	 */
	alterar(novos: Prazos, por: string, em: Date): Mudanca {
		for (const campo of CAMPOS_DOS_PRAZOS) {
			const valor = novos[campo]
			if (!Number.isInteger(valor) || valor < PRAZO_MINIMO_DIAS || valor > PRAZO_MAXIMO_DIAS) {
				throw new BaseError<DomainErrors>('REGRA_FORA_DO_INTERVALO', { campo, valor })
			}
		}

		const antes: Partial<Prazos> = {}
		const depois: Partial<Prazos> = {}
		for (const campo of CAMPOS_DOS_PRAZOS) {
			if (novos[campo] !== this.props.prazos[campo]) {
				antes[campo] = this.props.prazos[campo]
				depois[campo] = novos[campo]
			}
		}
		if (Object.keys(depois).length === 0) throw new BaseError<DomainErrors>('REGRAS_SEM_MUDANCA')

		this.props = { prazos: { ...novos }, atualizadaEm: em, atualizadaPor: por }
		return { antes, depois }
	}
}
```

`packages/api/src/regra/entities/index.ts`:

```ts
export * from './RegraOperacional'
```

- [ ] **Step 5: Rodar e ver passar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun test src/regra/entities/RegraOperacional.test.ts
```
Expected: PASS, 4 testes.

- [ ] **Step 6: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/api/src/regra && git add packages/api/src/regra && git commit -m "feat(regra): add the RegraOperacional entity"
```

---

### Task 3: Repositório se muda para `regra/`

**Files:**
- Create: `packages/api/src/regra/repositories/RegrasOperacionais.ts`
- Create: `packages/api/src/regra/repositories/index.ts`
- Delete: `packages/api/src/rotina/repositories/RegrasOperacionais.ts`
- Modify: `packages/api/src/rotina/repositories/index.ts`
- Modify: `packages/api/src/rotina/registry.ts`
- Modify: `packages/api/src/rotina/usecases/RodarRotinaDiaria.ts:4`

- [ ] **Step 1: Criar o repositório em `regra/`**

`packages/api/src/regra/repositories/RegrasOperacionais.ts`:

```ts
import { db } from '@shared/db/drizzle'
import { regraOperacional, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { PRAZOS_PADRAO, type Prazos, RegraOperacional } from '../entities'

export type { Prazos } from '../entities'
export { PRAZOS_PADRAO } from '../entities'

type Executor = Transaction | typeof db

/**
 * Os prazos vigentes, sem container: as leituras do Hub (A02, B01) são funções e métodos que não
 * recebem injeção, e o prazo de contato precisa ser o mesmo nas duas e na tela. Sem linha, os
 * padrões do pen.
 */
export async function prazosVigentes(executor: Executor = db): Promise<Prazos> {
	const [linha] = await executor
		.select({
			leadSemContatoDias: regraOperacional.leadSemContatoDias,
			processoParadoDias: regraOperacional.processoParadoDias,
			clienteSemContatoDias: regraOperacional.clienteSemContatoDias,
		})
		.from(regraOperacional)
	return linha ?? PRAZOS_PADRAO
}

/** A regra com o nome de quem alterou por último — o "Alterado por …" da tela. */
export interface RegraLida {
	regra: RegraOperacional
	atualizadaPorNome: string | null
}

/** Os prazos da `G05`. As rotinas leem `prazos()`; a tela lê `buscar()` e grava `salvar()`. */
export abstract class RegrasOperacionais {
	abstract prazos(tx?: Transaction): Promise<Prazos>
	/** A linha como está, ou os padrões sem autor. Com `travar`, `for update` na transação. */
	abstract buscar(tx?: Transaction, travar?: boolean): Promise<RegraLida>
	/**
	 * Grava a linha `id = 1`. Na primeira vez (`criar`), insere com `on conflict do nothing` e
	 * devolve `false` se outro administrador inseriu antes — `for update` não trava linha que não
	 * existe.
	 */
	abstract salvar(regra: RegraOperacional, criar: boolean, tx: Transaction): Promise<boolean>
}

@injectable()
export class DrizzleRegrasOperacionais extends RegrasOperacionais {
	prazos(tx?: Transaction): Promise<Prazos> {
		return prazosVigentes(tx ?? db)
	}

	async buscar(tx?: Transaction, travar = false): Promise<RegraLida> {
		const consulta = (tx ?? db)
			.select({
				leadSemContatoDias: regraOperacional.leadSemContatoDias,
				processoParadoDias: regraOperacional.processoParadoDias,
				clienteSemContatoDias: regraOperacional.clienteSemContatoDias,
				atualizadaEm: regraOperacional.atualizadaEm,
				atualizadaPor: regraOperacional.atualizadaPor,
				atualizadaPorNome: usuario.nome,
			})
			.from(regraOperacional)
			.leftJoin(usuario, eq(usuario.id, regraOperacional.atualizadaPor))
		const [linha] = await (travar ? consulta.for('update', { of: regraOperacional }) : consulta)
		if (!linha) return { regra: RegraOperacional.padrao(), atualizadaPorNome: null }
		const { atualizadaPorNome, atualizadaEm, atualizadaPor, ...prazos } = linha
		return {
			regra: RegraOperacional.restaurar({ prazos, atualizadaEm, atualizadaPor }),
			atualizadaPorNome,
		}
	}

	async salvar(regra: RegraOperacional, criar: boolean, tx: Transaction): Promise<boolean> {
		const valores = {
			...regra.prazos,
			atualizadaEm: regra.atualizadaEm ?? new Date(),
			atualizadaPor: regra.atualizadaPor,
		}
		if (criar) {
			const inseridas = await tx
				.insert(regraOperacional)
				.values({ id: 1, ...valores })
				.onConflictDoNothing({ target: regraOperacional.id })
				.returning({ id: regraOperacional.id })
			return inseridas.length === 1
		}
		await tx.update(regraOperacional).set(valores).where(eq(regraOperacional.id, sql`1`))
		return true
	}
}
```

`packages/api/src/regra/repositories/index.ts`:

```ts
export * from './RegrasOperacionais'
```

- [ ] **Step 2: Apagar o antigo e apontar a rotina para o novo**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && git rm -q src/rotina/repositories/RegrasOperacionais.ts && cat src/rotina/repositories/index.ts
```

Deixe `src/rotina/repositories/index.ts` só com a linha do `Candidatos` (remova `export * from './RegrasOperacionais'`).

Em `src/rotina/registry.ts`, troque a linha de import de repositórios por:

```ts
import { DrizzleRegrasOperacionais, RegrasOperacionais } from '@regra/repositories'
import { Candidatos, DrizzleCandidatos } from './repositories'
```

Em `src/rotina/usecases/RodarRotinaDiaria.ts`, troque

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Candidatos, RegrasOperacionais } from '@rotina/repositories'
```

por

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Candidatos } from '@rotina/repositories'
```

Procure outros usos: `grep -rn "rotina/repositories.*Regras\|PRAZOS_PADRAO" packages/api/src packages/api/tests`. Aponte qualquer resto para `@regra/repositories`.

- [ ] **Step 3: Tipos e rotinas**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun x tsc -p tsconfig.json --noEmit && bun --env-file=.env.test.local test src/rotina
```
Expected: `tsc` sem erro; testes da rotina PASS (é o teste 4 da spec: mesmo comportamento, só o import mudou).

- [ ] **Step 4: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/api/src/regra packages/api/src/rotina && git add -A packages/api/src/regra packages/api/src/rotina && git commit -m "refactor(regra): move the operational rules repository out of rotina"
```

Depois do `--write`, confira com `git diff HEAD~1 -- packages/api/src/rotina/usecases/RodarRotinaDiaria.ts` que os imports de `RegrasOperacionais` e `Candidatos` continuam **sem** `type`.

---

### Task 4: Usecases `VerRegrasOperacionais` e `EditarRegrasOperacionais`

**Files:**
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Create: `packages/api/src/regra/usecases/VerRegrasOperacionais.ts`
- Create: `packages/api/src/regra/usecases/EditarRegrasOperacionais.ts`
- Create: `packages/api/src/regra/usecases/index.ts`
- Create: `packages/api/src/regra/registry.ts`
- Test: `packages/api/src/regra/usecases/RegrasOperacionais.test.ts`

- [ ] **Step 1: Formato da ação na auditoria**

Em `shared/auditoria/acoes.ts`, dentro de `DADOS_POR_ACAO`, depois de `editar_preferencias_de_notificacao`, acrescentar:

```ts
	// regras operacionais (G05) — só os prazos que mudaram, antes e depois
	editar_regras_operacionais: z.object({
		antes: z.record(z.string(), z.number()),
		depois: z.record(z.string(), z.number()),
	}),
```

- [ ] **Step 2: Registry (para os testes resolverem os usecases)**

`packages/api/src/regra/registry.ts`:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleRegrasOperacionais, RegrasOperacionais } from './repositories'
import { EditarRegrasOperacionais, VerRegrasOperacionais } from './usecases'

/** Drizzle nos três modos, como `rotina/registry.ts`: a regra só existe no Postgres. */
const instancias: InstanceRegistry['mock'] = [
	{ token: RegrasOperacionais, instance: DrizzleRegrasOperacionais },
	{ token: VerRegrasOperacionais, instance: VerRegrasOperacionais },
	{ token: EditarRegrasOperacionais, instance: EditarRegrasOperacionais },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
```

- [ ] **Step 3: Testes dos usecases (falhando)**

`packages/api/src/regra/usecases/RegrasOperacionais.test.ts`:

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@regra/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { REGRA_OPERACIONAL_ID } from '../entities'
import { EditarRegrasOperacionais } from './EditarRegrasOperacionais'
import { VerRegrasOperacionais } from './VerRegrasOperacionais'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
const PADRAO = { leadSemContatoDias: 2, processoParadoDias: 10, clienteSemContatoDias: 7 }

describe('regra · G05 regras operacionais', () => {
	let bed: TestBed
	const ver = (ctx: object = admin) => bed.resolve<VerRegrasOperacionais>(VerRegrasOperacionais).execute({}, ctx)
	const editar = (input: object, ctx: object = admin) =>
		bed.resolve<EditarRegrasOperacionais>(EditarRegrasOperacionais).execute(input, ctx)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	describe('VerRegrasOperacionais', () => {
		it('sem linha, devolve os padrões do pen, sem autor, e os fixos das constantes em uso', async () => {
			const lida = await ver()
			expect(lida.prazos).toEqual(PADRAO)
			expect(lida.atualizadaEm).toBeNull()
			expect(lida.atualizadaPor).toBeNull()
			expect(lida.fixos).toEqual({ prazoExigenciaDias: 5, acessoAposFimDias: 30, tamanhoMaximoMb: 10 })
			expect(lida.distribuicao).toEqual({
				correspondenteAutomatico: true,
				corretorTrocaCorrespondente: false,
				leadSemCodigoNaFila: true,
				corretorLiberaLead: true,
			})
		})

		it('só o administrador geral lê', async () => {
			for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.ADMIN_IMOVEIS]) {
				const { error } = await tryCatchAsync(() =>
					ver({ usuario: { id: CORRETOR_ID, email: 'x@dw.com', papel } }),
				)
				expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
			}
		})
	})

	describe('EditarRegrasOperacionais', () => {
		it('o primeiro Salvar cria a linha e audita antes/depois só do que mudou', async () => {
			const salvo = await editar({ ...PADRAO, processoParadoDias: 14, atualizadaEm: null })

			expect(salvo.prazos).toEqual({ ...PADRAO, processoParadoDias: 14 })
			expect(salvo.atualizadaPor).not.toBeNull()
			const [linha] = await db.select().from(regraOperacional)
			expect(linha).toMatchObject({ processoParadoDias: 14, atualizadaPor: ADMIN_ID })

			const eventos = await eventosDe('editar_regras_operacionais')
			expect(eventos).toHaveLength(1)
			expect(eventos[0]).toMatchObject({
				entidade: 'regra_operacional',
				entidadeId: REGRA_OPERACIONAL_ID,
				clienteId: null,
				autorTipo: 'USUARIO',
				dados: { antes: { processoParadoDias: 10 }, depois: { processoParadoDias: 14 } },
			})
		})

		it('o segundo Salvar, com a atualizadaEm lida, altera de novo', async () => {
			const primeiro = await editar({ ...PADRAO, leadSemContatoDias: 3, atualizadaEm: null })
			const segundo = await editar({ ...primeiro.prazos, clienteSemContatoDias: 9, atualizadaEm: primeiro.atualizadaEm })
			expect(segundo.prazos).toEqual({ leadSemContatoDias: 3, processoParadoDias: 10, clienteSemContatoDias: 9 })
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(2)
		})

		it('sem mudança, REGRAS_SEM_MUDANCA: não grava nem audita', async () => {
			const { error } = await tryCatchAsync(() => editar({ ...PADRAO, atualizadaEm: null }))
			expect((error as BaseError).code).toBe('REGRAS_SEM_MUDANCA')
			expect(await db.select().from(regraOperacional)).toHaveLength(0)
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(0)
		})

		it('atualizadaEm defasada: REGRAS_ALTERADAS_POR_OUTRO, e nada muda', async () => {
			const primeiro = await editar({ ...PADRAO, processoParadoDias: 12, atualizadaEm: null })
			await editar({ ...primeiro.prazos, processoParadoDias: 15, atualizadaEm: primeiro.atualizadaEm })

			const { error } = await tryCatchAsync(() =>
				editar({ ...primeiro.prazos, clienteSemContatoDias: 4, atualizadaEm: primeiro.atualizadaEm }),
			)
			expect((error as BaseError).code).toBe('REGRAS_ALTERADAS_POR_OUTRO')
			const [linha] = await db.select().from(regraOperacional)
			expect(linha).toMatchObject({ processoParadoDias: 15, clienteSemContatoDias: 7 })
		})

		it('dois primeiros Salvar ao mesmo tempo: um grava, o outro recebe REGRAS_ALTERADAS_POR_OUTRO', async () => {
			const resultados = await Promise.allSettled([
				editar({ ...PADRAO, processoParadoDias: 11, atualizadaEm: null }),
				editar({ ...PADRAO, processoParadoDias: 13, atualizadaEm: null }),
			])
			const recusados = resultados.filter(r => r.status === 'rejected') as PromiseRejectedResult[]
			expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
			expect(recusados.map(r => (r.reason as BaseError).code)).toEqual(['REGRAS_ALTERADAS_POR_OUTRO'])
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(1)
		})

		it('fora de 1 a 365: REGRA_FORA_DO_INTERVALO', async () => {
			const { error } = await tryCatchAsync(() => editar({ ...PADRAO, leadSemContatoDias: 0, atualizadaEm: null }))
			expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
		})

		it('só o administrador geral edita', async () => {
			for (const [id, papel] of [
				[CORRETOR_ID, Papel.CORRETOR],
				[CORRESPONDENTE_ID, Papel.CORRESPONDENTE],
				[ADMIN_ID, Papel.ADMIN_IMOVEIS],
			] as const) {
				const { error } = await tryCatchAsync(() =>
					editar({ ...PADRAO, processoParadoDias: 20, atualizadaEm: null }, { usuario: { id, email: 'x@dw.com', papel } }),
				)
				expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
			}
		})
	})
})
```

- [ ] **Step 4: Rodar e ver falhar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/regra/usecases
```
Expected: FAIL — módulos `./EditarRegrasOperacionais` e `./VerRegrasOperacionais` não existem.

- [ ] **Step 5: `VerRegrasOperacionais`**

`packages/api/src/regra/usecases/VerRegrasOperacionais.ts`:

```ts
import { DIAS_DE_ACESSO_APOS_ENCERRAMENTO } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
import { Papel } from '@shared/auth/Papel'
import { TAMANHO_MAXIMO_DOCUMENTO } from '@shared/storage/LimitesDocumento'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { type RegraOperacional, PRAZO_MAXIMO_DIAS, PRAZO_MINIMO_DIAS } from '../entities'

/**
 * O prazo de exigência da `G05`. **Nenhuma regra o usa** — está aqui só para a tela mostrar o
 * valor do pen como fixo, até alguém decidir que ele vira alerta (spec, "Fora de escopo").
 */
const PRAZO_EXIGENCIA_DIAS_DO_PEN = 5

const prazo = z.number().int().min(PRAZO_MINIMO_DIAS).max(PRAZO_MAXIMO_DIAS)

export const PrazosSchema = z.object({
	leadSemContatoDias: prazo,
	processoParadoDias: prazo,
	clienteSemContatoDias: prazo,
})

export const RegrasOperacionaisSchema = z.object({
	/** Editáveis: alguma regra lê cada um. */
	prazos: PrazosSchema,
	/** Bloqueados na tela, com o valor que o sistema usa hoje (spec, "O que cada valor da G05 vira"). */
	fixos: z.object({
		prazoExigenciaDias: z.number(),
		acessoAposFimDias: z.number(),
		tamanhoMaximoMb: z.number(),
	}),
	/** Os interruptores da `G05`, no estado em que o sistema de fato se comporta. */
	distribuicao: z.object({
		correspondenteAutomatico: z.boolean(),
		corretorTrocaCorrespondente: z.boolean(),
		leadSemCodigoNaFila: z.boolean(),
		corretorLiberaLead: z.boolean(),
	}),
	atualizadaEm: z.date().nullable(),
	/** O nome de quem salvou por último; nulo antes do primeiro Salvar. */
	atualizadaPor: z.string().nullable(),
})

export type RegrasOperacionaisLidas = z.infer<typeof RegrasOperacionaisSchema>

export function paraTela(regra: RegraOperacional, atualizadaPorNome: string | null): RegrasOperacionaisLidas {
	return {
		prazos: regra.prazos,
		fixos: {
			prazoExigenciaDias: PRAZO_EXIGENCIA_DIAS_DO_PEN,
			acessoAposFimDias: DIAS_DE_ACESSO_APOS_ENCERRAMENTO,
			tamanhoMaximoMb: TAMANHO_MAXIMO_DOCUMENTO / (1024 * 1024),
		},
		distribuicao: {
			// `EscolherCorrespondente` sempre distribui para quem tem menos processos.
			correspondenteAutomatico: true,
			// Trocar é redistribuição, do administrador — o pen desenha ligado, o sistema não faz.
			corretorTrocaCorrespondente: false,
			// Como o pen mostra; a distribuição padrão é de outra task.
			leadSemCodigoNaFila: true,
			// `LiberarContinuacao` já deixa o corretor liberar, com motivo e auditoria.
			corretorLiberaLead: true,
		},
		atualizadaEm: regra.atualizadaEm,
		atualizadaPor: regra.atualizadaEm ? atualizadaPorNome : null,
	}
}

export const VerRegrasOperacionaisInputSchema = z.object({})

/** `G05` em leitura. Sem nada salvo, os padrões do pen. */
@injectable()
export class VerRegrasOperacionais extends Handler<
	typeof VerRegrasOperacionaisInputSchema,
	typeof RegrasOperacionaisSchema
> {
	readonly name = 'ver_regras_operacionais'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL]
	readonly inputSchema = VerRegrasOperacionaisInputSchema
	readonly outputSchema = RegrasOperacionaisSchema

	constructor(private readonly regras: RegrasOperacionais) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { regra, atualizadaPorNome } = await this.regras.buscar(ctx.tx)
		return paraTela(regra, atualizadaPorNome)
	}
}
```

Confira que `DIAS_DE_ACESSO_APOS_ENCERRAMENTO` é exportado por `@documento/objects` (`grep -n "export" packages/api/src/documento/objects/index.ts`); se não for pelo barril, importe de `@documento/objects/AcessoAoDocumento`.

- [ ] **Step 6: `EditarRegrasOperacionais`**

`packages/api/src/regra/usecases/EditarRegrasOperacionais.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { REGRA_OPERACIONAL_ID } from '../entities'
import type { ApplicationErrors } from '../errors'
import { PrazosSchema, paraTela, RegrasOperacionaisSchema } from './VerRegrasOperacionais'

export const EditarRegrasOperacionaisInputSchema = PrazosSchema.extend({
	/** A `atualizadaEm` que a tela leu; nula se leu os padrões. É o que detecta o Salvar atrasado. */
	atualizadaEm: z.coerce.date().nullable(),
})

/**
 * O "Salvar" da `G05`. Só o administrador geral, e cada mudança vai para a auditoria com o antes e
 * o depois dos prazos que mudaram. Vale daqui para frente: os prazos são limiares de detecção,
 * lidos a cada rodada — o que já foi sinalizado continua sinalizado.
 */
@injectable()
export class EditarRegrasOperacionais extends Handler<
	typeof EditarRegrasOperacionaisInputSchema,
	typeof RegrasOperacionaisSchema
> {
	readonly name = 'editar_regras_operacionais'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.ADMIN_GERAL]
	readonly inputSchema = EditarRegrasOperacionaisInputSchema
	readonly outputSchema = RegrasOperacionaisSchema

	constructor(private readonly regras: RegrasOperacionais) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { atualizadaEm: lida, ...novos } = input
		const usuario = ctx.usuario!

		return this.withTransaction(ctx, async tx => {
			const { regra } = await this.regras.buscar(tx, true)
			const criar = regra.atualizadaEm === null
			if ((regra.atualizadaEm?.getTime() ?? null) !== (lida?.getTime() ?? null)) {
				throw new BaseError<ApplicationErrors>('REGRAS_ALTERADAS_POR_OUTRO')
			}

			const mudanca = regra.alterar(novos, usuario.id, new Date())
			const gravou = await this.regras.salvar(regra, criar, tx)
			if (!gravou) throw new BaseError<ApplicationErrors>('REGRAS_ALTERADAS_POR_OUTRO')

			await this.auditar(tx, ctx, {
				entidade: 'regra_operacional',
				entidadeId: REGRA_OPERACIONAL_ID,
				clienteId: null,
				dados: mudanca,
			})
			const { atualizadaPorNome } = await this.regras.buscar(tx)
			return paraTela(regra, atualizadaPorNome)
		})
	}
}
```

`packages/api/src/regra/usecases/index.ts`:

```ts
export * from './EditarRegrasOperacionais'
export * from './VerRegrasOperacionais'
```

- [ ] **Step 7: Rodar e ver passar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/regra && bun x tsc -p tsconfig.json --noEmit
```
Expected: PASS (entidade + usecases); `tsc` sem erro. Se o teste de "dois primeiros Salvar" falhar com erro de unicidade em vez de `REGRAS_ALTERADAS_POR_OUTRO`, o `onConflictDoNothing` não está com `target: regraOperacional.id` — confira o Step 1 da Task 3.

Rode também o teste que varre `DADOS_POR_ACAO` atrás de campo sensível: `bun --env-file=.env.test.local test src/shared/auditoria`. Expected: PASS.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/api/src/regra packages/api/src/shared/auditoria/acoes.ts && git add packages/api/src/regra packages/api/src/shared/auditoria/acoes.ts && git commit -m "feat(regra): read and edit the operational rules, audited"
```

---

### Task 5: Rotas e registro no app

**Files:**
- Create: `packages/api/src/regra/handlers/internal.ts`
- Create: `packages/api/src/regra/handlers/index.ts`
- Create: `packages/api/src/regra/handlers/rotas.test.ts`
- Modify: `packages/api/src/index.ts`

- [ ] **Step 1: Teste de rota (falhando)**

`packages/api/src/regra/handlers/rotas.test.ts`:

```ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasInternas } from '@regra/handlers'
import { INSTANCE_REGISTRY } from '@regra/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas de regras operacionais', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	/** 401 prova que a rota existe e monta o usecase: ausente seria 404, dependência faltando 500. */
	it('as duas rotas existem e exigem sessão do Hub', async () => {
		for (const method of ['GET', 'PUT']) {
			const resposta = await app.request('/regras-operacionais', { method })
			expect({ method, status: resposta.status }).toEqual({ method, status: 401 })
		}
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/regra/handlers
```
Expected: FAIL — `@regra/handlers` não existe.

- [ ] **Step 3: Rotas**

`packages/api/src/regra/handlers/internal.ts`:

```ts
import { EditarRegrasOperacionais, VerRegrasOperacionais } from '@regra/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A tela `G05` do Hub. A permissão (só o administrador geral) mora no usecase, não aqui. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/regras-operacionais', VerRegrasOperacionais)
	rota.put('/regras-operacionais', EditarRegrasOperacionais, {
		erros: {
			REGRA_FORA_DO_INTERVALO: 422,
			REGRAS_SEM_MUDANCA: 422,
			REGRAS_ALTERADAS_POR_OUTRO: 409,
		},
	})
}
```

`packages/api/src/regra/handlers/index.ts`:

```ts
export * from './internal'
```

- [ ] **Step 4: Registrar no app**

Em `packages/api/src/index.ts`:
- junto dos imports, em ordem alfabética (depois de `@notificacao/registry`):

```ts
import { rotasInternas as regraInterno } from '@regra/handlers'
import { INSTANCE_REGISTRY as REGRA_REGISTRY } from '@regra/registry'
```

- depois de `registerAll(container, NOTIFICACAO_REGISTRY.real)`: `registerAll(container, REGRA_REGISTRY.real)`
- na lista do `createApp`, depois de `notificacaoInterno,`: `regraInterno,`

- [ ] **Step 5: Rodar e ver passar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/regra && bun x tsc -p tsconfig.json --noEmit
```
Expected: PASS; `tsc` limpo.

- [ ] **Step 6: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/api/src/regra packages/api/src/index.ts && git add packages/api/src/regra packages/api/src/index.ts && git commit -m "feat(regra): expose the operational rules to the Hub"
```

---

### Task 6: A02 e B01 leem o prazo de contato da tabela

**Files:**
- Modify: `packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts:59-60,283-320`
- Modify: `packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts:28-31,136-162`
- Test: `packages/api/src/hub/usecases/FilaDeLeads.test.ts`

- [ ] **Step 1: Teste (falhando)**

Em `FilaDeLeads.test.ts`, acrescentar os imports `import { db } from '@shared/db/drizzle'` e `import { regraOperacional } from '@shared/db/drizzle/schema'`, e o teste, depois do de indicadores:

```ts
	it('contato parado segue o prazo da G05: com 5 dias salvos, o lead parado há 4 ainda não conta', async () => {
		await db.insert(regraOperacional).values({ leadSemContatoDias: 5 })
		await lead('CONTATO_PENDENTE', diasAtras(4, AGORA))
		await lead('CONTATO_PENDENTE', diasAtras(6, AGORA))

		const { indicadores } = await ler()

		expect(indicadores.contatoPendente).toBe(2)
		expect(indicadores.contatoParado).toBe(1)
	})
```

- [ ] **Step 2: Rodar e ver falhar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/hub/usecases/FilaDeLeads.test.ts
```
Expected: FAIL no teste novo — `contatoParado` vem 2 (o prazo fixo de 2 dias conta os dois).

- [ ] **Step 3: A02 lê da tabela**

Em `DrizzleLeiturasDoHub.ts`:
- apagar as linhas

```ts
/** Aproximação declarada do prazo de contato do lead, que o domínio ainda não tem. */
const PRAZO_DE_CONTATO_MS = 2 * DIA_MS
```

- acrescentar o import `import { prazosVigentes } from '@regra/repositories'`
- no começo de `async filaDeLeads(agora: Date, estado?: EstadoNaFila)`, antes de montar as consultas:

```ts
		/** O prazo de contato da `G05` — o mesmo que a B01 usa (`leiturasDoCorretor`). */
		const { leadSemContatoDias } = await prazosVigentes()
```

- trocar `new Date(agora.getTime() - PRAZO_DE_CONTATO_MS)` por `new Date(agora.getTime() - leadSemContatoDias * DIA_MS)`.

Confira com `grep -n "PRAZO_DE_CONTATO_MS" packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts` que não sobrou uso.

- [ ] **Step 4: B01 lê da tabela**

Em `DrizzleLeiturasDoCorretor.ts`:
- apagar

```ts
/** O prazo de contato da `G05` enquanto ela não é editável — o mesmo que a A02 já assume. */
const PRAZO_DE_CONTATO_MS = 2 * DIA_MS
```

- acrescentar `import { prazosVigentes } from '@regra/repositories'`
- em `visaoGeralDoCorretor`, trocar `const vencido = new Date(agora.getTime() - PRAZO_DE_CONTATO_MS)` por:

```ts
	/** O prazo de contato da `G05` — o mesmo que a A02 usa. */
	const { leadSemContatoDias } = await prazosVigentes()
	const vencido = new Date(agora.getTime() - leadSemContatoDias * DIA_MS)
```

Confira com `grep -n "PRAZO_DE_CONTATO_MS" packages/api/src/hub` — nenhum resultado.

- [ ] **Step 5: Rodar e ver passar**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/hub/usecases/FilaDeLeads.test.ts src/hub/usecases/VisaoGeralCorretor.test.ts src/hub/usecases/VisaoGeralAdmin.test.ts && bun x tsc -p tsconfig.json --noEmit
```
Expected: PASS nos três (o de indicadores antigo continua com `contatoParado: 1`, porque sem linha vale 2 dias).

- [ ] **Step 6: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts packages/api/src/hub/usecases/FilaDeLeads.test.ts && git add packages/api/src/hub && git commit -m "feat(hub): read the lead contact deadline from the operational rules"
```

---

### Task 7: Tela `G05` apresentacional e story

**Files:**
- Create: `packages/site/components/hub/admin/RegrasOperacionais.tsx`
- Create: `packages/site/components/hub/admin/RegrasOperacionais.stories.tsx`
- Modify: `packages/site/components/hub/catalogo.css` (acrescentar no fim)
- Modify: `fidelity.config.json` (grupo `admin`)

As medidas saem do nó `RbIGx` (`bun fidelity:pen node RbIGx --depth 6`): cabeçalho com `Salvar` (`fsoOG`) à direita; colunas com gap 16, a direita com 420; painéis `$surface`, raio `$radius-card`, contorno `$border-soft`; linha com padding `13 20`, gap 14 (prazo) ou 12 (interruptor); caixa de valor 130×48, padding `0 14`, raio `$radius-ctrl`, contorno `$border`, número 15/700 e unidade 14 `$text-muted`; interruptor 52×30, raio 15, padding 3, bola 24; aviso `$warn-soft`, padding 16, gap 12, ícone `shield-alert` 20, texto 14 com `lineHeight 1.5`.

- [ ] **Step 1: Componente**

`packages/site/components/hub/admin/RegrasOperacionais.tsx`:

```tsx
import { Check, ShieldAlert } from 'lucide-react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

/** Os três prazos editáveis, com os nomes do `PUT /regras-operacionais`. */
export type CampoDoPrazo = 'leadSemContatoDias' | 'processoParadoDias' | 'clienteSemContatoDias'

export interface RegrasOperacionaisProps {
	iniciais: string
	/** O que está digitado em cada prazo editável (texto, para aceitar o campo vazio). */
	valores: Record<CampoDoPrazo, string>
	/** "Use de 1 a 365 dias." embaixo do prazo errado. */
	erros?: Partial<Record<CampoDoPrazo, string>>
	fixos: { prazoExigenciaDias: number; acessoAposFimDias: number; tamanhoMaximoMb: number }
	distribuicao: {
		correspondenteAutomatico: boolean
		corretorTrocaCorrespondente: boolean
		leadSemCodigoNaFila: boolean
		corretorLiberaLead: boolean
	}
	/** "Alterado por Gabriel Ferreira em 23/09 às 14:10"; ausente antes do primeiro Salvar. */
	alteradoPor?: string
	podeSalvar: boolean
	salvando?: boolean
	/** O resultado do último Salvar: sucesso, conflito ou falha, com o texto pronto. */
	retorno?: { tom: 'green' | 'danger'; texto: string }
	aoMudar?: (campo: CampoDoPrazo, valor: string) => void
	aoSalvar?: () => void
}

const LEGENDA_FIXO = 'fixo por enquanto'

function Prazo(props: {
	titulo: string
	detalhe: string
	valor: string
	unidade: string
	campo?: CampoDoPrazo
	erro?: string
	desabilitado?: boolean
	aoMudar?: (campo: CampoDoPrazo, valor: string) => void
}) {
	const editavel = props.campo !== undefined
	return (
		<div className="dwhub-regra" data-slot="regra">
			<span className="dwhub-linha-acao-copy">
				<strong>{props.titulo}</strong>
				<span>{props.erro ?? (editavel ? props.detalhe : `${props.detalhe} · ${LEGENDA_FIXO}`)}</span>
			</span>
			<label className="dwhub-regra-valor" data-erro={props.erro ? true : undefined} data-fixo={editavel ? undefined : true}>
				<input
					inputMode="numeric"
					aria-label={props.titulo}
					aria-invalid={props.erro ? true : undefined}
					value={props.valor}
					readOnly={!editavel}
					disabled={!editavel || props.desabilitado}
					onChange={e => props.campo && props.aoMudar?.(props.campo, e.target.value.replace(/\D/g, ''))}
				/>
				<span>{props.unidade}</span>
			</label>
		</div>
	)
}

function InterruptorFixo({ titulo, detalhe, ligado }: { titulo: string; detalhe: string; ligado: boolean }) {
	return (
		<div className="dwhub-regra" data-interruptor>
			<span className="dwhub-linha-acao-copy">
				<strong>{titulo}</strong>
				<span>{`${detalhe} · ${LEGENDA_FIXO}`}</span>
			</span>
			<input type="checkbox" role="switch" className="dwhub-interruptor" data-tamanho="g05" checked={ligado} disabled readOnly aria-label={titulo} />
		</div>
	)
}

/** G05 · Configurações gerais e regras operacionais (RbIGx). */
export function RegrasOperacionais(props: RegrasOperacionaisProps) {
	const dias = (n: number) => String(n)
	return (
		<TelaHub navbar={{ iniciais: props.iniciais, acao: { rotulo: 'Nova ação', icone: Check } }}>
			<Cabecalho
				titulo="Regras operacionais"
				subtitulo={
					props.alteradoPor
						? `Vale para toda a imobiliária. Só o administrador geral edita, e cada mudança vai para a auditoria. ${props.alteradoPor}.`
						: 'Vale para toda a imobiliária. Só o administrador geral edita, e cada mudança vai para a auditoria.'
				}
			>
				<Botao variante="primario" icone={Check} aoClicar={props.aoSalvar} desabilitado={!props.podeSalvar || props.salvando}>
					{props.salvando ? 'Salvando…' : 'Salvar'}
				</Botao>
			</Cabecalho>
			{props.retorno ? (
				<Nota tom={props.retorno.tom} icone={props.retorno.tom === 'green' ? Check : ShieldAlert}>
					{props.retorno.texto}
				</Nota>
			) : null}
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="Distribuição" subtitulo="Como leads e processos são repartidos">
							<InterruptorFixo titulo="Correspondente automático" detalhe="Vai para quem tem menos processos ativos; empate é aleatório" ligado={props.distribuicao.correspondenteAutomatico} />
							<InterruptorFixo titulo="Corretor pode trocar correspondente" detalhe="Sem passar pelo administrador" ligado={props.distribuicao.corretorTrocaCorrespondente} />
							<InterruptorFixo titulo="Lead sem código vai para a fila" detalhe="Sem código de corretor no link, entra na distribuição padrão" ligado={props.distribuicao.leadSemCodigoNaFila} />
							<InterruptorFixo titulo="Corretor libera lead bloqueado" detalhe="Sem aprovação, com motivo obrigatório e auditoria" ligado={props.distribuicao.corretorLiberaLead} />
						</Painel>
						<p className="dwhub-aviso" data-g05 role="note">
							<ShieldAlert size={20} />
							<span>Mudar prazo não mexe no que já está em andamento: vale para o que acontecer daqui pra frente.</span>
						</p>
					</>
				}
			>
				<Painel titulo="Prazos que disparam alerta" subtitulo="Quando o sistema considera que algo travou">
					<Prazo titulo="Lead sem contato" detalhe="Depois disso ele aparece na fila de recuperação" unidade="dias" campo="leadSemContatoDias" valor={props.valores.leadSemContatoDias} erro={props.erros?.leadSemContatoDias} desabilitado={props.salvando} aoMudar={props.aoMudar} />
					<Prazo titulo="Processo parado na Caixa" detalhe="Sem retorno registrado desde o último evento" unidade="dias" campo="processoParadoDias" valor={props.valores.processoParadoDias} erro={props.erros?.processoParadoDias} desabilitado={props.salvando} aoMudar={props.aoMudar} />
					<Prazo titulo="Cliente sem contato" detalhe="Sem registro de contato do corretor" unidade="dias" campo="clienteSemContatoDias" valor={props.valores.clienteSemContatoDias} erro={props.erros?.clienteSemContatoDias} desabilitado={props.salvando} aoMudar={props.aoMudar} />
					<Prazo titulo="Prazo para responder exigência" detalhe="Contado a partir do retorno da Caixa" unidade="dias" valor={dias(props.fixos.prazoExigenciaDias)} />
				</Painel>
				<Painel titulo="Documentos" subtitulo="Quem alcança o quê, e por quanto tempo">
					<Prazo titulo="Acesso do corretor após o fim" detalhe="Contado do encerramento da negociação" unidade="dias" valor={dias(props.fixos.acessoAposFimDias)} />
					<Prazo titulo="Tamanho máximo por arquivo" detalhe="PDF, JPG ou PNG" unidade="MB" valor={dias(props.fixos.tamanhoMaximoMb)} />
				</Painel>
			</Colunas>
		</TelaHub>
	)
}
```

- [ ] **Step 2: CSS**

Acrescentar no fim de `packages/site/components/hub/catalogo.css`:

```css
/* G05 · Regras operacionais (RbIGx): linha de prazo e de interruptor, padding 13 20 */
.dwhub-regra {
	display: flex;
	gap: 14px;
	align-items: center;
	padding: 13px 20px;
}

.dwhub-regra[data-interruptor] {
	gap: 12px;
}

/* G05 · Valor: 130×48, padding 0 14, raio ctrl, contorno border; número 15/700, unidade 14 muted */
.dwhub-regra-valor {
	display: flex;
	flex-shrink: 0;
	gap: 8px;
	align-items: center;
	justify-content: space-between;
	width: 130px;
	height: 48px;
	padding: 0 14px;
	background: var(--surface);
	border: 1px solid var(--border);
	border-radius: var(--radius-ctrl);
}

.dwhub-regra-valor input {
	width: 100%;
	min-width: 0;
	padding: 0;
	color: var(--text-primary);
	font: inherit;
	font-size: 15px;
	font-weight: 700;
	background: transparent;
	border: 0;
	outline: none;
}

.dwhub-regra-valor span {
	color: var(--text-muted);
	font-size: 14px;
}

.dwhub-regra-valor:focus-within {
	border-color: var(--navy);
}

.dwhub-regra-valor[data-erro] {
	border-color: var(--danger);
}

.dwhub-regra-valor[data-fixo] input {
	cursor: not-allowed;
}

/* G05 · Interruptor: 52×30, raio 15, bola 24 — maior que o da C06 (48×28) */
.dwhub-interruptor[data-tamanho='g05'] {
	width: 52px;
	height: 30px;
	border-radius: 15px;
	background: var(--border) radial-gradient(circle 12px at 15px 50%, var(--surface) 11.5px, transparent 12px);
	cursor: not-allowed;
}

.dwhub-interruptor[data-tamanho='g05']:checked {
	background: var(--green) radial-gradient(circle 12px at 37px 50%, var(--surface) 11.5px, transparent 12px);
}

/* G05 · Aviso: padding 16, gap 12, raio card, texto 14 com 1.5 */
.dwhub-aviso[data-g05] {
	gap: 12px;
	padding: 16px;
	border-radius: var(--radius-card);
	line-height: 1.5;
}
```

Antes de salvar, confira que os tokens usados existem: `grep -n "\-\-navy:\|--danger:\|--radius-card:\|--green:\|--border:" packages/site/app/dwhub/tokens.css`. Se algum faltar, use o que o pen usa para aquele papel — nunca um valor solto.

- [ ] **Step 3: Story**

`packages/site/components/hub/admin/RegrasOperacionais.stories.tsx`:

```tsx
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { RegrasOperacionais } from './RegrasOperacionais'

const meta: Meta<typeof RegrasOperacionais> = {
	title: 'Hub/Admin/G05 Regras operacionais',
	component: RegrasOperacionais,
	parameters: { layout: 'fullscreen' },
	args: {
		iniciais: 'GF',
		valores: { leadSemContatoDias: '2', processoParadoDias: '10', clienteSemContatoDias: '7' },
		fixos: { prazoExigenciaDias: 5, acessoAposFimDias: 30, tamanhoMaximoMb: 10 },
		distribuicao: {
			correspondenteAutomatico: true,
			corretorTrocaCorrespondente: false,
			leadSemCodigoNaFila: true,
			corretorLiberaLead: true,
		},
		podeSalvar: false,
	},
}
export default meta

type Story = StoryObj<typeof RegrasOperacionais>

export const G05: Story = {
	name: 'G05 · Regras operacionais',
	parameters: { fidelity: { pen: 'RbIGx', kind: 'screens' } },
}

export const G05Conflito: Story = {
	name: 'G05 · Alterada por outro administrador',
	args: {
		valores: { leadSemContatoDias: '2', processoParadoDias: '12', clienteSemContatoDias: '7' },
		podeSalvar: true,
		retorno: { tom: 'danger', texto: 'Gabriel Ferreira alterou as regras às 14:10. Confira e salve de novo.' },
	},
}
```

- [ ] **Step 4: Régua no grupo admin**

Em `fidelity.config.json`, no fim da lista do grupo `"admin"`, acrescentar:

```json
			{
				"node": "RbIGx",
				"label": "G05 · Regras operacionais"
			}
```

- [ ] **Step 5: Exportar o alvo e medir**

Pré-condição: o app Pen aberto com `design/dw-hub.pen` **deste worktree**. Se não estiver aberto, pare e peça ao usuário para abrir.

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun fidelity:pen export RbIGx && bun fidelity --pen RbIGx
```
Expected: sai com código 0. As divergências esperadas e declaradas são: a legenda "fixo por enquanto" nos detalhes dos itens bloqueados e o interruptor "Corretor pode trocar correspondente" desligado (spec, "Divergência declarada"). Qualquer outra diferença se corrige com token, nunca com valor arbitrário; se a régua reprovar só pelas duas declaradas, registre-as na allowlist da régua (`scripts/fidelity/allowlists.ts`) com o motivo, no formato das entradas que já existem lá.

- [ ] **Step 6: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --write packages/site/components/hub/admin/RegrasOperacionais.tsx packages/site/components/hub/admin/RegrasOperacionais.stories.tsx packages/site/components/hub/catalogo.css fidelity.config.json && git add packages/site/components/hub fidelity.config.json design/telas scripts/fidelity && git commit -m "feat(site): add the operational rules screen (G05)"
```

---

### Task 8: Tela conectada e rota `/dwhub/regras`

**Files:**
- Modify: `packages/site/lib/hub/api.ts` (tipo de `metodo`)
- Create: `packages/site/components/hub/admin/conectadas/RegrasOperacionaisConectada.tsx`
- Create: `packages/site/app/dwhub/(protegido)/regras/page.tsx`

- [ ] **Step 1: `chamarApi` aceita `PUT`**

Em `packages/site/lib/hub/api.ts`, na assinatura de `chamarApi`, trocar `metodo?: 'GET' | 'POST' | 'PATCH'` por `metodo?: 'GET' | 'POST' | 'PATCH' | 'PUT'`.

- [ ] **Step 2: Conectada**

`packages/site/components/hub/admin/conectadas/RegrasOperacionaisConectada.tsx`:

```tsx
'use client'

import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { chamarApi, ErroDaApi, useLeitura } from '@/lib/hub/api'
import { dataHora } from '@/lib/hub/formatar'
import { EstadoDaTela } from '../../EstadoDaTela'
import { type CampoDoPrazo, RegrasOperacionais, type RegrasOperacionaisProps } from '../RegrasOperacionais'

/** O que `GET /regras-operacionais` devolve (RegrasOperacionaisSchema, na API). */
interface RegrasLidas {
	prazos: Record<CampoDoPrazo, number>
	fixos: RegrasOperacionaisProps['fixos']
	distribuicao: RegrasOperacionaisProps['distribuicao']
	atualizadaEm: Date | null
	atualizadaPor: string | null
}

const CAMPOS: CampoDoPrazo[] = ['leadSemContatoDias', 'processoParadoDias', 'clienteSemContatoDias']

const comoTexto = (prazos: Record<CampoDoPrazo, number>) =>
	Object.fromEntries(CAMPOS.map(c => [c, String(prazos[c])])) as Record<CampoDoPrazo, string>

/** 1 a 365 dias, inteiro — o mesmo intervalo do `CHECK` da migration 0019. */
function errosDe(valores: Record<CampoDoPrazo, string>): Partial<Record<CampoDoPrazo, string>> {
	const erros: Partial<Record<CampoDoPrazo, string>> = {}
	for (const campo of CAMPOS) {
		const n = Number(valores[campo])
		if (!valores[campo] || !Number.isInteger(n) || n < 1 || n > 365) erros[campo] = 'Use de 1 a 365 dias.'
	}
	return erros
}

const alteradoPor = (lidas: RegrasLidas) =>
	lidas.atualizadaEm && lidas.atualizadaPor
		? `Alterado por ${lidas.atualizadaPor} em ${dataHora(lidas.atualizadaEm)}`
		: undefined

/** G05 ligada à API: lê, valida 1–365, salva e trata o Salvar atrasado (409). */
export function RegrasOperacionaisConectada({ iniciais }: { iniciais: string }) {
	const leitura = useLeitura<RegrasLidas>('/regras-operacionais')
	const [lidas, setLidas] = useState<RegrasLidas>()
	const [valores, setValores] = useState<Record<CampoDoPrazo, string>>()
	const [salvando, setSalvando] = useState(false)
	const [retorno, setRetorno] = useState<RegrasOperacionaisProps['retorno']>()

	useEffect(() => {
		if (leitura.estado === 'pronta' && !lidas) {
			setLidas(leitura.dados)
			setValores(comoTexto(leitura.dados.prazos))
		}
	}, [leitura, lidas])

	if (leitura.estado !== 'pronta' || !lidas || !valores) {
		return (
			<EstadoDaTela
				navbar={{ iniciais, acao: { rotulo: 'Nova ação', icone: Check } }}
				erro={leitura.estado === 'erro' ? leitura.erro : undefined}
			/>
		)
	}

	const erros = errosDe(valores)
	const mudou = CAMPOS.some(c => valores[c] !== String(lidas.prazos[c]))
	const podeSalvar = mudou && Object.keys(erros).length === 0

	const salvar = async () => {
		setSalvando(true)
		setRetorno(undefined)
		try {
			const salvas = await chamarApi<RegrasLidas>('/regras-operacionais', {
				metodo: 'PUT',
				corpo: {
					...Object.fromEntries(CAMPOS.map(c => [c, Number(valores[c])])),
					atualizadaEm: lidas.atualizadaEm,
				},
			})
			setLidas(salvas)
			setValores(comoTexto(salvas.prazos))
			setRetorno({ tom: 'green', texto: 'Regras salvas. Valem para o que acontecer daqui pra frente.' })
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo === 'REGRAS_ALTERADAS_POR_OUTRO') {
				// Recarrega o que o outro salvou, mas mantém o que esta pessoa digitou: ela decide.
				const atuais = await chamarApi<RegrasLidas>('/regras-operacionais').catch(() => null)
				if (atuais) setLidas(atuais)
				const quem = atuais?.atualizadaPor ?? 'Outro administrador'
				const quando = atuais?.atualizadaEm ? ` em ${dataHora(atuais.atualizadaEm)}` : ''
				setRetorno({ tom: 'danger', texto: `${quem} alterou as regras${quando}. Confira e salve de novo.` })
			} else {
				setRetorno({ tom: 'danger', texto: 'Não deu para salvar agora. Nada foi alterado — tente de novo.' })
			}
		} finally {
			setSalvando(false)
		}
	}

	return (
		<RegrasOperacionais
			iniciais={iniciais}
			valores={valores}
			erros={mudou ? erros : undefined}
			fixos={lidas.fixos}
			distribuicao={lidas.distribuicao}
			alteradoPor={alteradoPor(lidas)}
			podeSalvar={podeSalvar}
			salvando={salvando}
			retorno={retorno}
			aoMudar={(campo, valor) => {
				setRetorno(undefined)
				setValores(v => (v ? { ...v, [campo]: valor } : v))
			}}
			aoSalvar={salvar}
		/>
	)
}
```

Confira a assinatura real de `EstadoDaTela` (`sed -n 1,30p packages/site/components/hub/EstadoDaTela.tsx`) e de `useLeitura` (campo `erro` no estado `'erro'`) e ajuste os nomes se diferirem — o uso acima copia o de `NovoClienteConectada.tsx`.

- [ ] **Step 3: Página**

`packages/site/app/dwhub/(protegido)/regras/page.tsx`:

```tsx
'use client'

import { ExigePapel } from '@/components/hub/admin/conectadas/ExigePapel'
import { RegrasOperacionaisConectada } from '@/components/hub/admin/conectadas/RegrasOperacionaisConectada'

/** G05 · regras operacionais: só o administrador geral, como no pen. Sem entrada no menu, como a A12. */
export default function RegrasPage() {
	return (
		<ExigePapel papeis={['ADMIN_GERAL']} pagina="Regras operacionais">
			{iniciais => <RegrasOperacionaisConectada iniciais={iniciais} />}
		</ExigePapel>
	)
}
```

- [ ] **Step 4: Tipos e lint do site**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x nx run site:tsc && bun x biome check --write packages/site/lib/hub/api.ts packages/site/components/hub/admin/conectadas/RegrasOperacionaisConectada.tsx "packages/site/app/dwhub/(protegido)/regras/page.tsx"
```
Expected: `tsc` limpo. (Se o alvo `site:tsc` não existir, use `cd packages/site && bun x tsc --noEmit`.)

- [ ] **Step 5: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && git add packages/site && git commit -m "feat(site): wire the operational rules screen to the API"
```

---

### Task 9: Gate final

- [ ] **Step 1: Lint como o CI**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x biome check --diagnostic-level=error .
```
Expected: sem erro. (Só leitura — não use `--write` aqui.)

- [ ] **Step 2: Tipos como o CI**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun x nx run-many -t tsc
```
Expected: todos os projetos passam.

- [ ] **Step 3: Testes da API tocados por esta task**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05/packages/api && bun --env-file=.env.test.local test src/regra src/rotina src/hub src/shared/auditoria src/shared/db/drizzle/schema/rotinas.constraints.test.ts
```
Expected: PASS. Falha já existente e de ambiente (o teste do `pg_cron` no Railway, ou testes que dependem de Auth/Storage do Supabase) se relata como tal, com a saída — não se esconde e não se "conserta" nesta task.

- [ ] **Step 4: Régua**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && bun fidelity --group admin
```
Expected: código 0.

- [ ] **Step 5: DI em runtime**

```bash
cd /c/Users/detup/Desktop/dw-aprova-g05 && grep -rn "import type { RegrasOperacionais\|import type { Candidatos" packages/api/src
```
Expected: nenhum resultado. (É a armadilha do `biome --write` com `useImportType`, que nem `tsc` nem lint pegam.)

- [ ] **Step 6: Relatar**

Só depois dos cinco passos acima, relatar o resultado de cada um, com a saída das falhas. Sem push e sem PR até o usuário pedir.
