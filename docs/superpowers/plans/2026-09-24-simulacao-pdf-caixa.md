# Simulação a partir do PDF da Caixa — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o correspondente sobe o PDF do simulador da Caixa, a API lê os campos, ele confere e
salva; o PDF fica preso à simulação, e o corretor abre e baixa o PDF dos processos dele, sem
finalidade e sem carimbo, mas auditado. O `fgts` sai da simulação.

**Architecture:** colunas novas e nulas em `simulacao`, mais a tabela filha
`simulacao_proponente`, numa migration só (`0035`). A leitura é um port
(`LeitorDeSimulacaoCaixa`) com a implementação `unpdf`, que casa rótulo e valor pela posição. O
upload segue os dois passos do `documento` (URL assinada no bucket de documentos, prefixo
`simulacao/<processoId>/`), mas a linha só nasce no "Salvar". O download é um usecase próprio,
separado do `BaixarDocumento` de propósito.

**Tech Stack:** Bun 1.4, Hono, Drizzle (Postgres 5437), Zod 4, tsyringe-neo, `unpdf` 1.8
(novo), `pdf-lib` (já existe, gera o fixture), Next/React no site, Storybook + `bun fidelity`.

**Spec:** `docs/superpowers/specs/2026-09-24-simulacao-pdf-caixa-design.md`, com a seção "O que
mudou com o #74" (M1–M12) valendo sobre o texto antigo.

## Global Constraints

- Testes só de dentro de `packages/api`, com `bun test`. **Nunca** `bun run test` da raiz.
- Neste ambiente o `public` da 5437 é de outro agente: a suíte roda num schema próprio,
  `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres?options=-c%20search_path%3Ddw_simulacao_pdf'`,
  migrado pela cópia de `scripts/migrar-no-schema.ts` que pula o `cron.schedule`
  (`/Users/gabrielfernandes/.claude/jobs/802f6101/tmp/migrar.ts`). A falha de
  `rotinas.constraints.test.ts > o pg_cron tem os quatro jobs` é da base e esperada.
- Schema só por migration do Drizzle (`bun x drizzle-kit generate`); uma migration só, a `0035`.
- `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação: a `0035` só acrescenta o rótulo.
- Todo import de token de DI leva `// biome-ignore lint/style/useImportType: token de DI em runtime`.
  `biome check --write` só nos caminhos tocados.
- Commits em inglês, `feat(financiamento): ...`, sem `Co-Authored-By`. Sem push, sem PR.
- Papéis: `ADMIN_GERAL` continua; nada vira `DONO`.
- O PDF real da cliente não entra no repo; o fixture é sintético, gerado no teste com `pdf-lib`.
- O cliente vem do processo, nunca do PDF (comentário no código).
- Download da simulação: sem finalidade, sem carimbo, auditado em `entidade: 'simulacao'`.
- Fora do recorte: o mesmo `PROCESSO_NAO_ENCONTRADO` (404), nunca 403.
- Nada de nascimento, renda, valor ou nome de arquivo em log ou auditoria.
- Texto: aparado, até 120 caracteres. Dinheiro `numeric(12,2)`. Percentual `numeric(5,2)`, 0–100.
- Os pontos 3 e 4 do "Em aberto" não são decididos: `registrarSimulacao` continua aceitando
  qualquer etapa viva.

## Review Focus

1. **Duplo clique no "Salvar"** com a mesma chave: tem de dar uma simulação só. O índice único em
   `pdf_chave` vira `PDF_JA_USADO` (409). Teste na Task 5.
2. **Chave de outro processo** mandada à mão no corpo (`simulacao/<outro>/<uuid>.pdf`): tem de dar
   `PDF_INVALIDO` na leitura e no registro, e o banco recusa mesmo se o usecase deixasse passar
   (check `simulacao_pdf_do_processo`). Testes nas Tasks 2 e 5.
3. **PDF que declara `application/pdf` mas não é PDF** (bytes sem `%PDF-`): `PDF_INVALIDO`, sem
   chegar ao leitor. Teste na Task 5.
4. **Simulação antiga, sem PDF e sem campos novos**: continua sendo lida por todas as telas e
   pelo `ObterProcesso`, e o download responde `PDF_DA_SIMULACAO_INEXISTENTE`. Testes nas Tasks
   2, 6 e 8.
5. **Rótulo que o leitor não acha**: o campo volta em `naoEncontrados`, sem derrubar a leitura, e
   a C04 mostra o campo vazio com erro. Testes nas Tasks 3 e 9.

---

## Estrutura de arquivos

**API — `packages/api/src/`**

| Arquivo | O quê |
|---|---|
| `shared/db/drizzle/schema/financiamento.ts` | colunas novas de `simulacao`, `simulacaoProponente`, sem `fgts` |
| `shared/db/drizzle/schema/notificacao.ts` | `SIMULACAO_PRONTA` no enum |
| `shared/db/drizzle/migrations/0035_simulacao_pdf.sql` | a migration |
| `financiamento/entities/Simulacao.ts` | a entidade com os campos, proponentes, perguntas e PDF |
| `financiamento/objects/leitor/*` | o port, o agrupador puro, o `unpdf` e o mock |
| `financiamento/objects/conferirPdfDaSimulacao.ts` | a conferência do arquivo (passos 3 e 5) |
| `financiamento/usecases/IniciarPdfDaSimulacao.ts` | passo 1 |
| `financiamento/usecases/LerPdfDaSimulacao.ts` | passo 3 |
| `financiamento/usecases/RegistrarSimulacao.ts` | passo 5, com o PDF |
| `financiamento/usecases/BaixarPdfDaSimulacao.ts` | o download sem ritual |
| `financiamento/usecases/ObterProcesso.ts` | `CORRETOR` |
| `shared/notificacao/regras.ts` | `simulacaoPronta` |
| `hub/repositories/*` | desempate e campos nos quatro leitores; B04 e B08 |
| `titular/*` | o `fgts` sai da cópia |
| `tests/support/pdfDaSimulacao.ts` | o gerador do fixture sintético |

**Site — `packages/site/`**

| Arquivo | O quê |
|---|---|
| `components/hub/correspondente/CadastrarSimulacao.tsx` | as duas abas, os campos novos, sem FGTS |
| `components/hub/correspondente/conectadas/CadastrarSimulacaoConectada.tsx` | os passos 1–5 |
| `lib/hub/simulacao.ts` | conversões de/para a API, testáveis sem React |
| `components/hub/corretor/Negociacao.tsx` e `conectadas/NegociacaoConectada.tsx` | Ver/Baixar PDF, "Simulação pronta" |
| `components/hub/corretor/Clientes.tsx` | o selo `SIMULACAO_PRONTA` |
| `lib/hub/alertas.ts` | o rótulo da G04 |
| `admin/conectadas/ProcessoConectada.tsx`, `correspondente/conectadas/processo.ts`, stories | sem FGTS |

---

### Task 1: O `fgts` sai (código, leitores, cópia do titular, site e testes)

A coluna só cai na migration da Task 2. Aqui a coluna ainda existe no schema, mas nenhum código
a lê nem a escreve. O banco tem um default a acrescentar para os inserts continuarem passando até
a Task 2: `fgts` ganha `.default('0')` só nesta task (a Task 2 remove a coluna inteira).

**Files:**
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.ts` (default temporário)
- Modify: `packages/api/src/financiamento/entities/Simulacao.ts`, `usecases/schemas.ts`
- Modify: `packages/api/src/financiamento/entities/Financiamento.test.ts`, `usecases/FinanciamentoUsecases.test.ts`
- Modify: `packages/api/src/hub/repositories/DrizzleLeiturasDoCorrespondente.ts`, `DrizzleLeiturasDoHub.ts`, `LeiturasDoHub.ts`
- Modify: `packages/api/src/hub/usecases/ProcessoDoCorrespondente.ts`, `DetalheDoProcesso.ts`
- Modify: `packages/api/src/titular/repositories/DrizzleLeiturasDaCopia.ts`, `LeiturasDaCopia.ts`, `titular/objects/PdfLibMontadorDaCopia.ts` e os dois testes
- Modify: `packages/api/tests/support/financiamento.ts`, `tests/support/hub.ts`, `scripts/seed-demo-correspondente.ts`
- Modify (site): `CadastrarSimulacao.tsx`, `CadastrarSimulacao.stories.tsx`, `CadastrarSimulacaoConectada.tsx`, `correspondente/conectadas/processo.ts`, `admin/conectadas/ProcessoConectada.tsx`, `admin/ProcessoCaixa.stories.tsx`

**Interfaces:**
- Produces: `ValoresSimulacao` sem `fgts`; `SimulacaoLida` e `DetalheDoProcessoLido['simulacao']` sem `fgts`.

- [ ] **Step 1: Teste que falha.** Em `Financiamento.test.ts`, acrescente:

```ts
it('a simulação não tem fgts: o FGTS é documento do cliente (Gabriel, 23/09)', () => {
	const s = Simulacao.criar({ ...valores, processoId: ids.processo, registradaPor: ids.usuario })
	expect('fgts' in s.toProps()).toBe(false)
})
```

e tire `fgts` do objeto `valores` do teste e da lista de campos monetários (linha ~148). Em
`PdfLibMontadorDaCopia.test.ts`, troque a expectativa `'FGTS de R$ 8.000,00'` por
`expect(texto).not.toContain('FGTS de')`.

- [ ] **Step 2: Rodar e ver falhar.** `cd packages/api && DATABASE_URL=… bun test src/financiamento/entities src/titular/objects` → FAIL (`fgts` ainda nos props; a cópia ainda escreve "FGTS de").

- [ ] **Step 3: Implementar.** Remover `fgts` de: `ValoresSimulacao` e da lista do `restore`
(`Simulacao.ts`); `ValoresInput` (`schemas.ts`); os `select`/mapeamentos de
`DrizzleLeiturasDoCorrespondente.ts` (~265–285) e `DrizzleLeiturasDoHub.ts` (~889, ~924); os tipos de
`LeiturasDoHub.ts` (`DetalheDoProcessoLido.simulacao`, `SimulacaoLida`); os schemas Zod de
`ProcessoDoCorrespondente.ts:49` e `DetalheDoProcesso.ts:37`; a cópia do titular (o `select` de
`DrizzleLeiturasDaCopia.ts:82`, o mapeamento `:176`, o tipo `LeiturasDaCopia.ts:58` e a frase de
`PdfLibMontadorDaCopia.ts:175`, que fica
`` `Simulação de ${quando(s.em)}: imóvel de …, subsídio de ${reais(s.subsidio)}, financiamento de …` ``);
os helpers de teste e o seed. No schema, `fgts: dinheiro('fgts').default('0')` — temporário.

No site: tirar `'fgts'` de `CampoDaSimulacao`, a linha `['fgts', 'FGTS', PiggyBank]` (a linha 3 do
formulário fica `[['valorFinanciado', 'Valor financiado', Landmark]]`), `fgts` de `VAZIO` e
`DINHEIRO`, dos tipos de `processo.ts` e `ProcessoConectada.tsx`, a linha `{ rotulo: 'FGTS', … }`
da A08 e os `'R$ 21.300'` das duas stories.

- [ ] **Step 4: Rodar e ver passar.** A mesma linha do Step 2, mais `bun x tsc -p tsconfig.json --noEmit`
em `packages/api` e `packages/site`.

- [ ] **Step 5: Commit.** `feat(financiamento): drop fgts from simulacao — FGTS is a client document`.

---

### Task 2: Schema, migration `0035` e a entidade `Simulacao`

**Files:**
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/notificacao.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0035_simulacao_pdf.sql` (+ snapshot, journal)
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.constraints.test.ts`
- Modify: `packages/api/src/financiamento/entities/Simulacao.ts`, `Financiamento.test.ts`
- Modify: `packages/api/src/financiamento/repositories/{SimulacaoRepository,DrizzleSimulacaoRepository,MockSimulacaoRepository,Repositories.test}.ts`
- Modify: `packages/api/src/financiamento/usecases/schemas.ts`
- Modify: `packages/api/tests/support/financiamento.ts` (`valores` completos), `tests/support/hub.ts` (`criarSimulacao`)

**Interfaces:**
- Produces (em `financiamento/entities/Simulacao.ts`):

```ts
export interface PerguntasDaSimulacao {
	fgtsTresAnos: boolean
	subsidioAnterior: boolean
	relacionamentoCaixa: boolean
	servidorPublico: boolean
	creditoSalarioOuPrevidencia: boolean
	maisDeUmComprador: boolean
	loteAlienado: boolean
}
export const PERGUNTAS = [
	'fgtsTresAnos', 'subsidioAnterior', 'relacionamentoCaixa', 'servidorPublico',
	'creditoSalarioOuPrevidencia', 'maisDeUmComprador', 'loteAlienado',
] as const satisfies readonly (keyof PerguntasDaSimulacao)[]
export interface ProponenteDaSimulacao { nascimento: string; renda: string; participacaoPct: string }
export interface PdfDaSimulacao { chave: string; tipo: 'application/pdf'; tamanhoBytes: number }
/** O que o correspondente confere e salva — e o formato que o leitor devolve (parcial). */
export interface ValoresSimulacao {
	valorAvaliacao: string; valorUnidade: string; valorFinanciado: string; entrada: string; subsidio: string
	cotaMaximaPct: string; comprometimentoRendaPct: string
	prazoMeses: number; prazoMaximoMeses: number | null; carenciaMeses: number | null
	sistemaAmortizacao: string; seguradora: string | null; tipoPagamento: string | null
	parcelaEstimada: string; jurosNominais: string; jurosEfetivos: string; descontoJurosPct: string | null
	tipoPessoa: string | null; tipoFinanciamento: string | null; cidade: string | null
	itemProduto: string; rendaConsiderada: string; prazoConstrucaoMeses: number | null
	/** `aaaa-mm-dd`: quando a Caixa simulou, não quando foi lançada (`registradaEm`). */
	dataSimulacao: string
	proponentes: ProponenteDaSimulacao[]
	perguntas: PerguntasDaSimulacao
}
/** As colunas novas são nulas: a simulação antiga (antes de 24/09) continua válida. */
export type SimulacaoProps = {
	id: string; processoId: string; registradaPor: string; registradaEm: Date
	valorUnidade: string; rendaConsiderada: string; entrada: string; subsidio: string
	valorFinanciado: string; prazoMeses: number; parcelaEstimada: string
	valorAvaliacao: string | null; cotaMaximaPct: string | null; comprometimentoRendaPct: string | null
	prazoMaximoMeses: number | null; carenciaMeses: number | null; sistemaAmortizacao: string | null
	seguradora: string | null; tipoPagamento: string | null; jurosNominais: string | null
	jurosEfetivos: string | null; descontoJurosPct: string | null; tipoPessoa: string | null
	tipoFinanciamento: string | null; cidade: string | null; itemProduto: string | null
	prazoConstrucaoMeses: number | null; dataSimulacao: string | null
	proponentes: ProponenteDaSimulacao[]; perguntas: PerguntasDaSimulacao | null; pdf: PdfDaSimulacao | null
}
Simulacao.criar(v: ValoresSimulacao & { processoId: string; registradaPor: string; pdf: PdfDaSimulacao }): Simulacao
Simulacao.restore(p: SimulacaoProps): Simulacao
simulacao.processoId: string; simulacao.pdf: PdfDaSimulacao | null; simulacao.dataSimulacao: string | null
export const chaveDoPdfDaSimulacao = (processoId: string, arquivoId: string) => `simulacao/${processoId}/${arquivoId}.pdf`
export const ehChaveDoPdfDoProcesso = (chave: string, processoId: string): boolean
```

- `SimulacaoRepository` ganha `findById(id: string, tx?): Promise<Simulacao | null>`. O desempate
  de `listarDoProcesso`/`vigenteDoProcesso` continua `registrada_em desc, id desc`.
- `usecases/schemas.ts`: `ValoresInput` (todos os campos de `ValoresSimulacao`, soltos: strings,
  números, `null` onde é opcional, `proponentes` e `perguntas`), e `SimulacaoOutput` =
  `SimulacaoProps` sem `pdf`, mais `temPdf: boolean`. `simulacaoParaSaida(s: Simulacao)` monta a saída.

- [ ] **Step 1: Testes que falham** (em `Financiamento.test.ts`, bloco `describe('Simulacao · campos do PDF')`):
  - cada obrigatório de `criar` com o valor que o viola → `SIMULACAO_INVALIDA` com `{ campo }`:
    `valorAvaliacao: '1.000,00'`, `cotaMaximaPct: '100.01'`, `comprometimentoRendaPct: '-1'`,
    `sistemaAmortizacao: '   '`, `jurosNominais: 'x'.repeat(121)`, `itemProduto: ''`,
    `dataSimulacao: '31/02/2026'` e `'2026-02-31'`, `prazoMaximoMeses: 421`, `carenciaMeses: -1`,
    `prazoConstrucaoMeses: 1.5`, `perguntas.servidorPublico: undefined`;
  - `proponentes: []` → `{ campo: 'proponentes' }`; proponente com `participacaoPct: '0'` e `'100.5'`,
    `renda: '-1'`, `nascimento: '1990-13-01'` → `{ campo: 'proponentes.0.<campo>' }`;
  - opcionais em `null` passam; texto é aparado (`'  PRICE / TR  '` → `'PRICE / TR'`) e
    percentual é normalizado (`'80'` → `'80.00'`);
  - sem `pdf`, ou `pdf.chave` de outro processo → `{ campo: 'pdf' }`;
  - `restore` de linha antiga (todos os novos `null`, `proponentes: []`, `perguntas: null`,
    `pdf: null`) passa;
  - "valor mal formado vindo do leitor é recusado do mesmo jeito que o digitado": o mesmo
    `'R$ 1.234,56'` em `valorUnidade` dá o mesmo erro em `criar` com `valores` do fixture do leitor
    e com `valores` digitados.

  Em `financiamento.constraints.test.ts`: `simulacao_proponente` recusa `participacao_pct = 0`,
  `renda < 0` e a mesma `(simulacao_id, ordem)`; `simulacao` recusa `cota_maxima_pct = 101`,
  `pdf_chave` de outro processo, `pdf_chave` sem `pdf_tipo`, duas linhas com a mesma `pdf_chave`;
  apagar a simulação apaga os proponentes (cascade).

  Em `Repositories.test.ts` (contrato Mock e Drizzle): anexar com dois proponentes e ler de volta
  em ordem (`ordem` 1, 2), perguntas e PDF iguais; `findById`; duas simulações com o mesmo
  `registradaEm` → a vigente é a de maior `id`.

- [ ] **Step 2: Rodar e ver falhar.**

- [ ] **Step 3: Schema.** Em `financiamento.ts`, `simulacao` perde `fgts` e ganha:

```ts
const dinheiroOpcional = (nome: string) => numeric(nome, { precision: 12, scale: 2 })
const percentual = (nome: string) => numeric(nome, { precision: 5, scale: 2 })
// …colunas…
valorAvaliacao: dinheiroOpcional('valor_avaliacao'),
cotaMaximaPct: percentual('cota_maxima_pct'),
comprometimentoRendaPct: percentual('comprometimento_renda_pct'),
prazoMaximoMeses: integer('prazo_maximo_meses'),
carenciaMeses: integer('carencia_meses'),
sistemaAmortizacao: text('sistema_amortizacao'),
seguradora: text('seguradora'),
tipoPagamento: text('tipo_pagamento'),
jurosNominais: text('juros_nominais'),
jurosEfetivos: text('juros_efetivos'),
descontoJurosPct: percentual('desconto_juros_pct'),
tipoPessoa: text('tipo_pessoa'),
tipoFinanciamento: text('tipo_financiamento'),
cidade: text('cidade'),
itemProduto: text('item_produto'),
prazoConstrucaoMeses: integer('prazo_construcao_meses'),
dataSimulacao: date('data_simulacao'),
fgtsTresAnos: boolean('fgts_tres_anos'),
subsidioAnterior: boolean('subsidio_anterior'),
relacionamentoCaixa: boolean('relacionamento_caixa'),
servidorPublico: boolean('servidor_publico'),
creditoSalarioOuPrevidencia: boolean('credito_salario_ou_previdencia'),
maisDeUmComprador: boolean('mais_de_um_comprador'),
loteAlienado: boolean('lote_alienado'),
pdfChave: text('pdf_chave'),
pdfTipo: text('pdf_tipo'),
pdfTamanhoBytes: integer('pdf_tamanho_bytes'),
```

com os checks `simulacao_valores_check` (sem `fgts`), `simulacao_percentuais_check` (os três entre
0 e 100), `simulacao_meses_check` (`prazo_maximo_meses between 1 and 420`, `carencia_meses >= 0`,
`prazo_construcao_meses >= 0`, cada um `is null or …`), `simulacao_textos_check` (cada texto
`is null or (length(x) between 1 and 120 and x = btrim(x))`), `simulacao_pdf_check` (as três
colunas nulas juntas ou preenchidas juntas, `pdf_tipo = 'application/pdf'`, `pdf_tamanho_bytes > 0`),
`simulacao_pdf_do_processo` (`pdf_chave is null or pdf_chave like 'simulacao/' || processo_id::text || '/%'`)
e o índice `simulacao_pdf_chave_unico` (único, `where pdf_chave is not null`). E a tabela:

```ts
export const simulacaoProponente = pgTable(
	'simulacao_proponente',
	{
		simulacaoId: uuid('simulacao_id').notNull().references(() => simulacao.id, { onDelete: 'cascade' }),
		ordem: integer('ordem').notNull(),
		nascimento: date('nascimento').notNull(),
		renda: numeric('renda', { precision: 12, scale: 2 }).notNull(),
		participacaoPct: numeric('participacao_pct', { precision: 5, scale: 2 }).notNull(),
	},
	t => [
		primaryKey({ columns: [t.simulacaoId, t.ordem] }),
		check('simulacao_proponente_check', sql`${t.ordem} >= 1 and ${t.renda} >= 0 and ${t.participacaoPct} > 0 and ${t.participacaoPct} <= 100`),
	],
).enableRLS()
```

Em `notificacao.ts`, `'SIMULACAO_PRONTA'` no fim do enum, com o comentário "o corretor é avisado
de cada simulação registrada (spec da simulação por PDF, decisão 10)". Acrescentar
`simulacao_proponente` a `TABELAS` de `tests/support/semear.ts` (antes de `negociacao`).

- [ ] **Step 4: Migration.** O drizzle-kit pergunta "renomeou ou criou?" quando a mesma tabela perde
e ganha coluna, e o prompt não roda fora de TTY. Então gerar em dois tempos: primeiro só a
remoção de `fgts` e a troca do check (`bun x drizzle-kit generate --name simulacao_pdf`), depois o resto
(`--name simulacao_pdf_b`); juntar o SQL do segundo no fim do primeiro, apagar o segundo arquivo
e a entrada 36 do `_journal.json`, e usar o snapshot do segundo como `0035_snapshot.json`
(trocando o `prevId` dele pelo `id` do `0034_snapshot.json`). Conferir que o SQL final tem o
`ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'SIMULACAO_PRONTA'` e nenhum uso do rótulo.
Aplicar no schema de teste com o migrador do tmp.

- [ ] **Step 5: Entidade.** Validação por campo, lançando `new BaseError('SIMULACAO_INVALIDA', { campo })`
(e `valor` só para dinheiro, como hoje — nunca nascimento nem renda de proponente):

```ts
const DINHEIRO = /^\d{1,10}(\.\d{1,2})?$/
const PERCENTUAL = /^\d{1,3}(\.\d{1,2})?$/
const DATA = /^(\d{4})-(\d{2})-(\d{2})$/
function dataValida(v: string) {
	const m = DATA.exec(v)
	if (!m) return false
	const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!))
	return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!
}
```

`criar` confere os obrigatórios (não nulos) e o PDF (`ehChaveDoPdfDoProcesso`, tipo, tamanho), e
chama `restore`. `restore` valida o formato de tudo que não é nulo, apara textos, normaliza
dinheiro e percentual com `toFixed(2)`, e numera nada — a `ordem` é o índice + 1, dada pelo
repositório.

- [ ] **Step 6: Repositórios.** Drizzle: `anexar` insere a linha (props achatados: `perguntas` vira
as sete colunas, `pdf` vira `pdf_chave/pdf_tipo/pdf_tamanho_bytes`) e os proponentes com
`ordem = i + 1`, na mesma `tx`; a leitura faz um `select` de `simulacao` e um de
`simulacao_proponente` `where simulacao_id in (…) order by simulacao_id, ordem`, e monta os props
(`perguntas` nulo quando `fgts_tres_anos` é nulo). Mock: guarda props e ordena igual.

- [ ] **Step 7: `schemas.ts`.** `ValoresInput` com os campos novos; `SimulacaoOutput` sem `pdf` e
com `temPdf`; `ObterProcesso` passa a mapear com `simulacaoParaSaida`.

- [ ] **Step 8: Rodar e ver passar** a suíte de `src/financiamento` e `src/shared/db`.

- [ ] **Step 9: Commit.** `feat(financiamento): store every field of the Caixa simulator PDF (migration 0035)`.

---

### Task 3: O leitor do PDF (`LeitorDeSimulacaoCaixa`)

**Files:**
- Create: `packages/api/src/financiamento/objects/leitor/LeitorDeSimulacaoCaixa.ts` (port e tipos)
- Create: `packages/api/src/financiamento/objects/leitor/lerItens.ts` (o agrupador puro)
- Create: `packages/api/src/financiamento/objects/leitor/UnpdfLeitorDeSimulacaoCaixa.ts`
- Create: `packages/api/src/financiamento/objects/leitor/MockLeitorDeSimulacaoCaixa.ts`
- Create: `packages/api/src/financiamento/objects/leitor/index.ts`
- Create: `packages/api/tests/support/pdfDaSimulacao.ts` (fixture sintético)
- Test: `packages/api/src/financiamento/objects/leitor/lerItens.test.ts`, `UnpdfLeitorDeSimulacaoCaixa.test.ts`
- Modify: `packages/api/package.json`, `bun.lock` (`unpdf`)

**Interfaces:**

```ts
export interface ItemDeTexto { str: string; x: number; y: number; largura: number }
export type CamposLidos = Partial<Omit<ValoresSimulacao, 'perguntas'>> & { perguntas?: Partial<PerguntasDaSimulacao> }
export interface LeituraDaSimulacao {
	campos: CamposLidos
	/** Chaves de `ValoresSimulacao` ('perguntas.servidorPublico', 'proponentes') que ficaram sem valor. */
	naoEncontrados: string[]
}
export abstract class LeitorDeSimulacaoCaixa {
	/** Lança `PDF_NAO_RECONHECIDO` quando não é o PDF do simulador. */
	abstract ler(bytes: Uint8Array): Promise<LeituraDaSimulacao>
}
export function lerItens(itens: readonly ItemDeTexto[]): LeituraDaSimulacao  // lança PDF_NAO_RECONHECIDO
export const TOTAL_DE_CAMPOS: number  // o "Y" de "Lido: X de Y campos"
// tests/support/pdfDaSimulacao.ts
export const VALORES_DO_FIXTURE: ValoresSimulacao
export function itensDoFixture(opcoes?: OpcoesDoFixture): ItemDeTexto[]
export async function gerarPdfDaSimulacao(opcoes?: OpcoesDoFixture): Promise<Uint8Array>
export interface OpcoesDoFixture { semTitulo?: boolean; textoNaSegundaPagina?: boolean; semRotulo?: string[] }
```

**Como `lerItens` lê** (o layout da seção 2 da spec):
1. O texto da página (itens juntados) precisa ter "SIMULAÇÃO - Simula Operação Imobiliária" e
   "RESULTADO DA SIMULAÇÃO" (sem caixa, espaços colapsados). Sem um dos dois, `PDF_NAO_RECONHECIDO`.
2. **Rótulos.** Cada item que termina em ":" é o fim de um rótulo. Tenta-se ele sozinho, e ele
   com um e dois fragmentos logo acima (a no máximo 12 pt de distância, borda direita a ±6 pt:
   os rótulos são alinhados à direita). Vale a junção mais longa que casa com um rótulo conhecido
   (comparação sem caixa e sem os dois-pontos). Os itens usados viram "de rótulo".
3. **Valor.** Os itens que não são de rótulo, na faixa de y do rótulo (±4 pt; do fragmento de baixo
   ao de cima quando o rótulo quebra), cujo x começa até 15 pt à direita da borda do rótulo; a
   linha junta os itens seguintes até o próximo item de rótulo. O "Item de Produto" também junta
   as linhas de baixo na mesma coluna de valor até o próximo rótulo da coluna.
4. **Conversão** por formato (dinheiro `R$ 1.234,56` ou `1.234,56`; percentual `80%`, `29,87%`,
   `0,5%`; participação `60.00%`; meses `420 meses` ou `420`; data `dd/mm/aaaa`; texto até 120).
   Valor que não converte vira "não encontrado". Rótulo achado sem valor: opcional vira `null`,
   obrigatório vira "não encontrado".
5. **Repetidos do bloco de baixo** servem de reserva quando o de cima falta: "Entrada",
   "Financiamento", "Prazo de Amortização", "Carência", "Sistema". "Valor do Imóvel" e "Data de
   Nascimento" não são usados (o primeiro é ambíguo entre avaliação e compra e venda).
6. **Proponentes:** a linha com "Data de Nascimento" e "Renda Individual" é o cabeçalho; as linhas
   abaixo até "N item(ns) encontrado(s)" têm data, dinheiro e participação.
7. **Perguntas:** cada uma é achada pelo começo do texto; a resposta é o primeiro "Sim"/"Não"
   entre o começo dela e o começo da próxima.

- [ ] **Step 1: `bun add unpdf`** em `packages/api` (feito: 1.8.1).
- [ ] **Step 2: Fixture.** `tests/support/pdfDaSimulacao.ts` monta a lista de itens (rótulos à
  direita em x=160 e x=433, valores em 164 e 437, fonte 8, linhas a cada 18 pt), com "Valor do" /
  "Financiamento/Empréstimo:", "Valor do Subsídio" / "(Complemento):" e "Valor de Compra e
  Venda/Saldo" / "Devedor Portabilidade:" em duas linhas, "Item de Produto" com valor em duas
  linhas, "Prazo de Construção" e "Carência" vazios, dois proponentes e as sete perguntas (uma
  quebrando linha, com a resposta na linha de baixo). `gerarPdfDaSimulacao` desenha esses itens com
  `pdf-lib` (Helvetica), mais uma página 2 vazia. Valores inventados: nenhum vem do PDF real.
- [ ] **Step 3: Testes que falham** (`lerItens.test.ts`, sobre `itensDoFixture()` e sobre listas
  escritas à mão): o fixture campo a campo contra `VALORES_DO_FIXTURE`; rótulo em duas linhas;
  item de produto em duas linhas; campos vazios (`prazoConstrucaoMeses: null`, sem entrar em
  `naoEncontrados`); juros com ponto guardado como texto; participação com ponto; percentual com
  vírgula e com uma casa; rótulo ausente (`semRotulo: ['Valor de Avaliação:']`) volta em
  `naoEncontrados` e não derruba o resto; sem título → `PDF_NAO_RECONHECIDO`. E
  `UnpdfLeitorDeSimulacaoCaixa.test.ts`: o PDF gerado lido de ponta a ponta igual a
  `VALORES_DO_FIXTURE`; texto na página 2 → `PDF_NAO_RECONHECIDO`; bytes que não são PDF →
  `PDF_NAO_RECONHECIDO`.
- [ ] **Step 4: Rodar e ver falhar.**
- [ ] **Step 5: Implementar** `lerItens` e o `Unpdf` (`getDocumentProxy`, `getTextContent` de cada
  página; itens vazios fora; `transform[4]`/`transform[5]` e `width`). O `Mock` devolve
  `resultado` (público, para o teste configurar) ou lança `PDF_NAO_RECONHECIDO` com `reconhece = false`.
  Comentário no port: **o PDF não identifica o cliente** — nada do que o leitor devolve diz de
  quem é; o cliente é sempre o do processo em que o arquivo subiu.
- [ ] **Step 6: Rodar e ver passar.**
- [ ] **Step 7: Commit.** `feat(financiamento): read the Caixa simulator PDF by label position (unpdf)`.

---

### Task 4: Conferência do arquivo e os passos 1 e 3 (`IniciarPdfDaSimulacao`, `LerPdfDaSimulacao`)

**Files:**
- Create: `packages/api/src/financiamento/objects/conferirPdfDaSimulacao.ts`
- Create: `packages/api/src/financiamento/usecases/IniciarPdfDaSimulacao.ts`, `LerPdfDaSimulacao.ts`
- Modify: `financiamento/errors/index.ts`, `usecases/index.ts`, `registry.ts`, `handlers/internal.ts`
- Modify: `shared/auditoria/acoes.ts` (`iniciar_pdf_da_simulacao: z.object({})`)
- Test: `packages/api/src/financiamento/usecases/PdfDaSimulacao.test.ts`

**Interfaces:**

```ts
// errors: ApplicationErrors += 'PDF_INVALIDO' | 'PDF_NAO_ENVIADO' | 'PDF_NAO_RECONHECIDO' | 'PDF_JA_USADO'
//   | 'PDF_DA_SIMULACAO_INEXISTENTE' | 'ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO' | 'ARQUIVO_ACIMA_DO_LIMITE'
export async function conferirPdfDaSimulacao(
	storage: DocumentoStorage, processoId: string, chave: string,
): Promise<{ bytes: Uint8Array; pdf: PdfDaSimulacao }>
// POST /processos-caixa/:id/simulacoes/pdf  { contentType: 'application/pdf', tamanhoBytes } → 201 { chave, url, expiraEm }
// POST /processos-caixa/:id/simulacoes/pdf/leitura  { chave } → { campos, naoEncontrados, total }
```

`conferirPdfDaSimulacao`: `ehChaveDoPdfDoProcesso` ou `PDF_INVALIDO`; `storage.baixar`
(`ARQUIVO_NAO_ENCONTRADO` → `PDF_NAO_ENVIADO`); `contentType === 'application/pdf'`, tamanho entre
1 e `TETO_DE_ARQUIVO_BYTES`, e os bytes começando por `%PDF-`, senão `PDF_INVALIDO`.

`IniciarPdfDaSimulacao` (`registra`, `[CORRESPONDENTE]`): na transação, confere o limite vigente
(`limiteDeArquivoVigenteMb`), carrega pelo `carregarProcessoDoCliente(…, escrita = true)`, exige o
processo vivo (`TRANSICAO_DE_PROCESSO_INVALIDA`), gera `chaveDoPdfDaSimulacao(p.id, new Id().value)`
e audita `{}` em `processo_caixa`; fora dela, assina a URL de envio.

`LerPdfDaSimulacao` (`somente-leitura`, `[CORRESPONDENTE]`): carrega com `escrita = true`, confere o
arquivo e roda o leitor. Devolve `total: TOTAL_DE_CAMPOS`.

HTTP: `PDF_INVALIDO` 422, `PDF_NAO_RECONHECIDO` 422, `PDF_NAO_ENVIADO` 409, `ARQUIVO_ACIMA_DO_LIMITE` 422.

- [ ] **Step 1: Testes que falham** (Mock, `prepararFinanciamento('mock')` mais `SHARED_REGISTRY` para
  `DocumentoStorage`; o arquivo "subido" é posto em `MockDocumentoStorage.enviados`): iniciar
  devolve chave com o prefixo do processo e audita `{}`; o corretor e outro correspondente
  recebem `NAO_AUTORIZADO`/`PROCESSO_NAO_ENCONTRADO`; processo encerrado não inicia; acima do
  limite → `ARQUIVO_ACIMA_DO_LIMITE`. Ler: chave de outro processo → `PDF_INVALIDO`; nada subido
  → `PDF_NAO_ENVIADO`; bytes sem `%PDF-` → `PDF_INVALIDO`; `text/plain` → `PDF_INVALIDO`; leitor que
  não reconhece → `PDF_NAO_RECONHECIDO`; o caminho feliz devolve o `resultado` do mock.
- [ ] **Step 2–4:** ver falhar, implementar, ver passar.
- [ ] **Step 5: Commit.** `feat(financiamento): upload and read the simulation PDF before saving`.

---

### Task 5: `RegistrarSimulacao` com o PDF

**Files:**
- Modify: `financiamento/usecases/RegistrarSimulacao.ts`, `handlers/internal.ts`
- Modify: `shared/auditoria/acoes.ts` (`registrar_simulacao: { etapa, comPdf: boolean }`)
- Test: `financiamento/usecases/PdfDaSimulacao.test.ts`, `FinanciamentoUsecases.test.ts`, `handlers/Financiamento.http.test.ts`

**Interfaces:** `POST /processos-caixa/:id/simulacoes` com `ValoresInput & { pdf: string }` → 201 `{ id }`.

Ordem: carrega o processo no alcance (fora de transação), confere o arquivo (rede, fora de
transação), e na transação recarrega, `registrarSimulacao()`, `Simulacao.criar({ …input, pdf })`,
anexa, salva e audita `{ etapa, comPdf: true }`. Violação de `simulacao_pdf_chave_unico` →
`PDF_JA_USADO` (409; acrescentar a constraint em `shared/db/UniqueViolation.ts`). Comentário no
usecase: **grava o que o correspondente conferiu, não o que o leitor achou**, e **o cliente é o do
processo, nunca o do PDF** (o nome do arquivo tem o nome do cliente, e ele não é lido nem guardado).

- [ ] **Step 1: Testes que falham:** registrar com PDF grava as colunas do arquivo e os campos;
  "A nunca vira B" — o PDF subido no processo de A, mandado no registro do processo de B, dá
  `PDF_INVALIDO` e nada é gravado em B; PDF que não subiu → `PDF_NAO_ENVIADO`; mesma chave duas
  vezes → a segunda `PDF_JA_USADO` e uma simulação só (Review Focus 1); sem `pdf` no corpo → 400.
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit.** `feat(financiamento): a simulation is saved with its Caixa PDF`.

---

### Task 6: O corretor alcança o processo e baixa o PDF

**Files:**
- Modify: `financiamento/usecases/ObterProcesso.ts` (`[CORRESPONDENTE, CORRETOR, ADMIN_GERAL]`)
- Create: `financiamento/usecases/BaixarPdfDaSimulacao.ts`
- Modify: `usecases/index.ts`, `registry.ts`, `handlers/internal.ts`, `shared/auditoria/acoes.ts` (`baixar_pdf_da_simulacao: z.object({})`)
- Test: `financiamento/handlers/Financiamento.http.test.ts`, `financiamento/usecases/DownloadsLadoALado.test.ts`

**Interfaces:** `POST /simulacoes/:id/pdf` (`resposta: 'arquivo'`) → bytes, `simulacao-<aaaa-mm-dd>.pdf`, `application/pdf`.

`BaixarPdfDaSimulacao` (`registra`, `[CORRESPONDENTE, CORRETOR, ADMIN_GERAL]`): `findById`; sem
simulação ou fora do recorte → `PROCESSO_NAO_ENCONTRADO` (o mesmo erro, para não confirmar que o id
existe); sem PDF → `PDF_DA_SIMULACAO_INEXISTENTE`; baixa fora de transação
(`ARQUIVO_NAO_ENCONTRADO` → `ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO`); audita
`{ entidade: 'simulacao', entidadeId, clienteId, dados: {} }` numa transação curta; devolve os bytes
**como estão**. O comentário no topo explica os dois caminhos (F:69-76, decisão de 23/09): o
corretor mostra a simulação ao cliente o tempo todo, e o ritual do C07 atrapalharia mais do que
protegeria; e que o evento fica em `simulacao`, não em `processo_caixa`, para não zerar o relógio
do "processo parado" nem entrar na trilha.

- [ ] **Step 1: Testes que falham:**
  - HTTP: a tabela de papéis ganha `ObterProcesso: [CORRESPONDENTE, CORRETOR, ADMIN_GERAL]` e
    `BaixarPdfDaSimulacao`, `IniciarPdfDaSimulacao`, `LerPdfDaSimulacao`; o corretor da negociação
    abre o processo (200), outro corretor recebe 404 `PROCESSO_NAO_ENCONTRADO`, nunca 403.
  - `DownloadsLadoALado.test.ts` (integração, com `MockCarimbador` para ver se carimbou): **dois
    `it` lado a lado** — "o PDF da simulação sai sem finalidade e sem carimbo, e a auditoria
    registra" (chamado sem `finalidade`; bytes idênticos ao guardado; `carimbador.chamadas` vazio;
    um evento `baixar_pdf_da_simulacao` com `dados = {}`; nenhuma linha em `evento_documento`) e
    "o documento do cliente continua exigindo finalidade e saindo carimbado" (sem finalidade →
    erro de validação; com finalidade → carimbou, `evento_documento` com a finalidade). O
    comentário do `describe` diz que a diferença é de propósito.
  - Corretor de outra negociação → `PROCESSO_NAO_ENCONTRADO`; id inexistente → o mesmo;
    simulação antiga sem PDF → `PDF_DA_SIMULACAO_INEXISTENTE`.
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit.** `feat(financiamento): the broker opens the process and downloads the simulation PDF without the C07 ritual`.

---

### Task 7: A notificação `SIMULACAO_PRONTA`

**Files:**
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Test: `packages/api/src/shared/notificacao/derivar.test.ts`
- Modify (site): `packages/site/lib/hub/alertas.ts`, `alertas.test.ts`

Regra `simulacaoPronta` em `REGRAS_POR_ACAO.registrar_simulacao`: lê o corretor e a unidade da
negociação pelo processo; título "Simulação pronta"; descrição `juntar(cliente, unidadeDescrita)`;
destinatários `responsavelOuAdministradores(corretorId)`; `alvo: { entidade: 'negociacao', entidadeId }`
(o corretor abre a B08, não a C02). O e-mail já sai só com o título (`emailDaNotificacao`).
Site: `SIMULACAO_PRONTA: { titulo: 'Simulação pronta', detalhe: 'O correspondente registrou a simulação de um cliente seu' }` no fim de `TIPOS_DA_G04`.

- [ ] **Step 1: Testes que falham:** registrar a simulação avisa o corretor da negociação; corretor
  inativo → os administradores; o e-mail não leva o nome do cliente; a notificação aponta para a
  negociação. Site: o teste da G04 passa a esperar `SIMULACAO_PRONTA` no fim.
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit.** `feat(notificacao): warn the broker when a simulation is ready`.

---

### Task 8: As leituras do Hub (desempate, B04 e B08)

**Files:**
- Modify: `hub/repositories/LeiturasDoHub.ts` (`ETAPAS_DO_CLIENTE` + `SIMULACAO_PRONTA` na aba `EM_NEGOCIACAO`; `FinanciamentoDaNegociacaoLido.simulacao`)
- Modify: `hub/repositories/DrizzleLeiturasDoCorretor.ts` (`carteiraDe` e `financiamentoEPendencia`)
- Modify: `hub/repositories/DrizzleLeiturasDoCorrespondente.ts` (desempate `id desc`; `limiteDeArquivoMb`), `DrizzleLeiturasDoHub.ts` (desempate)
- Modify: `hub/usecases/NegociacaoDoCorretor.ts`, `ProcessoDoCorrespondente.ts`
- Test: `hub/usecases/CarteiraDoCorretor.test.ts`, `NegociacaoDoCorretor.test.ts`, `ProcessoDoCorrespondente.test.ts`, `Financiamentos.test.ts`

Desempate da vigente nos quatro leitores: `order by s.registrada_em desc, s.id desc` (a C02 hoje
usa `s.id` asc; a A08 e a B08 não desempatam). B08: `simulacao: { id, registradaEm, temPdf } | null`
lida no mesmo `lateral`. B04: `when neg.processo_etapa = 'SIMULACAO' then 'SIMULACAO_PRONTA'` logo
depois de `espera_documento`. C02: `limiteDeArquivoMb` (a C04 escreve "PDF · até N MB").

- [ ] **Step 1: Testes que falham:** duas simulações com o mesmo `registrada_em` → a vigente é a de
  maior id na C02, na A08 e na B08; a B08 traz `temPdf` true/false; a B04 mostra
  `SIMULACAO_PRONTA` com o processo em `SIMULACAO` e conta em `EM_NEGOCIACAO`; volta a
  `FINANCIAMENTO` depois do envio; a C02 traz `limiteDeArquivoMb`.
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit.** `feat(hub): simulation-ready badge, PDF flag and one tie-break for the current simulation`.

---

### Task 9: A C04 com o PDF

**Files:**
- Create: `packages/site/lib/hub/simulacao.ts`, `simulacao.test.ts`
- Modify: `packages/site/components/hub/correspondente/CadastrarSimulacao.tsx`, `.stories.tsx`
- Modify: `packages/site/components/hub/correspondente/conectadas/CadastrarSimulacaoConectada.tsx`, `processo.ts`
- Modify: `packages/site/components/hub/catalogo.css` (só com tokens)

**Interfaces (`lib/hub/simulacao.ts`):**

```ts
export type CampoDaSimulacao = /* os escalares de ValoresSimulacao */
export type FormularioDaSimulacao = Record<CampoDaSimulacao, string> & {
	proponentes: { nascimento: string; renda: string; participacao: string }[]
	perguntas: Record<Pergunta, boolean | null>
}
export function formularioDaLeitura(campos: CamposLidos): { formulario: FormularioDaSimulacao; doPdf: Set<string> }
export function corpoDoFormulario(f: FormularioDaSimulacao, pdf: string): { corpo: unknown } | { erros: Partial<Record<string, string>> }
export function erroDoCampo(erro: ErroDaApi): { campo: string; mensagem: string } | null
```

A tela: `Abas` com "Anexar PDF da Caixa" (primeira) e "Dados da simulação"; na de anexo, a área
"PDF · até N MB" (como a B09), e os estados "lendo", "lido" ("Lido: X de Y campos" e a lista do que
faltou) e "não reconhecido"; ao ler, vai para a aba de dados. Na de dados: Resultado, Proponentes
(lista, "Adicionar proponente"), Dados da operação e as sete perguntas em Sim/Não; campo vindo do PDF
leva a ajuda "do PDF"; campo não encontrado fica vazio com erro. Um botão "Salvar simulação" fora
das abas. O FGTS não volta.

- [ ] **Step 1: Testes que falham** (`simulacao.test.ts`): a leitura vira formulário com os
  valores formatados e a marca "do PDF"; o formulário vira o corpo da API (dinheiro
  `'R$ 185.000,00'` → `'185000.00'`, data `'20/09/2026'` → `'2026-09-20'`, percentual
  `'29,87'` → `'29.87'`); campo obrigatório vazio → erro nele; `SIMULACAO_INVALIDA` com
  `campo: 'proponentes.1.renda'` vira erro no proponente 2.
- [ ] **Step 2–4.** Stories: `Padrao` (dados, com `fidelity.pen = 'YjEGi'`), `AnexoLido` e
  `AnexoNaoReconhecido` (sem `fidelity`: o pen não desenha a aba — spec §8).
- [ ] **Step 5: Commit.** `feat(hub): C04 reads the Caixa PDF and fills the simulation`.

---

### Task 10: B08 e B04 no site

**Files:**
- Modify: `packages/site/components/hub/corretor/Negociacao.tsx`, `Negociacao.stories.tsx`, `conectadas/NegociacaoConectada.tsx`
- Modify: `packages/site/components/hub/corretor/Clientes.tsx`
- Modify: `packages/site/lib/hub/api.ts` (se preciso, `baixarArquivo` já serve)

B08: `financiamento.simulacao`; "Situação" = "Simulação pronta" quando `etapa === 'SIMULACAO'` e há
simulação; com `temPdf`, os botões "Ver PDF" (abre o blob numa aba) e "Baixar PDF" (salva
`simulacao-<data>.pdf`), os dois por `baixarArquivo('/simulacoes/:id/pdf', {})`. B04:
`SIMULACAO_PRONTA: { rotulo: 'Simulação pronta', tom: 'info' }`.

- [ ] **Step 1:** story da B08 com a simulação pronta (sem `fidelity`: o pen não desenha); o
  `tsc` do site acusa o mapa da B04 incompleto antes do rótulo.
- [ ] **Step 2–4.**
- [ ] **Step 5: Commit.** `feat(hub): broker sees "Simulação pronta" and opens the simulation PDF`.

---

### Task 11: Verificação

- [ ] `cd packages/api && DATABASE_URL=<schema isolado> bun test --timeout 30000` — tudo verde, fora
  a falha conhecida do `pg_cron`.
- [ ] `bun x tsc -p tsconfig.json --noEmit` em `packages/api` e `packages/site`.
- [ ] `bun x biome check --diagnostic-level=error .` na raiz (o escopo do CI; sem `--write`).
- [ ] `bun fidelity --group correspondente`, `--group corretor` e `--pen wv05h`: anotar as
  divergências e dizer quais vêm do `.pen` não atualizado (C04 `YjEGi` nó `bJVHu`, A08 `wv05h` nó
  `nDMWi`).
- [ ] O `.pen`: `get_app_state`; só editar se o arquivo aberto for o desta worktree.
