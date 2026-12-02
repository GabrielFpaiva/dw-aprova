# Plano — livre-2 · 125 · Hub · Filtros, visual e tabela

**Fatia 125-A · barra de filtros.** Spec: `docs/superpowers/specs/2026-12-02-task-125-filtros-visual-e-tabela-design.md`
(daqui em diante "a spec"; os C-n, D-n e L-n são dela). Frente `Trabalho/.frentes/dw-aprova/dw-aprova-125-a`,
branch `feat/task-125-a-barra-de-filtros`, de `origin/main` `2d0512db`. Porta do e2e do site **3180** (celular 3182).
Sem banco: o site testa com a API de mentira.

**Portão comum** (toda task que muda código ou teste, rodado de dentro da worktree):
`cd packages/site && bun x tsc --noEmit` · `bun x biome check --diagnostic-level=error <arquivos da task>` (da raiz;
nunca `--write` em caminho amplo) · os testes da task e dos consumidores, por caminho com `./`. E `git diff --exit-code origin/main --
packages/site/app/dwhub/tokens.css` (decisão 2 do P.O.; vale para as fatias B+C e D, que usam este portão). O repo não tem
`pre-commit` nem `pre-push` (sem `.husky`, sem `lint-staged`): o CI roda `biome check --diagnostic-level=error .`, o
`tsc` de todos os pacotes e os testes, e é esse o rigor do lint aqui. `CEGOS:` nenhum além da B16 do
`e2e/storybook/celular.spec.ts` (falha conhecida).

**Prova de clique repetida (L-374):** o script da A2c roda de novo em todo commit posterior desta fatia que mexa em
camada (posição, z, overflow, transform, fixo/grudado, invólucro novo), inclusive os de correção.

**Mapa de levas** (refeito na pré-revisão de 02/12, achados 7, 8 e 20): 1ª — A1, A-pen; 2ª — A2; 3ª — A2c, A3;
4ª — A3c, A4, A-prev; 5ª — A4c; 6ª — A-provas-1; 7ª — A-provas-2 (mesmo `next dev` da 3180). A4 vem **depois** da A3 (os dois editam
`FiltrosDasListas.test.tsx`, `e2e/filtros-das-listas.spec.ts` e `e2e/paginacao-das-listas.spec.ts`); A4c depois da A3c (o
mesmo `barra-de-filtros-nas-listas.spec.ts`). Task nenhuma passa de 4 critérios (C-n). Os e2e da mesma worktree vão em
fila na 3180 (A3c e A4 na mesma leva: o Playwright de um espera o do outro). `Modelo: sonnet` sem motivo escrito = o
padrão do papel (`ts-implementador`, `ts-testador-e2e`); só `opus` e `haiku` levam motivo próprio.

---

### A1 · `Seletor` com `ativo` e as regras da barra

- **Agente:** ts-implementador (tela) · overlay `agentes/implementador-tela.md`
- **Modelo:** sonnet (padrão do papel; regra pequena e tabela de decisão pronta na spec)
- **Depende de:** nada
- **Files:**
  - `packages/site/components/hub/Seletor.tsx` (prop `ativo`, `data-ativo`, `aria-label` "<nome>: <rótulo>, filtro ligado"; **vale para os `Seletor` que ficam fora da barra — período, mês e os com opção "todos" (D-5, C-1); na barra o filtro é o botão "Filtrar (n)" com o painel (D-17)**)
  - `packages/site/components/hub/catalogo.css` (`.dwhub-seletor[data-ativo]`: borda, texto e ícone `--navy`, fundo `--navy-soft`; tokens de `app/dwhub/tokens.css`, sem valor arbitrário)
  - `packages/site/lib/hub/barraDeFiltros.ts` (novo: `filtrosLigados`, `textoDoTotal` de 3 parâmetros, `mudancasDeLimparTudo`, e `mostrarLimparTudo(n, busca)` se o executor quiser testá-la pura — opcional) e `barraDeFiltros.test.ts`
  - `packages/site/components/hub/Seletor.test.tsx` (novo)
- **Interfaces:** spec § Contratos (`Seletor` `ativo`); L-1 e as respostas ao `ts-logico` de L-1 (as 9: dimensão
  ligada = tem chip; o `ativo` do `Seletor` fora da barra = valor ≠ "todos" (D-5); `total` indefinido enquanto relê; `total = 0`, `daAba = 5` dá "0 de 5 leads" sempre; id
  duplicado, o primeiro vence; mesma chave em duas dimensões, dois chips e um campo no `mudancasDeLimparTudo`;
  `mudancasDeLimparTudo` só com as chaves das dimensões e `busca`; `ausente` só de espaços é presente; `±Infinity`
  indefinido, `-0` imprime "0").
- **Critérios:** C-1 (teste: sem `ativo` o HTML do gatilho é idêntico ao de hoje; com `ativo`, `data-ativo` e o nome
  acessível — vermelho: tirar o `data-ativo`); C-3 `[lógica]` (tabela de L-1 inteira, casos de borda 0, 1, N = M,
  N < M, `daAba` indefinido, escolhido ausente, `escolhido === ''`, `ausente` `''` e de espaços, ids duplicados,
  `±Infinity`, `-0`; vermelho: inverter o singular/plural).
- **Portão:** comum + `bun test ./lib/hub/barraDeFiltros.test.ts ./components/hub/Seletor.test.tsx ./components/hub/FiltrosDasListas.test.tsx`

### A-pen · Desenho da barra no pen (orquestradora)

- **Agente:** a orquestradora, pela CLI do Pen (`ferramentas/pen/penx.sh`), nunca `bun fidelity:pen export`
- **Modelo:** — (sessão)
- **Depende de:** nada (o desenho sai do protótipo da auditoria e da spec)
- **Files:** `design/dw-hub.pen`; `design/telas/<id>.png` dos nós; `fidelity.config.json` (o nó novo da A02 no grupo
  `admin`, D-4); script em `.claude/tres-saberes/projetos/dw-aprova/ferramentas/pen/pen-125-a-barra.txt`
- **O quê:** os componentes novos do pen: `Z3haB` **C · Barra de filtros** (abas em cima; busca, o botão "Filtrar (n)",
  chips, "Limpar tudo", "N de M", ordem; **um botão só, sem `Seletor` das dimensões em linha: D-17**), `qZ4Xk` **C ·
  Filtro** e `z1YHm` **C · Filtro ativo** (o botão "Filtrar (n)" sem e com filtro ligado) e `clYXf` **C · Chip de
  filtro** (o `XfLGW` que este plano citava não existe mais); nó novo **A02 · Leads para recuperar** (`usvJ9`) a 1440 a
  partir do protótipo (com os 3 indicadores de hoje: eles só saem na 125-D, e o painel "Fila de leads" também); os nós `K18Emj`,
  `ZcQjY`, `C7IQs` (B02, com a aba "Recuperado" e sem o "Todos os status"), `nHnV7`, `n4Lt8X` (B04), `yr68K`, `BGJkG`,
  `pfG6f` (D04/A03), os nove da D03 (`Hznv4`, `xjBPH`, `MPaej`, `bMO7v`, `bQnOe`, `NqphL`, `ifutS`, `OdCdp`, `ywAkd`;
  sem o "Filtrar por perfil"), **`JK41B` (A11 · Equipe, grupo `admin`, `fidelity.config.json:64`: a mesma `Equipe.tsx:98`,
  também sem o "Filtrar por perfil")** e `s1u8HC` (A07) com a barra. O desenho do painel de filtros aberto sob o botão
  (D-17) entra num nó de apoio se o protótipo o tiver. Antes de exportar, comparar o PNG novo
  com o da `main` fora da caixa da barra (lista §8, deriva do antialias) e escrever a deriva na PR.
- **Critérios:** C-9 (o desenho; a régua fecha na A-provas-2)
- **Portão:** cada nó sem `problems` no `Get` do script; os PNGs gravados com o arquivo novo (data e tamanho conferidos)

### A2 · `BarraDeFiltros` e o `FolhaDeFiltros` (painel no desktop, folha no celular)

- **Agente:** ts-implementador (tela)
- **Modelo:** opus: a folha de baixo junta foco preso, `inert`, Esc, toque fora e o voltar do WebView, a classe de
  defeito que mais voltou na lista §6 e §9
- **Depende de:** A1 (`filtrosLigados`, `textoDoTotal`, `Seletor` `ativo`)
- **Files:**
  - `packages/site/components/hub/BarraDeFiltros.tsx` (novo) e `BarraDeFiltros.test.tsx`, `BarraDeFiltros.stories.tsx` (desktop com 0, 2 filtros e busca, e com o painel aberto; celular 390 com a folha aberta)
  - `packages/site/components/hub/FolhaDeFiltros.tsx` (novo; **um componente só nas duas larguras: painel ancorado sob o botão ≥ 900 px, folha de baixo abaixo disso, a posição por CSS** — D-17; reusa `useFocoDoDialogo` e `useIdsDoDialogo` de `Dialogo.tsx`, `FundoDoDialogo`)
  - `packages/site/components/hub/Abas.tsx` (a lista rola de lado a 390 com a borda esmaecida, a ativa entra na vista ao trocar — C-7) e `Abas.test.tsx`
  - `packages/site/components/hub/catalogo.css` (barra no desktop; o que muda abaixo de 900 px **só** no bloco "Celular e telas estreitas" do fim do arquivo)
- **Interfaces:** spec § Contratos (`BarraDeFiltrosProps` com `abas`, `DimensaoDoFiltro`, e o parágrafo do "Filtrar
  (n)", um botão que abre o `FolhaDeFiltros`); D-17; matriz da spec, linhas do painel, da folha e da barra.
- **Critérios:** C-2 (o componente: as `Abas` na 1ª linha pela prop `abas`; **o "Filtrar (n)" é um botão que abre o
  `FolhaDeFiltros` — no desktop, painel ancorado sob ele, com as dimensões e as opções à vista e a escolhida marcada;
  não há `Seletor` das dimensões em linha; vermelho: renderizar `Seletor` de dimensão na barra**; chips removíveis, "Limpar tudo" com `mudancasDeLimparTudo` **e `busca.aoMudar('')` (zera o campo)**, foco
  depois de tirar um chip e depois de limpar, **ambos com `preventScroll`**, `data-slot` no ✕ do chip, no "Limpar
  tudo", no "Filtrar"/"Filtros"; a `ordem` e o `extra` no lugar; vermelho: o foco cair no `body` ao tirar o último
  chip; vermelho: "Limpar tudo" sem `aoMudar('')` deixa o campo com o texto);
  C-6 (folha e painel: foco no título ao abrir, Tab preso, Esc, ✕ e toque fora fecham e devolvem o foco ao botão
  ("Filtrar (n)"/"Filtros (n)"), fundo `inert`, "Ver N <unidade>" com o total e a `unidade` da prop
  (`['cliente','clientes']` dá "Ver 3 clientes"), "Não foi possível contar" no erro, aplica na hora — D-12; trava de
  rolagem por `html:has(...)`, nunca `body.style`; **um componente só nas duas larguras: ao cruzar 900 px com ele
  aberto, a folha só muda de posição pelo CSS, sem desmontar (o foco e a escolha ficam) e sem prender o `inert` (sai ao
  fechar); o gatilho é o mesmo botão, com o rótulo por CSS ou por largura medida no clique, nunca dois controles
  trocados por JS; o mesmo para o `extra`/"Selecionar"** — vermelho: a folha aberta a 390, janela a 1024 e o `inert`
  ainda no fundo depois de fechar, ou o `FolhaDeFiltros` desmontando ao cruzar 900 px); C-7 (a aba ativa entra na
  vista com `preventScroll`, a página não rola).
- **Portão:** comum + `bun test ./components/hub/BarraDeFiltros.test.tsx ./components/hub/Abas.test.tsx ./lib/hub/barraDeFiltros.test.ts`

### A2c · Prova de clique da barra (story)

- **Agente:** ts-testador-e2e · overlay `agentes/testador-e2e.md`
- **Modelo:** sonnet (padrão do papel)
- **Depende de:** A2
- **Files:** `packages/site/e2e/storybook/barra-de-filtros.spec.ts` (novo, roda no Storybook estático como o
  `celular.spec.ts`)
- **O quê:** clique de mouse de verdade em cada controle (o ✕ de cada chip, "Limpar tudo", **o botão "Filtrar (n)" e
  uma opção no painel do desktop, o "Ver N" e o fundo do painel**; "Filtros (n)", uma opção na folha, "Ver N", o fundo
  da folha), a 1440, 1024, 901, 768 e 390; conferir no próprio elemento a mudança (chip some, `aria-expanded` do botão,
  painel/folha aberto/fechado, o foco de volta no botão); **folha aberta a 390 e a janela redimensionada para 1024: o
  mesmo diálogo continua aberto, agora como painel, com o foco e a escolha intactos, e o fundo some do `inert` ao
  fechar**; o **encaixe** (L-379): o painel ancorado sob o botão dentro da janela, sem ser cortado pelo `overflow` da
  tela e sem cobrir os chips quando fechado; cada chip
  dentro da faixa dos chips sem cobrir o vizinho, a faixa rola de lado dentro dela, sem rolagem da página a 390, e a
  sombra da folha sem linha na borda.
- **Critérios:** C-2, C-6, C-7 (o que só o navegador vê)
- **Portão:** `cd packages/site && PLAYWRIGHT_PORT=3180 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/storybook/barra-de-filtros.spec.ts -c playwright.celular.config.ts --workers=1` (a config do Storybook estático; o testador confere qual config monta o `storybook-static` e escreve o comando certo no relato)

### A3 · A barra na A02 e na B02

- **Agente:** ts-implementador (tela)
- **Modelo:** sonnet (padrão; o componente já está pronto)
- **Depende de:** A2, A-pen (a story da A02 leva o id do nó novo em `parameters.fidelity`)
- **Files:**
  - `packages/site/components/hub/gerente/Leads.tsx` (sai `FiltrosDaFila`/`SeletoresDaFila` do `Cabecalho`; `BarraDeFiltros` com as `Abas` pela prop `abas`, logo acima do `Painel`, com **só** as dimensões triagem, atribuição, origem e crédito (D-16: `corretores`, `corretorEscolhido` e `aoFiltrarCorretor` de `:140-152` **não** entram na barra), a busca, a ordem, `total.unidade = ['lead','leads']` e o "Selecionar" do lote como `extra`; a barra do lote em seleção fica onde está), `gerente/conectadas/LeadsConectada.tsx` (dimensões a partir de `lib/hub/leadsDoGerente.ts`; `total` = `pagina.total`, `daAba` = `contagem[abaAtiva]`, e `total` indefinido enquanto relê; **"Limpar tudo" faz `clearTimeout` do timer da busca (`:195-222`) e `setTexto('')`**; `lerFiltrosDosLeads` segue devolvendo `corretor: null`, e se a A3 usar a `trocar` genérica do `useFiltrosNaUrl` o `?corretor=` de link antigo continua fora da chamada), `gerente/Leads.stories.tsx` (`Padrao` com `parameters.fidelity = { pen: 'usvJ9' }` (o nó que a A-pen criou), D-4; as stories filtradas mostram chips), `gerente/Leads.test.tsx`
  - `packages/site/components/hub/corretor/Leads.tsx` (sai o `Seletor` "Filtrar por status" e o `STATUS`; nasce a aba `RECUPERADO` — D-6; `BarraDeFiltros` sem dimensões, com as `Abas`, busca, total (`['lead','leads']`) e ordem), `corretor/conectadas/LeadsConectada.tsx` (`?estado=RECUPERADO` abre a aba; **"Limpar tudo" chama `busca.aoMudar('')` do `useBuscaNaUrl`**), `corretor/Leads.stories.tsx`, `corretor/Leads.test.tsx`
  - `packages/site/components/hub/FiltrosDasListas.test.tsx` (:45-216, "Todos os status" em :47 sai; os "Filtrar por …" da A02 passam pela barra)
  - `packages/site/e2e/filtros-da-fila-do-gerente.spec.ts` (:123, :315), `packages/site/e2e/paginacao-das-listas.spec.ts` (o "N de M" ao lado do "Mostrando")
  - texto: os comentários de `gerente/Leads.tsx` que dizem "filtros no cabeçalho" e o de `corretor/Leads.tsx:48-51` ("O seletor 'Todos os status' (task 20) é o mesmo recorte das abas…") reescritos para o que fica
- **Interfaces:** spec § Contratos; D-2, D-6, D-16.
- **Critérios:** C-2 (sítios A02 e B02); C-4 (vermelho: tirar a aba Recuperado e ver o teste de `?estado=RECUPERADO`
  falhar); C-8 (a busca digitada durante a remoção de um chip fica; trocar filtro volta à página 1; **teste "digitar e
  limpar em menos de 300 ms" nas duas telas: o campo fica vazio e o texto velho não volta, a A02 pelo `clearTimeout`, a
  B02 pelo `aoMudar('')`; vermelho: tirar o `clearTimeout` e ver a busca velha voltar**). Os dois testes do D-16
  (`leads-do-gerente.spec.ts:152-159` e `leadsDoGerente.test.ts:33-46`) seguem verdes **sem edição**.
- **Portão:** comum + `bun test ./components/hub/gerente/Leads.test.tsx ./components/hub/corretor/Leads.test.tsx ./components/hub/FiltrosDasListas.test.tsx ./lib/hub/leadsDoGerente.test.ts` + `cd packages/site && PLAYWRIGHT_PORT=3180 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/filtros-da-fila-do-gerente.spec.ts e2e/filtros-das-listas.spec.ts e2e/paginacao-das-listas.spec.ts e2e/leads-do-gerente.spec.ts --workers=1`

### A4 · A barra na D04/A03, B04, D03 e A07

- **Agente:** ts-implementador (tela)
- **Modelo:** sonnet (padrão)
- **Depende de:** A2, A3 (o mesmo `FiltrosDasListas.test.tsx`, `e2e/filtros-das-listas.spec.ts` e `e2e/paginacao-das-listas.spec.ts`: A4 corre depois da A3 e parte do commit dela; achado 7 da pré-revisão)
- **Files:**
  - `packages/site/components/hub/FiltrosDasListas.test.tsx` (**a A3 e a A4 editam este arquivo**: a A4 tira o que a A3 deixou da B04 `:50`, A03 `:101,:206`, A07 `:118` e A11 `:141`; a D03/A11 sem o "Filtrar por perfil" e o `ativo` dos `Seletor` fora da barra)
  - `packages/site/components/hub/gerente/Clientes.tsx` (corretor e crédito como dimensões; busca; total `['cliente','clientes']`), `gerente/conectadas/ClientesConectada.tsx`, `gerente/Clientes.stories.tsx`, `gerente/Clientes.a03.stories.tsx`, `gerente/Clientes.test.tsx`
  - `packages/site/components/hub/corretor/Clientes.tsx` (etapa como dimensão), `corretor/conectadas/ClientesConectada.tsx`, `corretor/Clientes.stories.tsx`
  - `packages/site/components/hub/gerente/Equipe.tsx` (D03 **e A11**, a mesma tela `:98`: sai o "Filtrar por perfil" — C-5; busca e total `['pessoa','pessoas']` na barra), `gerente/conectadas/EquipeConectada.tsx`, `gerente/Equipe.stories.tsx`, **`gerente/Equipe.a11.stories.tsx` (`:20`, nó `JK41B`, grupo `admin`)**
  - `packages/site/components/hub/gerente/Financiamentos.tsx` (busca e total `['processo','processos']` na barra), `gerente/conectadas/FinanciamentosConectada.tsx`, `gerente/Financiamentos.stories.tsx`
  - o estado ativo nos `Seletor` com "todos" das telas fora da barra (D-5): `correspondente/VisaoGeral.tsx`, `corretor/Interesses.tsx`, `gerente/Imoveis.tsx`, `notificacoes/Notificacoes.tsx`, `gerente/Auditoria.tsx` (os chips com "todos"; o período não)
  - `packages/site/e2e/filtros-das-listas.spec.ts`, `packages/site/e2e/paginacao-das-listas.spec.ts` (as partes de clientes, equipe e financiamentos)
- **Interfaces:** spec § Contratos; D-2, D-5.
- **Critérios:** C-2 (sítios D04/A03, B04, D03, A07); C-5 (D03 e A11; vermelho: o seletor de perfil de volta e o teste
  que afirma a ausência dele falhar); C-1 nos sítios fora da barra (o `ativo` só com valor ≠ "todos"); C-8 nos sítios
  (**teste "digitar e limpar em menos de 300 ms" na D04/A03, B04, D03 e A07: o campo fica vazio e o texto velho não
  volta, pelo `busca.aoMudar('')`; vermelho: tirar o `aoMudar('')` do "Limpar tudo" e ver a busca velha voltar**).
- **Portão:** comum + `bun test ./components/hub/gerente/Clientes.test.tsx ./components/hub/gerente/Equipe.test.tsx ./components/hub/gerente/Financiamentos.test.tsx ./components/hub/corretor/Clientes.test.tsx ./components/hub/corretor/Interesses.test.tsx ./components/hub/correspondente/VisaoGeral.test.tsx ./components/hub/notificacoes/Notificacoes.test.tsx ./components/hub/gerente/Auditoria.test.tsx ./components/hub/FiltrosDasListas.test.tsx ./lib/hub/barraDeFiltros.test.ts ./lib/hub/filtrosNaUrl.test.ts` (os testes dos arquivos da task e dos consumidores, não a suíte de `./lib/hub` inteira: L-104) + `cd packages/site && PLAYWRIGHT_PORT=3180 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/filtros-das-listas.spec.ts e2e/paginacao-das-listas.spec.ts --workers=1`
  (A4 corre depois da A3; o e2e da mesma worktree vai em fila com o da A3c, que está na mesma leva — overlay do testador)

### A3c · Prova de clique na A02 e na B02 · A4c · na D04, B04, D03 e A07

- **Agente:** ts-testador-e2e · **Modelo:** sonnet
- **Depende de:** A3 (A3c) e A4, A3c (A4c: o mesmo arquivo `barra-de-filtros-nas-listas.spec.ts`, A4c depois da A3c)
- **Files:** `packages/site/e2e/barra-de-filtros-nas-listas.spec.ts` (novo; o script cresce a cada tela)
- **O quê:** como a A2c, agora nas telas montadas com a API de mentira (`page.route`): abrir o "Filtrar (n)" e escolher
  no painel, ver o chip, tirar o chip, "Limpar tudo", a folha a 390; o "N de M" muda com a busca; a URL segue; **digitar e clicar "Limpar tudo" em
  menos de 300 ms com a URL ainda sem busca: o campo fica vazio e a URL não ganha o texto velho**; o rodapé da folha
  diz "Ver N <unidade>" da tela (clientes na D04/B04). Encaixe a 1440, 1024, 901, 390.
- **Critérios:** C-2, C-6, C-8 nos sítios
- **Portão:** `cd packages/site && PLAYWRIGHT_PORT=3180 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/barra-de-filtros-nas-listas.spec.ts --workers=1`

### A-prev · Prévia ao P.O. (L-377)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet
- **Depende de:** A3 (a primeira tela com a barra) e A-pen
- **Files:** `.ferramentas/relatorios/livre-2-a/previa.html` na pasta principal (arquivo único do `embutir.mjs`, fora do
  repo) e cópia em `C:\Users\detup\Downloads\dw-hub-125-a-previa.html`
- **O quê:** a A02 e a B02 a 1440 e a 390, sem filtro e com dois filtros e busca, a folha aberta, e o texto das
  decisões `CONTESTÁVEL` desta fatia (D-2, D-6). Vai ao painel do P.O. como pendência com `seguiu` (o protótipo já foi
  aprovado em 02/12): as rodadas de revisão desta fatia seguem; se a resposta mudar a página, a correção entra antes da PR.
- **Critérios:** — (prévia)
- **Portão:** o arquivo abre no Chrome sem rede (imagens embutidas)

### A-provas-1 · Provas da 125-A: a barra nas telas (dividida da A-provas na pré-revisão: 7 critérios eram demais)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet
- **Depende de:** A3, A4, A-pen, A3c, A4c
- **Antes do fluxo:** o Storybook estático construído na worktree (`cd packages/site && bun run storybook:build`, o script que
  o `celular.spec.ts` usa) para a régua e os prints; o `next dev` da frente na 3180 com a API de mentira do e2e
  (`page.route` das leituras `/hub/dono/leads`, `/hub/corretor/leads`, `/hub/admin/clientes`, `/hub/corretor/clientes`,
  `/equipe`, `/hub/admin/financiamentos`, com `pagina` e `contagem` coerentes: `pagina.total` ≤ `contagem[aba]`, e um
  caso com busca em que `total < daAba`); o `PENCIL_MCP_BIN` do `projeto.md` para a régua.
- **Files:** `docs/relatorios/2026-12-02-livre-2-a/prints/` (na branch, commit só dele no fim, com o relatório)
- **O quê:** prints a 1440 e 390 de A02, B02, D04, B04, D03 (e A11), A07 sem filtro e com filtros (C-2), a B02 na aba
  Recuperado (C-4), a D03 e a A11 sem o seletor de perfil (C-5); vídeo do fluxo "escolher dois filtros → tirar um chip
  → buscar → Limpar tudo" na A02 (`recordVideo`); a régua `bun fidelity --group correspondente` e `--group titular`
  (os grupos com story de `Seletor` ativo, C-1) colada linha a linha.
- **Critérios:** C-1, C-2, C-4, C-5
- **Portão:** a régua desses dois grupos em código 0, ou só com falhas de `falhas-conhecidas.md`; os prints gravados
  em `docs/relatorios/2026-12-02-livre-2-a/prints/barra/` (data e tamanho conferidos)

### A-provas-2 · Provas da 125-A: folha, abas e régua

- **Agente:** ts-testador-e2e · **Modelo:** sonnet
- **Depende de:** A-provas-1 (o mesmo ambiente, o mesmo `next dev` na 3180), A-pen, A3c, A4c
- **Antes do fluxo:** o da A-provas-1 (Storybook estático, `next dev` na 3180 com a API de mentira, `PENCIL_MCP_BIN`).
- **Files:** `docs/relatorios/2026-12-02-livre-2-a/prints/folha/` (na branch, commit só dele no fim, com o relatório)
- **O quê:** o painel de filtros aberto a 1440 sob o "Filtrar (n)" e a folha aberta a 390 em cada tela, e a janela
  cruzando 900 px com ele aberto (o mesmo diálogo vira painel, sem desmontar, e o fundo sai do `inert` ao fechar)
  (C-6); as abas roladas a 390 com a aba ativa na vista (C-7); a régua `bun fidelity --group admin`,
  `--group corretor`, `--group gerente` colada linha a linha (C-9, com o nó novo da A02 e o `JK41B`).
- **Critérios:** C-6, C-7, C-9
- **Portão:** régua em código 0, ou só com falhas de `falhas-conhecidas.md`; `bun run test:e2e:celular` com a porta
  3182 sem falha nova
