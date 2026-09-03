# Fundação do monorepo e agregado `jornada` — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deixar o monorepo do DW Aprova de pé com CI verde e o agregado `jornada` respondendo qual das telas do Pencil o cliente deve ver.

**Architecture:** Monorepo Bun workspaces + Nx. A API é Bun com injeção de dependência por `tsyringe-neo`, Drizzle no Postgres e organização por agregado (`entities/ objects/ enums/ errors/ usecases/ repositories/ controllers/ handlers/ registry.ts`). O agregado `jornada` guarda a máquina de estados do onboarding; app e hub leem, nenhum dos dois recalcula. A fundação (`shared/`) é escrita neste repositório.

**Tech Stack:** Bun, Nx, Biome, TypeScript strict, Drizzle ORM, Postgres 16, tsyringe-neo, Zod 4, `bun test`, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-09-02-dw-aprova-arquitetura-design.md`

## Global Constraints

- Bun `>=1.0.0`. Node só onde o Nx exigir.
- TypeScript `strict: true`, com `noUnusedLocals`, `noUnusedParameters`, `noUncheckedIndexedAccess`.
- Tudo em ESM (`"type": "module"`).
- **Idioma do código.** O domínio usa a linguagem do negócio, que é português: `Jornada`,
  `EstadoJornada`, `TipoRenda`, `telaAtual()`, `serasaLiberou()`, `CPF`, `digitoVerificador`.
  Traduzir isso para inglês afasta o código da conversa com a corretora e com a SEFIN, e é
  justamente o que o DDD manda não fazer. Infraestrutura e fundação técnica ficam em inglês:
  `Handler`, `AggregateRoot`, `BaseError`, `TestBed`, `registerAll`, `tables`. Conteúdo
  voltado ao usuário sempre em português do Brasil.
- Mensagens de commit em inglês. **Nunca** incluir trailer `Co-Authored-By` — há hook que bloqueia o commit.
- Path do repositório: `~/Desktop/job/psb/01 - Projects/dw-aprova` (dentro do vault, como
  todo projeto). O plano original pedia path sem espaços por medo de githook quebrado — o
  repo não tem githook nenhum, e `nx run-many -t tsc,test` passa daqui. Se um githook for
  adicionado depois, aspear o path dentro dele.
- Indentação com tab, aspas simples, sem ponto e vírgula.
- Estados da jornada em `SCREAMING_SNAKE_CASE`. Ids de tela em `kebab-case` com o prefixo do Pencil.
- **Nenhum arquivo é copiado do repositório `Medscall/monorepo`.** Ele é de outra empresa. A organização de pastas é padrão de mercado e pode ser seguida; o código é escrito aqui.

## Estrutura de arquivos deste plano

| Arquivo | Responsabilidade |
|---|---|
| `package.json`, `nx.json`, `biome.jsonc`, `tsconfig.json` | Raiz do workspace |
| `.github/workflows/ci.yml` | lint, tsc e test em PR |
| `docker/docker-compose.yml` | Postgres 16 local |
| `packages/api/src/shared/types/BaseError.ts` | Erro com código tipado |
| `packages/api/src/shared/types/Registry.ts` | Wiring mock / integration / real |
| `packages/api/src/shared/types/Handler.ts` | Base dos usecases: valida entrada e saída |
| `packages/api/src/shared/types/UnitOfWork.ts` | Tipo `Transaction` do Drizzle |
| `packages/api/src/shared/objects/BaseValueObject.ts` | Value object validado por Zod |
| `packages/api/src/shared/objects/Id.ts` | UUID |
| `packages/api/src/shared/objects/CPF.ts` | CPF com dígito verificador |
| `packages/api/src/shared/entities/AggregateRoot.ts` | Raiz de agregado |
| `packages/api/src/shared/utils/TryCatch.ts` | `tryCatchAsync` usado nos testes |
| `packages/api/src/shared/db/drizzle/*` | Cliente e config do Drizzle |
| `packages/api/tests/support/TestBed.ts` | Container de teste e limpeza de tabelas do banco |
| `packages/api/src/jornada/**` | O agregado da jornada |

---

### Task 1: Esqueleto do monorepo e CI

**Files:**
- Create: `package.json`, `nx.json`, `biome.jsonc`, `tsconfig.json`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: nada
- Produces: `bun run tsc`, `bun run lint`, `bun run test` na raiz, delegando para `nx run-many`

- [ ] **Step 1: Criar o `package.json` da raiz**

```json
{
	"name": "dw-aprova",
	"description": "DW Aprova Monorepo",
	"version": "1.0.0",
	"private": true,
	"type": "module",
	"workspaces": ["packages/*"],
	"scripts": {
		"dev": "nx run-many -t dev -p api --parallel=1",
		"tsc": "nx run-many -t tsc",
		"test": "nx run-many -t test --exclude=e2e",
		"lint": "bun x biome check --diagnostic-level=error .",
		"format": "bun x biome format --write .",
		"stack:up": "docker compose -p dwaprova -f docker/docker-compose.yml up -d",
		"stack:down": "docker compose -p dwaprova -f docker/docker-compose.yml down",
		"stack:reset": "docker compose -p dwaprova -f docker/docker-compose.yml down -v && docker compose -p dwaprova -f docker/docker-compose.yml up -d"
	},
	"devDependencies": {
		"@biomejs/biome": "^2.3.0",
		"@tsconfig/bun": "^1.0.9",
		"@types/node": "^24.9.1",
		"nx": "^22.6.5",
		"typescript": "^5.9.3"
	},
	"engines": { "bun": ">=1.0.0" }
}
```

O `-p dwaprova` no compose é obrigatório: sem nome de projeto explícito, o Docker reaproveita o nome da pasta e já houve caso de recriar o container de outro projeto.

- [ ] **Step 2: Criar o `nx.json`**

```json
{
	"$schema": "./node_modules/nx/schemas/nx-schema.json",
	"namedInputs": {
		"default": ["{projectRoot}/**/*", "sharedGlobals"],
		"production": ["default", "!{projectRoot}/**/*.test.ts", "!{projectRoot}/tests/**/*"],
		"sharedGlobals": ["{workspaceRoot}/.env"]
	},
	"targetDefaults": {
		"tsc": { "cache": true, "inputs": ["default", "^production"] },
		"test": { "cache": true, "inputs": ["default", "^production"] }
	},
	"parallel": 3,
	"tui": { "enabled": false },
	"nxCloudAccessToken": null,
	"analytics": false
}
```

- [ ] **Step 3: Criar o `biome.jsonc`**

```jsonc
{
	"$schema": "./node_modules/@biomejs/biome/configuration_schema.json",
	"files": { "includes": ["**", "!**/node_modules", "!**/dist", "!**/.nx"] },
	"formatter": {
		"enabled": true,
		"indentStyle": "tab",
		"lineWidth": 110
	},
	"javascript": {
		"formatter": {
			"quoteStyle": "single",
			"semicolons": "asNeeded",
			"trailingCommas": "all",
			"arrowParentheses": "asNeeded"
		}
	},
	"linter": {
		"enabled": true,
		"rules": {
			"recommended": true,
			"suspicious": { "noExplicitAny": "warn" },
			"style": { "useConst": "error" }
		}
	}
}
```

- [ ] **Step 4: Criar o `tsconfig.json` da raiz**

```json
{
	"compilerOptions": {
		"target": "ES2022",
		"lib": ["ES2022"],
		"module": "ESNext",
		"moduleResolution": "bundler",
		"resolveJsonModule": true,
		"isolatedModules": true,
		"noEmit": true,
		"strict": true,
		"noUnusedLocals": true,
		"noUnusedParameters": true,
		"noUncheckedIndexedAccess": true,
		"noFallthroughCasesInSwitch": true,
		"noImplicitReturns": true,
		"noImplicitOverride": true
	},
	"exclude": ["node_modules", "packages", "dist"]
}
```

Os packages têm tsconfig próprio. Excluí-los aqui impede que o editor resolva os `@/` deles contra a raiz.

- [ ] **Step 5: Instalar e confirmar que o Nx enxerga o workspace**

Run: `bun install && bun x nx show projects`
Expected: sai vazio, sem erro. Ainda não há package.

- [ ] **Step 6: Criar o workflow de CI**

```yaml
name: CI
on:
  pull_request:
  push:
    branches: [main]

jobs:
  verify:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_USER: dwaprova
          POSTGRES_PASSWORD: dwaprova
          POSTGRES_DB: dwaprova
        ports: ['5437:5432']
        options: >-
          --health-cmd pg_isready --health-interval 10s
          --health-timeout 5s --health-retries 5
    env:
      DATABASE_URL: postgres://dwaprova:dwaprova@localhost:5437/dwaprova
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: oven-sh/setup-bun@v2
        with: { bun-version: latest }
      - run: bun install --frozen-lockfile
      - run: bun x biome check --diagnostic-level=error .
      - run: bun x nx run-many -t tsc
      - run: bun x nx run api:migrate:dev
      - run: bun x nx run-many -t test --exclude=e2e
```

A porta 5437 evita colisão com o Postgres do PIAF (5433) e do meds (5432).

O passo `migrate:dev` só existe a partir da Task 5. Até lá o CI falha nesse passo — isso é esperado; a Task 2 comenta a linha e a Task 5 a reativa.

- [ ] **Step 7: Comentar o passo de migration até a Task 5**

Trocar a linha `- run: bun x nx run api:migrate:dev` por `# - run: bun x nx run api:migrate:dev`.

- [ ] **Step 8: Commit**

```bash
git add package.json nx.json tsconfig.json biome.jsonc .github bun.lock
git commit -m "chore: scaffold bun + nx monorepo with biome and CI"
```

- [ ] **Step 9: Criar o repositório no GitHub e publicar**

```bash
gh repo create GabrielFpaiva/dw-aprova --private --source=. --remote=origin --push
gh api -X PUT repos/GabrielFpaiva/dw-aprova/collaborators/<usuario-do-pablo> -f permission=push
```

Expected: repositório criado, `main` publicada, CI rodando no push. Pedir ao Gabriel o usuário do Pablo no GitHub antes deste passo.

---

### Task 2: Postgres local e esqueleto do `packages/api`

**Files:**
- Create: `docker/docker-compose.yml`, `.env.example`, `packages/api/package.json`, `packages/api/project.json`, `packages/api/tsconfig.json`, `packages/api/bunfig.toml`, `packages/api/src/index.ts`, `packages/api/tests/setup.ts`

**Interfaces:**
- Consumes: scripts da raiz da Task 1
- Produces: `bun x nx run api:tsc` e `api:test` funcionando; `DATABASE_URL` lida do `.env` da raiz

- [ ] **Step 1: Criar o docker compose**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: dwaprova-postgres
    environment:
      POSTGRES_USER: dwaprova
      POSTGRES_PASSWORD: dwaprova
      POSTGRES_DB: dwaprova
    ports: ['5437:5432']
    volumes: ['dwaprova-pgdata:/var/lib/postgresql/data']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U dwaprova']
      interval: 5s
      timeout: 5s
      retries: 10

volumes:
  dwaprova-pgdata:
```

- [ ] **Step 2: Criar o `.env.example` e o `.env` local**

```bash
cat > .env.example <<'EOF'
DATABASE_URL=postgres://dwaprova:dwaprova@localhost:5437/dwaprova
PORT=3333
NODE_ENV=development
EOF
cp .env.example .env
```

Confirmar que `.env` está no `.gitignore`.

- [ ] **Step 3: Subir o banco e confirmar**

Run: `bun run stack:up && docker exec dwaprova-postgres pg_isready -U dwaprova`
Expected: `accepting connections`

- [ ] **Step 4: Criar o `packages/api/package.json`**

```json
{
	"name": "@dw-aprova/api",
	"version": "1.0.0",
	"private": true,
	"type": "module",
	"scripts": {
		"dev": "bun run --watch ./src",
		"tsc": "bun x tsc -p tsconfig.json --noEmit",
		"test": "bun test",
		"migrate:create": "bun x drizzle-kit generate --config=drizzle.config.ts",
		"migrate:dev": "bun x drizzle-kit migrate --config=drizzle.config.ts"
	},
	"dependencies": {
		"drizzle-orm": "^0.45.2",
		"pg": "^8.13.1",
		"reflect-metadata": "^0.2.2",
		"tsyringe-neo": "^5.1.0",
		"zod": "^4.0.0"
	},
	"devDependencies": {
		"@types/pg": "^8.11.10",
		"drizzle-kit": "^0.30.0"
	}
}
```

- [ ] **Step 5: Criar o `packages/api/tsconfig.json`**

```json
{
	"extends": "@tsconfig/bun/tsconfig.json",
	"compilerOptions": {
		"strict": true,
		"noUnusedLocals": true,
		"noUnusedParameters": true,
		"noUncheckedIndexedAccess": true,
		"experimentalDecorators": true,
		"emitDecoratorMetadata": true,
		"esModuleInterop": true,
		"allowSyntheticDefaultImports": true,
		"resolveJsonModule": true,
		"noEmit": true,
		"paths": {
			"@test/*": ["./tests/*"],
			"@*": ["./src/*"]
		}
	},
	"include": ["src/**/*.ts", "tests/**/*.ts", "drizzle.config.ts"]
}
```

`emitDecoratorMetadata` é obrigatório: sem ele o `tsyringe-neo` não consegue injetar pelo tipo do construtor.

- [ ] **Step 6: Criar `bunfig.toml` e o setup de teste**

`packages/api/bunfig.toml`:

```toml
[test]
preload = ["./tests/setup.ts"]
```

`packages/api/tests/setup.ts`:

```typescript
import 'reflect-metadata'

process.env.NODE_ENV ??= 'test'
process.env.DATABASE_URL ??= 'postgres://dwaprova:dwaprova@localhost:5437/dwaprova'
```

- [ ] **Step 7: Criar o `project.json` do Nx**

```json
{
	"$schema": "../../node_modules/nx/schemas/project-schema.json",
	"name": "api",
	"sourceRoot": "packages/api/src",
	"projectType": "application",
	"targets": {
		"tsc": {
			"executor": "nx:run-commands",
			"cache": true,
			"inputs": ["{projectRoot}/src/**/*.ts", "{projectRoot}/tsconfig.json"],
			"options": { "command": "bun x tsc -p tsconfig.json --noEmit", "cwd": "packages/api" }
		},
		"test": {
			"executor": "nx:run-commands",
			"cache": true,
			"inputs": ["{projectRoot}/src/**/*", "{projectRoot}/tests/**/*", "sharedGlobals"],
			"options": { "command": "bun test", "cwd": "packages/api" }
		},
		"dev": {
			"executor": "nx:run-commands",
			"cache": false,
			"options": { "command": "bun run --watch ./src", "cwd": "packages/api" }
		},
		"migrate:create": {
			"executor": "nx:run-commands",
			"cache": false,
			"options": { "command": "bun x drizzle-kit generate --config=drizzle.config.ts", "cwd": "packages/api" }
		},
		"migrate:dev": {
			"executor": "nx:run-commands",
			"cache": false,
			"options": { "command": "bun x drizzle-kit migrate --config=drizzle.config.ts", "cwd": "packages/api" }
		}
	}
}
```

- [ ] **Step 8: Criar o `src/index.ts` mínimo**

```typescript
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({
	port,
	fetch(request) {
		const url = new URL(request.url)
		if (url.pathname === '/health') {
			return Response.json({ status: 'ok' })
		}
		return new Response('Not Found', { status: 404 })
	},
})

console.log(`api ouvindo em http://localhost:${server.port}`)
```

- [ ] **Step 9: Verificar que os targets rodam**

Run: `bun install && bun x nx run api:tsc`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add docker .env.example packages/api
git commit -m "chore(api): scaffold api package with local postgres"
```

---

### Task 3: Fundação `shared/`

**Files:**
- Create: `packages/api/src/shared/types/{BaseError,Registry,UnitOfWork,Handler}.ts`, `packages/api/src/shared/objects/{BaseValueObject,Id,CPF,index}.ts`, `packages/api/src/shared/objects/CPF.test.ts`, `packages/api/src/shared/entities/{AggregateRoot,index}.ts`, `packages/api/src/shared/utils/TryCatch.ts`, `packages/api/src/shared/db/drizzle/{client,schema/index,index}.ts`, `packages/api/drizzle.config.ts`

**Interfaces:**
- Consumes: package `api` da Task 2
- Produces:
  - `BaseError<TCode>` com `.code` — `new BaseError<DomainErrors>('TRANSICAO_INVALIDA')`
  - `BaseValueObject<TSchema>` com `.value` e `.equals()`
  - `Id` — `new Id()` gera UUID novo; `new Id(uuid)` valida
  - `CPF` — `new CPF('529.982.247-25').value === '52998224725'`; `CPF.isValid(v): boolean`
  - `AggregateRoot` — classe abstrata com `readonly id: Id` e `.equals()`
  - `InstanceRegistry` com as chaves `mock`, `integration`, `real`; `registerAll(container, entries)`
  - `Handler<TIn, TOut>` — subclasses declaram `name`, `inputSchema`, `outputSchema`, implementam `handle(input, tx)`; consumidores chamam `execute(input, tx?)`
  - `tryCatchAsync(fn)` → `{ data, error }`
  - `db`, `pool`, tipo `Transaction`

- [ ] **Step 1: Escrever os tipos base**

`packages/api/src/shared/types/BaseError.ts`:

```typescript
export class BaseError<TCode extends string = string> extends Error {
	constructor(
		readonly code: TCode,
		readonly details?: unknown,
	) {
		super(code)
		this.name = 'BaseError'
	}
}
```

`packages/api/src/shared/utils/TryCatch.ts`:

```typescript
export type TryCatchResult<T> = { data: T; error: null } | { data: null; error: unknown }

export async function tryCatchAsync<T>(fn: () => Promise<T>): Promise<TryCatchResult<T>> {
	try {
		return { data: await fn(), error: null }
	} catch (error) {
		return { data: null, error }
	}
}
```

`packages/api/src/shared/types/Registry.ts`:

```typescript
import type { DependencyContainer } from 'tsyringe-neo'

export type RegistryToken = string | (abstract new (...args: never[]) => unknown)

export interface RegistryEntry {
	token: RegistryToken
	instance: new (...args: never[]) => unknown
}

export interface InstanceRegistry {
	mock: RegistryEntry[]
	integration: RegistryEntry[]
	real: RegistryEntry[]
}

export function registerAll(container: DependencyContainer, entries: RegistryEntry[]): void {
	for (const entry of entries) {
		// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
		container.registerSingleton(entry.token as any, entry.instance as any)
	}
}
```

- [ ] **Step 2: Escrever o cliente do Drizzle**

`packages/api/src/shared/db/drizzle/schema/index.ts`:

```typescript
export {}
```

`packages/api/src/shared/db/drizzle/client.ts`:

```typescript
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './schema'

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
	throw new Error('DATABASE_URL não está definida')
}

export const pool = new Pool({ connectionString })
export const db = drizzle(pool, { schema })
```

`packages/api/src/shared/db/drizzle/index.ts`:

```typescript
export * from './client'
```

`packages/api/src/shared/types/UnitOfWork.ts`:

```typescript
import type { db } from '@shared/db/drizzle'

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
```

`packages/api/drizzle.config.ts`:

```typescript
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
	dialect: 'postgresql',
	schema: './src/shared/db/drizzle/schema/index.ts',
	out: './src/shared/db/drizzle/migrations',
	dbCredentials: {
		url: process.env.DATABASE_URL ?? 'postgres://dwaprova:dwaprova@localhost:5437/dwaprova',
	},
})
```

- [ ] **Step 3: Escrever o `Handler`**

`packages/api/src/shared/types/Handler.ts`:

```typescript
import type { ZodType, infer as Infer } from 'zod'
import { db } from '@shared/db/drizzle'
import type { Transaction } from './UnitOfWork'

export abstract class Handler<TInput extends ZodType, TOutput extends ZodType> {
	abstract readonly name: string
	abstract readonly inputSchema: TInput
	abstract readonly outputSchema: TOutput

	declare readonly input: Infer<TInput>
	declare readonly output: Infer<TOutput>

	async execute(input: unknown, tx?: Transaction): Promise<Infer<TOutput>> {
		const parsed = this.inputSchema.parse(input) as Infer<TInput>
		const result = await this.handle(parsed, tx)
		return this.outputSchema.parse(result) as Infer<TOutput>
	}

	protected abstract handle(input: Infer<TInput>, tx?: Transaction): Promise<Infer<TOutput>>

	protected async withTransaction<T>(
		tx: Transaction | undefined,
		fn: (tx: Transaction) => Promise<T>,
	): Promise<T> {
		if (tx) return fn(tx)
		return db.transaction(fn)
	}
}
```

`declare readonly input` é campo fantasma: existe só no tipo, para que os usecases possam escrever `this['input']`.

- [ ] **Step 4: Escrever os value objects**

`packages/api/src/shared/objects/BaseValueObject.ts`:

```typescript
import type { ZodType, infer as Infer } from 'zod'
import { BaseError } from '@shared/types/BaseError'

export abstract class BaseValueObject<TSchema extends ZodType> {
	readonly value: Infer<TSchema>

	protected constructor(input: unknown, schema: TSchema, errorCode: string) {
		const parsed = schema.safeParse(input)
		if (!parsed.success) {
			throw new BaseError(errorCode, parsed.error.issues)
		}
		this.value = parsed.data as Infer<TSchema>
	}

	equals(other: BaseValueObject<TSchema>): boolean {
		return this.value === other.value
	}

	toString(): string {
		return String(this.value)
	}
}
```

O código do erro vem do construtor, não da mensagem do Zod. Assim a validação não depende de qual chave (`message` ou `error`) a versão do Zod usa.

`packages/api/src/shared/objects/Id.ts`:

```typescript
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { BaseValueObject } from './BaseValueObject'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const IdSchema = z.string().refine(v => UUID.test(v))

export class Id extends BaseValueObject<typeof IdSchema> {
	constructor(value?: string) {
		super(value ?? randomUUID(), IdSchema, 'ID_INVALIDO')
	}
}
```

`packages/api/src/shared/objects/CPF.ts`:

```typescript
import { z } from 'zod'
import { BaseValueObject } from './BaseValueObject'

const digitosDe = (valor: string): number[] => [...valor.replace(/\D/g, '')].map(Number)

const digitoVerificador = (digitos: number[], pesoInicial: number): number => {
	let soma = 0
	for (let i = 0; i < digitos.length; i++) {
		soma += (digitos[i] ?? 0) * (pesoInicial - i)
	}
	const resto = (soma * 10) % 11
	return resto === 10 ? 0 : resto
}

export const CPFSchema = z
	.string()
	.transform(v => v.replace(/\D/g, ''))
	.refine(v => CPF.isValid(v))

export class CPF extends BaseValueObject<typeof CPFSchema> {
	constructor(value: string) {
		super(value, CPFSchema, 'CPF_INVALIDO')
	}

	static isValid(value: string): boolean {
		const digitos = digitosDe(value)
		if (digitos.length !== 11) return false
		if (digitos.every(d => d === digitos[0])) return false
		if (digitoVerificador(digitos.slice(0, 9), 10) !== digitos[9]) return false
		if (digitoVerificador(digitos.slice(0, 10), 11) !== digitos[10]) return false
		return true
	}
}
```

`packages/api/src/shared/objects/index.ts`:

```typescript
export * from './BaseValueObject'
export * from './Id'
export * from './CPF'
```

- [ ] **Step 5: Escrever o `AggregateRoot`**

`packages/api/src/shared/entities/AggregateRoot.ts`:

```typescript
import type { Id } from '@shared/objects/Id'

export abstract class AggregateRoot {
	protected constructor(readonly id: Id) {}

	equals(other: AggregateRoot): boolean {
		return this.id.equals(other.id)
	}
}
```

`packages/api/src/shared/entities/index.ts`:

```typescript
export * from './AggregateRoot'
```

- [ ] **Step 6: Escrever o teste do CPF**

`packages/api/src/shared/objects/CPF.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { CPF } from './CPF'
import { BaseError } from '@shared/types/BaseError'

describe('CPF', () => {
	it('aceita um CPF válido e guarda só os dígitos', () => {
		expect(new CPF('529.982.247-25').value).toBe('52998224725')
	})

	it('aceita um CPF já sem pontuação', () => {
		expect(new CPF('52998224725').value).toBe('52998224725')
	})

	it('rejeita primeiro dígito verificador errado', () => {
		expect(() => new CPF('529.982.247-35')).toThrow(BaseError)
	})

	it('rejeita segundo dígito verificador errado', () => {
		expect(() => new CPF('529.982.247-26')).toThrow(BaseError)
	})

	it('rejeita CPF com todos os dígitos iguais', () => {
		expect(() => new CPF('111.111.111-11')).toThrow(BaseError)
	})

	it('rejeita CPF com menos de 11 dígitos', () => {
		expect(() => new CPF('529.982.247')).toThrow(BaseError)
	})

	it('erra com o código CPF_INVALIDO', () => {
		try {
			new CPF('111.111.111-11')
			throw new Error('deveria ter lançado')
		} catch (error) {
			expect((error as BaseError).code).toBe('CPF_INVALIDO')
		}
	})

	it('isValid devolve booleano sem lançar', () => {
		expect(CPF.isValid('529.982.247-25')).toBe(true)
		expect(CPF.isValid('111.111.111-11')).toBe(false)
	})
})
```

- [ ] **Step 7: Rodar o teste**

Run: `cd packages/api && bun test src/shared`
Expected: PASS, 8 testes

- [ ] **Step 8: Escrever o `TestBed`**

`packages/api/tests/support/TestBed.ts`:

```typescript
import { container as rootContainer, type DependencyContainer } from 'tsyringe-neo'
import { sql } from 'drizzle-orm'
import { db } from '@shared/db/drizzle'
import { registerAll, type InstanceRegistry } from '@shared/types/Registry'

export type TestMode = 'mock' | 'integration' | 'real'

export interface TestBedOptions {
	registries: InstanceRegistry[]
	tables?: string[]
	testContainer?: DependencyContainer
}

export class TestBed {
	private constructor(
		readonly container: DependencyContainer,
		private readonly mode: TestMode,
		private readonly tables: string[],
	) {}

	static async create(mode: TestMode, options: TestBedOptions): Promise<TestBed> {
		const container = options.testContainer ?? rootContainer.createChildContainer()
		for (const registry of options.registries) {
			registerAll(container, registry[mode])
		}
		return new TestBed(container, mode, options.tables ?? [])
	}

	// biome-ignore lint/suspicious/noExplicitAny: token pode ser classe abstrata
	resolve<T>(token: any): T {
		return this.container.resolve<T>(token)
	}

	async reset(): Promise<void> {
		if (this.mode === 'mock') return
		for (const table of this.tables) {
			await db.execute(sql.raw(`TRUNCATE TABLE "${table}" CASCADE`))
		}
	}

	async destroy(): Promise<void> {
		this.container.clearInstances()
	}
}
```

`destroy()` não encerra o pool. O pool é módulo-global e `bun test` roda os arquivos do
diretório no mesmo processo: o primeiro `afterAll` derrubaria a conexão de todos os
arquivos seguintes. O pool morre com o processo.

Com isso, `pool` deixa de ser usado neste arquivo — importar só `db`.

`packages/api/tests/support/index.ts`:

```typescript
export * from './TestBed'
```

- [ ] **Step 9: Rodar tsc e lint**

Run: `bun x nx run api:tsc && bun run lint`
Expected: PASS nos dois

- [ ] **Step 10: Commit**

```bash
git add packages/api
git commit -m "feat(api): add the shared foundation with value objects and handler base"
```

---

### Task 4: Estados e entidade `Jornada`

Esta é a task central. É a única regra de negócio do plano, e é escrita com teste antes.

**Files:**
- Create: `packages/api/src/jornada/enums/{EstadoJornada,TelaId,TipoRenda,index}.ts`, `packages/api/src/jornada/errors/index.ts`, `packages/api/src/jornada/entities/{Jornada,index}.ts`, `packages/api/src/jornada/entities/Jornada.test.ts`

**Interfaces:**
- Consumes: `AggregateRoot`, `Id`, `BaseError` da Task 3
- Produces:
  - `EstadoJornada` — 15 estados
  - `TelaId` — ids das telas do Pencil
  - `TipoRenda` — `CLT` | `AUTONOMO`
  - `Jornada.create({ clienteId })` → `Jornada` em `CPF_INFORMADO`
  - `Jornada.restore(props)` → `Jornada` a partir do banco
  - Transições: `serasaLiberou()`, `serasaBloqueou()`, `documentoEnviado()`, `faceConfirmada()`, `faceFalhou()`, `escolherTipoRenda(tipo)`, `registrarDocumentoDeRenda()`, `enviarParaAnalise()`, `preAprovacaoAprovada()`, `preAprovacaoPendente()`, `preAprovacaoRecusada()`, `contaCriada()`
  - Leituras: `estado`, `tipoRenda`, `documentosEnviados`, `documentosExigidos`, `clienteId`, `telaAtual()`

- [ ] **Step 1: Escrever os enums**

`packages/api/src/jornada/enums/EstadoJornada.ts`:

```typescript
export enum EstadoJornada {
	CPF_INFORMADO = 'CPF_INFORMADO',
	PODE_CONTINUAR = 'PODE_CONTINUAR',
	BLOQUEADO_CORRETOR = 'BLOQUEADO_CORRETOR',
	DOCUMENTO_ENVIADO = 'DOCUMENTO_ENVIADO',
	FACE_FALHOU = 'FACE_FALHOU',
	FACE_CONFIRMADA = 'FACE_CONFIRMADA',
	IDENTIDADE_CONFIRMADA = 'IDENTIDADE_CONFIRMADA',
	TIPO_RENDA_ESCOLHIDO = 'TIPO_RENDA_ESCOLHIDO',
	DOCUMENTOS_PENDENTES = 'DOCUMENTOS_PENDENTES',
	EM_ANALISE = 'EM_ANALISE',
	APROVADA = 'APROVADA',
	PENDENTE = 'PENDENTE',
	RECUSADA = 'RECUSADA',
	CONTA_LIBERADA = 'CONTA_LIBERADA',
	CONTA_CRIADA = 'CONTA_CRIADA',
}
```

`packages/api/src/jornada/enums/TelaId.ts`:

```typescript
export enum TelaId {
	ANALISANDO = '05-analisando',
	RESULTADO_PRECISA_AVALIAR = '07-resultado-precisa-avaliar',
	IDENTIDADE_INTRO = '04A-identidade-por-que-confirmar',
	FACE_PREPARANDO = '04D-face-preparando',
	FACE_NAO_DEU_CERTO = '04H-face-nao-deu-certo',
	IDENTIDADE_CONFIRMADA = '04G-identidade-confirmada',
	PREAPROVACAO_INTRO = '05A-preaprovacao-introducao',
	DOCUMENTOS_CLT = '05C-documentos-clt',
	DOCUMENTOS_AUTONOMO = '05D-documentos-autonomo',
	PREAPROVACAO_EM_ANALISE = '05G-preaprovacao-em-analise',
	PREAPROVACAO_APROVADA = '05H-preaprovacao-aprovada',
	PREAPROVACAO_PENDENTE = '05I-preaprovacao-pendente',
	PREAPROVACAO_RECUSADA = '05J-preaprovacao-recusada',
	CONTA_LIBERADA = '05K-conta-liberada',
	EXPLORAR = '13-explorar',
}
```

`packages/api/src/jornada/enums/TipoRenda.ts`:

```typescript
export enum TipoRenda {
	CLT = 'CLT',
	AUTONOMO = 'AUTONOMO',
}
```

`packages/api/src/jornada/enums/index.ts`:

```typescript
export * from './EstadoJornada'
export * from './TelaId'
export * from './TipoRenda'
```

- [ ] **Step 2: Escrever os erros**

`packages/api/src/jornada/errors/index.ts`:

```typescript
export type DomainErrors =
	| 'TRANSICAO_INVALIDA'
	| 'TIPO_RENDA_NAO_ESCOLHIDO'
	| 'DOCUMENTOS_INCOMPLETOS'

export type ApplicationErrors = 'JORNADA_NAO_ENCONTRADA' | 'JORNADA_JA_INICIADA'
```

- [ ] **Step 3: Escrever o teste da entidade, que vai falhar**

`packages/api/src/jornada/entities/Jornada.test.ts`:

```typescript
import { describe, it, expect } from 'bun:test'
import { Jornada } from './Jornada'
import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import { BaseError } from '@shared/types/BaseError'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

const novaJornada = () => Jornada.create({ clienteId: CLIENTE_ID })

const ateIdentidadeConfirmada = () => {
	const j = novaJornada()
	j.serasaLiberou()
	j.documentoEnviado()
	j.faceConfirmada()
	return j
}

const ateEmAnalise = (tipo: TipoRenda) => {
	const j = ateIdentidadeConfirmada()
	j.escolherTipoRenda(tipo)
	for (let i = 0; i < 4; i++) j.registrarDocumentoDeRenda()
	j.enviarParaAnalise()
	return j
}

describe('Jornada', () => {
	describe('create', () => {
		it('nasce em CPF_INFORMADO', () => {
			expect(novaJornada().estado).toBe(EstadoJornada.CPF_INFORMADO)
		})

		it('guarda o cliente', () => {
			expect(novaJornada().clienteId.value).toBe(CLIENTE_ID)
		})

		it('começa sem documento de renda enviado', () => {
			expect(novaJornada().documentosEnviados).toBe(0)
		})

		it('exige quatro documentos de renda', () => {
			expect(novaJornada().documentosExigidos).toBe(4)
		})

		it('começa sem tipo de renda', () => {
			expect(novaJornada().tipoRenda).toBeNull()
		})
	})

	describe('consulta ao Serasa', () => {
		it('libera para a confirmação de identidade', () => {
			const j = novaJornada()
			j.serasaLiberou()
			expect(j.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('bloqueia e encaminha ao corretor', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(j.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
		})

		it('não deixa liberar duas vezes', () => {
			const j = novaJornada()
			j.serasaLiberou()
			expect(() => j.serasaLiberou()).toThrow(BaseError)
		})

		it('não deixa sair de BLOQUEADO_CORRETOR', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(() => j.documentoEnviado()).toThrow(BaseError)
		})
	})

	describe('confirmação de identidade', () => {
		it('vai de PODE_CONTINUAR para DOCUMENTO_ENVIADO', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			expect(j.estado).toBe(EstadoJornada.DOCUMENTO_ENVIADO)
		})

		it('confirma a face e chega a IDENTIDADE_CONFIRMADA', () => {
			expect(ateIdentidadeConfirmada().estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('face que falha vai para FACE_FALHOU', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			expect(j.estado).toBe(EstadoJornada.FACE_FALHOU)
		})

		it('deixa tentar a face de novo depois de falhar', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			j.faceConfirmada()
			expect(j.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('não deixa confirmar a face antes de enviar o documento', () => {
			const j = novaJornada()
			j.serasaLiberou()
			expect(() => j.faceConfirmada()).toThrow(BaseError)
		})
	})

	describe('pré-aprovação', () => {
		it('registra o tipo de renda escolhido', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.CLT)
			expect(j.tipoRenda).toBe(TipoRenda.CLT)
			expect(j.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		})

		it('conta cada documento de renda enviado', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.CLT)
			j.registrarDocumentoDeRenda()
			j.registrarDocumentoDeRenda()
			expect(j.documentosEnviados).toBe(2)
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('não deixa enviar documento sem escolher o tipo de renda', () => {
			const j = ateIdentidadeConfirmada()
			expect(() => j.registrarDocumentoDeRenda()).toThrow(BaseError)
		})

		it('não deixa mandar para análise com documento faltando', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.AUTONOMO)
			j.registrarDocumentoDeRenda()
			expect(() => j.enviarParaAnalise()).toThrow(BaseError)
		})

		it('manda para análise com os quatro documentos', () => {
			expect(ateEmAnalise(TipoRenda.CLT).estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('não conta mais que quatro documentos', () => {
			expect(ateEmAnalise(TipoRenda.CLT).documentosEnviados).toBe(4)
		})
	})

	describe('desfecho da pré-aprovação', () => {
		it('aprovada libera a criação da conta', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoAprovada()
			expect(j.estado).toBe(EstadoJornada.CONTA_LIBERADA)
		})

		it('pendente volta para os documentos', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoPendente()
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		})

		it('pendente devolve uma vaga de documento', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoPendente()
			expect(j.documentosEnviados).toBe(3)
		})

		it('recusada encerra a jornada', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoRecusada()
			expect(j.estado).toBe(EstadoJornada.RECUSADA)
		})

		it('não deixa criar conta com pré-aprovação recusada', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoRecusada()
			expect(() => j.contaCriada()).toThrow(BaseError)
		})

		it('conta criada encerra o onboarding', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoAprovada()
			j.contaCriada()
			expect(j.estado).toBe(EstadoJornada.CONTA_CRIADA)
		})
	})

	describe('telaAtual', () => {
		it('CPF_INFORMADO abre a tela de análise', () => {
			expect(novaJornada().telaAtual()).toBe(TelaId.ANALISANDO)
		})

		it('BLOQUEADO_CORRETOR abre o resultado que precisa avaliar', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			expect(j.telaAtual()).toBe(TelaId.RESULTADO_PRECISA_AVALIAR)
		})

		it('FACE_FALHOU abre a tela de tentar de novo', () => {
			const j = novaJornada()
			j.serasaLiberou()
			j.documentoEnviado()
			j.faceFalhou()
			expect(j.telaAtual()).toBe(TelaId.FACE_NAO_DEU_CERTO)
		})

		it('CLT recém-escolhido abre a lista de contracheques', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.CLT)
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_CLT)
		})

		it('autônomo recém-escolhido abre a lista de extratos', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.AUTONOMO)
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_AUTONOMO)
		})

		it('autônomo com documento pendente continua na lista de extratos', () => {
			const j = ateIdentidadeConfirmada()
			j.escolherTipoRenda(TipoRenda.AUTONOMO)
			j.registrarDocumentoDeRenda()
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_AUTONOMO)
		})

		it('CONTA_CRIADA manda para Explorar', () => {
			const j = ateEmAnalise(TipoRenda.CLT)
			j.preAprovacaoAprovada()
			j.contaCriada()
			expect(j.telaAtual()).toBe(TelaId.EXPLORAR)
		})

		it('devolve uma tela para todos os estados', () => {
			for (const estado of Object.values(EstadoJornada)) {
				const j = Jornada.restore({
					id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
					clienteId: CLIENTE_ID,
					estado,
					tipoRenda: TipoRenda.CLT,
					documentosEnviados: 0,
				})
				expect(Object.values(TelaId)).toContain(j.telaAtual())
			}
		})
	})

	describe('restore', () => {
		it('reconstrói mantendo o estado e o id', () => {
			const j = Jornada.restore({
				id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.EM_ANALISE,
				tipoRenda: TipoRenda.AUTONOMO,
				documentosEnviados: 4,
			})

			expect(j.id.value).toBe('9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60')
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
			expect(j.documentosEnviados).toBe(4)
		})
	})
})
```

- [ ] **Step 4: Rodar o teste para confirmar que falha**

Run: `cd packages/api && bun test src/jornada/entities/Jornada.test.ts`
Expected: FAIL com `Cannot find module './Jornada'`

- [ ] **Step 5: Implementar a entidade**

`packages/api/src/jornada/entities/Jornada.ts`:

```typescript
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import type { DomainErrors } from '@jornada/errors'

const DOCUMENTOS_EXIGIDOS = 4

const TRANSICOES: Record<EstadoJornada, EstadoJornada[]> = {
	[EstadoJornada.CPF_INFORMADO]: [EstadoJornada.PODE_CONTINUAR, EstadoJornada.BLOQUEADO_CORRETOR],
	[EstadoJornada.PODE_CONTINUAR]: [EstadoJornada.DOCUMENTO_ENVIADO],
	[EstadoJornada.BLOQUEADO_CORRETOR]: [],
	[EstadoJornada.DOCUMENTO_ENVIADO]: [EstadoJornada.FACE_CONFIRMADA, EstadoJornada.FACE_FALHOU],
	[EstadoJornada.FACE_FALHOU]: [EstadoJornada.FACE_CONFIRMADA],
	[EstadoJornada.FACE_CONFIRMADA]: [EstadoJornada.IDENTIDADE_CONFIRMADA],
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: [EstadoJornada.TIPO_RENDA_ESCOLHIDO],
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: [EstadoJornada.DOCUMENTOS_PENDENTES],
	[EstadoJornada.DOCUMENTOS_PENDENTES]: [
		EstadoJornada.DOCUMENTOS_PENDENTES,
		EstadoJornada.EM_ANALISE,
	],
	[EstadoJornada.EM_ANALISE]: [
		EstadoJornada.APROVADA,
		EstadoJornada.PENDENTE,
		EstadoJornada.RECUSADA,
	],
	[EstadoJornada.APROVADA]: [EstadoJornada.CONTA_LIBERADA],
	[EstadoJornada.PENDENTE]: [EstadoJornada.DOCUMENTOS_PENDENTES],
	[EstadoJornada.RECUSADA]: [],
	[EstadoJornada.CONTA_LIBERADA]: [EstadoJornada.CONTA_CRIADA],
	[EstadoJornada.CONTA_CRIADA]: [],
}

const TELAS: Record<EstadoJornada, TelaId> = {
	[EstadoJornada.CPF_INFORMADO]: TelaId.ANALISANDO,
	[EstadoJornada.PODE_CONTINUAR]: TelaId.IDENTIDADE_INTRO,
	[EstadoJornada.BLOQUEADO_CORRETOR]: TelaId.RESULTADO_PRECISA_AVALIAR,
	[EstadoJornada.DOCUMENTO_ENVIADO]: TelaId.FACE_PREPARANDO,
	[EstadoJornada.FACE_FALHOU]: TelaId.FACE_NAO_DEU_CERTO,
	[EstadoJornada.FACE_CONFIRMADA]: TelaId.IDENTIDADE_CONFIRMADA,
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: TelaId.PREAPROVACAO_INTRO,
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: TelaId.DOCUMENTOS_CLT,
	[EstadoJornada.DOCUMENTOS_PENDENTES]: TelaId.DOCUMENTOS_CLT,
	[EstadoJornada.EM_ANALISE]: TelaId.PREAPROVACAO_EM_ANALISE,
	[EstadoJornada.APROVADA]: TelaId.PREAPROVACAO_APROVADA,
	[EstadoJornada.PENDENTE]: TelaId.PREAPROVACAO_PENDENTE,
	[EstadoJornada.RECUSADA]: TelaId.PREAPROVACAO_RECUSADA,
	[EstadoJornada.CONTA_LIBERADA]: TelaId.CONTA_LIBERADA,
	[EstadoJornada.CONTA_CRIADA]: TelaId.EXPLORAR,
}

const TELAS_DE_DOCUMENTO: EstadoJornada[] = [
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
]

export interface JornadaProps {
	id: string
	clienteId: string
	estado: EstadoJornada
	tipoRenda: TipoRenda | null
	documentosEnviados: number
}

export class Jornada extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private estadoAtual: EstadoJornada,
		private rendaEscolhida: TipoRenda | null,
		private enviados: number,
	) {
		super(id)
	}

	static create({ clienteId }: { clienteId: string }): Jornada {
		return new Jornada(new Id(), new Id(clienteId), EstadoJornada.CPF_INFORMADO, null, 0)
	}

	static restore(props: JornadaProps): Jornada {
		return new Jornada(
			new Id(props.id),
			new Id(props.clienteId),
			props.estado,
			props.tipoRenda,
			props.documentosEnviados,
		)
	}

	get estado(): EstadoJornada {
		return this.estadoAtual
	}

	get tipoRenda(): TipoRenda | null {
		return this.rendaEscolhida
	}

	get documentosEnviados(): number {
		return this.enviados
	}

	get documentosExigidos(): number {
		return DOCUMENTOS_EXIGIDOS
	}

	telaAtual(): TelaId {
		if (TELAS_DE_DOCUMENTO.includes(this.estadoAtual) && this.rendaEscolhida === TipoRenda.AUTONOMO) {
			return TelaId.DOCUMENTOS_AUTONOMO
		}
		return TELAS[this.estadoAtual]
	}

	serasaLiberou(): void {
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}

	serasaBloqueou(): void {
		this.transicionar(EstadoJornada.BLOQUEADO_CORRETOR)
	}

	documentoEnviado(): void {
		this.transicionar(EstadoJornada.DOCUMENTO_ENVIADO)
	}

	faceFalhou(): void {
		this.transicionar(EstadoJornada.FACE_FALHOU)
	}

	faceConfirmada(): void {
		this.transicionar(EstadoJornada.FACE_CONFIRMADA)
		this.transicionar(EstadoJornada.IDENTIDADE_CONFIRMADA)
	}

	escolherTipoRenda(tipo: TipoRenda): void {
		this.transicionar(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		this.rendaEscolhida = tipo
	}

	registrarDocumentoDeRenda(): void {
		if (this.rendaEscolhida === null) {
			throw new BaseError<DomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
		}
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
		this.enviados = Math.min(this.enviados + 1, DOCUMENTOS_EXIGIDOS)
	}

	enviarParaAnalise(): void {
		if (this.enviados < DOCUMENTOS_EXIGIDOS) {
			throw new BaseError<DomainErrors>('DOCUMENTOS_INCOMPLETOS')
		}
		this.transicionar(EstadoJornada.EM_ANALISE)
	}

	preAprovacaoAprovada(): void {
		this.transicionar(EstadoJornada.APROVADA)
		this.transicionar(EstadoJornada.CONTA_LIBERADA)
	}

	preAprovacaoPendente(): void {
		this.transicionar(EstadoJornada.PENDENTE)
		this.enviados = Math.max(this.enviados - 1, 0)
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
	}

	preAprovacaoRecusada(): void {
		this.transicionar(EstadoJornada.RECUSADA)
	}

	contaCriada(): void {
		this.transicionar(EstadoJornada.CONTA_CRIADA)
	}

	private transicionar(destino: EstadoJornada): void {
		if (!TRANSICOES[this.estadoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
		this.estadoAtual = destino
	}
}
```

`packages/api/src/jornada/entities/index.ts`:

```typescript
export * from './Jornada'
```

- [ ] **Step 6: Rodar o teste até passar**

Run: `cd packages/api && bun test src/jornada`
Expected: PASS, 32 testes

- [ ] **Step 7: Rodar tsc e lint**

Run: `bun x nx run api:tsc && bun run lint`
Expected: PASS nos dois

- [ ] **Step 8: Commit**

```bash
git add packages/api/src/jornada
git commit -m "feat(jornada): model the onboarding state machine"
```

---

### Task 5: Persistência da `Jornada`

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/jornada.ts`, `packages/api/src/jornada/repositories/{JornadaRepository,MockJornadaRepository,DrizzleJornadaRepository,index}.ts`, `packages/api/src/jornada/repositories/JornadaRepository.test.ts`, `packages/api/src/jornada/registry.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts`, `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `Jornada` da Task 4; `db`, `Transaction`, `InstanceRegistry` da Task 3
- Produces:
  - `abstract class JornadaRepository` com `findById(id, tx?)`, `findByClienteId(clienteId, tx?)`, `save(jornada, tx?)`
  - `INSTANCE_REGISTRY` de `@jornada/registry`
  - Tabela `jornada`

- [ ] **Step 1: Escrever a table**

`packages/api/src/shared/db/drizzle/schema/jornada.ts`:

```typescript
import { pgTable, uuid, varchar, integer, timestamp, index } from 'drizzle-orm/pg-core'

export const jornada = pgTable(
	'jornada',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id').notNull().unique(),
		estado: varchar('estado', { length: 32 }).notNull(),
		tipoRenda: varchar('tipo_renda', { length: 16 }),
		documentosEnviados: integer('documentos_enviados').notNull().default(0),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('jornada_cliente_id_idx').on(table.clienteId)],
)
```

O `unique()` no `clienteId` é a garantia no banco da regra que `IniciarJornada` checa na Task 6: um cliente tem no máximo uma jornada.

`packages/api/src/shared/db/drizzle/schema/index.ts`:

```typescript
export * from './jornada'
```

- [ ] **Step 2: Gerar e aplicar a migration**

Run: `bun run stack:up && bun x nx run api:migrate:create && bun x nx run api:migrate:dev`
Expected: um arquivo novo em `src/shared/db/drizzle/migrations/` e a table criada.

Confirmar: `docker exec dwaprova-postgres psql -U dwaprova -c '\d jornada'`

- [ ] **Step 3: Reativar o passo de migration no CI**

Em `.github/workflows/ci.yml`, descomentar `- run: bun x nx run api:migrate:dev`.

- [ ] **Step 4: Escrever o teste do repositório, que vai falhar**

`packages/api/src/jornada/repositories/JornadaRepository.test.ts`:

```typescript
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'bun:test'
import { TestBed } from '@test/support'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TipoRenda } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from './JornadaRepository'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('JornadaRepository', () => {
	let testBed: TestBed
	let repository: JornadaRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['jornada'],
		})
		repository = testBed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve null quando o cliente não tem jornada', async () => {
		expect(await repository.findByClienteId(CLIENTE_ID)).toBeNull()
	})

	it('salva e lê de volta pelo cliente', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida).not.toBeNull()
		expect(lida?.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(lida?.clienteId.value).toBe(CLIENTE_ID)
	})

	it('lê de volta pelo id', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)

		expect((await repository.findById(jornada.id.value))?.id.value).toBe(jornada.id.value)
	})

	it('preserva o estado avançado', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.escolherTipoRenda(TipoRenda.AUTONOMO)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(lida?.tipoRenda).toBe(TipoRenda.AUTONOMO)
		expect(lida?.documentosEnviados).toBe(1)
	})

	it('atualiza em vez de duplicar', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		await repository.save(jornada)
		jornada.serasaLiberou()
		await repository.save(jornada)

		const lida = await repository.findByClienteId(CLIENTE_ID)

		expect(lida?.id.value).toBe(jornada.id.value)
		expect(lida?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})
})
```

- [ ] **Step 5: Rodar para confirmar a falha**

Run: `cd packages/api && bun test src/jornada/repositories`
Expected: FAIL com `Cannot find module './JornadaRepository'`

- [ ] **Step 6: Escrever o token abstrato**

`packages/api/src/jornada/repositories/JornadaRepository.ts`:

```typescript
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Jornada } from '@jornada/entities'

export abstract class JornadaRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Jornada | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Jornada | null>
	abstract save(jornada: Jornada, tx?: Transaction): Promise<void>
}
```

- [ ] **Step 7: Escrever a implementação em memória**

`packages/api/src/jornada/repositories/MockJornadaRepository.ts`:

```typescript
import { injectable } from 'tsyringe-neo'
import type { Jornada } from '@jornada/entities'
import { JornadaRepository } from './JornadaRepository'

@injectable()
export class MockJornadaRepository extends JornadaRepository {
	private readonly registros = new Map<string, Jornada>()

	async findById(id: string): Promise<Jornada | null> {
		return this.registros.get(id) ?? null
	}

	async findByClienteId(clienteId: string): Promise<Jornada | null> {
		for (const jornada of this.registros.values()) {
			if (jornada.clienteId.value === clienteId) return jornada
		}
		return null
	}

	async save(jornada: Jornada): Promise<void> {
		this.registros.set(jornada.id.value, jornada)
	}
}
```

- [ ] **Step 8: Escrever a implementação em Drizzle**

`packages/api/src/jornada/repositories/DrizzleJornadaRepository.ts`:

```typescript
import { injectable } from 'tsyringe-neo'
import { eq } from 'drizzle-orm'
import { db } from '@shared/db/drizzle'
import { jornada as jornadaTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { Jornada } from '@jornada/entities'
import type { EstadoJornada, TipoRenda } from '@jornada/enums'
import { JornadaRepository } from './JornadaRepository'

type Row = typeof jornadaTable.$inferSelect

const toEntity = (row: Row): Jornada =>
	Jornada.restore({
		id: row.id,
		clienteId: row.clienteId,
		estado: row.estado as EstadoJornada,
		tipoRenda: row.tipoRenda as TipoRenda | null,
		documentosEnviados: row.documentosEnviados,
	})

@injectable()
export class DrizzleJornadaRepository extends JornadaRepository {
	async findById(id: string, tx?: Transaction): Promise<Jornada | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(jornadaTable).where(eq(jornadaTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByClienteId(clienteId: string, tx?: Transaction): Promise<Jornada | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(jornadaTable)
			.where(eq(jornadaTable.clienteId, clienteId))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async save(entity: Jornada, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		await conn
			.insert(jornadaTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				estado: entity.estado,
				tipoRenda: entity.tipoRenda,
				documentosEnviados: entity.documentosEnviados,
				updatedAt: new Date(),
			})
			.onConflictDoUpdate({
				target: jornadaTable.id,
				set: {
					estado: entity.estado,
					tipoRenda: entity.tipoRenda,
					documentosEnviados: entity.documentosEnviados,
					updatedAt: new Date(),
				},
			})
	}
}
```

`packages/api/src/jornada/repositories/index.ts`:

```typescript
export * from './JornadaRepository'
export * from './MockJornadaRepository'
export * from './DrizzleJornadaRepository'
```

- [ ] **Step 9: Escrever o registry**

`packages/api/src/jornada/registry.ts`:

```typescript
import type { InstanceRegistry } from '@shared/types/Registry'
import { JornadaRepository, MockJornadaRepository, DrizzleJornadaRepository } from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: JornadaRepository, instance: MockJornadaRepository }],
	integration: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }],
	real: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }],
}
```

- [ ] **Step 10: Rodar os testes até passar**

Run: `bun run stack:up && cd packages/api && bun test src/jornada`
Expected: PASS

- [ ] **Step 11: Commit**

```bash
git add packages/api/src .github/workflows/ci.yml
git commit -m "feat(jornada): persist the journey with drizzle and an in-memory double"
```

---

### Task 6: Usecases e rota `GET /jornada`

**Files:**
- Create: `packages/api/src/jornada/usecases/{IniciarJornada,ObterJornada,index}.ts`, `packages/api/src/jornada/usecases/{IniciarJornada,ObterJornada}.test.ts`
- Modify: `packages/api/src/jornada/registry.ts`, `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `JornadaRepository` da Task 5, `Handler` da Task 3
- Produces:
  - `IniciarJornada.execute({ clienteId })` → `{ jornadaId: string }`
  - `ObterJornada.execute({ clienteId })` → `{ estado, telaAtual, tipoRenda, documentosEnviados, documentosExigidos }`
  - `GET /jornada?clienteId=<uuid>` devolvendo esse objeto em JSON

O registro dos usecases no `INSTANCE_REGISTRY` acontece no Step 8A, depois que os dois
usecases existem. Registrá-los antes faria `registry.ts` importar um módulo inexistente, e
o primeiro teste falharia por erro de resolução em vez de pela ausência do usecase.

- [ ] **Step 2: Escrever o teste de `IniciarJornada`, que vai falhar**

`packages/api/src/jornada/usecases/IniciarJornada.test.ts`:

```typescript
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'bun:test'
import { TestBed } from '@test/support'
import { JornadaRepository } from '@jornada/repositories'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { BaseError } from '@shared/types/BaseError'
import { IniciarJornada } from './IniciarJornada'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('IniciarJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let iniciarJornada: IniciarJornada

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['jornada'],
		})
		repository = testBed.resolve(JornadaRepository)
		iniciarJornada = testBed.resolve(IniciarJornada)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria a jornada em CPF_INFORMADO', async () => {
		const { jornadaId } = await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		expect((await repository.findById(jornadaId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('recusa iniciar duas vezes para o mesmo cliente', async () => {
		await iniciarJornada.execute({ clienteId: CLIENTE_ID })

		const { error } = await tryCatchAsync(() => iniciarJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_JA_INICIADA')
	})

	it('recusa clienteId que não é uuid', async () => {
		const { error } = await tryCatchAsync(() => iniciarJornada.execute({ clienteId: 'nao-e-uuid' }))

		expect(error).not.toBeNull()
	})
})
```

- [ ] **Step 3: Rodar para confirmar a falha**

Run: `cd packages/api && bun test src/jornada/usecases/IniciarJornada.test.ts`
Expected: FAIL com `Cannot find module './IniciarJornada'`

- [ ] **Step 4: Implementar `IniciarJornada`**

`packages/api/src/jornada/usecases/IniciarJornada.ts`:

```typescript
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { Handler } from '@shared/types/Handler'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { Jornada } from '@jornada/entities'
import { JornadaRepository } from '@jornada/repositories'
import type { ApplicationErrors } from '@jornada/errors'

export const IniciarJornadaInputSchema = z.object({
	clienteId: z.uuid(),
})

export const IniciarJornadaOutputSchema = z.object({
	jornadaId: z.string(),
})

@injectable()
export class IniciarJornada extends Handler<
	typeof IniciarJornadaInputSchema,
	typeof IniciarJornadaOutputSchema
> {
	readonly name = 'iniciar_jornada'
	readonly inputSchema = IniciarJornadaInputSchema
	readonly outputSchema = IniciarJornadaOutputSchema

	constructor(private readonly jornadaRepository: JornadaRepository) {
		super()
	}

	protected async handle(input: this['input'], tx?: Transaction): Promise<this['output']> {
		return this.withTransaction(tx, async transaction => {
			const existente = await this.jornadaRepository.findByClienteId(input.clienteId, transaction)

			if (existente) {
				throw new BaseError<ApplicationErrors>('JORNADA_JA_INICIADA')
			}

			const jornada = Jornada.create({ clienteId: input.clienteId })
			await this.jornadaRepository.save(jornada, transaction)

			return { jornadaId: jornada.id.value }
		})
	}
}
```

Se a versão do Zod instalada não expuser `z.uuid()` no topo, trocar por `z.string().uuid()`. Confirmar com `bun x tsc`.

- [ ] **Step 5: Rodar até passar**

Run: `cd packages/api && bun test src/jornada/usecases/IniciarJornada.test.ts`
Expected: PASS

- [ ] **Step 6: Escrever o teste de `ObterJornada`, que vai falhar**

`packages/api/src/jornada/usecases/ObterJornada.test.ts`:

```typescript
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'bun:test'
import { TestBed } from '@test/support'
import { JornadaRepository } from '@jornada/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { BaseError } from '@shared/types/BaseError'
import { ObterJornada } from './ObterJornada'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

describe('ObterJornada', () => {
	let testBed: TestBed
	let repository: JornadaRepository
	let obterJornada: ObterJornada

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: ['jornada'],
		})
		repository = testBed.resolve(JornadaRepository)
		obterJornada = testBed.resolve(ObterJornada)
	})

	beforeEach(async () => {
		await testBed.reset()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('erra quando o cliente não tem jornada', async () => {
		const { error } = await tryCatchAsync(() => obterJornada.execute({ clienteId: CLIENTE_ID }))

		expect((error as BaseError).code).toBe('JORNADA_NAO_ENCONTRADA')
	})

	it('devolve estado e tela de quem acabou de informar o CPF', async () => {
		await repository.save(Jornada.create({ clienteId: CLIENTE_ID }))

		const out = await obterJornada.execute({ clienteId: CLIENTE_ID })

		expect(out.estado).toBe(EstadoJornada.CPF_INFORMADO)
		expect(out.telaAtual).toBe(TelaId.ANALISANDO)
		expect(out.tipoRenda).toBeNull()
		expect(out.documentosEnviados).toBe(0)
		expect(out.documentosExigidos).toBe(4)
	})

	it('devolve a tela de extratos para autônomo com documento pendente', async () => {
		const jornada = Jornada.create({ clienteId: CLIENTE_ID })
		jornada.serasaLiberou()
		jornada.documentoEnviado()
		jornada.faceConfirmada()
		jornada.escolherTipoRenda(TipoRenda.AUTONOMO)
		jornada.registrarDocumentoDeRenda()
		await repository.save(jornada)

		const out = await obterJornada.execute({ clienteId: CLIENTE_ID })

		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_AUTONOMO)
		expect(out.tipoRenda).toBe(TipoRenda.AUTONOMO)
		expect(out.documentosEnviados).toBe(1)
	})
})
```

- [ ] **Step 7: Rodar para confirmar a falha**

Run: `cd packages/api && bun test src/jornada/usecases/ObterJornada.test.ts`
Expected: FAIL com `Cannot find module './ObterJornada'`

- [ ] **Step 8: Implementar `ObterJornada`**

`packages/api/src/jornada/usecases/ObterJornada.ts`:

```typescript
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { Handler } from '@shared/types/Handler'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { JornadaRepository } from '@jornada/repositories'
import { EstadoJornada, TelaId, TipoRenda } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'

export const ObterJornadaInputSchema = z.object({
	clienteId: z.uuid(),
})

export const ObterJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
	tipoRenda: z.enum(TipoRenda).nullable(),
	documentosEnviados: z.number(),
	documentosExigidos: z.number(),
})

@injectable()
export class ObterJornada extends Handler<
	typeof ObterJornadaInputSchema,
	typeof ObterJornadaOutputSchema
> {
	readonly name = 'obter_jornada'
	readonly inputSchema = ObterJornadaInputSchema
	readonly outputSchema = ObterJornadaOutputSchema

	constructor(private readonly jornadaRepository: JornadaRepository) {
		super()
	}

	protected async handle(input: this['input'], tx?: Transaction): Promise<this['output']> {
		const jornada = await this.jornadaRepository.findByClienteId(input.clienteId, tx)

		if (!jornada) {
			throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
		}

		return {
			estado: jornada.estado,
			telaAtual: jornada.telaAtual(),
			tipoRenda: jornada.tipoRenda,
			documentosEnviados: jornada.documentosEnviados,
			documentosExigidos: jornada.documentosExigidos,
		}
	}
}
```

`packages/api/src/jornada/usecases/index.ts`:

```typescript
export * from './IniciarJornada'
export * from './ObterJornada'
```

Em Zod 4, `z.enum()` aceita enum nativo do TypeScript; em Zod 3 o equivalente é `z.nativeEnum()`. Se o `tsc` reclamar, trocar para `z.nativeEnum`.

- [ ] **Step 8A: Registrar os usecases no registry**

Agora que os dois usecases existem, `packages/api/src/jornada/registry.ts` passa a ser:

```typescript
import type { InstanceRegistry } from '@shared/types/Registry'
import { JornadaRepository, MockJornadaRepository, DrizzleJornadaRepository } from './repositories'
import { IniciarJornada, ObterJornada } from './usecases'

const usecases = [
	{ token: IniciarJornada, instance: IniciarJornada },
	{ token: ObterJornada, instance: ObterJornada },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: JornadaRepository, instance: MockJornadaRepository }, ...usecases],
	integration: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
	real: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }, ...usecases],
}
```

- [ ] **Step 9: Rodar até passar**

Run: `cd packages/api && bun test src/jornada`
Expected: PASS em todos os arquivos do agregado

- [ ] **Step 10: Expor a rota**

`packages/api/src/index.ts` — substituir pelo conteúdo abaixo:

```typescript
import 'reflect-metadata'
import { container } from 'tsyringe-neo'
import { BaseError } from '@shared/types/BaseError'
import { registerAll } from '@shared/types/Registry'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { ObterJornada } from '@jornada/usecases'

registerAll(container, INSTANCE_REGISTRY.real)

const obterJornada = container.resolve(ObterJornada)
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({
	port,
	async fetch(request) {
		const url = new URL(request.url)

		if (url.pathname === '/health') {
			return Response.json({ status: 'ok' })
		}

		if (url.pathname === '/jornada' && request.method === 'GET') {
			const clienteId = url.searchParams.get('clienteId')

			if (!clienteId) {
				return Response.json({ error: 'CLIENTE_ID_OBRIGATORIO' }, { status: 400 })
			}

			try {
				return Response.json(await obterJornada.execute({ clienteId }))
			} catch (error) {
				if (error instanceof BaseError && error.code === 'JORNADA_NAO_ENCONTRADA') {
					return Response.json({ error: error.code }, { status: 404 })
				}
				return Response.json({ error: 'ERRO_INESPERADO' }, { status: 400 })
			}
		}

		return new Response('Not Found', { status: 404 })
	},
})

console.log(`api ouvindo em http://localhost:${server.port}`)
```

- [ ] **Step 11: Testar a rota à mão**

```bash
bun run stack:up
bun x nx run api:migrate:dev
bun x nx run api:dev &
sleep 3
curl -s localhost:3333/health
curl -s -w ' [%{http_code}]\n' 'localhost:3333/jornada?clienteId=3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
```

Expected: `{"status":"ok"}` e depois `{"error":"JORNADA_NAO_ENCONTRADA"} [404]`, porque não há jornada no banco.

- [ ] **Step 12: Rodar a verificação completa**

Run: `bun run lint && bun x nx run-many -t tsc && bun x nx run-many -t test`
Expected: PASS nos três

- [ ] **Step 13: Commit**

```bash
git add packages/api/src
git commit -m "feat(jornada): expose the current screen through GET /jornada"
```

---

### Task 7: Documentação e fechamento

**Files:**
- Create: `README.md`, `CLAUDE.md`, `.github/CODEOWNERS`

**Interfaces:**
- Consumes: tudo das tasks anteriores
- Produces: nada consumido por código

- [ ] **Step 0: Criar o `.github/CODEOWNERS`**

```
*                      @GabrielFpaiva
packages/api/          @GabrielFpaiva
docs/                  @GabrielFpaiva
```

As linhas do Pablo entram no plano do `packages/site`, quando existirem `app/(marketing)/` e `app/dwhub/` para dividir. Criar o arquivo agora deixa o mecanismo pronto e evita que o primeiro PR do site chegue sem revisor definido.

- [ ] **Step 1: Escrever o `README.md`**

````markdown
# DW Aprova

Monorepo do aplicativo DW Aprova e do painel DW Hub.

## Como rodar

```bash
bun install
cp .env.example .env
bun run stack:up
bun x nx run api:migrate:dev
bun x nx run api:dev
```

A API sobe em http://localhost:3333.

## Comandos

| Comando | O que faz |
|---|---|
| `bun run tsc` | Checagem de tipos em todos os packages |
| `bun run test` | Testes de todos os packages |
| `bun run lint` | Biome em modo erro |
| `bun run stack:up` | Sobe o Postgres local na porta 5437 |
| `bun run stack:reset` | Derruba o Postgres e apaga o volume |

## Estrutura

```
packages/api    Bun + Drizzle, organizado por agregado
docker          Postgres local
docs            Specs e planos
```

## Documentos

- Arquitetura: `docs/superpowers/specs/2026-09-02-dw-aprova-arquitetura-design.md`
- Plano em execução: `docs/superpowers/plans/2026-09-02-fundacao-monorepo-e-jornada.md`
````

- [ ] **Step 2: Escrever o `CLAUDE.md` do projeto**

````markdown
# DW Aprova — instruções do projeto

## Padrão de código

Ao criar um agregado novo, espelhar `packages/api/src/jornada/`:

```
entities/      regra de negócio, com o .test.ts ao lado
objects/       value objects
enums/         estados e listas fechadas
errors/        DomainErrors e ApplicationErrors
usecases/      um arquivo por caso de uso, estendendo Handler
repositories/  token abstrato + Mock* + Drizzle*
controllers/   uma ação por arquivo
handlers/      external.ts (público) e internal.ts (hub)
registry.ts    wiring mock / integration / real
```

## Convenções

- Nome de arquivo, tipo e função em inglês. Texto do usuário em português.
- Commits em inglês. Nunca usar trailer `Co-Authored-By` — há hook que bloqueia.
- Postgres local na porta 5437. Não usar 5432 nem 5433, que são de outros projetos.
- Teste antes da implementação nas entidades e nos usecases.
- Nenhum arquivo vem do repositório `Medscall/monorepo`: é de outra empresa.

## Onde olhar antes de mexer

- `docs/superpowers/specs/` — decisões de arquitetura e o porquê
- `packages/api/src/jornada/entities/Jornada.ts` — a máquina de estados do onboarding
````

- [ ] **Step 3: Rodar a verificação completa**

Run: `bun run lint && bun x nx run-many -t tsc && bun x nx run-many -t test`
Expected: PASS nos três

- [ ] **Step 4: Commit e push**

```bash
git add README.md CLAUDE.md docs
git commit -m "docs: add project readme and contributor guide"
git push -u origin main
```

- [ ] **Step 5: Confirmar o CI verde**

Run: `gh run list --limit 1`
Expected: workflow `CI` com conclusão `success`.

---

## Próximos planos

Este entrega o esqueleto e o agregado `jornada`. Os seguintes vêm um por vez:

2. Better Auth e o agregado `cliente` — login por CPF, papéis, recuperação de senha
3. Agregado `identidade` com adaptador fake de prova de vida
4. Agregado `credito`, Serasa real e upload no R2
5. `packages/sdk` gerado do OpenAPI
6. `packages/app` em Vite consumindo o SDK, telas na ordem do Pencil
7. `packages/site` com a landing e o `/dwhub`
8. Deploy: Neon, Render e Vercel
9. Capacitor e submissão nas lojas
