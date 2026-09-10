# Interesse, Negociação e Solicitação — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** entregar na API os três agregados do fluxo comercial — o interesse que nasce no app, a negociação que bloqueia a unidade, e a solicitação administrativa de troca ou cancelamento.

**Architecture:** três módulos novos em `packages/api/src/`, cada um no molde de `jornada`: entidade com máquina de estados testada isoladamente, repositório abstrato com implementação Mock e Drizzle, usecases estendendo `Handler` com a permissão declarada em `papeis`, e `registry.ts` fazendo o wiring por modo. As invariantes que decidem corrida — uma negociação ativa por unidade, uma por cliente, uma solicitação pendente por negociação — são índices únicos parciais no Postgres, e o usecase traduz a violação em erro de negócio.

**Tech Stack:** Bun, TypeScript strict com `noUncheckedIndexedAccess`, Hono, Zod 4, Drizzle + Postgres 5437, `tsyringe-neo` para DI, `bun test`.

**Spec:** `docs/superpowers/specs/2026-09-10-negociacao-design.md` — leia antes da Task 1. O plano executa a spec; onde este documento e a spec discordarem, a spec manda.

## Global Constraints

- **Domínio em português, fundação técnica em inglês.** `Interesse`, `Negociacao`, `Solicitacao`, `etapaAtual()`, `encerrar()` de um lado; `Handler`, `AggregateRoot`, `TestBed`, `registerAll` do outro.
- **Commits em inglês. Nunca usar o trailer `Co-Authored-By`** — há hook de git que bloqueia a chamada inteira.
- **Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.** Sem isso o Biome converte para `import type`, o `design:paramtypes` some e a API quebra em runtime com `TypeInfo not known for "Object"`. Nem `bun run lint` nem `tsc` pegam.
- **Teste antes da implementação** nas entidades e nos usecases.
- **Postgres local na 5437.** Nunca 5432 (meds), 5433 (PIAF), 5434 (findyourmine), 5435 (Daybid), 5436 (CODM).
- **Toda tabela nova leva `.enableRLS()`** sem policy, fechando-a para a Data API do Supabase, como `usuario` e `convite` fazem.
- **Dinheiro é `numeric` e trafega como string decimal**, nunca float.
- Branch: `feat/negociacao`, já criada, saindo de `main`. Commit ao fim de cada task.

## Estrutura de arquivos

```
packages/api/src/
  interesse/
    entities/       Interesse.ts, Interesse.test.ts, index.ts
    enums/          EstadoInteresse.ts, index.ts
    errors/         index.ts
    repositories/   InteresseRepository.ts, MockInteresseRepository.ts,
                    DrizzleInteresseRepository.ts, InteresseRepository.test.ts, index.ts
    usecases/       RegistrarInteresse.ts, ListarInteresses.ts, AvancarInteresse.ts,
                    EncerrarInteresse.ts, *.test.ts, index.ts
    handlers/       external.ts, internal.ts, index.ts
    registry.ts
  negociacao/       mesma estrutura; usecases IniciarNegociacao, AvancarEtapa,
                    ListarNegociacoes, ObterNegociacao, ObterMinhaNegociacao
  solicitacao/      mesma estrutura; usecases AbrirSolicitacao, ListarSolicitacoes,
                    AprovarSolicitacao, RecusarSolicitacao, CancelarSolicitacao
  shared/db/drizzle/schema/
    interesse.ts, negociacao.ts, solicitacao.ts  (novos)
    index.ts                                      (modificado)
```

Um arquivo por usecase, como nos módulos existentes. `IniciarNegociacao` e `AbrirSolicitacao` são os dois arquivos densos do plano — cada um orquestra três agregados numa transação — e por isso cada um tem sua própria task.

---

### Task 1: Schema, migration e as cinco constraints

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/interesse.ts`
- Create: `packages/api/src/shared/db/drizzle/schema/negociacao.ts`
- Create: `packages/api/src/shared/db/drizzle/schema/solicitacao.ts`
- Create: `packages/api/src/shared/db/drizzle/schema/comercial.constraints.test.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts`
- Modify: `packages/api/src/shared/db/UniqueViolation.ts` (bloco `CONSTRAINT`)
- Modify: `packages/api/tests/support/semear.ts` (`TABELAS`, `semearUnidade`)

**Interfaces:**
- Consumes: `cliente`, `unidade`, `usuario` do schema existente.
- Produces: tabelas `interesse`, `negociacao`, `solicitacao`; enums `estadoInteresse`, `etapaNegociacao`, `tipoSolicitacao`, `estadoSolicitacao`; `CONSTRAINT.INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO`, `CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA`, `CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA`, `CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA`, `CONSTRAINT.SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA`; `semearUnidade(...)` e `semearEmpreendimento(...)` em `@test/support`.

- [ ] **Step 1: Escrever o schema do interesse**

`packages/api/src/shared/db/drizzle/schema/interesse.ts`:

```ts
import { sql } from 'drizzle-orm'
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { unidade } from './estoque'
import { usuario } from './usuario'

export const estadoInteresse = pgEnum('estado_interesse', [
	'RECEBIDO',
	'CONTATO_REALIZADO',
	'VISITA_AGENDADA',
	'UNIDADE_ESCOLHIDA',
	'CONVERTIDO',
	'NAO_SELECIONADO',
])

/**
 * O que o cliente diz no app ao tocar `Tenho interesse`.
 *
 * Não bloqueia unidade: N interesses convivem sobre a mesma unidade `DISPONIVEL`, e é isso
 * que separa este agregado da negociação. Quem tira a unidade do estoque é `IniciarNegociacao`.
 *
 * O índice único é **parcial**, sobre os estados vivos. Sem o `where`, o cliente que
 * perdeu uma unidade nunca mais poderia demonstrar interesse nela — e o interesse encerrado
 * precisa continuar na tabela, porque é o histórico de atendimento do corretor.
 *
 * `corretor_id` é nulável porque `cliente.corretor_id` é: o interesse pode nascer antes de o
 * cliente ter dono de carteira. Ele é copiado no nascimento e não relido depois — se a
 * carteira for redistribuída, a fila de quem atendeu não se reescreve para trás.
 */
export const interesse = pgTable(
	'interesse',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		unidadeId: uuid('unidade_id')
			.notNull()
			.references(() => unidade.id),
		corretorId: uuid('corretor_id').references(() => usuario.id),
		estado: estadoInteresse('estado').notNull().default('RECEBIDO'),
		observacao: text('observacao'),
		encerradoEm: timestamp('encerrado_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('interesse_cliente_unidade_ativo_unico')
			.on(table.clienteId, table.unidadeId)
			.where(sql`${table.estado} not in ('CONVERTIDO', 'NAO_SELECIONADO')`),
		index('interesse_unidade_idx').on(table.unidadeId),
		index('interesse_corretor_idx').on(table.corretorId),
	],
).enableRLS()
```

- [ ] **Step 2: Escrever o schema da negociação**

`packages/api/src/shared/db/drizzle/schema/negociacao.ts`:

```ts
import { sql } from 'drizzle-orm'
import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { unidade } from './estoque'
import { interesse } from './interesse'
import { usuario } from './usuario'

export const etapaNegociacao = pgEnum('etapa_negociacao', [
	'INICIADA',
	'FINANCIAMENTO_EM_ANDAMENTO',
	'CONTRATO_ASSINADO',
	'IMOVEL_ENTREGUE',
	'CANCELADA',
])

/**
 * A venda, do bloqueio da unidade à entrega das chaves.
 *
 * **Dois índices únicos parciais, e cada um responde a uma pergunta diferente.** O de
 * unidade é a regra que o `docs/dw-hub-infra-backlog.md` manda garantir no banco: dois
 * corretores clicando quase juntos leem "disponível" antes de qualquer um gravar, e quem
 * arbitra é o índice, não o `SELECT`. O de cliente sustenta a tela 20 do Hub e a rota do
 * app, ambas no singular — se a DW passar a admitir um cliente negociando dois imóveis, é
 * este que cai, e nada mais muda.
 *
 * `correspondente_id` é nulável de propósito: quando nenhum correspondente está disponível,
 * a negociação nasce sem dono e entra na fila de decisão do administrador. Atribuir a
 * alguém inativo para "não travar" mandaria o processo para quem não vai olhar para ele.
 *
 * `encerrada_em` é a data de que a regra de LGPD do acesso de 30 dias vai precisar quando
 * `AcessoDocumento` existir.
 */
export const negociacao = pgTable(
	'negociacao',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		unidadeId: uuid('unidade_id')
			.notNull()
			.references(() => unidade.id),
		corretorId: uuid('corretor_id')
			.notNull()
			.references(() => usuario.id),
		interesseId: uuid('interesse_id')
			.notNull()
			.references(() => interesse.id),
		correspondenteId: uuid('correspondente_id').references(() => usuario.id),
		etapa: etapaNegociacao('etapa').notNull().default('INICIADA'),
		encerradaEm: timestamp('encerrada_em', { withTimezone: true }),
		motivoEncerramento: text('motivo_encerramento'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('negociacao_unidade_ativa_unica')
			.on(table.unidadeId)
			.where(sql`${table.etapa} not in ('IMOVEL_ENTREGUE', 'CANCELADA')`),
		uniqueIndex('negociacao_cliente_ativa_unica')
			.on(table.clienteId)
			.where(sql`${table.etapa} not in ('IMOVEL_ENTREGUE', 'CANCELADA')`),
		/** A carga do correspondente é `count(*)` por este id, e é lida a cada distribuição. */
		index('negociacao_correspondente_idx').on(table.correspondenteId),
		index('negociacao_corretor_idx').on(table.corretorId),
	],
).enableRLS()
```

- [ ] **Step 3: Escrever o schema da solicitação**

`packages/api/src/shared/db/drizzle/schema/solicitacao.ts`:

```ts
import { sql } from 'drizzle-orm'
import { pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { unidade } from './estoque'
import { negociacao } from './negociacao'
import { usuario } from './usuario'

export const tipoSolicitacao = pgEnum('tipo_solicitacao', ['TROCA_DE_UNIDADE', 'CANCELAMENTO'])
export const estadoSolicitacao = pgEnum('estado_solicitacao', [
	'PENDENTE',
	'APROVADA',
	'RECUSADA',
	'CANCELADA',
])

/**
 * O que o corretor pede e o administrador decide: trocar a unidade ou cancelar a venda.
 *
 * A troca **pré-bloqueia** a unidade nova na abertura, então aprovar nunca falha por
 * estoque. O custo é duas unidades fora do estoque enquanto ninguém decide, e os dois
 * índices parciais abaixo são o que segura isso: um limita a uma solicitação aberta por
 * negociação, o outro impede dois corretores de pré-bloquearem a mesma unidade nova.
 *
 * `motivo` é obrigatório na abertura e `motivo_decisao` na recusa — fila de decisões sem
 * motivo é lista que ninguém consegue explicar um mês depois.
 */
export const solicitacao = pgTable(
	'solicitacao',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		tipo: tipoSolicitacao('tipo').notNull(),
		solicitanteId: uuid('solicitante_id')
			.notNull()
			.references(() => usuario.id),
		motivo: text('motivo').notNull(),
		estado: estadoSolicitacao('estado').notNull().default('PENDENTE'),
		unidadeNovaId: uuid('unidade_nova_id').references(() => unidade.id),
		decisorId: uuid('decisor_id').references(() => usuario.id),
		motivoDecisao: text('motivo_decisao'),
		decididaEm: timestamp('decidida_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('solicitacao_negociacao_pendente_unica')
			.on(table.negociacaoId)
			.where(sql`${table.estado} = 'PENDENTE'`),
		uniqueIndex('solicitacao_unidade_nova_pendente_unica')
			.on(table.unidadeNovaId)
			.where(sql`${table.estado} = 'PENDENTE'`),
	],
).enableRLS()
```

- [ ] **Step 4: Exportar os três no índice do schema**

Em `packages/api/src/shared/db/drizzle/schema/index.ts`, mantendo a ordem alfabética:

```ts
export * from './cliente'
export * from './equipe'
export * from './estoque'
export * from './interesse'
export * from './jornada'
export * from './lead'
export * from './negociacao'
export * from './solicitacao'
export * from './usuario'
```

- [ ] **Step 5: Registrar as cinco constraints**

Em `packages/api/src/shared/db/UniqueViolation.ts`, dentro de `CONSTRAINT`:

```ts
	INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO: 'interesse_cliente_unidade_ativo_unico',
	NEGOCIACAO_UNIDADE_ATIVA_UNICA: 'negociacao_unidade_ativa_unica',
	NEGOCIACAO_CLIENTE_ATIVA_UNICA: 'negociacao_cliente_ativa_unica',
	SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA: 'solicitacao_negociacao_pendente_unica',
	SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA: 'solicitacao_unidade_nova_pendente_unica',
```

- [ ] **Step 6: Estender o suporte de teste**

Em `packages/api/tests/support/semear.ts`, `TABELAS` passa a incluir as três tabelas novas e as duas de estoque, das dependentes para as dependências:

```ts
export const TABELAS = [
	'solicitacao',
	'negociacao',
	'interesse',
	'redistribuicao',
	'convite',
	'lead',
	'jornada',
	'cliente',
	'unidade',
	'empreendimento',
	'usuario',
]
```

E, no mesmo arquivo, o semeador de estoque que os testes de negociação vão usar:

```ts
export const EMPREENDIMENTO_ID = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

/**
 * Uma unidade `DISPONIVEL` num empreendimento publicado, que é o estado de onde toda
 * negociação parte. `bloco` e `numero` entram por parâmetro porque a tabela tem único
 * composto em `(empreendimento, bloco, numero)` — dois `semearUnidade()` iguais no mesmo
 * teste violariam ele antes de o teste chegar onde queria.
 */
export async function semearUnidade(
	id: string,
	{ bloco = 'A', numero = '101' }: { bloco?: string; numero?: string } = {},
): Promise<string> {
	await db
		.insert(empreendimento)
		.values({
			id: EMPREENDIMENTO_ID,
			nome: 'Parque das Flores',
			endereco: {
				logradouro: 'Rua das Flores',
				numero: '10',
				bairro: 'Centro',
				cidade: 'João Pessoa',
				uf: 'PB',
				cep: '58000-000',
			},
			descricao: 'Apartamentos do MCMV',
			caracteristicas: [],
			galeria: [],
			publicado: true,
		})
		.onConflictDoNothing()

	await db.insert(unidade).values({
		id,
		empreendimentoId: EMPREENDIMENTO_ID,
		bloco,
		numero,
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: '48.00',
		valor: '180000.00',
	})
	return id
}
```

O import no topo do arquivo passa a ser `import { cliente, empreendimento, unidade, usuario } from '@shared/db/drizzle/schema'`.

- [ ] **Step 7: Escrever os testes das constraints**

`packages/api/src/shared/db/drizzle/schema/comercial.constraints.test.ts`. Estes testes são a prova de que os índices parciais existem **com o nome exato** que os usecases traduzem — renomear um índice sem tocar no código faria `ehViolacaoDeUnicidade` devolver `false` e a corrida virar 500:

```ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { interesse, negociacao, solicitacao } from '@shared/db/drizzle/schema'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

const umInteresse = (unidadeId: string, estado: 'RECEBIDO' | 'NAO_SELECIONADO' = 'RECEBIDO') => ({
	id: randomUUID(),
	clienteId: CLIENTE_ID,
	unidadeId,
	corretorId: CORRETOR_ID,
	estado,
})

describe('constraints do fluxo comercial', () => {
	let testBed: TestBed

	beforeEach(async () => {
		testBed = await TestBed.create('integration', { registries: [], tables: TABELAS })
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recusa dois interesses vivos do mesmo cliente na mesma unidade', async () => {
		await db.insert(interesse).values(umInteresse(UNIDADE_A))

		const { error } = await tryCatchAsync(() => db.insert(interesse).values(umInteresse(UNIDADE_A)))

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO)).toBe(true)
	})

	it('aceita novo interesse na unidade que o cliente já tinha perdido', async () => {
		await db.insert(interesse).values(umInteresse(UNIDADE_A, 'NAO_SELECIONADO'))

		const { error } = await tryCatchAsync(() => db.insert(interesse).values(umInteresse(UNIDADE_A)))

		expect(error).toBeNull()
	})

	it('recusa duas negociações ativas na mesma unidade', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const base = await db
			.insert(interesse)
			.values(umInteresse(UNIDADE_A))
			.returning({ id: interesse.id })
		const interesseId = base[0]?.id as string

		await db.insert(negociacao).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId,
		})

		const { error } = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				id: randomUUID(),
				clienteId: outroCliente,
				unidadeId: UNIDADE_A,
				corretorId: CORRETOR_ID,
				interesseId,
			}),
		)

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA)).toBe(true)
	})

	it('recusa duas negociações ativas do mesmo cliente', async () => {
		const primeiro = await db
			.insert(interesse)
			.values(umInteresse(UNIDADE_A))
			.returning({ id: interesse.id })
		const segundo = await db
			.insert(interesse)
			.values(umInteresse(UNIDADE_B))
			.returning({ id: interesse.id })

		await db.insert(negociacao).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: primeiro[0]?.id as string,
		})

		const { error } = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				id: randomUUID(),
				clienteId: CLIENTE_ID,
				unidadeId: UNIDADE_B,
				corretorId: CORRETOR_ID,
				interesseId: segundo[0]?.id as string,
			}),
		)

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA)).toBe(true)
	})

	it('aceita negociação nova na unidade cuja anterior foi cancelada', async () => {
		const base = await db
			.insert(interesse)
			.values(umInteresse(UNIDADE_A))
			.returning({ id: interesse.id })
		const interesseId = base[0]?.id as string
		const outroCliente = await semearCliente(randomUUID(), '15350946056')

		await db.insert(negociacao).values({
			id: randomUUID(),
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId,
			etapa: 'CANCELADA',
			encerradaEm: new Date(),
		})

		const { error } = await tryCatchAsync(() =>
			db.insert(negociacao).values({
				id: randomUUID(),
				clienteId: outroCliente,
				unidadeId: UNIDADE_A,
				corretorId: CORRETOR_ID,
				interesseId,
			}),
		)

		expect(error).toBeNull()
	})

	it('recusa duas solicitações pendentes na mesma negociação, e duas pela mesma unidade nova', async () => {
		const base = await db
			.insert(interesse)
			.values(umInteresse(UNIDADE_A))
			.returning({ id: interesse.id })
		const negociacaoId = randomUUID()
		await db.insert(negociacao).values({
			id: negociacaoId,
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: base[0]?.id as string,
		})

		const pedido = (unidadeNovaId: string, negId = negociacaoId) => ({
			id: randomUUID(),
			negociacaoId: negId,
			tipo: 'TROCA_DE_UNIDADE' as const,
			solicitanteId: CORRETOR_ID,
			motivo: 'cliente preferiu o andar mais alto',
			unidadeNovaId,
		})

		await db.insert(solicitacao).values(pedido(UNIDADE_B))

		const mesmaNegociacao = await tryCatchAsync(() => db.insert(solicitacao).values(pedido(UNIDADE_B)))
		expect(
			ehViolacaoDeUnicidade(mesmaNegociacao.error, CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA),
		).toBe(true)

		/**
		 * Outra negociação, mesma unidade nova: é a corrida de dois corretores pedindo o
		 * mesmo apartamento. Quem chega depois tem que bater no índice da unidade, não no
		 * da negociação — daí as duas asserções no mesmo teste.
		 */
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const outraUnidade = await semearUnidade(randomUUID(), { numero: '103' })
		const outroInteresse = await db
			.insert(interesse)
			.values({ ...umInteresse(outraUnidade), clienteId: outroCliente })
			.returning({ id: interesse.id })
		const outraNegociacao = randomUUID()
		await db.insert(negociacao).values({
			id: outraNegociacao,
			clienteId: outroCliente,
			unidadeId: outraUnidade,
			corretorId: CORRETOR_ID,
			interesseId: outroInteresse[0]?.id as string,
		})

		const mesmaUnidade = await tryCatchAsync(() =>
			db.insert(solicitacao).values(pedido(UNIDADE_B, outraNegociacao)),
		)
		expect(
			ehViolacaoDeUnicidade(mesmaUnidade.error, CONSTRAINT.SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA),
		).toBe(true)
	})
})
```

- [ ] **Step 8: Rodar o teste e ver falhar por falta de tabela**

Run: `cd packages/api && bun test src/shared/db/drizzle/schema/comercial.constraints.test.ts`
Expected: FAIL — `relation "interesse" does not exist`. A migration ainda não foi gerada.

- [ ] **Step 9: Gerar e aplicar a migration 0009**

```bash
cd packages/api
bun run migrate:create
bun run migrate:dev
```

Confira que nasceu `src/shared/db/drizzle/migrations/0009_*.sql` e que ele cria os três enums, as três tabelas e os cinco índices parciais. Se o Supabase local não estiver de pé: `bun run stack:up` na raiz.

- [ ] **Step 10: Rodar o teste e ver passar**

Run: `cd packages/api && bun test src/shared/db/drizzle/schema/comercial.constraints.test.ts`
Expected: PASS — 6 testes.

- [ ] **Step 11: Rodar a suíte inteira**

Run: `bun run tsc && bun run test` (na raiz)
Expected: PASS. `TABELAS` mudou, então isto também prova que nenhum teste existente dependia da lista antiga.

- [ ] **Step 12: Commit**

```bash
git add packages/api/src/shared/db packages/api/tests/support/semear.ts
git commit -m "feat(db): add the interest, negotiation and request tables"
```

---

### Task 2: A entidade `Interesse`

**Files:**
- Create: `packages/api/src/interesse/enums/EstadoInteresse.ts`, `packages/api/src/interesse/enums/index.ts`
- Create: `packages/api/src/interesse/errors/index.ts`
- Create: `packages/api/src/interesse/entities/Interesse.ts`, `Interesse.test.ts`, `index.ts`

**Interfaces:**
- Consumes: `AggregateRoot`, `Id`, `BaseError` de `@shared`.
- Produces: `Interesse.criar({ clienteId, unidadeId, corretorId })`, `Interesse.restore(props: InteresseProps)`, `interesse.avancar()`, `interesse.encerrar()`, `interesse.converter()`, getters `estado`, `clienteId`, `unidadeId`, `corretorId`, `observacao`, `encerradoEm`, `estaVivo`; `EstadoInteresse`; `DomainErrors = 'TRANSICAO_DE_INTERESSE_INVALIDA' | 'INTERESSE_CORROMPIDO'`.

- [ ] **Step 1: Escrever o enum e os erros**

`packages/api/src/interesse/enums/EstadoInteresse.ts`:

```ts
export enum EstadoInteresse {
	RECEBIDO = 'RECEBIDO',
	CONTATO_REALIZADO = 'CONTATO_REALIZADO',
	VISITA_AGENDADA = 'VISITA_AGENDADA',
	UNIDADE_ESCOLHIDA = 'UNIDADE_ESCOLHIDA',
	CONVERTIDO = 'CONVERTIDO',
	NAO_SELECIONADO = 'NAO_SELECIONADO',
}

/**
 * A ordem do atendimento. `avancar()` anda um passo nesta lista e nada mais — pular etapa
 * faria a barra de progresso da tela 25 do Hub mentir sobre o que já aconteceu.
 *
 * `VISITA_AGENDADA` é etapa, não agendamento: o agregado `Visita` é de outra task, e nada
 * aqui guarda data. Quem ler só o enum vai supor que existe.
 */
export const ORDEM: readonly EstadoInteresse[] = [
	EstadoInteresse.RECEBIDO,
	EstadoInteresse.CONTATO_REALIZADO,
	EstadoInteresse.VISITA_AGENDADA,
	EstadoInteresse.UNIDADE_ESCOLHIDA,
]

export const ESTADOS_TERMINAIS: ReadonlySet<EstadoInteresse> = new Set([
	EstadoInteresse.CONVERTIDO,
	EstadoInteresse.NAO_SELECIONADO,
])
```

`packages/api/src/interesse/enums/index.ts`:

```ts
export * from './EstadoInteresse'
```

`packages/api/src/interesse/errors/index.ts`:

```ts
export type DomainErrors = 'TRANSICAO_DE_INTERESSE_INVALIDA' | 'INTERESSE_CORROMPIDO'

export type ApplicationErrors =
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_JA_REGISTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
	| 'UNIDADE_INDISPONIVEL'
```

- [ ] **Step 2: Escrever o teste da entidade, antes da entidade**

`packages/api/src/interesse/entities/Interesse.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { EstadoInteresse } from '@interesse/enums'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Interesse } from './Interesse'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novo = () => Interesse.criar({ clienteId: CLIENTE, unidadeId: UNIDADE, corretorId: CORRETOR })

describe('Interesse', () => {
	it('nasce RECEBIDO e vivo', () => {
		const interesse = novo()

		expect(interesse.estado).toBe(EstadoInteresse.RECEBIDO)
		expect(interesse.estaVivo).toBe(true)
		expect(interesse.encerradoEm).toBeNull()
	})

	it('nasce sem corretor quando o cliente ainda não tem dono de carteira', () => {
		const interesse = Interesse.criar({ clienteId: CLIENTE, unidadeId: UNIDADE, corretorId: null })

		expect(interesse.corretorId).toBeNull()
	})

	it('avança um passo por vez até UNIDADE_ESCOLHIDA', () => {
		const interesse = novo()

		interesse.avancar()
		expect(interesse.estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
		interesse.avancar()
		expect(interesse.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
		interesse.avancar()
		expect(interesse.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
	})

	it('não avança além de UNIDADE_ESCOLHIDA', () => {
		const interesse = novo()
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()

		const { error } = tryCatch(() => interesse.avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')
	})

	it('encerra de qualquer etapa viva, e guarda a data', () => {
		const interesse = novo()
		interesse.avancar()

		interesse.encerrar()

		expect(interesse.estado).toBe(EstadoInteresse.NAO_SELECIONADO)
		expect(interesse.estaVivo).toBe(false)
		expect(interesse.encerradoEm).toBeInstanceOf(Date)
	})

	it('não encerra o que já está encerrado', () => {
		const interesse = novo()
		interesse.encerrar()

		const { error } = tryCatch(() => interesse.encerrar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')
	})

	it('só converte a partir de UNIDADE_ESCOLHIDA', () => {
		const cedo = novo()

		const { error } = tryCatch(() => cedo.converter())
		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')

		const pronto = novo()
		pronto.avancar()
		pronto.avancar()
		pronto.avancar()
		pronto.converter()

		expect(pronto.estado).toBe(EstadoInteresse.CONVERTIDO)
		expect(pronto.encerradoEm).toBeInstanceOf(Date)
	})

	it('restore recusa estado desconhecido', () => {
		const { error } = tryCatch(() =>
			Interesse.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				estado: 'ESQUECIDO' as EstadoInteresse,
				observacao: null,
				encerradoEm: null,
			}),
		)

		expect((error as BaseError).code).toBe('INTERESSE_CORROMPIDO')
	})

	/**
	 * Os dois lados: terminal sem data não sabe dizer quando o atendimento acabou, e vivo
	 * com data faz a fila do corretor mostrar como aberto o que já foi fechado.
	 */
	it('restore recusa terminal sem data e vivo com data', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			observacao: null,
		}

		const semData = tryCatch(() =>
			Interesse.restore({ ...base, estado: EstadoInteresse.NAO_SELECIONADO, encerradoEm: null }),
		)
		expect((semData.error as BaseError).code).toBe('INTERESSE_CORROMPIDO')

		const comData = tryCatch(() =>
			Interesse.restore({ ...base, estado: EstadoInteresse.RECEBIDO, encerradoEm: new Date() }),
		)
		expect((comData.error as BaseError).code).toBe('INTERESSE_CORROMPIDO')
	})
})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd packages/api && bun test src/interesse/entities/Interesse.test.ts`
Expected: FAIL — `Cannot find module './Interesse'`.

- [ ] **Step 4: Escrever a entidade**

`packages/api/src/interesse/entities/Interesse.ts`:

```ts
import { ESTADOS_TERMINAIS, EstadoInteresse, ORDEM } from '@interesse/enums'
import type { DomainErrors } from '@interesse/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface InteresseProps {
	id: string
	clienteId: string
	unidadeId: string
	corretorId: string | null
	estado: EstadoInteresse
	observacao: string | null
	encerradoEm: Date | null
}

export interface NovoInteresse {
	clienteId: string
	unidadeId: string
	corretorId: string | null
	observacao?: string | null
}

/**
 * O interesse do cliente numa unidade, do toque no app até o desfecho.
 *
 * Não toca no estoque: a unidade segue `DISPONIVEL` com N interesses em cima. Quem a
 * bloqueia é `IniciarNegociacao`, e é ele também quem chama `converter()` aqui.
 */
export class Interesse extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		readonly unidadeId: Id,
		readonly corretorId: Id | null,
		private estadoAtual: EstadoInteresse,
		private observacaoAtual: string | null,
		private encerrado: Date | null,
	) {
		super(id)
	}

	static criar(props: NovoInteresse): Interesse {
		return new Interesse(
			new Id(),
			new Id(props.clienteId),
			new Id(props.unidadeId),
			props.corretorId ? new Id(props.corretorId) : null,
			EstadoInteresse.RECEBIDO,
			props.observacao ?? null,
			null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: InteresseProps): Interesse {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('INTERESSE_CORROMPIDO', { id: props.id, motivo, valor })
		}

		if (!Object.values(EstadoInteresse).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		const terminal = ESTADOS_TERMINAIS.has(props.estado)
		if (terminal && props.encerradoEm === null) {
			corromper(`${props.estado} exige data de encerramento`, props.encerradoEm)
		}
		if (!terminal && props.encerradoEm !== null) {
			corromper(`${props.estado} não admite data de encerramento`, props.encerradoEm)
		}

		return new Interesse(
			new Id(props.id),
			new Id(props.clienteId),
			new Id(props.unidadeId),
			props.corretorId ? new Id(props.corretorId) : null,
			props.estado,
			props.observacao,
			props.encerradoEm,
		)
	}

	get estado(): EstadoInteresse {
		return this.estadoAtual
	}

	get observacao(): string | null {
		return this.observacaoAtual
	}

	get encerradoEm(): Date | null {
		return this.encerrado
	}

	get estaVivo(): boolean {
		return !ESTADOS_TERMINAIS.has(this.estadoAtual)
	}

	/** Um passo na `ORDEM`, e só. */
	avancar(): void {
		const posicao = ORDEM.indexOf(this.estadoAtual)
		const proximo = posicao >= 0 ? ORDEM[posicao + 1] : undefined

		if (!proximo) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				motivo: 'não há próxima etapa',
			})
		}

		this.estadoAtual = proximo
	}

	/** O desfecho de quem não levou a unidade. Vale de qualquer etapa viva. */
	encerrar(): void {
		this.terminar(EstadoInteresse.NAO_SELECIONADO)
	}

	/**
	 * Chamado só por `IniciarNegociacao`, e só a partir de `UNIDADE_ESCOLHIDA`: converter
	 * antes de o cliente escolher tiraria a unidade do estoque por um interesse que ninguém
	 * confirmou.
	 */
	converter(): void {
		if (this.estadoAtual !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				para: EstadoInteresse.CONVERTIDO,
			})
		}
		this.terminar(EstadoInteresse.CONVERTIDO)
	}

	private terminar(destino: EstadoInteresse): void {
		if (!this.estaVivo) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_INTERESSE_INVALIDA', {
				de: this.estadoAtual,
				para: destino,
			})
		}
		this.estadoAtual = destino
		this.encerrado = new Date()
	}
}
```

`packages/api/src/interesse/entities/index.ts`:

```ts
export * from './Interesse'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/interesse/entities/Interesse.test.ts`
Expected: PASS — 9 testes.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/interesse
git commit -m "feat(interesse): model the interest and its stages"
```

---

### Task 3: O repositório do interesse

**Files:**
- Create: `packages/api/src/interesse/repositories/InteresseRepository.ts`
- Create: `packages/api/src/interesse/repositories/MockInteresseRepository.ts`
- Create: `packages/api/src/interesse/repositories/DrizzleInteresseRepository.ts`
- Create: `packages/api/src/interesse/repositories/InteresseRepository.test.ts`
- Create: `packages/api/src/interesse/repositories/index.ts`

**Interfaces:**
- Consumes: `Interesse`, `InteresseProps` da Task 2; `EscopoDeClientes` de `@cliente/objects`; `Pagina` de `@shared/objects`.
- Produces: `InteresseRepository` (token abstrato) com `findById`, `findVivosDoCliente`, `findVivosDaUnidade`, `findMany`, `save`; `MockInteresseRepository`; `DrizzleInteresseRepository`.

- [ ] **Step 1: Escrever o repositório abstrato**

`packages/api/src/interesse/repositories/InteresseRepository.ts`:

```ts
import type { Interesse } from '@interesse/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class InteresseRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Interesse | null>

	/**
	 * Os interesses vivos daquele cliente. `IniciarNegociacao` usa para encerrar os outros:
	 * o cliente escolheu uma unidade, e manter as demais na fila do corretor produziria
	 * atendimento para uma decisão que já foi tomada.
	 */
	abstract findVivosDoCliente(clienteId: string, tx?: Transaction): Promise<Interesse[]>

	/**
	 * Os interesses vivos naquela unidade, de qualquer cliente. `IniciarNegociacao` encerra
	 * todos: a unidade saiu do estoque, e quem a queria precisa saber disso pela fila, não
	 * por uma visita marcada em imóvel vendido.
	 */
	abstract findVivosDaUnidade(unidadeId: string, tx?: Transaction): Promise<Interesse[]>

	/**
	 * A fila do Hub. Página obrigatória pelo mesmo motivo de `cliente`: a tabela cresce por
	 * rota pública, e listagem sem teto devolve a tabela inteira.
	 */
	abstract findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Interesse[]>

	abstract save(interesse: Interesse, tx?: Transaction): Promise<void>
}
```

- [ ] **Step 2: Escrever o mock**

`packages/api/src/interesse/repositories/MockInteresseRepository.ts`:

```ts
import type { EscopoDeClientes } from '@cliente/objects'
import { Interesse } from '@interesse/entities'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { InteresseRepository } from './InteresseRepository'

/**
 * Copia na escrita e na leitura, pelo caminho do `restore` — o mesmo que o Drizzle percorre
 * para virar linha e voltar. Guardar o objeto vivo faria o mock afirmar uma persistência que
 * o banco não daria: mutação sem `save()` apareceria na leitura seguinte, e o teste passaria
 * por acidente. É a correção que a `Jornada` já levou.
 */
const copiar = (interesse: Interesse): Interesse =>
	Interesse.restore({
		id: interesse.id.value,
		clienteId: interesse.clienteId.value,
		unidadeId: interesse.unidadeId.value,
		corretorId: interesse.corretorId?.value ?? null,
		estado: interesse.estado,
		observacao: interesse.observacao,
		encerradoEm: interesse.encerradoEm,
	})

@injectable()
export class MockInteresseRepository extends InteresseRepository {
	private readonly registros = new Map<string, Interesse>()

	async findById(id: string): Promise<Interesse | null> {
		const guardado = this.registros.get(id)
		return guardado ? copiar(guardado) : null
	}

	async findVivosDoCliente(clienteId: string): Promise<Interesse[]> {
		return this.vivos(i => i.clienteId.value === clienteId)
	}

	async findVivosDaUnidade(unidadeId: string): Promise<Interesse[]> {
		return this.vivos(i => i.unidadeId.value === unidadeId)
	}

	async findMany(escopo: EscopoDeClientes, pagina: Pagina): Promise<Interesse[]> {
		if (escopo.tipo === 'NENHUM') return []

		const todos = [...this.registros.values()].filter(interesse =>
			escopo.tipo === 'CARTEIRA' ? interesse.corretorId?.value === escopo.corretorId : true,
		)

		return todos.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	async save(interesse: Interesse): Promise<void> {
		this.registros.set(interesse.id.value, copiar(interesse))
	}

	private vivos(filtro: (interesse: Interesse) => boolean): Interesse[] {
		return [...this.registros.values()].filter(i => i.estaVivo && filtro(i)).map(copiar)
	}
}
```

- [ ] **Step 3: Escrever a implementação Drizzle**

`packages/api/src/interesse/repositories/DrizzleInteresseRepository.ts`:

```ts
import type { EscopoDeClientes } from '@cliente/objects'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { db } from '@shared/db/drizzle'
import { interesse as interesseTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { InteresseRepository } from './InteresseRepository'

type Row = typeof interesseTable.$inferSelect

const toEntity = (row: Row): Interesse =>
	Interesse.restore({
		id: row.id,
		clienteId: row.clienteId,
		unidadeId: row.unidadeId,
		corretorId: row.corretorId,
		estado: row.estado as EstadoInteresse,
		observacao: row.observacao,
		encerradoEm: row.encerradoEm,
	})

/** Os dois estados que o índice único parcial também exclui. Uma lista só, um significado só. */
const TERMINAIS = [EstadoInteresse.CONVERTIDO, EstadoInteresse.NAO_SELECIONADO]

@injectable()
export class DrizzleInteresseRepository extends InteresseRepository {
	async findById(id: string, tx?: Transaction): Promise<Interesse | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(interesseTable).where(eq(interesseTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findVivosDoCliente(clienteId: string, tx?: Transaction): Promise<Interesse[]> {
		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(interesseTable)
			.where(and(eq(interesseTable.clienteId, clienteId), notInArray(interesseTable.estado, TERMINAIS)))
		return rows.map(toEntity)
	}

	async findVivosDaUnidade(unidadeId: string, tx?: Transaction): Promise<Interesse[]> {
		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(interesseTable)
			.where(and(eq(interesseTable.unidadeId, unidadeId), notInArray(interesseTable.estado, TERMINAIS)))
		return rows.map(toEntity)
	}

	/**
	 * `id` desempata o `ORDER BY` porque `created_at` empata: dois interesses criados no
	 * mesmo instante ficariam em ordem arbitrária, e ordem arbitrária entre páginas faz a
	 * página 2 repetir ou pular quem estava na 1.
	 */
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Interesse[]> {
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(interesseTable)
			.orderBy(desc(interesseTable.createdAt), asc(interesseTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		const rows =
			escopo.tipo === 'CARTEIRA'
				? await query.where(eq(interesseTable.corretorId, escopo.corretorId))
				: await query

		return rows.map(toEntity)
	}

	/**
	 * Conflita no `id`: aqui é sempre o mesmo interesse sendo atualizado. A unicidade que
	 * importa — um interesse vivo por cliente e unidade — é do índice parcial, e a violação
	 * dele sobe para o usecase traduzir.
	 */
	async save(entity: Interesse, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			observacao: entity.observacao,
			encerradoEm: entity.encerradoEm,
			updatedAt: new Date(),
		}

		await conn
			.insert(interesseTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				unidadeId: entity.unidadeId.value,
				corretorId: entity.corretorId?.value ?? null,
				...valores,
			})
			.onConflictDoUpdate({ target: interesseTable.id, set: valores })
	}
}
```

`packages/api/src/interesse/repositories/index.ts`:

```ts
export * from './DrizzleInteresseRepository'
export * from './InteresseRepository'
export * from './MockInteresseRepository'
```

- [ ] **Step 4: Escrever o teste do contrato, em modo integration**

`packages/api/src/interesse/repositories/InteresseRepository.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY } from '@interesse/registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { InteresseRepository } from './InteresseRepository'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

describe('InteresseRepository', () => {
	let testBed: TestBed
	let repository: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const novo = (unidadeId = UNIDADE_A, clienteId = CLIENTE_ID, corretorId: string | null = CORRETOR_ID) =>
		Interesse.criar({ clienteId, unidadeId, corretorId })

	it('grava e lê pelo id', async () => {
		const interesse = novo()
		await repository.save(interesse)

		expect((await repository.findById(interesse.id.value))?.unidadeId.value).toBe(UNIDADE_A)
	})

	it('regrava o mesmo interesse sem duplicar, preservando a etapa', async () => {
		const interesse = novo()
		await repository.save(interesse)
		interesse.avancar()
		await repository.save(interesse)

		const lido = await repository.findById(interesse.id.value)
		expect(lido?.estado).toBe(interesse.estado)
	})

	it('lista os vivos do cliente e ignora os encerrados', async () => {
		const vivo = novo(UNIDADE_A)
		const morto = novo(UNIDADE_B)
		morto.encerrar()
		await repository.save(vivo)
		await repository.save(morto)

		const vivos = await repository.findVivosDoCliente(CLIENTE_ID)

		expect(vivos).toHaveLength(1)
		expect(vivos[0]?.unidadeId.value).toBe(UNIDADE_A)
	})

	it('lista os vivos da unidade, de clientes diferentes', async () => {
		const outro = await semearCliente(randomUUID(), '15350946056')
		await repository.save(novo(UNIDADE_A, CLIENTE_ID))
		await repository.save(novo(UNIDADE_A, outro))

		expect(await repository.findVivosDaUnidade(UNIDADE_A)).toHaveLength(2)
	})

	it('o corretor só enxerga a própria fila', async () => {
		const outro = await semearCliente(randomUUID(), '15350946056')
		await repository.save(novo(UNIDADE_A, CLIENTE_ID, CORRETOR_ID))
		await repository.save(novo(UNIDADE_B, outro, OUTRO_CORRETOR))

		const daCarteira = await repository.findMany(
			{ tipo: 'CARTEIRA', corretorId: CORRETOR_ID },
			PAGINA_INTEIRA,
		)

		expect(daCarteira).toHaveLength(1)
		expect(daCarteira[0]?.corretorId?.value).toBe(CORRETOR_ID)
	})

	it('quem não alcança ninguém não consulta o banco', async () => {
		await repository.save(novo())

		expect(await repository.findMany({ tipo: 'NENHUM' }, PAGINA_INTEIRA)).toEqual([])
	})
})
```

- [ ] **Step 5: Rodar e ver falhar**

Run: `cd packages/api && bun test src/interesse/repositories`
Expected: FAIL — `Cannot find module '@interesse/registry'`. O registry nasce na Task 4; até lá o teste não roda.

- [ ] **Step 6: Criar o registry mínimo para destravar o teste**

`packages/api/src/interesse/registry.ts` — só os repositórios por enquanto; os usecases entram na Task 4:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleInteresseRepository, InteresseRepository, MockInteresseRepository } from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: InteresseRepository, instance: MockInteresseRepository }],
	integration: [{ token: InteresseRepository, instance: DrizzleInteresseRepository }],
	real: [{ token: InteresseRepository, instance: DrizzleInteresseRepository }],
}
```

- [ ] **Step 7: Rodar e ver passar**

Run: `cd packages/api && bun test src/interesse/repositories`
Expected: PASS — 6 testes. Se o Postgres não estiver de pé, `bun run stack:up` na raiz.

- [ ] **Step 8: Provar que o mock e o Drizzle contam a mesma história**

Rode o mesmo arquivo em modo mock trocando `'integration'` por `'mock'` **temporariamente**, confirme que os 6 passam, e desfaça a troca. Não comite a versão mock: o valor deste arquivo é exercitar o SQL.

Run: `cd packages/api && bun test src/interesse/repositories`
Expected: PASS nos dois modos.

- [ ] **Step 9: Commit**

```bash
git add packages/api/src/interesse
git commit -m "feat(interesse): persist interests behind a repository port"
```

---

### Task 4: Os quatro usecases do interesse, e a fiação

**Files:**
- Create: `packages/api/src/interesse/usecases/RegistrarInteresse.ts`, `ListarInteresses.ts`, `AvancarInteresse.ts`, `EncerrarInteresse.ts`, `InteresseUsecases.test.ts`, `index.ts`
- Create: `packages/api/src/interesse/handlers/external.ts`, `internal.ts`, `index.ts`
- Modify: `packages/api/src/interesse/registry.ts`
- Modify: `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `InteresseRepository` (Task 3); `ClienteRepository` e `UnidadeRepository` — só `RegistrarInteresse` depende dos dois; `escopoDe` de `@cliente/objects`; `EstadoUnidade` de `@estoque/enums`.
- Produces: `RegistrarInteresse` (output `{ id }`), `ListarInteresses` (output `{ interesses: [...] }`), `AvancarInteresse` e `EncerrarInteresse` (output `{ estado }`); rotas `POST /interesses`, `GET /interesses`, `PATCH /interesses/:id/etapa`, `POST /interesses/:id/encerrar`.

- [ ] **Step 1: Escrever o teste dos quatro usecases, antes deles**

`packages/api/src/interesse/usecases/InteresseUsecases.test.ts`. Um arquivo só, como `EstoqueUsecases.test.ts` faz — os quatro compartilham o mesmo cenário de montagem:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Unidade } from '@estoque/entities'
import { MockUnidadeRepository } from '@estoque/repositories'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { AvancarInteresse, EncerrarInteresse, ListarInteresses, RegistrarInteresse } from './index'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = {
	usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR },
}
const admin = { usuario: { id: CORRETOR, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

const novaUnidade = () =>
	Unidade.criar({
		empreendimentoId: EMPREENDIMENTO,
		bloco: 'A',
		numero: '101',
		andar: 1,
		planta: '2Q',
		quartos: 2,
		metragem: 48,
		valor: '180000.00',
	})

describe('interesse · usecases', () => {
	let interesses: MockInteresseRepository
	let clientes: MockClienteRepository
	let unidades: MockUnidadeRepository
	let clienteId: string
	let unidadeId: string

	beforeEach(async () => {
		interesses = new MockInteresseRepository()
		clientes = new MockClienteRepository()
		unidades = new MockUnidadeRepository()

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const unidade = novaUnidade()
		await unidades.save(unidade)
		unidadeId = unidade.id.value
	})

	const registrar = () =>
		new RegistrarInteresse(interesses, clientes, unidades).execute({ unidadeId }, { clienteId })

	it('o app registra o interesse e ele nasce RECEBIDO', async () => {
		const { id } = await registrar()

		expect((await interesses.findById(id))?.estado).toBe(EstadoInteresse.RECEBIDO)
	})

	/** O `clienteId` sai do token. Aceitá-lo no corpo deixaria qualquer um falar pelo outro. */
	it('sem token de cliente, ninguém registra interesse', async () => {
		const { error } = await tryCatchAsync(() =>
			new RegistrarInteresse(interesses, clientes, unidades).execute({ unidadeId }, {}),
		)

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})

	it('copia o corretor da carteira no nascimento', async () => {
		const { id } = await registrar()

		expect((await interesses.findById(id))?.corretorId?.value).toBe(CORRETOR)
	})

	it('não registra interesse em unidade que já saiu do estoque', async () => {
		const unidade = await unidades.findById(unidadeId)
		if (!unidade) throw new Error('unidade não semeada')
		unidade.entrarEmNegociacao()
		await unidades.save(unidade)

		const { error } = await tryCatchAsync(registrar)

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
	})

	it('o corretor avança a própria fila', async () => {
		const { id } = await registrar()

		const { estado } = await new AvancarInteresse(interesses).execute({ id }, corretor)

		expect(estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
	})

	it('o corretor não mexe no interesse de outra carteira', async () => {
		const { id } = await registrar()

		const { error } = await tryCatchAsync(() =>
			new AvancarInteresse(interesses).execute({ id }, outroCorretor),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ENCONTRADO')
	})

	it('o administrador geral alcança qualquer interesse', async () => {
		const { id } = await registrar()

		const { estado } = await new AvancarInteresse(interesses).execute({ id }, admin)

		expect(estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
	})

	it('encerrar marca NAO_SELECIONADO', async () => {
		const { id } = await registrar()

		const { estado } = await new EncerrarInteresse(interesses).execute({ id }, corretor)

		expect(estado).toBe(EstadoInteresse.NAO_SELECIONADO)
	})

	it('o cliente não opera o Hub', async () => {
		const { id } = await registrar()

		const { error } = await tryCatchAsync(() =>
			new ListarInteresses(interesses).execute(
				{},
				{ usuario: { id: clienteId, email: 'c@dw.com', papel: Papel.CLIENTE } },
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('a fila do corretor traz o que é dele', async () => {
		await registrar()

		const { interesses: fila } = await new ListarInteresses(interesses).execute({}, corretor)

		expect(fila).toHaveLength(1)
		expect(fila[0]?.unidadeId).toBe(unidadeId)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/interesse/usecases`
Expected: FAIL — `Cannot find module './index'`.

- [ ] **Step 3: Escrever `RegistrarInteresse`**

`packages/api/src/interesse/usecases/RegistrarInteresse.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthErrors } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RegistrarInteresseInputSchema = z.object({
	unidadeId: z.uuid(),
	observacao: z.string().max(500).nullish(),
})

export const RegistrarInteresseOutputSchema = z.object({
	id: z.string(),
})

/**
 * `Tenho interesse`, do app.
 *
 * Não bloqueia a unidade — é a regra que separa interesse de negociação. Exige, sim, que ela
 * esteja no estoque: interesse em imóvel já negociado vira fila que o corretor não tem como
 * atender.
 */
@injectable()
export class RegistrarInteresse extends Handler<
	typeof RegistrarInteresseInputSchema,
	typeof RegistrarInteresseOutputSchema
> {
	readonly name = 'registrar_interesse'
	/** Público no sentido de não exigir conta: o cliente não tem uma, tem o token curto. */
	override readonly publico = true
	readonly inputSchema = RegistrarInteresseInputSchema
	readonly outputSchema = RegistrarInteresseOutputSchema

	constructor(
		private readonly interesses: InteresseRepository,
		private readonly clientes: ClienteRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		return this.withTransaction(ctx, async transaction => {
			const cliente = await this.clientes.findById(ctx.clienteId as string, transaction)
			if (!cliente) {
				throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'cliente do token não existe' })
			}

			const unidade = await this.unidades.findById(input.unidadeId, transaction)
			if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: input.unidadeId })
			}

			const interesse = Interesse.criar({
				clienteId: cliente.id.value,
				unidadeId: input.unidadeId,
				/** Copiado agora, e não relido depois: a fila diz quem atendeu, não quem atenderia hoje. */
				corretorId: cliente.corretorId?.value ?? null,
				observacao: input.observacao ?? null,
			})

			/**
			 * A consulta acima não decide corrida: dois toques no botão leem "não existe" antes
			 * de qualquer um gravar. Quem arbitra é o índice parcial, e a derrota dele é a mesma
			 * resposta de negócio — não um 500.
			 */
			try {
				await this.interesses.save(interesse, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO)) {
					throw new BaseError<ApplicationErrors>('INTERESSE_JA_REGISTRADO')
				}
				throw erro
			}

			return { id: interesse.id.value }
		})
	}
}
```

- [ ] **Step 4: Escrever o alcance compartilhado e os três usecases do Hub**

`packages/api/src/interesse/usecases/AvancarInteresse.ts`:

```ts
import { escopoDe } from '@cliente/objects'
import type { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvancarInteresseInputSchema = z.object({ id: z.uuid() })
export const AvancarInteresseOutputSchema = z.object({ estado: z.enum(EstadoInteresse) })

/**
 * Carrega o interesse **já filtrado pelo alcance de quem pediu**.
 *
 * Fora do alcance responde `INTERESSE_NAO_ENCONTRADO`, e não `NAO_AUTORIZADO`, de propósito:
 * 403 confirmaria a existência daquele id para quem não devia enxergá-lo, e a fila de um
 * corretor não é assunto de outro.
 *
 * Exportada porque `EncerrarInteresse` faz exatamente a mesma pergunta — copiar o `if`
 * garantiria que os dois divergissem na primeira mudança de regra.
 */
export async function carregarNoAlcance(
	interesses: InteresseRepository,
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
): Promise<Interesse> {
	const interesse = await interesses.findById(id, tx)
	const escopo = escopoDe(usuario)

	if (!interesse || escopo.tipo === 'NENHUM') {
		throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO', { id })
	}

	if (escopo.tipo === 'CARTEIRA') {
		/**
		 * O dono é o corretor gravado no interesse. Reler a carteira do cliente daria outra
		 * resposta depois de uma redistribuição, e quem atendeu perderia acesso ao próprio
		 * histórico no meio do atendimento.
		 */
		if (interesse.corretorId?.value !== escopo.corretorId) {
			throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO', { id })
		}
	}

	return interesse
}

@injectable()
export class AvancarInteresse extends Handler<
	typeof AvancarInteresseInputSchema,
	typeof AvancarInteresseOutputSchema
> {
	readonly name = 'avancar_interesse'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = AvancarInteresseInputSchema
	readonly outputSchema = AvancarInteresseOutputSchema

	constructor(private readonly interesses: InteresseRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(
				this.interesses,
				input.id,
				ctx.usuario as AuthenticatedUser,
				transaction,
			)

			interesse.avancar()
			await this.interesses.save(interesse, transaction)

			return { estado: interesse.estado }
		})
	}
}
```

`packages/api/src/interesse/usecases/EncerrarInteresse.ts` — mesma forma, com `encerrar()` no lugar de `avancar()`:

```ts
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './AvancarInteresse'

export const EncerrarInteresseInputSchema = z.object({ id: z.uuid() })
export const EncerrarInteresseOutputSchema = z.object({ estado: z.enum(EstadoInteresse) })

/** O desfecho de quem não levou a unidade, marcado à mão pelo corretor. */
@injectable()
export class EncerrarInteresse extends Handler<
	typeof EncerrarInteresseInputSchema,
	typeof EncerrarInteresseOutputSchema
> {
	readonly name = 'encerrar_interesse'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = EncerrarInteresseInputSchema
	readonly outputSchema = EncerrarInteresseOutputSchema

	constructor(private readonly interesses: InteresseRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(
				this.interesses,
				input.id,
				ctx.usuario as AuthenticatedUser,
				transaction,
			)

			interesse.encerrar()
			await this.interesses.save(interesse, transaction)

			return { estado: interesse.estado }
		})
	}
}
```

`packages/api/src/interesse/usecases/ListarInteresses.ts`:

```ts
import { escopoDe } from '@cliente/objects'
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarInteressesInputSchema = PaginaSchema
export const ListarInteressesOutputSchema = z.object({
	interesses: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			unidadeId: z.string(),
			corretorId: z.string().nullable(),
			estado: z.enum(EstadoInteresse),
			observacao: z.string().nullable(),
		}),
	),
})

/** A fila da tela 24 do Hub. O corretor vê a própria; o administrador geral vê tudo. */
@injectable()
export class ListarInteresses extends Handler<
	typeof ListarInteressesInputSchema,
	typeof ListarInteressesOutputSchema
> {
	readonly name = 'listar_interesses'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarInteressesInputSchema
	readonly outputSchema = ListarInteressesOutputSchema

	constructor(private readonly interesses: InteresseRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDe(ctx.usuario as AuthenticatedUser)
		const encontrados = await this.interesses.findMany(escopo, input, ctx.tx)

		return {
			interesses: encontrados.map(interesse => ({
				id: interesse.id.value,
				clienteId: interesse.clienteId.value,
				unidadeId: interesse.unidadeId.value,
				corretorId: interesse.corretorId?.value ?? null,
				estado: interesse.estado,
				observacao: interesse.observacao,
			})),
		}
	}
}
```

`packages/api/src/interesse/usecases/index.ts`:

```ts
export * from './AvancarInteresse'
export * from './EncerrarInteresse'
export * from './ListarInteresses'
export * from './RegistrarInteresse'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/interesse`
Expected: PASS — os 11 testes de usecase, mais os 9 da entidade e os 6 do repositório.

- [ ] **Step 6: Fechar o registry**

`packages/api/src/interesse/registry.ts`, agora completo:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleInteresseRepository, InteresseRepository, MockInteresseRepository } from './repositories'
import { AvancarInteresse, EncerrarInteresse, ListarInteresses, RegistrarInteresse } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvancarInteresse, instance: AvancarInteresse },
	{ token: EncerrarInteresse, instance: EncerrarInteresse },
	{ token: ListarInteresses, instance: ListarInteresses },
	{ token: RegistrarInteresse, instance: RegistrarInteresse },
]

/**
 * Só os tokens deste módulo. `ClienteRepository` e `UnidadeRepository` são registrados pelos
 * registries de origem — em produção, pelo `src/index.ts`; no teste, passando os três
 * registries para o `TestBed`. Registrar de novo aqui criaria uma segunda implementação do
 * mesmo token e o container passaria a resolver a última que entrou.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: InteresseRepository, instance: MockInteresseRepository }, ...usecases],
	integration: [{ token: InteresseRepository, instance: DrizzleInteresseRepository }, ...usecases],
	real: [{ token: InteresseRepository, instance: DrizzleInteresseRepository }, ...usecases],
}
```

- [ ] **Step 7: Escrever os handlers**

`packages/api/src/interesse/handlers/external.ts`:

```ts
import { RegistrarInteresse } from '@interesse/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/interesses', RegistrarInteresse, {
		status: 201,
		erros: {
			UNIDADE_INDISPONIVEL: 409,
			INTERESSE_JA_REGISTRADO: 409,
		},
	})
}
```

`packages/api/src/interesse/handlers/internal.ts`:

```ts
import { AvancarInteresse, EncerrarInteresse, ListarInteresses } from '@interesse/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/interesses', ListarInteresses)
	rota.patch('/interesses/:id/etapa', AvancarInteresse, {
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_INTERESSE_INVALIDA: 409,
		},
	})
	rota.post('/interesses/:id/encerrar', EncerrarInteresse, {
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_INTERESSE_INVALIDA: 409,
		},
	})
}
```

`packages/api/src/interesse/handlers/index.ts`:

```ts
export * from './external'
export * from './internal'
```

- [ ] **Step 8: Ligar o módulo na aplicação**

Em `packages/api/src/index.ts`, junto dos outros: importe `rotasExternas as interesseExterno, rotasInternas as interesseInterno` de `@interesse/handlers` e `INSTANCE_REGISTRY as INTERESSE_REGISTRY` de `@interesse/registry`; acrescente `registerAll(container, INTERESSE_REGISTRY.real)` e ponha as duas rotas na lista do `createApp`.

- [ ] **Step 9: Provar que o DI não quebrou em runtime**

Run: `cd packages/api && bun run dev`
Expected: `api ouvindo em http://localhost:3333`, sem `TypeInfo not known for "Object"`. Se aparecer, algum import de token virou `import type` — é a armadilha do Biome descrita nas Global Constraints. Derrube o processo depois de verificar.

- [ ] **Step 10: Validar tudo**

Run: `bun run tsc && bun run lint && bun run test` (na raiz)
Expected: PASS nos três.

- [ ] **Step 11: Commit**

```bash
git add packages/api/src/interesse packages/api/src/index.ts
git commit -m "feat(interesse): expose the interest routes and wire the module"
```

---

### Task 5: A entidade `Negociacao`

**Files:**
- Create: `packages/api/src/negociacao/enums/EtapaNegociacao.ts`, `enums/index.ts`
- Create: `packages/api/src/negociacao/errors/index.ts`
- Create: `packages/api/src/negociacao/entities/Negociacao.ts`, `Negociacao.test.ts`, `index.ts`

**Interfaces:**
- Consumes: `AggregateRoot`, `Id`, `BaseError`.
- Produces: `EtapaNegociacao`, `ETAPAS_TERMINAIS`, `MOVIMENTO_DE_UNIDADE`; `Negociacao.criar({ clienteId, unidadeId, corretorId, interesseId, correspondenteId })`, `Negociacao.restore(props: NegociacaoProps)`, `avancar()`, `cancelar(motivo)`, `trocarUnidade(unidadeId)`, `atribuirCorrespondente(id)`, getters `etapa`, `clienteId`, `unidadeId`, `corretorId`, `interesseId`, `correspondenteId`, `encerradaEm`, `motivoEncerramento`, `estaAtiva`; `DomainErrors`, `ApplicationErrors`.

- [ ] **Step 1: Escrever o enum, o mapa de estoque e os erros**

`packages/api/src/negociacao/enums/EtapaNegociacao.ts`:

```ts
export enum EtapaNegociacao {
	INICIADA = 'INICIADA',
	FINANCIAMENTO_EM_ANDAMENTO = 'FINANCIAMENTO_EM_ANDAMENTO',
	CONTRATO_ASSINADO = 'CONTRATO_ASSINADO',
	IMOVEL_ENTREGUE = 'IMOVEL_ENTREGUE',
	CANCELADA = 'CANCELADA',
}

/** O caminho feliz, em ordem. `CANCELADA` sai fora: ela não é a próxima de ninguém. */
export const ORDEM: readonly EtapaNegociacao[] = [
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
	EtapaNegociacao.CONTRATO_ASSINADO,
	EtapaNegociacao.IMOVEL_ENTREGUE,
]

export const ETAPAS_TERMINAIS: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.IMOVEL_ENTREGUE,
	EtapaNegociacao.CANCELADA,
])

export type MovimentoDeUnidade = 'RESERVAR' | 'VENDER' | 'LIBERAR'

/**
 * O que cada etapa faz com a unidade.
 *
 * A tabela mora aqui, e não espalhada em `if` dentro do usecase, porque é a amarração
 * entre dois agregados: a negociação decide **quando** a unidade se move, e a entidade
 * `Unidade` decide se aquela transição é legal. Etapa que não move estoque não aparece —
 * `FINANCIAMENTO_EM_ANDAMENTO` deixa a unidade onde ela já está.
 */
export const MOVIMENTO_DE_UNIDADE: Partial<Record<EtapaNegociacao, MovimentoDeUnidade>> = {
	[EtapaNegociacao.CONTRATO_ASSINADO]: 'RESERVAR',
	[EtapaNegociacao.IMOVEL_ENTREGUE]: 'VENDER',
	[EtapaNegociacao.CANCELADA]: 'LIBERAR',
}
```

`packages/api/src/negociacao/enums/index.ts`:

```ts
export * from './EtapaNegociacao'
```

`packages/api/src/negociacao/errors/index.ts`:

```ts
export type DomainErrors = 'TRANSICAO_DE_NEGOCIACAO_INVALIDA' | 'NEGOCIACAO_CORROMPIDA' | 'MOTIVO_OBRIGATORIO'

export type ApplicationErrors =
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'UNIDADE_JA_EM_NEGOCIACAO'
	| 'UNIDADE_INDISPONIVEL'
	| 'CLIENTE_JA_NEGOCIA'
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
```

- [ ] **Step 2: Escrever o teste da entidade, antes da entidade**

`packages/api/src/negociacao/entities/Negociacao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { EtapaNegociacao } from '@negociacao/enums'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Negociacao } from './Negociacao'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const OUTRA_UNIDADE = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const INTERESSE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'

const nova = (correspondenteId: string | null = CORRESPONDENTE) =>
	Negociacao.criar({
		clienteId: CLIENTE,
		unidadeId: UNIDADE,
		corretorId: CORRETOR,
		interesseId: INTERESSE,
		correspondenteId,
	})

describe('Negociacao', () => {
	it('nasce INICIADA e ativa', () => {
		const negociacao = nova()

		expect(negociacao.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(negociacao.estaAtiva).toBe(true)
		expect(negociacao.encerradaEm).toBeNull()
	})

	/** Sem correspondente disponível a venda não para: ela entra na fila do administrador. */
	it('nasce sem correspondente quando não havia nenhum disponível', () => {
		expect(nova(null).correspondenteId).toBeNull()
	})

	it('avança um passo por vez até a entrega', () => {
		const negociacao = nova()

		negociacao.avancar()
		expect(negociacao.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		negociacao.avancar()
		expect(negociacao.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		negociacao.avancar()
		expect(negociacao.etapa).toBe(EtapaNegociacao.IMOVEL_ENTREGUE)
	})

	it('a entrega encerra a negociação e carimba a data', () => {
		const negociacao = nova()
		negociacao.avancar()
		negociacao.avancar()
		negociacao.avancar()

		expect(negociacao.estaAtiva).toBe(false)
		expect(negociacao.encerradaEm).toBeInstanceOf(Date)
	})

	it('não avança depois de entregue', () => {
		const negociacao = nova()
		negociacao.avancar()
		negociacao.avancar()
		negociacao.avancar()

		const { error } = tryCatch(() => negociacao.avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('cancela de qualquer etapa ativa, com motivo e data', () => {
		const negociacao = nova()
		negociacao.avancar()

		negociacao.cancelar('cliente desistiu da compra')

		expect(negociacao.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(negociacao.motivoEncerramento).toBe('cliente desistiu da compra')
		expect(negociacao.encerradaEm).toBeInstanceOf(Date)
	})

	/** Fila de decisões sem motivo é lista que ninguém explica um mês depois. */
	it('cancelar exige motivo não vazio', () => {
		const { error } = tryCatch(() => nova().cancelar('   '))

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
	})

	it('não cancela o que já acabou', () => {
		const negociacao = nova()
		negociacao.cancelar('desistiu')

		const { error } = tryCatch(() => negociacao.cancelar('de novo'))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('troca a unidade enquanto está ativa', () => {
		const negociacao = nova()

		negociacao.trocarUnidade(OUTRA_UNIDADE)

		expect(negociacao.unidadeId.value).toBe(OUTRA_UNIDADE)
	})

	it('não troca a unidade de negociação encerrada', () => {
		const negociacao = nova()
		negociacao.cancelar('desistiu')

		const { error } = tryCatch(() => negociacao.trocarUnidade(OUTRA_UNIDADE))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('atribui correspondente a quem estava sem', () => {
		const negociacao = nova(null)

		negociacao.atribuirCorrespondente(CORRESPONDENTE)

		expect(negociacao.correspondenteId?.value).toBe(CORRESPONDENTE)
	})

	it('restore recusa etapa terminal sem data e ativa com data', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			motivoEncerramento: null,
		}

		const semData = tryCatch(() =>
			Negociacao.restore({ ...base, etapa: EtapaNegociacao.IMOVEL_ENTREGUE, encerradaEm: null }),
		)
		expect((semData.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')

		const comData = tryCatch(() =>
			Negociacao.restore({ ...base, etapa: EtapaNegociacao.INICIADA, encerradaEm: new Date() }),
		)
		expect((comData.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})

	/**
	 * Cancelada sem motivo é o caso que mais dói na tela: o Hub mostra "cancelada" e ninguém
	 * no time consegue dizer por quê.
	 */
	it('restore recusa cancelada sem motivo', () => {
		const { error } = tryCatch(() =>
			Negociacao.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.CANCELADA,
				encerradaEm: new Date(),
				motivoEncerramento: null,
			}),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})
})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd packages/api && bun test src/negociacao/entities`
Expected: FAIL — `Cannot find module './Negociacao'`.

- [ ] **Step 4: Escrever a entidade**

`packages/api/src/negociacao/entities/Negociacao.ts`:

```ts
import { ETAPAS_TERMINAIS, EtapaNegociacao, ORDEM } from '@negociacao/enums'
import type { DomainErrors } from '@negociacao/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface NegociacaoProps {
	id: string
	clienteId: string
	unidadeId: string
	corretorId: string
	interesseId: string
	correspondenteId: string | null
	etapa: EtapaNegociacao
	encerradaEm: Date | null
	motivoEncerramento: string | null
}

export interface NovaNegociacao {
	clienteId: string
	unidadeId: string
	corretorId: string
	interesseId: string
	correspondenteId: string | null
}

/**
 * A venda, do bloqueio da unidade à entrega das chaves.
 *
 * A entidade decide **quando** a unidade se move; quem diz se a transição é legal é a
 * entidade `Unidade`. Por isso nada aqui toca no estoque diretamente — o usecase lê o mapa
 * `MOVIMENTO_DE_UNIDADE` e chama o método correspondente lá.
 */
export class Negociacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private unidade: Id,
		readonly corretorId: Id,
		readonly interesseId: Id,
		private correspondente: Id | null,
		private etapaAtual: EtapaNegociacao,
		private encerrada: Date | null,
		private motivo: string | null,
	) {
		super(id)
	}

	static criar(props: NovaNegociacao): Negociacao {
		return new Negociacao(
			new Id(),
			new Id(props.clienteId),
			new Id(props.unidadeId),
			new Id(props.corretorId),
			new Id(props.interesseId),
			props.correspondenteId ? new Id(props.correspondenteId) : null,
			EtapaNegociacao.INICIADA,
			null,
			null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: NegociacaoProps): Negociacao {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('NEGOCIACAO_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(EtapaNegociacao).includes(props.etapa)) {
			corromper('etapa desconhecida', props.etapa)
		}

		const terminal = ETAPAS_TERMINAIS.has(props.etapa)
		if (terminal && props.encerradaEm === null) {
			corromper(`${props.etapa} exige data de encerramento`, props.encerradaEm)
		}
		if (!terminal && props.encerradaEm !== null) {
			corromper(`${props.etapa} não admite data de encerramento`, props.encerradaEm)
		}

		const cancelada = props.etapa === EtapaNegociacao.CANCELADA
		const temMotivo = props.motivoEncerramento !== null && props.motivoEncerramento.trim() !== ''
		if (cancelada && !temMotivo) {
			corromper('negociação cancelada exige motivo', props.motivoEncerramento)
		}
		if (!cancelada && props.motivoEncerramento !== null) {
			corromper(`${props.etapa} não admite motivo de encerramento`, props.motivoEncerramento)
		}

		return new Negociacao(
			new Id(props.id),
			new Id(props.clienteId),
			new Id(props.unidadeId),
			new Id(props.corretorId),
			new Id(props.interesseId),
			props.correspondenteId ? new Id(props.correspondenteId) : null,
			props.etapa,
			props.encerradaEm,
			props.motivoEncerramento,
		)
	}

	get unidadeId(): Id {
		return this.unidade
	}

	get correspondenteId(): Id | null {
		return this.correspondente
	}

	get etapa(): EtapaNegociacao {
		return this.etapaAtual
	}

	get encerradaEm(): Date | null {
		return this.encerrada
	}

	get motivoEncerramento(): string | null {
		return this.motivo
	}

	get estaAtiva(): boolean {
		return !ETAPAS_TERMINAIS.has(this.etapaAtual)
	}

	/** Um passo na `ORDEM`. A entrega é a última, e encerra. */
	avancar(): void {
		this.exigirAtiva(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		const posicao = ORDEM.indexOf(this.etapaAtual)
		const proxima = posicao >= 0 ? ORDEM[posicao + 1] : undefined

		if (!proxima) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
				de: this.etapaAtual,
				motivo: 'não há próxima etapa',
			})
		}

		this.etapaAtual = proxima
		if (ETAPAS_TERMINAIS.has(proxima)) this.encerrada = new Date()
	}

	/** Chamado por `AprovarSolicitacao`, nunca direto pelo corretor. */
	cancelar(motivo: string): void {
		this.exigirAtiva(EtapaNegociacao.CANCELADA)

		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO', { negociacaoId: this.id.value })
		}

		this.etapaAtual = EtapaNegociacao.CANCELADA
		this.encerrada = new Date()
		this.motivo = motivo
	}

	/**
	 * A troca aprovada. Libera a anterior e bloqueia a nova é trabalho do usecase, na mesma
	 * transação; aqui só muda para onde a negociação aponta.
	 */
	trocarUnidade(unidadeId: string): void {
		this.exigirAtiva(this.etapaAtual)
		this.unidade = new Id(unidadeId)
	}

	atribuirCorrespondente(correspondenteId: string): void {
		this.exigirAtiva(this.etapaAtual)
		this.correspondente = new Id(correspondenteId)
	}

	private exigirAtiva(destino: EtapaNegociacao): void {
		if (!this.estaAtiva) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_NEGOCIACAO_INVALIDA', {
				de: this.etapaAtual,
				para: destino,
			})
		}
	}
}
```

`packages/api/src/negociacao/entities/index.ts`:

```ts
export * from './Negociacao'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/negociacao/entities`
Expected: PASS — 13 testes.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/negociacao
git commit -m "feat(negociacao): model the deal and its commercial stages"
```

---

### Task 6: O repositório da negociação

**Files:**
- Create: `packages/api/src/negociacao/objects/EscopoDeNegociacoes.ts`, `objects/EscopoDeNegociacoes.test.ts`, `objects/index.ts`
- Create: `packages/api/src/negociacao/repositories/NegociacaoRepository.ts`, `MockNegociacaoRepository.ts`, `DrizzleNegociacaoRepository.ts`, `NegociacaoRepository.test.ts`, `index.ts`
- Create: `packages/api/src/negociacao/registry.ts`

**Interfaces:**
- Consumes: `Negociacao` (Task 5), `Pagina`, `AuthenticatedUser`, `Papel`.
- Produces: `EscopoDeNegociacoes` e `escopoDeNegociacoes(usuario)`; `NegociacaoRepository` com `findById`, `findAtivaDoCliente`, `findAtivaDaUnidade`, `findMany`, `save`; `MockNegociacaoRepository` (com `semear`), `DrizzleNegociacaoRepository`; `INSTANCE_REGISTRY` do módulo.

- [ ] **Step 1: Escrever o escopo e o teste dele**

A negociação tem um alcance próprio, diferente do de clientes: aqui o correspondente **enxerga**, e é pelo campo `correspondenteId`.

`packages/api/src/negociacao/objects/EscopoDeNegociacoes.ts`:

```ts
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * Quem cada papel alcança na lista de negociações.
 *
 * Existe separado de `EscopoDeClientes` porque as duas perguntas são diferentes: lá o
 * correspondente alcança clientes **através** das negociações atribuídas; aqui ele alcança
 * as negociações direto, pelo próprio campo. Unificar os dois faria um escopo com duas
 * leituras conforme o chamador, que é a forma mais discreta de vazar dado.
 */
export type EscopoDeNegociacoes =
	| { tipo: 'TODAS' }
	| { tipo: 'DO_CORRETOR'; corretorId: string }
	| { tipo: 'DO_CORRESPONDENTE'; correspondenteId: string }
	| { tipo: 'NENHUMA' }

export function escopoDeNegociacoes(usuario: AuthenticatedUser): EscopoDeNegociacoes {
	switch (usuario.papel) {
		case Papel.ADMIN_GERAL:
			return { tipo: 'TODAS' }
		case Papel.CORRETOR:
			return { tipo: 'DO_CORRETOR', corretorId: usuario.id }
		case Papel.CORRESPONDENTE:
			return { tipo: 'DO_CORRESPONDENTE', correspondenteId: usuario.id }
		/** O de imóveis cuida do estoque; o cliente usa o app, e lê a dele por outra rota. */
		case Papel.ADMIN_IMOVEIS:
		case Papel.CLIENTE:
			return { tipo: 'NENHUMA' }
		/**
		 * Cada papel enumerado, e nada de `default`: papel novo quebra a compilação aqui em
		 * vez de estrear com a lista vazia, que é falha difícil de ler como bug.
		 */
		default:
			return papelDesconhecido(usuario.papel)
	}
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem escopo de negociações: ${String(papel)}`)
}
```

`packages/api/src/negociacao/objects/EscopoDeNegociacoes.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { escopoDeNegociacoes } from '@negociacao/objects'
import { Papel } from '@shared/auth'

const usuario = (papel: Papel) => ({ id: 'u1', email: 'quem@dw.com', papel })

describe('escopoDeNegociacoes', () => {
	it('o administrador geral vê todas', () => {
		expect(escopoDeNegociacoes(usuario(Papel.ADMIN_GERAL))).toEqual({ tipo: 'TODAS' })
	})

	it('o corretor vê as suas', () => {
		expect(escopoDeNegociacoes(usuario(Papel.CORRETOR))).toEqual({
			tipo: 'DO_CORRETOR',
			corretorId: 'u1',
		})
	})

	it('o correspondente vê as atribuídas a ele', () => {
		expect(escopoDeNegociacoes(usuario(Papel.CORRESPONDENTE))).toEqual({
			tipo: 'DO_CORRESPONDENTE',
			correspondenteId: 'u1',
		})
	})

	it('o administrador de imóveis e o cliente não veem nenhuma', () => {
		expect(escopoDeNegociacoes(usuario(Papel.ADMIN_IMOVEIS))).toEqual({ tipo: 'NENHUMA' })
		expect(escopoDeNegociacoes(usuario(Papel.CLIENTE))).toEqual({ tipo: 'NENHUMA' })
	})
})
```

`packages/api/src/negociacao/objects/index.ts`:

```ts
export * from './EscopoDeNegociacoes'
```

- [ ] **Step 2: Escrever o repositório abstrato**

`packages/api/src/negociacao/repositories/NegociacaoRepository.ts`:

```ts
import type { Negociacao } from '@negociacao/entities'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class NegociacaoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Negociacao | null>

	/** A da tela 20 do Hub e a da rota do app — o índice único garante que é uma só. */
	abstract findAtivaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null>

	/** Quem está com a unidade agora. `AbrirSolicitacao` usa para recusar troca por unidade ocupada. */
	abstract findAtivaDaUnidade(unidadeId: string, tx?: Transaction): Promise<Negociacao | null>

	abstract findMany(escopo: EscopoDeNegociacoes, pagina: Pagina, tx?: Transaction): Promise<Negociacao[]>

	abstract save(negociacao: Negociacao, tx?: Transaction): Promise<void>
}
```

- [ ] **Step 3: Escrever o mock**

`packages/api/src/negociacao/repositories/MockNegociacaoRepository.ts`:

```ts
import { Negociacao } from '@negociacao/entities'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { NegociacaoRepository } from './NegociacaoRepository'

/** Copia na escrita e na leitura, pelo caminho do `restore`. Ver a nota no mock do interesse. */
const copiar = (negociacao: Negociacao): Negociacao =>
	Negociacao.restore({
		id: negociacao.id.value,
		clienteId: negociacao.clienteId.value,
		unidadeId: negociacao.unidadeId.value,
		corretorId: negociacao.corretorId.value,
		interesseId: negociacao.interesseId.value,
		correspondenteId: negociacao.correspondenteId?.value ?? null,
		etapa: negociacao.etapa,
		encerradaEm: negociacao.encerradaEm,
		motivoEncerramento: negociacao.motivoEncerramento,
	})

@injectable()
export class MockNegociacaoRepository extends NegociacaoRepository {
	private readonly registros = new Map<string, Negociacao>()

	async findById(id: string): Promise<Negociacao | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async findAtivaDoCliente(clienteId: string): Promise<Negociacao | null> {
		return this.ativa(n => n.clienteId.value === clienteId)
	}

	async findAtivaDaUnidade(unidadeId: string): Promise<Negociacao | null> {
		return this.ativa(n => n.unidadeId.value === unidadeId)
	}

	async findMany(escopo: EscopoDeNegociacoes, pagina: Pagina): Promise<Negociacao[]> {
		const todas = [...this.registros.values()].filter(negociacao => {
			switch (escopo.tipo) {
				case 'TODAS':
					return true
				case 'DO_CORRETOR':
					return negociacao.corretorId.value === escopo.corretorId
				case 'DO_CORRESPONDENTE':
					return negociacao.correspondenteId?.value === escopo.correspondenteId
				case 'NENHUMA':
					return false
			}
		})

		return todas.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	async save(negociacao: Negociacao): Promise<void> {
		this.registros.set(negociacao.id.value, copiar(negociacao))
	}

	private ativa(filtro: (negociacao: Negociacao) => boolean): Negociacao | null {
		const achada = [...this.registros.values()].find(n => n.estaAtiva && filtro(n))
		return achada ? copiar(achada) : null
	}
}
```

- [ ] **Step 4: Escrever a implementação Drizzle**

`packages/api/src/negociacao/repositories/DrizzleNegociacaoRepository.ts`:

```ts
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import type { EscopoDeNegociacoes } from '@negociacao/objects'
import { db } from '@shared/db/drizzle'
import { negociacao as negociacaoTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, notInArray, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { NegociacaoRepository } from './NegociacaoRepository'

type Row = typeof negociacaoTable.$inferSelect

const toEntity = (row: Row): Negociacao =>
	Negociacao.restore({
		id: row.id,
		clienteId: row.clienteId,
		unidadeId: row.unidadeId,
		corretorId: row.corretorId,
		interesseId: row.interesseId,
		correspondenteId: row.correspondenteId,
		etapa: row.etapa as EtapaNegociacao,
		encerradaEm: row.encerradaEm,
		motivoEncerramento: row.motivoEncerramento,
	})

/** As mesmas duas etapas que os índices únicos parciais excluem. Uma lista, um significado. */
const TERMINAIS = [EtapaNegociacao.IMOVEL_ENTREGUE, EtapaNegociacao.CANCELADA]

@injectable()
export class DrizzleNegociacaoRepository extends NegociacaoRepository {
	async findById(id: string, tx?: Transaction): Promise<Negociacao | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(negociacaoTable).where(eq(negociacaoTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findAtivaDoCliente(clienteId: string, tx?: Transaction): Promise<Negociacao | null> {
		return this.ativa(eq(negociacaoTable.clienteId, clienteId), tx)
	}

	async findAtivaDaUnidade(unidadeId: string, tx?: Transaction): Promise<Negociacao | null> {
		return this.ativa(eq(negociacaoTable.unidadeId, unidadeId), tx)
	}

	async findMany(escopo: EscopoDeNegociacoes, pagina: Pagina, tx?: Transaction): Promise<Negociacao[]> {
		if (escopo.tipo === 'NENHUMA') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(negociacaoTable)
			.orderBy(desc(negociacaoTable.createdAt), asc(negociacaoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		const rows =
			escopo.tipo === 'DO_CORRETOR'
				? await query.where(eq(negociacaoTable.corretorId, escopo.corretorId))
				: escopo.tipo === 'DO_CORRESPONDENTE'
					? await query.where(eq(negociacaoTable.correspondenteId, escopo.correspondenteId))
					: await query

		return rows.map(toEntity)
	}

	async save(entity: Negociacao, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			unidadeId: entity.unidadeId.value,
			correspondenteId: entity.correspondenteId?.value ?? null,
			etapa: entity.etapa,
			encerradaEm: entity.encerradaEm,
			motivoEncerramento: entity.motivoEncerramento,
			updatedAt: new Date(),
		}

		await conn
			.insert(negociacaoTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				corretorId: entity.corretorId.value,
				interesseId: entity.interesseId.value,
				...valores,
			})
			.onConflictDoUpdate({ target: negociacaoTable.id, set: valores })
	}

	/**
	 * "Ativa" é a negação dos dois estados terminais, exatamente como nos índices únicos
	 * parciais. Se as duas definições divergirem, o banco recusa gravações que a consulta
	 * dizia serem possíveis.
	 */
	private async ativa(filtro: SQL, tx?: Transaction): Promise<Negociacao | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(negociacaoTable)
			.where(and(filtro, notInArray(negociacaoTable.etapa, TERMINAIS)))
			.limit(1)
		return row ? toEntity(row) : null
	}
}
```

`packages/api/src/negociacao/repositories/index.ts`:

```ts
export * from './DrizzleNegociacaoRepository'
export * from './MockNegociacaoRepository'
export * from './NegociacaoRepository'
```

`packages/api/src/negociacao/registry.ts` — só os repositórios; os usecases entram na Task 8:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleNegociacaoRepository,
	MockNegociacaoRepository,
	NegociacaoRepository,
} from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: NegociacaoRepository, instance: MockNegociacaoRepository }],
	integration: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }],
	real: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }],
}
```

- [ ] **Step 5: Escrever o teste do contrato, em modo integration**

`packages/api/src/negociacao/repositories/NegociacaoRepository.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	PAGINA_INTEIRA,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { NegociacaoRepository } from './NegociacaoRepository'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

describe('NegociacaoRepository', () => {
	let testBed: TestBed
	let repository: NegociacaoRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(NegociacaoRepository)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** A FK exige o interesse antes: negociação nasce sempre de um. */
	const comInteresse = async (unidadeId: string, clienteId = CLIENTE_ID) => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)
		return interesse.id.value
	}

	const nova = async (unidadeId: string, clienteId = CLIENTE_ID, corretorId = CORRETOR_ID) =>
		Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId,
			interesseId: await comInteresse(unidadeId, clienteId),
			correspondenteId: null,
		})

	it('grava e lê pelo id', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)

		expect((await repository.findById(negociacao.id.value))?.unidadeId.value).toBe(UNIDADE_A)
	})

	it('acha a ativa do cliente e da unidade', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)

		expect((await repository.findAtivaDoCliente(CLIENTE_ID))?.id.value).toBe(negociacao.id.value)
		expect((await repository.findAtivaDaUnidade(UNIDADE_A))?.id.value).toBe(negociacao.id.value)
	})

	it('a cancelada some das buscas por ativa, e a unidade fica livre para outra', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)
		negociacao.cancelar('cliente desistiu')
		await repository.save(negociacao)

		expect(await repository.findAtivaDaUnidade(UNIDADE_A)).toBeNull()

		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const outra = await nova(UNIDADE_A, outroCliente)
		await repository.save(outra)

		expect((await repository.findAtivaDaUnidade(UNIDADE_A))?.id.value).toBe(outra.id.value)
	})

	it('a troca de unidade sobrevive à regravação', async () => {
		const negociacao = await nova(UNIDADE_A)
		await repository.save(negociacao)
		negociacao.trocarUnidade(UNIDADE_B)
		await repository.save(negociacao)

		expect((await repository.findById(negociacao.id.value))?.unidadeId.value).toBe(UNIDADE_B)
	})

	it('o corretor só enxerga as suas', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		await repository.save(await nova(UNIDADE_A, CLIENTE_ID, CORRETOR_ID))
		await repository.save(await nova(UNIDADE_B, outroCliente, OUTRO_CORRETOR))

		const doCorretor = await repository.findMany(
			{ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID },
			PAGINA_INTEIRA,
		)

		expect(doCorretor).toHaveLength(1)
		expect(doCorretor[0]?.corretorId.value).toBe(CORRETOR_ID)
	})

	it('quem não alcança nenhuma não consulta o banco', async () => {
		await repository.save(await nova(UNIDADE_A))

		expect(await repository.findMany({ tipo: 'NENHUMA' }, PAGINA_INTEIRA)).toEqual([])
	})
})
```

- [ ] **Step 6: Rodar e ver passar**

Run: `cd packages/api && bun test src/negociacao`
Expected: PASS — 13 da entidade, 4 do escopo, 6 do repositório.

- [ ] **Step 7: Commit**

```bash
git add packages/api/src/negociacao
git commit -m "feat(negociacao): persist deals and scope them by role"
```

---

### Task 7: `IniciarNegociacao`, o usecase que amarra os três agregados

**Files:**
- Create: `packages/api/src/negociacao/objects/moverUnidade.ts`
- Create: `packages/api/src/negociacao/usecases/IniciarNegociacao.ts`, `IniciarNegociacao.test.ts`, `IniciarNegociacao.corrida.test.ts`, `index.ts`
- Modify: `packages/api/src/negociacao/objects/index.ts`

**Interfaces:**
- Consumes: `NegociacaoRepository` (Task 6), `InteresseRepository` e `carregarNoAlcance` (Task 4), `UnidadeRepository` e `EstadoUnidade` de `@estoque`, `EscolherCorrespondente` de `@equipe/usecases`, `CONSTRAINT`/`ehViolacaoDeUnicidade`.
- Produces: `moverUnidade(unidades, unidade, acao, { usuarioId, motivo }, tx)`; `IniciarNegociacao` com input `{ interesseId }` e output `{ id, correspondenteId }`.

- [ ] **Step 1: Escrever o helper que move a unidade**

O estoque não muda estado por `save()`: quem move é `updateState(id, de, para, motivo, tx)`, um compare-and-set que devolve `false` quando outra transação já mudou a linha. É a segunda trava contra corrida, e o histórico vai junto na mesma transação.

`packages/api/src/negociacao/objects/moverUnidade.ts`:

```ts
import type { Unidade } from '@estoque/entities'
import type { UnidadeRepository } from '@estoque/repositories'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface MovimentoDeEstoque {
	usuarioId: string
	motivo: string
}

/**
 * Aplica a transição na entidade e grava, com histórico, na mesma transação.
 *
 * `updateState` compara o estado de origem dentro do `UPDATE`: se outra transação moveu a
 * unidade entre o `findById` e aqui, ele devolve `false` e nada acontece. A entidade
 * `Unidade` recusa a transição ilegal; este compare-and-set recusa a transição legal que
 * chegou tarde — as duas coisas são diferentes, e sem a segunda duas negociações
 * conseguiriam bloquear a mesma unidade em paralelo.
 *
 * Fica em `objects` porque `IniciarNegociacao`, `AvancarEtapa` e as duas decisões de
 * solicitação fazem exatamente isto. Copiar o bloco garantiria que uma delas esquecesse o
 * histórico.
 */
export async function moverUnidade(
	unidades: UnidadeRepository,
	unidade: Unidade,
	acao: (unidade: Unidade) => void,
	movimento: MovimentoDeEstoque,
	tx: Transaction,
): Promise<void> {
	const de = unidade.estado
	acao(unidade)

	const atualizada = await unidades.updateState(unidade.id.value, de, unidade.estado, null, tx)
	if (!atualizada) {
		throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
			unidadeId: unidade.id.value,
			de,
			para: unidade.estado,
		})
	}

	await unidades.saveHistorico(
		{
			unidadeId: unidade.id.value,
			de,
			para: unidade.estado,
			motivo: movimento.motivo,
			usuarioId: movimento.usuarioId,
		},
		tx,
	)
}
```

Acrescente `export * from './moverUnidade'` em `packages/api/src/negociacao/objects/index.ts`.

- [ ] **Step 2: Escrever o teste do usecase, antes do usecase**

`packages/api/src/negociacao/usecases/IniciarNegociacao.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { IniciarNegociacao } from './IniciarNegociacao'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('IniciarNegociacao', () => {
	let negociacoes: MockNegociacaoRepository
	let interesses: MockInteresseRepository
	let unidades: MockUnidadeRepository
	let clientes: MockClienteRepository
	let usuarios: MockUsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let clienteId: string
	let unidadeId: string

	/** Monta o cenário completo: cliente na carteira, unidade disponível, interesse pronto. */
	const cenario = async (estadoDoInteresse = EstadoInteresse.UNIDADE_ESCOLHIDA) => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		while (interesse.estado !== estadoDoInteresse && interesse.estaVivo) {
			if (interesse.estado === EstadoInteresse.UNIDADE_ESCOLHIDA) break
			interesse.avancar()
		}
		await interesses.save(interesse)
		return interesse.id.value
	}

	const usecase = () =>
		new IniciarNegociacao(
			negociacoes,
			interesses,
			unidades,
			new EscolherCorrespondente(usuarios, processos),
		)

	beforeEach(async () => {
		negociacoes = new MockNegociacaoRepository()
		interesses = new MockInteresseRepository()
		unidades = new MockUnidadeRepository()
		clientes = new MockClienteRepository()
		usuarios = new MockUsuarioRepository()
		processos = new MockProcessosDoCorrespondente()

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		unidadeId = unidade.id.value

		await usuarios.save(
			Usuario.restore({
				id: CORRESPONDENTE,
				nome: 'Correspondente',
				email: 'corresp@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				ativo: true,
				disponivel: true,
				codigo: null,
			}),
		)
	})

	it('bloqueia a unidade e nasce INICIADA', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, corretor)

		expect((await negociacoes.findById(id))?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('converte o interesse de origem', async () => {
		const interesseId = await cenario()

		await usecase().execute({ interesseId }, corretor)

		expect((await interesses.findById(interesseId))?.estado).toBe(EstadoInteresse.CONVERTIDO)
	})

	it('atribui o correspondente disponível', async () => {
		const interesseId = await cenario()

		const { correspondenteId } = await usecase().execute({ interesseId }, corretor)

		expect(correspondenteId).toBe(CORRESPONDENTE)
	})

	/** A venda não para porque a equipe interna está incompleta: vai para a fila do admin. */
	it('sem correspondente disponível, a negociação nasce sem dono', async () => {
		const semNinguem = new MockUsuarioRepository()
		const interesseId = await cenario()

		const { id, correspondenteId } = await new IniciarNegociacao(
			negociacoes,
			interesses,
			unidades,
			new EscolherCorrespondente(semNinguem, processos),
		).execute({ interesseId }, corretor)

		expect(correspondenteId).toBeNull()
		expect((await negociacoes.findById(id))?.correspondenteId).toBeNull()
	})

	it('recusa interesse que ainda não chegou em UNIDADE_ESCOLHIDA', async () => {
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR })
		await interesses.save(interesse)

		const { error } = await tryCatchAsync(() =>
			usecase().execute({ interesseId: interesse.id.value }, corretor),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ESTA_PRONTO')
	})

	it('recusa unidade que já saiu do estoque', async () => {
		const interesseId = await cenario()
		const unidade = await unidades.findById(unidadeId)
		if (!unidade) throw new Error('unidade não semeada')
		unidade.entrarEmNegociacao()
		await unidades.save(unidade)

		const { error } = await tryCatchAsync(() => usecase().execute({ interesseId }, corretor))

		expect((error as BaseError).code).toBe('UNIDADE_INDISPONIVEL')
	})

	it('encerra os outros interesses do cliente e os de outros clientes na unidade', async () => {
		const interesseId = await cenario()

		const outraUnidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '102',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(outraUnidade)
		const doMesmoCliente = Interesse.criar({
			clienteId,
			unidadeId: outraUnidade.id.value,
			corretorId: CORRETOR,
		})
		await interesses.save(doMesmoCliente)

		const outroCliente = Cliente.create({ cpf: '15350946056', corretorId: CORRETOR })
		await clientes.save(outroCliente)
		const deOutroCliente = Interesse.criar({
			clienteId: outroCliente.id.value,
			unidadeId,
			corretorId: CORRETOR,
		})
		await interesses.save(deOutroCliente)

		await usecase().execute({ interesseId }, corretor)

		expect((await interesses.findById(doMesmoCliente.id.value))?.estado).toBe(
			EstadoInteresse.NAO_SELECIONADO,
		)
		expect((await interesses.findById(deOutroCliente.id.value))?.estado).toBe(
			EstadoInteresse.NAO_SELECIONADO,
		)
	})

	it('o corretor não inicia negociação a partir da fila de outro', async () => {
		const interesseId = await cenario()

		const { error } = await tryCatchAsync(() =>
			usecase().execute(
				{ interesseId },
				{ usuario: { id: CORRESPONDENTE, email: 'outro@dw.com', papel: Papel.CORRETOR } },
			),
		)

		expect((error as BaseError).code).toBe('INTERESSE_NAO_ENCONTRADO')
	})
})
```

Antes de rodar, confira em `packages/api/src/equipe/entities/Usuario.ts` a assinatura real de `Usuario.restore` e ajuste o objeto acima se os nomes dos campos diferirem — o resto do teste não muda.

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd packages/api && bun test src/negociacao/usecases/IniciarNegociacao.test.ts`
Expected: FAIL — `Cannot find module './IniciarNegociacao'`.

- [ ] **Step 4: Escrever o usecase**

`packages/api/src/negociacao/usecases/IniciarNegociacao.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorrespondente } from '@equipe/usecases'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import { carregarNoAlcance } from '@interesse/usecases'
import { Negociacao } from '@negociacao/entities'
import type { ApplicationErrors } from '@negociacao/errors'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarNegociacaoInputSchema = z.object({ interesseId: z.uuid() })
export const IniciarNegociacaoOutputSchema = z.object({
	id: z.string(),
	correspondenteId: z.string().nullable(),
})

/**
 * O momento em que o imóvel sai do estoque.
 *
 * Tudo numa transação: mover a unidade, criar a negociação, escolher o correspondente,
 * converter o interesse de origem e encerrar os concorrentes. Se qualquer passo falhar, a
 * unidade não pode ficar bloqueada por uma venda que não existe.
 */
@injectable()
export class IniciarNegociacao extends Handler<
	typeof IniciarNegociacaoInputSchema,
	typeof IniciarNegociacaoOutputSchema
> {
	readonly name = 'iniciar_negociacao'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = IniciarNegociacaoInputSchema
	readonly outputSchema = IniciarNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly interesses: InteresseRepository,
		private readonly unidades: UnidadeRepository,
		private readonly escolherCorrespondente: EscolherCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(this.interesses, input.interesseId, usuario, transaction)

			/**
			 * Iniciar antes de o cliente escolher tiraria a unidade do estoque por um interesse
			 * que ninguém confirmou — e a fila do corretor esvaziaria sozinha.
			 */
			if (interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
				throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ESTA_PRONTO', {
					estado: interesse.estado,
				})
			}

			const unidade = await this.unidades.findById(interesse.unidadeId.value, transaction)
			if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: interesse.unidadeId.value,
				})
			}

			await moverUnidade(
				this.unidades,
				unidade,
				u => u.entrarEmNegociacao(),
				{ usuarioId: usuario.id, motivo: 'negociação iniciada' },
				transaction,
			)

			const correspondenteId = await this.correspondente({ ...ctx, tx: transaction })

			const negociacao = Negociacao.criar({
				clienteId: interesse.clienteId.value,
				unidadeId: interesse.unidadeId.value,
				corretorId: usuario.id,
				interesseId: interesse.id.value,
				correspondenteId,
			})

			/**
			 * As consultas acima não decidem corrida: dois corretores leem "disponível" antes
			 * de qualquer um gravar. Quem arbitra são os índices únicos parciais, e a derrota
			 * de cada um tem a sua própria resposta de negócio — não um 500.
			 */
			try {
				await this.negociacoes.save(negociacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('UNIDADE_JA_EM_NEGOCIACAO')
				}
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('CLIENTE_JA_NEGOCIA')
				}
				throw erro
			}

			interesse.converter()
			await this.interesses.save(interesse, transaction)

			await this.encerrarConcorrentes(interesse, transaction)

			return { id: negociacao.id.value, correspondenteId }
		})
	}

	/**
	 * `SEM_CORRESPONDENTE_DISPONIVEL` é estado real, não exceção esquecida: a negociação
	 * segue sem atribuição e entra na fila de decisão do administrador. Qualquer outro erro
	 * sobe e derruba a transação — se o `EscolherCorrespondente` quebrou por outro motivo,
	 * gravar a venda sem dono esconderia o defeito.
	 */
	private async correspondente(ctx: ExecutionContext): Promise<string | null> {
		const { data, error } = await tryCatchAsync(() => this.escolherCorrespondente.execute({}, ctx))

		if (!error) return data.correspondenteId
		if (error instanceof BaseError && error.code === 'SEM_CORRESPONDENTE_DISPONIVEL') return null
		throw error
	}

	/**
	 * Os dois lados, decididos em 10/09: os outros interesses do mesmo cliente, porque ele
	 * escolheu esta unidade, e os interesses de outros clientes nesta unidade, porque ela
	 * saiu do estoque. O `Map` desduplica quem aparece nas duas listas.
	 */
	private async encerrarConcorrentes(origem: Interesse, tx: Transaction): Promise<void> {
		const doCliente = await this.interesses.findVivosDoCliente(origem.clienteId.value, tx)
		const daUnidade = await this.interesses.findVivosDaUnidade(origem.unidadeId.value, tx)

		const concorrentes = new Map<string, Interesse>()
		for (const outro of [...doCliente, ...daUnidade]) {
			if (outro.id.value !== origem.id.value) concorrentes.set(outro.id.value, outro)
		}

		for (const outro of concorrentes.values()) {
			outro.encerrar()
			await this.interesses.save(outro, tx)
		}
	}
}
```

`packages/api/src/negociacao/usecases/index.ts` — por ora só este; os outros entram na Task 8:

```ts
export * from './IniciarNegociacao'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/negociacao/usecases/IniciarNegociacao.test.ts`
Expected: PASS — 8 testes.

- [ ] **Step 6: Escrever o teste de corrida, contra o Postgres**

Mock não arbitra corrida: os dois `save` do mock só sobrescrevem um mapa. Este teste é o que prova a regra.

`packages/api/src/negociacao/usecases/IniciarNegociacao.corrida.test.ts`:

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, CORRETOR_ID, semearCliente, semearCorretores, semearUnidade, TABELAS, TestBed } from '@test/support'
import { IniciarNegociacao } from './IniciarNegociacao'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('IniciarNegociacao · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarNegociacao
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, INTERESSE_REGISTRY, ESTOQUE_REGISTRY, CLIENTE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		usecase = testBed.resolve(IniciarNegociacao)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE, { numero: '101' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Dois clientes diferentes querendo a mesma unidade, prontos para fechar. */
	const pronto = async (clienteId: string) => {
		const interesse = Interesse.criar({ clienteId, unidadeId: UNIDADE, corretorId: CORRETOR_ID })
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()
		if (interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
			throw new Error('cenário inválido: o interesse não chegou em UNIDADE_ESCOLHIDA')
		}
		await interesses.save(interesse)
		return interesse.id.value
	}

	it('duas requisições simultâneas na mesma unidade: uma vence, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeiro = await pronto(CLIENTE_ID)
		const segundo = await pronto(outroCliente)

		const resultados = await Promise.allSettled([
			usecase.execute({ interesseId: primeiro }, corretor),
			usecase.execute({ interesseId: segundo }, corretor),
		])

		const ganhou = resultados.filter(r => r.status === 'fulfilled')
		const perdeu = resultados.filter(r => r.status === 'rejected')

		expect(ganhou).toHaveLength(1)
		expect(perdeu).toHaveLength(1)

		/**
		 * O que importa é ser erro de negócio, e não 500: tanto o índice único quanto o
		 * compare-and-set do estoque são desfechos legítimos desta corrida, e qual dos dois
		 * chega primeiro depende do escalonamento do Postgres.
		 */
		const codigo = ((perdeu[0] as PromiseRejectedResult).reason as BaseError).code
		expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(codigo)
	})
})
```

- [ ] **Step 7: Rodar o teste de corrida**

Run: `cd packages/api && bun test src/negociacao/usecases/IniciarNegociacao.corrida.test.ts`
Expected: PASS. Se ele passar com as duas requisições vencendo, **pare**: significa que algum índice único parcial não foi criado pela migration 0009 — volte à Task 1.

- [ ] **Step 8: Commit**

```bash
git add packages/api/src/negociacao
git commit -m "feat(negociacao): start a deal and take the unit off the market"
```

---

### Task 8: As etapas, as listagens e a rota do app

**Files:**
- Create: `packages/api/src/negociacao/usecases/AvancarEtapa.ts`, `ListarNegociacoes.ts`, `ObterNegociacao.ts`, `ObterMinhaNegociacao.ts`, `NegociacaoUsecases.test.ts`
- Create: `packages/api/src/negociacao/handlers/external.ts`, `internal.ts`, `index.ts`
- Modify: `packages/api/src/negociacao/usecases/index.ts`, `packages/api/src/negociacao/registry.ts`, `packages/api/src/index.ts`

**Interfaces:**
- Consumes: tudo da Task 7, mais `escopoDeNegociacoes` e `MOVIMENTO_DE_UNIDADE`.
- Produces: `AvancarEtapa` (`{ id }` → `{ etapa }`), `ListarNegociacoes` (página → `{ negociacoes: [...] }`), `ObterNegociacao` (`{ id }` → a visão do Hub), `ObterMinhaNegociacao` (sem entrada → a visão do app); rotas `POST /negociacoes`, `GET /negociacoes`, `GET /negociacoes/:id`, `PATCH /negociacoes/:id/etapa`, `GET /negociacao`.

- [ ] **Step 1: Escrever o teste dos quatro, antes deles**

`packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { AvancarEtapa, ListarNegociacoes, ObterMinhaNegociacao, ObterNegociacao } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}

describe('negociacao · usecases', () => {
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let negociacaoId: string
	let unidadeId: string

	beforeEach(async () => {
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()

		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		unidade.entrarEmNegociacao()
		await unidades.save(unidade)
		unidadeId = unidade.id.value

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const avancar = (ctx = corretor) =>
		new AvancarEtapa(negociacoes, unidades).execute({ id: negociacaoId }, ctx)

	it('avança para o financiamento sem mexer na unidade', async () => {
		const { etapa } = await avancar()

		expect(etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('o contrato assinado reserva a unidade, e a entrega vende', async () => {
		await avancar()
		await avancar()
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.RESERVADA)

		await avancar()
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.VENDIDA)
	})

	it('não avança depois de entregue', async () => {
		await avancar()
		await avancar()
		await avancar()

		const { error } = await tryCatchAsync(() => avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('o corretor de outra carteira não avança etapa alheia', async () => {
		const { error } = await tryCatchAsync(() => avancar(outroCorretor))

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	/** O correspondente enxerga a negociação atribuída a ele, mas não conduz a venda. */
	it('o correspondente lê, e não avança', async () => {
		const { negociacoes: lista } = await new ListarNegociacoes(negociacoes).execute({}, correspondente)
		expect(lista).toHaveLength(1)

		const { error } = await tryCatchAsync(() => avancar(correspondente))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('o Hub lê a negociação pelo id', async () => {
		const vista = await new ObterNegociacao(negociacoes).execute({ id: negociacaoId }, corretor)

		expect(vista.unidadeId).toBe(unidadeId)
		expect(vista.correspondenteId).toBe(CORRESPONDENTE)
	})

	it('o app lê a do próprio cliente, sem o correspondente', async () => {
		const vista = await new ObterMinhaNegociacao(negociacoes, unidades).execute(
			{},
			{ clienteId: CLIENTE },
		)

		expect(vista.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(vista.valor).toBe('180000.00')
		expect('correspondenteId' in vista).toBe(false)
	})

	it('o app sem token de cliente não lê nada', async () => {
		const { error } = await tryCatchAsync(() =>
			new ObterMinhaNegociacao(negociacoes, unidades).execute({}, {}),
		)

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/negociacao/usecases/NegociacaoUsecases.test.ts`
Expected: FAIL — os quatro nomes não existem em `./index`.

- [ ] **Step 3: Escrever `AvancarEtapa`**

`packages/api/src/negociacao/usecases/AvancarEtapa.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao, MOVIMENTO_DE_UNIDADE } from '@negociacao/enums'
import type { ApplicationErrors } from '@negociacao/errors'
import { escopoDeNegociacoes, moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvancarEtapaInputSchema = z.object({ id: z.uuid() })
export const AvancarEtapaOutputSchema = z.object({ etapa: z.enum(EtapaNegociacao) })

/**
 * Carrega a negociação já filtrada pelo alcance de quem pediu.
 *
 * Fora do alcance responde `NEGOCIACAO_NAO_ENCONTRADA`, e não 403, pelo mesmo motivo do
 * interesse: 403 confirmaria a existência daquele id para quem não devia enxergá-lo.
 *
 * Exportada porque `ObterNegociacao` e os usecases de solicitação fazem a mesma pergunta.
 */
export async function carregarNegociacaoNoAlcance(
	negociacoes: NegociacaoRepository,
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
): Promise<Negociacao> {
	const negociacao = await negociacoes.findById(id, tx)
	const escopo = escopoDeNegociacoes(usuario)

	const alcanca =
		negociacao !== null &&
		(escopo.tipo === 'TODAS' ||
			(escopo.tipo === 'DO_CORRETOR' && negociacao.corretorId.value === escopo.corretorId) ||
			(escopo.tipo === 'DO_CORRESPONDENTE' &&
				negociacao.correspondenteId?.value === escopo.correspondenteId))

	if (!negociacao || !alcanca) {
		throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA', { id })
	}

	return negociacao
}

/**
 * O passo comercial da tela 31 do Hub, e o efeito dele no estoque.
 *
 * Não produz `CANCELADA`: cancelar depois de iniciada passa pelo administrador, que é a
 * decisão que a DW quis fora da mão do corretor.
 */
@injectable()
export class AvancarEtapa extends Handler<typeof AvancarEtapaInputSchema, typeof AvancarEtapaOutputSchema> {
	readonly name = 'avancar_etapa'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = AvancarEtapaInputSchema
	readonly outputSchema = AvancarEtapaOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
			)

			negociacao.avancar()
			await this.negociacoes.save(negociacao, transaction)

			const movimento = MOVIMENTO_DE_UNIDADE[negociacao.etapa]
			if (movimento) {
				const unidade = await this.unidades.findById(negociacao.unidadeId.value, transaction)
				if (!unidade) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
						unidadeId: negociacao.unidadeId.value,
					})
				}

				await moverUnidade(
					this.unidades,
					unidade,
					u => (movimento === 'RESERVAR' ? u.reservar() : u.vender()),
					{ usuarioId: usuario.id, motivo: `negociação em ${negociacao.etapa}` },
					transaction,
				)
			}

			return { etapa: negociacao.etapa }
		})
	}
}
```

- [ ] **Step 4: Escrever as três leituras**

`packages/api/src/negociacao/usecases/ListarNegociacoes.ts`:

```ts
import { EtapaNegociacao } from '@negociacao/enums'
import { escopoDeNegociacoes } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarNegociacoesInputSchema = PaginaSchema
export const ListarNegociacoesOutputSchema = z.object({
	negociacoes: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			unidadeId: z.string(),
			corretorId: z.string(),
			correspondenteId: z.string().nullable(),
			etapa: z.enum(EtapaNegociacao),
		}),
	),
})

/** A lista da tela 28. O corretor vê as suas, o correspondente as atribuídas, o admin todas. */
@injectable()
export class ListarNegociacoes extends Handler<
	typeof ListarNegociacoesInputSchema,
	typeof ListarNegociacoesOutputSchema
> {
	readonly name = 'listar_negociacoes'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarNegociacoesInputSchema
	readonly outputSchema = ListarNegociacoesOutputSchema

	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDeNegociacoes(ctx.usuario as AuthenticatedUser)
		const encontradas = await this.negociacoes.findMany(escopo, input, ctx.tx)

		return {
			negociacoes: encontradas.map(negociacao => ({
				id: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				unidadeId: negociacao.unidadeId.value,
				corretorId: negociacao.corretorId.value,
				correspondenteId: negociacao.correspondenteId?.value ?? null,
				etapa: negociacao.etapa,
			})),
		}
	}
}
```

`packages/api/src/negociacao/usecases/ObterNegociacao.ts`:

```ts
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNegociacaoNoAlcance } from './AvancarEtapa'

export const ObterNegociacaoInputSchema = z.object({ id: z.uuid() })
export const ObterNegociacaoOutputSchema = z.object({
	id: z.string(),
	clienteId: z.string(),
	unidadeId: z.string(),
	corretorId: z.string(),
	correspondenteId: z.string().nullable(),
	interesseId: z.string(),
	etapa: z.enum(EtapaNegociacao),
	encerradaEm: z.date().nullable(),
	motivoEncerramento: z.string().nullable(),
})

/** A visão integrada da tela 30. */
@injectable()
export class ObterNegociacao extends Handler<
	typeof ObterNegociacaoInputSchema,
	typeof ObterNegociacaoOutputSchema
> {
	readonly name = 'obter_negociacao'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ObterNegociacaoInputSchema
	readonly outputSchema = ObterNegociacaoOutputSchema

	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const negociacao = await carregarNegociacaoNoAlcance(
			this.negociacoes,
			input.id,
			ctx.usuario as AuthenticatedUser,
			ctx.tx,
		)

		return {
			id: negociacao.id.value,
			clienteId: negociacao.clienteId.value,
			unidadeId: negociacao.unidadeId.value,
			corretorId: negociacao.corretorId.value,
			correspondenteId: negociacao.correspondenteId?.value ?? null,
			interesseId: negociacao.interesseId.value,
			etapa: negociacao.etapa,
			encerradaEm: negociacao.encerradaEm,
			motivoEncerramento: negociacao.motivoEncerramento,
		}
	}
}
```

`packages/api/src/negociacao/usecases/ObterMinhaNegociacao.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import type { ApplicationErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterMinhaNegociacaoInputSchema = z.object({})

/**
 * O que o app mostra, e nada além: etapa, unidade, valor e quando mudou pela última vez.
 *
 * Sem correspondente, sem corretor, sem id de interesse. O cliente vê o que veria numa
 * conversa com o corretor — o resto é organização interna da imobiliária.
 */
export const ObterMinhaNegociacaoOutputSchema = z.object({
	id: z.string(),
	etapa: z.enum(EtapaNegociacao),
	unidadeId: z.string(),
	bloco: z.string(),
	numero: z.string(),
	valor: z.string(),
})

@injectable()
export class ObterMinhaNegociacao extends Handler<
	typeof ObterMinhaNegociacaoInputSchema,
	typeof ObterMinhaNegociacaoOutputSchema
> {
	readonly name = 'obter_minha_negociacao'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ObterMinhaNegociacaoInputSchema
	readonly outputSchema = ObterMinhaNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		/** Uma só, e é o índice único parcial de `cliente_id` que garante isso. */
		const negociacao = await this.negociacoes.findAtivaDoCliente(ctx.clienteId, ctx.tx)
		if (!negociacao) {
			throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA')
		}

		const unidade = await this.unidades.findById(negociacao.unidadeId.value, ctx.tx)
		if (!unidade) {
			throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
				unidadeId: negociacao.unidadeId.value,
			})
		}

		return {
			id: negociacao.id.value,
			etapa: negociacao.etapa,
			unidadeId: unidade.id.value,
			bloco: unidade.bloco,
			numero: unidade.numero,
			valor: unidade.valor,
		}
	}
}
```

`packages/api/src/negociacao/usecases/index.ts`:

```ts
export * from './AvancarEtapa'
export * from './IniciarNegociacao'
export * from './ListarNegociacoes'
export * from './ObterMinhaNegociacao'
export * from './ObterNegociacao'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/negociacao/usecases`
Expected: PASS — 8 testes de `IniciarNegociacao`, 8 destes, e o de corrida.

- [ ] **Step 6: Fechar o registry e escrever os handlers**

`packages/api/src/negociacao/registry.ts`, completo:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleNegociacaoRepository,
	MockNegociacaoRepository,
	NegociacaoRepository,
} from './repositories'
import {
	AvancarEtapa,
	IniciarNegociacao,
	ListarNegociacoes,
	ObterMinhaNegociacao,
	ObterNegociacao,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvancarEtapa, instance: AvancarEtapa },
	{ token: IniciarNegociacao, instance: IniciarNegociacao },
	{ token: ListarNegociacoes, instance: ListarNegociacoes },
	{ token: ObterMinhaNegociacao, instance: ObterMinhaNegociacao },
	{ token: ObterNegociacao, instance: ObterNegociacao },
]

/**
 * Só os tokens deste módulo. `InteresseRepository`, `UnidadeRepository` e
 * `EscolherCorrespondente` vêm dos registries de origem — no teste, passando todos ao
 * `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: NegociacaoRepository, instance: MockNegociacaoRepository }, ...usecases],
	integration: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }, ...usecases],
	real: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }, ...usecases],
}
```

`packages/api/src/negociacao/handlers/internal.ts`:

```ts
import { AvancarEtapa, IniciarNegociacao, ListarNegociacoes, ObterNegociacao } from '@negociacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes', IniciarNegociacao, {
		status: 201,
		erros: {
			INTERESSE_NAO_ENCONTRADO: 404,
			INTERESSE_NAO_ESTA_PRONTO: 409,
			UNIDADE_INDISPONIVEL: 409,
			UNIDADE_JA_EM_NEGOCIACAO: 409,
			CLIENTE_JA_NEGOCIA: 409,
		},
	})
	rota.get('/negociacoes', ListarNegociacoes)
	rota.get('/negociacoes/:id', ObterNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	rota.patch('/negociacoes/:id/etapa', AvancarEtapa, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
		},
	})
}
```

`packages/api/src/negociacao/handlers/external.ts`:

```ts
import { ObterMinhaNegociacao } from '@negociacao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rota que o app do cliente chama. Singular: o cliente tem no máximo uma ativa. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/negociacao', ObterMinhaNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
}
```

`packages/api/src/negociacao/handlers/index.ts`:

```ts
export * from './external'
export * from './internal'
```

- [ ] **Step 7: Ligar o módulo na aplicação**

Em `packages/api/src/index.ts`, como foi feito com o interesse: importar os handlers e o `INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY`, chamar `registerAll(container, NEGOCIACAO_REGISTRY.real)` e acrescentar as duas rotas ao `createApp`.

- [ ] **Step 8: Provar o DI e validar tudo**

Run: `cd packages/api && bun run dev`
Expected: sobe sem `TypeInfo not known for "Object"`. Derrube depois de verificar.

Run: `bun run tsc && bun run lint && bun run test` (na raiz)
Expected: PASS nos três.

- [ ] **Step 9: Commit**

```bash
git add packages/api/src/negociacao packages/api/src/index.ts
git commit -m "feat(negociacao): expose the deal routes and move stock by stage"
```

---

### Task 9: O port do correspondente sai da carga zero

**Files:**
- Modify: `packages/api/src/equipe/repositories/DrizzleProcessosDoCorrespondente.ts`
- Create: `packages/api/src/equipe/repositories/DrizzleProcessosDoCorrespondente.test.ts`

**Interfaces:**
- Consumes: tabela `negociacao` (Task 1), `ProcessosDoCorrespondente` e `MovimentoDeProcesso` (já existem).
- Produces: a mesma interface, agora respondendo a verdade — `contarAbertosPorCorrespondente` conta negociações ativas atribuídas; `transferir` move o lote inteiro ou nenhum.

O `ProcessosDoCorrespondente.ts` **não muda**: a assinatura foi desenhada em 09/09 para este momento. O que muda é a implementação que respondia zero, e o comentário dela.

- [ ] **Step 1: Escrever o teste, antes da implementação**

`packages/api/src/equipe/repositories/DrizzleProcessosDoCorrespondente.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { ProcessosDoCorrespondente } from '@equipe/repositories'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CORRETOR_ID,
	semearCliente,
	semearContaDeAcesso,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'

const CORRESPONDENTE_A = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'
const CORRESPONDENTE_B = '7e2d3c4b-5a69-4877-8869-5b4c3d2e1f0a'

describe('DrizzleProcessosDoCorrespondente', () => {
	let testBed: TestBed
	let processos: ProcessosDoCorrespondente
	let negociacoes: NegociacaoRepository
	let interesses: InteresseRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [EQUIPE_REGISTRY, NEGOCIACAO_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		processos = testBed.resolve(ProcessosDoCorrespondente)
		negociacoes = testBed.resolve(NegociacaoRepository)
		interesses = testBed.resolve(InteresseRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()

		for (const [id, nome] of [
			[CORRESPONDENTE_A, 'Correspondente A'],
			[CORRESPONDENTE_B, 'Correspondente B'],
		] as const) {
			await semearContaDeAcesso(id)
			await db.insert(usuario).values({
				id,
				nome,
				email: `${nome.toLowerCase().replace(/ /g, '.')}@dwimoveisjp.com.br`,
				papel: Papel.CORRESPONDENTE,
			})
		}
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Uma negociação de verdade, com o interesse e a unidade que as FKs exigem. */
	const negociacaoDe = async (correspondenteId: string | null, numero: string) => {
		const clienteId = await semearCliente(randomUUID(), gerarCpf())
		const unidadeId = await semearUnidade(randomUUID(), { numero })
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId,
		})
		await negociacoes.save(negociacao)
		return negociacao
	}

	/**
	 * CPFs válidos e distintos, porque `cliente.cpf` é único e o value object valida o dígito
	 * verificador. Os quatro abaixo bastam para os cenários deste arquivo.
	 */
	const CPFS = ['52998224725', '15350946056', '11144477735', '01234567890']
	let usados = 0
	const gerarCpf = () => {
		const cpf = CPFS[usados % CPFS.length] as string
		usados += 1
		return cpf
	}

	it('conta só as negociações ativas de cada correspondente', async () => {
		await negociacaoDe(CORRESPONDENTE_A, '101')
		const encerrada = await negociacaoDe(CORRESPONDENTE_A, '102')
		encerrada.cancelar('cliente desistiu')
		await negociacoes.save(encerrada)
		await negociacaoDe(CORRESPONDENTE_B, '103')

		const carga = await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_A, CORRESPONDENTE_B])

		expect(carga.get(CORRESPONDENTE_A)).toBe(1)
		expect(carga.get(CORRESPONDENTE_B)).toBe(1)
	})

	it('devolve zero para quem não tem nenhuma, e não omite a chave', async () => {
		const carga = await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_A])

		expect(carga.get(CORRESPONDENTE_A)).toBe(0)
	})

	it('transfere o lote e informa de quem era, inclusive das sem dono', async () => {
		const comDono = await negociacaoDe(CORRESPONDENTE_A, '101')
		const semDono = await negociacaoDe(null, '102')

		const movimentos = await processos.transferir(
			[comDono.id.value, semDono.id.value],
			CORRESPONDENTE_B,
		)

		expect(movimentos).toEqual(
			expect.arrayContaining([
				{ processoId: comDono.id.value, origemId: CORRESPONDENTE_A },
				{ processoId: semDono.id.value, origemId: null },
			]),
		)
		expect((await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_B])).get(CORRESPONDENTE_B)).toBe(2)
	})

	/**
	 * A prova que faltava em 09/09: contra o mock, "atômico" era só a ordem em que o `Map`
	 * era escrito. Aqui é o Postgres que garante.
	 */
	it('id inexistente no meio do lote não move nenhuma', async () => {
		const boa = await negociacaoDe(CORRESPONDENTE_A, '101')

		const { error } = await tryCatchAsync(() =>
			processos.transferir([boa.id.value, randomUUID()], CORRESPONDENTE_B),
		)

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		expect((await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_A])).get(CORRESPONDENTE_A)).toBe(1)
		expect((await processos.contarAbertosPorCorrespondente([CORRESPONDENTE_B])).get(CORRESPONDENTE_B)).toBe(0)
	})

	it('negociação encerrada não se redistribui', async () => {
		const encerrada = await negociacaoDe(CORRESPONDENTE_A, '101')
		encerrada.cancelar('cliente desistiu')
		await negociacoes.save(encerrada)

		const { error } = await tryCatchAsync(() =>
			processos.transferir([encerrada.id.value], CORRESPONDENTE_B),
		)

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/equipe/repositories/DrizzleProcessosDoCorrespondente.test.ts`
Expected: FAIL — a contagem devolve zero e `transferir` recusa tudo, que é o que a implementação atual faz de propósito.

- [ ] **Step 3: Reescrever a implementação**

`packages/api/src/equipe/repositories/DrizzleProcessosDoCorrespondente.ts`, por inteiro:

```ts
import type { ApplicationErrors } from '@equipe/errors'
import { db } from '@shared/db/drizzle'
import { negociacao } from '@shared/db/drizzle/schema'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, count, inArray, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type MovimentoDeProcesso, ProcessosDoCorrespondente } from './ProcessosDoCorrespondente'

/**
 * O processo do correspondente, hoje, é a negociação atribuída a ele.
 *
 * Até a sprint passada isto respondia carga zero, porque nenhuma tabela guardava processo.
 * Com `negociacao` existindo, a contagem passa a sair daqui — e continua sendo **contagem
 * derivada**, nunca coluna: contador denormalizado em `usuario` divergiria da fonte no
 * primeiro erro de transação, e a divergência apareceria como distribuição injusta.
 *
 * Quando `ProcessoCaixa` nascer, é este arquivo que troca de tabela. A interface e os
 * usecases seguem iguais — foi para isso que o port existiu antes da tabela.
 */
const TERMINAIS = ['IMOVEL_ENTREGUE', 'CANCELADA'] as const

@injectable()
export class DrizzleProcessosDoCorrespondente extends ProcessosDoCorrespondente {
	async contarAbertosPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>> {
		/** Todo id pedido volta no mapa, com zero quando não tem nenhuma. */
		const carga = new Map(ids.map(id => [id, 0]))
		if (ids.length === 0) return carga

		const conn = tx ?? db
		const linhas = await conn
			.select({ correspondenteId: negociacao.correspondenteId, total: count() })
			.from(negociacao)
			.where(
				and(
					inArray(negociacao.correspondenteId, ids),
					notInArray(negociacao.etapa, [...TERMINAIS]),
				),
			)
			.groupBy(negociacao.correspondenteId)

		for (const linha of linhas) {
			if (linha.correspondenteId) carga.set(linha.correspondenteId, linha.total)
		}

		return carga
	}

	/**
	 * Valida o lote inteiro antes de mover qualquer coisa, e move tudo num `UPDATE` só. Lote
	 * parcial deixaria a carga inconsistente sem como reconstruir quem estava com o quê.
	 */
	async transferir(
		processoIds: string[],
		destinoId: string,
		tx?: Transaction,
	): Promise<MovimentoDeProcesso[]> {
		if (processoIds.length === 0) return []

		const conn = tx ?? db
		const encontradas = await conn
			.select({ id: negociacao.id, correspondenteId: negociacao.correspondenteId })
			.from(negociacao)
			.where(and(inArray(negociacao.id, processoIds), notInArray(negociacao.etapa, [...TERMINAIS])))

		if (encontradas.length !== processoIds.length) {
			const achados = new Set(encontradas.map(linha => linha.id))
			const faltando = processoIds.find(id => !achados.has(id))
			throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO', { processoId: faltando })
		}

		await conn
			.update(negociacao)
			.set({ correspondenteId: destinoId, updatedAt: new Date() })
			.where(inArray(negociacao.id, processoIds))

		return encontradas.map(linha => ({
			processoId: linha.id,
			origemId: linha.correspondenteId,
		}))
	}
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/equipe`
Expected: PASS — os 5 novos e todos os testes de equipe que já existiam. Os do mock não mudam: `MockProcessosDoCorrespondente` continua sendo a fonte dos testes unitários de `RedistribuirProcessos` e `EscolherCorrespondente`.

- [ ] **Step 5: Atualizar o que a spec de 09/09 deixou anotado**

Em `docs/sprint-atual.md`, na seção "O que fica em aberto", marque como resolvidos os dois primeiros itens — a atomicidade do lote agora é provada contra o Postgres, e `ListarEquipe` passa a mostrar carga real. O terceiro item (`AceitarConvite` e a conta órfã) continua aberto.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/equipe docs/sprint-atual.md
git commit -m "feat(equipe): count and move the correspondent load against real deals"
```

---

### Task 10: O correspondente passa a enxergar os clientes dele

**Files:**
- Modify: `packages/api/src/cliente/objects/EscopoDeClientes.ts`
- Modify: `packages/api/src/cliente/repositories/ClienteRepository.ts`, `MockClienteRepository.ts`, `DrizzleClienteRepository.ts`
- Modify: `packages/api/src/cliente/usecases/ObterCliente.ts`
- Modify: `packages/api/src/lead/repositories/MockLeadRepository.ts`, `DrizzleLeadRepository.ts`
- Modify: `packages/api/src/interesse/repositories/MockInteresseRepository.ts`, `DrizzleInteresseRepository.ts`
- Modify: `packages/api/src/cliente/usecases/ObterCliente.test.ts` e `ListarClientes.test.ts`

**Interfaces:**
- Produces: a variante `{ tipo: 'ATRIBUIDOS'; correspondenteId: string }` em `EscopoDeClientes`; `ClienteRepository.findNoEscopo(id, escopo, tx)`.

Esta é a mudança que o comentário em `EscopoDeClientes.ts` prometia: *"é aqui que a mudança entra quando eles nascerem"*.

- [ ] **Step 1: Ampliar o escopo e ver o compilador apontar cada consumidor**

Em `packages/api/src/cliente/objects/EscopoDeClientes.ts`, acrescente a variante e troque o caso do correspondente:

```ts
export type EscopoDeClientes =
	| { tipo: 'TODOS' }
	| { tipo: 'CARTEIRA'; corretorId: string }
	/** O correspondente alcança o cliente **através** da negociação atribuída a ele. */
	| { tipo: 'ATRIBUIDOS'; correspondenteId: string }
	| { tipo: 'NENHUM' }
```

```ts
		case Papel.CORRESPONDENTE:
			return { tipo: 'ATRIBUIDOS', correspondenteId: usuario.id }
```

E em `alcanca`, que responde "esta carteira alcança?":

```ts
		/**
		 * A pergunta desta função é sobre carteira, e o correspondente não alcança por
		 * carteira: quem responde por ele é o repositório, que sabe consultar a negociação.
		 * Responder `true` aqui abriria todo cliente a todo correspondente.
		 */
		case 'ATRIBUIDOS':
			return false
```

- [ ] **Step 2: Rodar o compilador para listar o estrago**

Run: `cd packages/api && bun run tsc`
Expected: FAIL, apontando os `switch` exaustivos que não tratam `ATRIBUIDOS`. Cada erro é um consumidor que precisa decidir o que fazer — é para isso que os `switch` não têm `default`.

- [ ] **Step 3: Ensinar o repositório de clientes a consultar por negociação**

Em `ClienteRepository.ts`, acrescente ao contrato:

```ts
	/**
	 * O cliente daquele id, **se** o escopo alcança. Existe porque o correspondente não
	 * alcança por carteira: a resposta dele depende de uma consulta à negociação, e um
	 * `alcanca()` fora do repositório não teria como fazê-la.
	 *
	 * Mesmo formato do `findById` do `LeadRepository`, que já resolvia assim.
	 */
	abstract findNoEscopo(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente | null>
```

Em `DrizzleClienteRepository.ts`, o `findMany` ganha o caso novo e nasce o `findNoEscopo`:

```ts
	async findMany(escopo: EscopoDeClientes, pagina: Pagina, tx?: Transaction): Promise<Cliente[]> {
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db
		const query = conn
			.select()
			.from(clienteTable)
			.orderBy(desc(clienteTable.createdAt), asc(clienteTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		if (escopo.tipo === 'CARTEIRA') {
			return (await query.where(eq(clienteTable.corretorId, escopo.corretorId))).map(toEntity)
		}

		/**
		 * `IN` sobre as negociações ativas dele, e não `JOIN`: o cliente com duas negociações
		 * ao longo do tempo apareceria duas vezes num join, e a página 2 pularia alguém.
		 */
		if (escopo.tipo === 'ATRIBUIDOS') {
			return (
				await query.where(
					inArray(
						clienteTable.id,
						conn
							.select({ id: negociacao.clienteId })
							.from(negociacao)
							.where(
								and(
									eq(negociacao.correspondenteId, escopo.correspondenteId),
									notInArray(negociacao.etapa, ['IMOVEL_ENTREGUE', 'CANCELADA']),
								),
							),
					),
				)
			).map(toEntity)
		}

		return (await query).map(toEntity)
	}

	async findNoEscopo(id: string, escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente | null> {
		const cliente = await this.findById(id, tx)
		if (!cliente) return null

		switch (escopo.tipo) {
			case 'TODOS':
				return cliente
			case 'CARTEIRA':
				return cliente.corretorId?.value === escopo.corretorId ? cliente : null
			case 'ATRIBUIDOS': {
				const conn = tx ?? db
				const [linha] = await conn
					.select({ id: negociacao.id })
					.from(negociacao)
					.where(
						and(
							eq(negociacao.clienteId, id),
							eq(negociacao.correspondenteId, escopo.correspondenteId),
							notInArray(negociacao.etapa, ['IMOVEL_ENTREGUE', 'CANCELADA']),
						),
					)
					.limit(1)
				return linha ? cliente : null
			}
			case 'NENHUM':
				return null
		}
	}
```

Os imports novos do arquivo: `and`, `inArray`, `notInArray` de `drizzle-orm` e `negociacao` de `@shared/db/drizzle/schema`.

**Este é o único ponto do plano em que o módulo `cliente` referencia a tabela `negociacao`.** É referência ao schema compartilhado, não ao módulo: nenhum import de `@negociacao/*` entra aqui, e a dependência entre módulos continua apontando só num sentido.

Em `MockClienteRepository.ts`, o mock trata `ATRIBUIDOS` como lista vazia e o `findNoEscopo` como `null` — ele não conhece negociação, e não deve conhecer. O comentário diz isso em voz alta:

```ts
	/**
	 * O mock não conhece negociação, então o correspondente não alcança ninguém por aqui.
	 * Quem prova o alcance dele é o teste de integração do `DrizzleClienteRepository` — este
	 * mock existe para os testes de usecase, onde o assunto é permissão, não SQL.
	 */
```

- [ ] **Step 4: Trocar o `alcanca` de `ObterCliente` pelo `findNoEscopo`**

Em `packages/api/src/cliente/usecases/ObterCliente.ts`, no lugar de `findById` + `alcanca`:

```ts
		const cliente = await this.clienteRepository.findNoEscopo(input.id, escopoDe(ctx.usuario!), ctx.tx)

		if (!cliente) {
			throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.id })
		}
```

- [ ] **Step 5: Decidir o caso novo em lead e interesse**

Nos dois repositórios de `lead` e nos dois de `interesse`, `ATRIBUIDOS` responde vazio: o correspondente não trabalha lead nem fila de interesse — ele entra depois que a venda começou. Em cada um, trate o caso explicitamente e escreva o porquê numa linha:

```ts
		/** O correspondente entra depois que a venda começa: fila de interesse não é dele. */
		if (escopo.tipo === 'ATRIBUIDOS') return []
```

- [ ] **Step 6: Escrever os testes do alcance novo**

`ObterCliente.test.ts` já roda em modo `integration`, então o alcance real é provado contra o
Postgres sem inventar nada no mock. Acrescente os dois casos ao arquivo, e **apague o teste
que hoje afirma 403 para o correspondente** — ele descrevia o mundo sem `Negociacao`.

Nos `registries` do `TestBed.create` daquele arquivo, some `INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY`
de `@negociacao/registry` e `INSTANCE_REGISTRY as INTERESSE_REGISTRY` de `@interesse/registry`.

```ts
	const CORRESPONDENTE_ID = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'

	/** O correspondente precisa existir em `usuario`, e a conta em `auth.users` antes dele. */
	const semearCorrespondente = async () => {
		await semearContaDeAcesso(CORRESPONDENTE_ID)
		await db.insert(usuario).values({
			id: CORRESPONDENTE_ID,
			nome: 'Correspondente',
			email: 'correspondente@dwimoveisjp.com.br',
			papel: Papel.CORRESPONDENTE,
		})
	}

	/** Uma negociação ativa daquele cliente, atribuída (ou não) ao correspondente. */
	const negociacaoDoCliente = async (correspondenteId: string | null) => {
		const unidadeId = await semearUnidade('5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92', { numero: '101' })
		const interesses = testBed.resolve<InteresseRepository>(InteresseRepository)
		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacoes = testBed.resolve<NegociacaoRepository>(NegociacaoRepository)
		await negociacoes.save(
			Negociacao.criar({
				clienteId,
				unidadeId,
				corretorId: CORRETOR_ID,
				interesseId: interesse.id.value,
				correspondenteId,
			}),
		)
	}

	it('o correspondente alcança o cliente da negociação atribuída a ele', async () => {
		await semearCorrespondente()
		await negociacaoDoCliente(CORRESPONDENTE_ID)

		const cliente = await obterCliente.execute(
			{ id: clienteId },
			como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID),
		)

		expect(cliente.id).toBe(clienteId)
	})

	it('o correspondente não alcança cliente que não lhe foi atribuído', async () => {
		await semearCorrespondente()
		await negociacaoDoCliente(null)

		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRESPONDENTE, CORRESPONDENTE_ID)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})
```

Imports novos do arquivo: `db` e `usuario` de `@shared/db/drizzle` e `@shared/db/drizzle/schema`,
`Interesse` e `InteresseRepository`, `Negociacao` e `NegociacaoRepository`, e `semearContaDeAcesso`
e `semearUnidade` de `@test/support`.

Em `ListarClientes.test.ts`, o caso do correspondente que hoje espera lista vazia continua
válido **enquanto não houver negociação atribuída** — mantenha-o e deixe uma linha de
comentário dizendo que agora é vazio por não ter atribuição, não por regra de papel.

- [ ] **Step 7: Validar**

Run: `bun run tsc && bun run lint && bun run test` (na raiz)
Expected: PASS. O `tsc` limpo é a prova de que todo consumidor do escopo decidiu o que fazer com o caso novo.

- [ ] **Step 8: Commit**

```bash
git add packages/api/src
git commit -m "feat(cliente): let the correspondent reach the clients assigned to them"
```

---

### Task 11: A entidade `Solicitacao`

**Files:**
- Create: `packages/api/src/solicitacao/enums/index.ts`
- Create: `packages/api/src/solicitacao/errors/index.ts`
- Create: `packages/api/src/solicitacao/entities/Solicitacao.ts`, `Solicitacao.test.ts`, `index.ts`

**Interfaces:**
- Produces: `TipoSolicitacao`, `EstadoSolicitacao`; `Solicitacao.criar({ negociacaoId, tipo, solicitanteId, motivo, unidadeNovaId })`, `Solicitacao.restore(props)`, `aprovar(decisorId)`, `recusar(decisorId, motivo)`, `cancelar(solicitanteId)`, getters `tipo`, `estado`, `motivo`, `unidadeNovaId`, `decisorId`, `motivoDecisao`, `decididaEm`, `estaPendente`.

- [ ] **Step 1: Escrever os enums e os erros**

`packages/api/src/solicitacao/enums/index.ts`:

```ts
export enum TipoSolicitacao {
	TROCA_DE_UNIDADE = 'TROCA_DE_UNIDADE',
	CANCELAMENTO = 'CANCELAMENTO',
}

export enum EstadoSolicitacao {
	PENDENTE = 'PENDENTE',
	APROVADA = 'APROVADA',
	RECUSADA = 'RECUSADA',
	/** Desistência do próprio solicitante, sem passar pelo administrador. */
	CANCELADA = 'CANCELADA',
}

export const ESTADOS_DECIDIDOS: ReadonlySet<EstadoSolicitacao> = new Set([
	EstadoSolicitacao.APROVADA,
	EstadoSolicitacao.RECUSADA,
	EstadoSolicitacao.CANCELADA,
])
```

`packages/api/src/solicitacao/errors/index.ts`:

```ts
export type DomainErrors = 'SOLICITACAO_JA_DECIDIDA' | 'SOLICITACAO_CORROMPIDA' | 'MOTIVO_OBRIGATORIO'

export type ApplicationErrors =
	| 'SOLICITACAO_NAO_ENCONTRADA'
	| 'SOLICITACAO_PENDENTE_EXISTE'
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'NEGOCIACAO_ENCERRADA'
	| 'TROCA_PELA_MESMA_UNIDADE'
	| 'UNIDADE_INDISPONIVEL'
	| 'UNIDADE_JA_EM_NEGOCIACAO'
```

- [ ] **Step 2: Escrever o teste da entidade, antes da entidade**

`packages/api/src/solicitacao/entities/Solicitacao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Solicitacao } from './Solicitacao'

const NEGOCIACAO = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const UNIDADE_NOVA = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const ADMIN = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const troca = () =>
	Solicitacao.criar({
		negociacaoId: NEGOCIACAO,
		tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
		solicitanteId: CORRETOR,
		motivo: 'cliente preferiu o andar mais alto',
		unidadeNovaId: UNIDADE_NOVA,
	})

const cancelamento = () =>
	Solicitacao.criar({
		negociacaoId: NEGOCIACAO,
		tipo: TipoSolicitacao.CANCELAMENTO,
		solicitanteId: CORRETOR,
		motivo: 'cliente perdeu a renda',
		unidadeNovaId: null,
	})

describe('Solicitacao', () => {
	it('nasce PENDENTE e sem decisor', () => {
		const solicitacao = troca()

		expect(solicitacao.estado).toBe(EstadoSolicitacao.PENDENTE)
		expect(solicitacao.estaPendente).toBe(true)
		expect(solicitacao.decisorId).toBeNull()
		expect(solicitacao.decididaEm).toBeNull()
	})

	it('troca exige unidade nova, cancelamento não admite', () => {
		const semUnidade = tryCatch(() =>
			Solicitacao.criar({
				negociacaoId: NEGOCIACAO,
				tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
				solicitanteId: CORRETOR,
				motivo: 'trocar',
				unidadeNovaId: null,
			}),
		)
		expect((semUnidade.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')

		const comUnidade = tryCatch(() =>
			Solicitacao.criar({
				negociacaoId: NEGOCIACAO,
				tipo: TipoSolicitacao.CANCELAMENTO,
				solicitanteId: CORRETOR,
				motivo: 'cancelar',
				unidadeNovaId: UNIDADE_NOVA,
			}),
		)
		expect((comUnidade.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')
	})

	it('abrir exige motivo não vazio', () => {
		const { error } = tryCatch(() =>
			Solicitacao.criar({
				negociacaoId: NEGOCIACAO,
				tipo: TipoSolicitacao.CANCELAMENTO,
				solicitanteId: CORRETOR,
				motivo: '   ',
				unidadeNovaId: null,
			}),
		)

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
	})

	it('aprovar registra quem decidiu e quando', () => {
		const solicitacao = troca()

		solicitacao.aprovar(ADMIN)

		expect(solicitacao.estado).toBe(EstadoSolicitacao.APROVADA)
		expect(solicitacao.decisorId?.value).toBe(ADMIN)
		expect(solicitacao.decididaEm).toBeInstanceOf(Date)
	})

	it('recusar exige motivo da decisão', () => {
		const solicitacao = troca()

		const { error } = tryCatch(() => solicitacao.recusar(ADMIN, ''))
		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')

		solicitacao.recusar(ADMIN, 'a unidade nova é de outro empreendimento')
		expect(solicitacao.motivoDecisao).toBe('a unidade nova é de outro empreendimento')
	})

	it('o solicitante cancela a própria solicitação', () => {
		const solicitacao = cancelamento()

		solicitacao.cancelar(CORRETOR)

		expect(solicitacao.estado).toBe(EstadoSolicitacao.CANCELADA)
		expect(solicitacao.decisorId?.value).toBe(CORRETOR)
	})

	it('decidida não se decide de novo', () => {
		const solicitacao = troca()
		solicitacao.aprovar(ADMIN)

		const deNovo = tryCatch(() => solicitacao.recusar(ADMIN, 'mudei de ideia'))
		expect((deNovo.error as BaseError).code).toBe('SOLICITACAO_JA_DECIDIDA')

		const cancelar = tryCatch(() => solicitacao.cancelar(CORRETOR))
		expect((cancelar.error as BaseError).code).toBe('SOLICITACAO_JA_DECIDIDA')
	})

	it('restore recusa pendente com decisor e decidida sem ele', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			negociacaoId: NEGOCIACAO,
			tipo: TipoSolicitacao.CANCELAMENTO,
			solicitanteId: CORRETOR,
			motivo: 'cliente perdeu a renda',
			unidadeNovaId: null,
			motivoDecisao: null,
		}

		const pendenteComDecisor = tryCatch(() =>
			Solicitacao.restore({
				...base,
				estado: EstadoSolicitacao.PENDENTE,
				decisorId: ADMIN,
				decididaEm: new Date(),
			}),
		)
		expect((pendenteComDecisor.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')

		const decididaSemDecisor = tryCatch(() =>
			Solicitacao.restore({
				...base,
				estado: EstadoSolicitacao.APROVADA,
				decisorId: null,
				decididaEm: null,
			}),
		)
		expect((decididaSemDecisor.error as BaseError).code).toBe('SOLICITACAO_CORROMPIDA')
	})
})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd packages/api && bun test src/solicitacao/entities`
Expected: FAIL — `Cannot find module './Solicitacao'`.

- [ ] **Step 4: Escrever a entidade**

`packages/api/src/solicitacao/entities/Solicitacao.ts`:

```ts
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { DomainErrors } from '@solicitacao/errors'
import { ESTADOS_DECIDIDOS, EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'

export interface SolicitacaoProps {
	id: string
	negociacaoId: string
	tipo: TipoSolicitacao
	solicitanteId: string
	motivo: string
	estado: EstadoSolicitacao
	unidadeNovaId: string | null
	decisorId: string | null
	motivoDecisao: string | null
	decididaEm: Date | null
}

export type NovaSolicitacao = Pick<
	SolicitacaoProps,
	'negociacaoId' | 'tipo' | 'solicitanteId' | 'motivo' | 'unidadeNovaId'
>

/**
 * O que o corretor pede e o administrador decide.
 *
 * A entidade guarda a decisão; mover unidade e encerrar negociação é trabalho do usecase, na
 * mesma transação — são outros agregados.
 */
export class Solicitacao extends AggregateRoot {
	private constructor(
		id: Id,
		readonly negociacaoId: Id,
		readonly tipo: TipoSolicitacao,
		readonly solicitanteId: Id,
		readonly motivo: string,
		readonly unidadeNovaId: Id | null,
		private estadoAtual: EstadoSolicitacao,
		private decisor: Id | null,
		private motivoDaDecisao: string | null,
		private decidida: Date | null,
	) {
		super(id)
	}

	static criar(props: NovaSolicitacao): Solicitacao {
		if (props.motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO', { tipo: props.tipo })
		}

		return Solicitacao.restore({
			...props,
			id: new Id().value,
			estado: EstadoSolicitacao.PENDENTE,
			decisorId: null,
			motivoDecisao: null,
			decididaEm: null,
		})
	}

	/**
	 * Ressuscita do banco revalidando o que `criar` e as decisões garantem. `criar` passa por
	 * aqui de propósito: a forma válida é uma só, e duplicá-la deixaria os dois caminhos
	 * divergirem na primeira mudança.
	 */
	static restore(props: SolicitacaoProps): Solicitacao {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('SOLICITACAO_CORROMPIDA', { id: props.id, motivo, valor })
		}

		if (!Object.values(TipoSolicitacao).includes(props.tipo)) {
			corromper('tipo desconhecido', props.tipo)
		}
		if (!Object.values(EstadoSolicitacao).includes(props.estado)) {
			corromper('estado desconhecido', props.estado)
		}

		/** A unidade nova é o que a troca pede; no cancelamento ela não significaria nada. */
		const ehTroca = props.tipo === TipoSolicitacao.TROCA_DE_UNIDADE
		if (ehTroca && props.unidadeNovaId === null) {
			corromper('troca exige unidade nova', props.unidadeNovaId)
		}
		if (!ehTroca && props.unidadeNovaId !== null) {
			corromper(`${props.tipo} não admite unidade nova`, props.unidadeNovaId)
		}

		const decidida = ESTADOS_DECIDIDOS.has(props.estado)
		if (decidida && (props.decisorId === null || props.decididaEm === null)) {
			corromper('solicitação decidida exige decisor e data', props.estado)
		}
		if (!decidida && (props.decisorId !== null || props.decididaEm !== null)) {
			corromper('solicitação pendente não tem decisor nem data', props.estado)
		}

		if (props.estado === EstadoSolicitacao.RECUSADA) {
			const temMotivo = props.motivoDecisao !== null && props.motivoDecisao.trim() !== ''
			if (!temMotivo) corromper('recusa exige motivo', props.motivoDecisao)
		}

		return new Solicitacao(
			new Id(props.id),
			new Id(props.negociacaoId),
			props.tipo,
			new Id(props.solicitanteId),
			props.motivo,
			props.unidadeNovaId ? new Id(props.unidadeNovaId) : null,
			props.estado,
			props.decisorId ? new Id(props.decisorId) : null,
			props.motivoDecisao,
			props.decididaEm,
		)
	}

	get estado(): EstadoSolicitacao {
		return this.estadoAtual
	}

	get decisorId(): Id | null {
		return this.decisor
	}

	get motivoDecisao(): string | null {
		return this.motivoDaDecisao
	}

	get decididaEm(): Date | null {
		return this.decidida
	}

	get estaPendente(): boolean {
		return this.estadoAtual === EstadoSolicitacao.PENDENTE
	}

	aprovar(decisorId: string): void {
		this.decidir(EstadoSolicitacao.APROVADA, decisorId, null)
	}

	recusar(decisorId: string, motivo: string): void {
		this.exigirPendente()
		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO', { solicitacaoId: this.id.value })
		}
		this.decidir(EstadoSolicitacao.RECUSADA, decisorId, motivo)
	}

	/** A saída do próprio solicitante, sem passar pelo administrador. */
	cancelar(solicitanteId: string): void {
		this.decidir(EstadoSolicitacao.CANCELADA, solicitanteId, null)
	}

	private decidir(estado: EstadoSolicitacao, quem: string, motivo: string | null): void {
		this.exigirPendente()
		this.estadoAtual = estado
		this.decisor = new Id(quem)
		this.motivoDaDecisao = motivo
		this.decidida = new Date()
	}

	private exigirPendente(): void {
		if (!this.estaPendente) {
			throw new BaseError<DomainErrors>('SOLICITACAO_JA_DECIDIDA', {
				id: this.id.value,
				estado: this.estadoAtual,
			})
		}
	}
}
```

`packages/api/src/solicitacao/entities/index.ts`:

```ts
export * from './Solicitacao'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/solicitacao/entities`
Expected: PASS — 9 testes.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/solicitacao
git commit -m "feat(solicitacao): model swap and cancellation requests"
```

---

### Task 12: O repositório da solicitação

**Files:**
- Create: `packages/api/src/solicitacao/repositories/SolicitacaoRepository.ts`, `MockSolicitacaoRepository.ts`, `DrizzleSolicitacaoRepository.ts`, `SolicitacaoRepository.test.ts`, `index.ts`
- Create: `packages/api/src/solicitacao/registry.ts`

**Interfaces:**
- Produces: `FiltroSolicitacao` (`{ solicitanteId?, estado? }`); `SolicitacaoRepository` com `findById`, `findPendenteDaNegociacao`, `findMany`, `save`; mock e Drizzle; `INSTANCE_REGISTRY` do módulo.

- [ ] **Step 1: Escrever o contrato**

`packages/api/src/solicitacao/repositories/SolicitacaoRepository.ts`:

```ts
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Solicitacao } from '@solicitacao/entities'
import type { EstadoSolicitacao } from '@solicitacao/enums'

export interface FiltroSolicitacao {
	/** A fila do corretor: só o que ele pediu. Ausente significa "de todo mundo". */
	solicitanteId?: string
	estado?: EstadoSolicitacao
}

export abstract class SolicitacaoRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Solicitacao | null>

	/** Uma por negociação, e é o índice único parcial que garante. */
	abstract findPendenteDaNegociacao(negociacaoId: string, tx?: Transaction): Promise<Solicitacao | null>

	abstract findMany(filtro: FiltroSolicitacao, pagina: Pagina, tx?: Transaction): Promise<Solicitacao[]>

	abstract save(solicitacao: Solicitacao, tx?: Transaction): Promise<void>
}
```

- [ ] **Step 2: Escrever o mock**

`packages/api/src/solicitacao/repositories/MockSolicitacaoRepository.ts`:

```ts
import type { Pagina } from '@shared/objects'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao } from '@solicitacao/enums'
import { injectable } from 'tsyringe-neo'
import { type FiltroSolicitacao, SolicitacaoRepository } from './SolicitacaoRepository'

/** Copia na escrita e na leitura, pelo caminho do `restore`. Ver a nota no mock do interesse. */
const copiar = (solicitacao: Solicitacao): Solicitacao =>
	Solicitacao.restore({
		id: solicitacao.id.value,
		negociacaoId: solicitacao.negociacaoId.value,
		tipo: solicitacao.tipo,
		solicitanteId: solicitacao.solicitanteId.value,
		motivo: solicitacao.motivo,
		estado: solicitacao.estado,
		unidadeNovaId: solicitacao.unidadeNovaId?.value ?? null,
		decisorId: solicitacao.decisorId?.value ?? null,
		motivoDecisao: solicitacao.motivoDecisao,
		decididaEm: solicitacao.decididaEm,
	})

@injectable()
export class MockSolicitacaoRepository extends SolicitacaoRepository {
	private readonly registros = new Map<string, Solicitacao>()

	async findById(id: string): Promise<Solicitacao | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async findPendenteDaNegociacao(negociacaoId: string): Promise<Solicitacao | null> {
		const achada = [...this.registros.values()].find(
			solicitacao =>
				solicitacao.negociacaoId.value === negociacaoId &&
				solicitacao.estado === EstadoSolicitacao.PENDENTE,
		)
		return achada ? copiar(achada) : null
	}

	async findMany(filtro: FiltroSolicitacao, pagina: Pagina): Promise<Solicitacao[]> {
		const todas = [...this.registros.values()].filter(solicitacao => {
			if (filtro.solicitanteId && solicitacao.solicitanteId.value !== filtro.solicitanteId) return false
			if (filtro.estado && solicitacao.estado !== filtro.estado) return false
			return true
		})

		return todas.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	async save(solicitacao: Solicitacao): Promise<void> {
		this.registros.set(solicitacao.id.value, copiar(solicitacao))
	}
}
```

- [ ] **Step 3: Escrever a implementação Drizzle**

`packages/api/src/solicitacao/repositories/DrizzleSolicitacaoRepository.ts`:

```ts
import { db } from '@shared/db/drizzle'
import { solicitacao as solicitacaoTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { and, asc, desc, eq, type SQL } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type FiltroSolicitacao, SolicitacaoRepository } from './SolicitacaoRepository'

type Row = typeof solicitacaoTable.$inferSelect

const toEntity = (row: Row): Solicitacao =>
	Solicitacao.restore({
		id: row.id,
		negociacaoId: row.negociacaoId,
		tipo: row.tipo as TipoSolicitacao,
		solicitanteId: row.solicitanteId,
		motivo: row.motivo,
		estado: row.estado as EstadoSolicitacao,
		unidadeNovaId: row.unidadeNovaId,
		decisorId: row.decisorId,
		motivoDecisao: row.motivoDecisao,
		decididaEm: row.decididaEm,
	})

@injectable()
export class DrizzleSolicitacaoRepository extends SolicitacaoRepository {
	async findById(id: string, tx?: Transaction): Promise<Solicitacao | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(solicitacaoTable).where(eq(solicitacaoTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findPendenteDaNegociacao(negociacaoId: string, tx?: Transaction): Promise<Solicitacao | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(solicitacaoTable)
			.where(
				and(
					eq(solicitacaoTable.negociacaoId, negociacaoId),
					eq(solicitacaoTable.estado, EstadoSolicitacao.PENDENTE),
				),
			)
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findMany(filtro: FiltroSolicitacao, pagina: Pagina, tx?: Transaction): Promise<Solicitacao[]> {
		const conn = tx ?? db
		const condicoes: SQL[] = []
		if (filtro.solicitanteId) condicoes.push(eq(solicitacaoTable.solicitanteId, filtro.solicitanteId))
		if (filtro.estado) condicoes.push(eq(solicitacaoTable.estado, filtro.estado))

		const query = conn
			.select()
			.from(solicitacaoTable)
			.orderBy(desc(solicitacaoTable.createdAt), asc(solicitacaoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		const rows = condicoes.length > 0 ? await query.where(and(...condicoes)) : await query
		return rows.map(toEntity)
	}

	/**
	 * Conflita no `id`: a solicitação é criada uma vez e depois só é decidida. As duas
	 * unicidades que importam — uma pendente por negociação, uma por unidade nova — são dos
	 * índices parciais, e a violação sobe para o usecase traduzir.
	 */
	async save(entity: Solicitacao, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			decisorId: entity.decisorId?.value ?? null,
			motivoDecisao: entity.motivoDecisao,
			decididaEm: entity.decididaEm,
			updatedAt: new Date(),
		}

		await conn
			.insert(solicitacaoTable)
			.values({
				id: entity.id.value,
				negociacaoId: entity.negociacaoId.value,
				tipo: entity.tipo,
				solicitanteId: entity.solicitanteId.value,
				motivo: entity.motivo,
				unidadeNovaId: entity.unidadeNovaId?.value ?? null,
				...valores,
			})
			.onConflictDoUpdate({ target: solicitacaoTable.id, set: valores })
	}
}
```

`packages/api/src/solicitacao/repositories/index.ts`:

```ts
export * from './DrizzleSolicitacaoRepository'
export * from './MockSolicitacaoRepository'
export * from './SolicitacaoRepository'
```

`packages/api/src/solicitacao/registry.ts` — repositórios agora, usecases na Task 13:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSolicitacaoRepository,
	MockSolicitacaoRepository,
	SolicitacaoRepository,
} from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SolicitacaoRepository, instance: MockSolicitacaoRepository }],
	integration: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }],
	real: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }],
}
```

- [ ] **Step 4: Escrever o teste do contrato, em modo integration**

`packages/api/src/solicitacao/repositories/SolicitacaoRepository.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { PAGINA_INTEIRA } from '@test/support'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	OUTRO_CORRETOR,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY } from '@solicitacao/registry'
import { SolicitacaoRepository } from './SolicitacaoRepository'

const UNIDADE_A = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const UNIDADE_B = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'

describe('SolicitacaoRepository', () => {
	let testBed: TestBed
	let repository: SolicitacaoRepository
	let negociacaoId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, NEGOCIACAO_REGISTRY, INTERESSE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(SolicitacaoRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE_A, { numero: '101' })
		await semearUnidade(UNIDADE_B, { numero: '102' })

		const interesses = testBed.resolve<InteresseRepository>(InteresseRepository)
		const interesse = Interesse.criar({
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
		})
		await interesses.save(interesse)

		const negociacoes = testBed.resolve<NegociacaoRepository>(NegociacaoRepository)
		const negociacao = Negociacao.criar({
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const troca = (solicitanteId = CORRETOR_ID) =>
		Solicitacao.criar({
			negociacaoId,
			tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
			solicitanteId,
			motivo: 'cliente preferiu o andar mais alto',
			unidadeNovaId: UNIDADE_B,
		})

	it('grava e lê pelo id', async () => {
		const solicitacao = troca()
		await repository.save(solicitacao)

		expect((await repository.findById(solicitacao.id.value))?.unidadeNovaId?.value).toBe(UNIDADE_B)
	})

	it('acha a pendente da negociação, e some quando decidida', async () => {
		const solicitacao = troca()
		await repository.save(solicitacao)

		expect((await repository.findPendenteDaNegociacao(negociacaoId))?.id.value).toBe(solicitacao.id.value)

		solicitacao.aprovar(CORRETOR_ID)
		await repository.save(solicitacao)

		expect(await repository.findPendenteDaNegociacao(negociacaoId)).toBeNull()
	})

	it('a decisão sobrevive à regravação', async () => {
		const solicitacao = troca()
		await repository.save(solicitacao)
		solicitacao.recusar(CORRETOR_ID, 'a unidade nova é de outro empreendimento')
		await repository.save(solicitacao)

		const lida = await repository.findById(solicitacao.id.value)
		expect(lida?.estado).toBe(EstadoSolicitacao.RECUSADA)
		expect(lida?.motivoDecisao).toBe('a unidade nova é de outro empreendimento')
	})

	it('filtra por solicitante e por estado', async () => {
		const minha = troca()
		await repository.save(minha)

		expect(await repository.findMany({ solicitanteId: CORRETOR_ID }, PAGINA_INTEIRA)).toHaveLength(1)
		expect(await repository.findMany({ solicitanteId: OUTRO_CORRETOR }, PAGINA_INTEIRA)).toHaveLength(0)
		expect(
			await repository.findMany({ estado: EstadoSolicitacao.PENDENTE }, PAGINA_INTEIRA),
		).toHaveLength(1)
		expect(
			await repository.findMany({ estado: EstadoSolicitacao.APROVADA }, PAGINA_INTEIRA),
		).toHaveLength(0)
	})
})
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/solicitacao`
Expected: PASS — 9 da entidade e 4 do repositório.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/solicitacao
git commit -m "feat(solicitacao): persist requests and their decisions"
```

---

### Task 13: Abrir, decidir, e a fila do administrador

**Files:**
- Create: `packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts`, `AprovarSolicitacao.ts`, `RecusarSolicitacao.ts`, `CancelarSolicitacao.ts`, `ListarSolicitacoes.ts`, `SolicitacaoUsecases.test.ts`, `AbrirSolicitacao.corrida.test.ts`, `index.ts`
- Create: `packages/api/src/solicitacao/handlers/internal.ts`, `index.ts`
- Modify: `packages/api/src/solicitacao/registry.ts`, `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `SolicitacaoRepository` (Task 12), `NegociacaoRepository` e `carregarNegociacaoNoAlcance` (Task 8), `UnidadeRepository` e `moverUnidade`.
- Produces: os cinco usecases e as rotas `POST /negociacoes/:negociacaoId/solicitacoes`, `GET /solicitacoes`, `POST /solicitacoes/:id/aprovar`, `/recusar`, `/cancelar`.

- [ ] **Step 1: Escrever o teste dos cinco, antes deles**

`packages/api/src/solicitacao/usecases/SolicitacaoUsecases.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const ADMIN = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

describe('solicitacao · usecases', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let negociacaoId: string
	let unidadeAtual: string
	let unidadeNova: string

	const criarUnidade = async (numero: string) => {
		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		return unidade
	}

	beforeEach(async () => {
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()

		const atual = await criarUnidade('101')
		atual.entrarEmNegociacao()
		await unidades.save(atual)
		unidadeAtual = atual.id.value

		unidadeNova = (await criarUnidade('102')).id.value

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: unidadeAtual,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const abrir = (ctx = corretor, unidadeNovaId: string | null = unidadeNova) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, unidades).execute(
			{
				negociacaoId,
				tipo: unidadeNovaId ? TipoSolicitacao.TROCA_DE_UNIDADE : TipoSolicitacao.CANCELAMENTO,
				motivo: 'cliente preferiu o andar mais alto',
				unidadeNovaId,
			},
			ctx,
		)

	it('a troca pré-bloqueia a unidade nova', async () => {
		await abrir()

		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('o cancelamento não mexe no estoque', async () => {
		await abrir(corretor, null)

		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('não abre duas pendentes na mesma negociação', async () => {
		await abrir()

		const { error } = await tryCatchAsync(() => abrir(corretor, null))

		expect((error as BaseError).code).toBe('SOLICITACAO_PENDENTE_EXISTE')
	})

	it('não troca pela unidade que já é da negociação', async () => {
		const { error } = await tryCatchAsync(() => abrir(corretor, unidadeAtual))

		expect((error as BaseError).code).toBe('TROCA_PELA_MESMA_UNIDADE')
	})

	it('o corretor de outra carteira não abre solicitação alheia', async () => {
		const { error } = await tryCatchAsync(() => abrir(outroCorretor))

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	it('aprovar a troca reaponta a negociação e devolve a antiga ao estoque', async () => {
		const { id } = await abrir()

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades).execute({ id }, admin)

		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeNova)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('aprovar o cancelamento encerra a venda e libera a unidade', async () => {
		const { id } = await abrir(corretor, null)

		await new AprovarSolicitacao(solicitacoes, negociacoes, unidades).execute({ id }, admin)

		const negociacao = await negociacoes.findById(negociacaoId)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('recusar a troca devolve a unidade nova ao estoque', async () => {
		const { id } = await abrir()

		await new RecusarSolicitacao(solicitacoes, unidades).execute(
			{ id, motivo: 'a unidade nova é de outro empreendimento' },
			admin,
		)

		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeAtual)
	})

	it('o solicitante cancela a própria, e a unidade nova volta', async () => {
		const { id } = await abrir()

		await new CancelarSolicitacao(solicitacoes, unidades).execute({ id }, corretor)

		expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.CANCELADA)
		expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('quem não abriu não cancela', async () => {
		const { id } = await abrir()

		const { error } = await tryCatchAsync(() =>
			new CancelarSolicitacao(solicitacoes, unidades).execute({ id }, outroCorretor),
		)

		expect((error as BaseError).code).toBe('SOLICITACAO_NAO_ENCONTRADA')
	})

	it('o corretor não decide, e o administrador não abre', async () => {
		const { id } = await abrir()

		const decidindo = await tryCatchAsync(() =>
			new AprovarSolicitacao(solicitacoes, negociacoes, unidades).execute({ id }, corretor),
		)
		expect((decidindo.error as BaseError).code).toBe('NAO_AUTORIZADO')

		const abrindo = await tryCatchAsync(() => abrir(admin, null))
		expect((abrindo.error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('a fila do administrador traz as pendentes; a do corretor, as dele', async () => {
		await abrir()

		const doAdmin = await new ListarSolicitacoes(solicitacoes).execute(
			{ estado: EstadoSolicitacao.PENDENTE },
			admin,
		)
		expect(doAdmin.solicitacoes).toHaveLength(1)

		const doOutro = await new ListarSolicitacoes(solicitacoes).execute({}, outroCorretor)
		expect(doOutro.solicitacoes).toHaveLength(0)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/solicitacao/usecases`
Expected: FAIL — os cinco nomes não existem em `./index`.

- [ ] **Step 3: Escrever `AbrirSolicitacao`**

`packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts`:

```ts
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { Solicitacao } from '@solicitacao/entities'
import { TipoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AbrirSolicitacaoInputSchema = z.object({
	negociacaoId: z.uuid(),
	tipo: z.enum(TipoSolicitacao),
	motivo: z.string().min(1).max(500),
	unidadeNovaId: z.uuid().nullish(),
})

export const AbrirSolicitacaoOutputSchema = z.object({ id: z.string() })

/**
 * O pedido do corretor, das telas 32 e 33.
 *
 * **A troca pré-bloqueia a unidade nova**, decidido em 10/09: ao abrir, ela entra em
 * `EM_NEGOCIACAO`, e por isso aprovar depois nunca falha por estoque. O custo é duas
 * unidades presas enquanto o administrador não decide — o índice único parcial de
 * `negociacao_id` impede empilhar pedidos, o de `unidade_nova_id` impede dois corretores
 * pré-bloquearem a mesma unidade, e `CancelarSolicitacao` é a saída sem passar pelo admin.
 */
@injectable()
export class AbrirSolicitacao extends Handler<
	typeof AbrirSolicitacaoInputSchema,
	typeof AbrirSolicitacaoOutputSchema
> {
	readonly name = 'abrir_solicitacao'
	/** Quem pede é quem conduz a venda. O administrador decide, e decidir é outro usecase. */
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AbrirSolicitacaoInputSchema
	readonly outputSchema = AbrirSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.negociacaoId,
				usuario,
				transaction,
			)

			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}

			/**
			 * A consulta resolve o caso comum com a mensagem certa; o `catch` lá embaixo é quem
			 * decide a corrida. Mesmo par consulta-e-índice do `IniciarJornada` — e é ele que
			 * faz este caminho funcionar contra o mock, que não tem índice nenhum.
			 */
			if (await this.solicitacoes.findPendenteDaNegociacao(negociacao.id.value, transaction)) {
				throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
			}

			const ehTroca = input.tipo === TipoSolicitacao.TROCA_DE_UNIDADE
			const unidadeNovaId = ehTroca ? (input.unidadeNovaId ?? null) : null

			if (ehTroca) {
				if (!unidadeNovaId) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
						motivo: 'troca sem unidade nova',
					})
				}
				if (unidadeNovaId === negociacao.unidadeId.value) {
					throw new BaseError<ApplicationErrors>('TROCA_PELA_MESMA_UNIDADE', { unidadeNovaId })
				}

				const nova = await this.unidades.findById(unidadeNovaId, transaction)
				if (!nova || nova.estado !== EstadoUnidade.DISPONIVEL) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: unidadeNovaId })
				}

				await moverUnidade(
					this.unidades,
					nova,
					u => u.entrarEmNegociacao(),
					{ usuarioId: usuario.id, motivo: 'troca solicitada' },
					transaction,
				)
			}

			const solicitacao = Solicitacao.criar({
				negociacaoId: negociacao.id.value,
				tipo: input.tipo,
				solicitanteId: usuario.id,
				motivo: input.motivo,
				unidadeNovaId,
			})

			try {
				await this.solicitacoes.save(solicitacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA)) {
					throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
				}
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA)) {
					throw new BaseError<ApplicationErrors>('UNIDADE_JA_EM_NEGOCIACAO', { unidadeNovaId })
				}
				throw erro
			}

			return { id: solicitacao.id.value }
		})
	}
}
```

- [ ] **Step 4: Escrever as três decisões e a fila**

`packages/api/src/solicitacao/usecases/AprovarSolicitacao.ts` — carrega, devolve unidade e
decide, e exporta as duas funções que os outros dois reusam:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DecidirInputSchema = z.object({ id: z.uuid() })
export const AprovarSolicitacaoOutputSchema = z.object({
	estado: z.enum(EstadoSolicitacao),
	etapa: z.enum(EtapaNegociacao),
})

/**
 * A solicitação daquele id, ou 404.
 *
 * Não filtra por pendente: quem recusa uma solicitação já decidida precisa ouvir
 * `SOLICITACAO_JA_DECIDIDA`, que a entidade levanta, e não "não encontrada" — são erros
 * diferentes e a tela do administrador diz coisas diferentes para cada um.
 */
export async function carregarSolicitacao(
	solicitacoes: SolicitacaoRepository,
	id: string,
	tx: Transaction,
): Promise<Solicitacao> {
	const solicitacao = await solicitacoes.findById(id, tx)
	if (!solicitacao) {
		throw new BaseError<ApplicationErrors>('SOLICITACAO_NAO_ENCONTRADA', { id })
	}
	return solicitacao
}

/**
 * Devolve ao estoque a unidade que a troca havia pré-bloqueado.
 *
 * Recusa e cancelamento fazem exatamente isto; aprovar não faz, porque lá a unidade nova é
 * justamente a que fica. Esquecer esta chamada num dos dois caminhos deixaria apartamento
 * preso por uma solicitação já morta — que é o risco assumido ao pré-bloquear.
 */
export async function devolverUnidadeNova(
	unidades: UnidadeRepository,
	solicitacao: Solicitacao,
	usuarioId: string,
	tx: Transaction,
): Promise<void> {
	if (!solicitacao.unidadeNovaId) return

	const nova = await unidades.findById(solicitacao.unidadeNovaId.value, tx)
	if (!nova) return

	await moverUnidade(
		unidades,
		nova,
		u => u.cancelarNegociacao(),
		{ usuarioId, motivo: 'troca não efetivada' },
		tx,
	)
}

/**
 * A decisão das telas 35 e 36.
 *
 * Aprovar a troca não pode falhar por estoque: a unidade nova já está bloqueada desde a
 * abertura. O que acontece aqui é devolver a antiga e reapontar a negociação, na mesma
 * transação — a troca atômica que o backlog de infra exige.
 */
@injectable()
export class AprovarSolicitacao extends Handler<
	typeof DecidirInputSchema,
	typeof AprovarSolicitacaoOutputSchema
> {
	readonly name = 'aprovar_solicitacao'
	/** Decisão comercial, mesmo quando move unidade. O de imóveis cuida do estoque. */
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DecidirInputSchema
	readonly outputSchema = AprovarSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const solicitacao = await carregarSolicitacao(this.solicitacoes, input.id, transaction)

			/**
			 * O administrador geral alcança tudo, então aqui é `findById` e não o alcance por
			 * carteira — a fila desta tela não é de ninguém em particular.
			 */
			const negociacao = await this.negociacoes.findById(solicitacao.negociacaoId.value, transaction)
			if (!negociacao) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA', {
					id: solicitacao.negociacaoId.value,
				})
			}

			/** A decisão primeiro: se já foi decidida, nenhuma unidade se move. */
			solicitacao.aprovar(usuario.id)

			const atual = await this.unidades.findById(negociacao.unidadeId.value, transaction)
			if (!atual) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: negociacao.unidadeId.value,
				})
			}

			if (solicitacao.tipo === TipoSolicitacao.TROCA_DE_UNIDADE) {
				await moverUnidade(
					this.unidades,
					atual,
					u => u.cancelarNegociacao(),
					{ usuarioId: usuario.id, motivo: 'troca aprovada' },
					transaction,
				)
				negociacao.trocarUnidade((solicitacao.unidadeNovaId as { value: string }).value)
			} else {
				/** O motivo do cancelamento é o que o corretor escreveu ao pedir. */
				negociacao.cancelar(solicitacao.motivo)
				await moverUnidade(
					this.unidades,
					atual,
					u => u.cancelarNegociacao(),
					{ usuarioId: usuario.id, motivo: 'cancelamento aprovado' },
					transaction,
				)
			}

			await this.negociacoes.save(negociacao, transaction)
			await this.solicitacoes.save(solicitacao, transaction)

			return { estado: solicitacao.estado, etapa: negociacao.etapa }
		})
	}
}
```

`packages/api/src/solicitacao/usecases/RecusarSolicitacao.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoSolicitacao } from '@solicitacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarSolicitacao, devolverUnidadeNova } from './AprovarSolicitacao'

export const RecusarSolicitacaoInputSchema = z.object({
	id: z.uuid(),
	/** Obrigatório: fila de recusas sem motivo é lista que ninguém explica depois. */
	motivo: z.string().min(1).max(500),
})
export const RecusarSolicitacaoOutputSchema = z.object({ estado: z.enum(EstadoSolicitacao) })

/** A negociação não muda; o que muda é a unidade nova voltar ao estoque. */
@injectable()
export class RecusarSolicitacao extends Handler<
	typeof RecusarSolicitacaoInputSchema,
	typeof RecusarSolicitacaoOutputSchema
> {
	readonly name = 'recusar_solicitacao'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = RecusarSolicitacaoInputSchema
	readonly outputSchema = RecusarSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const solicitacao = await carregarSolicitacao(this.solicitacoes, input.id, transaction)

			solicitacao.recusar(usuario.id, input.motivo)
			await devolverUnidadeNova(this.unidades, solicitacao, usuario.id, transaction)
			await this.solicitacoes.save(solicitacao, transaction)

			return { estado: solicitacao.estado }
		})
	}
}
```

**Atenção ao construtor:** `RecusarSolicitacao` recebe `(solicitacoes, unidades)` — sem
`NegociacaoRepository`, que ele não usa. O teste do Step 1 constrói com três argumentos;
ajuste a chamada lá para dois ao escrever este arquivo, ou o `tsc` reclama.

`packages/api/src/solicitacao/usecases/CancelarSolicitacao.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarSolicitacao, devolverUnidadeNova } from './AprovarSolicitacao'

export const CancelarSolicitacaoInputSchema = z.object({ id: z.uuid() })
export const CancelarSolicitacaoOutputSchema = z.object({ estado: z.enum(EstadoSolicitacao) })

/**
 * A desistência do próprio solicitante, sem passar pelo administrador.
 *
 * É a saída que impede a solicitação esquecida de prender apartamento até alguém notar —
 * enquanto não existir a expiração automática, que depende de `pg_cron`.
 */
@injectable()
export class CancelarSolicitacao extends Handler<
	typeof CancelarSolicitacaoInputSchema,
	typeof CancelarSolicitacaoOutputSchema
> {
	readonly name = 'cancelar_solicitacao'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = CancelarSolicitacaoInputSchema
	readonly outputSchema = CancelarSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const solicitacao = await carregarSolicitacao(this.solicitacoes, input.id, transaction)

			/**
			 * 404, e não 403, pelo mesmo motivo dos outros agregados: 403 confirmaria a
			 * existência daquele id para quem não devia enxergá-lo.
			 */
			if (solicitacao.solicitanteId.value !== usuario.id) {
				throw new BaseError<ApplicationErrors>('SOLICITACAO_NAO_ENCONTRADA', { id: input.id })
			}

			solicitacao.cancelar(usuario.id)
			await devolverUnidadeNova(this.unidades, solicitacao, usuario.id, transaction)
			await this.solicitacoes.save(solicitacao, transaction)

			return { estado: solicitacao.estado }
		})
	}
}
```

`packages/api/src/solicitacao/usecases/ListarSolicitacoes.ts`:

```ts
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarSolicitacoesInputSchema = PaginaSchema.extend({
	estado: z.enum(EstadoSolicitacao).optional(),
})

export const ListarSolicitacoesOutputSchema = z.object({
	solicitacoes: z.array(
		z.object({
			id: z.string(),
			negociacaoId: z.string(),
			tipo: z.enum(TipoSolicitacao),
			estado: z.enum(EstadoSolicitacao),
			motivo: z.string(),
			unidadeNovaId: z.string().nullable(),
			solicitanteId: z.string(),
			decisorId: z.string().nullable(),
			motivoDecisao: z.string().nullable(),
		}),
	),
})

/** A fila da tela 34 para o administrador; para o corretor, o que ele mesmo pediu. */
@injectable()
export class ListarSolicitacoes extends Handler<
	typeof ListarSolicitacoesInputSchema,
	typeof ListarSolicitacoesOutputSchema
> {
	readonly name = 'listar_solicitacoes'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarSolicitacoesInputSchema
	readonly outputSchema = ListarSolicitacoesOutputSchema

	constructor(private readonly solicitacoes: SolicitacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		/**
		 * O `solicitanteId` do corretor vem do contexto, nunca da entrada: aceitar filtro de
		 * solicitante no query string deixaria um corretor ler a fila do outro.
		 */
		const escopo =
			usuario.papel === Papel.ADMIN_GERAL ? {} : { solicitanteId: usuario.id }

		const encontradas = await this.solicitacoes.findMany(
			{ ...escopo, estado: input.estado },
			input,
			ctx.tx,
		)

		return {
			solicitacoes: encontradas.map(solicitacao => ({
				id: solicitacao.id.value,
				negociacaoId: solicitacao.negociacaoId.value,
				tipo: solicitacao.tipo,
				estado: solicitacao.estado,
				motivo: solicitacao.motivo,
				unidadeNovaId: solicitacao.unidadeNovaId?.value ?? null,
				solicitanteId: solicitacao.solicitanteId.value,
				decisorId: solicitacao.decisorId?.value ?? null,
				motivoDecisao: solicitacao.motivoDecisao,
			})),
		}
	}
}
```

`packages/api/src/solicitacao/usecases/index.ts`:

```ts
export * from './AbrirSolicitacao'
export * from './AprovarSolicitacao'
export * from './CancelarSolicitacao'
export * from './ListarSolicitacoes'
export * from './RecusarSolicitacao'
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/solicitacao`
Expected: PASS — 12 destes, mais os 9 da entidade e os 4 do repositório.

- [ ] **Step 6: Escrever o teste de corrida da troca**

Duas negociações diferentes pedindo a **mesma** unidade nova ao mesmo tempo. Contra o mock as
duas passariam: quem arbitra é o índice parcial de `unidade_nova_id`, ou o compare-and-set do
estoque — os dois são desfechos legítimos, e qual chega primeiro depende do Postgres.

`packages/api/src/solicitacao/usecases/AbrirSolicitacao.corrida.test.ts`:

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { EstadoUnidade } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { TipoSolicitacao } from '@solicitacao/enums'
import { INSTANCE_REGISTRY } from '@solicitacao/registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { AbrirSolicitacao } from './AbrirSolicitacao'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('AbrirSolicitacao · corrida', () => {
	let testBed: TestBed
	let usecase: AbrirSolicitacao
	let interesses: InteresseRepository
	let negociacoes: NegociacaoRepository
	let unidades: UnidadeRepository
	let unidadeLivre: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				CLIENTE_REGISTRY,
				EQUIPE_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(AbrirSolicitacao)
		interesses = testBed.resolve(InteresseRepository)
		negociacoes = testBed.resolve(NegociacaoRepository)
		unidades = testBed.resolve(UnidadeRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		unidadeLivre = await semearUnidade(randomUUID(), { numero: '103' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Uma negociação ativa, com a unidade dela já bloqueada, como estaria na vida real. */
	const negociacaoAtiva = async (clienteId: string, numero: string) => {
		const unidadeId = await semearUnidade(randomUUID(), { numero })
		await unidades.updateState(unidadeId, EstadoUnidade.DISPONIVEL, EstadoUnidade.EM_NEGOCIACAO, null)

		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		return negociacao.id.value
	}

	it('duas trocas simultâneas para a mesma unidade nova: uma abre, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeira = await negociacaoAtiva(CLIENTE_ID, '101')
		const segunda = await negociacaoAtiva(outroCliente, '102')

		const pedido = (negociacaoId: string) =>
			usecase.execute(
				{
					negociacaoId,
					tipo: TipoSolicitacao.TROCA_DE_UNIDADE,
					motivo: 'cliente preferiu o andar mais alto',
					unidadeNovaId: unidadeLivre,
				},
				corretor,
			)

		const resultados = await Promise.allSettled([pedido(primeira), pedido(segunda)])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)

		const perdeu = resultados.filter(r => r.status === 'rejected')
		expect(perdeu).toHaveLength(1)

		const codigo = ((perdeu[0] as PromiseRejectedResult).reason as BaseError).code
		expect(['UNIDADE_JA_EM_NEGOCIACAO', 'UNIDADE_INDISPONIVEL']).toContain(codigo)
	})
})
```

Run: `cd packages/api && bun test src/solicitacao/usecases/AbrirSolicitacao.corrida.test.ts`
Expected: PASS. Se as duas abrirem, o índice `solicitacao_unidade_nova_pendente_unica` não
existe — volte à Task 1.

- [ ] **Step 7: Fechar o registry, os handlers e a fiação**

`packages/api/src/solicitacao/registry.ts`, completo:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSolicitacaoRepository,
	MockSolicitacaoRepository,
	SolicitacaoRepository,
} from './repositories'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AbrirSolicitacao, instance: AbrirSolicitacao },
	{ token: AprovarSolicitacao, instance: AprovarSolicitacao },
	{ token: CancelarSolicitacao, instance: CancelarSolicitacao },
	{ token: ListarSolicitacoes, instance: ListarSolicitacoes },
	{ token: RecusarSolicitacao, instance: RecusarSolicitacao },
]

/** Só os tokens deste módulo; negociação e estoque vêm dos registries de origem. */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SolicitacaoRepository, instance: MockSolicitacaoRepository }, ...usecases],
	integration: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }, ...usecases],
	real: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }, ...usecases],
}
```

`packages/api/src/solicitacao/handlers/internal.ts`:

```ts
import type { RouteRegistrar } from '@shared/http/App'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from '@solicitacao/usecases'

/** Rotas que o Hub chama. Não há rota externa: o cliente não pede troca nem cancelamento. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:negociacaoId/solicitacoes', AbrirSolicitacao, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			SOLICITACAO_PENDENTE_EXISTE: 409,
			TROCA_PELA_MESMA_UNIDADE: 409,
			UNIDADE_INDISPONIVEL: 409,
			UNIDADE_JA_EM_NEGOCIACAO: 409,
		},
	})
	rota.get('/solicitacoes', ListarSolicitacoes)
	rota.post('/solicitacoes/:id/aprovar', AprovarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			UNIDADE_INDISPONIVEL: 409,
		},
	})
	rota.post('/solicitacoes/:id/recusar', RecusarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.post('/solicitacoes/:id/cancelar', CancelarSolicitacao, {
		erros: {
			SOLICITACAO_NAO_ENCONTRADA: 404,
			SOLICITACAO_JA_DECIDIDA: 409,
		},
	})
}
```

Em `packages/api/src/index.ts`, importe o handler e o registry do módulo, chame `registerAll(container, SOLICITACAO_REGISTRY.real)` e acrescente a rota ao `createApp`.

- [ ] **Step 8: Provar o DI e validar tudo**

Run: `cd packages/api && bun run dev`
Expected: sobe sem `TypeInfo not known for "Object"`.

Run: `bun run tsc && bun run lint && bun run test` (na raiz)
Expected: PASS nos três.

- [ ] **Step 9: Commit**

```bash
git add packages/api/src/solicitacao packages/api/src/index.ts
git commit -m "feat(solicitacao): open, decide and queue the administrative requests"
```

---

## Fechamento

- [ ] **Passar a suíte inteira, com o Postgres de pé**

Run: `bun run stack:up && bun run tsc && bun run lint && bun run test`
Expected: PASS. Anote o número total de testes — ele entra na descrição da task no ClickUp.

- [ ] **Conferir o que o plano prometeu e o código entregou**

Cinco índices únicos parciais na migration 0009; três testes de corrida em modo `integration` (negociação, troca, e o lote da redistribuição); `ListarEquipe` mostrando carga real; o correspondente alcançando os clientes atribuídos; e nenhuma rota externa além de `POST /interesses` e `GET /negociacao`.

- [ ] **Atualizar a documentação do projeto**

`docs/sprint-atual.md`: mover as tarefas concluídas e registrar o que ficou aberto — `Visita`, `Notificacao`, `EventoAuditoria`, `Documento` e a expiração de solicitação parada por `pg_cron`, tudo já listado na seção "Fora de escopo" da spec.

- [ ] **Abrir o PR**

Da branch `feat/negociacao` para a `main`, com o corpo apontando para a spec e para este plano.
