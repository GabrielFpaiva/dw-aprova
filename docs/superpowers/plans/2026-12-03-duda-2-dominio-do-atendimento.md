# Duda 2 · Domínio do atendimento — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** o módulo `packages/api/src/atendimento` com `Conversa`, `Mensagem`, `Qualificacao`, os estados, os repositórios e a
migration, sem webhook, IA nem Meta.

**Architecture:** espelha `jornada/`: entidade com tabela de transições e `restore` que revalida, enums, `DomainErrors`, repositório
com token abstrato + `Mock*` (que copia na escrita e na leitura) + `Drizzle*`, e `registry.ts`. Nenhum usecase: `ReceberMensagem`,
`Responder` e `EntregarLead` são das entregas 3 a 5.

**Tech Stack:** Drizzle, `bun test`, tsyringe-neo.

**Spec:** `docs/superpowers/specs/2026-11-28-atendimento-instagram-design.md`, "Módulo", D-14, D-18, D-20 e entrega 2.

## Global Constraints

- Empilhada na #410 (migration `0081`): a desta PR é a `0082`, e a PR entra depois da #410.
- Migration só aditiva: `CREATE TABLE` de `conversa` e `mensagem`. `CHECK`, `UNIQUE` e FK só nas tabelas novas (passam sozinhos
  no verificador). Vai a produção antes do merge, pelo `scripts/release/manual.ts`, com o ok do Gabriel.
- Testes de dentro de `packages/api`, no schema `duda_2` do Postgres 5437, migrado com `bun scripts/migrar-no-schema.ts`.
- Domínio em português, infra em inglês. `biome-ignore lint/style/useImportType` em todo import de token de DI.
- Teto do MCMV (D-18): R$ 13.000 de renda familiar bruta mensal, Portaria MCID 333 de 30/03/2026, art. 1º (DOU 01/04/2026),
  lida em 03/12/2026. Constante em centavos, com a fonte e a data no comentário.

## Review Focus

- A mesma mensagem chega duas vezes (a Meta reentrega o webhook): grava uma vez, e a segunda diz que não gravou.
- Duas mensagens da mesma pessoa ao mesmo tempo abrem uma conversa só (`UNIQUE (canal, contato)` + `abrirSeAusente`).
- A pessoa escreve em `COM_PESSOA` 23 h 59 min depois da equipe: o bot continua calado; com 24 h exatas, volta.
- `COM_PESSOA` sem nenhuma mensagem da equipe (a pessoa pediu alguém e ninguém respondeu): conta 24 h desde a ida para `COM_PESSOA`,
  senão o lead fica sem resposta para sempre (anti-meta).
- Linha corrompida no banco (estado ou canal desconhecido, renda negativa) quebra no `restore`, não numa transição adiante.

---

### Task 1: `Qualificacao` (value object)

**Files:** `atendimento/objects/Qualificacao.ts` e `.test.ts`, `objects/index.ts`; `atendimento/errors/index.ts`.

**Produces:**
- `TETO_DO_MCMV_EM_CENTAVOS = 1_300_000`.
- `interface QualificacaoProps { rendaCentavos, fgts, carteiraAssinada, restricaoNoNome, nome, telefone, interesse }`, todos `| null`
  (`number`, `boolean` ×3, `string` ×3).
- `Qualificacao.vazia()`, `Qualificacao.restore(props)`, `com(parcial: Partial<QualificacaoProps>): Qualificacao` (nulo ou ausente
  não apaga o que já foi dito), `faltando(): CampoDaQualificacao[]`, `completa: boolean`, `acimaDoTeto: boolean`, `resumo(): string`
  (≤ 500), `props()`.
- `CampoDaQualificacao` = as chaves de `QualificacaoProps` menos `interesse` (interesse é opcional na entrega).
- Telefone pelo `TelefoneComDdiSchema` de `@shared/objects`; renda inteira > 0; textos aparados, vazio vira `null`.
- `DomainErrors`: `TRANSICAO_INVALIDA`, `CONVERSA_CORROMPIDA`, `QUALIFICACAO_INVALIDA`, `QUALIFICACAO_INCOMPLETA`,
  `BARRA_ANTES_DA_SEGUNDA_TENTATIVA`.

- [ ] Testes: `faltando()` de uma vazia lista os seis; depois de `com({ rendaCentavos: 280_000 })` não lista mais a renda, e um
  `com({ rendaCentavos: null })` seguinte não a devolve à lista (nunca pergunta de novo); telefone "+55 83 99876-5432" vira
  "83998765432", e "123" lança `QUALIFICACAO_INVALIDA`; renda 0 ou 1,5 lança.
- [ ] **D-18:** `acimaDoTeto` é falso em 1_300_000 e verdadeiro em 1_300_001; `resumo()` acima do teto começa com
  "Renda acima do MCMV" e nunca diz "subsídio". Exemplo da spec, abaixo do teto: "Renda R$ 2.800, carteira assinada, tem FGTS, sem
  restrição. Quer 2 quartos em Mangabeira." Com restrição, sem carteira e sem FGTS o resumo diz "com restrição no nome", "sem carteira
  assinada" e "sem FGTS" (D-14: não barram, mas o corretor precisa ver). Resumo com interesse de 600 caracteres sai com 500.
- [ ] Ver falhar, implementar, ver passar, commit `feat(api): qualification of an Instagram conversation`.

### Task 2: `Conversa` e os estados

**Files:** `atendimento/enums/{Canal,EstadoConversa,MotivoDaBarra,index}.ts`; `atendimento/entities/Conversa.ts` e `.test.ts`,
`entities/index.ts`.

**Produces:**
- `Canal { INSTAGRAM, WHATSAPP }`; `EstadoConversa { QUALIFICANDO, ENTREGUE, BARRADA, COM_PESSOA, ENCERRADA }`;
  `MotivoDaBarra { SO_OLHANDO, SEM_PLANO_EM_12_MESES, SEM_RESPOSTA_DA_QUALIFICACAO }` (D-14: só curiosidade barra; os casos que
  não barram nem existem como motivo).
- `Conversa.abrir({ canal, contato, anuncioId?, anuncioTitulo? })` e `Conversa.restore(props: ConversaProps)`.
- Getters: `estado`, `qualificacao`, `leadId`, `tentativasSemResposta`, `comPessoaDesde: Date | null`, `botFala` (só `QUALIFICANDO` e
  `ENTREGUE`).
- Métodos, cada um conferindo o estado de origem (`TRANSICAO_INVALIDA`):
  - `qualificar(parcial)`: em `QUALIFICANDO`/`ENTREGUE`; zera `tentativasSemResposta` se trouxe campo novo.
  - `qualificacaoPerguntada()`: soma uma tentativa.
  - `entregue(leadId)`: `QUALIFICANDO → ENTREGUE`; exige `qualificacao.completa` (`QUALIFICACAO_INCOMPLETA`).
  - `barrada(motivo)`: `QUALIFICANDO → BARRADA`; `SEM_RESPOSTA_DA_QUALIFICACAO` exige 2 tentativas.
  - `querComprar()`: `BARRADA → QUALIFICANDO`.
  - `semInteresse()`: `QUALIFICANDO | ENTREGUE | BARRADA → ENCERRADA`.
  - Relógio (Vigia): `equipeEscreveu` e `pessoaEscreveu` recebem o `em` da mensagem (hora da Meta); `chamouPessoa`, que não tem
    mensagem, a hora do servidor.
  - `chamouPessoa(em: Date, leadId?: string)`: de qualquer estado menos `ENCERRADA` → `COM_PESSOA`; `comPessoaDesde = em`.
  - `equipeEscreveu(em: Date)`: de qualquer estado → `COM_PESSOA`; `comPessoaDesde = em` (eco do corretor; a última mensagem
    da equipe vale).
  - `pessoaEscreveu(em: Date)`: em `COM_PESSOA` com `em - comPessoaDesde ≥ 24 h`, volta a `ENTREGUE` se tem `leadId`, senão a
    `QUALIFICANDO`, e `comPessoaDesde = null`; nos outros casos não muda nada.
- `VOLTA_DO_BOT_EM_MS = 24 * 60 * 60 * 1000` (D-20).

- [ ] **D-14:** `barrada(SO_OLHANDO)` e `barrada(SEM_PLANO_EM_12_MESES)` em `QUALIFICANDO` dão `BARRADA` e `botFala` falso;
  `barrada(SEM_RESPOSTA_DA_QUALIFICACAO)` com 1 tentativa lança `BARRA_ANTES_DA_SEGUNDA_TENTATIVA` e com 2 barra; uma resposta
  entre as tentativas zera a conta; `querComprar()` volta a `QUALIFICANDO`. Não barra: com renda acima do teto, restrição no nome,
  renda de R$ 900, sem FGTS e sem carteira, a conversa chega a `ENTREGUE`.
- [ ] **D-20:** `equipeEscreveu(t)` cala o bot; `pessoaEscreveu(t + 24 h − 1 min)` mantém `COM_PESSOA`; `pessoaEscreveu(t + 24 h)`
  volta a `QUALIFICANDO` (ou `ENTREGUE` com lead). Uma segunda `equipeEscreveu(t + 10 h)` empurra a volta para `t + 34 h`. `chamouPessoa`
  sem eco da equipe volta 24 h depois do chamado.
- [ ] Transições recusadas: `entregue` incompleta, `entregue` em `BARRADA`, `querComprar` em `QUALIFICANDO`, `chamouPessoa` em
  `ENCERRADA`. `restore` com estado ou canal desconhecido, tentativas negativas, `COM_PESSOA` sem `comPessoaDesde` ou `ENTREGUE` sem
  `leadId` lança `CONVERSA_CORROMPIDA`.
- [ ] Ver falhar, implementar, ver passar, commit `feat(api): conversation states of the Instagram attendant`.

### Task 3: `Mensagem`

**Files:** `atendimento/enums/AutorMensagem.ts`; `atendimento/entities/Mensagem.ts` e `.test.ts`.

**Produces:** `AutorMensagem { PESSOA, BOT, EQUIPE }`; `Mensagem.criar({ conversaId, autor, texto, idExterno?, em? })` e
`Mensagem.restore(props)`, `readonly` `id`, `conversaId`, `autor`, `texto`, `idExterno: string | null`, `em: Date` (a hora da
mensagem; o repositório grava este `em`, não o `now()` do banco). Texto aparado
e não vazio (`MENSAGEM_INVALIDA`, novo em `DomainErrors`). Foto e áudio viram texto na entrega 3; aqui não há anexo.

- [ ] Testes: texto em branco lança; `idExterno` vazio vira `null`. Ver falhar, implementar, passar, commit.

### Task 4: tabelas, migration e repositórios

**Files:** `shared/db/drizzle/schema/atendimento.ts` (+ export no `index.ts`); migration `0082_atendimento` gerada pelo
`bun x drizzle-kit generate --name atendimento`; `atendimento/repositories/{ConversaRepository,MockConversaRepository,
DrizzleConversaRepository,MensagemRepository,MockMensagemRepository,DrizzleMensagemRepository,index}.ts`, `ConversaRepository.test.ts`
(integração), `MensagemRepository.test.ts` (integração), `MockConversaRepository.test.ts`; `atendimento/registry.ts`; `src/index.ts`;
`tests/support/semear.ts` (`'mensagem', 'conversa'` no topo de `TABELAS`).

**Tabelas** (com `.enableRLS()`, como as outras):
- `conversa`: `id uuid pk`, `canal varchar(16)`, `contato varchar(64)`, `UNIQUE (canal, contato)`, `estado varchar(16)`, `renda_centavos integer`,
  `fgts boolean`, `carteira_assinada boolean`, `restricao_no_nome boolean`, `nome varchar(120)`, `telefone varchar(11)`,
  `interesse varchar(1000)`, `tentativas_sem_resposta integer not null default 0`, `com_pessoa_desde timestamptz`,
  `anuncio_id varchar(64)`, `anuncio_titulo varchar(255)`, `lead_id uuid references lead(id)` (sem `on delete`, como
  `envio_de_lead`: apagar o lead sem repassar a conversa falha alto, em vez de deixar `ENTREGUE` sem lead), `created_at`, `updated_at`. `CHECK` de `canal` e `estado` na lista dos enums.
- `mensagem`: `id uuid pk`, `ordem bigint generated always as identity` (o bot manda até 3 no mesmo milissegundo), `conversa_id uuid not null references conversa(id) on delete cascade`, `autor varchar(16)` com `CHECK`,
  `texto text not null`, `id_externo varchar(255) unique` (anulável), `em timestamptz not null`; índice `(conversa_id, ordem)`.

**Produces:**
- `ConversaRepository`: `findById(id, tx?)`, `findByContato(canal, contato, tx?)`, `findByContatoForUpdate(canal, contato, tx)`
  (padrão chama `findByContato`; o Drizzle usa `.for('update')`), `save(conversa, tx?)`, `abrirSeAusente(conversa, tx): Promise<boolean>`
  (`onConflictDoNothing` em `(canal, contato)`).
- `MensagemRepository`: `registrar(mensagem, tx?): Promise<boolean>` (`onConflictDoNothing` em `id_externo`; `false` = já tinha),
  `recentes(conversaId, limite, tx?): Promise<Mensagem[]>`, as `limite` últimas pela `ordem`, devolvidas da mais antiga para a
  mais nova.
- **Fusão de leads** (Vigia): `DrizzleLeadRepository.fundir` passa `conversa.lead_id` do descartado ao mantido antes de apagá-lo.
- `registry.ts`: `mock` com os `Mock*`, `integration` e `real` com os `Drizzle*`. Registrado em `src/index.ts`.

- [ ] Testes de integração: salva e lê a conversa com qualificação, anúncio, lead e `comPessoaDesde`; `abrirSeAusente` duas vezes no mesmo
  contato dá `true` e depois `false`; mesmo contato em `WHATSAPP` abre outra; `registrar` com o mesmo `idExterno` duas vezes dá `true`,
  `false` e uma linha; duas sem `idExterno` gravam as duas; `recentes(c, 2)` de três mensagens devolve as duas últimas, da mais antiga
  para a mais nova, mesmo com o mesmo `em`; `VincularLeadAoCliente` que funde um lead com conversa deixa a conversa no lead que ficou
  (teste no `VincularLeadAoCliente`, integração). Mock: não enxerga mutação sem `save()` (como o `MockJornadaRepository.test.ts`).
- [ ] Teste do `CHECK`: `INSERT` cru com `estado = 'X'` é recusado (padrão `lead.check.test.ts`).
- [ ] Migrar o `duda_2`, ver falhar, implementar, ver passar; conferir que o SQL gerado é só `CREATE TABLE`/`CREATE INDEX`/`ALTER
  TABLE ... ADD CONSTRAINT` nas tabelas novas e `ENABLE ROW LEVEL SECURITY`. Commit `feat(api): conversation and message tables`.

## Para a entrega 4 (fora desta PR)

- Em `BARRADA` o bot não fala (spec: só `QUALIFICANDO` e `ENTREGUE`), mas alguém precisa ler a mensagem para saber se a pessoa
  "quer comprar". A entrega 4 decide quem lê (a IA sem responder, ou uma resposta curta).
- `equipeEscreveu` numa `ENCERRADA` leva a `COM_PESSOA`, e o bot volta 24 h depois (D-20); a spec não fala disso.
- `ENCERRADA` volta ao bot quando a pessoa escreve de novo (decisão do Gabriel, 03/12): `pessoaEscreveu` a devolve a `QUALIFICANDO`, ou a `ENTREGUE` com lead.
