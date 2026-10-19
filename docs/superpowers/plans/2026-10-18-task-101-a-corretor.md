# Task 101, PR A — o corretor: plano de implementação

> **Execução:** skill pessoal `orquestrar-task` — cada task vai ao agente da linha `Agente:`, passa pelo
> `dw-conferente` e é commitada pela orquestradora. Passos com checkbox (`- [ ]`).

**Goal:** entregar ao corretor o desfecho da visita e o encerramento do interesse na B05, a B07 sem cliente sem 400, os
textos de erro do corretor (A1–A13 do item 5) e o teste das migrations 0040/0041 que não depende do schema.

**Spec:** `docs/superpowers/specs/2026-10-18-task-101-pendencias-da-auditoria-design.md` (decisões D1, D2, D5, D8). O
detalhe de cada item está na subtask do ClickUp, linkada na spec; os trechos que a implementação precisa estão
copiados aqui.

**Branch / worktree:** `feat/task-101-a-corretor`, em `C:/Users/detup/Desktop/dw-aprova-101-a` (a partir de
`docs/spec-task-101`, que traz a spec e este plano). Schema de teste: `dw_aprova_101_a`.

**Tech Stack:** site Next 16 + React 19 (`packages/site`), testes `bun test` e Playwright; API Bun + Drizzle.

## Global Constraints

- Os números de linha das subtasks são de `4608992e`; relocalize pelo símbolo.
- Toda função de mensagem começa por `textoGeralDaAcao(erro)` (`lib/hub/falhas.ts`), como as existentes.
- "A lista foi atualizada" só se a tela relê de verdade.
- A API não muda nesta PR (fora o teste da Task 1). O site tolera a API de hoje.
- Testes da API: só de `packages/api` da worktree, pela bateria
  (`bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtro> --sem-esperar`). Nunca da raiz.
- `biome check --write` só nos arquivos tocados. Commits em inglês, sem atribuição de IA.
- Nenhuma mudança na story `ywYcV` da B05 (as ações dela são escritas à mão): `bun fidelity --group corretor` tem de
  continuar com código 0.
- Diálogos novos usam a casca `Dialogo` (`components/hub/Dialogo.tsx`) sem nó no pen, no padrão do
  `DialogoDeCancelarPedido`; o desenho deles fica pedido no lote de pen (PR B).

## Mapa de arquivos

- API: `packages/api/src/cliente/migracaoRenda.test.ts` (Task 1).
- Site lib: `lib/hub/filaDeInteresses.ts` (+ `.test.ts`) (Task 3), `lib/hub/novaNegociacao.ts` (+ `.test.ts`)
  (Tasks 2 e 7), `lib/hub/negociacaoDoCliente.ts`, `lib/hub/estoqueDoCorretor.ts` (Task 7),
  `lib/hub/errosDaNegociacao.ts` (+ `.test.ts`), `lib/hub/rendaDoCliente.ts` (novo) (Task 8).
- Site componentes: `components/hub/corretor/DialogoDeDesfecho.tsx`, `components/hub/corretor/DialogoDeEncerrarInteresse.tsx`
  (+ `.test.tsx`) (Task 4); `components/hub/corretor/Interesses.tsx`,
  `components/hub/corretor/conectadas/InteressesConectada.tsx` (Task 5);
  `app/dwhub/(protegido)/negociacoes/nova/page.tsx`, `components/hub/corretor/conectadas/NovaNegociacaoConectada.tsx`
  (Tasks 2 e 7); `components/hub/corretor/conectadas/ImoveisConectada.tsx` (Task 7);
  `components/hub/corretor/conectadas/DocumentosConectada.tsx`, `components/hub/corretor/conectadas/NegociacaoConectada.tsx`
  (Task 8).
- e2e: `e2e/desfecho-e-encerrar-interesse.spec.ts` (Task 6), `e2e/mensagens-do-corretor.spec.ts`, `e2e/b07-sem-cliente.spec.ts` (Task 9).

---

### Task 0: O `migrar-no-schema.ts` cria um schema novo do zero (achado no pré-voo, 18/10)

**Agente:** dw-implementador-api
**Modelo:** haiku — duas substituições de texto num script de teste, com a prova pronta.
**Files:** Modify `packages/api/scripts/migrar-no-schema.ts`
**Interfaces:** nenhuma.
**Por quê:** num schema novo do database `pablo`, o script cai na 0058 com `type "motivo_follow_up" does not exist`
(42704). As migrations 0050–0068 testam a existência por nome — `FROM pg_type WHERE typname = …` (3 vezes) e
`FROM pg_constraint WHERE conname = …` (31 vezes) — e acham o tipo ou a constraint de **outro** schema do mesmo
database, então pulam a criação. É o achado "Idempotência pelo nome num banco com vários schemas" do `revisar-pr`
(#197); em produção (um schema só) não muda nada, e as migrations não são editadas (o hash delas é o controle).

- [ ] **Passo 1 — a prova do vermelho** já existe: `cd packages/api && bun --env-file=.env.test.local
  scripts/migrar-no-schema.ts` na worktree, com `search_path` em `dw_aprova_101_a`, falha em `0058_follow_up_mensal`.
- [ ] **Passo 2 — a correção.** No laço, depois do `replaceAll('"public".', …)`, reescrever as duas formas para olhar
  só o schema do `search_path`:
  ```ts
  sql = sql
  	.replaceAll('FROM pg_type WHERE typname = ', `FROM pg_type WHERE typnamespace = '"${schema}"'::regnamespace AND typname = `)
  	.replaceAll('FROM pg_constraint WHERE conname = ', `FROM pg_constraint WHERE connamespace = '"${schema}"'::regnamespace AND conname = `)
  ```
  com um comentário curto dizendo o porquê (o mesmo parágrafo acima, resumido), no estilo dos comentários do script.
- [ ] **Passo 3 — verde.** O mesmo comando termina com `schema "dw_aprova_101_a" em dia`.

---

### Task 1: O teste das migrations 0040/0041 olha só o schema corrente (item 9)

**Agente:** dw-implementador-api
**Modelo:** haiku — uma condição numa consulta.
**Files:** Modify `packages/api/src/cliente/migracaoRenda.test.ts`
**Interfaces:** nenhuma.
**Critério:** 101.9 — o teste passa com e sem um schema extra que tenha `jornada.tipo_renda`.

A DDL no database `pablo` (compartilhado com outros projetos) é da **orquestradora**, nunca do executor:

- [ ] **Passo 0 (orquestradora) — o vermelho.** Consulta só de leitura:
  `select table_schema from information_schema.columns where table_name='jornada' and column_name='tipo_renda'`.
  Se aparecer outro schema além do da worktree, o vermelho já existe. Senão, a orquestradora cria
  `create schema dw_aprova_101_prova; create table dw_aprova_101_prova.jornada (tipo_renda text);` e roda a bateria de
  `src/cliente/migracaoRenda` → esperado: FALHA.
- [ ] **Passo 1 (executor) — a correção.** Na consulta ao `information_schema.columns`, acrescentar `and table_schema =
  current_schema()`, como em `packages/api/src/financiamento/FgtsEmDesuso.test.ts`.
- [ ] **Passo 2 (executor) — verde.**
  `cd packages/api && bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente/migracaoRenda --sem-esperar`
  → PASSA, com o schema extra ainda lá.
- [ ] **Passo 3 (orquestradora) — limpeza.** Se criou: conferir o nome exato na lista de schemas e
  `drop schema dw_aprova_101_prova cascade;`.

---

### Task 2: A B07 aberta sem cliente não chama a API (item 10)

**Agente:** dw-implementador-tela
**Files:** Modify `lib/hub/novaNegociacao.ts`, `lib/hub/novaNegociacao.test.ts` (criar se não existir),
`app/dwhub/(protegido)/negociacoes/nova/page.tsx`, `components/hub/corretor/conectadas/NovaNegociacaoConectada.tsx`
**Interfaces:**
- Produces: `clienteDaUrl(valor: string | null | undefined): string | null` em `lib/hub/novaNegociacao.ts` — devolve o
  valor só se ele passa na mesma regra do `z.uuid()` do zod 4 que a API usa
  (`packages/api/src/hub/usecases/NovaNegociacao.ts`); senão `null`. O site **não declara `zod`**: a regra é uma
  expressão regular copiada da do `z.uuid()` do zod 4 (conferir no fonte do zod instalado pela API): versão 1–8 no
  13º dígito, variante `8`–`b` no 17º, mais o UUID nulo e o máximo. Comentário no código citando a origem.
- Consumes: `useLeitura` aceita caminho `null` e não chama (`lib/hub/api.ts`).
**Critério (D8, 101.10):** sem `?cliente=` e com `?cliente=abc`, nenhuma chamada a `/hub/corretor/negociacao/nova`, e um
painel com o texto "Escolha o cliente para iniciar a negociação." e o link "Ir para Clientes" (`/dwhub/clientes`),
com a navbar do corretor; com UUID, como hoje.

- [ ] **Passo 1 — teste.** Em `novaNegociacao.test.ts`: `clienteDaUrl(undefined)`, `(null)`, `('')`, `('abc')` → `null`;
  um v4 (`'0b8c2f4e-5d6a-4b7c-8e9f-0a1b2c3d4e5f'`) e um v7 (`'01890a5d-ac96-774b-bcce-b302099a8057'`) → o mesmo valor;
  versão 0 (`'0b8c2f4e-5d6a-0b7c-8e9f-0a1b2c3d4e5f'`) e variante `c` (`'0b8c2f4e-5d6a-4b7c-ce9f-0a1b2c3d4e5f'`) → `null`.
  Ver falhar (função não existe).
- [ ] **Passo 2 — a função** e ver passar.
- [ ] **Passo 3 — a tela.** A `page.tsx` passa o valor cru; a conectada usa `clienteDaUrl`, lê com caminho `null`
  quando não há cliente e, nesse caso, mostra o `Painel` com a classe `dwhub-vazio` que as listas já usam, dentro da
  mesma casca da tela (navbar do corretor). O link usa `Link` do Next para `/dwhub/clientes` (rota existe:
  `rotasDoHub.test.ts` verde). Sem cliente, a ação "Iniciar negociação" da navbar fica desligada, como o
  `EstadoDaTela` já faz no carregamento: ligada, seria um botão sem destino (promovido na conferência, 18/10).
- [ ] **Passo 4 —** `bun test lib/hub/novaNegociacao lib/hub/rotasDoHub` e `bun x tsc --noEmit` verdes.

---

### Task 3: As ações e os textos da linha da B05 (itens 1, 2 e A1–A3 do item 5)

**Agente:** dw-implementador-tela
**Files:** Modify `lib/hub/filaDeInteresses.ts`, `lib/hub/filaDeInteresses.test.ts`
**Interfaces:**
- Produces:
  - `AcaoDoInteresse['id']` ganha `'DESFECHO' | 'ENCERRAR'`.
  - `acoesDaLinha(estado: EstadoDoInteresse, visita: { inicioEm: Date } | null, agora: Date): AcaoDoInteresse[]`
    (troca o `temVisita: boolean`).
  - `mensagemDoDesfecho(erro: unknown): string`
  - `mensagemDoEncerramento(erro: unknown): string`
  - `releDepoisDe(erro: unknown): boolean` — `true` para `ErroDaApi` com status 404 ou 409 (a tela relê nesses dois).
- Consumes: `textoGeralDaAcao` (`lib/hub/falhas.ts`), `ErroDaApi` (`lib/hub/api.ts`).
**Critérios:** D1, D2; 101.1 e 101.2 (as ações); A1–A3.

Regras de `acoesDaLinha` (nesta ordem):
1. Com visita e `agora >= visita.inicioEm`: `[{ DESFECHO, 'Registrar desfecho' }, { REAGENDAR, 'Reagendar' }]`.
2. Com visita e `agora < inicioEm`: como hoje — `[{ REAGENDAR, 'Reagendar' }, { CANCELAR, 'Cancelar', tom: 'danger' }]`.
3. Sem visita, `UNIDADE_ESCOLHIDA`: `[{ INICIAR_NEGOCIACAO, 'Iniciar negociação', tom: 'green' }, { ENCERRAR, 'Encerrar', tom: 'danger' }]`.
4. `CONVERTIDO` ou `NAO_SELECIONADO`: `[]`.
5. Sem visita, `RECEBIDO`: `[{ ATENDER, 'Registrar contato' }, { ENCERRAR, 'Encerrar', tom: 'danger' }]`.
6. Sem visita, o resto (`CONTATO_REALIZADO`, `VISITA_AGENDADA` sem visita viva): `[{ AGENDAR, 'Agendar visita' },
   { ATENDER, 'Cliente escolheu o imóvel' }, { ENCERRAR, 'Encerrar', tom: 'danger' }]`.

Textos:
- `mensagemDoDesfecho`: `TRANSICAO_DE_VISITA_INVALIDA` → "Esta visita ainda não começou ou já foi encerrada. A lista foi
  atualizada."; `VISITA_NAO_ENCONTRADA` → "Esta visita mudou em outra tela. A lista foi atualizada."; resto → "Não foi
  possível registrar o desfecho. Tente de novo."
- `mensagemDoEncerramento`: `TRANSICAO_DE_INTERESSE_INVALIDA` → "Este interesse já foi encerrado. A lista foi
  atualizada."; `INTERESSE_NAO_ENCONTRADO` → "Este interesse não está mais na sua fila. A lista foi atualizada."; resto →
  "Não foi possível encerrar o interesse. Tente de novo."
- A2 — `MENSAGEM_DA_VISITA` ganha `INTERESSE_NAO_ENCONTRADO` → "Este interesse não está mais na sua lista. A lista foi
  atualizada."
- A3 — `mensagemDoAtendimento` ganha `INTERESSE_NAO_ENCONTRADO` → o mesmo texto do A2.
- A1 — o texto de `VISITA_NAO_ENCONTRADA` no mapa da visita fica; a releitura no 404 é da Task 5.

- [ ] **Passo 1 — testes primeiro**, em `filaDeInteresses.test.ts` (ajustando os casos existentes à assinatura nova):
  as seis regras; a borda `agora === inicioEm` → regra 1; um minuto antes → regra 2; cada texto acima (um caso por
  código, conferindo que não é o genérico); `releDepoisDe` com 404, 409, 422 e um `Error` comum. Ver falhar.
- [ ] **Passo 2 — implementar** e ver passar: `bun test lib/hub/filaDeInteresses`.

---

### Task 4: Os diálogos de desfecho e de encerrar interesse (itens 1 e 2)

**Agente:** dw-implementador-tela
**Files:** Create `components/hub/corretor/DialogoDeDesfecho.tsx`, `components/hub/corretor/DialogoDeDesfecho.test.tsx`,
`components/hub/corretor/DialogoDeEncerrarInteresse.tsx`, `components/hub/corretor/DialogoDeEncerrarInteresse.test.tsx`
**Interfaces:**
- Produces:
  - `DialogoDeDesfecho(props: { detalhe: string; escolha: boolean | null; enviando?: boolean; erro?: string;
    aoEscolher?: (compareceu: boolean) => void; aoVoltar?: () => void; aoConfirmar?: () => void })`
  - `DialogoDeEncerrarInteresse(props: { cliente: string; unidade: string; enviando?: boolean; erro?: string;
    aoVoltar?: () => void; aoConfirmar?: () => void })`
- Consumes: `Dialogo` (`components/hub/Dialogo.tsx`); o `fieldset.dwhub-opcoes` de `components/hub/corretor/Visita.tsx`
  para os rádios.
**Critérios:** 101.1 e 101.2 (os diálogos).

`DialogoDeDesfecho`: título "Como foi a visita?"; subtítulo = `detalhe`; dois rádios "O cliente compareceu" (`true`) e
"O cliente não compareceu" (`false`); primário "Registrar" (enquanto envia, "Registrando…"), desabilitado com
`escolha === null` ou enviando; secundário "Voltar"; nota: "O interesse não avança sozinho. Depois, marque se o
cliente escolheu o imóvel ou agende outra visita."

`DialogoDeEncerrarInteresse`: copiado do `DialogoDeCancelarPedido`; `tom="danger"`; título "Encerrar interesse";
subtítulo "{cliente} · {unidade}"; texto "O interesse sai da fila como Não selecionado e não volta. Se o cliente quiser
de novo, registre um interesse novo na página dele."; primário "Encerrar interesse" ("Encerrando…" enquanto envia);
secundário "Voltar"; bloqueado enquanto envia.

- [ ] **Passo 1 — testes primeiro**, no padrão de `components/hub/DialogoDeCancelarPedido.test.tsx`: rótulos; primário
  desabilitado sem escolha e habilitado com escolha; `aoEscolher(true/false)` pelo rádio; erro aparece; bloqueio ao
  enviar. Ver falhar.
- [ ] **Passo 2 — os componentes**, e ver passar.

---

### Task 5: A B05 registra o desfecho e encerra o interesse (itens 1, 2 e A1–A2)

**Agente:** dw-implementador-tela
**Files:** Modify `components/hub/corretor/Interesses.tsx` (o `AcaoDaLinha['id']` aceita `DESFECHO` e `ENCERRAR`, e a
prop do aviso verde, se a tela ainda não tiver), `components/hub/corretor/conectadas/InteressesConectada.tsx`,
`components/hub/catalogo.css` (só o bloco `@media (max-width: 900px)`)
**Interfaces:**
- Consumes: tudo o que a Task 3 e a Task 4 produzem; `AvisoFlutuante` (o da B02, `components/hub/AvisoFlutuante.tsx`,
  como em `LeadsConectada.tsx`).
**Critérios:** 101.1 e 101.2 (aceites de tela); A1, A2.

- [ ] **Passo 1 —** `acoesDaLinha(i.estado, i.visita, agora)` no mapeamento das linhas (o `agora` já existe na tela).
- [ ] **Passo 2 — desfecho.** `agir` com `DESFECHO` abre o `DialogoDeDesfecho` com o `quandoPorExtenso` da visita.
  Confirmar: `chamarApi(\`/visitas/${visita.id}/desfecho\`, { metodo: 'POST', corpo: { compareceu } })`, relê, fecha e
  mostra o aviso verde "Desfecho registrado.". Na recusa: `mensagemDoDesfecho` no diálogo e, se `releDepoisDe(falha)`,
  relê por trás.
- [ ] **Passo 3 — encerrar.** `agir` com `ENCERRAR` abre o `DialogoDeEncerrarInteresse`. Confirmar:
  `chamarApi(\`/interesses/${id}/encerrar\`, { metodo: 'POST' })`, relê, fecha, aviso verde "Interesse encerrado.". Na
  recusa com `releDepoisDe`: fecha o diálogo, relê e mostra o texto de `mensagemDoEncerramento` no `ErroFlutuante`
  (padrão do `confirmarLiberacao` de `LeadsConectada.tsx`); outra recusa: texto no diálogo, que fica aberto.
- [ ] **Passo 4 — A1/A2.** No `confirmar` da visita existente, trocar a releitura `status === 409` por
  `releDepoisDe(falha)` (404 também relê).
- [ ] **Passo 5 — telas estreitas.** A linha passa a ter até três ações ("Agendar visita", "Cliente escolheu o
  imóvel", "Encerrar"), e `.dwhub-linha-interesse` não quebra. No bloco `@media (max-width: 900px)` de `catalogo.css`:
  `.dwhub-linha-interesse { flex-wrap: wrap }` e `.dwhub-linha-interesse-acoes { flex-basis: 100%; flex-wrap: wrap }`,
  para as ações irem a uma segunda linha. Acima de 900 px nada muda (a régua mede a tela larga). Conferir a 390 px sem
  rolagem horizontal.
- [ ] **Passo 6 —** `bun test components/hub/corretor lib/hub` e `bun x tsc --noEmit` verdes; a story `ywYcV` não muda.

---

### Task 6: e2e do desfecho e do encerrar interesse (itens 1 e 2)

**Agente:** dw-testador-e2e
**Files:** Create `e2e/desfecho-e-encerrar-interesse.spec.ts`
**Interfaces:** Consumes o padrão de `e2e/aviso-de-desistencia.spec.ts` (API falsa em `page.route` e um pega-tudo que
responde 500).
**Critérios:** 101.1 e 101.2 (os aceites com a fila relida).

Casos: (1) fila com uma visita de `inicioEm` no passado → a linha mostra "Registrar desfecho" e "Reagendar";
registrar "O cliente compareceu" → o POST leva `{ compareceu: true }`, a fila relida vem sem visita e a linha volta a
"Agendar visita"; aviso "Desfecho registrado."; (2) o desfecho recebe 409 `TRANSICAO_DE_VISITA_INVALIDA` → o texto no
diálogo e uma nova leitura da fila; (3) interesse sem visita → "Encerrar" → confirmar → POST em
`/interesses/:id/encerrar`, a fila relida sem a linha, aviso "Interesse encerrado."; (4) o encerrar recebe 409 → o
diálogo fecha, a fila é relida e o texto aparece; (5) interesse com visita viva futura → sem "Encerrar".

- [ ] **Passo 1 —** escrever os casos e rodar: `cd packages/site && bun x playwright test e2e/desfecho-e-encerrar-interesse.spec.ts --reporter=line`.

---

### Task 7: Textos e releituras da B07 e da B10 (A4–A8)

**Agente:** dw-implementador-tela
**Files:** Modify `lib/hub/novaNegociacao.ts` (+ teste), `lib/hub/negociacaoDoCliente.ts` (+ teste),
`lib/hub/estoqueDoCorretor.ts` (+ teste), `components/hub/corretor/conectadas/NovaNegociacaoConectada.tsx`
**Interfaces:** os mapas existentes de cada tela (sem mapa novo).
**Critérios:** A4–A8.

| # | Código | Mapa | Texto |
|---|---|---|---|
| A4 | `EMPREENDIMENTO_INDISPONIVEL` (409, `POST /negociacoes`) | `novaNegociacao.ts` | "Esse empreendimento saiu da venda. A lista foi atualizada." — e a B07 **relê** neste código |
| A5 | `UNIDADE_INDISPONIVEL` (409, `POST /negociacoes`) | o da B12 em `novaNegociacao.ts` | "Essa unidade saiu do estoque antes de você confirmar. Nada foi registrado para o {nome}." O texto da corrida ("Outra negociação foi iniciada…") fica só para `UNIDADE_JA_EM_NEGOCIACAO` |
| A6 | `CLIENTE_NAO_ENCONTRADO` (404, `POST /negociacoes/direta`) | `negociacaoDoCliente.ts` | "Este cliente não está mais na sua carteira. Volte a Clientes e atualize a página." |
| A7 | `INTERESSE_NAO_ENCONTRADO` (404, `POST /negociacoes/direta`) | `negociacaoDoCliente.ts` | "Este interesse não está mais na sua carteira. Atualize a página do cliente." |
| A8 | `CLIENTE_NAO_ENCONTRADO` (404, `POST /clientes/:id/interesses`) | `estoqueDoCorretor.ts` | "Este cliente não está mais na sua carteira. Volte a Clientes e atualize a página." |

- [ ] **Passo 1 — testes primeiro:** um caso por código no teste de cada mapa, conferindo o texto (e que não é o
  genérico). Ver falhar.
- [ ] **Passo 2 —** os textos e a releitura do A4 na `NovaNegociacaoConectada` (relocalize a corrida da unidade, que já
  relê, e siga o mesmo caminho). Ver passar: `bun test lib/hub`. Promovido na conferência (18/10): duas funções puras
  em `novaNegociacao.ts` — `empreendimentoSaiuDaVenda(erro)` (a decisão de reler do A4, no padrão do
  `ehCorridaPelaUnidade`) e `explicacaoDaCorrida(erro, cliente)` (o texto da B12 por código, que estava no componente
  e sem ela não teria teste).

---

### Task 8: Textos da B09 e da B08 (A9–A13) e a lista de regressão

**Agente:** dw-implementador-tela
**Modelo:** opus — `NegociacaoConectada.tsx` é a maior tela do corretor, e o A12 e o A13 mudam comportamento com dois
contextos do mesmo código.
**Files:** Create `lib/hub/rendaDoCliente.ts` (+ `.test.ts`); Modify `components/hub/corretor/conectadas/DocumentosConectada.tsx`,
`lib/hub/errosDaNegociacao.ts`, `lib/hub/errosDaNegociacao.test.ts`, `components/hub/corretor/conectadas/NegociacaoConectada.tsx`,
`components/hub/gerente/conectadas/ClienteConectada.tsx` (B16: o mesmo contrato assinado)
**Interfaces:**
- Produces: `mensagemDaRenda(erro: unknown): string` em `lib/hub/rendaDoCliente.ts` (começa por `textoGeralDaAcao`);
  `mensagemDoContrato(erro: unknown): string` em `lib/hub/errosDaNegociacao.ts`, usada pela B08 e pela B16 no
  `contrato-assinado` (A13 e o `VENDA_INVALIDA` de hoje).
**Critérios:** A9–A13; o teste de regressão do item 5.

| # | Código | Onde | Texto / comportamento |
|---|---|---|---|
| A9 | `CLIENTE_NAO_ENCONTRADO` (404, `PUT /clientes/:id/renda`) | B09 "Declarar renda" — o texto sai do componente para `mensagemDaRenda` | "Este cliente não está mais na sua carteira. Atualize a página."; genérico "Não foi possível salvar a renda. Tente de novo." |
| A10 | `ENTREVISTA_SO_RENDA_INFORMAL` (422, entrevista) | `errosDaNegociacao.ts` (`mensagemDoErro`) | "Este cliente não tem renda informal declarada, então o processo não pede entrevista. A tela foi atualizada." — e a B08 **relê** neste código (hoje só no 409) |
| A11 | `MARCO_JA_REGISTRADO` (409, entrevista) | `errosDaNegociacao.ts` | "A entrevista já foi registrada neste processo. A tela foi atualizada." (o texto do formulário assinado, no outro mapa, fica) |
| A12 | `FORMULARIO_INEXISTENTE` (404, `formulario/arquivo`) | `errosDaNegociacao.ts` + B08 | "O formulário não está mais disponível no Hub. Peça ao correspondente para liberar de novo." — e o botão some depois deste código, como a C02 faz com `ASSINADO_INEXISTENTE` (`ProcessoConectada.tsx`) |
| A13 | `UNIDADE_INDISPONIVEL` (409, `contrato-assinado`) | o mapa do contrato | "A unidade desta negociação mudou de situação no estoque, e o contrato não foi registrado. Avise o Gerente." — só no contrato; nos outros usos do código, o texto de hoje ("…Escolha outra.") fica |

- [ ] **Passo 1 — testes primeiro:** `rendaDoCliente.test.ts`; em `errosDaNegociacao.test.ts`, estender a lista
  "códigos das ações que não podem cair no genérico" com A10, A11, A12 e A13 (A13 pela função do contrato). Ver
  falhar.
- [ ] **Passo 2 —** os mapas, a releitura do A10, o botão do A12 e o texto do A13 sem mudar os outros usos. Ver passar:
  `bun test lib/hub components/hub/corretor` e `bun x tsc --noEmit`.

---

### Task 9: e2e das mensagens do corretor e da B07 sem cliente (item 5, item 10)

**Agente:** dw-testador-e2e
**Files:** Create `e2e/mensagens-do-corretor.spec.ts`, `e2e/b07-sem-cliente.spec.ts`
**Interfaces:** Consumes `e2e/aviso-de-desistencia.spec.ts` e `e2e/pendencias-do-percurso.spec.ts` (padrão de API falsa).
**Critérios:** 101.5 (dois e2e provam o caminho), 101.10.

Casos: (1) B08 recebe 422 `ENTREVISTA_SO_RENDA_INFORMAL` → o texto do A10 e uma nova leitura; (2) B05 recebe 404
`VISITA_NAO_ENCONTRADA` no Reagendar → o texto e uma nova leitura; (3) `/dwhub/negociacoes/nova` sem `?cliente=` e com
`?cliente=abc`, com o pega-tudo respondendo 500 → nenhuma chamada a `/hub/corretor/negociacao/nova` e o painel com o
link "Ir para Clientes".

- [ ] **Passo 1 —** escrever e rodar os dois specs com `--reporter=line`.

---

## Levas e commits

- Leva 1 (em paralelo): Tasks 1, 2, 3 e 4. Leva 2 (depois da 1): Tasks 5, 7 e 8 — a 7 vem depois da 2 porque as duas
  mexem em `novaNegociacao.ts` e `NovaNegociacaoConectada.tsx`. Leva 3: Tasks 6 e 9, **uma de cada vez** (os e2e
  disputam as portas do `next dev`).
- Toda mensagem de commit termina com o marcador `(101-A task N)`, que o `/goal` usa para casar commit e task.
- A orquestradora faz um commit de docs na PR: a linha da 101 e a do risco aceito da D2 em `docs/BACKLOG.md`.
- A worktree sai da `main` de antes da #275: o `CLAUDE.md` dela ainda manda o último commit ser do Gabriel. A #275
  revoga isso; o `dw-conferente` e o `dw-revisor` são avisados no despacho, para não virar achado falso.

## Portões finais (dw-verificador)

- API: a bateria de `src/cliente`.
- Site: `bun test app lib components`, `bun x tsc --noEmit`, `bun x biome check --diagnostic-level=error <arquivos tocados>`.
- e2e: os três specs novos e os vizinhos que citam a B05/B07/B08 (`navegacao-sem-recarga`, `pendencias-do-percurso`,
  `aviso-de-desistencia`).
- Régua: `bun fidelity --group corretor` com código 0 (precisa do app Pen aberto no `design/dw-hub.pen` da
  `dw-aprova-titular`).
- `dw-revisor` limpo.

## Fora desta PR

Itens 3, 4, 6 e 7 (dependem do pen ou da API), A14–A29 e B1 (PR E), item 8 (PR F). A varredura por papel do Cauet
(branch local dele) não roda nesta máquina.
