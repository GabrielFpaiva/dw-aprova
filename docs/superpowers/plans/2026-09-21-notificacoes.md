# Notificações — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** fila de notificações do Hub, nascida dos eventos de auditoria, com e-mail por preferência enviado depois do commit.

**Architecture:** `shared/notificacao` deriva as notificações dentro de `gravarEventos` (mesma transação da ação) e despacha os e-mails no fim do `Handler.execute` (outbox: a linha nasce `PENDENTE`). O módulo `src/notificacao` expõe as leituras e escritas da central (`G02`) e das preferências (`G04`).

**Tech Stack:** Bun, Hono, Drizzle (Postgres local na 5437), tsyringe-neo, zod 4, `bun test`.

**Spec:** `docs/superpowers/specs/2026-09-21-notificacoes-design.md`

## Global Constraints

- Domínio em português, infraestrutura em inglês; texto ao usuário em português. Commits em inglês, sem `Co-Authored-By`.
- Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.
- Teste antes da implementação.
- Schema só por migration do Drizzle (`bun run migrate:create`), aplicada no local com `DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5437/postgres bun run migrate:dev`.
- Testes rodam de `packages/api` com `env -u DATABASE_URL -u SUPABASE_URL bun test <arquivo>` e `PATH="$HOME/.bun/bin:$PATH"`.
- `shared/` não importa de `src/<módulo>`.
- Nada de dado de cliente no e-mail; texto interpolado em HTML passa por escape.
- Repositórios do módulo novo são Drizzle nos três modos, como `hub/registry.ts` ("o lado de leitura é a consulta"): a tabela só é preenchida pelo gancho de auditoria, que é Drizzle.

---

### Task 1: Tabelas e migration 0016

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/notificacao.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts` (export)
- Create (gerado): `packages/api/src/shared/db/drizzle/migrations/0016_*.sql` + snapshot
- Create: `packages/api/src/shared/notificacao/enums.ts`
- Modify: `packages/api/tests/support/semear.ts` (`TABELAS` ganha `notificacao`, `preferencia_notificacao` no topo)
- Test: `packages/api/src/shared/db/drizzle/schema/notificacao.constraints.test.ts`

**Interfaces — Produces:**
- tabelas `notificacao`, `preferencia_notificacao`; enums `tipoNotificacao`, `estadoEmailNotificacao`, `frequenciaEmail`
- `shared/notificacao/enums.ts`: `TIPOS_NOTIFICACAO`, `type TipoNotificacao`, `type EstadoEmail`, `FREQUENCIAS_EMAIL`, `type FrequenciaEmail` (derivados de `enumValues` do schema — o schema não importa alias, para o drizzle-kit carregar sem resolver `@shared`)

- [ ] **Step 1: teste de constraint** — insere usuário (`semearEquipeCompleta`), um `evento_auditoria` e duas `notificacao` com o mesmo `(evento_auditoria_id, destinatario_id)`; espera violação `notificacao_evento_destinatario_unico`. Segundo caso: `preferencia_notificacao` sem `tipos_sem_email` nasce com `{}` e `NA_HORA`.
- [ ] **Step 2: rodar e ver falhar** (tabela não existe).
- [ ] **Step 3: schema**

```ts
export const tipoNotificacao = pgEnum('tipo_notificacao', [
	'DOCUMENTO_PARA_REVISAR', 'PENDENCIA_DO_CORRESPONDENTE', 'INTERESSE_NOVO',
	'SOLICITACAO_ADMINISTRATIVA', 'PROCESSO_PARADO', 'RETORNO_DA_CAIXA', 'CLIENTE_SEM_CONTATO',
])
export const estadoEmailNotificacao = pgEnum('estado_email_notificacao', [
	'DESLIGADO', 'PENDENTE', 'AGUARDANDO_RESUMO', 'ENVIADO', 'FALHOU',
])
export const frequenciaEmail = pgEnum('frequencia_email', ['NA_HORA', 'RESUMO_DIARIO'])

export const notificacao = pgTable('notificacao', {
	id: uuid('id').primaryKey(),
	destinatarioId: uuid('destinatario_id').notNull().references(() => usuario.id, { onDelete: 'cascade' }),
	tipo: tipoNotificacao('tipo').notNull(),
	titulo: text('titulo').notNull(),
	descricao: text('descricao').notNull(),
	entidade: text('entidade').notNull(),
	entidadeId: uuid('entidade_id').notNull(),
	clienteId: uuid('cliente_id'),
	eventoAuditoriaId: uuid('evento_auditoria_id').notNull().references(() => eventoAuditoria.id),
	lidaEm: timestamp('lida_em', { withTimezone: true }),
	email: estadoEmailNotificacao('email').notNull(),
	emailTentadoEm: timestamp('email_tentado_em', { withTimezone: true }),
	criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
}, t => [
	uniqueIndex('notificacao_evento_destinatario_unico').on(t.eventoAuditoriaId, t.destinatarioId),
	index('notificacao_destinatario_idx').on(t.destinatarioId, t.criadaEm),
	index('notificacao_nao_lidas_idx').on(t.destinatarioId).where(sql`${t.lidaEm} is null`),
	index('notificacao_email_a_enviar_idx').on(t.email)
		.where(sql`${t.email} in ('PENDENTE', 'AGUARDANDO_RESUMO', 'FALHOU')`),
]).enableRLS()

export const preferenciaNotificacao = pgTable('preferencia_notificacao', {
	usuarioId: uuid('usuario_id').primaryKey().references(() => usuario.id, { onDelete: 'cascade' }),
	tiposSemEmail: tipoNotificacao('tipos_sem_email').array().notNull().default(sql`'{}'`),
	frequencia: frequenciaEmail('frequencia').notNull().default('NA_HORA'),
	atualizadaEm: timestamp('atualizada_em', { withTimezone: true }).notNull().defaultNow(),
}).enableRLS()
```

- [ ] **Step 4:** `bun run migrate:create`, conferir o SQL (enums, FKs, índices parciais, RLS), aplicar no local, rodar o teste → PASS.
- [ ] **Step 5: commit** `feat(notificacao): add the notification and preference tables`

### Task 2: Decisão do e-mail pela preferência

**Files:**
- Create: `packages/api/src/shared/notificacao/preferencia.ts`
- Test: `packages/api/src/shared/notificacao/preferencia.test.ts`

**Interfaces — Produces:**
- `interface Preferencia { tiposSemEmail: readonly TipoNotificacao[]; frequencia: FrequenciaEmail }`
- `const PREFERENCIA_PADRAO: Preferencia` = `{ tiposSemEmail: [], frequencia: 'NA_HORA' }`
- `decidirEmail(tipo: TipoNotificacao, preferencia?: Preferencia): EstadoEmail`

- [ ] **Step 1: testes** — sem preferência → `PENDENTE`; tipo em `tiposSemEmail` → `DESLIGADO` (mesmo com `RESUMO_DIARIO`); outro tipo com `RESUMO_DIARIO` → `AGUARDANDO_RESUMO`.
- [ ] **Step 2:** falhar. **Step 3:** implementar:

```ts
export function decidirEmail(tipo: TipoNotificacao, preferencia: Preferencia = PREFERENCIA_PADRAO): EstadoEmail {
	if (preferencia.tiposSemEmail.includes(tipo)) return 'DESLIGADO'
	if (preferencia.frequencia === 'RESUMO_DIARIO') return 'AGUARDANDO_RESUMO'
	return 'PENDENTE'
}
```

- [ ] **Step 4:** passar. **Step 5: commit** `feat(notificacao): decide the e-mail state from the user's preference`

### Task 3: Regras e derivação dentro de `gravarEventos`

**Files:**
- Create: `packages/api/src/shared/notificacao/textos.ts` (rótulos de documento, solicitação e retorno; `CLIENTE_SEM_NOME`)
- Create: `packages/api/src/shared/notificacao/regras.ts`
- Create: `packages/api/src/shared/notificacao/derivar.ts`
- Modify: `packages/api/src/shared/auditoria/gravar.ts` — `gravarEventos` passa a devolver `Promise<string[]>`
- Test: `packages/api/src/shared/notificacao/derivar.test.ts`

**Interfaces:**
- Consumes: `decidirEmail`, tabelas da Task 1, `EventoPendente`.
- Produces:
  - `interface AutorDoEvento { tipo: 'USUARIO' | 'CLIENTE' | 'SISTEMA'; id: string | null; nome: string | null }`
  - `interface Aviso { tipo: TipoNotificacao; titulo: string; descricao: string; destinatarios: readonly string[] }`
  - `REGRAS_POR_ACAO: Partial<Record<AcaoAuditada, Regra>>`, `type Regra = (evento: EventoPendente, autor: AutorDoEvento, tx: Transaction) => Promise<Aviso | null>`
  - `derivarNotificacoes(evento, eventoId, autor, tx): Promise<string[]>` — ids que ficaram `PENDENTE`
  - `gravarEventos(...)`: `Promise<string[]>` (ids pendentes de todos os eventos)

Regras (tabela da spec):

| ação | guarda | destinatários | título / descrição |
|---|---|---|---|
| `confirmar_anexo`, `confirmar_documento_do_onboarding` | `situacao === 'AGUARDANDO_REVISAO'` e `retomada !== true` | `negociacao.correspondente_id` do documento; senão `ADMIN_GERAL` ativos | `Documento para revisar` / `{rótulo} de {cliente}, anexado por {autor.nome}` ou `, enviado pelo cliente` |
| `registrar_retorno` `EXIGENCIA` | processo existe | `negociacao.corretor_id` | `Retorno da Caixa com exigência` / `{cliente} · a Caixa pediu correção` |
| `registrar_retorno` outros | processo existe | idem | `Financiamento aprovado` · `Financiamento recusado` · `Contrato emitido` / `{cliente} · {empreendimento} · {bloco} · {número}` |
| `registrar_interesse` | interesse existe | `interesse.corretor_id`; senão `ADMIN_GERAL` ativos | `Interesse novo` / `{cliente} · {unidade}` |
| `abrir_solicitacao` | — | `ADMIN_GERAL` ativos | `Solicitação administrativa` / `{autor.nome} pediu {troca de unidade · cancelamento · liberação de acesso} para {cliente}` |

`derivarNotificacoes`: regra → aviso → destinatários sem duplicata e sem `autor.id` → só `usuario.ativo` → lê `preferencia_notificacao` deles → insere com `decidirEmail` → devolve os ids `PENDENTE`. Linha ausente (Mock sem banco) faz a regra devolver `null`.

`gravar.ts`: gera `eventoId = randomUUID()` antes do insert, chama `derivarNotificacoes(evento, eventoId, { tipo, id, nome }, tx)` depois, acumula os ids. Transação em memória: não deriva.

- [ ] **Step 1: testes** (`derivar.test.ts`, integração, chamando `db.transaction(tx => gravarEventos([...], ctx, publico, tx))` com dados semeados):
  1. `abrir_solicitacao` por corretor → admin recebe `SOLICITACAO_ADMINISTRATIVA` com `Corretor de Teste pediu cancelamento para Thiago Souza`; o corretor não recebe.
  2. admin é o autor → ninguém recebe.
  3. admin inativo → ninguém recebe.
  4. `registrar_interesse` (ctx do cliente, público) → corretor recebe `Thiago Souza · Parque das Flores · A · 101`.
  5. `registrar_retorno` `EXIGENCIA` → corretor recebe `PENDENCIA_DO_CORRESPONDENTE`; `APROVACAO` → `RETORNO_DA_CAIXA` "Financiamento aprovado".
  6. `confirmar_anexo` com negociação com correspondente → correspondente; documento sem negociação → admin; `confirmar_documento_do_onboarding` com `retomada: true` → ninguém; pelo cliente → "enviado pelo cliente".
  7. preferência com o tipo desligado → linha `DESLIGADO`, id não devolvido; `RESUMO_DIARIO` → `AGUARDANDO_RESUMO`; sem preferência → `PENDENTE` e id devolvido.
  8. erro depois do `gravarEventos` na mesma transação → nenhuma notificação.
- [ ] **Step 2:** falhar. **Step 3:** implementar `textos.ts`, `regras.ts`, `derivar.ts`, `gravar.ts`.
- [ ] **Step 4:** passar; rodar `Handler.auditoria.test.ts` e `cobertura.test.ts` (não podem quebrar).
- [ ] **Step 5: commit** `feat(notificacao): derive notifications from audit events in the same transaction`

### Task 4: Despacho do e-mail depois do commit

**Files:**
- Create: `packages/api/src/shared/notificacao/email.ts` (`emailDaNotificacao(para, titulo): EnvioDeEmail`, com escape)
- Create: `packages/api/src/shared/notificacao/despacho.ts` (`DespachoDeNotificacoes`, `definirDespacho`, `despacharNotificacoes`)
- Create: `packages/api/src/shared/notificacao/index.ts`
- Modify: `packages/api/src/shared/types/ExecutionContext.ts` (`notificacoesPendentes?: string[]`)
- Modify: `packages/api/src/shared/types/Handler.ts` (fila no `execute`, `auditar` acumula)
- Modify: `packages/api/src/shared/registry.ts` (token nos três modos)
- Modify: `packages/api/src/index.ts` (`definirDespacho(container.resolve(DespachoDeNotificacoes))`)
- Modify: `packages/api/tests/support/TestBed.ts` (define o despacho do container do teste, ou `null`)
- Test: `packages/api/src/shared/notificacao/despacho.test.ts`

**Interfaces — Produces:**
- `class DespachoDeNotificacoes { constructor(email: EmailProvider); despachar(ids: readonly string[]): Promise<void> }` — nunca lança
- `definirDespacho(d: DespachoDeNotificacoes | null): void`, `despacharNotificacoes(ids): Promise<void>`

`Handler.execute`:

```ts
const abreFila = !ctx.tx && !ctx.notificacoesPendentes
if (!abreFila) return this.executarComAuditoria(parsed, ctx)
const fila: string[] = []
try {
	return await this.executarComAuditoria(parsed, { ...ctx, notificacoesPendentes: fila })
} finally {
	await despacharNotificacoes(fila)
}
```

`executarComAuditoria` é o corpo atual (ramo `somente-leitura` e ramo `registra`). `auditar` faz `ctx.notificacoesPendentes?.push(...await gravarEventos(...))`.

Por que um despacho global definido na inicialização: o `Handler` não recebe dependência por construtor e não sabe de qual container veio; em produção é o container raiz, no teste é o filho do `TestBed`. É o mesmo tipo de estado de módulo de `eventosEmMemoria`.

- [ ] **Step 1: testes** (usecase de teste como em `Handler.auditoria.test.ts`, com `name = 'abrir_solicitacao'`, gravando um `empreendimento` e auditando; TestBed com `SHARED_REGISTRY` e um `EmailProvider` trocável):
  1. sem preferência → `MockEmailProvider.enviados` tem 1 envio para o admin, assunto `DW Aprova · Solicitação administrativa`, corpo sem o nome do cliente; linha `ENVIADO` com `email_tentado_em`.
  2. **preferência bloqueia o e-mail**: admin com o tipo desligado → notificação existe, `DESLIGADO`, nada enviado.
  3. **falha no e-mail não desfaz a ação**: `EmailProvider` que lança → `execute` resolve, `empreendimento` e evento gravados, notificação `FALHOU`.
  4. erro depois do `auditar` → `execute` rejeita, nenhuma notificação, nada enviado.
  5. usecase aninhado com `ctx.tx` → só o de fora despacha, uma vez.
  6. `emailDaNotificacao` escapa `<script>` no título.
- [ ] **Step 2:** falhar. **Step 3:** implementar. **Step 4:** passar + suíte inteira.
- [ ] **Step 5: commit** `feat(notificacao): send the e-mail after commit and record the outcome`

### Task 5: Módulo `notificacao` — central e preferências

**Files:**
- Create: `packages/api/src/notificacao/errors/index.ts` (`ApplicationErrors = 'NOTIFICACAO_NAO_ENCONTRADA'`)
- Create: `packages/api/src/notificacao/repositories/{NotificacaoRepository,DrizzleNotificacaoRepository,PreferenciaRepository,DrizzlePreferenciaRepository,index}.ts`
- Create: `packages/api/src/notificacao/usecases/{ListarNotificacoes,MarcarNotificacaoComoLida,MarcarTodasComoLidas,VerPreferencias,EditarPreferencias,index}.ts`
- Create: `packages/api/src/notificacao/registry.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts` (três ações)
- Modify: `packages/api/src/shared/auditoria/cobertura.test.ts` (módulo novo na lista)
- Test: `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`

**Interfaces — Produces:**
- `NotificacaoRepository`: `listar(destinatarioId, filtro: { naoLidas: boolean; tipos?: TipoNotificacao[] }, pagina: { limite; offset }, tx?)`, `contar(destinatarioId, tx?) → { total; naoLidas; porTipo }`, `lidaEm(id, destinatarioId, tx?) → { lidaEm: Date | null } | null`, `marcarLida(id, destinatarioId, tx?)`, `marcarTodasLidas(destinatarioId, tx?) → number`
- `PreferenciaRepository`: `buscar(usuarioId, tx?) → Preferencia | null`, `salvar(usuarioId, Preferencia, tx?)` (upsert)
- usecases com `name`: `listar_notificacoes`, `marcar_notificacao_como_lida`, `marcar_todas_como_lidas`, `ver_preferencias_de_notificacao`, `editar_preferencias_de_notificacao`; `papeis = PAPEIS_INTERNOS`
- ações em `DADOS_POR_ACAO`: `marcar_notificacao_como_lida: { retomada: boolean }`, `marcar_todas_como_lidas: { quantidade: number }`, `editar_preferencias_de_notificacao: { tiposSemEmail: string[]; frequencia: string }`

- [ ] **Step 1: testes**: lista só as próprias, mais nova primeiro; `naoLidas=true` e `tipos` filtram; contagem com `porTipo`; marcar a de outro → `NOTIFICACAO_NAO_ENCONTRADA`; marcar duas vezes mantém o primeiro `lida_em` e audita `retomada: true`; marcar todas devolve a quantidade e audita; preferências sem linha devolvem tudo ligado e `NA_HORA`; editar grava `tipos_sem_email` e audita; `CLIENTE` recusado.
- [ ] **Step 2:** falhar. **Step 3:** implementar. **Step 4:** passar + `cobertura.test.ts`.
- [ ] **Step 5: commit** `feat(notificacao): add the notification center and e-mail preference usecases`

### Task 6: Rotas

**Files:**
- Create: `packages/api/src/notificacao/handlers/{internal,index}.ts`
- Modify: `packages/api/src/index.ts` (registry e rotas)
- Test: `packages/api/src/notificacao/handlers/rotas.test.ts`

Rotas: `GET /notificacoes`, `POST /notificacoes/lidas`, `GET /notificacoes/preferencias`, `PUT /notificacoes/preferencias`, `PATCH /notificacoes/:id/lida` (`NOTIFICACAO_NAO_ENCONTRADA: 404`). As fixas antes de `/:id`.

- [ ] **Step 1: teste** — todas existem e exigem sessão (401), no molde de `hub/handlers/rotas.test.ts`.
- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: commit** `feat(notificacao): expose the notification routes to the Hub`

### Task 7: Validação e fechamento

- [ ] `bun run tsc`, `bun run lint`, `bun run test` (em `packages/api`, banco local) — números registrados.
- [ ] Atualizar a spec se algo mudou durante a implementação (seção "Revisado durante a implementação").
- [ ] Não abrir PR nem dar push sem o usuário pedir.
