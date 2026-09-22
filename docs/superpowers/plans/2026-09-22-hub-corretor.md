# Hub · Visão do corretor — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** as dez telas do corretor (B01–B10, mais os diálogos B11–B13) no Hub, com as leituras recortadas pela carteira dele.

**Architecture:** um arquivo de leituras por perfil, como o correspondente: `DrizzleLeiturasDoCorretor` implementa os métodos novos de `LeiturasDoHub`, um usecase `somente-leitura` por tela em `hub/usecases`, rota `GET /hub/corretor/...` com papel `CORRETOR`. No site, um componente de apresentação por tela em `components/hub/corretor/`, uma story por frame com `parameters.fidelity`, e uma "conectada" que busca os dados. As escritas usam os usecases que já existem.

**Tech Stack:** Bun, Hono, Drizzle, tsyringe-neo, zod 4, Next 16 (site), Storybook + régua de fidelidade.

**Spec:** `docs/superpowers/specs/2026-09-22-hub-corretor-design.md`

## Global Constraints

- Domínio em português, infra em inglês. Commits em inglês, sem `Co-Authored-By`.
- `// biome-ignore lint/style/useImportType` em todo import de token de DI.
- Teste antes da implementação nas leituras; nas telas, a régua de fidelidade é o teste.
- Testes de dentro de `packages/api`, com `env -u DATABASE_URL -u SUPABASE_URL bun test`.
- **Recorte sempre na consulta**, nunca filtrando no site. Carteira alheia responde 404.
- Nenhum dado inventado: o que o domínio não tem sai `null` e a tela desliga o controle (lista de lacunas na spec).
- Cada fatia fecha com `bun fidelity --group corretor` passando nas telas dela, `bun run tsc` e `biome check --diagnostic-level=error`.

---

## Fatia 1 — a base, B01, B02 e B03

### Task 1: A navbar e as rotas por papel

**Files:**
- Modify: `packages/site/components/hub/Navbar.tsx` (`AREAS_DO_CORRETOR`, sem `financiamentos`)
- Create: `packages/site/components/hub/corretor/conectadas/navbar.ts` (`NAVBAR_DO_CORRETOR`)
- Modify: `packages/site/app/dwhub/(protegido)/page.tsx` e `.../leads/page.tsx` (escolhem a tela pelo papel, como `clientes/page.tsx` já faz)

**Interfaces — Produces:** `AREAS_DO_CORRETOR: AreaHub[] = ['visao-geral', 'leads', 'clientes', 'negociacoes', 'imoveis']`, `NAVBAR_DO_CORRETOR = { areas: AREAS_DO_CORRETOR }`.

- [x] **Passo 1:** conferir no pen quais itens a navbar do corretor liga (`bun fidelity:pen node xaHtp --depth 3`, descendentes do `Navbar`) e espelhar em `AREAS_DO_CORRETOR`.
- [x] **Passo 2:** `ExigePapel` nas duas páginas com `papeis={['ADMIN_GERAL', 'CORRETOR']}`, escolhendo a conectada pelo `perfil.papel`.
- [x] **Passo 3:** `bun x tsc --noEmit` no site.
- [x] **Passo 4: commit** `feat(site): give the broker his own navbar and route split`.

### Task 2: `VisaoGeralCorretor` (B01)

**Files:**
- Create: `packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts`
- Modify: `packages/api/src/hub/repositories/LeiturasDoHub.ts` (tipos + `abstract visaoGeralDoCorretor(corretorId, agora)`), `DrizzleLeiturasDoHub.ts` (delega, como faz com `doCorrespondente`)
- Create: `packages/api/src/hub/usecases/VisaoGeralCorretor.ts` (+ `index.ts`, `registry.ts`, `handlers/internal.ts`)
- Test: `packages/api/src/hub/usecases/VisaoGeralCorretor.test.ts`

**Interfaces — Produces:**
```ts
interface ItemDaFila { tipo: 'LEAD_SEM_CONTATO' | 'INTERESSE_NOVO' | 'DOCUMENTO_DEVOLVIDO' | 'VISITA_AMANHA' | 'UNIDADE_ESCOLHIDA' | 'VISITA_A_CONFIRMAR'
  clienteId: string; cliente: string; detalhe: string; desdeEm: Date; href: string }
interface VisaoGeralDoCorretorLida {
  clientes: { total: number; novosNoMes: number }
  negociacoes: { ativas: number; aguardandoCaixa: number }
  precisaDeVoce: { total: number; vencendoHoje: number }
  fila: ItemDaFila[]   // as seis primeiras, ordenadas
}
```

- [x] **Passo 1: teste** (integração, `TestBed` + `tests/support/hub.ts`), seguindo `VisaoGeralAdmin.test.ts`:
  - os três indicadores contam só a carteira do corretor logado;
  - a fila traz um item de cada tipo e ignora o que é de outro corretor;
  - a ordem põe primeiro o que passou do prazo (2 dias sem contato), depois o mais antigo;
  - `CORRESPONDENTE` e `ADMIN_IMOVEIS` recebem `NAO_AUTORIZADO`.
- [x] **Passo 2:** rodar e ver falhar.
- [x] **Passo 3:** implementar a leitura (SQL com `cliente.corretor_id`, `interesse.corretor_id`, `negociacao.corretor_id`) e o usecase `hub_visao_geral_do_corretor`, `papeis = [CORRETOR]`.
- [x] **Passo 4:** rota `rota.get('/hub/corretor/visao-geral', leituras.VisaoGeralCorretor)`; teste passa.
- [x] **Passo 5: commit** `feat(hub): add the broker overview read (B01)`.

### Task 3: A tela B01

**Files:** `components/hub/corretor/VisaoGeral.tsx` + `.stories.tsx` + `conectadas/VisaoGeralConectada.tsx`; `fidelity.config.json` (grupo `corretor`, nó `xaHtp`).

- [x] **Passo 1:** exportar o alvo (`bun fidelity:pen export xaHtp`) e escrever a story com os dados do pen (Marina Souza, os seis itens da fila).
- [x] **Passo 2:** montar a tela com `TelaHub`, `Cabecalho`, `Indicador`, `Painel` e `LinhaComAcao`, reusando o que a A01 já usa.
- [x] **Passo 3:** `bun fidelity --pen xaHtp` até passar (limiar 0,85; as outras telas ficaram acima de 0,99).
- [x] **Passo 4:** ligar a conectada em `/dwhub` para o papel `CORRETOR`.
- [x] **Passo 5: commit** `feat(site): draw the broker overview (B01)`.

### Task 4: `LeadsDoCorretor` e as telas B02 e B03

**Files:** leitura + usecase + rota (`/hub/corretor/leads`); `components/hub/corretor/Leads.tsx`, stories dos nós `K18Emj` (B02) e `ZcQjY` (B03), conectada em `/dwhub/leads`.

**Interfaces — Produces:**
```ts
interface LeadDoCorretorLido { id: string; clienteId: string; cliente: string; cpfMascarado: string
  motivoDoBloqueio: string | null   // sempre null hoje — lacuna 1 da spec
  esperandoDesdeEm: Date; estado: EstadoNaFila; podeLiberar: boolean; podeRegistrarContato: boolean }
interface LeadsDoCorretorLidos { contagem: Record<EstadoNaFila | 'TODOS', number>; leads: LeadDoCorretorLido[] }
```

- [x] **Passo 1: teste:** só os leads da carteira; contagem por estado; CPF mascarado (`mascararCpf` de `@hub/objects`); `SEM_POSSIBILIDADE` vem com `podeLiberar: false`.
- [x] **Passo 2–3:** falhar, implementar.
- [x] **Passo 4:** telas. A B03 é diálogo sobre a B02, com motivo obrigatório; chama `POST /leads/:id/liberacao` (`LiberarContinuacao`) e recarrega. "Registrar" chama `PATCH /leads/:id/contato`.
- [x] **Passo 5:** fidelidade dos dois nós; `commit` `feat(hub,site): the broker lead queue and the release dialog (B02, B03)`.

### Task 5: Fechamento da fatia 1

- [x] `bun run tsc` nos dois pacotes, `biome check --diagnostic-level=error packages`, suíte da API.
- [x] `bun fidelity --group corretor` (dois nós até aqui) passando.
- [x] PR: **Hub · Visão do corretor, fatia 1 (B01–B03)**, com a lista de lacunas no corpo.

---

## Fatia 2 — B04, B05, B06, B11 e B13

### Task 6: `CarteiraDoCorretor` (B04)

Abas próprias: `TODOS`, `EM_NEGOCIACAO`, `AGUARDANDO_DOCUMENTO` (cliente com documento `DEVOLVIDO` ou tipo exigido ainda ausente), `SEM_NEGOCIACAO`.

- [ ] Teste: as quatro contagens; cliente de outra carteira fora; coluna `correspondente` vem de `negociacao.correspondente_id` e é `null` quando não há negociação.
- [ ] Implementar leitura + usecase + rota `/hub/corretor/clientes`; tela B04 (`nHnV7`) reusando a `Tabela`; conectada em `/dwhub/clientes` para o corretor.
- [ ] **commit** `feat(hub,site): the broker client list (B04)`.

### Task 7: `InteressesDoCorretor` e os diálogos de visita (B05, B06, B11, B13)

- [ ] Teste: interesses ativos da carteira, ordenados por tempo; a situação e a ação por estado do interesse e da visita; `Ver encerrados` traz `CONVERTIDO`/`NAO_SELECIONADO`.
- [ ] Implementar leitura + rota `/hub/corretor/interesses`; **página nova** `app/dwhub/(protegido)/interesses/page.tsx`, só para `CORRETOR`; telas `ywYcV` (B05), `sM7kR` (B06), `KEwwl` (B11), `jPMvw` (B13).
- [ ] Ações: `AgendarVisita` (`POST /visitas`), `ReagendarVisita`, `CancelarVisita`, `AvancarInteresse` (atender). O link do Google Agenda vem da API (`LinkDoGoogleAgenda`).
- [ ] **commit** `feat(hub,site): the broker interest queue and the visit dialogs (B05, B06, B11, B13)`.

### Task 8: Fechamento da fatia 2

- [ ] tsc, lint, suíte, `bun fidelity --group corretor` (seis nós).
- [ ] PR: **fatia 2 (B04–B06, B11, B13)**.

---

## Fatia 3 — B07, B08, B09, B10 e B12

### Task 9: `NovaNegociacao` (B07 e B12)

- [ ] Teste: só interesses ativos do cliente da carteira; o estado de cada unidade; cliente de outra carteira 404.
- [ ] Leitura + rota `/hub/corretor/negociacao/nova`; tela `rvS1t` (B07) e o estado `AUSgi` (B12), que aparece quando `IniciarNegociacao` devolve a corrida (`UNIDADE_INDISPONIVEL`).
- [ ] **commit** `feat(hub,site): start a negotiation from the broker side (B07, B12)`.

### Task 10: `NegociacaoDoCorretor` (B08)

- [ ] Teste: cabeçalho, linha do tempo comercial, bloco do correspondente (situação, parcela, entrada, última atualização), pendência aberta; negociação de outro corretor 404.
- [ ] Leitura + rota `/hub/corretor/negociacoes/:id`; tela `P8i5D`. Ações: `AvancarEtapa` e `AbrirSolicitacao` (troca e cancelamento). "Trocar" correspondente some (lacuna 4).
- [ ] **commit** `feat(hub,site): the broker negotiation screen (B08)`.

### Task 11: `DocumentosDoCliente` (B09)

- [ ] Teste: checklist por tipo com situação; acesso ativo enquanto a negociação está aberta e por 30 dias depois; tipo com acesso expirado mostra "Pedir ao admin".
- [ ] Leitura + rota `/hub/corretor/clientes/:id/documentos`; tela `UpAcZ`. Anexar usa `IniciarAnexo` + `ConfirmarAnexo`; expirado usa `PedirLiberacaoDeAcesso`.
- [ ] **commit** `feat(hub,site): the broker document checklist (B09)`.

### Task 12: Estoque (B10)

- [ ] `EstoquePorEmpreendimento` e `UnidadesDoEmpreendimento` passam a aceitar `CORRETOR`; teste do papel.
- [ ] Tela `wcGVg` em cartões, só consulta; "Registrar interesse" e "Compartilhar link" desligados (lacunas 3 e 5).
- [ ] **commit** `feat(hub,site): the broker stock view (B10)`.

### Task 13: Fechamento

- [ ] tsc, lint, suíte inteira, `bun fidelity --group corretor` com os treze nós.
- [ ] Atualizar a spec com o que a implementação mudou, e o `docs/dw-hub-wireframe-map.md` se o corretor ganhar rota nova (`/dwhub/interesses`).
- [ ] PR: **fatia 3 (B07–B10, B12)**. Push e PR só quando o usuário pedir.
