# Task 29, frente 1 — código antes do token: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o app do cliente só recebe token depois de provar posse do e-mail com um código, e renova a sessão com um refresh token de 30 dias; o Hub ganha "Editar contato" para o caso do cliente cadastrado sem e-mail.

**Architecture:** agregado novo `packages/api/src/identificacao/` com duas entidades (`DesafioDeIdentificacao`, `SessaoDoApp`), seus repositórios (Mock + Drizzle), a porta `EnvioDeCodigo` (implementação por e-mail sobre o `EmailProvider`) e cinco usecases públicos. O `IdentificarCliente` sai de `cliente/` e renasce em `identificacao/` sem emitir token. A criação do cliente, do lead e a atribuição do corretor do link passam para o `VerificarCodigo`. No Hub, `PATCH /clientes/:id/contato` e um diálogo no detalhe do cliente.

**Tech Stack:** Bun, Hono, Drizzle (Postgres 5437), tsyringe-neo, zod, jose; Next 16 no Hub, Storybook e a régua `fidelity`.

**Spec:** `docs/superpowers/specs/2026-10-15-task-29-codigo-antes-do-token-design.md`

## Global Constraints

- Testes da API **de dentro de `packages/api`** com `bun test`, Postgres local na **5437**. Nunca `bun run test` da raiz (o `.env` da raiz é o Supabase remoto).
- Código de **6 dígitos**, válido por **10 minutos**, **5 tentativas** por desafio, **3 envios por CPF por hora** (contando o primeiro envio e os reenvios).
- Refresh token de **30 dias**, com rotação. O token curto (`shared/auth/tokenDeCliente.ts`, 30 min) **não muda**.
- Código e refresh token guardados **só em hash sha256**, nunca em claro, nem no banco nem no log nem na auditoria.
- Toda rota nova do app atrás de `portaDoApp` (camada 1, `APP_DO_CLIENTE_ABERTO`) e do rate limit por IP da identificação.
- Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.
- `biome check --write` **só nos caminhos que você mexeu**.
- Domínio em português, infraestrutura em inglês; texto ao usuário em português.
- Commits em inglês, **sem** `Co-Authored-By`, sem `Claude-Session:`, sem rodapé "Generated with Claude Code". O último commit de cada push com autor e committer `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`.
- Migration só aditiva (o release do Actions aplica sozinha). Nunca aplicar em produção à mão.
- Antes de abrir a PR: skill `revisar-pr` sobre o diff contra a `main`.

## Review Focus

1. **Dois desafios abertos para o mesmo CPF** (o app chamou a identificação duas vezes): verificar o código do primeiro depois de o segundo existir tem que funcionar só se o primeiro ainda vale; os dois não podem criar dois clientes. Teste na Task 7 ("dois desafios do mesmo CPF desconhecido verificados criam um cliente só").
2. **Código com espaço ou zero à esquerda** (`" 012345"`, `012345` colado do e-mail): o schema apara espaço e exige 6 dígitos como string, nunca número (o zero à esquerda some num `number`). Teste na Task 2 e na Task 7.
3. **Reenviar depois de esgotar as tentativas:** o reenvio de um desafio esgotado ou expirado é `DESAFIO_EXPIRADO`, não ressuscita o desafio. Teste na Task 2.
4. **Renovar com o mesmo refresh duas vezes em paralelo** (o app repete a requisição): o segundo uso é reaproveitamento e derruba tudo. É o comportamento pedido, e o teste fixa isso para ninguém "consertar" depois. Teste na Task 9.
5. **E-mail informado com maiúsculas/espaço** (`" Maria@Gmail.com "`): vai normalizado (`EmailSchema` apara e põe em minúsculas) para o desafio e para o cadastro, e o mascarado sai de cima do normalizado. Teste na Task 8.

---

## Mapa de arquivos

**Criar**
- `packages/api/src/shared/db/drizzle/schema/identificacao.ts` — tabelas `desafio_de_identificacao` e `sessao_do_app`.
- `packages/api/src/shared/db/drizzle/migrations/0072_identificacao.sql` (+ `meta/` gerado pelo drizzle-kit).
- `packages/api/src/identificacao/`
  - `enums/CanalDoCodigo.ts`, `enums/index.ts`
  - `errors/index.ts`
  - `objects/codigo.ts` (gerar código, hash, mascarar e-mail), `objects/index.ts`, `objects/codigo.test.ts`
  - `entities/DesafioDeIdentificacao.ts` (+ `.test.ts`), `entities/SessaoDoApp.ts` (+ `.test.ts`), `entities/index.ts`
  - `repositories/DesafioRepository.ts`, `MockDesafioRepository.ts`, `DrizzleDesafioRepository.ts`, `SessaoRepository.ts`, `MockSessaoRepository.ts`, `DrizzleSessaoRepository.ts`, `Repositorios.test.ts`, `index.ts`
  - `envio/EnvioDeCodigo.ts`, `envio/EnvioDeCodigoPorEmail.ts`, `envio/index.ts`
  - `usecases/IdentificarCliente.ts`, `InformarContato.ts`, `ReenviarCodigo.ts`, `VerificarCodigo.ts`, `RenovarSessao.ts`, `index.ts`, e um `.test.ts` por usecase
  - `handlers/external.ts`, `handlers/index.ts`, `handlers/Identificacao.http.test.ts`
  - `registry.ts`
- `packages/api/src/cliente/usecases/EditarContatoDoCliente.ts` (+ `.test.ts`)
- `packages/site/components/hub/DialogoDeContato.tsx` (+ `.test.tsx`, `.stories.tsx`)

**Modificar**
- `packages/api/src/shared/db/drizzle/schema/index.ts` — exportar o schema novo.
- `packages/api/tests/support/semear.ts` — `TABELAS` ganha `sessao_do_app` e `desafio_de_identificacao`.
- `packages/api/src/index.ts` — registry e rotas do módulo novo; sai o `clienteExterno`.
- `packages/api/src/cliente/handlers/external.ts` — apagado (a rota muda de módulo); `handlers/index.ts` deixa de exportá-lo.
- `packages/api/src/cliente/usecases/IdentificarCliente.ts` e `.test.ts` — apagados (renascem em `identificacao/`).
- `packages/api/src/cliente/usecases/index.ts`, `cliente/registry.ts`, `cliente/handlers/internal.ts`, `cliente/errors/index.ts`.
- `packages/api/src/shared/http/middlewares/PortaDoApp.http.test.ts` — importar as rotas de `@identificacao/handlers`.
- `packages/api/src/titular/usecases/CorrigirDados.ts` (+ teste) — derruba as sessões quando o e-mail muda.
- `packages/api/src/hub/usecases/DetalheDoCliente.ts` (+ teste) — `temEmail`.
- `packages/site/components/hub/gerente/conectadas/ClienteConectada.tsx` e o componente de tela `Cliente` — ação "Editar contato".
- `design/dw-hub.pen`, `fidelity.config.json` — o diálogo.
- `docs/BACKLOG.md`, `docs/estado-do-projeto.md`.

---

### Task 1: Schema e migration

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/identificacao.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0072_identificacao.sql` (gerada)
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts`
- Modify: `packages/api/tests/support/semear.ts` (`TABELAS`)
- Test: `packages/api/src/identificacao/schema.test.ts`

**Interfaces:**
- Produces: tabelas Drizzle `desafioDeIdentificacao` e `sessaoDoApp`, enum `canalDoCodigo` (`'EMAIL'`).

- [ ] **Step 1: Escrever o teste de constraint (falha: a tabela não existe)**

```ts
// packages/api/src/identificacao/schema.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { createHash, randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { semearCliente, TABELAS, truncar } from '@test/support'

const hash = (v: string) => createHash('sha256').update(v).digest('hex')

describe('schema da identificação', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCliente()
	})
	afterAll(() => truncar(TABELAS))

	it('o refresh hash é único', async () => {
		const linha = { clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731', refreshHash: hash('r'), expiraEm: new Date() }
		await db.insert(sessaoDoApp).values({ id: randomUUID(), ...linha })
		const [, erro] = await tryCatchAsync(() => db.insert(sessaoDoApp).values({ id: randomUUID(), ...linha }))
		expect(erro).toBeTruthy()
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao/schema.test.ts`
Expected: FAIL (import `sessaoDoApp` inexistente).

- [ ] **Step 3: Escrever o schema**

```ts
// packages/api/src/shared/db/drizzle/schema/identificacao.ts
import { index, integer, pgEnum, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'

export const canalDoCodigo = pgEnum('canal_do_codigo', ['EMAIL'])

/**
 * O desafio da identificação do app (task 29, frente 1): um código mandado a um contato antes de o token sair.
 *
 * `cpf_hash` e não o CPF: o desafio vive antes de o cliente existir, e a contagem de envios por hora só precisa
 * saber "o mesmo CPF". `codigo_hash` porque o código é credencial por 10 minutos. `cliente_id` nulo é o CPF
 * desconhecido, que só vira cliente na verificação; `destino` nulo é o desconhecido que ainda não informou o e-mail.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como no resto.
 */
export const desafioDeIdentificacao = pgTable(
	'desafio_de_identificacao',
	{
		id: uuid('id').primaryKey(),
		cpfHash: varchar('cpf_hash', { length: 64 }).notNull(),
		clienteId: uuid('cliente_id').references(() => cliente.id),
		canal: canalDoCodigo('canal').notNull(),
		destino: varchar('destino', { length: 160 }),
		codigoHash: varchar('codigo_hash', { length: 64 }),
		tentativas: integer('tentativas').notNull().default(0),
		envios: integer('envios').notNull().default(0),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		verificadoEm: timestamp('verificado_em', { withTimezone: true }),
		criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
		/** O último envio, para a contagem de envios por CPF por hora. */
		enviadoEm: timestamp('enviado_em', { withTimezone: true }),
	},
	table => [index('desafio_cpf_enviado_idx').on(table.cpfHash, table.enviadoEm)],
).enableRLS()

/**
 * A sessão do app: o refresh token de 30 dias, em hash. Renovar cria a seguinte e marca esta como substituída;
 * usar de novo uma substituída é sinal de token roubado e revoga todas as do cliente (`SessaoDoApp`).
 */
export const sessaoDoApp = pgTable(
	'sessao_do_app',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		refreshHash: varchar('refresh_hash', { length: 64 }).notNull(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		revogadaEm: timestamp('revogada_em', { withTimezone: true }),
		substituidaPor: uuid('substituida_por'),
		criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('sessao_refresh_hash_unico').on(table.refreshHash),
		index('sessao_cliente_idx').on(table.clienteId),
	],
).enableRLS()
```

Adicionar `export * from './identificacao'` em `schema/index.ts` (ordem alfabética). Em `tests/support/semear.ts`, pôr `'sessao_do_app'` e `'desafio_de_identificacao'` logo antes de `'dispositivo'` em `TABELAS`.

- [ ] **Step 4: Gerar e aplicar a migration local**

Run (de `packages/api`):
```bash
bun x drizzle-kit generate --config=drizzle.config.ts --name=identificacao
DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts
```
Expected: `migrations/0072_identificacao.sql` só com `CREATE TYPE`, `CREATE TABLE`, `CREATE INDEX`, `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` e FKs. Abrir o `.sql` e conferir que não há `DROP` nem `ALTER COLUMN`. Pôr no topo: `-- Task 29, frente 1: o desafio da identificação e a sessão do app.`

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/identificacao/schema.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/shared/db/drizzle packages/api/tests/support/semear.ts packages/api/src/identificacao/schema.test.ts
git commit -m "feat(api): add identification challenge and app session tables (task 29)"
```

---

### Task 2: Código, hash e `DesafioDeIdentificacao`

**Files:**
- Create: `packages/api/src/identificacao/enums/CanalDoCodigo.ts`, `enums/index.ts`
- Create: `packages/api/src/identificacao/errors/index.ts`
- Create: `packages/api/src/identificacao/objects/codigo.ts`, `objects/index.ts`, `objects/codigo.test.ts`
- Create: `packages/api/src/identificacao/entities/DesafioDeIdentificacao.ts`, `entities/index.ts`
- Test: `packages/api/src/identificacao/entities/DesafioDeIdentificacao.test.ts`

**Interfaces:**
- Produces:
  - `enum CanalDoCodigo { EMAIL = 'EMAIL' }`
  - `type DomainErrors = 'CODIGO_INVALIDO' | 'DESAFIO_EXPIRADO' | 'DESAFIO_INVALIDO'`
  - `type ApplicationErrors = 'IDENTIFICACAO_EM_EXCESSO' | 'SESSAO_INVALIDA' | 'DESAFIO_INVALIDO'`
  - `CodigoSchema: z.ZodString` (apara, exatamente 6 dígitos)
  - `gerarCodigo(): string`, `hashDe(valor: string): string`, `mascararEmail(email: string): string`
  - `VALIDADE_DO_CODIGO_MS = 10 * 60_000`, `TENTATIVAS_POR_DESAFIO = 5`
  - `class DesafioDeIdentificacao` com `static abrir({ cpf, clienteId, destino, agora })`, `static restore(props)`, `enviarCodigo(codigo, agora)`, `informarContato(email, agora)`, `verificar(codigo, agora)`, getters `cpfHash`, `clienteId`, `destino`, `tentativasRestantes`, `props()`.

- [ ] **Step 1: Escrever os testes**

```ts
// packages/api/src/identificacao/objects/codigo.test.ts
import { describe, expect, it } from 'bun:test'
import { CodigoSchema, gerarCodigo, hashDe, mascararEmail } from './codigo'

describe('código da identificação', () => {
	it('tem 6 dígitos e preserva o zero à esquerda', () => {
		for (let i = 0; i < 200; i++) expect(gerarCodigo()).toMatch(/^\d{6}$/)
		expect(CodigoSchema.parse(' 012345 ')).toBe('012345')
		expect(CodigoSchema.safeParse('12345').success).toBe(false)
		expect(CodigoSchema.safeParse('12a456').success).toBe(false)
	})

	it('o hash é sha256 em hex e não contém o valor', () => {
		const h = hashDe('012345')
		expect(h).toMatch(/^[0-9a-f]{64}$/)
		expect(h).not.toContain('012345')
	})

	it('mascara o e-mail: primeira letra e domínio', () => {
		expect(mascararEmail('maria@gmail.com')).toBe('m***@gmail.com')
		expect(mascararEmail('a@dw.com.br')).toBe('a***@dw.com.br')
	})
})
```

```ts
// packages/api/src/identificacao/entities/DesafioDeIdentificacao.test.ts
import { describe, expect, it } from 'bun:test'
import { tryCatch } from '@shared/utils/TryCatch'
import { hashDe } from '../objects'
import { DesafioDeIdentificacao } from './DesafioDeIdentificacao'

const T0 = new Date('2026-10-15T12:00:00Z')
const depois = (ms: number) => new Date(T0.getTime() + ms)
const CPF = '52998224725'

function comCodigo(codigo = '123456') {
	const d = DesafioDeIdentificacao.abrir({ cpf: CPF, clienteId: null, destino: 'maria@gmail.com', agora: T0 })
	d.enviarCodigo(codigo, T0)
	return d
}

const codigoDoErro = (fn: () => unknown) => (tryCatch(fn)[1] as { code?: string } | null)?.code

describe('DesafioDeIdentificacao', () => {
	it('guarda só o hash do CPF e do código', () => {
		const d = comCodigo()
		expect(d.cpfHash).toBe(hashDe(CPF))
		expect(JSON.stringify(d.props())).not.toContain('123456')
		expect(JSON.stringify(d.props())).not.toContain(CPF)
	})

	it('o código certo verifica, uma vez só', () => {
		const d = comCodigo()
		d.verificar('123456', depois(1000))
		expect(codigoDoErro(() => d.verificar('123456', depois(2000)))).toBe('DESAFIO_EXPIRADO')
	})

	it('o código errado conta tentativa e devolve as que sobram', () => {
		const d = comCodigo()
		expect(codigoDoErro(() => d.verificar('000000', depois(1000)))).toBe('CODIGO_INVALIDO')
		expect(d.tentativasRestantes).toBe(4)
	})

	it('esgota em 5 tentativas: depois disso nem o código certo vale', () => {
		const d = comCodigo()
		for (let i = 0; i < 5; i++) codigoDoErro(() => d.verificar('000000', depois(1000)))
		expect(codigoDoErro(() => d.verificar('123456', depois(1000)))).toBe('DESAFIO_EXPIRADO')
	})

	it('expira em 10 minutos', () => {
		const d = comCodigo()
		expect(codigoDoErro(() => d.verificar('123456', depois(10 * 60_000 + 1)))).toBe('DESAFIO_EXPIRADO')
	})

	it('o reenvio invalida o código anterior e renova a validade', () => {
		const d = comCodigo('111111')
		d.enviarCodigo('222222', depois(9 * 60_000))
		expect(codigoDoErro(() => d.verificar('111111', depois(9 * 60_000 + 1)))).toBe('CODIGO_INVALIDO')
		d.verificar('222222', depois(18 * 60_000))
	})

	it('reenviar um desafio esgotado ou expirado não o ressuscita', () => {
		const esgotado = comCodigo()
		for (let i = 0; i < 5; i++) codigoDoErro(() => esgotado.verificar('000000', depois(1000)))
		expect(codigoDoErro(() => esgotado.enviarCodigo('999999', depois(2000)))).toBe('DESAFIO_EXPIRADO')

		const vencido = comCodigo()
		expect(codigoDoErro(() => vencido.enviarCodigo('999999', depois(10 * 60_000 + 1)))).toBe('DESAFIO_EXPIRADO')
	})

	it('verificar sem código enviado é desafio inválido', () => {
		const d = DesafioDeIdentificacao.abrir({ cpf: CPF, clienteId: null, destino: null, agora: T0 })
		expect(codigoDoErro(() => d.verificar('123456', depois(1000)))).toBe('DESAFIO_INVALIDO')
	})

	it('só o desafio de CPF desconhecido aceita contato, e uma vez', () => {
		const conhecido = DesafioDeIdentificacao.abrir({
			cpf: CPF,
			clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
			destino: 'cadastro@gmail.com',
			agora: T0,
		})
		expect(codigoDoErro(() => conhecido.informarContato('outro@gmail.com', T0))).toBe('DESAFIO_INVALIDO')

		const novo = DesafioDeIdentificacao.abrir({ cpf: CPF, clienteId: null, destino: null, agora: T0 })
		novo.informarContato('maria@gmail.com', T0)
		expect(novo.destino).toBe('maria@gmail.com')
		expect(codigoDoErro(() => novo.informarContato('outra@gmail.com', T0))).toBe('DESAFIO_INVALIDO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao`
Expected: FAIL (módulos inexistentes).

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/enums/CanalDoCodigo.ts
/** Por onde o código vai. Só e-mail hoje; o SMS entra como outro valor, sem mudar o contrato (decisão de 15/10). */
export enum CanalDoCodigo {
	EMAIL = 'EMAIL',
}
```
```ts
// packages/api/src/identificacao/enums/index.ts
export * from './CanalDoCodigo'
```
```ts
// packages/api/src/identificacao/errors/index.ts
export type DomainErrors = 'CODIGO_INVALIDO' | 'DESAFIO_EXPIRADO' | 'DESAFIO_INVALIDO'

/**
 * `IDENTIFICACAO_EM_EXCESSO` é o mesmo código da camada 2 (`@cliente/errors`): o app trata um só 429.
 * `SESSAO_INVALIDA` não diz se o refresh venceu, foi revogado ou reaproveitado: o app volta para o CPF nos três.
 */
export type ApplicationErrors = 'IDENTIFICACAO_EM_EXCESSO' | 'SESSAO_INVALIDA' | 'DESAFIO_INVALIDO'
```
```ts
// packages/api/src/identificacao/objects/codigo.ts
import { createHash, randomInt } from 'node:crypto'
import { z } from 'zod'

export const VALIDADE_DO_CODIGO_MS = 10 * 60_000
export const TENTATIVAS_POR_DESAFIO = 5
export const ENVIOS_POR_CPF_POR_HORA = 3

/** String, nunca número: o zero à esquerda do código colado do e-mail sumiria. */
export const CodigoSchema = z.string().trim().regex(/^\d{6}$/)

/** `randomInt` do `crypto`, não `Math.random`: o código é credencial. */
export function gerarCodigo(): string {
	return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function hashDe(valor: string): string {
	return createHash('sha256').update(valor).digest('hex')
}

/** "m***@gmail.com": a primeira letra e o domínio, para a pessoa reconhecer o próprio e-mail e mais ninguém. */
export function mascararEmail(email: string): string {
	const [local, dominio] = email.split('@')
	return `${(local ?? '').slice(0, 1)}***@${dominio ?? ''}`
}
```
```ts
// packages/api/src/identificacao/objects/index.ts
export * from './codigo'
```
```ts
// packages/api/src/identificacao/entities/DesafioDeIdentificacao.ts
import { CanalDoCodigo } from '@identificacao/enums'
import type { DomainErrors } from '@identificacao/errors'
import { hashDe, TENTATIVAS_POR_DESAFIO, VALIDADE_DO_CODIGO_MS } from '@identificacao/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface DesafioProps {
	id: string
	cpfHash: string
	clienteId: string | null
	canal: CanalDoCodigo
	destino: string | null
	codigoHash: string | null
	tentativas: number
	envios: number
	expiraEm: Date
	verificadoEm: Date | null
	enviadoEm: Date | null
}

/**
 * O desafio da identificação do app (task 29, frente 1). Guarda as regras do código: vale 10 minutos, aceita 5
 * tentativas e verifica uma vez só. O reenvio troca o código e renova a validade, mas não ressuscita um desafio
 * vencido ou esgotado: aí a pessoa recomeça pelo CPF.
 *
 * `clienteId` nulo é o CPF desconhecido, o único que aceita contato do chamador (`informarContato`). O conhecido
 * já nasce com o destino do cadastro, e o código nunca vai para outro lugar.
 */
export class DesafioDeIdentificacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly cpfHash: string,
		readonly clienteId: string | null,
		readonly canal: CanalDoCodigo,
		private destinoAtual: string | null,
		private codigoHash: string | null,
		private tentativas: number,
		private envios: number,
		private expiraEm: Date,
		private verificadoEm: Date | null,
		private enviadoEm: Date | null,
	) {
		super(id)
	}

	static abrir({
		cpf,
		clienteId,
		destino,
		agora,
	}: {
		cpf: string
		clienteId: string | null
		destino: string | null
		agora: Date
	}): DesafioDeIdentificacao {
		return new DesafioDeIdentificacao(
			new Id(),
			hashDe(cpf),
			clienteId,
			CanalDoCodigo.EMAIL,
			destino,
			null,
			0,
			0,
			new Date(agora.getTime() + VALIDADE_DO_CODIGO_MS),
			null,
			null,
		)
	}

	static restore(p: DesafioProps): DesafioDeIdentificacao {
		return new DesafioDeIdentificacao(
			new Id(p.id),
			p.cpfHash,
			p.clienteId,
			p.canal,
			p.destino,
			p.codigoHash,
			p.tentativas,
			p.envios,
			p.expiraEm,
			p.verificadoEm,
			p.enviadoEm,
		)
	}

	get destino(): string | null {
		return this.destinoAtual
	}

	get tentativasRestantes(): number {
		return Math.max(0, TENTATIVAS_POR_DESAFIO - this.tentativas)
	}

	/** O e-mail do CPF desconhecido. Uma vez só: trocar o destino depois do envio seria mandar o código a outro. */
	informarContato(email: string, agora: Date): void {
		this.exigirVivo(agora)
		if (this.clienteId !== null || this.destinoAtual !== null)
			throw new BaseError<DomainErrors>('DESAFIO_INVALIDO', { id: this.id.value })
		this.destinoAtual = email
	}

	/** Grava o hash do código novo. O anterior deixa de valer. */
	enviarCodigo(codigo: string, agora: Date): void {
		this.exigirVivo(agora)
		if (this.destinoAtual === null) throw new BaseError<DomainErrors>('DESAFIO_INVALIDO', { id: this.id.value })
		this.codigoHash = hashDe(codigo)
		this.envios += 1
		this.enviadoEm = agora
		this.expiraEm = new Date(agora.getTime() + VALIDADE_DO_CODIGO_MS)
	}

	verificar(codigo: string, agora: Date): void {
		this.exigirVivo(agora)
		if (this.codigoHash === null) throw new BaseError<DomainErrors>('DESAFIO_INVALIDO', { id: this.id.value })
		if (hashDe(codigo) !== this.codigoHash) {
			this.tentativas += 1
			throw new BaseError<DomainErrors>('CODIGO_INVALIDO', { id: this.id.value }, {
				tentativasRestantes: String(this.tentativasRestantes),
			})
		}
		this.verificadoEm = agora
	}

	private exigirVivo(agora: Date): void {
		if (this.verificadoEm !== null || this.tentativas >= TENTATIVAS_POR_DESAFIO || agora > this.expiraEm)
			throw new BaseError<DomainErrors>('DESAFIO_EXPIRADO', { id: this.id.value })
	}

	props(): DesafioProps {
		return {
			id: this.id.value,
			cpfHash: this.cpfHash,
			clienteId: this.clienteId,
			canal: this.canal,
			destino: this.destinoAtual,
			codigoHash: this.codigoHash,
			tentativas: this.tentativas,
			envios: this.envios,
			expiraEm: this.expiraEm,
			verificadoEm: this.verificadoEm,
			enviadoEm: this.enviadoEm,
		}
	}
}
```
```ts
// packages/api/src/identificacao/entities/index.ts
export * from './DesafioDeIdentificacao'
```

Atenção: o `verificar` com código errado muda `tentativas` **e** lança. O usecase (Task 7) precisa salvar o desafio antes de propagar o erro; está lá.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/identificacao`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identificacao
git commit -m "feat(api): identification challenge entity with expiry, attempts and resend (task 29)"
```

---

### Task 3: `SessaoDoApp`

**Files:**
- Create: `packages/api/src/identificacao/entities/SessaoDoApp.ts`
- Modify: `packages/api/src/identificacao/entities/index.ts`
- Test: `packages/api/src/identificacao/entities/SessaoDoApp.test.ts`

**Interfaces:**
- Produces:
  - `VALIDADE_DA_SESSAO_MS = 30 * 24 * 60 * 60_000`
  - `class SessaoDoApp`: `static abrir(clienteId, agora): { sessao: SessaoDoApp; refreshToken: string }`, `static restore(props: SessaoProps)`, `renovar(agora): { seguinte: SessaoDoApp; refreshToken: string }`, `revogar(agora)`, getters `clienteId`, `refreshHash`, `expiraEm`, `foiSubstituida`, `props()`.
  - `interface SessaoProps { id; clienteId; refreshHash; expiraEm; revogadaEm; substituidaPor; }`

- [ ] **Step 1: Escrever o teste**

```ts
// packages/api/src/identificacao/entities/SessaoDoApp.test.ts
import { describe, expect, it } from 'bun:test'
import { tryCatch } from '@shared/utils/TryCatch'
import { hashDe } from '../objects'
import { SessaoDoApp } from './SessaoDoApp'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const T0 = new Date('2026-10-15T12:00:00Z')
const dia = 24 * 60 * 60_000
const codigoDoErro = (fn: () => unknown) => (tryCatch(fn)[1] as { code?: string } | null)?.code

describe('SessaoDoApp', () => {
	it('abre com um refresh aleatório, guardado só em hash, de 30 dias', () => {
		const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE, T0)
		expect(refreshToken.length).toBeGreaterThanOrEqual(43)
		expect(sessao.refreshHash).toBe(hashDe(refreshToken))
		expect(JSON.stringify(sessao.props())).not.toContain(refreshToken)
		expect(sessao.expiraEm.getTime()).toBe(T0.getTime() + 30 * dia)
	})

	it('renovar cria a seguinte e marca esta como substituída', () => {
		const { sessao } = SessaoDoApp.abrir(CLIENTE, T0)
		const { seguinte, refreshToken } = sessao.renovar(new Date(T0.getTime() + dia))
		expect(sessao.foiSubstituida).toBe(true)
		expect(seguinte.refreshHash).toBe(hashDe(refreshToken))
		expect(seguinte.props().id).not.toBe(sessao.props().id)
	})

	it('renovar uma substituída, revogada ou vencida é sessão inválida', () => {
		const a = SessaoDoApp.abrir(CLIENTE, T0).sessao
		a.renovar(T0)
		expect(codigoDoErro(() => a.renovar(T0))).toBe('SESSAO_INVALIDA')

		const b = SessaoDoApp.abrir(CLIENTE, T0).sessao
		b.revogar(T0)
		expect(codigoDoErro(() => b.renovar(T0))).toBe('SESSAO_INVALIDA')

		const c = SessaoDoApp.abrir(CLIENTE, T0).sessao
		expect(codigoDoErro(() => c.renovar(new Date(T0.getTime() + 30 * dia + 1)))).toBe('SESSAO_INVALIDA')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao/entities/SessaoDoApp.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/entities/SessaoDoApp.ts
import { randomBytes } from 'node:crypto'
import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export const VALIDADE_DA_SESSAO_MS = 30 * 24 * 60 * 60_000

export interface SessaoProps {
	id: string
	clienteId: string
	refreshHash: string
	expiraEm: Date
	revogadaEm: Date | null
	substituidaPor: string | null
}

const novoRefresh = () => randomBytes(32).toString('base64url')

/**
 * A sessão do app (decisão de 15/10): o refresh token de 30 dias que renova o token curto sem pedir código.
 *
 * Rotação: cada renovação cria a sessão seguinte e marca esta como substituída. A detecção de reaproveitamento
 * (um refresh substituído usado de novo derruba todas as sessões do cliente) é do usecase `RenovarSessao`, porque
 * revoga linhas que esta entidade não tem; aqui a substituída só recusa.
 */
export class SessaoDoApp extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: string,
		readonly refreshHash: string,
		readonly expiraEm: Date,
		private revogadaEm: Date | null,
		private substituidaPor: string | null,
	) {
		super(id)
	}

	static abrir(clienteId: string, agora: Date): { sessao: SessaoDoApp; refreshToken: string } {
		const refreshToken = novoRefresh()
		const sessao = new SessaoDoApp(
			new Id(),
			clienteId,
			hashDe(refreshToken),
			new Date(agora.getTime() + VALIDADE_DA_SESSAO_MS),
			null,
			null,
		)
		return { sessao, refreshToken }
	}

	static restore(p: SessaoProps): SessaoDoApp {
		return new SessaoDoApp(new Id(p.id), p.clienteId, p.refreshHash, p.expiraEm, p.revogadaEm, p.substituidaPor)
	}

	get foiSubstituida(): boolean {
		return this.substituidaPor !== null
	}

	renovar(agora: Date): { seguinte: SessaoDoApp; refreshToken: string } {
		if (this.foiSubstituida || this.revogadaEm !== null || agora > this.expiraEm)
			throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		const { sessao: seguinte, refreshToken } = SessaoDoApp.abrir(this.clienteId, agora)
		this.substituidaPor = seguinte.id.value
		return { seguinte, refreshToken }
	}

	revogar(agora: Date): void {
		this.revogadaEm ??= agora
	}

	props(): SessaoProps {
		return {
			id: this.id.value,
			clienteId: this.clienteId,
			refreshHash: this.refreshHash,
			expiraEm: this.expiraEm,
			revogadaEm: this.revogadaEm,
			substituidaPor: this.substituidaPor,
		}
	}
}
```
Adicionar `export * from './SessaoDoApp'` em `entities/index.ts`.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/identificacao/entities`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identificacao/entities
git commit -m "feat(api): app session entity with refresh rotation (task 29)"
```

---

### Task 4: Repositórios (Mock e Drizzle) com contrato comum

**Files:**
- Create: `packages/api/src/identificacao/repositories/DesafioRepository.ts`, `MockDesafioRepository.ts`, `DrizzleDesafioRepository.ts`, `SessaoRepository.ts`, `MockSessaoRepository.ts`, `DrizzleSessaoRepository.ts`, `index.ts`
- Test: `packages/api/src/identificacao/repositories/Repositorios.test.ts`

**Interfaces:**
- Consumes: `DesafioDeIdentificacao`, `DesafioProps`, `SessaoDoApp`, `SessaoProps` (Tasks 2–3); tabelas da Task 1.
- Produces:
  ```ts
  abstract class DesafioRepository {
    abstract save(d: DesafioDeIdentificacao, tx?: Transaction): Promise<void>
    abstract findByIdForUpdate(id: string, tx: Transaction): Promise<DesafioDeIdentificacao | null>
    /** Envios desde `desde` de todos os desafios deste CPF. */
    abstract enviosDesde(cpfHash: string, desde: Date, tx?: Transaction): Promise<number>
  }
  abstract class SessaoRepository {
    abstract save(s: SessaoDoApp, tx?: Transaction): Promise<void>
    abstract findByRefreshHashForUpdate(hash: string, tx: Transaction): Promise<SessaoDoApp | null>
    /** Revoga as vivas do cliente; devolve quantas. */
    abstract revogarDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number>
  }
  ```

- [ ] **Step 1: Escrever o teste de contrato (roda nas duas implementações)**

```ts
// packages/api/src/identificacao/repositories/Repositorios.test.ts
import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { CLIENTE_ID, semearCliente, TABELAS, truncar } from '@test/support'
import { DesafioDeIdentificacao, SessaoDoApp } from '../entities'
import { hashDe } from '../objects'
import {
	type DesafioRepository,
	DrizzleDesafioRepository,
	DrizzleSessaoRepository,
	MockDesafioRepository,
	MockSessaoRepository,
	type SessaoRepository,
} from './index'

const T0 = new Date('2026-10-15T12:00:00Z')

for (const [nome, criar] of [
	['mock', () => [new MockDesafioRepository(), new MockSessaoRepository()] as const],
	['drizzle', () => [new DrizzleDesafioRepository(), new DrizzleSessaoRepository()] as const],
] as const) {
	describe(`repositórios da identificação · ${nome}`, () => {
		let desafios: DesafioRepository
		let sessoes: SessaoRepository

		beforeEach(async () => {
			await truncar(TABELAS)
			await semearCliente()
			;[desafios, sessoes] = criar()
		})
		afterAll(() => truncar(TABELAS))

		it('o desafio volta igual e conta os envios por CPF desde uma data', async () => {
			const d = DesafioDeIdentificacao.abrir({ cpf: '52998224725', clienteId: null, destino: 'm@x.com', agora: T0 })
			d.enviarCodigo('123456', T0)
			await desafios.save(d)
			const lido = await db.transaction(tx => desafios.findByIdForUpdate(d.id.value, tx))
			expect(lido?.props()).toEqual(d.props())
			expect(await desafios.enviosDesde(hashDe('52998224725'), new Date(T0.getTime() - 1))).toBe(1)
			expect(await desafios.enviosDesde(hashDe('52998224725'), new Date(T0.getTime() + 1))).toBe(0)
		})

		it('a sessão volta pelo hash, e revogar do cliente derruba as vivas', async () => {
			const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE_ID, T0)
			await sessoes.save(sessao)
			const lida = await db.transaction(tx => sessoes.findByRefreshHashForUpdate(hashDe(refreshToken), tx))
			expect(lida?.props()).toEqual(sessao.props())
			expect(await sessoes.revogarDoCliente(CLIENTE_ID, T0)).toBe(1)
			expect(await sessoes.revogarDoCliente(CLIENTE_ID, T0)).toBe(0)
		})
	})
}
```

Nota: `enviosDesde` soma a coluna `envios` dos desafios do CPF com `enviado_em >= desde`. É aproximado (um desafio reenviado há 2 h e de novo agora conta os dois envios); isso só erra para o lado de bloquear antes, como o teto da camada 2.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao/repositories`
Expected: FAIL.

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/repositories/DesafioRepository.ts
import type { DesafioDeIdentificacao } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class DesafioRepository {
	abstract save(desafio: DesafioDeIdentificacao, tx?: Transaction): Promise<void>
	/** Trava a linha: duas verificações do mesmo desafio ao mesmo tempo contam as tentativas uma depois da outra. */
	abstract findByIdForUpdate(id: string, tx: Transaction): Promise<DesafioDeIdentificacao | null>
	/** Soma dos envios dos desafios deste CPF com o último envio desde `desde` (limite de 3 por hora). */
	abstract enviosDesde(cpfHash: string, desde: Date, tx?: Transaction): Promise<number>
}
```
```ts
// packages/api/src/identificacao/repositories/MockDesafioRepository.ts
import { DesafioDeIdentificacao, type DesafioProps } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { DesafioRepository } from './DesafioRepository'

@injectable()
export class MockDesafioRepository extends DesafioRepository {
	private readonly linhas = new Map<string, DesafioProps>()

	async save(desafio: DesafioDeIdentificacao, _tx?: Transaction): Promise<void> {
		this.linhas.set(desafio.id.value, desafio.props())
	}

	async findByIdForUpdate(id: string, _tx: Transaction): Promise<DesafioDeIdentificacao | null> {
		const p = this.linhas.get(id)
		return p ? DesafioDeIdentificacao.restore({ ...p }) : null
	}

	async enviosDesde(cpfHash: string, desde: Date, _tx?: Transaction): Promise<number> {
		return [...this.linhas.values()]
			.filter(p => p.cpfHash === cpfHash && p.enviadoEm !== null && p.enviadoEm >= desde)
			.reduce((soma, p) => soma + p.envios, 0)
	}
}
```
```ts
// packages/api/src/identificacao/repositories/DrizzleDesafioRepository.ts
import { DesafioDeIdentificacao } from '@identificacao/entities'
import type { CanalDoCodigo } from '@identificacao/enums'
import { db } from '@shared/db/drizzle'
import { desafioDeIdentificacao } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, gte, sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { DesafioRepository } from './DesafioRepository'

@injectable()
export class DrizzleDesafioRepository extends DesafioRepository {
	async save(desafio: DesafioDeIdentificacao, tx?: Transaction): Promise<void> {
		const p = desafio.props()
		await (tx ?? db)
			.insert(desafioDeIdentificacao)
			.values(p)
			.onConflictDoUpdate({
				target: desafioDeIdentificacao.id,
				set: {
					destino: p.destino,
					codigoHash: p.codigoHash,
					tentativas: p.tentativas,
					envios: p.envios,
					expiraEm: p.expiraEm,
					verificadoEm: p.verificadoEm,
					enviadoEm: p.enviadoEm,
				},
			})
	}

	async findByIdForUpdate(id: string, tx: Transaction): Promise<DesafioDeIdentificacao | null> {
		const [row] = await tx
			.select()
			.from(desafioDeIdentificacao)
			.where(eq(desafioDeIdentificacao.id, id))
			.for('update')
		return row ? DesafioDeIdentificacao.restore({ ...row, canal: row.canal as CanalDoCodigo }) : null
	}

	async enviosDesde(cpfHash: string, desde: Date, tx?: Transaction): Promise<number> {
		const [row] = await (tx ?? db)
			.select({ total: sql<number>`coalesce(sum(${desafioDeIdentificacao.envios}), 0)::int` })
			.from(desafioDeIdentificacao)
			.where(and(eq(desafioDeIdentificacao.cpfHash, cpfHash), gte(desafioDeIdentificacao.enviadoEm, desde)))
		return row?.total ?? 0
	}
}
```

O `restore` do Drizzle recebe a linha inteira, que tem `criadoEm` além das props: o `restore` ignora campos a mais. Se o `tsc` reclamar, desestruture `criadoEm` fora antes de passar.

```ts
// packages/api/src/identificacao/repositories/SessaoRepository.ts
import type { SessaoDoApp } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class SessaoRepository {
	abstract save(sessao: SessaoDoApp, tx?: Transaction): Promise<void>
	/** Trava a linha: duas renovações com o mesmo refresh ao mesmo tempo, a segunda vê a primeira. */
	abstract findByRefreshHashForUpdate(hash: string, tx: Transaction): Promise<SessaoDoApp | null>
	/** Revoga todas as sessões vivas do cliente. Devolve quantas revogou. */
	abstract revogarDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number>
}
```
```ts
// packages/api/src/identificacao/repositories/MockSessaoRepository.ts
import { SessaoDoApp, type SessaoProps } from '@identificacao/entities'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { SessaoRepository } from './SessaoRepository'

@injectable()
export class MockSessaoRepository extends SessaoRepository {
	private readonly linhas = new Map<string, SessaoProps>()

	async save(sessao: SessaoDoApp, _tx?: Transaction): Promise<void> {
		this.linhas.set(sessao.id.value, sessao.props())
	}

	async findByRefreshHashForUpdate(hash: string, _tx: Transaction): Promise<SessaoDoApp | null> {
		const p = [...this.linhas.values()].find(l => l.refreshHash === hash)
		return p ? SessaoDoApp.restore({ ...p }) : null
	}

	async revogarDoCliente(clienteId: string, agora: Date, _tx?: Transaction): Promise<number> {
		let n = 0
		for (const [id, p] of this.linhas)
			if (p.clienteId === clienteId && p.revogadaEm === null) {
				this.linhas.set(id, { ...p, revogadaEm: agora })
				n++
			}
		return n
	}
}
```
```ts
// packages/api/src/identificacao/repositories/DrizzleSessaoRepository.ts
import { SessaoDoApp } from '@identificacao/entities'
import { db } from '@shared/db/drizzle'
import { sessaoDoApp } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, isNull } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { SessaoRepository } from './SessaoRepository'

@injectable()
export class DrizzleSessaoRepository extends SessaoRepository {
	async save(sessao: SessaoDoApp, tx?: Transaction): Promise<void> {
		const p = sessao.props()
		await (tx ?? db)
			.insert(sessaoDoApp)
			.values(p)
			.onConflictDoUpdate({
				target: sessaoDoApp.id,
				set: { revogadaEm: p.revogadaEm, substituidaPor: p.substituidaPor },
			})
	}

	async findByRefreshHashForUpdate(hash: string, tx: Transaction): Promise<SessaoDoApp | null> {
		const [row] = await tx.select().from(sessaoDoApp).where(eq(sessaoDoApp.refreshHash, hash)).for('update')
		return row ? SessaoDoApp.restore(row) : null
	}

	async revogarDoCliente(clienteId: string, agora: Date, tx?: Transaction): Promise<number> {
		const linhas = await (tx ?? db)
			.update(sessaoDoApp)
			.set({ revogadaEm: agora })
			.where(and(eq(sessaoDoApp.clienteId, clienteId), isNull(sessaoDoApp.revogadaEm)))
			.returning({ id: sessaoDoApp.id })
		return linhas.length
	}
}
```
```ts
// packages/api/src/identificacao/repositories/index.ts
export * from './DesafioRepository'
export * from './DrizzleDesafioRepository'
export * from './DrizzleSessaoRepository'
export * from './MockDesafioRepository'
export * from './MockSessaoRepository'
export * from './SessaoRepository'
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/identificacao/repositories`
Expected: PASS nas duas (`mock` e `drizzle`).

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identificacao/repositories
git commit -m "feat(api): challenge and session repositories, mock and drizzle (task 29)"
```

---

### Task 5: Envio do código e registry do módulo

**Files:**
- Create: `packages/api/src/identificacao/envio/EnvioDeCodigo.ts`, `EnvioDeCodigoPorEmail.ts`, `index.ts`
- Create: `packages/api/src/identificacao/registry.ts`
- Test: `packages/api/src/identificacao/envio/EnvioDeCodigoPorEmail.test.ts`

**Interfaces:**
- Consumes: `EmailProvider`, `MockEmailProvider` (`@shared/email`), `CanalDoCodigo`.
- Produces:
  ```ts
  abstract class EnvioDeCodigo { abstract enviar(canal: CanalDoCodigo, destino: string, codigo: string): Promise<void> }
  class EnvioDeCodigoPorEmail extends EnvioDeCodigo
  export const INSTANCE_REGISTRY: InstanceRegistry  // repos + EnvioDeCodigo + usecases (as Tasks 6–9 acrescentam os seus)
  ```

- [ ] **Step 1: Teste**

```ts
// packages/api/src/identificacao/envio/EnvioDeCodigoPorEmail.test.ts
import { describe, expect, it } from 'bun:test'
import { CanalDoCodigo } from '@identificacao/enums'
import { MockEmailProvider } from '@shared/email'
import { EnvioDeCodigoPorEmail } from './EnvioDeCodigoPorEmail'

describe('envio do código por e-mail', () => {
	it('manda o código no corpo, para o destino, sem nome de banco', async () => {
		const email = new MockEmailProvider()
		await new EnvioDeCodigoPorEmail(email).enviar(CanalDoCodigo.EMAIL, 'maria@gmail.com', '012345')
		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe('maria@gmail.com')
		expect(email.enviados[0]?.html).toContain('012345')
		expect(email.enviados[0]?.assunto).toBe('Seu código de acesso à DW Imóveis')
		expect(email.enviados[0]?.html).not.toMatch(/caixa/i)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/identificacao/envio` → FAIL.

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/envio/EnvioDeCodigo.ts
import type { CanalDoCodigo } from '@identificacao/enums'

/** Por onde o código sai. Uma implementação por canal; o SMS entra como outra, escolhida pelo `canal` do desafio. */
export abstract class EnvioDeCodigo {
	abstract enviar(canal: CanalDoCodigo, destino: string, codigo: string): Promise<void>
}
```
```ts
// packages/api/src/identificacao/envio/EnvioDeCodigoPorEmail.ts
import { CanalDoCodigo } from '@identificacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { injectable } from 'tsyringe-neo'
import { EnvioDeCodigo } from './EnvioDeCodigo'

@injectable()
export class EnvioDeCodigoPorEmail extends EnvioDeCodigo {
	constructor(private readonly email: EmailProvider) {
		super()
	}

	async enviar(canal: CanalDoCodigo, destino: string, codigo: string): Promise<void> {
		if (canal !== CanalDoCodigo.EMAIL) throw new Error(`canal sem envio: ${canal}`)
		await this.email.enviar({
			para: destino,
			assunto: 'Seu código de acesso à DW Imóveis',
			html: `<p>Seu código de acesso é <strong style="font-size:20px;letter-spacing:4px">${codigo}</strong>.</p>
<p>Ele vale por 10 minutos. Se não foi você que pediu, ignore este e-mail.</p>`,
		})
	}
}
```
```ts
// packages/api/src/identificacao/envio/index.ts
export * from './EnvioDeCodigo'
export * from './EnvioDeCodigoPorEmail'
```
```ts
// packages/api/src/identificacao/registry.ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { EnvioDeCodigo, EnvioDeCodigoPorEmail } from './envio'
import {
	DesafioRepository,
	DrizzleDesafioRepository,
	DrizzleSessaoRepository,
	MockDesafioRepository,
	MockSessaoRepository,
	SessaoRepository,
} from './repositories'

/** As Tasks 6 a 9 acrescentam aqui o usecase de cada uma. */
const usecases: InstanceRegistry['real'] = []

const envio = { token: EnvioDeCodigo, instance: EnvioDeCodigoPorEmail }

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: DesafioRepository, instance: MockDesafioRepository },
		{ token: SessaoRepository, instance: MockSessaoRepository },
		envio,
		...usecases,
	],
	integration: [
		{ token: DesafioRepository, instance: DrizzleDesafioRepository },
		{ token: SessaoRepository, instance: DrizzleSessaoRepository },
		envio,
		...usecases,
	],
	real: [
		{ token: DesafioRepository, instance: DrizzleDesafioRepository },
		{ token: SessaoRepository, instance: DrizzleSessaoRepository },
		envio,
		...usecases,
	],
}
```

O `EmailProvider` vem do `SHARED_REGISTRY` (Mock em `mock` e `integration`, Resend em `real`).

- [ ] **Step 4: Rodar e ver passar** — `cd packages/api && bun test src/identificacao/envio` → PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identificacao/envio packages/api/src/identificacao/registry.ts
git commit -m "feat(api): send the identification code by e-mail (task 29)"
```

---

### Task 6: `IdentificarCliente` abre o desafio (rota 1)

**Files:**
- Create: `packages/api/src/identificacao/usecases/IdentificarCliente.ts`, `usecases/index.ts`
- Test: `packages/api/src/identificacao/usecases/IdentificarCliente.test.ts`
- Modify: `packages/api/src/identificacao/registry.ts` (acrescenta o usecase)
- Delete: `packages/api/src/cliente/usecases/IdentificarCliente.ts`, `cliente/usecases/IdentificarCliente.test.ts`; tirar a exportação de `cliente/usecases/index.ts` e o item de `cliente/registry.ts`

**Interfaces:**
- Consumes: `ClienteRepository.findByCpf`, `LimiteDeIdentificacao.tentativa(cpf)` (`@cliente/objects`), `DesafioRepository`, `EnvioDeCodigo`, `gerarCodigo`, `mascararEmail`, `ENVIOS_POR_CPF_POR_HORA`.
- Produces:
  ```ts
  IdentificarClienteInputSchema = z.object({ cpf: CPFSchema, codigoCorretor: z.string().min(1).max(16).optional() })
  IdentificarClienteOutputSchema = z.discriminatedUnion('situacao', [
    z.object({ situacao: z.literal('CODIGO_ENVIADO'), desafioId: z.string(), destino: z.string() }),
    z.object({ situacao: z.literal('INFORME_CONTATO'), desafioId: z.string() }),
    z.object({ situacao: z.literal('FALE_COM_A_DW') }),
  ])
  ```
  O `codigoCorretor` **não** é usado aqui. O app manda de novo no `VerificarCodigo` (Task 7), que é onde o cliente nasce.

- [ ] **Step 1: Teste (integration, contra o Postgres)**

```ts
// packages/api/src/identificacao/usecases/IdentificarCliente.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { cliente, desafioDeIdentificacao } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { IdentificarCliente } from './IdentificarCliente'

const CPF_CONHECIDO = '52998224725'
const CPF_NOVO = '11144477735'

describe('IdentificarCliente (abre o desafio)', () => {
	let bed: TestBed
	let identificar: IdentificarCliente
	let email: MockEmailProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, LEAD_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		identificar = bed.resolve(IdentificarCliente)
		email = bed.resolve(EmailProvider) as MockEmailProvider
	})

	beforeEach(async () => {
		await bed.reset()
		email.enviados.length = 0
		bed.resolve(LimiteDeIdentificacao).configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('CPF com e-mail no cadastro: manda o código para esse e-mail e devolve só o mascarado', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))

		const r = await identificar.execute({ cpf: CPF_CONHECIDO }, {})
		expect(r).toMatchObject({ situacao: 'CODIGO_ENVIADO', destino: 'm***@gmail.com' })
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com'])
		expect(JSON.stringify(r)).not.toContain('token')
	})

	it('CPF cadastrado sem e-mail: fala com a DW, sem desafio e sem envio', async () => {
		await semearCliente()
		const r = await identificar.execute({ cpf: CPF_CONHECIDO }, {})
		expect(r).toEqual({ situacao: 'FALE_COM_A_DW' })
		expect(email.enviados).toHaveLength(0)
		expect(await db.select().from(desafioDeIdentificacao)).toHaveLength(0)
	})

	it('CPF desconhecido: pede contato e não cria cliente', async () => {
		const r = await identificar.execute({ cpf: CPF_NOVO }, {})
		expect(r.situacao).toBe('INFORME_CONTATO')
		expect(email.enviados).toHaveLength(0)
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('o quarto envio do mesmo CPF na hora é excesso', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		for (let i = 0; i < 3; i++) await identificar.execute({ cpf: CPF_CONHECIDO }, {})
		const [, erro] = await tryCatchAsync(() => identificar.execute({ cpf: CPF_CONHECIDO }, {}))
		expect((erro as { code?: string }).code).toBe('IDENTIFICACAO_EM_EXCESSO')
		expect(email.enviados).toHaveLength(3)
	})
})
```

Se `LimiteDeIdentificacao` não for resolvível pelo `bed.resolve`, use `container.resolve(LimiteDeIdentificacao)` como no `PortaDoApp.http.test.ts`.

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/identificacao/usecases/IdentificarCliente.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/usecases/IdentificarCliente.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LimiteDeIdentificacao } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { DesafioDeIdentificacao } from '@identificacao/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
import { ENVIOS_POR_CPF_POR_HORA, gerarCodigo, hashDe, mascararEmail } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository } from '@identificacao/repositories'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IdentificarClienteInputSchema = z.object({
	cpf: CPFSchema,
	/** Aceito para o app de antes não quebrar; quem usa é o `VerificarCodigo`, onde o cliente nasce. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const IdentificarClienteOutputSchema = z.discriminatedUnion('situacao', [
	z.object({ situacao: z.literal('CODIGO_ENVIADO'), desafioId: z.string(), destino: z.string() }),
	z.object({ situacao: z.literal('INFORME_CONTATO'), desafioId: z.string() }),
	z.object({ situacao: z.literal('FALE_COM_A_DW') }),
])

const UMA_HORA_MS = 60 * 60_000

/**
 * A porta do app (task 29, frente 1): o CPF entra, e **nenhum token sai**. Antes, saber o CPF de alguém bastava
 * para ler a jornada dessa pessoa.
 *
 * - CPF com e-mail no cadastro: o código vai para **esse** e-mail, nunca para um que o chamador escolha.
 * - CPF cadastrado sem e-mail: "fale com a DW" (decisão de 15/10). O corretor cadastra o e-mail no Hub.
 * - CPF desconhecido: o app pede um e-mail (`InformarContato`). O cliente só nasce na verificação.
 *
 * O `situacao` revela a quem digita o CPF se ele tem cadastro, e isso não tem como evitar: o desconhecido segue
 * outro caminho. É o mesmo vazamento que a spec da 52 aceitou no destino mascarado.
 *
 * Os limites: os 5 por CPF por hora da camada 2 (`LimiteDeIdentificacao`) antes de tocar o banco, e os 3 envios
 * por CPF por hora antes de mandar e-mail.
 */
@injectable()
export class IdentificarCliente extends Handler<
	typeof IdentificarClienteInputSchema,
	typeof IdentificarClienteOutputSchema
> {
	readonly name = 'identificar_cliente'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = IdentificarClienteInputSchema
	readonly outputSchema = IdentificarClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly desafios: DesafioRepository,
		private readonly envio: EnvioDeCodigo,
		private readonly limite: LimiteDeIdentificacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (this.limite.tentativa(input.cpf) === 'excesso')
			throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
		const agora = new Date()
		return this.withTransaction(ctx, async tx => {
			const existente = await this.clientes.findByCpf(input.cpf, tx)
			if (existente && !existente.email) return { situacao: 'FALE_COM_A_DW' as const }

			const desafio = DesafioDeIdentificacao.abrir({
				cpf: input.cpf,
				clienteId: existente?.id.value ?? null,
				destino: existente?.email ?? null,
				agora,
			})
			if (!existente) {
				await this.desafios.save(desafio, tx)
				return { situacao: 'INFORME_CONTATO' as const, desafioId: desafio.id.value }
			}

			const envios = await this.desafios.enviosDesde(hashDe(input.cpf), new Date(agora.getTime() - UMA_HORA_MS), tx)
			if (envios >= ENVIOS_POR_CPF_POR_HORA) throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')

			const codigo = gerarCodigo()
			desafio.enviarCodigo(codigo, agora)
			await this.desafios.save(desafio, tx)
			await this.envio.enviar(desafio.canal, existente.email as string, codigo)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: existente.id.value,
				clienteId: existente.id.value,
				dados: { desafioId: desafio.id.value, canal: desafio.canal },
			})
			return {
				situacao: 'CODIGO_ENVIADO' as const,
				desafioId: desafio.id.value,
				destino: mascararEmail(existente.email as string),
			}
		})
	}
}
```

Se `auditar` exigir evento mesmo quando o handler não grava nada (casos `FALE_COM_A_DW` e `INFORME_CONTATO`), confira em `@shared/types/Handler` como o `IdentificarCliente` antigo lidava com isso: ele sempre auditava. Nesses dois casos, não há `clienteId` a registrar (o desconhecido não existe, e o sem e-mail não recebeu nada); não audite.

```ts
// packages/api/src/identificacao/usecases/index.ts
export * from './IdentificarCliente'
```

Em `identificacao/registry.ts`, troque `const usecases: InstanceRegistry['real'] = []` por:
```ts
const usecases = [{ token: IdentificarCliente, instance: IdentificarCliente }]
```
(importando de `./usecases`). Apague o `IdentificarCliente` de `cliente/` (arquivo, teste, export em `cliente/usecases/index.ts` e item em `cliente/registry.ts`). O `cliente/handlers/external.ts` ainda importa `@cliente/usecases`; ele sai na Task 10. Até lá, troque o import nele para `@identificacao/usecases`, para o `tsc` passar.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/identificacao && bun x tsc --noEmit`
Expected: PASS e tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add -A packages/api/src/identificacao packages/api/src/cliente
git commit -m "feat(api): identification opens a challenge instead of issuing a token (task 29)"
```

---

### Task 7: `VerificarCodigo` (rota 3): o cliente nasce, o token sai

**Files:**
- Create: `packages/api/src/identificacao/usecases/VerificarCodigo.ts`
- Test: `packages/api/src/identificacao/usecases/VerificarCodigo.test.ts`
- Modify: `usecases/index.ts`, `registry.ts`

**Interfaces:**
- Consumes: `DesafioRepository.findByIdForUpdate/save`, `SessaoRepository.save`, `ClienteRepository.insertOrFind/atribuirCorretorSeVazio`, `Cliente.create/informarDados`, `Lead.create`, `LeadRepository.insertOrFind`, `CorretorDoLink.execute`, `LimiteDeIdentificacao.clienteNovo()`, `emitirTokenDeCliente(clienteId)`, `SessaoDoApp.abrir`, `CodigoSchema`, `hashDe`.
- Produces:
  ```ts
  VerificarCodigoInputSchema = z.object({
    desafioId: z.uuid(), codigo: CodigoSchema, cpf: CPFSchema, codigoCorretor: z.string().min(1).max(16).optional(),
  })
  VerificarCodigoOutputSchema = z.object({ clienteId: z.string(), token: z.string(), expiraEm: z.date(), refreshToken: z.string(), refreshExpiraEm: z.date() })
  ```
  O `cpf` vai de novo porque o desafio guarda só o hash: é com ele que o cliente desconhecido nasce. CPF que não bate com o hash do desafio é `DESAFIO_INVALIDO`.

- [ ] **Step 1: Teste**

```ts
// packages/api/src/identificacao/usecases/VerificarCodigo.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { DesafioDeIdentificacao } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { DesafioRepository } from '@identificacao/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { verificarTokenDeCliente } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, lead, sessaoDoApp } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, semearCorretores, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { VerificarCodigo } from './VerificarCodigo'

const CPF_CONHECIDO = '52998224725'
const CPF_NOVO = '11144477735'
const codigoDo = async (p: Promise<unknown>) => ((await tryCatchAsync(() => p))[1] as { code?: string } | null)?.code

describe('VerificarCodigo', () => {
	let bed: TestBed
	let verificar: VerificarCodigo
	let desafios: DesafioRepository

	/** Um desafio com o código já enviado, como o `IdentificarCliente` e o `InformarContato` deixam. */
	async function desafio(cpf: string, clienteId: string | null, destino: string, codigo = '123456') {
		const d = DesafioDeIdentificacao.abrir({ cpf, clienteId, destino, agora: new Date() })
		d.enviarCodigo(codigo, new Date())
		await desafios.save(d)
		return d.id.value
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, LEAD_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		verificar = bed.resolve(VerificarCodigo)
		desafios = bed.resolve(DesafioRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		bed.resolve(LimiteDeIdentificacao).configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('CPF desconhecido: o cliente nasce só aqui, com o e-mail do desafio, o lead e a sessão', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		expect(await db.select().from(cliente)).toHaveLength(0)

		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})

		const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
		expect(novo?.email).toBe('maria@gmail.com')
		expect(await db.select().from(lead).where(eq(lead.clienteId, r.clienteId))).toHaveLength(1)
		expect(await verificarTokenDeCliente(r.token)).toBe(r.clienteId)
		expect(await db.select().from(sessaoDoApp)).toHaveLength(1)
	})

	it('CPF desconhecido sem link: nasce sem corretor', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
		const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
		expect(novo?.corretorId).toBeNull()
	})

	it('CPF conhecido: devolve o mesmo cliente, sem lead novo', async () => {
		await semearCliente()
		const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
		const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})
		expect(r.clienteId).toBe(CLIENTE_ID)
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('CPF diferente do desafio é DESAFIO_INVALIDO, e ninguém nasce', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		expect(await codigoDo(verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {}))).toBe(
			'DESAFIO_INVALIDO',
		)
		expect(await db.select().from(cliente)).toHaveLength(0)
	})

	it('código errado conta a tentativa mesmo com o erro, e diz quantas sobram', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const [, erro] = await tryCatchAsync(() => verificar.execute({ desafioId, codigo: '000000', cpf: CPF_NOVO }, {}))
		expect((erro as { code?: string }).code).toBe('CODIGO_INVALIDO')
		expect((erro as { publicDetails?: Record<string, string> }).publicDetails?.tentativasRestantes).toBe('4')
		const salvo = await db.transaction(tx => desafios.findByIdForUpdate(desafioId, tx))
		expect(salvo?.tentativasRestantes).toBe(4)
	})

	it('o código com espaço e zero à esquerda vale', async () => {
		const desafioId = await desafio(CPF_NOVO, null, 'm@x.com', '012345')
		const r = await verificar.execute({ desafioId, codigo: ' 012345 ', cpf: CPF_NOVO }, {})
		expect(r.token).toBeTruthy()
	})

	it('dois desafios do mesmo CPF desconhecido verificados criam um cliente só', async () => {
		const a = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const b = await desafio(CPF_NOVO, null, 'maria@gmail.com')
		const ra = await verificar.execute({ desafioId: a, codigo: '123456', cpf: CPF_NOVO }, {})
		const rb = await verificar.execute({ desafioId: b, codigo: '123456', cpf: CPF_NOVO }, {})
		expect(rb.clienteId).toBe(ra.clienteId)
		expect(await db.select().from(cliente)).toHaveLength(1)
		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('desafio inexistente é DESAFIO_INVALIDO', async () => {
		expect(
			await codigoDo(verificar.execute({ desafioId: crypto.randomUUID(), codigo: '123456', cpf: CPF_NOVO }, {})),
		).toBe('DESAFIO_INVALIDO')
	})
})
```

Para o corretor do link, acrescente um caso com o `codigoCorretor` que o `semearCorretores` grava (procure `codigoCorretor` em `packages/api/tests/support/semear.ts`; se nenhum corretor semeado tiver código, grave um com `db.update(usuario).set({ codigoCorretor: 'COR123' })` no próprio teste) e confira `novo?.corretorId` igual a `CORRETOR_ID`.

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/identificacao/usecases/VerificarCodigo.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/usecases/VerificarCodigo.ts
import { Cliente } from '@cliente/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LimiteDeIdentificacao } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CorretorDoLink } from '@equipe/usecases'
import { SessaoDoApp } from '@identificacao/entities'
import type { ApplicationErrors } from '@identificacao/errors'
import { CodigoSchema, hashDe } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository, SessaoRepository } from '@identificacao/repositories'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { emitirTokenDeCliente } from '@shared/auth'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatch } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VerificarCodigoInputSchema = z.object({
	desafioId: z.uuid(),
	codigo: CodigoSchema,
	/** De novo, porque o desafio guarda só o hash: é com ele que o desconhecido nasce. Tem que bater com o hash. */
	cpf: CPFSchema,
	/** O código permanente do corretor do link, como antes chegava na identificação. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const VerificarCodigoOutputSchema = z.object({
	clienteId: z.string(),
	token: z.string(),
	expiraEm: z.date(),
	refreshToken: z.string(),
	refreshExpiraEm: z.date(),
})

/**
 * O código certo é a única porta do token do app (task 29, frente 1).
 *
 * **O cliente desconhecido só nasce aqui** (decisão de 15/10: sem corretor até verificar), com o e-mail do desafio,
 * o lead (task 60) e o corretor do link, se houver. Sem link, fica sem corretor até o Gerente atribuir (task 63).
 * O conhecido ganha o corretor do link só se não tiver um (`atribuirCorretorSeVazio`), como antes.
 *
 * **O código errado conta a tentativa antes de o erro subir.** A primeira transação salva o desafio e termina; o
 * erro é relançado depois. Sem isso, o rollback desfaria a tentativa, e as 5 tentativas não valeriam nada.
 *
 * `insertOrFind` porque dois desafios do mesmo CPF desconhecido podem ser verificados em seguida (o app chamou a
 * identificação duas vezes): o segundo acha o cliente que o primeiro criou, e o lead só nasce com o cliente novo.
 */
@injectable()
export class VerificarCodigo extends Handler<typeof VerificarCodigoInputSchema, typeof VerificarCodigoOutputSchema> {
	readonly name = 'verificar_codigo'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = VerificarCodigoInputSchema
	readonly outputSchema = VerificarCodigoOutputSchema

	constructor(
		private readonly desafios: DesafioRepository,
		private readonly sessoes: SessaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly leads: LeadRepository,
		private readonly corretorDoLink: CorretorDoLink,
		private readonly limite: LimiteDeIdentificacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const errado = await this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio || desafio.cpfHash !== hashDe(input.cpf))
				throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			const [, erro] = tryCatch(() => desafio.verificar(input.codigo, agora))
			if (erro && (erro as BaseError).code !== 'CODIGO_INVALIDO') throw erro
			await this.desafios.save(desafio, tx)
			return erro
		})
		if (errado) throw errado

		return this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio) throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			const { corretorId: doLink } = await this.corretorDoLink.execute(
				{ codigoCorretor: input.codigoCorretor },
				{ ...ctx, tx },
			)

			const { clienteId, novo } = desafio.clienteId
				? await this.doConhecido(desafio.clienteId, doLink, tx)
				: await this.doDesconhecido(input.cpf, desafio.destino as string, doLink, tx)

			const { sessao, refreshToken } = SessaoDoApp.abrir(clienteId, agora)
			await this.sessoes.save(sessao, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: clienteId,
				clienteId,
				dados: { desafioId: desafio.id.value, novo, ...(novo && doLink ? { corretorId: doLink } : {}) },
			})
			const { token, expiraEm } = await emitirTokenDeCliente(clienteId)
			return { clienteId, token, expiraEm, refreshToken, refreshExpiraEm: sessao.expiraEm }
		})
	}

	private async doConhecido(clienteId: string, doLink: string | null, tx: Transaction) {
		if (doLink) await this.clientes.atribuirCorretorSeVazio(clienteId, doLink, tx)
		return { clienteId, novo: false }
	}

	private async doDesconhecido(cpf: string, email: string, doLink: string | null, tx: Transaction) {
		if (this.limite.clienteNovo() === 'excesso') throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
		const candidato = Cliente.create({ cpf, corretorId: doLink })
		candidato.informarDados({ email })
		const persistido = await this.clientes.insertOrFind(candidato, tx)
		const novo = persistido.id.value === candidato.id.value
		if (novo)
			await this.leads.insertOrFind(Lead.create({ clienteId: persistido.id.value, corretorOrigemId: doLink }), tx)
		return { clienteId: persistido.id.value, novo }
	}
}
```

Exporte em `usecases/index.ts` e registre em `registry.ts` (`{ token: VerificarCodigo, instance: VerificarCodigo }`). O `CorretorDoLink` vem do `EQUIPE_REGISTRY`, e o `LeadRepository` do `LEAD_REGISTRY`: o `index.ts` já registra os dois.

- [ ] **Step 4: Rodar e ver passar** — `cd packages/api && bun test src/identificacao && bun x tsc --noEmit` → PASS.

- [ ] **Step 5: Commit**

```bash
git add -A packages/api/src/identificacao
git commit -m "feat(api): verify the code before creating the client and issuing tokens (task 29)"
```

---

### Task 8: `InformarContato` e `ReenviarCodigo` (rotas 2 e 4)

**Files:**
- Create: `packages/api/src/identificacao/usecases/InformarContato.ts`, `ReenviarCodigo.ts`
- Test: `packages/api/src/identificacao/usecases/InformarContato.test.ts`
- Modify: `usecases/index.ts`, `registry.ts`

**Interfaces:**
- Consumes: `DesafioRepository`, `EnvioDeCodigo`, `gerarCodigo`, `mascararEmail`, `ENVIOS_POR_CPF_POR_HORA`, `EmailSchema` (`@shared/objects/Email`).
- Produces:
  ```ts
  InformarContatoInputSchema = z.object({ desafioId: z.uuid(), email: EmailSchema })
  ReenviarCodigoInputSchema = z.object({ desafioId: z.uuid() })
  // os dois devolvem
  z.object({ situacao: z.literal('CODIGO_ENVIADO'), desafioId: z.string(), destino: z.string() })
  ```

- [ ] **Step 1: Teste**

```ts
// packages/api/src/identificacao/usecases/InformarContato.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { DesafioDeIdentificacao } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { DesafioRepository } from '@identificacao/repositories'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { InformarContato } from './InformarContato'
import { ReenviarCodigo } from './ReenviarCodigo'

const codigoDo = async (p: Promise<unknown>) => ((await tryCatchAsync(() => p))[1] as { code?: string } | null)?.code

describe('InformarContato e ReenviarCodigo', () => {
	let bed: TestBed
	let informar: InformarContato
	let reenviar: ReenviarCodigo
	let desafios: DesafioRepository
	let email: MockEmailProvider

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		informar = bed.resolve(InformarContato)
		reenviar = bed.resolve(ReenviarCodigo)
		desafios = bed.resolve(DesafioRepository)
		email = bed.resolve(EmailProvider) as MockEmailProvider
	})

	beforeEach(async () => {
		await bed.reset()
		email.enviados.length = 0
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	async function desconhecido() {
		const d = DesafioDeIdentificacao.abrir({ cpf: '11144477735', clienteId: null, destino: null, agora: new Date() })
		await desafios.save(d)
		return d.id.value
	}

	it('o e-mail informado vai normalizado para o desafio e recebe o código', async () => {
		const desafioId = await desconhecido()
		const r = await informar.execute({ desafioId, email: ' Maria@Gmail.com ' }, {})
		expect(r).toEqual({ situacao: 'CODIGO_ENVIADO', desafioId, destino: 'm***@gmail.com' })
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com'])
	})

	it('o desafio de CPF conhecido recusa contato do chamador e não envia nada', async () => {
		await semearCliente()
		const d = DesafioDeIdentificacao.abrir({
			cpf: '52998224725',
			clienteId: CLIENTE_ID,
			destino: 'cadastro@gmail.com',
			agora: new Date(),
		})
		await desafios.save(d)
		expect(await codigoDo(informar.execute({ desafioId: d.id.value, email: 'ladrao@x.com' }, {}))).toBe(
			'DESAFIO_INVALIDO',
		)
		expect(email.enviados).toHaveLength(0)
	})

	it('o reenvio manda outro código ao mesmo destino, até 3 envios na hora', async () => {
		const desafioId = await desconhecido()
		await informar.execute({ desafioId, email: 'maria@gmail.com' }, {})
		await reenviar.execute({ desafioId }, {})
		await reenviar.execute({ desafioId }, {})
		expect(await codigoDo(reenviar.execute({ desafioId }, {}))).toBe('IDENTIFICACAO_EM_EXCESSO')
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com', 'maria@gmail.com', 'maria@gmail.com'])
		expect(email.enviados[1]?.html).not.toBe(email.enviados[0]?.html)
	})
})
```

(O último `expect` pode falhar em 1 a cada milhão de execuções, quando o código sorteado repete. Aceitável; se incomodar, compare só o tamanho.)

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/identificacao/usecases/InformarContato.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

Os dois usecases têm o mesmo fim (checar o limite de envios, gerar, salvar, enviar, mascarar). Ponha esse fim numa função do módulo, para não duplicar:

```ts
// packages/api/src/identificacao/usecases/enviarCodigoDoDesafio.ts
import type { DesafioDeIdentificacao } from '@identificacao/entities'
import type { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
import { ENVIOS_POR_CPF_POR_HORA, gerarCodigo, mascararEmail } from '@identificacao/objects'
import type { DesafioRepository } from '@identificacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { z } from 'zod'

export const CodigoEnviadoSchema = z.object({
	situacao: z.literal('CODIGO_ENVIADO'),
	desafioId: z.string(),
	destino: z.string(),
})

/** Os 3 envios por CPF por hora, o código novo, o hash salvo, e só então o e-mail. */
export async function enviarCodigoDoDesafio(
	desafio: DesafioDeIdentificacao,
	desafios: DesafioRepository,
	envio: EnvioDeCodigo,
	agora: Date,
	tx: Transaction,
): Promise<z.infer<typeof CodigoEnviadoSchema>> {
	const envios = await desafios.enviosDesde(desafio.cpfHash, new Date(agora.getTime() - 60 * 60_000), tx)
	if (envios >= ENVIOS_POR_CPF_POR_HORA) throw new BaseError<ApplicationErrors>('IDENTIFICACAO_EM_EXCESSO')
	const codigo = gerarCodigo()
	desafio.enviarCodigo(codigo, agora)
	await desafios.save(desafio, tx)
	const destino = desafio.destino as string
	await envio.enviar(desafio.canal, destino, codigo)
	return { situacao: 'CODIGO_ENVIADO', desafioId: desafio.id.value, destino: mascararEmail(destino) }
}
```

Use também essa função no `IdentificarCliente` (Task 6), no lugar do trecho que conta os envios, gera, salva, envia e mascara, para o limite ficar num lugar só.

```ts
// packages/api/src/identificacao/usecases/InformarContato.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository } from '@identificacao/repositories'
import { EmailSchema } from '@shared/objects/Email'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { CodigoEnviadoSchema, enviarCodigoDoDesafio } from './enviarCodigoDoDesafio'

export const InformarContatoInputSchema = z.object({ desafioId: z.uuid(), email: EmailSchema })

/**
 * O e-mail do CPF desconhecido (rota 2). Só ele aceita contato do chamador: o desafio de CPF conhecido recusa
 * (`DESAFIO_INVALIDO`), porque o código nunca vai para um contato que quem digitou o CPF escolheu.
 */
@injectable()
export class InformarContato extends Handler<typeof InformarContatoInputSchema, typeof CodigoEnviadoSchema> {
	readonly name = 'informar_contato'
	readonly auditoria = 'nao_registra'
	override readonly publico = true
	readonly inputSchema = InformarContatoInputSchema
	readonly outputSchema = CodigoEnviadoSchema

	constructor(
		private readonly desafios: DesafioRepository,
		private readonly envio: EnvioDeCodigo,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		return this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio) throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			desafio.informarContato(input.email, agora)
			return enviarCodigoDoDesafio(desafio, this.desafios, this.envio, agora, tx)
		})
	}
}
```

Antes de usar `auditoria = 'nao_registra'`, confira os valores aceitos em `@shared/types/Handler` (`grep -n "auditoria" packages/api/src/shared/types/Handler.ts`). Se o tipo pedir outro literal para "não registra", use esse. Não há cliente a quem atribuir o evento: o desconhecido ainda não existe.

```ts
// packages/api/src/identificacao/usecases/ReenviarCodigo.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EnvioDeCodigo } from '@identificacao/envio'
import type { ApplicationErrors } from '@identificacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DesafioRepository } from '@identificacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { CodigoEnviadoSchema, enviarCodigoDoDesafio } from './enviarCodigoDoDesafio'

export const ReenviarCodigoInputSchema = z.object({ desafioId: z.uuid() })

/** Código novo no mesmo desafio e ao mesmo destino (rota 4). O anterior deixa de valer; conta nos 3 por hora. */
@injectable()
export class ReenviarCodigo extends Handler<typeof ReenviarCodigoInputSchema, typeof CodigoEnviadoSchema> {
	readonly name = 'reenviar_codigo'
	readonly auditoria = 'nao_registra'
	override readonly publico = true
	readonly inputSchema = ReenviarCodigoInputSchema
	readonly outputSchema = CodigoEnviadoSchema

	constructor(
		private readonly desafios: DesafioRepository,
		private readonly envio: EnvioDeCodigo,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		return this.withTransaction(ctx, async tx => {
			const desafio = await this.desafios.findByIdForUpdate(input.desafioId, tx)
			if (!desafio) throw new BaseError<ApplicationErrors>('DESAFIO_INVALIDO')
			return enviarCodigoDoDesafio(desafio, this.desafios, this.envio, agora, tx)
		})
	}
}
```

Exporte os dois em `usecases/index.ts` e registre-os em `registry.ts` (`{ token: InformarContato, instance: InformarContato }`, idem `ReenviarCodigo`).

- [ ] **Step 4: Rodar e ver passar** — `cd packages/api && bun test src/identificacao && bun x tsc --noEmit` → PASS.

- [ ] **Step 5: Commit**

```bash
git add -A packages/api/src/identificacao
git commit -m "feat(api): inform contact and resend the identification code (task 29)"
```

---

### Task 9: `RenovarSessao` (rota 5)

**Files:**
- Create: `packages/api/src/identificacao/usecases/RenovarSessao.ts`
- Test: `packages/api/src/identificacao/usecases/RenovarSessao.test.ts`
- Modify: `usecases/index.ts`, `registry.ts`

**Interfaces:**
- Consumes: `SessaoRepository.findByRefreshHashForUpdate/save/revogarDoCliente`, `SessaoDoApp.renovar`, `hashDe`, `emitirTokenDeCliente`.
- Produces:
  ```ts
  RenovarSessaoInputSchema = z.object({ refreshToken: z.string().min(20).max(200) })
  RenovarSessaoOutputSchema = z.object({ token: z.string(), expiraEm: z.date(), refreshToken: z.string(), refreshExpiraEm: z.date() })
  ```

- [ ] **Step 1: Teste**

```ts
// packages/api/src/identificacao/usecases/RenovarSessao.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { verificarTokenDeCliente } from '@shared/auth'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, semearCliente, TABELAS, TestBed } from '@test/support'
import { RenovarSessao } from './RenovarSessao'

const codigoDo = async (p: Promise<unknown>) => ((await tryCatchAsync(() => p))[1] as { code?: string } | null)?.code

describe('RenovarSessao', () => {
	let bed: TestBed
	let renovar: RenovarSessao
	let sessoes: SessaoRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [SHARED_REGISTRY, INSTANCE_REGISTRY], tables: TABELAS })
		renovar = bed.resolve(RenovarSessao)
		sessoes = bed.resolve(SessaoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	async function aberta() {
		const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE_ID, new Date())
		await sessoes.save(sessao)
		return refreshToken
	}

	it('renova: token novo do mesmo cliente e refresh trocado', async () => {
		const r = await renovar.execute({ refreshToken: await aberta() }, {})
		expect(await verificarTokenDeCliente(r.token)).toBe(CLIENTE_ID)
		const r2 = await renovar.execute({ refreshToken: r.refreshToken }, {})
		expect(r2.refreshToken).not.toBe(r.refreshToken)
	})

	it('o refresh antigo usado de novo é SESSAO_INVALIDA e derruba o novo também', async () => {
		const antigo = await aberta()
		const { refreshToken: novo } = await renovar.execute({ refreshToken: antigo }, {})
		expect(await codigoDo(renovar.execute({ refreshToken: antigo }, {}))).toBe('SESSAO_INVALIDA')
		expect(await codigoDo(renovar.execute({ refreshToken: novo }, {}))).toBe('SESSAO_INVALIDA')
	})

	it('o mesmo refresh duas vezes em paralelo: um passa, o outro derruba tudo', async () => {
		const r = await aberta()
		const resultados = await Promise.allSettled([
			renovar.execute({ refreshToken: r }, {}),
			renovar.execute({ refreshToken: r }, {}),
		])
		expect(resultados.filter(x => x.status === 'fulfilled')).toHaveLength(1)
		const ok = resultados.find(x => x.status === 'fulfilled') as PromiseFulfilledResult<{ refreshToken: string }>
		expect(await codigoDo(renovar.execute({ refreshToken: ok.value.refreshToken }, {}))).toBe('SESSAO_INVALIDA')
	})

	it('refresh desconhecido é SESSAO_INVALIDA', async () => {
		expect(await codigoDo(renovar.execute({ refreshToken: 'x'.repeat(43) }, {}))).toBe('SESSAO_INVALIDA')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/identificacao/usecases/RenovarSessao.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

```ts
// packages/api/src/identificacao/usecases/RenovarSessao.ts
import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
import { emitirTokenDeCliente } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RenovarSessaoInputSchema = z.object({ refreshToken: z.string().min(20).max(200) })

export const RenovarSessaoOutputSchema = z.object({
	token: z.string(),
	expiraEm: z.date(),
	refreshToken: z.string(),
	refreshExpiraEm: z.date(),
})

/**
 * Token curto novo sem código (rota 5, decisão de 15/10), com rotação do refresh.
 *
 * Um refresh já substituído usado de novo quer dizer que duas partes têm o mesmo token: o dono legítimo e um
 * ladrão. Não dá para saber qual é qual, então **todas** as sessões do cliente caem, e as duas partes voltam ao
 * código por e-mail. O revogar roda numa transação própria, que termina antes de o erro subir; senão o rollback
 * o desfaria.
 */
@injectable()
export class RenovarSessao extends Handler<typeof RenovarSessaoInputSchema, typeof RenovarSessaoOutputSchema> {
	readonly name = 'renovar_sessao'
	readonly auditoria = 'nao_registra'
	override readonly publico = true
	readonly inputSchema = RenovarSessaoInputSchema
	readonly outputSchema = RenovarSessaoOutputSchema

	constructor(private readonly sessoes: SessaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const resultado = await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findByRefreshHashForUpdate(hashDe(input.refreshToken), tx)
			if (!sessao) return { invalida: true as const, reaproveitada: null }
			if (sessao.foiSubstituida) {
				await this.sessoes.revogarDoCliente(sessao.clienteId, agora, tx)
				return { invalida: true as const, reaproveitada: sessao.clienteId }
			}
			const { seguinte, refreshToken } = sessao.renovar(agora)
			await this.sessoes.save(sessao, tx)
			await this.sessoes.save(seguinte, tx)
			return { invalida: false as const, clienteId: sessao.clienteId, refreshToken, refreshExpiraEm: seguinte.expiraEm }
		})
		if (resultado.invalida) {
			if (resultado.reaproveitada) console.warn('[api] alarme: refresh do app reaproveitado; sessões revogadas')
			throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		}
		const { token, expiraEm } = await emitirTokenDeCliente(resultado.clienteId)
		return { token, expiraEm, refreshToken: resultado.refreshToken, refreshExpiraEm: resultado.refreshExpiraEm }
	}
}
```

`sessao.renovar(agora)` lança `SESSAO_INVALIDA` para a sessão revogada ou vencida. Esse erro sobe de dentro da transação, o que está certo: não há o que gravar.

O `console.warn` **não** leva o `clienteId`: o filtro de dado pessoal do log (task 49) é do Router, e este alarme sai fora dele.

Exporte e registre (`{ token: RenovarSessao, instance: RenovarSessao }`).

- [ ] **Step 4: Rodar e ver passar** — `cd packages/api && bun test src/identificacao && bun x tsc --noEmit` → PASS.

- [ ] **Step 5: Commit**

```bash
git add -A packages/api/src/identificacao
git commit -m "feat(api): renew the app session with refresh rotation and reuse detection (task 29)"
```

---

### Task 10: Rotas, aceite por HTTP e a prova do vermelho

**Files:**
- Create: `packages/api/src/identificacao/handlers/external.ts`, `handlers/index.ts`
- Test: `packages/api/src/identificacao/handlers/Identificacao.http.test.ts`
- Delete: `packages/api/src/cliente/handlers/external.ts`; tirar o export de `cliente/handlers/index.ts`
- Modify: `packages/api/src/index.ts`; `packages/api/src/shared/http/middlewares/PortaDoApp.http.test.ts`; `packages/api/src/equipe/handlers/rotas.test.ts` e `shared/http/Router.test.ts` se importarem `@cliente/handlers` `rotasExternas` (rode `grep -rn "rotasExternas as clienteExterno\|clienteExterno" packages/api/src`)

**Interfaces:**
- Consumes: os cinco usecases; `portaDoApp`; `criarRateLimit`.
- Produces: `export const rotasExternas: RouteRegistrar` em `@identificacao/handlers`, com:
  - `POST /clientes/identificacao` → `IdentificarCliente` (status 202)
  - `POST /clientes/identificacao/contato` → `InformarContato` (202)
  - `POST /clientes/identificacao/reenviar` → `ReenviarCodigo` (202)
  - `POST /clientes/identificacao/codigo` → `VerificarCodigo` (200)
  - `POST /clientes/sessao/renovar` → `RenovarSessao` (200)

- [ ] **Step 1: Teste de aceite (com os middlewares reais)**

```ts
// packages/api/src/identificacao/handlers/Identificacao.http.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { LimiteDeIdentificacao } from '@cliente/objects'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { rotasExternas as jornadaExterno } from '@jornada/handlers'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { cliente } from '@shared/db/drizzle/schema'
import { EmailProvider, type MockEmailProvider } from '@shared/email'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { SHARED_REGISTRY } from '@shared/registry'
import { CLIENTE_ID, semearCliente, semearCorretores, TABELAS, TestBed } from '@test/support'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasExternas } from './index'

const CPF_CONHECIDO = '52998224725'
const CPF_NOVO = '11144477735'

/**
 * O aceite da task 29: saber o CPF de alguém não basta para receber token. Pela rota, com o Router e os
 * middlewares reais, e com `APP_DO_CLIENTE_ABERTO=true` (com a porta fechada, tudo é 404 — ver PortaDoApp).
 */
describe('identificação do app por HTTP', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let email: MockEmailProvider
	const antes = process.env.APP_DO_CLIENTE_ABERTO

	const post = (caminho: string, corpo: unknown, token?: string) =>
		app.request(caminho, {
			method: 'POST',
			headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
			body: JSON.stringify(corpo),
		})
	/** O código do último e-mail, lido do HTML como o cliente leria. */
	const ultimoCodigo = () => /(\d{6})/.exec(email.enviados.at(-1)?.html ?? '')?.[1] as string

	beforeAll(async () => {
		process.env.APP_DO_CLIENTE_ABERTO = 'true'
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY, LEAD_REGISTRY, JORNADA_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
			testContainer: container,
		})
		app = new Hono<HonoEnv>()
		const rota = createRouter(app)
		rotasExternas(rota)
		jornadaExterno(rota)
		email = container.resolve(EmailProvider) as MockEmailProvider
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		email.enviados.length = 0
		container.resolve(LimiteDeIdentificacao).configurar({ limitePorCpf: 5, limiteDeNovos: 100 })
	})

	afterAll(async () => {
		if (antes === undefined) delete process.env.APP_DO_CLIENTE_ABERTO
		else process.env.APP_DO_CLIENTE_ABERTO = antes
		await bed.reset()
		await bed.destroy()
	})

	it('nenhum dos três caminhos da identificação devolve token', async () => {
		await semearCliente()
		for (const cpf of [CPF_CONHECIDO, CPF_NOVO]) {
			const r = await post('/clientes/identificacao', { cpf })
			expect(r.status).toBe(202)
			const corpo = await r.json()
			expect(corpo).not.toHaveProperty('token')
			expect(corpo).not.toHaveProperty('clienteId')
		}
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		const comEmail = await (await post('/clientes/identificacao', { cpf: CPF_CONHECIDO })).json()
		expect(comEmail).not.toHaveProperty('token')
	})

	it('só o código certo dá o token, e ele abre a jornada como antes', async () => {
		const { desafioId } = await (await post('/clientes/identificacao', { cpf: CPF_NOVO })).json()
		await post('/clientes/identificacao/contato', { desafioId, email: 'maria@gmail.com' })

		const errado = await post('/clientes/identificacao/codigo', { desafioId, codigo: '000000', cpf: CPF_NOVO })
		expect(errado.status).toBe(422)

		const certo = await post('/clientes/identificacao/codigo', { desafioId, codigo: ultimoCodigo(), cpf: CPF_NOVO })
		expect(certo.status).toBe(200)
		const { token, refreshToken } = await certo.json()
		expect(refreshToken).toBeTruthy()

		const jornada = await app.request('/jornada', { headers: { authorization: `Bearer ${token}` } })
		expect(jornada.status).not.toBe(401)
	})

	it('o refresh renova, e o antigo usado de novo dá 401 e derruba o novo', async () => {
		const { desafioId } = await (await post('/clientes/identificacao', { cpf: CPF_NOVO })).json()
		await post('/clientes/identificacao/contato', { desafioId, email: 'maria@gmail.com' })
		const { refreshToken: antigo } = await (
			await post('/clientes/identificacao/codigo', { desafioId, codigo: ultimoCodigo(), cpf: CPF_NOVO })
		).json()

		const renovado = await post('/clientes/sessao/renovar', { refreshToken: antigo })
		expect(renovado.status).toBe(200)
		const { refreshToken: novo } = await renovado.json()

		expect((await post('/clientes/sessao/renovar', { refreshToken: antigo })).status).toBe(401)
		expect((await post('/clientes/sessao/renovar', { refreshToken: novo })).status).toBe(401)
	})

	it('o desafio de CPF conhecido não aceita contato do chamador', async () => {
		await semearCliente()
		await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
		const { desafioId } = await (await post('/clientes/identificacao', { cpf: CPF_CONHECIDO })).json()
		const r = await post('/clientes/identificacao/contato', { desafioId, email: 'ladrao@x.com' })
		expect(r.status).toBe(404)
		expect(email.enviados.map(e => e.para)).toEqual(['maria@gmail.com'])
	})
})
```

Confira o caminho de leitura da jornada nas rotas de `@jornada/handlers` (`grep -n "rota\." packages/api/src/jornada/handlers/external.ts`) e use o caminho real no lugar de `/jornada` se for outro.

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/identificacao/handlers` → FAIL.

- [ ] **Step 3: Implementar as rotas**

```ts
// packages/api/src/identificacao/handlers/external.ts
import {
	IdentificarCliente,
	InformarContato,
	ReenviarCodigo,
	RenovarSessao,
	VerificarCodigo,
} from '@identificacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/**
 * A porta do app do cliente (task 29, frente 1): CPF → desafio → código → token. Uma instância de rate limit
 * por IP para as cinco rotas, como a identificação já tinha (o que ele segura e o que não segura está em
 * `RateLimit.ts`). Fechadas enquanto não há app (`portaDoApp`, task 52).
 */
const limite = criarRateLimit()
const middlewares = [portaDoApp, limite]

const ERROS_DO_DESAFIO = {
	IDENTIFICACAO_EM_EXCESSO: 429,
	DESAFIO_INVALIDO: 404,
	DESAFIO_EXPIRADO: 410,
	CODIGO_INVALIDO: 422,
} as const

export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/clientes/identificacao', IdentificarCliente, { middlewares, status: 202, erros: ERROS_DO_DESAFIO })
	rota.post('/clientes/identificacao/contato', InformarContato, { middlewares, status: 202, erros: ERROS_DO_DESAFIO })
	rota.post('/clientes/identificacao/reenviar', ReenviarCodigo, { middlewares, status: 202, erros: ERROS_DO_DESAFIO })
	rota.post('/clientes/identificacao/codigo', VerificarCodigo, { middlewares, erros: ERROS_DO_DESAFIO })
	rota.post('/clientes/sessao/renovar', RenovarSessao, { middlewares, erros: { SESSAO_INVALIDA: 401 } })
}
```
```ts
// packages/api/src/identificacao/handlers/index.ts
export * from './external'
```

Confira que o Router aceita `status` em `rota.post` (o `rotasInternas` de cliente usa `status: 201`) e que ele devolve `publicDetails` no corpo do erro (`grep -n "publicDetails" packages/api/src/shared/http/Router.ts`).

Em `src/index.ts`: importe `{ rotasExternas as identificacaoExterno } from '@identificacao/handlers'` e `{ INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'`, faça `registerAll(container, IDENTIFICACAO_REGISTRY.real)` depois do de `CLIENTE`, troque `clienteExterno` por `identificacaoExterno` na lista do `createApp` e apague o import de `clienteExterno`. Apague `cliente/handlers/external.ts` e o `export * from './external'` de `cliente/handlers/index.ts`.

No `PortaDoApp.http.test.ts`, troque `import { rotasExternas as clienteExterno } from '@cliente/handlers'` por `import { rotasExternas as clienteExterno } from '@identificacao/handlers'`, acrescente `INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY` de `@identificacao/registry` aos registries, e acrescente à lista `ESCRITAS_DO_APP` as quatro rotas novas:
```ts
	{ caminho: '/clientes/identificacao/contato', corpo: { desafioId: DOCUMENTO, email: 'a@b.com' } },
	{ caminho: '/clientes/identificacao/reenviar', corpo: { desafioId: DOCUMENTO } },
	{ caminho: '/clientes/identificacao/codigo', corpo: { desafioId: DOCUMENTO, codigo: '123456', cpf: CPF } },
	{ caminho: '/clientes/sessao/renovar', corpo: { refreshToken: 'x'.repeat(43) } },
```
Se esse teste afirma o que acontece com a porta **aberta** (o comportamento de hoje, que devolvia token), ajuste a afirmação para `202` sem token na identificação.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/identificacao src/shared/http src/equipe/handlers && bun x tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Provar o vermelho**

Em `VerificarCodigo.ts`, troque temporariamente `const [, erro] = tryCatch(() => desafio.verificar(input.codigo, agora))` por `const erro = null`. Rode `bun test src/identificacao/handlers`. Expected: FAIL em "só o código certo dá o token" (o `000000` passaria). Desfaça a troca (`git checkout -- packages/api/src/identificacao/usecases/VerificarCodigo.ts`) e rode de novo: PASS. Anote o resultado para a descrição da PR.

- [ ] **Step 6: Rodar a API inteira**

Run: `cd packages/api && bun test`
Expected: tudo verde. Algum teste antigo que esperava token de `POST /clientes/identificacao` precisa passar a fazer o caminho do código; ajuste-o a partir do `Identificacao.http.test.ts`.

- [ ] **Step 7: Commit**

```bash
git add -A packages/api/src
git commit -m "feat(api): app identification routes require the code before any token (task 29)"
```

---

### Task 11: Editar contato no Hub (API) e a revogação automática

**Files:**
- Create: `packages/api/src/cliente/usecases/EditarContatoDoCliente.ts`
- Test: `packages/api/src/cliente/usecases/EditarContatoDoCliente.test.ts`
- Modify: `cliente/usecases/index.ts`, `cliente/registry.ts`, `cliente/handlers/internal.ts`, `cliente/entities/Cliente.ts` (método `editarContato`)
- Modify: `titular/usecases/CorrigirDados.ts` (+ o teste dele)
- Modify: `hub/usecases/DetalheDoCliente.ts` (+ teste): `temEmail: boolean`

**Interfaces:**
- Consumes: `ClienteRepository.findByIdForUpdate/save`, `alcanca`/`escopoDe` (`@cliente/objects`), `SessaoRepository.revogarDoCliente` (registrar `@identificacao/registry` junto), `EmailSchema`, `TelefoneSchema`.
- Produces:
  ```ts
  EditarContatoDoClienteInputSchema = z.object({ id: z.uuid(), email: EmailSchema.optional(), telefone: TelefoneSchema.optional() })
    .refine(v => v.email !== undefined || v.telefone !== undefined)
  EditarContatoDoClienteOutputSchema = z.object({ campos: z.array(z.enum(['email', 'telefone'])), sessoesRevogadas: z.number() })
  Cliente.editarContato({ email?, telefone? }): ('email' | 'telefone')[]
  ```
  Rota: `PATCH /clientes/:id/contato`, papéis `CORRETOR` (só a carteira) e `GERENTE`, `CLIENTE_NAO_ENCONTRADO: 404`.

- [ ] **Step 1: Teste**

```ts
// packages/api/src/cliente/usecases/EditarContatoDoCliente.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY as IDENTIFICACAO_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, sessaoDoApp } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CLIENTE_ID,
	CORRETOR_ID,
	eventosDe,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, isNull } from 'drizzle-orm'
import { EditarContatoDoCliente } from './EditarContatoDoCliente'

const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO_CORRETOR, email: 'o@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }

describe('EditarContatoDoCliente', () => {
	let bed: TestBed
	let editar: EditarContatoDoCliente

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, IDENTIFICACAO_REGISTRY],
			tables: TABELAS,
		})
		editar = bed.resolve(EditarContatoDoCliente)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCorretores()
		await semearCliente()
		await db.update(cliente).set({ corretorId: CORRETOR_ID }).where(eq(cliente.id, CLIENTE_ID))
		await bed.resolve(SessaoRepository).save(SessaoDoApp.abrir(CLIENTE_ID, new Date()).sessao)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	const vivas = () => db.select().from(sessaoDoApp).where(isNull(sessaoDoApp.revogadaEm))

	it('o corretor da carteira cadastra o e-mail, e as sessões do app caem', async () => {
		const r = await editar.execute({ id: CLIENTE_ID, email: ' Maria@Gmail.com ' }, corretor)
		expect(r).toEqual({ campos: ['email'], sessoesRevogadas: 1 })
		const [c] = await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID))
		expect(c?.email).toBe('maria@gmail.com')
		expect(await vivas()).toHaveLength(0)
	})

	it('mudar só o telefone não derruba sessão', async () => {
		const r = await editar.execute({ id: CLIENTE_ID, telefone: '83999998888' }, gerente)
		expect(r).toEqual({ campos: ['telefone'], sessoesRevogadas: 0 })
		expect(await vivas()).toHaveLength(1)
	})

	it('corretor de outra carteira não acha o cliente', async () => {
		const [, erro] = await tryCatchAsync(() => editar.execute({ id: CLIENTE_ID, email: 'a@b.com' }, outro))
		expect((erro as { code?: string }).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('a auditoria diz os campos, nunca os valores', async () => {
		await editar.execute({ id: CLIENTE_ID, email: 'maria@gmail.com', telefone: '83999998888' }, corretor)
		const [evento] = await eventosDe('editar_contato_do_cliente')
		expect(evento?.dados).toEqual({ campos: ['email', 'telefone'], sessoesRevogadas: 1 })
		expect(JSON.stringify(evento)).not.toContain('maria@gmail.com')
		expect(JSON.stringify(evento)).not.toContain('83999998888')
	})
})
```

E no teste do `CorrigirDados` (`titular/usecases/CorrigirDados.test.ts`), acrescente um caso, no estilo dos que já existem lá: a correção do e-mail de um cliente com sessão do app viva deixa `sessao_do_app.revogada_em` preenchido. Registre `IDENTIFICACAO_REGISTRY` no `TestBed` desse arquivo.

No teste do `DetalheDoCliente`, acrescente: `temEmail` é `false` sem e-mail e `true` com e-mail, e o e-mail nunca aparece na resposta.

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/api && bun test src/cliente/usecases/EditarContatoDoCliente.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

Em `cliente/entities/Cliente.ts`, logo depois de `corrigirDados`:

```ts
	/** O contato pelo Hub (task 29, frente 1). Devolve só o que mudou de fato, como a correção do titular. */
	editarContato({ email, telefone }: { email?: string; telefone?: string }): ('email' | 'telefone')[] {
		return this.corrigirDados({ email, telefone }) as ('email' | 'telefone')[]
	}
```

```ts
// packages/api/src/cliente/usecases/EditarContatoDoCliente.ts
import type { ApplicationErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { EmailSchema } from '@shared/objects/Email'
import { TelefoneSchema } from '@shared/objects/Telefone'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EditarContatoDoClienteInputSchema = z
	.object({ id: z.uuid(), email: EmailSchema.optional(), telefone: TelefoneSchema.optional() })
	.refine(v => v.email !== undefined || v.telefone !== undefined, { message: 'informe o e-mail ou o telefone' })

export const EditarContatoDoClienteOutputSchema = z.object({
	campos: z.array(z.enum(['email', 'telefone'])),
	sessoesRevogadas: z.number(),
})

/**
 * O "Editar contato" do detalhe do cliente (task 29, frente 1). Existe porque o app manda o cliente cadastrado sem
 * e-mail falar com a DW (decisão de 15/10), e o corretor precisa de onde pôr o e-mail.
 *
 * **O e-mail mudou, as sessões do app caem.** O código de acesso vai para o e-mail do cadastro; quem entrou com o
 * e-mail de antes não pode seguir dentro.
 *
 * Pode o corretor da carteira e o Gerente (o mesmo alcance de `DeclararRenda`, mais o Gerente). A auditoria diz os
 * campos, nunca os valores.
 */
@injectable()
export class EditarContatoDoCliente extends Handler<
	typeof EditarContatoDoClienteInputSchema,
	typeof EditarContatoDoClienteOutputSchema
> {
	readonly name = 'editar_contato_do_cliente'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = EditarContatoDoClienteInputSchema
	readonly outputSchema = EditarContatoDoClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly sessoes: SessaoRepository,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(input.id, tx)
			if (!cliente || !alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null))
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')

			const campos = cliente.editarContato({ email: input.email, telefone: input.telefone })
			await this.clientes.save(cliente, tx)
			const sessoesRevogadas = campos.includes('email')
				? await this.sessoes.revogarDoCliente(cliente.id.value, new Date(), tx)
				: 0
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: cliente.id.value,
				clienteId: cliente.id.value,
				dados: { campos, sessoesRevogadas },
			})
			return { campos, sessoesRevogadas }
		})
	}
}
```

Confira com `grep -n "export function alcanca\|export function escopoDe" packages/api/src/cliente/objects/EscopoDeClientes.ts` que o Gerente alcança qualquer cliente. Se o escopo do Gerente não for "todos", troque a checagem por `papel === GERENTE || alcanca(...)`.

Exporte em `cliente/usecases/index.ts`, registre em `cliente/registry.ts`, e em `cliente/handlers/internal.ts`:
```ts
	/** O e-mail e o telefone pelo Hub (task 29). Mudar o e-mail derruba as sessões do app. */
	rota.patch('/clientes/:id/contato', EditarContatoDoCliente, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
```
O `ClienteRepository` não depende de `@identificacao`, mas o usecase sim: todo `TestBed` e o `index.ts` que registram `CLIENTE_REGISTRY` com este usecase precisam do `IDENTIFICACAO_REGISTRY` também. Rode `grep -rln "CLIENTE_REGISTRY" packages/api/src packages/api/tests` e acrescente onde o container for resolver `EditarContatoDoCliente` (no mínimo os testes que montam `rotasInternas` de cliente).

Em `CorrigirDados.ts`, injete `SessaoRepository` e, depois de `await this.clientes.save(cliente, tx)`:
```ts
			// o código do app vai para o e-mail do cadastro: com ele trocado, quem entrou antes sai (task 29)
			if (noCadastro.includes('email')) await this.sessoes.revogarDoCliente(cliente.id.value, new Date(), tx)
```

Em `DetalheDoCliente.ts`, acrescente `temEmail: z.boolean()` ao schema do `cliente` e preencha com `cliente.email !== null` na montagem (siga o caminho do `telefone` no mesmo arquivo).

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/cliente src/titular src/hub && bun x tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A packages/api/src
git commit -m "feat(api): edit client contact from the Hub and revoke app sessions on e-mail change (task 29)"
```

---

### Task 12: "Editar contato" na tela, pen e régua

> Esta task precisa do app **Pen** aberto no `design/dw-hub.pen` (export da régua) e é a única que mexe em tela. Se quem executa não tem o Pen, pare antes do Step 3 e peça ao Gabriel.

**Files:**
- Create: `packages/site/components/hub/DialogoDeContato.tsx`, `.test.tsx`, `.stories.tsx`
- Modify: `packages/site/components/hub/gerente/conectadas/ClienteConectada.tsx` (estado do diálogo e a chamada); o componente de tela `Cliente` (procure `export function Cliente(` em `packages/site/components/hub`) ganha `aoEditarContato?: () => void`
- Modify: `design/dw-hub.pen` (nó novo do diálogo), `fidelity.config.json` (o nó no grupo de quem já mede o detalhe do cliente)

**Interfaces:**
- Consumes: `PATCH /clientes/:id/contato` (Task 11), `temEmail` do `DetalheLido.cliente` (Task 11), `Dialogo` (`components/hub/Dialogo.tsx`), `Campo` (`components/hub/Campo.tsx`), `chamarApi`, `mensagemDoErro`, `useAvisar`.
- Produces:
  ```ts
  interface DialogoDeContatoProps {
    temEmail: boolean
    enviando?: boolean
    erro?: string
    aoCancelar?: () => void
    aoSalvar?: (dados: { email?: string; telefone?: string }) => void
  }
  ```

- [ ] **Step 1: Teste do diálogo**

```tsx
// packages/site/components/hub/DialogoDeContato.test.tsx
import { describe, expect, it, mock } from 'bun:test'
import { fireEvent, render, screen } from '@testing-library/react'
import { DialogoDeContato } from './DialogoDeContato'

describe('DialogoDeContato', () => {
	it('sem e-mail no cadastro, explica que o app precisa dele', () => {
		render(<DialogoDeContato temEmail={false} />)
		expect(screen.getByText(/O app manda o código de acesso para este e-mail/)).toBeTruthy()
	})

	it('com e-mail, avisa que trocar desconecta o app', () => {
		render(<DialogoDeContato temEmail />)
		expect(screen.getByText(/desconecta o app do cliente/)).toBeTruthy()
	})

	it('salva só o que foi preenchido', () => {
		const aoSalvar = mock()
		render(<DialogoDeContato temEmail={false} aoSalvar={aoSalvar} />)
		fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'maria@gmail.com' } })
		fireEvent.click(screen.getByRole('button', { name: 'Salvar contato' }))
		expect(aoSalvar).toHaveBeenCalledWith({ email: 'maria@gmail.com' })
	})

	it('sem nada preenchido, o salvar fica desabilitado', () => {
		render(<DialogoDeContato temEmail={false} />)
		expect((screen.getByRole('button', { name: 'Salvar contato' }) as HTMLButtonElement).disabled).toBe(true)
	})
})
```

Confira como os outros testes de diálogo importam o `render` (`head -5 packages/site/components/hub/DialogoDeMotivo.test.tsx`) e use o mesmo.

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/site && bun test components/hub/DialogoDeContato.test.tsx` → FAIL.

- [ ] **Step 3: Desenhar no pen**

No `design/dw-hub.pen`, copie o nó do diálogo de anotação (`DialogoDeAnotacao`, ache o id com `bun fidelity:pen node` pela busca do nome) e monte o "Editar contato": título "Editar contato", subtítulo com o nome do cliente, dois `Campo` ("E-mail", "Telefone"), a explicação e os botões "Cancelar" e "Salvar contato". Salve **com o Save do Pen**: edição por MCP fica em memória. Anote o id do nó novo.

- [ ] **Step 4: Implementar o diálogo**

```tsx
// packages/site/components/hub/DialogoDeContato.tsx
'use client'

import { Contact } from 'lucide-react'
import { useState } from 'react'
import { Campo } from './Campo'
import { Dialogo } from './Dialogo'

export interface DialogoDeContatoProps {
	/** Se o cadastro já tem e-mail: muda a explicação, nunca mostra o e-mail. */
	temEmail: boolean
	enviando?: boolean
	erro?: string
	aoCancelar?: () => void
	aoSalvar?: (dados: { email?: string; telefone?: string }) => void
}

/**
 * O "Editar contato" do detalhe do cliente (task 29, frente 1). O app manda o código de acesso para o e-mail do
 * cadastro; o cliente que o corretor cadastrou sem e-mail não entra até alguém pôr um aqui. Trocar o e-mail
 * desconecta o app (a API revoga as sessões). Os campos nascem vazios: o que fica vazio não muda.
 */
export function DialogoDeContato(props: DialogoDeContatoProps) {
	const [email, setEmail] = useState('')
	const [telefone, setTelefone] = useState('')
	const preenchido = email.trim() !== '' || telefone.trim() !== ''
	const salvar = () =>
		props.aoSalvar?.({
			...(email.trim() ? { email: email.trim() } : {}),
			...(telefone.trim() ? { telefone: telefone.trim() } : {}),
		})

	return (
		<Dialogo
			icone={Contact}
			titulo="Editar contato"
			erro={props.erro}
			aoCancelar={props.aoCancelar}
			bloqueado={props.enviando}
			primario={{
				rotulo: props.enviando ? 'Salvando…' : 'Salvar contato',
				icone: Contact,
				carregando: props.enviando,
				desabilitado: props.enviando || !preenchido,
				aoClicar: salvar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				{props.temEmail
					? 'Trocar o e-mail desconecta o app do cliente: ele entra de novo com o código que chega no e-mail novo.'
					: 'O app manda o código de acesso para este e-mail. Sem ele, o cliente não consegue entrar.'}
			</p>
			<Campo rotulo="E-mail" tipo="email" valor={email} aoMudar={setEmail} />
			<Campo rotulo="Telefone" tipo="tel" valor={telefone} aoMudar={setTelefone} />
		</Dialogo>
	)
}
```

Os nomes das props do `Campo` (`rotulo`, `tipo`, `valor`, `aoMudar`) e do `Dialogo` (`topo`, `subtitulo`) seguem os outros diálogos; confira em `Campo.tsx` e `Dialogo.tsx` e ajuste se diferirem. Se o `Dialogo` exigir `topo`, use o do pen.

Story (`DialogoDeContato.stories.tsx`), no formato de `DialogoDeCancelarPedido.stories.tsx`, com duas histórias (`SemEmail`, `ComEmail`) e `parameters.fidelity = { pen: '<id do nó>' }` na que o pen desenhou.

- [ ] **Step 5: Ligar na tela**

No componente `Cliente`, aceite `aoEditarContato?: () => void` e mostre, no cabeçalho do cliente, uma ação "Editar contato" (`LinkDeAcao`, igual às outras ações do cabeçalho) quando a prop vier. No `ClienteConectada`:

```tsx
	const [editandoContato, setEditandoContato] = useState(false)
	const [salvandoContato, setSalvandoContato] = useState(false)
	const [erroDoContato, setErroDoContato] = useState<string | undefined>()
	async function salvarContato(dados: { email?: string; telefone?: string }) {
		setSalvandoContato(true)
		setErroDoContato(undefined)
		try {
			await chamarApi(`/clientes/${id}/contato`, { metodo: 'PATCH', corpo: dados })
			setEditandoContato(false)
			await recarregar()
			avisar('Contato salvo')
		} catch (e) {
			setErroDoContato(mensagemDoErro(e))
		} finally {
			setSalvandoContato(false)
		}
	}
```
e passe `aoEditarContato={() => setEditandoContato(true)}` ao `<Cliente>`, com o diálogo renderizado quando `editandoContato`:
```tsx
			{editandoContato && (
				<DialogoDeContato
					temEmail={cliente.temEmail}
					enviando={salvandoContato}
					erro={erroDoContato}
					aoCancelar={() => setEditandoContato(false)}
					aoSalvar={salvarContato}
				/>
			)}
```
Acrescente `temEmail: boolean` ao `DetalheLido.cliente` (opcional, `temEmail?: boolean`, com `?? false` no uso: a API de antes não manda). Confira se `chamarApi` aceita `'PATCH'` (o `agir` do mesmo arquivo já usa).

- [ ] **Step 6: Rodar e medir**

Run:
```bash
cd packages/site && bun test components/hub && bun x tsc --noEmit
cd ../.. && bun fidelity --pen <id do nó> && bun fidelity --group <grupo do detalhe do cliente>
```
Expected: testes e tsc verdes; a régua sai com código 0.

- [ ] **Step 7: Commit**

```bash
git add -A packages/site design/dw-hub.pen fidelity.config.json design/telas
git commit -m "feat(hub): edit client contact dialog on the client detail (task 29)"
```

---

### Task 13: Documentação e entrega

**Files:**
- Modify: `docs/BACKLOG.md` (linha da 29: frente 1 entregue, com o número da PR), `docs/estado-do-projeto.md` (a seção do risco da #141: fechado pela frente 1 para quando o app abrir; a contenção da camada 1 continua até lá)

- [ ] **Step 1: Atualizar os dois docs**, citando as rotas novas e a decisão "cliente do app sem corretor até verificar".

- [ ] **Step 2: Verificação final**

Run:
```bash
cd packages/api && bun test && bun x tsc --noEmit
cd ../site && bun test app lib components && bun x tsc --noEmit
cd ../.. && bun x biome check packages/api/src/identificacao packages/api/src/cliente packages/api/src/titular packages/api/src/hub packages/site/components/hub
```
Expected: tudo verde.

- [ ] **Step 3: Revisão**

Rode o skill `revisar-pr` sobre `git diff origin/main...HEAD`, corrija o que proceder em commits `fix: address the review of #N` e publique a revisão na PR.

- [ ] **Step 4: Commit e PR**

```bash
git add docs
git commit -m "docs: task 29 front 1 delivered"
```
PR com: o que muda, as cinco rotas, a prova do vermelho (Task 10, Step 5), a migration 0072 (só aditiva) e o que fica para o Gabriel (nada no painel: a porta `APP_DO_CLIENTE_ABERTO` segue fechada até o app).
