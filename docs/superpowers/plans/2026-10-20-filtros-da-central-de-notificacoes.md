# Filtros da central de notificações · plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a G02 ganha três seletores (assunto, tipo e quem age) e o "Marcar estas como lidas", para o Gerente separar
o que é ação do corretor do que é ação do correspondente.

**Architecture:** o filtro é do site. Assunto, tipo e quem age se reduzem a um conjunto de tipos (tabelas em
`lib/hub/notificacoes.ts`), e a interseção vai à API no `?tipos=`, que já existe. A API ganha só dois campos
aditivos: `contagem.naoLidasPorTipo`, para os números da aba "Não lidas", e `tipos` no `POST /notificacoes/lidas`.
Não há migration.

**Tech Stack:** Bun + Hono + Drizzle + zod 4 (API); Next 16 + React + `bun test` + Playwright (site).

**Spec:** `docs/superpowers/specs/2026-10-20-filtros-da-central-de-notificacoes-design.md`.

## Antes de começar

- **Frente:** `C:/Users/detup/Desktop/Trabalho/dw-aprova-filtros-notif` (branch `feat/filtros-das-notificacoes`).
  Recursos únicos (`projeto.md` do método): schema **`dw_aprova_filtros_a`** no Railway, já no
  `packages/api/.env.test.local` da frente e migrado; porta de e2e **3150**.
- Testes da API **de dentro de `packages/api`**: o ciclo vermelho/verde de um arquivo é
  `bun --env-file=.env.test.local test <arquivo>`; a bateria é `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <pasta>`.
  Nunca `bun run test` da raiz (o `.env` da raiz é o banco remoto). Onde este plano diz `bun test <arquivo>` na API,
  leia `bun --env-file=.env.test.local test <arquivo>`.
- Testes do site **separados**: `bun test lib/auth lib/hub`, `bun test components`, `bun test app`. Juntos caem em
  falhas conhecidas (`lib/captura.test.ts` trava; `mock.module('next/navigation')` vaza). Onde este plano diz
  `bun test app lib components`, rode os três separados.
- Todo import de token de DI leva o `// biome-ignore lint/style/useImportType` (CLAUDE.md). `biome check --write`
  só nos arquivos tocados.
- Commits em inglês, sem `Co-Authored-By` e sem atribuição a IA.

## Arquivos

| Arquivo | O que muda |
|---|---|
| `packages/api/src/notificacao/repositories/NotificacaoRepository.ts` | `naoLidasPorTipo` na contagem; `marcarTodasLidas` com filtro de tipos |
| `packages/api/src/notificacao/repositories/DrizzleNotificacaoRepository.ts` | as duas consultas |
| `packages/api/src/notificacao/usecases/ListarNotificacoes.ts` | o campo novo no output |
| `packages/api/src/notificacao/usecases/MarcarTodasComoLidas.ts` | `tipos` opcional, `.min(1)` |
| `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts` | os testes |
| `packages/site/lib/hub/notificacoes.ts` | as tabelas (assunto, quem age), a leitura dos filtros, os seletores, o vazio, o caminho |
| `packages/site/lib/hub/notificacoes.test.ts` | os testes das regras |
| `packages/site/components/hub/notificacoes/Notificacoes.tsx` | a barra de seletores, o botão e o vazio |
| `packages/site/components/hub/notificacoes/Notificacoes.stories.tsx` | a story `Filtrada` |
| `packages/site/components/hub/notificacoes/Notificacoes.test.tsx` | os testes da tela |
| `packages/site/components/hub/FiltrosDasListas.test.tsx` | o caso da G02 |
| `packages/site/components/hub/notificacoes/conectadas/NotificacoesConectada.tsx` | URL, interseção, leitura e marcar |
| `packages/site/app/dwhub/(protegido)/notificacoes/page.tsx` | `<Suspense>` |
| `packages/site/e2e/central-de-notificacoes.spec.ts` | o Gerente filtra e marca |
| `docs/superpowers/specs/2026-10-20-filtros-da-central-de-notificacoes-design.md` | a ordem de deploy e o rótulo "Todos os responsáveis" (Task 6) |

---

### Task 1: API · `naoLidasPorTipo` na contagem

**Agente:** `ts-implementador` + overlay `implementador-api.md`
**Modelo:** sonnet (padrão do papel: campo aditivo numa consulta que já existe)
**Portão:** `cd packages/api && bun --env-file=.env.test.local test src/notificacao/usecases/NotificacaoUsecases.test.ts && bun x tsc -p tsconfig.json --noEmit`
**Critérios:** C-4 (teste "conta as não lidas de cada tipo, só as de quem lê", vermelho antes)
**Interfaces:** produz `contagem.naoLidasPorTipo: Partial<Record<TipoNotificacao, number>>` em `GET /notificacoes`
(só tipos com não lida), consumido pela Task 4.

**Files:**
- Modify: `packages/api/src/notificacao/repositories/NotificacaoRepository.ts`
- Modify: `packages/api/src/notificacao/repositories/DrizzleNotificacaoRepository.ts` (método `contar`)
- Modify: `packages/api/src/notificacao/usecases/ListarNotificacoes.ts` (`ListarNotificacoesOutputSchema`)
- Test: `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

Em `NotificacaoUsecases.test.ts`, no primeiro `it` do `describe('ListarNotificacoes')`, troque o `toEqual` da contagem por:

```ts
			expect(saida.contagem).toEqual({
				total: 2,
				naoLidas: 1,
				porTipo: { INTERESSE_NOVO: 1, RETORNO_DA_CAIXA: 1 },
				naoLidasPorTipo: { RETORNO_DA_CAIXA: 1 },
			})
```

E acrescente, ainda dentro do `describe('ListarNotificacoes')`:

```ts
		/** Os seletores da aba "Não lidas" contam as não lidas, e não o total (filtros de 20/10, decisão 5). */
		it('conta as não lidas de cada tipo, só as de quem lê', async () => {
			await semearNotificacao(CORRETOR_ID, { tipo: 'DOCUMENTO_PARA_REVISAR' })
			await semearNotificacao(CORRETOR_ID, { tipo: 'DOCUMENTO_PARA_REVISAR', lida: true })
			await semearNotificacao(CORRETOR_ID, { tipo: 'PROCESSO_PARADO', lida: true })
			await semearNotificacao(ADMIN_ID, { tipo: 'PROCESSO_PARADO' })

			const { contagem } = await bed.resolve<ListarNotificacoes>(ListarNotificacoes).execute({}, corretor)

			expect(contagem.porTipo).toEqual({ DOCUMENTO_PARA_REVISAR: 2, PROCESSO_PARADO: 1 })
			// o tipo sem não lida fica de fora, como no `porTipo` o tipo sem nenhuma
			expect(contagem.naoLidasPorTipo).toEqual({ DOCUMENTO_PARA_REVISAR: 1 })
		})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/notificacao/usecases/NotificacaoUsecases.test.ts`
Expected: FAIL. O `toEqual` não acha `naoLidasPorTipo`, e o `outputSchema` do zod tira a chave.

- [ ] **Step 3: Implementar**

`NotificacaoRepository.ts`, troque a interface `ContagemDeNotificacoes` por:

```ts
/** As abas da `G02`: "Todas 18 · Não lidas 6" e o total por tipo, que o front agrupa. */
export interface ContagemDeNotificacoes {
	total: number
	naoLidas: number
	porTipo: Partial<Record<TipoNotificacao, number>>
	/** As não lidas por tipo, para os seletores da aba "Não lidas" (filtros de 20/10); só os tipos com alguma. */
	naoLidasPorTipo: Partial<Record<TipoNotificacao, number>>
}
```

`DrizzleNotificacaoRepository.ts`, no `contar`, troque o fim por:

```ts
		const contagem: ContagemDeNotificacoes = { total: 0, naoLidas: 0, porTipo: {}, naoLidasPorTipo: {} }
		for (const linha of linhas) {
			contagem.total += linha.total
			contagem.naoLidas += linha.naoLidas
			contagem.porTipo[linha.tipo] = linha.total
			if (linha.naoLidas > 0) contagem.naoLidasPorTipo[linha.tipo] = linha.naoLidas
		}
		return contagem
```

`ListarNotificacoes.ts`, no `contagem` do `ListarNotificacoesOutputSchema`:

```ts
	contagem: z.object({
		total: z.number(),
		naoLidas: z.number(),
		porTipo: z.partialRecord(TipoSchema, z.number()),
		naoLidasPorTipo: z.partialRecord(TipoSchema, z.number()),
	}),
```

- [ ] **Step 4: Rodar e ver passar**

Run (de `packages/api`): `bun test src/notificacao`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/notificacao
git commit -m "feat(api): count unread notifications per type"
```

---

### Task 2: API · "Marcar estas como lidas" com `tipos`

**Agente:** `ts-implementador` + overlay `implementador-api.md`
**Modelo:** sonnet (padrão do papel; a armadilha da lista vazia está escrita no passo)
**Portão:** `cd packages/api && bun --env-file=.env.test.local test src/notificacao/usecases/NotificacaoUsecases.test.ts && bun x tsc -p tsconfig.json --noEmit`, mais a prova vermelha do Step 5 colada no status
**Critérios:** C-2 (teste "recusa tipos vazio e não marca nada", com a prova vermelha do Step 5), C-3 (teste "com
tipos marca só esses tipos, só os próprios, e audita os tipos"; passa pelo `gravar.ts` estrito, então prova também o
`acoes.ts`)
**Interfaces:** produz `POST /notificacoes/lidas` com corpo `{ tipos?: TipoNotificacao[] }` (`.min(1)`), consumido
pela Task 6; `marcarTodasLidas(destinatarioId, { tipos? }, tx?)` no repositório.

**Files:**
- Modify: `packages/api/src/shared/auditoria/acoes.ts` (`DADOS_POR_ACAO.marcar_todas_como_lidas`, linha ~460)
- Modify: `packages/api/src/notificacao/repositories/NotificacaoRepository.ts` (`marcarTodasLidas`)
- Modify: `packages/api/src/notificacao/repositories/DrizzleNotificacaoRepository.ts` (`marcarTodasLidas`)
- Modify: `packages/api/src/notificacao/usecases/MarcarTodasComoLidas.ts`
- Test: `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`

- [ ] **Step 1: Escrever os testes que falham**

Em `NotificacaoUsecases.test.ts`, logo depois do `it('MarcarTodasComoLidas marca só as próprias não lidas ...')`:

```ts
	/** O "Marcar estas como lidas" da G02 com filtro (filtros de 20/10, decisão 6). */
	it('MarcarTodasComoLidas com tipos marca só esses tipos, só os próprios, e audita os tipos', async () => {
		const documento = await semearNotificacao(CORRETOR_ID, { tipo: 'DOCUMENTO_PARA_REVISAR' })
		const parado = await semearNotificacao(CORRETOR_ID, { tipo: 'PROCESSO_PARADO' })
		const lead = await semearNotificacao(CORRETOR_ID, { tipo: 'LEAD_ENVIADO' })
		const doAdmin = await semearNotificacao(ADMIN_ID, { tipo: 'DOCUMENTO_PARA_REVISAR' })

		const saida = await bed
			.resolve<MarcarTodasComoLidas>(MarcarTodasComoLidas)
			.execute({ tipos: ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'] }, corretor)

		expect(saida).toEqual({ quantidade: 2 })
		const linhas = await db.select({ id: notificacao.id, lidaEm: notificacao.lidaEm }).from(notificacao)
		const lida = (id: string) => linhas.find(l => l.id === id)?.lidaEm !== null
		expect([documento, parado, lead, doAdmin].map(lida)).toEqual([true, true, false, false])
		const [evento] = await eventosDe('marcar_todas_como_lidas')
		expect(evento?.dados).toEqual({ quantidade: 2, tipos: ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'] })
	})

	/** `tipos` vazio nunca vira "todas": o filtro sem tipo nenhum não marca nada. */
	it('MarcarTodasComoLidas recusa tipos vazio e não marca nada', async () => {
		const id = await semearNotificacao(CORRETOR_ID)

		const { error } = await tryCatchAsync(() =>
			bed.resolve<MarcarTodasComoLidas>(MarcarTodasComoLidas).execute({ tipos: [] }, corretor),
		)

		expect(error).toBeTruthy()
		const [linha] = await db.select().from(notificacao).where(eq(notificacao.id, id))
		expect(linha?.lidaEm).toBeNull()
	})
```

O `it` que já existe (sem `tipos`) continua igual: ele prova que sem `tipos` a ação ainda marca todas e audita só `{ quantidade }`.

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/notificacao/usecases/NotificacaoUsecases.test.ts`
Expected: FAIL. O `z.object({})` descarta `tipos`, marca as 3 do corretor (`quantidade: 3`), e o vazio passa sem erro.

- [ ] **Step 3: Implementar**

`NotificacaoRepository.ts`: o import já tem `TipoNotificacao`. Troque a assinatura:

```ts
	/**
	 * Devolve quantas estavam não lidas. Com `tipos`, só desses tipos ("Marcar estas como lidas"); `tipos` vazio
	 * não marca nada, nunca todas.
	 */
	abstract marcarTodasLidas(
		destinatarioId: string,
		filtro: { tipos?: readonly TipoNotificacao[] },
		tx?: Transaction,
	): Promise<number>
```

`acoes.ts` (pré-revisão, P1): o `gravar.ts` valida os `dados` de cada ação com `.strict()` contra
`DADOS_POR_ACAO`, e o `Handler.auditar` tipa por ele. Sem isto, o `tsc` recusa a chave `tipos`, e em runtime o
`auditar` lança dentro da transação: todo "Marcar estas como lidas" daria 500 sem marcar nada. Troque a linha
`marcar_todas_como_lidas: z.object({ quantidade: z.number() }),` por:

```ts
	// `tipos`: o "Marcar estas como lidas" da G02 com filtro (filtros de 20/10); o usecase já valida o enum
	marcar_todas_como_lidas: z.object({ quantidade: z.number(), tipos: z.array(z.string()).min(1).optional() }),
```

(`z.string()` e não o enum: o `acoes.ts` só importa o zod, e o enum já é cobrado no `inputSchema` do usecase.)

`DrizzleNotificacaoRepository.ts`:

```ts
	async marcarTodasLidas(
		destinatarioId: string,
		filtro: { tipos?: readonly TipoNotificacao[] },
		tx?: Transaction,
	): Promise<number> {
		const condicoes: SQL[] = [eq(notificacao.destinatarioId, destinatarioId), isNull(notificacao.lidaEm)]
		if (filtro.tipos) {
			// a lista vazia não é "sem filtro": o usecase já recusa, e aqui ela não marca nada
			if (filtro.tipos.length === 0) return 0
			condicoes.push(inArray(notificacao.tipo, [...filtro.tipos]))
		}
		const marcadas = await (tx ?? db)
			.update(notificacao)
			.set({ lidaEm: new Date() })
			.where(and(...condicoes))
			.returning({ id: notificacao.id })
		return marcadas.length
	}
```

Acrescente `type TipoNotificacao` ao import (`import type { TipoNotificacao } from '@shared/notificacao'`).

`MarcarTodasComoLidas.ts` inteiro:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NotificacaoRepository } from '@notificacao/repositories'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { TIPOS_NOTIFICACAO } from '@shared/notificacao'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const MarcarTodasComoLidasInputSchema = z.object({
	/**
	 * Só estes tipos: o "Marcar estas como lidas" da G02 com filtro (filtros de 20/10). Vazio é erro, nunca
	 * "todas": é a interseção de filtros que não deixou tipo nenhum.
	 */
	tipos: z.array(z.enum(TIPOS_NOTIFICACAO)).min(1).optional(),
})
export const MarcarTodasComoLidasOutputSchema = z.object({ quantidade: z.number() })

/** O "Marcar todas como lidas" da `G02`: um evento de auditoria por clique, não um por notificação. */
@injectable()
export class MarcarTodasComoLidas extends Handler<
	typeof MarcarTodasComoLidasInputSchema,
	typeof MarcarTodasComoLidasOutputSchema
> {
	readonly name = 'marcar_todas_como_lidas'
	readonly auditoria = 'registra'
	override readonly papeis = PAPEIS_INTERNOS
	readonly inputSchema = MarcarTodasComoLidasInputSchema
	readonly outputSchema = MarcarTodasComoLidasOutputSchema

	constructor(private readonly notificacoes: NotificacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const destinatarioId = ctx.usuario!.id
		return this.withTransaction(ctx, async tx => {
			const quantidade = await this.notificacoes.marcarTodasLidas(destinatarioId, { tipos: input.tipos }, tx)
			await this.auditar(tx, ctx, {
				entidade: 'usuario',
				entidadeId: destinatarioId,
				clienteId: null,
				dados: input.tipos ? { quantidade, tipos: input.tipos } : { quantidade },
			})
			return { quantidade }
		})
	}
}
```

- [ ] **Step 4: Rodar e ver passar, e checar os tipos**

Run (de `packages/api`): `bun test src/notificacao && bun x tsc -p tsconfig.json --noEmit`
Expected: PASS e tsc sem erro. O único chamador de `marcarTodasLidas` é o usecase (inventário de 20/10).

- [ ] **Step 5: Prova vermelha do vazio**

O bug que o teste segura é o padrão do `listar`, que lê a lista vazia como "sem filtro". Troque temporariamente o
bloco `if (filtro.tipos) { ... }` do `marcarTodasLidas` por
`if (filtro.tipos?.length) condicoes.push(inArray(notificacao.tipo, [...filtro.tipos]))` **e** tire o `.min(1)` do
schema. Só apagar a guarda **não** serve de prova: o `inArray` com lista vazia não marca nada, e o teste ficaria
verde. Rode o teste "recusa tipos vazio": ele tem de FALHAR (sem erro, e a notificação lida). Desfaça as duas
mudanças e rode de novo: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/notificacao packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): mark as read only the filtered notification types"
```

---

### Task 3: Site · as tabelas de assunto e quem age

**Agente:** `ts-implementador` + overlay `implementador-tela.md`
**Modelo:** haiku (mecânica: tabelas e funções puras copiadas do plano, com testes prontos)
**Portão:** `cd packages/site && bun test lib/hub/notificacoes.test.ts lib/hub/alertas.test.ts && bun x tsc --noEmit`
**Critérios:** C-10 (teste "todo tipo da API está na central, em exatamente um assunto")
**Interfaces:** produz `TIPOS_DA_CENTRAL`, `TipoDaCentral`, `AssuntoDaCentral`, `ASSUNTOS_DA_CENTRAL`, `QuemAge`,
`QUEM_AGE`, `quemAge(tipo, papel)`, `rotuloDoTipo(tipo, papel)`; consome `ALERTAS` de `lib/hub/alertas.ts`.

**Files:**
- Modify: `packages/site/lib/hub/notificacoes.ts`
- Test: `packages/site/lib/hub/notificacoes.test.ts`

- [ ] **Step 1: Escrever os testes que falham**

No fim de `notificacoes.test.ts` (acrescente `ASSUNTOS_DA_CENTRAL`, `quemAge`, `rotuloDoTipo` e `TIPOS_DA_CENTRAL` ao import de `./notificacoes`):

```ts
/** Filtros de 20/10: o tipo vira assunto e "quem age" no site, e a tabela cobre o enum inteiro da API. */
describe('G02 · assunto e quem age de cada tipo', () => {
	it('todo tipo da API está na central, em exatamente um assunto', () => {
		const fonte = readFileSync(
			join(import.meta.dir, '..', '..', '..', 'api', 'src', 'shared', 'db', 'drizzle', 'schema', 'notificacao.ts'),
			'utf-8',
		)
		const enumDaApi = fonte.slice(fonte.indexOf("pgEnum('tipo_notificacao'"), fonte.indexOf('])'))
		const daApi = [...enumDaApi.matchAll(/^\t'([A-Z_]+)',/gm)].map(m => m[1] as string)
		expect(daApi).toContain('AVISO_LGPD')
		expect([...TIPOS_DA_CENTRAL].sort()).toEqual(daApi.sort())

		const nosAssuntos = Object.values(ASSUNTOS_DA_CENTRAL).flatMap(assunto => assunto.tipos)
		expect([...nosAssuntos].sort()).toEqual([...TIPOS_DA_CENTRAL].sort())
	})

	it('para o Gerente, vale o dono do tipo', () => {
		expect(quemAge('DOCUMENTO_PARA_REVISAR', 'GERENTE')).toBe('CORRESPONDENTE')
		expect(quemAge('PROCESSO_PARADO', 'GERENTE')).toBe('CORRESPONDENTE')
		expect(quemAge('PENDENCIA_DO_CORRESPONDENTE', 'GERENTE')).toBe('CORRETOR')
		expect(quemAge('RETORNO_DA_CAIXA', 'GERENTE')).toBe('CORRETOR')
		expect(quemAge('SOLICITACAO_ADMINISTRATIVA', 'GERENTE')).toBe('GERENTE')
		expect(quemAge('NEGOCIACAO_CANCELADA', 'GERENTE')).toBe('AVISO')
		expect(quemAge('AVISO_LGPD', 'GERENTE')).toBe('AVISO')
	})

	it('para os outros papéis, o aviso é de quem lê, menos o que só informa', () => {
		expect(quemAge('PENDENCIA_DO_CORRESPONDENTE', 'CORRETOR')).toBe('CORRETOR')
		expect(quemAge('CONSULTA_DE_CREDITO', 'CORRESPONDENTE')).toBe('CORRESPONDENTE')
		expect(quemAge('RETORNO_DA_CAIXA', 'FINANCEIRO')).toBe('FINANCEIRO')
		// o "Venda mantida" (task 35) chega ao corretor com o tipo da desistência
		expect(quemAge('DESISTENCIA_AVISADA', 'CORRETOR')).toBe('AVISO')
		expect(quemAge('NEGOCIACAO_CANCELADA', 'CORRETOR')).toBe('AVISO')
	})

	it('o rótulo do tipo é o da G04, com o "Venda mantida" do corretor e o aviso da LGPD', () => {
		expect(rotuloDoTipo('DOCUMENTO_PARA_REVISAR', 'GERENTE')).toBe('Documento para revisar')
		expect(rotuloDoTipo('RETORNO_DA_CAIXA', 'CORRETOR')).toBe('Conformidade')
		expect(rotuloDoTipo('DESISTENCIA_AVISADA', 'CORRETOR')).toBe('Venda mantida')
		expect(rotuloDoTipo('DESISTENCIA_AVISADA', 'GERENTE')).toBe('Desistência avisada')
		expect(rotuloDoTipo('AVISO_LGPD', 'GERENTE')).toBe('Aviso LGPD')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/site`): `bun test lib/hub/notificacoes.test.ts`
Expected: FAIL com `Export named 'ASSUNTOS_DA_CENTRAL' not found`.

- [ ] **Step 3: Implementar**

Em `lib/hub/notificacoes.ts`, acrescente o import `import { ALERTAS } from './alertas'` e, depois de `destinoDaNotificacao`:

```ts
/**
 * Espelho de `TIPOS_NOTIFICACAO` (api, `shared/db/drizzle/schema/notificacao.ts`). O teste cruza com o enum:
 * tipo novo sem assunto ou sem "quem age" quebra o teste, em vez de sumir do filtro (spec de 20/10).
 */
export const TIPOS_DA_CENTRAL = [
	'DOCUMENTO_PARA_REVISAR',
	'PENDENCIA_DO_CORRESPONDENTE',
	'INTERESSE_NOVO',
	'SOLICITACAO_ADMINISTRATIVA',
	'RETORNO_DA_CAIXA',
	'PROCESSO_PARADO',
	'CLIENTE_SEM_CONTATO',
	'DESISTENCIA_AVISADA',
	'NEGOCIACAO_CANCELADA',
	'AVISO_LGPD',
	'CONSULTA_DE_CREDITO',
	'PROCESSO_ATRIBUIDO',
	'SIMULACAO_PRONTA',
	'LEAD_ENVIADO',
	'FOLLOW_UP',
	'FORMULARIO_LIBERADO',
	'CARTEIRA_RECEBIDA',
] as const
export type TipoDaCentral = (typeof TIPOS_DA_CENTRAL)[number]

export type AssuntoDaCentral = 'documentos' | 'financiamento' | 'clientes' | 'negociacoes' | 'equipe'

/** Os assuntos do seletor, na ordem dele. A API não cria categoria: o site soma os tipos (spec de 21/09). */
export const ASSUNTOS_DA_CENTRAL: Record<AssuntoDaCentral, { rotulo: string; tipos: readonly TipoDaCentral[] }> = {
	documentos: {
		rotulo: 'Documentos',
		tipos: ['DOCUMENTO_PARA_REVISAR', 'PENDENCIA_DO_CORRESPONDENTE', 'FORMULARIO_LIBERADO'],
	},
	financiamento: {
		rotulo: 'Financiamento',
		tipos: ['RETORNO_DA_CAIXA', 'PROCESSO_PARADO', 'PROCESSO_ATRIBUIDO', 'SIMULACAO_PRONTA', 'CONSULTA_DE_CREDITO'],
	},
	clientes: { rotulo: 'Clientes e leads', tipos: ['LEAD_ENVIADO', 'INTERESSE_NOVO', 'CLIENTE_SEM_CONTATO', 'FOLLOW_UP'] },
	negociacoes: { rotulo: 'Negociações', tipos: ['DESISTENCIA_AVISADA', 'NEGOCIACAO_CANCELADA'] },
	equipe: { rotulo: 'Equipe e conformidade', tipos: ['SOLICITACAO_ADMINISTRATIVA', 'CARTEIRA_RECEBIDA', 'AVISO_LGPD'] },
}
/** De quem é a próxima ação: "o corretor precisa corrigir", "o correspondente precisa verificar o arquivo". */
export type QuemAge = 'CORRETOR' | 'CORRESPONDENTE' | 'GERENTE' | 'FINANCEIRO' | 'AVISO'

export const QUEM_AGE: Record<QuemAge, { rotulo: string; noVazio: string }> = {
	CORRETOR: { rotulo: 'Corretor', noVazio: 'para o corretor' },
	CORRESPONDENTE: { rotulo: 'Correspondente', noVazio: 'para o correspondente' },
	GERENTE: { rotulo: 'Gerente', noVazio: 'para o Gerente' },
	FINANCEIRO: { rotulo: 'Financeiro', noVazio: 'para o financeiro' },
	AVISO: { rotulo: 'Só aviso', noVazio: 'que seja só aviso' },
}

/**
 * O papel a quem o aviso se destina quando ninguém falta. É a tabela do Gerente, que recebe a sobra de todos
 * (`responsavelOuGerentes`). O `RETORNO_DA_CAIXA` que chega ao Gerente como quem registra o financeiro (task 69)
 * fica com o corretor: é o mesmo tipo, e separar pediria um tipo novo no banco.
 */
const DONO_DO_TIPO: Record<TipoDaCentral, QuemAge> = {
	DOCUMENTO_PARA_REVISAR: 'CORRESPONDENTE',
	PROCESSO_ATRIBUIDO: 'CORRESPONDENTE',
	PROCESSO_PARADO: 'CORRESPONDENTE',
	PENDENCIA_DO_CORRESPONDENTE: 'CORRETOR',
	FORMULARIO_LIBERADO: 'CORRETOR',
	RETORNO_DA_CAIXA: 'CORRETOR',
	SIMULACAO_PRONTA: 'CORRETOR',
	CONSULTA_DE_CREDITO: 'CORRETOR',
	LEAD_ENVIADO: 'CORRETOR',
	INTERESSE_NOVO: 'CORRETOR',
	CLIENTE_SEM_CONTATO: 'CORRETOR',
	FOLLOW_UP: 'CORRETOR',
	CARTEIRA_RECEBIDA: 'CORRETOR',
	SOLICITACAO_ADMINISTRATIVA: 'GERENTE',
	DESISTENCIA_AVISADA: 'GERENTE',
	NEGOCIACAO_CANCELADA: 'AVISO',
	AVISO_LGPD: 'AVISO',
}

/**
 * Quem age no aviso, para quem lê. Fora o Gerente, o aviso é ação de quem o recebeu, menos o que só informa;
 * o `DESISTENCIA_AVISADA` que chega ao corretor é o "Venda mantida" (task 35).
 */
export function quemAge(tipo: TipoDaCentral, papel: Papel): QuemAge {
	const dono = DONO_DO_TIPO[tipo]
	if (dono === 'AVISO') return 'AVISO'
	if (papel === 'GERENTE') return dono
	if (tipo === 'DESISTENCIA_AVISADA') return 'AVISO'
	return papel
}

/** O nome do tipo no seletor: o título da G04 (`ALERTAS`), o "Venda mantida" do corretor e o aviso da LGPD. */
export function rotuloDoTipo(tipo: TipoDaCentral, papel: Papel): string {
	if (tipo === 'AVISO_LGPD') return 'Aviso LGPD'
	if (tipo === 'DESISTENCIA_AVISADA' && papel === 'CORRETOR') return 'Venda mantida'
	return ALERTAS[tipo].titulo
}
```

- [ ] **Step 4: Rodar e ver passar**

Run (de `packages/site`): `bun test lib/hub/notificacoes.test.ts lib/hub/alertas.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/site/lib/hub/notificacoes.ts packages/site/lib/hub/notificacoes.test.ts
git commit -m "feat(site): subject and who-acts tables for the notification center"
```

---

### Task 4: Site · leitura dos filtros, interseção, seletores e vazio

**Agente:** `ts-implementador` + overlay `implementador-tela.md`
**Modelo:** sonnet (padrão do papel: várias regras que se cruzam, com testes prontos)
**Portão:** `cd packages/site && bun test lib/hub/notificacoes.test.ts && bun x tsc --noEmit`
**Critérios:** C-1 (teste "a interseção vazia é lista vazia, e o caminho não leva tipos"), C-5 (teste "com filtro,
as abas contam o filtro"), C-6 ("a opção escolhida fica, mesmo zerada"), C-7 ("com a API de antes do
`naoLidasPorTipo`…"), C-8 (`naoLidasDoFiltro` devolve `null` sem o campo), C-9 (os testes do vazio), C-11 ("valor
desconhecido vale como todos", "o tipo só vale dentro do assunto"), C-14 (`quantosNaAba` com filtro)
**Interfaces:** produz `FiltrosDaCentral`, `SEM_FILTRO`, `lerFiltrosDaCentral`, `filtrandoACentral`,
`tiposDoFiltro`, `caminhoDaCentral(aba, limite, tipos?)`, `quantosNaAba`, `contagemDasAbas`, `naoLidasDoFiltro`,
`ChaveDoFiltro`, `SeletorDaCentral` (com `escolhido`), `seletoresDaCentral`, `vazioDoFiltro`; consome
`comTodos`/`lerFiltro` de `lib/hub/filtrosNaUrl.ts`. Consumidores: Tasks 5 e 6.

**Files:**
- Modify: `packages/site/lib/hub/notificacoes.ts`
- Test: `packages/site/lib/hub/notificacoes.test.ts`

- [ ] **Step 1: Escrever os testes que falham**

Acrescente ao import de `./notificacoes`: `caminhoDaCentral` (já está), `contagemDasAbas`, `type FiltrosDaCentral`, `lerFiltrosDaCentral`,
`naoLidasDoFiltro`, `quantosNaAba`, `SEM_FILTRO`, `seletoresDaCentral`, `tiposDoFiltro`, `vazioDoFiltro`. No fim do arquivo:

```ts
const consulta = (texto: string) => new URLSearchParams(texto)
const contagem = (
	porTipo: Record<string, number>,
	naoLidasPorTipo?: Record<string, number>,
): Parameters<typeof seletoresDaCentral>[0]['contagem'] => ({
	total: Object.values(porTipo).reduce((a, b) => a + b, 0),
	naoLidas: Object.values(naoLidasPorTipo ?? {}).reduce((a, b) => a + b, 0),
	porTipo,
	naoLidasPorTipo,
})

describe('G02 · os filtros na URL', () => {
	it('sem nada, "Não lidas" e sem filtro', () => {
		expect(lerFiltrosDaCentral(consulta(''))).toEqual({ aba: 'nao-lidas', filtros: SEM_FILTRO })
	})

	it('lê aba, assunto, tipo e quem; valor desconhecido vale como todos', () => {
		expect(
			lerFiltrosDaCentral(consulta('aba=todas&assunto=documentos&tipo=DOCUMENTO_PARA_REVISAR&quem=CORRESPONDENTE')),
		).toEqual({
			aba: 'todas',
			filtros: { assunto: 'documentos', tipo: 'DOCUMENTO_PARA_REVISAR', quem: 'CORRESPONDENTE' },
		})
		expect(lerFiltrosDaCentral(consulta('aba=x&assunto=y&quem=z'))).toEqual({ aba: 'nao-lidas', filtros: SEM_FILTRO })
	})

	it('o tipo só vale dentro do assunto escolhido', () => {
		expect(lerFiltrosDaCentral(consulta('tipo=DOCUMENTO_PARA_REVISAR')).filtros.tipo).toBeNull()
		expect(lerFiltrosDaCentral(consulta('assunto=financiamento&tipo=DOCUMENTO_PARA_REVISAR')).filtros.tipo).toBeNull()
	})
})

describe('G02 · a interseção vira ?tipos=', () => {
	it('sem filtro, nenhum tipo: a leitura é a de sempre', () => {
		expect(tiposDoFiltro(SEM_FILTRO, 'GERENTE')).toBeNull()
		expect(caminhoDaCentral('nao-lidas', 50, null)).toBe('/notificacoes?naoLidas=true&limite=50')
	})

	it('assunto e quem age se cruzam', () => {
		const filtros: FiltrosDaCentral = { assunto: 'documentos', tipo: null, quem: 'CORRETOR' }
		expect(tiposDoFiltro(filtros, 'GERENTE')).toEqual(['PENDENCIA_DO_CORRESPONDENTE', 'FORMULARIO_LIBERADO'])
		expect(caminhoDaCentral('todas', 50, tiposDoFiltro(filtros, 'GERENTE'))).toBe(
			'/notificacoes?limite=50&tipos=PENDENCIA_DO_CORRESPONDENTE,FORMULARIO_LIBERADO',
		)
	})

	it('o tipo escolhido manda sozinho no assunto', () => {
		expect(
			tiposDoFiltro({ assunto: 'documentos', tipo: 'DOCUMENTO_PARA_REVISAR', quem: null }, 'GERENTE'),
		).toEqual(['DOCUMENTO_PARA_REVISAR'])
	})

	/** `tipos=` vazio seria a caixa inteira na API: a combinação sem tipo nenhum não leva `tipos`. */
	it('a interseção vazia é lista vazia, e o caminho não leva tipos', () => {
		const vazia = tiposDoFiltro({ assunto: 'documentos', tipo: null, quem: 'GERENTE' }, 'GERENTE')
		expect(vazia).toEqual([])
		expect(caminhoDaCentral('nao-lidas', 50, vazia)).toBe('/notificacoes?naoLidas=true&limite=50')
	})
})

describe('G02 · os seletores', () => {
	const doGerente = contagem(
		{ DOCUMENTO_PARA_REVISAR: 3, PENDENCIA_DO_CORRESPONDENTE: 2, PROCESSO_PARADO: 4 },
		{ DOCUMENTO_PARA_REVISAR: 1, PROCESSO_PARADO: 2 },
	)

	it('em "Todas", o Gerente vê assunto e quem age, com o total; tipo só com assunto', () => {
		const seletores = seletoresDaCentral({ contagem: doGerente, aba: 'todas', filtros: SEM_FILTRO, papel: 'GERENTE' })
		expect(seletores.map(s => s.chave)).toEqual(['assunto', 'quem'])
		expect(seletores[0]?.opcoes).toEqual([
			{ id: '', rotulo: 'Todos os assuntos' },
			{ id: 'documentos', rotulo: 'Documentos · 5' },
			{ id: 'financiamento', rotulo: 'Financiamento · 4' },
		])
		expect(seletores[1]?.opcoes).toEqual([
			{ id: '', rotulo: 'Todos os responsáveis' },
			{ id: 'CORRETOR', rotulo: 'Corretor · 2' },
			{ id: 'CORRESPONDENTE', rotulo: 'Correspondente · 7' },
		])
	})

	/** Em "Não lidas" só o correspondente tem aviso: o "quem age" sobraria com uma opção e some. */
	it('em "Não lidas", os números são as não lidas', () => {
		const seletores = seletoresDaCentral({ contagem: doGerente, aba: 'nao-lidas', filtros: SEM_FILTRO, papel: 'GERENTE' })
		expect(seletores.map(s => s.chave)).toEqual(['assunto'])
		expect(seletores[0]?.opcoes.slice(1)).toEqual([
			{ id: 'documentos', rotulo: 'Documentos · 1' },
			{ id: 'financiamento', rotulo: 'Financiamento · 2' },
		])
	})

	it('com assunto, o seletor de tipo aparece com os tipos dele', () => {
		const filtros: FiltrosDaCentral = { assunto: 'documentos', tipo: null, quem: null }
		const seletores = seletoresDaCentral({ contagem: doGerente, aba: 'todas', filtros, papel: 'GERENTE' })
		const tipo = seletores.find(s => s.chave === 'tipo')
		expect(seletores[0]?.rotulo).toBe('Documentos')
		expect(tipo?.opcoes).toEqual([
			{ id: '', rotulo: 'Todos os tipos' },
			{ id: 'DOCUMENTO_PARA_REVISAR', rotulo: 'Documento para revisar · 3' },
			{ id: 'PENDENCIA_DO_CORRESPONDENTE', rotulo: 'Pendência do correspondente · 2' },
		])
	})

	it('some o seletor que sobraria com uma opção só', () => {
		const doCorretor = contagem({ LEAD_ENVIADO: 2, FOLLOW_UP: 1 }, { LEAD_ENVIADO: 1 })
		expect(seletoresDaCentral({ contagem: doCorretor, aba: 'todas', filtros: SEM_FILTRO, papel: 'CORRETOR' })).toEqual([])
	})

	/** A última não lida marcada zera a opção escolhida: o seletor com filtro valendo fica à vista. */
	it('a opção escolhida fica, mesmo zerada', () => {
		const filtros: FiltrosDaCentral = { assunto: null, tipo: null, quem: 'CORRETOR' }
		const seletores = seletoresDaCentral({ contagem: doGerente, aba: 'nao-lidas', filtros, papel: 'GERENTE' })
		const quem = seletores.find(s => s.chave === 'quem')
		expect(quem?.rotulo).toBe('Corretor')
		expect(quem?.escolhido).toBe('CORRETOR')
		expect(quem?.opcoes.map(o => o.id)).toEqual(['', 'CORRETOR', 'CORRESPONDENTE'])
	})

	it('com a API de antes do `naoLidasPorTipo`, as opções saem sem número na aba "Não lidas"', () => {
		const antiga = contagem({ DOCUMENTO_PARA_REVISAR: 3, PROCESSO_PARADO: 4 })
		const [assunto] = seletoresDaCentral({ contagem: antiga, aba: 'nao-lidas', filtros: SEM_FILTRO, papel: 'GERENTE' })
		expect(assunto?.opcoes[1]).toEqual({ id: 'documentos', rotulo: 'Documentos' })
	})
})

describe('G02 · contagens do filtro', () => {
	const c = contagem({ DOCUMENTO_PARA_REVISAR: 3, PROCESSO_PARADO: 4 }, { DOCUMENTO_PARA_REVISAR: 1 })

	it('quantos há na aba: sem filtro, o da aba; com filtro, a soma dos tipos', () => {
		expect(quantosNaAba(c, 'todas', null)).toBe(7)
		expect(quantosNaAba(c, 'nao-lidas', ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'])).toBe(1)
		expect(quantosNaAba(c, 'todas', ['PROCESSO_PARADO'])).toBe(4)
		// a API de antes: 60 no filtro, 10 não lidas na caixa — o "Ver mais" não anda atrás de 60
		const antiga = { total: 60, naoLidas: 10, porTipo: { PROCESSO_PARADO: 60 } }
		expect(quantosNaAba(antiga, 'nao-lidas', ['PROCESSO_PARADO'])).toBe(10)
	})

	/** C-5: com filtro, as abas contam o que a lista do filtro tem (lista §2, "Contagem que não é a da lista"). */
	it('com filtro, as abas contam o filtro', () => {
		expect(contagemDasAbas(c, null)).toEqual({ total: 7, naoLidas: 1 })
		expect(contagemDasAbas(c, ['PROCESSO_PARADO'])).toEqual({ total: 4, naoLidas: 0 })
		// a API de antes não diz as não lidas por tipo: a aba "Não lidas" fica com o número de antes
		const antiga = { total: 9, naoLidas: 5, porTipo: { PROCESSO_PARADO: 4 } }
		expect(contagemDasAbas(antiga, ['PROCESSO_PARADO'])).toEqual({ total: 4, naoLidas: 5 })
	})

	it('o botão: as não lidas do filtro; `null` com a API antiga, que marcaria todas', () => {
		expect(naoLidasDoFiltro(c, ['DOCUMENTO_PARA_REVISAR', 'PROCESSO_PARADO'])).toBe(1)
		expect(naoLidasDoFiltro(c, [])).toBe(0)
		expect(naoLidasDoFiltro(contagem({ PROCESSO_PARADO: 4 }), ['PROCESSO_PARADO'])).toBeNull()
	})
})

describe('G02 · o vazio diz que foi o filtro', () => {
	it('sem filtro, nada a dizer', () => {
		expect(vazioDoFiltro('nao-lidas', SEM_FILTRO, 'GERENTE')).toBeNull()
	})

	it('assunto, tipo e quem age, em cada aba', () => {
		expect(vazioDoFiltro('nao-lidas', { assunto: 'documentos', tipo: null, quem: 'CORRESPONDENTE' }, 'GERENTE')).toBe(
			'Nenhuma notificação não lida em "Documentos" para o correspondente.',
		)
		expect(
			vazioDoFiltro('todas', { assunto: 'documentos', tipo: 'DOCUMENTO_PARA_REVISAR', quem: null }, 'GERENTE'),
		).toBe('Nenhuma notificação em "Documento para revisar".')
		expect(vazioDoFiltro('todas', { assunto: null, tipo: null, quem: 'AVISO' }, 'GERENTE')).toBe(
			'Nenhuma notificação que seja só aviso.',
		)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/site`): `bun test lib/hub/notificacoes.test.ts`
Expected: FAIL com `Export named 'lerFiltrosDaCentral' not found`.

- [ ] **Step 3: Implementar**

Em `lib/hub/notificacoes.ts`:

1. Import: `import { type ConsultaDaUrl, comTodos, lerFiltro } from './filtrosNaUrl'`.
2. Na interface `LeituraDaCentral`, o `contagem` passa a ser:

```ts
	contagem: {
		total: number
		naoLidas: number
		porTipo: Record<string, number>
		/** Falta na API de antes dos filtros de 20/10: o site novo pode subir antes dela. */
		naoLidasPorTipo?: Record<string, number>
	}
```

3. Troque `caminhoDaCentral` por:

```ts
/**
 * O caminho da leitura. `tipos` é a interseção dos filtros: sem filtro (`null`) ou vazia, a leitura não leva
 * `tipos`, porque `tipos=` vazio seria a caixa inteira na API. A interseção vazia lê só pela contagem, e a tela
 * mostra a lista vazia (filtros de 20/10, decisão 3).
 */
export function caminhoDaCentral(aba: AbaDaCentral, limite: number, tipos: readonly string[] | null = null): string {
	const base =
		aba === 'nao-lidas' ? `/notificacoes?naoLidas=true&limite=${limite}` : `/notificacoes?limite=${limite}`
	return tipos?.length ? `${base}&tipos=${tipos.join(',')}` : base
}
```

4. Acrescente, depois de `rotuloDoTipo`:

```ts
const ORDEM_DOS_ASSUNTOS = Object.keys(ASSUNTOS_DA_CENTRAL) as AssuntoDaCentral[]
const ORDEM_DE_QUEM = Object.keys(QUEM_AGE) as QuemAge[]

export interface FiltrosDaCentral {
	assunto: AssuntoDaCentral | null
	/** Só vale dentro do assunto. */
	tipo: TipoDaCentral | null
	quem: QuemAge | null
}

export const SEM_FILTRO: FiltrosDaCentral = { assunto: null, tipo: null, quem: null }

/** A aba e os filtros da URL (`?aba=todas&assunto=documentos&tipo=...&quem=CORRESPONDENTE`). */
export function lerFiltrosDaCentral(consulta: ConsultaDaUrl): { aba: AbaDaCentral; filtros: FiltrosDaCentral } {
	const assunto = lerFiltro(consulta, 'assunto', ORDEM_DOS_ASSUNTOS)
	const tipo = lerFiltro(consulta, 'tipo', TIPOS_DA_CENTRAL)
	return {
		aba: lerFiltro(consulta, 'aba', ['todas'] as const) ?? 'nao-lidas',
		filtros: {
			assunto,
			tipo: assunto && tipo && ASSUNTOS_DA_CENTRAL[assunto].tipos.includes(tipo) ? tipo : null,
			quem: lerFiltro(consulta, 'quem', ORDEM_DE_QUEM),
		},
	}
}

export const filtrandoACentral = (filtros: FiltrosDaCentral) => filtros.assunto !== null || filtros.quem !== null

/** Os tipos que o filtro deixa passar: `null` sem filtro; vazio quando a combinação não cabe em tipo nenhum. */
export function tiposDoFiltro(filtros: FiltrosDaCentral, papel: Papel): TipoDaCentral[] | null {
	if (!filtrandoACentral(filtros)) return null
	const doAssunto = (tipo: TipoDaCentral) =>
		filtros.tipo
			? tipo === filtros.tipo
			: !filtros.assunto || ASSUNTOS_DA_CENTRAL[filtros.assunto].tipos.includes(tipo)
	return TIPOS_DA_CENTRAL.filter(tipo => doAssunto(tipo) && (!filtros.quem || quemAge(tipo, papel) === filtros.quem))
}

type ContagemDaCentral = LeituraDaCentral['contagem']

/**
 * O número de cada tipo na aba aberta: as não lidas em "Não lidas", o total em "Todas". Com a API de antes do
 * `naoLidasPorTipo`, a aba "Não lidas" só sabe o total: serve para saber quais opções existem, sem número.
 */
function contagemDaAba(contagem: ContagemDaCentral, aba: AbaDaCentral) {
	if (aba === 'todas') return { porTipo: contagem.porTipo, numeros: true }
	if (contagem.naoLidasPorTipo) return { porTipo: contagem.naoLidasPorTipo, numeros: true }
	return { porTipo: contagem.porTipo, numeros: false }
}

const somar = (porTipo: Record<string, number>, tipos: readonly string[]) =>
	tipos.reduce((total, tipo) => total + (porTipo[tipo] ?? 0), 0)

/** Quantos há na aba, para o "Ver mais": sem filtro, o da aba; com filtro, a soma dos tipos dele. */
export function quantosNaAba(contagem: ContagemDaCentral, aba: AbaDaCentral, tipos: readonly string[] | null): number {
	if (!tipos) return aba === 'nao-lidas' ? contagem.naoLidas : contagem.total
	const { porTipo, numeros } = contagemDaAba(contagem, aba)
	// a API de antes só diz o total por tipo: as não lidas do filtro não passam das não lidas da caixa
	return numeros ? somar(porTipo, tipos) : Math.min(somar(porTipo, tipos), contagem.naoLidas)
}

/**
 * As não lidas que o "Marcar estas como lidas" marcaria. `null` com a API antiga: ela descarta o `tipos` do
 * corpo e marcaria todas, então o botão fica desligado até a API nova subir.
 */
export function naoLidasDoFiltro(contagem: ContagemDaCentral, tipos: readonly string[]): number | null {
	return contagem.naoLidasPorTipo ? somar(contagem.naoLidasPorTipo, tipos) : null
}

/**
 * Os números das abas. Com filtro, contam o que a lista do filtro tem (lista de revisão §2, "Contagem que não é a
 * da lista"); com a API de antes do `naoLidasPorTipo`, a aba "Não lidas" fica com o número de antes.
 */
export function contagemDasAbas(
	contagem: ContagemDaCentral,
	tipos: readonly string[] | null,
): { total: number; naoLidas: number } {
	if (!tipos) return { total: contagem.total, naoLidas: contagem.naoLidas }
	return {
		total: somar(contagem.porTipo, tipos),
		naoLidas: contagem.naoLidasPorTipo ? somar(contagem.naoLidasPorTipo, tipos) : contagem.naoLidas,
	}
}

export type ChaveDoFiltro = 'assunto' | 'tipo' | 'quem'

export interface SeletorDaCentral {
	chave: ChaveDoFiltro
	/** O nome para o leitor de tela: "Filtrar por assunto: Documentos". */
	nome: string
	/** O que o gatilho mostra: a opção escolhida, sem número, ou o "todos". */
	rotulo: string
	/** O id da opção escolhida (`''` é o "todos"): o rótulo da opção leva o número, e o do gatilho não. */
	escolhido: string
	opcoes: { id: string; rotulo: string }[]
}

/**
 * Os seletores da barra (filtros de 20/10, decisão 1). Cada um mostra as opções com aviso na aba, com o número
 * dela, e a escolhida mesmo zerada; some quando sobraria uma opção só e nada está escolhido. O número de um
 * seletor não leva em conta os outros dois, como as abas não levam em conta o filtro.
 */
export function seletoresDaCentral({
	contagem,
	aba,
	filtros,
	papel,
}: {
	contagem: ContagemDaCentral
	aba: AbaDaCentral
	filtros: FiltrosDaCentral
	papel: Papel
}): SeletorDaCentral[] {
	const { porTipo, numeros } = contagemDaAba(contagem, aba)
	function seletor<T extends string>(
		chave: ChaveDoFiltro,
		nome: string,
		todos: string,
		ids: readonly T[],
		escolhido: T | null,
		rotuloDe: (id: T) => string,
		tiposDe: (id: T) => readonly string[],
	): SeletorDaCentral | null {
		const comAviso = ids.filter(id => id === escolhido || somar(porTipo, tiposDe(id)) > 0)
		if (comAviso.length <= 1 && !escolhido) return null
		const opcoes = comAviso.map(id => {
			const rotulo = rotuloDe(id)
			return { id, rotulo: numeros ? `${rotulo} · ${somar(porTipo, tiposDe(id))}` : rotulo }
		})
		return {
			chave,
			nome,
			rotulo: escolhido ? rotuloDe(escolhido) : todos,
			escolhido: escolhido ?? '',
			opcoes: comTodos(todos, opcoes),
		}
	}

	const assunto = seletor(
		'assunto',
		'Filtrar por assunto',
		'Todos os assuntos',
		ORDEM_DOS_ASSUNTOS,
		filtros.assunto,
		id => ASSUNTOS_DA_CENTRAL[id].rotulo,
		id => ASSUNTOS_DA_CENTRAL[id].tipos,
	)
	const tipo = filtros.assunto
		? seletor(
				'tipo',
				'Filtrar por tipo',
				'Todos os tipos',
				ASSUNTOS_DA_CENTRAL[filtros.assunto].tipos,
				filtros.tipo,
				id => rotuloDoTipo(id, papel),
				id => [id],
			)
		: null
	const quem = seletor(
		'quem',
		'Filtrar por quem age',
		'Todos os responsáveis',
		ORDEM_DE_QUEM,
		filtros.quem,
		id => QUEM_AGE[id].rotulo,
		id => TIPOS_DA_CENTRAL.filter(t => quemAge(t, papel) === id),
	)
	return [assunto, tipo, quem].filter((s): s is SeletorDaCentral => s !== null)
}

/** O vazio que diz que foi o filtro que não achou nada (o N3 das listas); `null` sem filtro. */
export function vazioDoFiltro(aba: AbaDaCentral, filtros: FiltrosDaCentral, papel: Papel): string | null {
	if (!filtrandoACentral(filtros)) return null
	const base = aba === 'nao-lidas' ? 'Nenhuma notificação não lida' : 'Nenhuma notificação'
	const onde = filtros.tipo
		? ` em "${rotuloDoTipo(filtros.tipo, papel)}"`
		: filtros.assunto
			? ` em "${ASSUNTOS_DA_CENTRAL[filtros.assunto].rotulo}"`
			: ''
	const quem = filtros.quem ? ` ${QUEM_AGE[filtros.quem].noVazio}` : ''
	return `${base}${onde}${quem}.`
}
```

`ALERTAS.PENDENCIA_DO_CORRESPONDENTE.titulo` é `'Pendência do correspondente'`; se o teste do seletor de tipo
falhar no texto, confira o título em `alertas.ts` e ajuste **o teste**, não a tabela da G04.

- [ ] **Step 4: Rodar e ver passar, e checar os tipos**

Run (de `packages/site`): `bun test lib/hub/notificacoes.test.ts && bun x tsc --noEmit`
Expected: PASS. O tsc pode apontar `NotificacoesConectada.tsx` (o `caminhoDaCentral` ganhou um parâmetro opcional,
então não deve), mas nada mais.

- [ ] **Step 5: Commit**

```bash
git add packages/site/lib/hub/notificacoes.ts packages/site/lib/hub/notificacoes.test.ts
git commit -m "feat(site): notification center filters from the URL to ?tipos="
```

---

### Task 5: Site · a barra de seletores na G02

**Agente:** `ts-implementador` + overlay `implementador-tela.md`
**Modelo:** sonnet (padrão do papel: mexe no `Seletor` compartilhado por 12 telas)
**Portão:** `cd packages/site && bun test lib/hub/teclasDoSeletor.test.ts lib/hub/pendenciasEmUso.test.ts && bun test components/hub/notificacoes components/hub/FiltrosDasListas.test.tsx && bun x tsc --noEmit`
**Critérios:** C-12 (teste "ao abrir, a id escolhida ganha do rótulo"; sem `escolhido`, os testes de
`teclasDoSeletor` de hoje passam iguais), C-9 ("o vazio do filtro diz o filtro"), C-8 (botão desligado com
`naoLidasNoFiltro: null`), C-15 (regex ancorado no `data-variante`), C-16 (story `Filtrada`), C-17 ("com filtro, o
botão desliga enquanto a leitura do recorte novo chega")
**Interfaces:** consome `SeletorDaCentral`/`ChaveDoFiltro` da Task 4; produz as props novas de `Notificacoes`
(`seletores`, `filtrando`, `naoLidasNoFiltro`, `vazio`, `aoFiltrar`) e a prop opcional `escolhido` do `Seletor`.
**Sítios do `Seletor`** (inventário de 20/10; nenhum muda, porque `escolhido` é opcional): `PedidosDoTitular.tsx:84`,
`correspondente/VisaoGeral.tsx:91`, `corretor/VisaoGeral.tsx:64`, `corretor/Clientes.tsx:137`,
`corretor/Interesses.tsx:101`, `corretor/Leads.tsx:143`, `gerente/Auditoria.tsx:95,104,112,121`,
`gerente/Clientes.tsx:110,207`, `gerente/Desempenho.tsx:62`, `gerente/Equipe.tsx:131`, `gerente/Imoveis.tsx:79`,
`gerente/Leads.tsx:236,243,251,260,269`. Guarda: `lib/hub/pendenciasEmUso.test.ts:63` (todo `<Seletor>` com `opcoes`
tem `aoEscolher`).

**Files:**
- Modify: `packages/site/lib/hub/teclasDoSeletor.ts` e `packages/site/components/hub/Seletor.tsx` (escolhida pela id)
- Test: `packages/site/lib/hub/teclasDoSeletor.test.ts`
- Modify: `packages/site/components/hub/notificacoes/Notificacoes.tsx`
- Modify: `packages/site/components/hub/notificacoes/Notificacoes.stories.tsx`
- Test: `packages/site/components/hub/notificacoes/Notificacoes.test.tsx`
- Test: `packages/site/components/hub/FiltrosDasListas.test.tsx`

- [ ] **Step 0: O Seletor acha a opção escolhida pela id**

O `Seletor` foca, ao abrir, a opção cujo rótulo é o do gatilho (`indiceAoAbrir`, task 46), e marca
`aria-selected` pela mesma comparação (`Seletor.tsx`, `aria-selected={o.rotulo === rotulo}`). Na G02 o rótulo da
opção leva o número ("Documentos · 3") e o do gatilho não ("Documentos"): sem isto, o foco cairia sempre em
"Todos" e nenhuma opção sairia marcada. O `Seletor` ganha a prop opcional `escolhido` (a id); sem ela, tudo como antes.

Teste, no `describe` de `teclasDoSeletor.test.ts`:

```ts
	/** Filtros da G02 (20/10): o rótulo da opção leva o número, e o do gatilho não; vale a id. */
	it('ao abrir, a id escolhida ganha do rótulo', () => {
		const opcoes = [
			{ id: '', rotulo: 'Todos os assuntos' },
			{ id: 'documentos', rotulo: 'Documentos · 3' },
		]
		expect(indiceAoAbrir(opcoes, 'Documentos', 'documentos')).toBe(1)
		expect(indiceAoAbrir(opcoes, 'Documentos')).toBe(0)
	})
```

Rode `bun test lib/hub/teclasDoSeletor.test.ts` (de `packages/site`): FAIL. Depois troque `indiceAoAbrir` por:

```ts
/**
 * Ao abrir, o foco vai à opção escolhida: pela id, quando o Seletor a recebe (o rótulo da opção pode levar um
 * número que o do gatilho não leva, na G02); senão, à opção que o rótulo do gatilho mostra; sem ela, à primeira.
 */
export function indiceAoAbrir(
	opcoes: readonly { id?: string; rotulo: string }[],
	rotulo: string,
	escolhido?: string,
): number {
	return Math.max(0, opcoes.findIndex(o => opcaoEscolhida(o, rotulo, escolhido)))
}

/** A opção escolhida: pela id quando há `escolhido`, senão pelo rótulo do gatilho. */
export function opcaoEscolhida(opcao: { id?: string; rotulo: string }, rotulo: string, escolhido?: string): boolean {
	return escolhido === undefined ? opcao.rotulo === rotulo : opcao.id === escolhido
}
```

Em `Seletor.tsx`: nas `SeletorProps`, acrescente

```ts
	/** A id da opção escolhida, quando o rótulo da opção não é o do gatilho (a contagem da G02). */
	escolhido?: string
```

desestruture `escolhido` na função, importe `opcaoEscolhida` junto de `indiceAoAbrir`, troque o bloco do foco na
abertura por:

```tsx
	const naAbertura = useRef({ opcoes, rotulo, escolhido })
	naAbertura.current = { opcoes, rotulo, escolhido }
	useEffect(() => {
		const { opcoes: lista, rotulo: atual, escolhido: id } = naAbertura.current
		if (aberto && lista) itens.current[indiceAoAbrir(lista, atual, id)]?.focus()
	}, [aberto])
```

e o `aria-selected={o.rotulo === rotulo}` por `aria-selected={opcaoEscolhida(o, rotulo, escolhido)}`.

Rode de novo: PASS.

- [ ] **Step 1: A story `Filtrada`**

Em `Notificacoes.stories.tsx`, importe `AREAS_DO_GERENTE` junto de `AREAS_DO_CORRETOR` e acrescente antes de `Vazia`:

```tsx
/**
 * O Gerente filtrando (filtros de 20/10): "Documentos", e só o que é ação do correspondente. O aviso do
 * documento não tem tela para o Gerente (a A07 é do correspondente), então não é link.
 */
export const Filtrada: StoryObj<typeof Notificacoes> = {
	args: {
		iniciais: 'RG',
		areas: AREAS_DO_GERENTE,
		aba: 'nao-lidas',
		// os números que a conectada passa com filtro (C-5): os do filtro, não os da caixa
		contagem: { total: 3, naoLidas: 1 },
		filtrando: true,
		naoLidasNoFiltro: 1,
		vazio: 'Nenhuma notificação não lida em "Documentos" para o correspondente.',
		seletores: [
			{
				chave: 'assunto',
				nome: 'Filtrar por assunto',
				rotulo: 'Documentos',
				escolhido: 'documentos',
				opcoes: [
					{ id: '', rotulo: 'Todos os assuntos' },
					{ id: 'documentos', rotulo: 'Documentos · 3' },
					{ id: 'financiamento', rotulo: 'Financiamento · 2' },
				],
			},
			{
				chave: 'tipo',
				nome: 'Filtrar por tipo',
				rotulo: 'Todos os tipos',
				escolhido: '',
				opcoes: [
					{ id: '', rotulo: 'Todos os tipos' },
					{ id: 'DOCUMENTO_PARA_REVISAR', rotulo: 'Documento para revisar · 1' },
					{ id: 'PENDENCIA_DO_CORRESPONDENTE', rotulo: 'Pendência do correspondente · 2' },
				],
			},
			{
				chave: 'quem',
				nome: 'Filtrar por quem age',
				rotulo: 'Correspondente',
				escolhido: 'CORRESPONDENTE',
				opcoes: [
					{ id: '', rotulo: 'Todos os responsáveis' },
					{ id: 'CORRETOR', rotulo: 'Corretor · 3' },
					{ id: 'CORRESPONDENTE', rotulo: 'Correspondente · 2' },
				],
			},
		],
		itens: [
			{
				id: 'g1',
				titulo: 'Documento para revisar',
				descricao: 'Comprovante de renda de Bruna Costa, anexado por Marcos Silva',
				quando: 'há 20 min',
				lida: false,
				href: null,
			},
		],
	},
}
```

- [ ] **Step 2: Escrever os testes que falham**

Em `Notificacoes.test.tsx`, acrescente `const filtrada = stories.Filtrada.args as Props` depois de `todas`, e no fim do `describe`:

```tsx
	/** Filtros de 20/10: a barra de seletores, o botão que segue o filtro e o vazio que diz o filtro. */
	it('sem seletores, sem barra de filtros', () => {
		expect(html(padrao)).not.toContain('dwhub-filtros')
	})

	it('cada seletor diz o que está escolhido', () => {
		const tela = html(filtrada)
		expect(tela).toContain('aria-label="Filtrar por assunto: Documentos"')
		expect(tela).toContain('aria-label="Filtrar por tipo: Todos os tipos"')
		expect(tela).toContain('aria-label="Filtrar por quem age: Correspondente"')
	})

	it('com filtro, o botão marca só o que o filtro mostra, e desliga sem não lida nele', () => {
		// a âncora no `data-variante` do botão do cabeçalho: sem ela, outro botão da página satisfaria o regex
		expect(html(filtrada)).toMatch(
			/<button[^>]*data-variante="secundario"(?![^>]*disabled)[^>]*>.*Marcar estas como lidas/,
		)
		expect(html({ ...filtrada, naoLidasNoFiltro: 0 })).toMatch(
			/<button[^>]*data-variante="secundario"[^>]*disabled[^>]*>.*Marcar estas como lidas/,
		)
		// a API antiga marcaria todas: desligado
		expect(html({ ...filtrada, naoLidasNoFiltro: null })).toMatch(
			/<button[^>]*data-variante="secundario"[^>]*disabled[^>]*>.*Marcar estas como lidas/,
		)
	})

	/** C-17: com a lista do recorte anterior à vista, o botão não marca os tipos do novo. */
	it('com filtro, o botão desliga enquanto a leitura do recorte novo chega', () => {
		expect(html({ ...filtrada, recarregando: true })).toMatch(
			/<button[^>]*data-variante="secundario"[^>]*disabled[^>]*>.*Marcar estas como lidas/,
		)
	})

	it('o vazio do filtro diz o filtro', () => {
		expect(html({ ...filtrada, itens: [] })).toContain(
			'Nenhuma notificação não lida em &quot;Documentos&quot; para o correspondente.',
		)
	})
```

Em `FiltrosDasListas.test.tsx`, importe `import { Notificacoes } from './notificacoes/Notificacoes'` e
`import * as NotificacoesStories from './notificacoes/Notificacoes.stories'` (em ordem alfabética com os outros), e
acrescente no fim do `describe`:

```tsx
	it('G02 · o assunto e quem age escolhidos, e o vazio deles', () => {
		const props = args<Parameters<typeof Notificacoes>[0]>(NotificacoesStories.Filtrada)
		const html = renderToStaticMarkup(<Notificacoes {...props} itens={[]} />)
		expect(html).toContain('aria-label="Filtrar por assunto: Documentos"')
		expect(html).toContain('Nenhuma notificação não lida em &quot;Documentos&quot; para o correspondente.')
	})
```

- [ ] **Step 3: Rodar e ver falhar**

Run (de `packages/site`): `bun test components/hub/notificacoes components/hub/FiltrosDasListas.test.tsx`
Expected: FAIL, porque o `aria-label` dos seletores não existe.

- [ ] **Step 4: Implementar**

Em `Notificacoes.tsx`:

Imports:

```tsx
import { CheckCheck, Layers, List, UserCheck } from 'lucide-react'
import Link from 'next/link'
import { type AbaDaCentral, abasDaCentral, type ChaveDoFiltro, type SeletorDaCentral } from '@/lib/hub/notificacoes'
```

e `import { Seletor } from '../Seletor'` (em ordem com os outros imports relativos).

Nas `NotificacoesProps`, depois de `verMais`:

```tsx
	/** Os seletores da barra (filtros de 20/10); vazio ou ausente, a barra não aparece. */
	seletores?: SeletorDaCentral[]
	/** Com filtro, o botão vira "Marcar estas como lidas" e marca só o que o filtro mostra. */
	filtrando?: boolean
	/** As não lidas do filtro; `null` com a API antiga, que marcaria todas: o botão desliga. */
	naoLidasNoFiltro?: number | null
	/** O vazio quando o filtro não achou nada (o N3 das listas). */
	vazio?: string | null
	/**
	 * A leitura do recorte novo a caminho: a lista à vista ainda é a do anterior, e o "Marcar estas" marcaria os tipos
	 * do novo (lista §3, "Lista velha à vista com ação ligada").
	 */
	recarregando?: boolean
```

e depois de `aoTrocarAba`:

```tsx
	/** `null` tira o filtro. */
	aoFiltrar?: (chave: ChaveDoFiltro, id: string | null) => void
```

Antes de `export function Notificacoes`:

```tsx
const ICONE_DO_FILTRO = { assunto: Layers, tipo: List, quem: UserCheck } as const
```

No corpo, troque o `<Botao>` do cabeçalho por:

```tsx
				<Botao
					variante="secundario"
					icone={CheckCheck}
					desabilitado={
						props.filtrando ? !props.naoLidasNoFiltro || props.recarregando : props.contagem.naoLidas === 0
					}
					carregando={props.marcandoTodas}
					aoClicar={props.aoMarcarTodas}
				>
					{props.filtrando ? 'Marcar estas como lidas' : 'Marcar todas como lidas'}
				</Botao>
```

Entre `<Abas ... />` e `<Painel`:

```tsx
			{props.seletores?.length ? (
				<div className="dwhub-filtros">
					{props.seletores.map(seletor => (
						<Seletor
							key={seletor.chave}
							variante="chip"
							icone={ICONE_DO_FILTRO[seletor.chave]}
							nome={seletor.nome}
							rotulo={seletor.rotulo}
							escolhido={seletor.escolhido}
							opcoes={seletor.opcoes}
							aoEscolher={id => props.aoFiltrar?.(seletor.chave, id || null)}
						/>
					))}
				</div>
			) : null}
```

E o vazio:

```tsx
					<p className="dwhub-vazio">
						{props.vazio ??
							(props.aba === 'nao-lidas'
								? 'Nenhuma notificação não lida. As lidas ficam em Todas.'
								: 'Nenhuma notificação ainda.')}
					</p>
```

- [ ] **Step 5: Rodar e ver passar**

Run (de `packages/site`): `bun test components/hub/notificacoes components/hub/FiltrosDasListas.test.tsx`
Expected: PASS. O teste antigo `'"Marcar todas como lidas" só liga com não lidas'` continua passando, porque sem
`filtrando` nada muda.

- [ ] **Step 6: Commit**

```bash
git add packages/site/components/hub/notificacoes packages/site/components/hub/FiltrosDasListas.test.tsx packages/site/components/hub/Seletor.tsx packages/site/lib/hub/teclasDoSeletor.ts packages/site/lib/hub/teclasDoSeletor.test.ts
git commit -m "feat(site): filter bar and filtered mark-as-read on the notification center"
```

---

### Task 6: Site · a conectada lê a URL e manda a interseção

**Agente:** `ts-implementador` + overlay `implementador-tela.md`
**Modelo:** sonnet (padrão do papel: a conectada liga as Tasks 2, 4 e 5)
**Portão:** `cd packages/site && bun x tsc --noEmit && bun test lib/auth lib/hub && bun test components`, mais o
`biome check` do Step 4 nos arquivos tocados
**Critérios:** C-1 (a interseção vazia não lê com `tipos` e a lista fica vazia), C-5 (as abas recebem
`contagemDasAbas`), C-8 (só manda `tipos` com filtro; o botão já desliga sem o sinal), C-11 (aba e filtros da URL),
C-14 ("Ver mais" pelo `quantosNaAba`, e volta a 50 em toda troca de aba ou filtro, inclusive de volta a um recorte
anterior), C-17 (`recarregando` vai à tela). A prova de comportamento é o e2e da Task 7.
**Interfaces:** consome Tasks 2, 4 e 5. Consumidores da tela: o sino (`SinoDeNotificacoes.tsx`) só lê
`contagem.naoLidas` pelo `CAMINHO_DO_SINO`, que não muda; o único link para a central é o do sino, sem query.

**Files:**
- Modify: `packages/site/components/hub/notificacoes/conectadas/NotificacoesConectada.tsx`
- Modify: `packages/site/app/dwhub/(protegido)/notificacoes/page.tsx`
- Modify: `docs/superpowers/specs/2026-10-20-filtros-da-central-de-notificacoes-design.md`

A conectada não tem teste unitário (as regras estão provadas na Task 4, e a tela na Task 5); a prova é o e2e da Task 7.

- [ ] **Step 1: `page.tsx` com `<Suspense>`**

```tsx
'use client'

import { Suspense } from 'react'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'
import { NotificacoesConectada } from '@/components/hub/notificacoes/conectadas/NotificacoesConectada'

/** G02 · central de notificações (task 23): de todo papel interno, pelo sino da navbar. */
export default function NotificacoesPage() {
	return (
		// a aba e os filtros moram na URL (`useSearchParams`)
		<Suspense fallback={null}>
			<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'GERENTE', 'FINANCEIRO']} pagina="Notificações">
				{iniciais => <NotificacoesConectada iniciais={iniciais} />}
			</ExigePapel>
		</Suspense>
	)
}
```

- [ ] **Step 2: A conectada**

Em `NotificacoesConectada.tsx`, troque o import de `@/lib/hub/notificacoes` por:

```tsx
import {
	caminhoDaCentral,
	contagemDasAbas,
	destinoDaNotificacao,
	type LeituraDaCentral,
	LIMITE_DA_CENTRAL,
	lerFiltrosDaCentral,
	naoLidasDoFiltro,
	proximoLimite,
	quantosNaAba,
	seletoresDaCentral,
	tiposDoFiltro,
	vazioDoFiltro,
} from '@/lib/hub/notificacoes'
```

acrescente `import { useFiltrosNaUrl } from '@/lib/hub/useFiltrosNaUrl'`, e troque o comentário da função e o
começo dela, até o `if (leitura.estado !== 'pronta')` exclusive, por:

```tsx
/**
 * G02 ligada à API (task 23). Cada um lê e marca só o que é seu: o destinatário sai da sessão, e a rota
 * não recebe ninguém. Marcar é escrita, e toda escrita relê as leituras abertas, o sino junto.
 *
 * A aba e os filtros moram na URL (filtros de 20/10): a interseção deles vai à API no `?tipos=`.
 */
export function NotificacoesConectada({ iniciais }: { iniciais: string }) {
	const papel = usePerfil().perfil?.papel
	const { consulta, trocar } = useFiltrosNaUrl()
	const { aba, filtros } = lerFiltrosDaCentral(consulta)
	const tipos = papel ? tiposDoFiltro(filtros, papel) : null
	// a combinação sem tipo nenhum: a leitura vai sem `tipos`, só pela contagem, e a lista fica vazia
	const nenhumTipo = tipos !== null && tipos.length === 0
	/**
	 * O "Ver mais" volta a 50 a cada aba ou filtro novo: a troca zera o `ver` (voltar a um recorte anterior não traz o
	 * limite de antes), e a chave separa "sem filtro" (`*`) da interseção vazia.
	 */
	const recorte = `${aba}|${tipos === null ? '*' : tipos.join(',')}`
	const [ver, setVer] = useState({ recorte, limite: LIMITE_DA_CENTRAL })
	const limite = ver.recorte === recorte ? ver.limite : LIMITE_DA_CENTRAL
	const leitura = useLeitura<LeituraDaCentral>(caminhoDaCentral(aba, limite, tipos), { manterAoTrocar: true })
	// a trava é do `useAcao` (ref): dois cliques no mesmo tick não mandam duas escritas
	const acao = useAcao(() => NAO_MARCOU)
```

Depois do `if (leitura.estado !== 'pronta') return (...)`, troque o bloco de `const { itens, contagem } = ...` até
`marcarTodas` inclusive por:

```tsx
	const { contagem } = leitura.dados
	const itens = nenhumTipo ? [] : leitura.dados.itens
	const mais = nenhumTipo ? null : proximoLimite({ limite, naAba: quantosNaAba(contagem, aba, tipos) })

	// relê antes de soltar o controle: a linha marcada não fica à vista com o "Marcar como lida" ligado
	const marcar = (id: string) =>
		acao.executar(`marcar:${id}`, async () => {
			await chamarApi(`/notificacoes/${id}/lida`, { metodo: 'PATCH' })
			await leitura.recarregar()
		})

	/** Com filtro, só os tipos dele. O botão já desliga com a interseção vazia e com a API antiga. */
	const marcarTodas = () =>
		acao.executar('todas', async () => {
			if (tipos?.length === 0) return
			await chamarApi('/notificacoes/lidas', { metodo: 'POST', ...(tipos ? { corpo: { tipos } } : {}) })
			await leitura.recarregar()
		})
```

No JSX de `<Notificacoes`, troque `contagem={contagem}` por `contagem={contagemDasAbas(contagem, tipos)}` (C-5: com
filtro, as abas contam o filtro), troque `aoTrocarAba` e `aoVerMais` e acrescente as props novas:

```tsx
				seletores={papel ? seletoresDaCentral({ contagem, aba, filtros, papel }) : []}
				filtrando={tipos !== null}
				naoLidasNoFiltro={tipos ? naoLidasDoFiltro(contagem, tipos) : null}
				vazio={papel ? vazioDoFiltro(aba, filtros, papel) : null}
				recarregando={leitura.recarregando}
				aoTrocarAba={nova => {
					trocar({ aba: nova === 'todas' ? 'todas' : null })
					setVer({ recorte: '', limite: LIMITE_DA_CENTRAL })
					acao.limparErro()
				}}
				aoFiltrar={(chave, id) => {
					// trocar o assunto limpa o tipo, que só vale dentro dele
					trocar(chave === 'assunto' ? { assunto: id, tipo: null } : { [chave]: id })
					setVer({ recorte: '', limite: LIMITE_DA_CENTRAL })
					acao.limparErro()
				}}
				aoMarcarLida={id => void marcar(id)}
				aoMarcarTodas={() => void marcarTodas()}
				aoVerMais={() => {
					if (mais !== null) setVer({ recorte, limite: mais })
				}}
```

Remova o import de `type AbaDaCentral` se ficar sem uso. O `useState` continua importado de `react`.

- [ ] **Step 3: Corrigir a ordem de deploy na spec**

Em `docs/superpowers/specs/2026-10-20-filtros-da-central-de-notificacoes-design.md`, seção "Ordem de deploy",
troque a frase que começa em "Com a API antiga, o `POST /notificacoes/lidas`" até o fim do parágrafo por:

```markdown
Com a API antiga, o `POST /notificacoes/lidas` com `tipos` cai no `z.object({})`, que **descarta** a chave e
marcaria todas: por isso, com filtro e sem `naoLidasPorTipo` na leitura (o sinal de que a API ainda é a antiga), o
"Marcar estas como lidas" fica **desligado**. Sem migration, então nada de `scripts/release/manual.ts`.
```

E na decisão 1, troque `**Quem age**: "Todos" ou um dos papéis` por `**Quem age**: "Todos os responsáveis" ou um
dos papéis`.

- [ ] **Step 4: Tipos, lint e testes**

Run (de `packages/site`): `bun x tsc --noEmit && bun test app lib components`
Expected: os dois sem erro.

Run (da raiz), só nos arquivos tocados (CLAUDE.md): `bun x biome check --write packages/site/components/hub/notificacoes/Notificacoes.tsx packages/site/components/hub/notificacoes/Notificacoes.stories.tsx packages/site/components/hub/notificacoes/Notificacoes.test.tsx packages/site/components/hub/notificacoes/conectadas/NotificacoesConectada.tsx packages/site/components/hub/Seletor.tsx packages/site/lib/hub/teclasDoSeletor.ts packages/site/lib/hub/teclasDoSeletor.test.ts packages/site/lib/hub/notificacoes.ts packages/site/lib/hub/notificacoes.test.ts packages/site/components/hub/FiltrosDasListas.test.tsx "packages/site/app/dwhub/(protegido)/notificacoes/page.tsx" packages/api/src/notificacao/repositories/NotificacaoRepository.ts packages/api/src/notificacao/repositories/DrizzleNotificacaoRepository.ts packages/api/src/notificacao/usecases/ListarNotificacoes.ts packages/api/src/notificacao/usecases/MarcarTodasComoLidas.ts packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts packages/api/src/shared/auditoria/acoes.ts`
e depois `bun run lint`. Expected: sem erro. Confira com `git diff` que o `--write` **não** tirou nenhum
`// biome-ignore lint/style/useImportType` nem converteu import de token de DI em `import type` em
`packages/api/src/notificacao`.

- [ ] **Step 5: Commit**

```bash
git add packages/site "docs/superpowers/specs/2026-10-20-filtros-da-central-de-notificacoes-design.md"
git commit -m "feat(site): notification center reads its filters from the URL"
```

---

### Task 7: e2e · o Gerente filtra e marca só o filtro

**Agente:** `ts-testador-e2e` + overlay `testador-e2e.md`
**Modelo:** sonnet (padrão do papel)
**Portão:** `cd packages/site && PLAYWRIGHT_CHANNEL=chrome bun x playwright test -c <cópia do playwright.config.ts na porta 3150> e2e/central-de-notificacoes.spec.ts e2e/navbar-a-1024.spec.ts --workers=1`
(a cópia troca as três ocorrências de `3100` por `3150`, fica fora do commit e é apagada no fim)
**Critérios:** C-1, C-3, C-5, C-9 e C-11 de ponta a ponta (o teste novo); C-13 (o caso a 390 px); os testes de hoje
da central e do sino continuam verdes (a aba padrão sem query, "Marcar todas" sem filtro)
**Interfaces:** consome a tela inteira; a API é falsa (`page.route`), com `porTipo` e `naoLidasPorTipo`.

**Files:**
- Modify: `packages/site/e2e/central-de-notificacoes.spec.ts`

- [ ] **Step 1: A API falsa conta por tipo, filtra e marca por tipo**

Em `montarApi`, troque o handler de `GET /notificacoes` por:

```ts
	await page.route(new RegExp(`^${API}/notificacoes(\\?.*)?$`), route => {
		const url = new URL(route.request().url())
		pedidos.push({ metodo: route.request().method(), url: url.pathname + url.search })
		const naoLidas = url.searchParams.get('naoLidas') === 'true'
		const limite = Number(url.searchParams.get('limite') ?? 50)
		const tipos = url.searchParams.get('tipos')?.split(',')
		const naAba = caixa.filter(aviso => (!naoLidas || !aviso.lida) && (!tipos || tipos.includes(aviso.tipo)))
		const porTipo: Record<string, number> = {}
		const naoLidasPorTipo: Record<string, number> = {}
		for (const aviso of caixa) {
			porTipo[aviso.tipo] = (porTipo[aviso.tipo] ?? 0) + 1
			if (!aviso.lida) naoLidasPorTipo[aviso.tipo] = (naoLidasPorTipo[aviso.tipo] ?? 0) + 1
		}
		return json(route, {
			itens: naAba.slice(0, limite),
			contagem: { total: caixa.length, naoLidas: caixa.filter(a => !a.lida).length, porTipo, naoLidasPorTipo },
			limite,
			offset: 0,
		})
	})
```

e o de `POST /notificacoes/lidas` por:

```ts
	await page.route(`${API}/notificacoes/lidas`, route => {
		const corpo = route.request().postDataJSON() as { tipos?: string[] } | null
		pedidos.push({
			metodo: route.request().method(),
			url: '/notificacoes/lidas',
			...(corpo?.tipos ? { tipos: corpo.tipos } : {}),
		})
		const alvo = caixa.filter(a => !a.lida && (!corpo?.tipos || corpo.tipos.includes(a.tipo)))
		for (const aviso of alvo) aviso.lida = true
		return json(route, { quantidade: alvo.length })
	})
```

O tipo de `pedidos` passa a ser `{ metodo: string; url: string; tipos?: string[] }[]`. O `tipos` só entra quando o
corpo traz, então os `toContainEqual` que já existem (`{ metodo, url }`) continuam iguais.

- [ ] **Step 2: A caixa do Gerente e o teste**

Depois de `DO_CORRESPONDENTE`:

```ts
/** A caixa de um Gerente que recebe a sobra dos dois papéis (`responsavelOuGerentes`). */
const DO_GERENTE: Aviso[] = [
	{
		id: 'g1',
		tipo: 'DOCUMENTO_PARA_REVISAR',
		titulo: 'Documento para revisar',
		descricao: 'Comprovante de renda de Bruna Costa, anexado por Marcos Silva',
		entidade: 'documento',
		entidadeId: PROCESSO,
		clienteId: CLIENTE,
		lida: false,
		criadaEm: minutosAtras(10),
	},
	{
		id: 'g2',
		tipo: 'PENDENCIA_DO_CORRESPONDENTE',
		titulo: 'Retorno da Caixa com exigência',
		descricao: 'Bruna Costa · a Caixa pediu correção',
		entidade: 'cliente',
		entidadeId: CLIENTE,
		clienteId: CLIENTE,
		lida: false,
		criadaEm: minutosAtras(30),
	},
]
```

No fim do `test.describe`:

```ts
	/** Filtros de 20/10: o Gerente separa o que é do correspondente e marca só isso. */
	test('o Gerente filtra o que é do correspondente e marca só o filtro', async ({ page }) => {
		const pedidos = await montarApi(page, 'GERENTE', DO_GERENTE)
		await entrar(page)
		await sino(page).click()

		await page.getByRole('button', { name: /^Filtrar por quem age/ }).click()
		await page.getByRole('option', { name: /^Correspondente/ }).click()

		await expect(page).toHaveURL(/quem=CORRESPONDENTE/)
		await expect(linha(page, 'Documento para revisar')).toBeVisible()
		await expect(linha(page, 'Retorno da Caixa com exigência')).toHaveCount(0)
		expect(pedidos.map(p => decodeURIComponent(p.url))).toContain(
			'/notificacoes?naoLidas=true&limite=50&tipos=DOCUMENTO_PARA_REVISAR,PROCESSO_PARADO,PROCESSO_ATRIBUIDO',
		)

		await page.getByRole('button', { name: 'Marcar estas como lidas' }).click()
		await expect.poll(() => pedidos.find(p => p.url === '/notificacoes/lidas')?.tipos).toEqual([
			'DOCUMENTO_PARA_REVISAR',
			'PROCESSO_PARADO',
			'PROCESSO_ATRIBUIDO',
		])
		await expect(page.getByText('Nenhuma notificação não lida para o correspondente.')).toBeVisible()

		// a do corretor continua não lida
		await page.getByRole('button', { name: /^Filtrar por quem age/ }).click()
		await page.getByRole('option', { name: /^Todos os responsáveis/ }).click()
		await expect(linha(page, 'Retorno da Caixa com exigência')).toBeVisible()
	})
```

As opções do `Seletor` são `role="option"` numa `listbox`. A ordem dos tipos no `?tipos=` é a de
`TIPOS_DA_CENTRAL` (o espelho do enum), não a da tabela de "quem age". O `decodeURIComponent` cobre o `%2C`, se o
navegador codificar a vírgula.

E o C-13, no mesmo `test.describe`:

```ts
	/** C-13: a 390 px, a barra de filtros do Gerente quebra linha sem rolagem lateral, com o menu aberto. */
	test('no celular, a barra de filtros cabe sem rolagem lateral', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 })
		await montarApi(page, 'GERENTE', DO_GERENTE)
		await entrar(page)
		await page.goto('/dwhub/notificacoes?aba=todas&assunto=documentos')
		await expect(page.locator('.dwhub-filtros')).toBeVisible()
		const largura = () => page.evaluate(() => document.documentElement.scrollWidth)
		expect(await largura()).toBeLessThanOrEqual(390)
		await page.getByRole('button', { name: /^Filtrar por quem age/ }).click()
		await expect(page.getByRole('option', { name: /^Correspondente/ })).toBeVisible()
		expect(await largura()).toBeLessThanOrEqual(390)
	})
```

Antes de escrever, leia o teste "no celular…" que já existe no arquivo (por volta da linha 216) e siga o jeito dele
de entrar a 390 px; se ele entra pelo sino em vez de `page.goto`, faça igual e troque a aba e o assunto pelos seletores.

- [ ] **Step 3: Rodar**

Run (de `packages/site`), na porta da frente: copie `playwright.config.ts` para `playwright.filtros.config.ts` trocando
as três ocorrências de `3100` por `3150` (confira `netstat -ano | grep :3150` vazio antes), rode
`PLAYWRIGHT_CHANNEL=chrome bun x playwright test -c playwright.filtros.config.ts e2e/central-de-notificacoes.spec.ts e2e/navbar-a-1024.spec.ts --workers=1 --reporter=line`
e apague a cópia no fim.
Expected: PASS em todos, os antigos e o novo.

- [ ] **Step 4: Commit**

```bash
git add packages/site/e2e/central-de-notificacoes.spec.ts
git commit -m "test(site): e2e for the notification center filters"
```

---

### Task 9: Site · tirar o "Marcar como lida" de cada linha

Pedido feito na sessão de 20/10, depois das Tasks 1–7 (spec, decisão 9, C-18).

**Agente:** `ts-implementador` + overlay `implementador-tela.md`
**Modelo:** haiku (mecânica: tirar um controle e as props que só ele usava, com os testes escritos aqui)
**Portão:** `cd packages/site && bun test components/hub/notificacoes components/hub/FiltrosDasListas.test.tsx && bun x tsc --noEmit; echo tsc=$?`
**Critérios:** C-18 (testes do Step 1)
**Interfaces:** `NotificacoesProps` perde `marcando` e `aoMarcarLida`; a conectada perde o `marcar`. O `aoAbrir` fica.

**Files:**
- Modify: `packages/site/components/hub/notificacoes/Notificacoes.tsx`
- Modify: `packages/site/components/hub/notificacoes/conectadas/NotificacoesConectada.tsx`
- Modify: `packages/site/components/hub/notificacoes/Notificacoes.stories.tsx` (só o comentário da story `Todas`)
- Test: `packages/site/components/hub/notificacoes/Notificacoes.test.tsx`

- [ ] **Step 1: Os testes que falham**

Em `Notificacoes.test.tsx`, troque os três testes `'o não lido diz que não foi lido e oferece "Marcar como lida"'`,
`'o lido não oferece "Marcar como lida"'` e `'o aviso sem destino não é link'` por:

```tsx
	it('o não lido diz que não foi lido', () => {
		const tela = html({ ...padrao, itens: padrao.itens.slice(0, 1) })
		expect(tela).toContain('Não lida')
	})

	/** Decisão 9 (20/10): o único "marcar" da tela é o botão do cabeçalho; o clique no aviso marca no caminho. */
	it('nenhuma linha oferece "Marcar como lida"', () => {
		expect(html(padrao)).not.toContain('Marcar como lida')
		expect(html(todas)).not.toContain('Marcar como lida')
		expect(html(todas)).toContain('data-lida="true"')
	})

	/** O aviso sem tela para o papel (o LGPD do correspondente) não é link: sai pelo botão do cabeçalho. */
	it('o aviso sem destino não é link', () => {
		const semDestino = { ...padrao.itens[0], id: 'x', href: null } as Props['itens'][number]
		const tela = html({ ...padrao, itens: [semDestino] })
		expect(tela).not.toContain('<a class="dwhub-notificacao-abrir"')
		expect(tela).not.toContain('Marcar como lida')
	})
```

Rode `bun test components/hub/notificacoes` (de `packages/site`): FAIL em "nenhuma linha oferece".

- [ ] **Step 2: Tirar o controle**

`Notificacoes.tsx`:
- nas `NotificacoesProps`, apague `marcando?: string | null` (e o comentário dele passa a falar só do "Marcar todas":
  `/** O "Marcar todas" (ou "Marcar estas") a caminho. */` sobre `marcandoTodas`) e `aoMarcarLida?: (id: string) => void`;
- no `.map`, a linha fica `<LinhaDaNotificacao key={item.id} item={item} aoAbrir={() => props.aoAbrir?.(item.id)} />`;
- troque a `LinhaDaNotificacao` inteira por:

```tsx
/**
 * Uma linha: o ponto do não lido, o texto e o quando, que levam à tela de origem. Marcar mora no botão do
 * cabeçalho (decisão 9 da spec de 20/10); o clique no aviso marca como lido no caminho.
 */
function LinhaDaNotificacao({ item, aoAbrir }: { item: ItemDaCentral; aoAbrir: () => void }) {
	const conteudo = (
		<>
			<span className="dwhub-notificacao-ponto" aria-hidden="true" />
			<span className="dwhub-linha-acao-copy">
				<strong>
					{item.lida ? null : <span className="dwhub-sr">Não lida: </span>}
					{item.titulo}
				</strong>
				<span>{item.descricao}</span>
			</span>
			<span className="dwhub-decisao-meta">{item.quando}</span>
		</>
	)
	return (
		<li className="dwhub-linha-acao dwhub-notificacao" data-respiro="14" data-lida={item.lida || undefined}>
			{item.href ? (
				<Link className="dwhub-notificacao-abrir" data-slot="linha" href={item.href} onClick={aoAbrir}>
					{conteudo}
				</Link>
			) : (
				<span className="dwhub-notificacao-abrir">{conteudo}</span>
			)}
		</li>
	)
}
```

O `LinkDeAcao` continua importado (o "Ver mais" usa).

`NotificacoesConectada.tsx`: apague a função `marcar` (e o comentário "relê antes de soltar o controle…" acima dela)
e as props `marcando={…}` e `aoMarcarLida={…}` do JSX. O `marcarTodas`, o `abrir` e o `acao` ficam.

`Notificacoes.stories.tsx`: o comentário da story `Todas` vira
`/** "Todas": as lidas ficam esmaecidas; o aviso sem tela não é link. */`.

- [ ] **Step 3: Rodar e ver passar**

Rode o Portão. Expected: PASS e `tsc=0`. Depois `bun x biome check --write` só nos quatro arquivos.

- [ ] **Step 3b: O aviso sem destino marca como lido no clique** (pedido na sessão, 20/10, depois do Step 2)

Isto **substitui** parte do Step 2: `marcando`, `aoMarcarLida` e o `marcar` da conectada **ficam**, com o sentido
novo — o clique na linha do aviso sem destino.

`Notificacoes.test.tsx`: troque o teste `'o aviso sem destino não é link'` por

```tsx
	/** Decisão 9: o aviso sem destino e não lido é um botão que só marca como lido; lido, não é clicável. */
	it('o aviso sem destino marca como lido no clique, e lido não é clicável', () => {
		const semDestino = { ...padrao.itens[0], id: 'x', href: null } as Props['itens'][number]
		const naoLida = html({ ...padrao, itens: [semDestino] })
		expect(naoLida).not.toContain('<a class="dwhub-notificacao-abrir"')
		expect(naoLida).toContain('<button type="button" class="dwhub-notificacao-abrir"')
		expect(naoLida).toContain(', marcar como lida')
		const lida = html({ ...padrao, itens: [{ ...semDestino, lida: true }] })
		expect(lida).not.toContain('<button type="button" class="dwhub-notificacao-abrir"')
	})
```

`Notificacoes.tsx`: as props ficam assim

```tsx
	/** O aviso sem destino sendo marcado agora (o clique na linha dele). */
	marcando?: string | null
	marcandoTodas?: boolean
```

```tsx
	/** O clique no aviso sem destino: só marca como lido (decisão 9 da spec de 20/10). */
	aoMarcarLida?: (id: string) => void
```

o `.map` volta a passar `marcando={props.marcando === item.id}` e `aoMarcarLida={() => props.aoMarcarLida?.(item.id)}`,
e a linha fica

```tsx
/**
 * Uma linha: o ponto do não lido, o texto e o quando. Com destino, leva à tela de origem e marca como lido no
 * caminho; sem destino e não lida, o clique só marca como lido; lida e sem destino, não é clicável. Marcar em lote
 * mora no botão do cabeçalho (decisão 9 da spec de 20/10).
 */
function LinhaDaNotificacao({
	item,
	marcando,
	aoAbrir,
	aoMarcarLida,
}: {
	item: ItemDaCentral
	marcando: boolean
	aoAbrir: () => void
	aoMarcarLida: () => void
}) {
	const conteudo = (
		<>
			<span className="dwhub-notificacao-ponto" aria-hidden="true" />
			<span className="dwhub-linha-acao-copy">
				<strong>
					{item.lida ? null : <span className="dwhub-sr">Não lida: </span>}
					{item.titulo}
				</strong>
				<span>{item.descricao}</span>
			</span>
			<span className="dwhub-decisao-meta">{item.quando}</span>
		</>
	)
	return (
		<li className="dwhub-linha-acao dwhub-notificacao" data-respiro="14" data-lida={item.lida || undefined}>
			{item.href ? (
				<Link className="dwhub-notificacao-abrir" data-slot="linha" href={item.href} onClick={aoAbrir}>
					{conteudo}
				</Link>
			) : item.lida ? (
				<span className="dwhub-notificacao-abrir">{conteudo}</span>
			) : (
				<button
					type="button"
					className="dwhub-notificacao-abrir"
					aria-busy={marcando || undefined}
					onClick={aoMarcarLida}
				>
					{conteudo}
					<span className="dwhub-sr">, marcar como lida</span>
				</button>
			)}
		</li>
	)
}
```

`NotificacoesConectada.tsx`: o `marcar` e as props `marcando`/`aoMarcarLida` ficam como estavam antes da Task 9; só
o comentário acima do `marcar` vira
`// o clique no aviso sem destino: só marca, e relê antes de soltar o controle (a linha não fica não lida à vista)`.

`packages/site/components/hub/catalogo.css`, logo depois da regra `a.dwhub-notificacao-abrir:hover …` (perto da
linha 448):

```css
/* O aviso sem destino é um botão que só marca como lido (G02, decisão 9 de 20/10): sem a cara de botão. */
button.dwhub-notificacao-abrir {
	padding: 0;
	border: 0;
	background: none;
	font: inherit;
	text-align: left;
	cursor: pointer;
}

button.dwhub-notificacao-abrir:hover .dwhub-linha-acao-copy strong {
	text-decoration: underline;
}
```

**Files** a mais: `packages/site/components/hub/catalogo.css`. Rode o Portão de novo.

- [ ] **Step 4: Commit** (a orquestradora)

```bash
git add packages/site/components/hub/notificacoes packages/site/components/hub/catalogo.css
git commit -m "feat(site): drop per-row mark-as-read; a row without a destination marks itself read"
```

---

### Task 10: e2e · o "Marcar como lida" de cada linha sai do e2e

**Agente:** `ts-testador-e2e` + overlay `testador-e2e.md`
**Modelo:** sonnet (padrão do papel)
**Portão:** `cd packages/site && PLAYWRIGHT_CHANNEL=chrome bun x playwright test -c playwright.filtros.config.ts e2e/central-de-notificacoes.spec.ts e2e/navbar-a-1024.spec.ts --workers=1 --reporter=line` (cópia na 3150, apagada no fim)
**Critérios:** C-18 de ponta a ponta; o sino continua apagando sem recarregar, agora pelo clique no aviso e pelo "Marcar todas"
**Files:** `packages/site/e2e/central-de-notificacoes.spec.ts`

- [ ] **Step 1:** troque o teste `'"Marcar como lida" tira o aviso das não lidas e apaga o sino sem recarregar'` por
`'clicar no aviso marca como lido, e "Marcar todas" apaga o sino sem recarregar'`: clique no link da linha
"Simulação pronta" (ela leva a `/dwhub/negociacoes/<id>`, cuja leitura o mock devolve 500; tudo bem), espere o
`PATCH /notificacoes/a2/lida`, volte pelo sino, e confira que "Simulação pronta" não está mais em "Não lidas" e o sino
diz "Notificações, 1 não lida"; depois clique "Marcar todas como lidas" e mantenha as asserções que já existem do
vazio, do marcador, do `aria-label` do sino, do botão desligado e do `POST /notificacoes/lidas`. Acrescente
`await expect(page.getByRole('button', { name: 'Marcar como lida' })).toHaveCount(0)` logo ao abrir a central.
- [ ] **Step 2:** no teste `'a aba "Todas" mostra as lidas, sem "Marcar como lida"'`, o título vira
`'a aba "Todas" mostra as lidas'` e a asserção do botão da linha passa a valer para a página inteira
(`page.getByRole('button', { name: 'Marcar como lida' })` com `toHaveCount(0)`).
- [ ] **Step 3:** atualize o comentário do topo do arquivo (tira "o 'Marcar como lida'"). Rode o Portão.

---

### Task 11: Correções da 1ª rodada de revisão

Revisão de 20/10, rodada 1: 0 P1, 2 P2. Classe (a): **a ação tira da página, ou desliga com `disabled` nativo, o
controle que tem o foco, e o foco cai no `body`** (lista §6, #280 e #134). Classe (b): a recusa testada pela
presença de um erro, e não pelo código (lista §10).

**Sítios da classe (a)** (explorador, 20/10, HEAD `a96adce6`):
1. `Notificacoes.tsx` ~:190 — o `<button>` da linha sem destino: depois de marcar, vira `<span>` (aba "Todas") ou sai
   da lista ("Não lidas").
2. `Notificacoes.tsx` ~:83-85 — o `Botao` do cabeçalho: `desabilitado` soma `props.recarregando` (o `disabled` nativo
   liga no meio da ação, contra a #134) e, no fim, desliga com zero não lidas.
3. `Notificacoes.tsx` ~:97-112 — a barra `.dwhub-filtros` desmonta quando `seletores` fica vazio.
4. `lib/hub/notificacoes.ts` ~:389 + `Notificacoes.tsx` ~:100 — um seletor sozinho some quando sobra uma opção.
5. `Notificacoes.tsx` ~:142-146 — o "Ver mais" some quando a última página chega.

**Padrão da casa:** o destino estável é o contêiner da lista com `ref` e `tabIndex={-1}` (`corretor/Leads.tsx:133,220`;
`corretor/Interesses.tsx:90,129`); o andamento vai só no `carregando` (`DialogoDeEscolha.tsx:52-53`, #134).

**Task 11a — prova vermelha** · **Agente:** `ts-testador-e2e` · **Modelo:** sonnet (padrão) · **Files:**
`packages/site/e2e/central-de-notificacoes.spec.ts` · **Portão:** o e2e na 3150, com os casos novos VERMELHOS pelo
motivo certo (o foco no `body`) e os antigos verdes.
Casos, todos pelo teclado (`focus()` + `keyboard.press('Enter')`), cada um terminando com
`expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)` e o foco dentro de `main`:
(1) correspondente com `AVISO_LGPD` não lido sem destino, "Não lidas": Enter na linha; (2) o mesmo na aba "Todas" (a
linha vira `<span>`); (3) Gerente com `quem=CORRESPONDENTE`, Enter em "Marcar estas como lidas" (o botão desliga);
(4) Gerente em "Não lidas", `quem=CORRESPONDENTE`, marcar estas, depois escolher "Todos os responsáveis" pelo teclado
(a barra desmonta).

**Task 11b — a correção** · **Agente:** `ts-implementador` + `implementador-tela.md` · **Modelo:** opus (foco e ciclo
de vida de componente: delicada) · **Files:** `Notificacoes.tsx`, `conectadas/NotificacoesConectada.tsx`,
`catalogo.css` (só seletores a mais nas regras de `aria-busy`), e, se for o caminho, um hook novo em `lib/hub/`
com teste · **Portão:** o e2e da 11a verde, sem mudar a prova; `bun test components/hub/notificacoes
components/hub/FiltrosDasListas.test.tsx lib/hub/notificacoes.test.ts`; `tsc`.
Comportamento: em todos os 5 sítios, quando o controle com o foco sai ou desliga, o foco vai ao contêiner da lista
(`<div ref tabIndex={-1}>` dentro do `Painel`, à moda de `Interesses.tsx`), nunca ao `body`. Caminho sugerido: (i) o
contêiner da lista na `Notificacoes`; (ii) um componente que devolve o foco ao sair — a limpeza de um
`useLayoutEffect` roda antes de o nó sair do DOM, então `if (ref.current?.contains(document.activeElement))
destino()?.focus()` — usado na linha sem destino, na barra e no "Ver mais"; (iii) no cabeçalho, o `desabilitado`
deixa de somar `recarregando` enquanto `marcandoTodas` (andamento só no `carregando`, #134; o C-17 continua valendo
fora da própria ação), e o fim do "Marcar todas/estas" devolve o foco ao contêiner se ele estava no botão; (iv) o
`button.dwhub-notificacao-abrir[aria-busy="true"]` entra nas regras de giro de `catalogo.css` (~:4151 e ~:4155).

**Task 11c — o teste do vazio na API** · **Agente:** `ts-implementador` + `implementador-api.md` · **Modelo:** haiku
(troca de asserção) · **Files:** `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts` · **Portão:**
`bun --env-file=.env.test.local test src/notificacao/usecases/NotificacaoUsecases.test.ts` + a prova vermelha.
No teste "recusa tipos vazio e não marca nada", trocar `expect(error).toBeTruthy()` por
`expect(error).toBeInstanceOf(ZodError)` (`import { ZodError } from 'zod'`; é o que o `HttpError.ts:22-23` mapeia para
400 `ENTRADA_INVALIDA`), como `hub/usecases/FilaDoFinanceiro.test.ts:155-157`. Prova vermelha: tirar o `.min(1)` do
usecase e a guarda `length === 0` do repositório → o teste tem de falhar (não é mais `ZodError`, ou não há erro);
desfazer.

---

### Task 8: Portões e revisão antes da PR

**Agente:** `ts-verificador` (portões) e `ts-revisor` (revisão), despachados pela orquestradora
**Modelo:** haiku (verificador) / opus (revisor), os padrões dos papéis
**Portão:** os do `projeto.md` sobre a branch, com código de saída
**Critérios:** todos os C-n com a task e o teste que os prova (auditoria de completude)

- [ ] **Step 1: Os portões**

```bash
# de packages/api
bun x tsc -p tsconfig.json --noEmit && bun test src/notificacao
# de packages/site
bun x tsc --noEmit && bun test lib/auth lib/hub && bun test components && bun test app
PLAYWRIGHT_CHANNEL=chrome bun x playwright test -c playwright.filtros.config.ts e2e/central-de-notificacoes.spec.ts e2e/navbar-a-1024.spec.ts --workers=1  # cópia na 3150, apagada no fim
# da raiz
bun run lint
```

Expected: todos saem 0. Não diga que terminou sem ter rodado estes comandos e lido a saída.

- [ ] **Step 2: `/revisar-pr`** sobre o diff contra a `main` (CLAUDE.md, obrigatório antes de abrir a PR). O que
  procede vira `fix: address the review of #N` com teste; o que fica como está leva uma linha de justificativa.

- [ ] **Step 3: PR** só quando pedirem. Descrição em inglês, sem rodapé de IA. Na descrição, diga que **não há
  migration** e que a ordem de deploy é indiferente: com o sinal `naoLidasPorTipo`, cada lado tolera a versão no ar do
  outro (o site novo com a API antiga deixa o "Marcar estas" desligado).
