# LGPD · Pedidos do titular (entrega 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a fila de pedidos do titular no Hub (A15/A16 e diálogos), com prazo de 15 dias corridos e pausa, histórico append-only, correção de dados com aviso ao correspondente, e a resposta enviada por e-mail e anexada ao pedido.

**Architecture:** agregado novo `packages/api/src/titular/` no padrão de `solicitacao/` (entidade com máquina de estados, repositório abstrato + Mock + Drizzle, um usecase por ação, `registry.ts`, `handlers/internal.ts`). A entidade acumula os eventos de histórico da transição; o repositório grava o pedido e insere os eventos na mesma transação. Leituras da fila e do detalhe em `hub/` (`LeiturasDoHub`, SQL direto). E-mail ao titular depois do commit, fora da transação, com o resultado gravado em `pedido_titular.resposta_email`. No site, componente de apresentação + story com `parameters.fidelity` + conectada, por tela.

**Tech Stack:** Bun, Hono, Drizzle, tsyringe-neo, zod 4, Resend (`EmailProvider`), Next 16, Storybook + régua de fidelidade, Pencil MCP.

**Spec:** `docs/superpowers/specs/2026-09-23-pedidos-do-titular-design.md`

## Global Constraints

- Domínio em português, infra em inglês. Commits em inglês, **sem `Co-Authored-By`** (há hook).
- `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes` em todo import de token de DI.
- Teste antes da implementação na entidade e nos usecases.
- **Testes só de dentro de `packages/api`**, nunca da raiz (o `.env` da raiz é o remoto). Banco de teste:
  Postgres do Railway, database `pablo`, **schema próprio `dw_aprova_titular`** (outra sessão usa
  `dw_aprova` e as baterias se truncam). Arquivo `packages/api/.env.test.local` (gitignored) com
  `DATABASE_URL=postgresql://…/pablo?options=-c%20search_path%3Ddw_aprova_titular` e `TESTE_NA_NUVEM=1`.
  Rodar: `bun --env-file=.env.test.local test <caminho>`. Migrar: `bun --env-file=.env.test.local scripts/migrar-no-schema.ts`.
- `biome check --write` só nos caminhos tocados; o gate é `bun x biome check --diagnostic-level=error <caminhos>`.
- Auditoria sem texto livre nem valor de dado pessoal. Histórico da correção guarda só **nomes** de campo.
- Telas: nenhum valor arbitrário de Tailwind; divergência se resolve com token.

---

## Fatia 1 — banco e domínio

### Task 1: Ambiente de teste no schema próprio

**Files:**
- Create: `packages/api/.env.test.local` (copiar de `C:/Users/detup/Desktop/dw-aprova/packages/api/.env.test.local`, trocando `dw_aprova` por `dw_aprova_titular` no `search_path`)

- [ ] **Passo 1:** conferir que `.env.test.local` está no `.gitignore` (`git check-ignore packages/api/.env.test.local` imprime o caminho).
- [ ] **Passo 2:** criar o schema: `bun -e "import pg from 'pg'; const c=new pg.Client(process.env.DATABASE_URL); await c.connect(); await c.query('create schema if not exists dw_aprova_titular'); await c.end()" --env-file=.env.test.local` de dentro de `packages/api`.
- [ ] **Passo 3:** `bun --env-file=.env.test.local scripts/migrar-no-schema.ts` — todas as migrations da main aplicadas.
- [ ] **Passo 4:** `bun --env-file=.env.test.local test src/solicitacao` passa (linha de base). Sem commit (arquivo ignorado).

### Task 2: Schema e migration

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/titular.ts`
- Modify: `schema/index.ts` (exporta), `schema/cliente.ts` (`endereco: varchar('endereco', { length: 300 })`), `schema/notificacao.ts` (`'AVISO_LGPD'` no fim de `tipoNotificacao`)
- Create: migration gerada `migrations/00NN_*.sql` + trigger manual no fim
- Test: `packages/api/src/shared/db/drizzle/schema/titular.constraints.test.ts` (modelo: `rotinas.constraints.test.ts`)

**Interfaces — Produces:**
```ts
export const tipoPedidoTitular = pgEnum('tipo_pedido_titular', ['COPIA', 'CORRECAO', 'ELIMINACAO', 'COMPARTILHAMENTO'])
export const estadoPedidoTitular = pgEnum('estado_pedido_titular', ['RECEBIDO', 'IDENTIDADE_CONFIRMADA', 'EM_ANALISE', 'AGUARDANDO_TITULAR', 'RESPONDIDO', 'RECUSADO'])
export const canalPedidoTitular = pgEnum('canal_pedido_titular', ['WHATSAPP', 'EMAIL', 'TELEFONE'])
export const meioConfirmacaoTitular = pgEnum('meio_confirmacao_titular', ['CONTATO_CADASTRADO', 'DOCUMENTO_CONFERIDO'])
export const motivoRecusaTitular = pgEnum('motivo_recusa_titular', ['NEGOCIACAO_EM_ANDAMENTO', 'PROCESSO_NA_CAIXA', 'CONTRATO_COM_GUARDA', 'OBRIGACAO_LEGAL', 'IDENTIDADE_NAO_CONFIRMADA'])
export const envioRespostaTitular = pgEnum('envio_resposta_titular', ['PENDENTE', 'ENVIADO', 'FALHOU', 'SEM_EMAIL'])
export const canalRespostaTitular = pgEnum('canal_resposta_titular', ['WHATSAPP', 'TELEFONE', 'PRESENCIAL'])
export const tipoEventoPedidoTitular = pgEnum('tipo_evento_pedido_titular', ['RECEBIDO', 'IDENTIDADE_CONFIRMADA', 'ANALISE_INICIADA', 'PAUSADO', 'RETOMADO', 'COMENTARIO', 'DADOS_CORRIGIDOS', 'AVISO_ENVIADO', 'RESPONDIDO', 'RECUSADO', 'RESPOSTA_REENVIADA'])
export const pedidoTitular = pgTable('pedido_titular', { id, clienteId, tipo, estado, canal, descricao: text, recebidoEm, venceEm, meioConfirmacao, pausadoEm, estadoAntesDaPausa: estadoPedidoTitular('estado_antes_da_pausa'), motivoRecusa, respostaEmail, respostaCanal, registradoPor, encerradoEm, createdAt, updatedAt }, t => [index('pedido_titular_fila_idx').on(t.estado, t.venceEm), index('pedido_titular_cliente_idx').on(t.clienteId), check(...)x5]).enableRLS()
export const eventoPedidoTitular = pgTable('evento_pedido_titular', { id, pedidoId, tipo, autorId, texto: text, dados: jsonb.notNull().default({}), em }, t => [index('evento_pedido_titular_pedido_idx').on(t.pedidoId, t.em)]).enableRLS()
```
Os cinco CHECKs estão na spec ("CHECKs no banco"). `estado_antes_da_pausa` nunca é `AGUARDANDO_TITULAR` nem estado final (sexto CHECK).

- [ ] **Passo 1: testes que falham** em `titular.constraints.test.ts`: (a) `AGUARDANDO_TITULAR` sem `pausado_em` é rejeitado; (b) `RECUSADO` sem `motivo_recusa` é rejeitado; (c) `RESPONDIDO` sem `encerrado_em` é rejeitado; (d) `SEM_EMAIL` sem `resposta_canal` é rejeitado; (e) `EM_ANALISE` sem `meio_confirmacao` é rejeitado; (f) `UPDATE`/`DELETE` em `evento_pedido_titular` falham com `DW001`.
- [ ] **Passo 2:** rodar — falha (tabela não existe).
- [ ] **Passo 3:** escrever o schema, `bun x drizzle-kit generate --config=drizzle.config.ts` de `packages/api` (**não** `migrate`), e acrescentar ao SQL gerado:
  ```sql
  CREATE TRIGGER "evento_pedido_titular_append_only"
  	BEFORE UPDATE OR DELETE ON "evento_pedido_titular"
  	FOR EACH ROW EXECUTE FUNCTION "public"."bloquear_alteracao_append_only"();--> statement-breakpoint
  REVOKE UPDATE, DELETE ON "evento_pedido_titular" FROM anon, authenticated, service_role;
  ```
  Conferir que o `ALTER TYPE "tipo_notificacao" ADD VALUE 'AVISO_LGPD'` não é usado na mesma migration.
- [ ] **Passo 4:** migrar o schema de teste e rodar — passa.
- [ ] **Passo 5: commit** `feat(titular): add the data subject request tables and the address column`.

### Task 3: Enums, erros e a entidade `PedidoDoTitular`

**Files:**
- Create: `packages/api/src/titular/enums/index.ts`, `titular/errors/index.ts`, `titular/entities/PedidoDoTitular.ts`, `titular/entities/index.ts`
- Modify: `packages/api/tsconfig.json` (alias `@titular/*`) — conferir onde os aliases estão (`grep -n "@solicitacao" packages/api/tsconfig.json`)
- Test: `packages/api/src/titular/entities/PedidoDoTitular.test.ts`

**Interfaces — Produces:**
```ts
// enums: TipoPedido, EstadoPedido, CanalPedido, MeioConfirmacao, MotivoRecusa, EnvioResposta, CanalResposta, TipoEventoPedido
// (valores = os pgEnums da Task 2), e:
export const ESTADOS_ABERTOS: ReadonlySet<EstadoPedido>   // RECEBIDO, IDENTIDADE_CONFIRMADA, EM_ANALISE, AGUARDANDO_TITULAR
export const ESTADOS_FINAIS: ReadonlySet<EstadoPedido>    // RESPONDIDO, RECUSADO
export const PRAZO_EM_DIAS = 15
export type CampoCorrigivel = 'nome' | 'email' | 'telefone' | 'endereco'

// errors
export type DomainErrors = 'PEDIDO_EM_ESTADO_INVALIDO' | 'RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO' | 'CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO' | 'RECEBIDO_EM_NO_FUTURO' | 'TEXTO_OBRIGATORIO' | 'PEDIDO_CORROMPIDO'
export type ApplicationErrors = 'PEDIDO_NAO_ENCONTRADO' | 'CLIENTE_NAO_ENCONTRADO' | 'CORRECAO_SEM_CAMPOS' | 'RESPOSTA_SEM_CANAL' | 'REENVIO_SEM_FALHA'

// entidade
export interface EventoNovo { tipo: TipoEventoPedido; autorId: string; texto: string | null; dados: Record<string, unknown>; em: Date }
export class PedidoDoTitular extends AggregateRoot {
  static registrar(p: { clienteId; tipo; canal; descricao; recebidoEm: Date; registradoPor: string }, agora?: Date): PedidoDoTitular
  static restore(props: PedidoDoTitularProps): PedidoDoTitular   // revalida os CHECKs, lança PEDIDO_CORROMPIDO
  confirmarIdentidade(meio: MeioConfirmacao, autorId: string, agora?: Date): void
  iniciarAnalise(autorId: string, agora?: Date): void
  pausar(texto: string, autorId: string, agora?: Date): void
  retomar(autorId: string, agora?: Date): void
  comentar(texto: string, autorId: string, agora?: Date): void
  registrarCorrecao(campos: CampoCorrigivel[], autorId: string, agora?: Date): void
  registrarAviso(destinatarioId: string, autorId: string, agora?: Date): void
  responder(texto: string, envio: { canal: CanalResposta | null }, autorId: string, agora?: Date): void
  recusar(motivo: MotivoRecusa, complemento: string, texto: string, envio: { canal: CanalResposta | null }, autorId: string, agora?: Date): void
  registrarEnvio(resultado: 'ENVIADO' | 'FALHOU'): void          // só de PENDENTE ou FALHOU
  registrarReenvio(autorId: string, agora?: Date): void           // exige FALHOU; volta a PENDENTE
  get estado / venceEm / respostaEmail / ...; get prazoPausado: boolean
  get eventosNovos(): readonly EventoNovo[]   // limpos pelo repositório depois do save (`marcarEventosGravados()`)
}
```
`responder`/`recusar` com `envio.canal === null` → `respostaEmail = 'PENDENTE'`; com canal → `SEM_EMAIL` e `respostaCanal`. Quem decide se o titular tem e-mail é o usecase.

- [ ] **Passo 1: testes que falham**, um `it` por regra:
  - `registrar` nasce `RECEBIDO`, `venceEm = recebidoEm + 15 × 24 h`, evento `RECEBIDO`; `recebidoEm > agora` lança `RECEBIDO_EM_NO_FUTURO`; descrição vazia lança `TEXTO_OBRIGATORIO`.
  - `confirmarIdentidade` só de `RECEBIDO`; grava o meio e evento com `dados: { meio }`.
  - `iniciarAnalise` só de `IDENTIDADE_CONFIRMADA`.
  - `pausar` de `RECEBIDO`, `IDENTIDADE_CONFIRMADA` e `EM_ANALISE`; de `AGUARDANDO_TITULAR` ou final lança `PEDIDO_EM_ESTADO_INVALIDO`; texto vazio lança `TEXTO_OBRIGATORIO`.
  - `retomar` volta ao estado guardado e soma o tempo pausado: pausa de 3 dias e 4 horas empurra `venceEm` exatamente isso; duas pausas somam.
  - `recusar` de `IDENTIDADE_CONFIRMADA` e `EM_ANALISE` com qualquer motivo; de `RECEBIDO` e de `AGUARDANDO_TITULAR` só com `IDENTIDADE_NAO_CONFIRMADA` (senão `RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO`); da pausa limpa `pausadoEm` e não mexe em `venceEm`; grava `encerradoEm`.
  - `responder` só de `EM_ANALISE`; texto vazio lança `TEXTO_OBRIGATORIO`; com canal fica `SEM_EMAIL`.
  - `registrarCorrecao` só em `CORRECAO` (`CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO`) e em `EM_ANALISE`; evento com `dados: { campos }` e **nenhum valor**.
  - `comentar` vale em pedido encerrado.
  - `registrarReenvio` só com `FALHOU`.
  - `restore` rejeita `AGUARDANDO_TITULAR` sem `pausadoEm`.
- [ ] **Passo 2:** `bun --env-file=.env.test.local test src/titular/entities` — falha.
- [ ] **Passo 3:** implementar no molde de `solicitacao/entities/Solicitacao.ts` (`criar` passa por `restore`; `private exigir(estados)`).
- [ ] **Passo 4:** passa.
- [ ] **Passo 5: commit** `feat(titular): model the data subject request and its deadline`.

### Task 4: `Cliente.corrigirDados` e o endereço

**Files:**
- Modify: `packages/api/src/cliente/entities/Cliente.ts` (campo `enderecoAtual`, getter, `corrigirDados`), `cliente/repositories/DrizzleClienteRepository.ts` e `MockClienteRepository.ts` (ler/gravar `endereco`)
- Create: `packages/api/src/shared/objects/Telefone.ts` — move o `TelefoneSchema` de `CadastrarCliente.ts` para cá e `CadastrarCliente` passa a importar daqui
- Test: `packages/api/src/cliente/entities/Cliente.test.ts` (acrescentar)

**Interfaces — Produces:**
```ts
corrigirDados(dados: { nome?: string; email?: string; telefone?: string; endereco?: string }): CampoCorrigivel[]  // devolve só os campos que mudaram de fato
get endereco(): string | null
```

- [ ] **Passo 1: teste que falha**: corrigir e-mail para o mesmo valor devolve `[]`; corrigir nome e endereço devolve `['nome', 'endereco']` e os getters mudam; `restore` com `endereco` preserva.
- [ ] **Passo 2:** falha. **Passo 3:** implementar. **Passo 4:** `bun --env-file=.env.test.local test src/cliente` passa (inclusive `CadastrarCliente.test.ts`).
- [ ] **Passo 5: commit** `feat(cliente): let the admin correct the client's data, address included`.

### Task 5: Repositório do pedido

**Files:**
- Create: `packages/api/src/titular/repositories/PedidoDoTitularRepository.ts`, `MockPedidoDoTitularRepository.ts`, `DrizzlePedidoDoTitularRepository.ts`, `index.ts`
- Test: `packages/api/src/titular/repositories/PedidoDoTitularRepository.test.ts` (roda o mesmo contrato contra Mock e Drizzle, como `SolicitacaoRepository.test.ts`)

**Interfaces — Produces:**
```ts
export abstract class PedidoDoTitularRepository {
  abstract findById(id: string, tx?: Transaction): Promise<PedidoDoTitular | null>
  findByIdForUpdate(id: string, tx: Transaction): Promise<PedidoDoTitular | null>   // Drizzle: SELECT … FOR UPDATE
  abstract save(pedido: PedidoDoTitular, tx?: Transaction): Promise<void>            // upsert do pedido + insert de eventosNovos, depois marcarEventosGravados()
  abstract eventos(pedidoId: string, tx?: Transaction): Promise<EventoGravado[]>     // para os testes de usecase
}
```

- [ ] **Passo 1: teste que falha**: salvar e recarregar preserva todos os campos; salvar duas vezes não duplica eventos; os eventos saem na ordem de `em`.
- [ ] **Passo 2–4:** falha → implementar → passa.
- [ ] **Passo 5: commit** `feat(titular): persist the request and its history`.

### Task 6: Auditoria e o aviso `AVISO_LGPD`

**Files:**
- Modify: `packages/api/src/shared/auditoria/acoes.ts` (as dez ações, em bloco `// titular`)
- Modify: `packages/api/src/shared/notificacao/preferencia.ts` (`TIPOS_OBRIGATORIOS`, `decidirEmail` devolve `PENDENTE` para eles antes de olhar a preferência)
- Modify: `packages/api/src/shared/notificacao/enums.ts` (`TIPOS_COM_PREFERENCIA = TIPOS_NOTIFICACAO.filter(t => !TIPOS_OBRIGATORIOS.includes(t))`)
- Modify: `packages/api/src/notificacao/usecases/VerPreferencias.ts`, `EditarPreferencias.ts`, `ListarNotificacoes.ts` — a G04 usa `TIPOS_COM_PREFERENCIA`; a G02 continua com todos
- Modify: `packages/api/src/shared/notificacao/regras.ts` (regra `avisoDeCorrecao` em `REGRAS_POR_ACAO.corrigir_dados_do_titular`), `textos.ts` (`rotuloCampo`)
- Test: `preferencia.test.ts`, `derivar.test.ts` (acrescentar), `cobertura.test.ts` (importa `@titular/usecases` em `MODULOS` — só depois da Task 9)

**Interfaces — Produces:**
```ts
// acoes.ts
registrar_pedido_titular: z.object({ tipo: z.string(), canal: z.string() }),
confirmar_identidade_do_titular: z.object({ meio: z.string() }),
iniciar_analise_do_pedido: z.object({}),
pausar_pedido_titular: z.object({}),
retomar_pedido_titular: z.object({}),
comentar_pedido_titular: z.object({}),
corrigir_dados_do_titular: z.object({ campos: z.array(z.string()), correspondenteId: z.string().nullable() }),
responder_pedido_titular: z.object({ tipo: z.string(), email: z.string() }),
recusar_pedido_titular: z.object({ tipo: z.string(), motivo: z.string(), email: z.string() }),
reenviar_resposta_ao_titular: z.object({}),
// regra: correspondenteId nulo → null; senão responsavelOuAdministradores(correspondenteId)
// { tipo: 'AVISO_LGPD', titulo: 'Dados do cliente corrigidos', descricao: `${nome}: ${campos por extenso} corrigidos a pedido do titular. Atualize na Caixa se já foram enviados.` }
```

- [ ] **Passo 1: testes que falham**: `decidirEmail('AVISO_LGPD', { tiposSemEmail: ['AVISO_LGPD'], frequencia: 'RESUMO_DIARIO' })` é `PENDENTE`; `derivarNotificacoes` de `corrigir_dados_do_titular` com correspondente ativo cria um `AVISO_LGPD` para ele, com correspondente inativo vai aos admins, com `correspondenteId: null` não cria nada; `VerPreferencias` não lista `AVISO_LGPD`.
- [ ] **Passo 2–4:** falha → implementar → passa (`bun --env-file=.env.test.local test src/shared/notificacao src/notificacao`).
- [ ] **Passo 5: commit** `feat(notificacao): add the mandatory LGPD notice and the titular audit actions`.

### Task 7: Usecases do fluxo

**Files:**
- Create: `packages/api/src/titular/usecases/RegistrarPedido.ts`, `ConfirmarIdentidade.ts`, `IniciarAnalise.ts`, `PausarPedido.ts`, `RetomarPedido.ts`, `ComentarPedido.ts`, `carregarPedido.ts` (helper `carregarPedido(repo, id, tx)` → `findByIdForUpdate` ou `PEDIDO_NAO_ENCONTRADO`), `index.ts`
- Test: `packages/api/src/titular/usecases/FluxoDoPedido.test.ts`

**Interfaces — Produces** (todos `papeis = [Papel.ADMIN_GERAL]`, `auditoria = 'registra'`, auditam `entidade: 'pedido_titular'`, `entidadeId: pedido.id`, `clienteId`):
```ts
RegistrarPedidoInputSchema = z.object({ clienteId: z.uuid(), tipo: z.enum(TipoPedido), canal: z.enum(CanalPedido), descricao: z.string().trim().min(1).max(2000), recebidoEm: z.coerce.date().optional() })
  → { pedidoId: string, venceEm: Date }        // CLIENTE_NAO_ENCONTRADO via ClienteRepository.findById
ConfirmarIdentidadeInputSchema = z.object({ id: z.uuid(), meio: z.enum(MeioConfirmacao) })
IniciarAnaliseInputSchema / RetomarPedidoInputSchema = z.object({ id: z.uuid() })
PausarPedidoInputSchema / ComentarPedidoInputSchema = z.object({ id: z.uuid(), texto: z.string().trim().min(1).max(2000) })
  → todos { estado: EstadoPedido, venceEm: Date }
```

- [ ] **Passo 1: testes que falham** (MockPedidoDoTitularRepository + MockClienteRepository, `eventosDe` de `@test/support` para a auditoria): cada usecase grava o evento de histórico certo e o evento de auditoria; `dados` da auditoria não contém nenhum texto passado na entrada (conferir com `JSON.stringify(dados)` que não inclui a descrição nem o comentário); corretor recebe `NAO_AUTORIZADO`; id inexistente dá `PEDIDO_NAO_ENCONTRADO`.
- [ ] **Passo 2–4:** falha → implementar no molde de `RecusarSolicitacao` → passa.
- [ ] **Passo 5: commit** `feat(titular): register, confirm, analyse, pause and comment on a request`.

### Task 8: `CorrigirDados`

**Files:**
- Create: `packages/api/src/titular/usecases/CorrigirDados.ts`
- Test: `packages/api/src/titular/usecases/CorrigirDados.test.ts`

**Interfaces — Produces:**
```ts
CorrigirDadosInputSchema = z.object({ id: z.uuid(), nome: z.string().trim().min(2).max(120).optional(), email: EmailSchema.optional(), telefone: TelefoneSchema.optional(), endereco: z.string().trim().min(5).max(300).optional() })
  → { campos: CampoCorrigivel[], correspondenteAvisado: boolean }
// deps: PedidoDoTitularRepository, ClienteRepository, NegociacaoRepository (negociação ativa do cliente: conferir o método existente com `grep -n "abstract" packages/api/src/negociacao/repositories/NegociacaoRepository.ts`)
```
Fluxo: sem campo nenhum → `CORRECAO_SEM_CAMPOS`; `cliente.corrigirDados` devolve os que mudaram; nenhum mudou → `CORRECAO_SEM_CAMPOS`; `pedido.registrarCorrecao(campos)`; negociação ativa com correspondente → `pedido.registrarAviso(correspondenteId)`; salva cliente e pedido; audita `corrigir_dados_do_titular` com `{ campos, correspondenteId }` (a regra da Task 6 cria o aviso).

- [ ] **Passo 1: testes que falham**: sem negociação, `correspondenteAvisado: false` e sem `AVISO_ENVIADO`; com negociação ativa e correspondente, `true`, evento `AVISO_ENVIADO` e (integration) linha `AVISO_LGPD` em `notificacao`; negociação `CANCELADA` não avisa; pedido `COPIA` dá `CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO`; o histórico e a auditoria não contêm o valor novo nem o antigo.
- [ ] **Passo 2–4:** falha → implementar → passa.
- [ ] **Passo 5: commit** `feat(titular): correct the client's data and warn the correspondent`.

### Task 9: Resposta, recusa, reenvio e o e-mail

**Files:**
- Create: `packages/api/src/titular/usecases/ResponderPedido.ts`, `RecusarPedido.ts`, `ReenviarResposta.ts`
- Create: `packages/api/src/titular/objects/RespostaAoTitular.ts` (monta o e-mail e envia; `@injectable`, dependência `EmailProvider`), `titular/objects/textos.ts` (`RESPOSTA_COMPARTILHAMENTO`, `MOTIVO_POR_EXTENSO`)
- Create: `packages/api/src/titular/registry.ts`, `titular/handlers/internal.ts`, `titular/handlers/index.ts`
- Modify: `packages/api/src/index.ts` (registry e rotas), `shared/auditoria/cobertura.test.ts` (`MODULOS` += `titular`)
- Test: `packages/api/src/titular/usecases/Resposta.test.ts`

**Interfaces — Produces:**
```ts
ResponderPedidoInputSchema = z.object({ id: z.uuid(), texto: z.string().trim().min(1).max(5000), canal: z.enum(CanalResposta).optional() })
RecusarPedidoInputSchema = z.object({ id: z.uuid(), motivo: z.enum(MotivoRecusa), complemento: z.string().trim().min(1).max(1000), texto: z.string().trim().min(1).max(5000), canal: z.enum(CanalResposta).optional() })
ReenviarRespostaInputSchema = z.object({ id: z.uuid() })
  → { estado: EstadoPedido, respostaEmail: EnvioResposta }
class RespostaAoTitular { limiteDoEnvioMs = 10_000; enviar(p: { para: string; texto: string; motivo?: MotivoRecusa; complemento?: string }): Promise<'ENVIADO' | 'FALHOU'> }  // nunca lança
```
Fluxo de `ResponderPedido`: (1) transação: carrega pedido e cliente; `cliente.email` nulo e sem `canal` → `RESPOSTA_SEM_CANAL`; `pedido.responder(texto, { canal: cliente.email ? null : canal })`; salva; audita. (2) fora da transação, se `PENDENTE`: `RespostaAoTitular.enviar`, e numa transação curta `pedido.registrarEnvio(resultado)` + save. Assunto: `Resposta ao seu pedido sobre dados pessoais — DW Imóveis`. Recusa acrescenta ao corpo `Motivo: <por extenso>. <complemento>`. Texto HTML escapado (conferir helper em `shared/notificacao/email.ts`).

Rotas em `handlers/internal.ts`: as dez da spec, `POST /titular/pedidos` com `status: 201`, erros mapeados como na tabela da spec (`TEXTO_OBRIGATORIO: 422`).

- [ ] **Passo 1: testes que falham**: com e-mail, `MockEmailProvider.enviados` tem um envio para o e-mail do cliente com o texto, e `respostaEmail = 'ENVIADO'`; provider que lança → `FALHOU` e o pedido continua `RESPONDIDO`; sem e-mail e sem canal → `RESPOSTA_SEM_CANAL`; sem e-mail com canal → `SEM_EMAIL`, nada enviado; recusa inclui o motivo por extenso; `ReenviarResposta` só com `FALHOU` (`REENVIO_SEM_FALHA`), e grava `RESPOSTA_REENVIADA`; `cobertura.test.ts` passa com o módulo novo.
- [ ] **Passo 2–4:** falha → implementar → passa (`bun --env-file=.env.test.local test src/titular src/shared/auditoria`).
- [ ] **Passo 5: commit** `feat(titular): answer or refuse a request and e-mail the answer to the data subject`.

## Fatia 2 — leituras

### Task 10: Fila, titulares e detalhe

**Files:**
- Create: `packages/api/src/hub/repositories/DrizzleLeiturasDoTitular.ts`
- Modify: `hub/repositories/LeiturasDoHub.ts` (tipos + três abstratos), `DrizzleLeiturasDoHub.ts` (delega, como `doCorrespondente`)
- Create: `hub/usecases/FilaDePedidosDoTitular.ts`, `TitularesParaPedido.ts`, `DetalheDoPedidoDoTitular.ts`; Modify `hub/usecases/index.ts`, `hub/registry.ts`, `hub/handlers/internal.ts` (`/titulares` antes de `/:id`)
- Test: `packages/api/src/hub/usecases/PedidosDoTitular.test.ts` (dados com `criarCliente`/`criarLead`/`criarNegociacao` de `@test/support/hub`; acrescentar `criarPedidoTitular` lá)

**Interfaces — Produces:**
```ts
type AbaPedidos = 'TODOS' | 'ABERTOS' | 'AGUARDANDO_TITULAR' | 'RESPONDIDOS' | 'RECUSADOS'
interface FilaDePedidosLida {
  indicadores: { abertos: number; aguardandoTitular: number; vencemEmAte3Dias: number; proximoVencimento: Date | null; respondidosNoMes: number; recusadosNoMes: number }
  abas: Record<AbaPedidos, number>
  pedidos: { id: string; titular: string | null; ehLead: boolean; tipo: TipoPedido; canal: CanalPedido; recebidoEm: Date; diasRestantes: number | null; pausado: boolean; estado: EstadoPedido; respostaEmail: EnvioResposta | null }[]
}
interface TitularLido { clienteId: string; nome: string | null; cpfMascarado: string; ehLead: boolean }
interface DetalheDoPedidoLido {
  pedido: { id; tipo; canal; estado; descricao; recebidoEm; venceEm; diasRestantes: number | null; meioConfirmacao; motivoRecusa; respostaEmail; respostaCanal; registradoPor: string | null; encerradoEm }
  titular: { clienteId; nome; cpfMascarado; email: string | null; telefone: string | null; endereco: string | null; ehLead: boolean; temProcessoAtivo: boolean }
  respostaSugerida: string | null      // só COMPARTILHAMENTO
  historico: { id; tipo: TipoEventoPedido; em: Date; autor: string | null; texto: string | null; dados: Record<string, unknown> }[]
}
```
Regras: `diasRestantes` = diferença em dias civis de Fortaleza entre hoje e `venceEm` (pode ser negativo: vencido); nulo se pausado ou encerrado. "Vencem em até 3 dias" = abertos não pausados com `diasRestantes <= 3` (inclui vencidos). Ordem: não pausados por `vence_em`, pausados por `pausado_em`, encerrados por `encerrado_em desc`. `ehLead` = existe `lead` e não existe `negociacao` do cliente. CPF mascarado com `hub/objects/mascaras.ts`. `busca`: `nome ilike %x%` ou CPF igual aos dígitos.

- [ ] **Passo 1: testes que falham**: indicadores e abas com um conjunto semeado (um de cada estado, um vencido, um pausado, um respondido no mês anterior que não conta); a ordem; a busca por nome e por CPF; `ehLead`; o detalhe traz o histórico com o nome do autor e a `respostaSugerida` só em compartilhamento; corretor recebe `NAO_AUTORIZADO`.
- [ ] **Passo 2–4:** falha → implementar → passa.
- [ ] **Passo 5: commit** `feat(hub): read the data subject request queue and detail (A15, A16)`.

## Fatia 3 — telas

### Task 11: Desenhar os diálogos no pen

**Files:**
- Modify: `design/dw-hub.pen` (via Pencil MCP, com o app aberto neste worktree: `C:/Users/detup/Desktop/dw-aprova-titular/design/dw-hub.pen`)

- [ ] **Passo 1:** ler o padrão do diálogo existente: `bun fidelity:pen node rH3fM --depth 3` (diálogo da B03) e `bun fidelity:pen node prOQ7 --depth 4` (A16).
- [ ] **Passo 2:** criar, cada um como frame de topo 1440×900 copiando a A15/A16 com fundo escurecido + diálogo, só com componentes `C · *` e variáveis existentes:
  `A15.1 · Admin — registrar pedido do titular`, `A16.1 · … — confirmar identidade`, `A16.2 · … — pausar pedido`, `A16.3 · … — pedido de correção` (A16 com a coluna esquerda de correção), `A16.4 · … — enviar resposta`, `A16.5 · … — recusar pedido`, `A16.6 · … — pedido recebido` (cabeçalho com "Confirmar identidade" e "Pausar"; histórico curto; selo de envio falhou numa variante `A16.7 · … — envio falhou` com "Reenviar").
- [ ] **Passo 3:** `TakeScreenshot` de cada um e conferir sobreposição com `ctx.problems`.
- [ ] **Passo 4:** acrescentar o grupo `titular` ao `fidelity.config.json` com A15, A16 e os novos nós; `bun fidelity:pen export --group titular`.
- [ ] **Passo 5: commit** `design(hub): draw the data subject request dialogs (A15.1, A16.1–A16.7)`.

### Task 12: A15 — a fila

**Files:**
- Create: `packages/site/components/hub/admin/PedidosDoTitular.tsx`, `PedidosDoTitular.stories.tsx`, `conectadas/PedidosDoTitularConectada.tsx`
- Create: `packages/site/app/dwhub/(protegido)/pedidos-do-titular/page.tsx`

- [ ] **Passo 1:** `bun fidelity:pen node LlKRv --depth 4` e montar o componente com `Indicador`, `Abas`, `Busca`, `Seletor`, `Tabela`, `Selo` existentes; story `Padrao` com os seis pedidos do pen, `parameters.fidelity = { pen: 'LlKRv', kind: 'screens' }`.
- [ ] **Passo 2:** `bun fidelity --pen LlKRv` até passar.
- [ ] **Passo 3:** conectada com `useLeitura<FilaDePedidosLida>('/hub/admin/pedidos-do-titular?…')`, abas/filtro/busca no query string; página com `ExigePapel papeis={['ADMIN_GERAL']}`.
- [ ] **Passo 4:** `bun x tsc --noEmit` no site. **Passo 5: commit** `feat(site): the data subject request queue (A15)`.

### Task 13: A16 — o detalhe

**Files:**
- Create: `packages/site/components/hub/admin/PedidoDoTitular.tsx`, `.stories.tsx`, `conectadas/PedidoDoTitularConectada.tsx`, `app/dwhub/(protegido)/pedidos-do-titular/[id]/page.tsx`

- [ ] **Passo 1:** componente com cabeçalho (ação principal por estado), quadro "Pedido", histórico com "Comentar", e coluna esquerda: descrição do pedido (padrão) ou formulário de correção (`CORRECAO`). Story `Padrao` para `prOQ7` **apenas** se a régua aceitar a coluna esquerda sem os blocos da entrega 3 — senão a story mede `A16.6` e `A16.3`, e `prOQ7` entra no grupo só na entrega 3 (registrar a decisão no commit).
- [ ] **Passo 2:** `bun fidelity --pen <nó>` até passar.
- [ ] **Passo 3:** conectada com `useLeitura` do detalhe e `chamarApi` para as ações. **Passo 4:** tsc. **Passo 5: commit** `feat(site): the data subject request detail (A16)`.

### Task 14: Os diálogos

**Files:**
- Create: `packages/site/components/hub/admin/pedido-do-titular/` — `RegistrarPedido.tsx`, `ConfirmarIdentidade.tsx`, `PausarPedido.tsx`, `ResponderPedido.tsx`, `RecusarPedido.tsx`, com `.stories.tsx` cada (fidelity no nó do diálogo)
- Modify: as conectadas da A15 (registrar) e da A16 (os outros)

- [ ] **Passo 1:** um diálogo por vez: componente → story → `bun fidelity --pen <nó>` → ligar na conectada. Erros da API (`RESPOSTA_SEM_CANAL`, `CORRECAO_SEM_CAMPOS`, `PEDIDO_EM_ESTADO_INVALIDO`) viram mensagem no diálogo, no padrão de `corretor/Visita.tsx`.
- [ ] **Passo 2:** tsc. **Passo 3: commit por diálogo** `feat(site): the <nome> dialog (A16.x)`.

### Task 15: O portão

- [ ] `bun --env-file=.env.test.local test` de `packages/api` — bateria inteira no schema `dw_aprova_titular`.
- [ ] `bun x tsc --noEmit` na api e no site.
- [ ] `bun x biome check --diagnostic-level=error` nos caminhos tocados; conferir que nenhum import de token de DI perdeu o `biome-ignore`.
- [ ] `bun fidelity --group titular` sai com código 0.
- [ ] Nada é anunciado como pronto antes dos quatro.

### Task 16: Documentação

**Files:**
- Modify: a spec (seção "O que a implementação mudou", se algo mudou), `docs/dw-hub-wireframe-map.md` (A15/A16 e diálogos), `docs/dw-hub-infra-backlog.md` (pedidos do titular: entrega 1 feita, 2 e 3 pendentes), `docs/estado-do-projeto.md`
- [ ] **Commit** `docs: record the data subject request queue delivery`.

## Pendências para o P.O. (não bloqueiam)

- **Por onde o admin chega à A15.** Nenhum item de menu está ativo no pen da A15, como já acontece com A11/A12. A rota existe; a entrada fica para o P.O. desenhar.
- **Conta de acesso na eliminação (6.1)** — entrega 3.
- **Quem define a retenção e até quando (7.1).**
