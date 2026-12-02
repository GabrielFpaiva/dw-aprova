# Plano — livre-2 · 125 · Hub · Filtros, visual e tabela

**Fatias 125-B (linha com hierarquia) e 125-C (cartão do celular), juntas: a mesma `Tabela`.** Spec:
`docs/superpowers/specs/2026-12-02-task-125-filtros-visual-e-tabela-design.md`. Frente
`Trabalho/.frentes/dw-aprova/dw-aprova-125-bc`, branch `feat/task-125-bc-linha-e-cartao`, **empilhada** em
`feat/task-125-a-barra-de-filtros` (D-13). Porta do e2e do site **3190** (celular 3192). Sem banco.

**Portão comum:** o da 125-A. **Prova de clique repetida (L-374):** os scripts da A2c/A3c e os desta fatia rodam de
novo em todo commit posterior que mexa em camada (o menu ⋯ é camada nova: posição, z, o `overflow: hidden` do painel
(`catalogo.css:913`) e a rolagem lateral entre 901 e 1439 px, que hoje é só da B02 (`:5615`; `.dwhub-fila-de-leads` só
existe em `corretor/Leads.tsx:249`)).

**Consumidores (grafo `dw-aprova-125-a@2d0512d`, ids completos, e `grep`):** a `Tabela` é importada por
`AbasDeLeitura.tsx`, `correspondente/VisaoGeral.tsx`, `corretor/Clientes.tsx`, `corretor/Leads.tsx`,
`financeiro/FilaDoFinanceiro.tsx`, `followup/FollowUps.tsx`, `gerente/Clientes.tsx`, `gerente/Desempenho.tsx`,
`gerente/Equipe.tsx`, `gerente/Financiamentos.tsx`, `gerente/Leads.tsx`, `gerente/PedidosDoTitular.tsx`,
`gerente/conectadas/PedidosDoAppConectada.tsx`. Só os quatro das listas declaram `papel`; os outros nove ficam
idênticos (D-8), e o teste de HTML da B1b prova isso por uma tabela sem papéis.

**Os e2e que clicam ação de linha nas telas de leads** (inventário de 02/12, por `grep` com o escopo de cada locator):

| arquivo:linha | botão | tela | o que muda |
|---|---|---|---|
| `encerrar-lead.spec.ts:94, 124, 147, 200, 256` | Encerrar (na linha; 124/147/256 contam 0) | B02 | passa pelo ⋯ da linha; **124, 147 e 256 afirmam ausência: abrir o ⋯ da linha antes de afirmar** (com o menu fechado a asserção passa sempre) |
| `encerrar-lead.spec.ts:123` | Reabrir | B02 | ⋯ (SEM_POSSIBILIDADE não tem principal, L-3) |
| `encerrar-lead.spec.ts:273, 282` | Liberar (282 conta 0, sem escopo de linha) | B02 | principal se o lead da fixture está em CONTATO_REALIZADO/EM_AVALIACAO; senão ⋯ (o testador lê a fixture); **282 afirma ausência: abrir o ⋯ da linha antes** |
| `largura-da-b02.spec.ts:68` | Encerrar | B02 | ⋯ |
| `novo-lead.spec.ts:387, 456, 463` | Liberar (sem escopo de linha; 463 conta 0) | B02 | idem 273; **463 afirma ausência: abrir o ⋯ da linha antes** |
| `triagem-do-lead.spec.ts:108, 161, 169, 178, 192, 204` | Triar, Delegar, Retomar (204 conta 0 de Triar e Delegar) | A02 | Delegar sempre no ⋯; Triar/Retomar pela L-2 com o estado da fixture; **204 afirma ausência: abrir o ⋯ antes** |
| `vinculo-do-lead.spec.ts:103, 117, 130, 161` | Vincular (117 conta 0 na 1ª linha) | A02 | ⋯; **117 afirma ausência: abrir o ⋯ da linha antes** |
| `envio-do-lead.spec.ts:194` | Redistribuir | A02 | ⋯ |
| `envio-do-lead.spec.ts:100, 143, 174` | Enviar (na linha da A02) | A02 | principal ou ⋯ pela L-2 com o estado da fixture (o implementador lê a fixture) |
| `envio-do-lead.spec.ts:118` | ausência de botão | A02 | abrir o ⋯ antes de afirmar a ausência |
| `filtros-da-fila-do-gerente.spec.ts:216, 286` | Enviar (na linha da A02) | A02 | principal ou ⋯ pela L-2 com o estado da fixture |
| `leads-do-gerente.spec.ts:122, 125, 127-129` | selo "Vencendo o prazo"; o subtítulo (:125, só na D); ausência de Registrar/Liberar (:127-129) | A02 | o selo sai (L-4); **a ausência só vale com o ⋯ aberto na 1ª linha** (menu fechado passa sempre) |

Fora: `triagem-do-lead.spec.ts:255` (C01 do correspondente), interesses, follow-up, equipe, financiamento.

**Mapa de levas** (refeito na pré-revisão de 02/12, achados 8 e 20): 1ª — B1a, B1b, B2, BC-pen; 2ª — B3, B4, B5, C1;
3ª — B3c, B4c, C1c, BC-prev; 4ª — B-provas-a, C-provas; 5ª — B-provas-b. As `*-provas` são três (a BC-provas tinha 10
critérios): **B-provas-a** (C-10 a C-13) e **B-provas-b** (C-14 a C-17), as duas na porta **3190** (B-provas-b depois da
a: o mesmo `next dev`), e **C-provas** (C-18, C-19), na porta **3192**. Task nenhuma passa de 4 critérios (C-n). Os
e2e das tasks da mesma leva correm em fila na 3190 (B3, B4 e B5 mexem em specs disjuntos; B3c, B4c e C1c cada uma no
seu spec novo). `Modelo: sonnet` sem motivo escrito = o padrão do papel (`ts-implementador`, `ts-testador-e2e`); só
`opus` e `haiku` levam motivo próprio.

---

### B1a · A ação principal e a urgência

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet (regra de tabela, com a tabela pronta na spec)
- **Depende de:** nada
- **Files:** `packages/site/lib/hub/acaoDaLinha.ts` (novo: `acoesDoLeadDoGerente`, `acoesDoLeadDoCorretor`,
  `urgenciaDoLead`) e `acaoDaLinha.test.ts`
- **Interfaces:** L-2, L-3, L-4.
- **Critérios:** C-14 `[lógica]` (as duas tabelas inteiras, uma asserção por linha, inclusive "sem triagem e sem
  corretor → ENVIAR, TRIAR no menu" e "SEM_POSSIBILIDADE → sem principal, Reabrir no menu"; vermelho: trocar a ordem
  RETOMAR/ENVIAR); C-15 `[lógica]` (L-4; sem `prazoDeContatoDias`, sem o "prazo era").
- **Portão:** comum + `bun test ./lib/hub/acaoDaLinha.test.ts`

### B1b · Papéis de coluna na `Tabela` e o menu ⋯

- **Agente:** ts-implementador (tela)
- **Modelo:** opus: menu com foco, setas e Esc dentro de uma linha clicável que navega, mais o `focoDeRetorno` quando
  a ação tira o ⋯ da página (lista §6, #280)
- **Depende de:** nada
- **Files:**
  - `packages/site/components/hub/Tabela.tsx` (`Coluna.papel`, `LinhaDaTabela.urgente` → `data-urgente`, `data-papel` nas células; sem `papel` o HTML é o de hoje; **o `CONTROLE` de `:45` ganha `[role="menu"]`** — o `[role="menuitem"]` é redundante, os itens são `button`) e `Tabela.test.tsx` (:5 e :130 da coluna CPF passam a uma coluna qualquer; casos novos dos papéis; o HTML de uma tabela sem papéis comparado ao de antes; **linha com `href`: clicar no contêiner do menu não navega**)
  - `packages/site/components/hub/MenuDaLinha.tsx` (novo: botão ⋯ `aria-haspopup="menu"`, nome "Mais ações para <nome>", `role="menu"`/`menuitem`, foco no 1º item, setas, Esc devolve o foco ao ⋯, toque fora fecha por `pointerdown`, item `perigo` em `--danger`; `data-slot` no ⋯ e nos itens; **ao escolher um item, devolve o foco ao ⋯ antes de chamar a ação dele**; **o menu `position: fixed` fecha ao rolar ou redimensionar com o foco no ⋯; quando a linha sai da leitura (releitura de 30 s da A02), com o foco na região da lista** (decisão do ts-consultor, 02/12: a mesma regra do `focoDeRetorno` do diálogo); reusa `teclaNoMenu` de `lib/hub/teclasDoSeletor.ts`) e `MenuDaLinha.test.tsx`, `MenuDaLinha.stories.tsx`
  - `packages/site/components/hub/catalogo.css` (desktop: 2ª linha do título, `data-urgente` com a faixa `--danger` na borda esquerda, `data-papel="numero"` com `tabular-nums` à direita, o menu sobre o painel sem ser cortado pelo `overflow` dele — abre por `position: fixed` calculada ou para cima quando falta espaço)
- **Interfaces:** spec § Contratos (`Coluna.papel`, `LinhaDaTabela.urgente`).
- **Critérios:** C-10 (vermelho: mudar o HTML de uma tabela sem papel e ver o teste de igualdade falhar); C-14, lado do
  menu (o clique no ⋯, **no contêiner `[role="menu"]`** e nos itens não navega pela linha: `efeitoDoClique` com o
  `[role="menu"]` no `CONTROLE`; **vermelho: tirar o `[role="menu"]` do `CONTROLE` e ver o teste "clicar no contêiner do
  menu numa linha com `href` não navega" falhar**; o item devolve o foco ao ⋯ antes da ação: vermelho, a ação chamada
  com o foco ainda no item; o menu fecha ao rolar, ao redimensionar e quando a linha some: um teste por gatilho).
- **Portão:** comum + `bun test ./components/hub/Tabela.test.tsx ./components/hub/MenuDaLinha.test.tsx`

### B2 · O mapa de cores das listas

- **Agente:** ts-implementador (tela) · **Modelo:** haiku: troca de tons numa tabela que a spec dá inteira
- **Depende de:** nada
- **Files:** `packages/site/components/hub/etapas.ts` (`ETAPA_CLIENTE`: tons da D-10) e `etapas.test.ts` (`:21`, `:45-55`),
  `gerente/Leads.tsx` e `corretor/Leads.tsx` (só os mapas `ESTADO`; **`CONTATO_PENDENTE` do corretor sai de `danger` para
  `warn` — D-15, decidida pelo ts-consultor e contestável pelo P.O.**), os testes que fixam tons:
  um teste novo em `components/hub/corretor/Leads.test.tsx` para o selo `CONTATO_PENDENTE` (nenhum fixava; `:155-160` é o link Encerrar e fica),
  `gerente/Clientes.test.tsx:19-20,40,62-63,84`, `gerente/Leads.test.tsx:43,229,244` e os demais que importam
  `ETAPA_CLIENTE`/`etapaDoCliente`; o comentário de `gerente/Leads.tsx:38-41` reescrito
- **Interfaces:** D-10, D-15.
- **Critérios:** C-16 (um teste que percorre `ETAPA_CLIENTE` e os `ESTADO` contra a tabela da D-10; vermelho: um tom
  fora dela; **teste "toda linha `CONTATO_PENDENTE` da B02 tem `data-tom="warn"` no selo"; vermelho: o selo de volta em
  `danger`. (O botão cheio só nasce na B4: hoje as ações são `LinkDeAcao` e um `<button class="dwhub-link">` cru no Liberar, `corretor/Leads.tsx:320-343`.)**). A prévia da B02 (BC-prev) mostra a aba "Contato pendente" antes
  e depois; **pendência no painel do P.O. com a opção "vencimento na leitura do corretor" (`vencendoOPrazo` em
  `/hub/corretor/leads`, outra task) como caminho alternativo ao vermelho**.
- **Portão:** comum + `bun test ./components/hub/etapas.test.ts ./components/hub/gerente/Clientes.test.tsx ./components/hub/gerente/Cliente.test.tsx ./components/hub/gerente/NovoCliente.test.tsx ./components/hub/gerente/Leads.test.tsx ./components/hub/gerente/Financiamentos.test.tsx ./components/hub/corretor/Clientes.test.tsx ./components/hub/corretor/Leads.test.tsx ./lib/hub/buscaGlobal.test.ts ./lib/hub/negociacaoDoCliente.test.ts` (os testes dos arquivos da task e dos consumidores de `ETAPA_CLIENTE`/`etapas.ts`, não a suíte de `./components/hub ./lib/hub`: L-104)

### B3 · A linha da A02

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet
- **Depende de:** B1a (`acoesDoLeadDoGerente`, `urgenciaDoLead`), B1b (`papel`, `MenuDaLinha`), B2 (`ESTADO`)
- **Files:**
  - `packages/site/components/hub/gerente/Leads.tsx` (colunas Lead `titulo` com a 2ª linha origem · WhatsApp · CPF mascarado (D-7), Situação `estado` com a triagem em texto com ponto, Corretor com o "Aguardando <nome> · <tempo>" em texto âmbar — sai a caixa `dwhub-envio-aguardando` (T6) —, Espera `numero` com o "prazo era N d", ação `acao`; sai a coluna Triagem e o `CelulaDaTriagem` com os três botões; a seleção em lote fica como está), `gerente/conectadas/LeadsConectada.tsx` (passa `prazoDeContatoDias` e os campos da L-2; **a A02 ganha o `focoDeRetorno`: a região da lista com `tabIndex={-1}` recebe o foco quando a ação da linha tira o ⋯ (Retomar, Enviar) ou o menu fecha porque a linha saiu da releitura de 30 s; lista §6, #280**), `gerente/Leads.stories.tsx`, `gerente/Leads.test.tsx` (:41 os dois selos "Vencendo o prazo" viram dois `data-urgente`; :177 o `data-slot="envio-aguardando"` vira o texto)
  - `packages/site/lib/hub/leadsDoGerente.ts` e `leadsDoGerente.test.ts` (:173, :174, :413 se fixam o selo)
  - `packages/site/e2e/triagem-do-lead.spec.ts` (:108–204), `vinculo-do-lead.spec.ts` (:103–161), `envio-do-lead.spec.ts` (**:100, 118, 143, 174, 194**), `leads-do-gerente.spec.ts` (**:122, 125, 127-129**), `filtros-da-fila-do-gerente.spec.ts` (**:216, 286**, o "Enviar" na linha da A02) (tabela acima; **toda ausência de botão afirmada com o ⋯ aberto**)
- **Interfaces:** L-2, L-4; spec § Contratos.
- **Critérios:** C-11; C-14 sítio A02 (uma ação cheia por linha; vermelho: duas cheias numa linha; **a ação que tira o ⋯ da linha devolve o foco à região da lista, que tem `tabIndex={-1}`: vermelho, o foco cair no `body`**; a ausência de Registrar/Liberar na A02 provada com o ⋯ aberto); C-15 sítio A02
  (vermelho: o selo de estado trocado pelo "Vencendo o prazo").
- **Portão:** comum + `bun test ./components/hub/gerente/Leads.test.tsx ./lib/hub/leadsDoGerente.test.ts ./lib/hub/acaoDaLinha.test.ts` + `cd packages/site && PLAYWRIGHT_PORT=3190 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/triagem-do-lead.spec.ts e2e/vinculo-do-lead.spec.ts e2e/envio-do-lead.spec.ts e2e/leads-do-gerente.spec.ts e2e/filtros-da-fila-do-gerente.spec.ts --workers=1`

### B4 · A linha da B02

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet
- **Depende de:** B1a, B1b, B2
- **Files:**
  - `packages/site/components/hub/corretor/Leads.tsx` (sai a coluna CPF, vai à 2ª linha com a origem; "Informar CPF" vai ao ⋯; Lead / Motivo / Espera `numero` / Situação / ação pela L-3; "Encerrar" só no ⋯; o "Enviados pelo Gerente" fica como está), `corretor/conectadas/LeadsConectada.tsx` (o `focoDeRetorno` dos diálogos aponta o ⋯ quando ele continua na linha, senão a região da lista), `corretor/Leads.stories.tsx` (`K18Emj`, `ZcQjY`, `C7IQs`), `corretor/Leads.test.tsx` (:287 "Aguardando Rafael Lima" se for da B02)
  - `packages/site/e2e/encerrar-lead.spec.ts` (**:124, 147, 256: abrir o ⋯ antes de afirmar a ausência**), `largura-da-b02.spec.ts:68`, `novo-lead.spec.ts:387, 456, 463` (tabela acima)
- **Interfaces:** L-3, D-15.
- **Critérios:** C-12; C-14 sítio B02 (vermelho: "Encerrar" visível fora do ⋯; a ausência de "Encerrar" na linha provada com o ⋯ aberto: o menu aberto mostra o item, o fechado não mostra botão); C-16 sítio B02 (D-15): toda linha `CONTATO_PENDENTE` com o selo `warn` e exatamente um botão cheio, o do contato; vermelho: o contato de volta como link.
- **Portão:** comum + `bun test ./components/hub/corretor/Leads.test.tsx ./components/hub/corretor/DialogoDeEncerrarLead.test.tsx ./lib/hub/acaoDaLinha.test.ts` + `cd packages/site && PLAYWRIGHT_PORT=3190 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/encerrar-lead.spec.ts e2e/largura-da-b02.spec.ts e2e/novo-lead.spec.ts --workers=1`
  (B3 e B4 correm juntas: arquivos disjuntos; os e2e da mesma worktree em fila)

### B5 · A linha da D04/A03 e da B04

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet
- **Depende de:** B1b, B2
- **Files:** `packages/site/components/hub/gerente/Clientes.tsx` (Cliente `titulo` com unidade, WhatsApp **e o CPF
  mascarado (`CPF •••.482.•••-••`, D-7)** na 2ª linha, Etapa `estado`, Equipe (corretor e "corresp. <nome>" em duas
  linhas), Atualizado `numero`; sai a coluna CPF e a CONTATO), `gerente/Clientes.stories.tsx`, `Clientes.a03.stories.tsx`,
  `gerente/Clientes.test.tsx`; `corretor/Clientes.tsx` (o mesmo, **com o CPF mascarado na 2ª linha**, sem a coluna
  Equipe: Correspondente na 2ª linha), `corretor/Clientes.stories.tsx`, `corretor/Clientes.test.tsx`;
  `packages/site/e2e/paginacao-das-listas.spec.ts` e `filtros-das-listas.spec.ts` se fixam célula de CPF
- **Interfaces:** spec § Contratos; D-7 (CPF na 2ª linha em todas as tabelas, C-13).
- **Critérios:** C-13 (vermelho: a coluna CPF de volta e o teste que a ausenta falhar; **o CPF mascarado aparece na 2ª
  linha da D04/A03 e da B04, e não some: vermelho, tirar o CPF da 2ª linha e ver o teste da linha falhar**).
- **Portão:** comum + `bun test ./components/hub/gerente/Clientes.test.tsx ./components/hub/corretor/Clientes.test.tsx ./components/hub/FiltrosDasListas.test.tsx` + `cd packages/site && PLAYWRIGHT_PORT=3190 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/paginacao-das-listas.spec.ts e2e/filtros-das-listas.spec.ts --workers=1`

### C1 · O cartão do celular pelos papéis

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet
- **Depende de:** B1b (`data-papel`)
- **Files:** `packages/site/components/hub/catalogo.css` (só o bloco "Celular e telas estreitas": `.dwhub-tabela[data-com-papeis]`
  monta a grade do cartão — 1ª linha `titulo` + `numero` à direita, 2ª `estado`, 3ª `contexto` em `--text-secondary`,
  embaixo `acao`; sem `::before` de rótulo; a faixa `data-urgente` na borda esquerda; toque de 44 px), `Tabela.tsx` (o
  `data-com-papeis` na `<table>` quando alguma coluna tem `papel`), `lib/hub/tabelaNoCelular.test.ts` (o cartão de
  rótulo e valor continua para a tabela sem papéis; o cartão novo só com `data-com-papeis`)
- **Interfaces:** —
- **Critérios:** C-18 (vermelho: o `::before` de rótulo aparecer no cartão com papéis); C-19.
- **Portão:** comum + `bun test ./lib/hub/tabelaNoCelular.test.ts ./components/hub/Tabela.test.tsx`

### BC-pen · A linha e o cartão no pen (orquestradora)

- **Agente:** a orquestradora, pela CLI do Pen · **Modelo:** —
- **Depende de:** nada (o pen já tem a A)
- **Files:** `design/dw-hub.pen`, os PNGs, script `ferramentas/pen/pen-125-bc-linha.txt`
- **O quê:** a linha nova na A02, B02 (`K18Emj`, `ZcQjY`, `C7IQs`), D04/A03 (`yr68K`, `BGJkG`, `pfG6f`) e B04
  (`nHnV7`, `n4Lt8X`); o tom novo das etapas nos nós do cabeçalho do cliente (`M6Ly8`, `m4HQL`, `FZBr5`) que mostrem
  uma etapa da D-10, **e nos que chegam ao FINANCIAMENTO info → âmbar por `rotuloNoCabecalho` (`etapas.ts:120-126`):
  `RAxNU` (`corretor/Cliente.stories.tsx:20-21`, espalha `A04.args`), `d2fJ5Q` e `s9YuJ` (`gerente/Cliente.stories.tsx:89,103`,
  `argsDaOrfa`)**; a B02 com o selo `CONTATO_PENDENTE` âmbar (D-15). O cartão do celular não tem nó (o pen é 1440): ele
  se prova no `test:e2e:celular` e nos prints.
- **Critérios:** C-17 · **Portão:** o do A-pen

### B3c · B4c · C1c · Provas de clique (três tasks, cada uma no seu spec: não há arquivo comum entre elas)

**O quê, comum às três** (L-374): clique de mouse de verdade, a 1440, 1024 e 901 (onde a tabela da B02 rola no painel e as outras três cortam pelo `overflow: hidden`, e o menu
não pode ser cortado: o item mais baixo da última linha é clicável sem rolar), e a 390 no cartão; o encaixe (L-379);
de novo os scripts da A (camada nova: o ⋯ é `position: fixed`).

- **B3c** · **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** B3
  - **Files:** `packages/site/e2e/menu-da-linha-da-a02.spec.ts` (novo)
  - **O quê:** o botão principal e o ⋯ de cada linha da A02, cada item do menu (o diálogo certo abre; Esc fecha e o foco
    volta ao ⋯); **rolar a página ou redimensionar com o menu aberto: ele fecha e o foco fica no ⋯ da mesma linha** (a 1280 px: abrir o ⋯ pelo teclado, rolar o painel de lado, conferir que o elemento ativo é o ⋯ daquela linha); a ação que tira o ⋯ (Retomar) leva o
    foco à região da lista; o clique no contêiner do menu não navega pela linha.
  - **Critérios:** C-14, C-15 · **Portão:** `cd packages/site && PLAYWRIGHT_PORT=3190 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/menu-da-linha-da-a02.spec.ts --workers=1`
- **B4c** · **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** B4
  - **Files:** `packages/site/e2e/menu-da-linha-da-b02.spec.ts` (novo)
  - **O quê:** o botão principal e o ⋯ de cada linha da B02 (Liberar, Informar CPF, Encerrar em vermelho, Reabrir), cada
    item do menu abre o diálogo certo, Esc devolve o foco ao ⋯; a linha `CONTATO_PENDENTE` com o selo âmbar e um só
    botão cheio (D-15).
  - **Critérios:** C-12, C-14 · **Portão:** `cd packages/site && PLAYWRIGHT_PORT=3190 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/menu-da-linha-da-b02.spec.ts --workers=1`
- **C1c** · **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** C1, B3, B4, B5 (o cartão das quatro listas)
  - **Files:** `packages/site/e2e/cartao-do-celular.spec.ts` (novo)
  - **O quê:** a 390 e 768 o cartão das quatro listas: 3 linhas e a ação embaixo, na própria vaga, sem cobrir o
    vizinho, sem rolagem lateral, toque de 44 px, a faixa de urgência da A02 sem linha cortada na borda.
  - **Critérios:** C-18, C-19 · **Portão:** `cd packages/site && PLAYWRIGHT_PORT=3190 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/cartao-do-celular.spec.ts --workers=1`

### BC-prev · Prévia ao P.O.

- **Agente:** ts-testador-e2e · **Modelo:** sonnet
- **Depende de:** B3, B4, B5, BC-pen
- **Files:** `.ferramentas/relatorios/livre-2-bc/previa.html` na pasta principal (arquivo único, fora do repo) e cópia em
  `C:\Users\detup\Downloads\dw-hub-125-bc-previa.html`
- **O quê:** a A02 e a D04 a 1440 e a 390 (linha e cartão), com o ⋯ aberto, **a B02 na aba "Contato pendente" antes
  (vermelho) e depois (âmbar, D-15)**, e as decisões `CONTESTÁVEL` desta fatia (D-7, D-9, D-10, **D-15, em destaque**);
  pendência no painel com `seguiu` e, para a D-15, a opção "vencimento na leitura do corretor" como caminho alternativo
  ao vermelho.
- **Critérios:** — (prévia)
- **Portão:** o arquivo abre no Chrome sem rede (imagens embutidas)

### BC-provas · Provas da 125-B+C (dividida em B-provas-a, B-provas-b e C-provas: eram 10 critérios numa task só)

**Antes do fluxo, comum:** o `next dev` na 3190 (3192 para o celular) com a API de mentira das quatro listas, com um
lead de cada linha da tabela da L-2 (delegado; sem triagem e sem corretor; triado com corretor; vencendo o prazo com
envio aguardando) e da L-3 (cada estado da B02, um com `podeLiberar`, um com `podeInformarCpf`, um
`CONTATO_PENDENTE`); o Storybook estático e o `PENCIL_MCP_BIN`. Os prints de cada task vão em sua pasta de
`docs/relatorios/2026-12-02-livre-2-bc/prints/` (commit só dele no fim, com o relatório).

#### B-provas-a · A tabela e as linhas (C-10 a C-13)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** B1b, B3, B4, B5, BC-pen, B3c, B4c
- **Files:** `docs/relatorios/2026-12-02-livre-2-bc/prints/linha/`
- **O quê:** prints a 1440 da A02, B02, D04/A03 e B04 (C-11 a C-13: 2ª linha do nome com o CPF mascarado, Situação,
  Espera/Atualizado `numero` à direita); duas tabelas sem `papel` (Desempenho, Fila do Financeiro) iguais às da `main`
  (C-10: opt-in).
- **Critérios:** C-10, C-11, C-12, C-13
- **Portão:** os prints gravados (data e tamanho conferidos); o teste de HTML sem papéis da B1b colado verde

#### B-provas-b · O ⋯, a urgência, o mapa de cores e a régua (C-14 a C-17)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** B-provas-a (o mesmo `next dev` da 3190), B2, BC-pen, B3c, B4c
- **Files:** `docs/relatorios/2026-12-02-livre-2-bc/prints/menu/`
- **O quê:** o ⋯ aberto na A02 e na B02 (C-14), a linha urgente (C-15), a B02 na aba "Contato pendente" com o selo âmbar
  e um botão cheio só (C-16, D-15); vídeo "⋯ → Delegar → fechar" na A02 e "Liberar" na B02; a régua `admin`, `corretor`,
  `gerente` colada linha a linha, com os nós do cabeçalho do cliente e `RAxNU`, `d2fJ5Q`, `s9YuJ` (C-17).
- **Critérios:** C-14, C-15, C-16, C-17
- **Portão:** régua em código 0 ou só falhas conhecidas; os prints e os vídeos gravados

#### C-provas · O cartão do celular (C-18, C-19)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** C1, C1c, BC-pen (porta **3192**, independente das
  B-provas)
- **Files:** `docs/relatorios/2026-12-02-livre-2-bc/prints/cartao/`
- **O quê:** a 390 e 768 o cartão das quatro listas (C-18, C-19), com a urgência da A02.
- **Critérios:** C-18, C-19
- **Portão:** `test:e2e:celular` na 3192 sem falha nova
