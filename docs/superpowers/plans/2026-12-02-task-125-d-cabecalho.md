# Plano — livre-2 · 125 · Hub · Filtros, visual e tabela

**Fatia 125-D · cabeçalho e acabamento.** Spec: `docs/superpowers/specs/2026-12-02-task-125-filtros-visual-e-tabela-design.md`.
Frente `Trabalho/.frentes/dw-aprova/dw-aprova-125-d`, branch `feat/task-125-d-cabecalho`, **empilhada** em
`feat/task-125-bc-linha-e-cartao` (D-13). Porta do e2e do site **3240** (celular 3242). Banco dos testes da API:
schema `dw_aprova_125_d` na 5440 (`packages/api/.env.test.local` com o `search_path`, migrado com
`bun --env-file=.env.test.local scripts/migrar-no-schema.ts`).

**Portão comum:** o da 125-A (tsc do site, biome nos arquivos, testes por caminho), mais, nas tasks da API,
`cd packages/api && bun x tsc -p tsconfig.json --noEmit` e os testes da task no schema da frente. **Prova de clique
repetida (L-374):** os scripts da A e da B+C rodam de novo em todo commit desta fatia que mexa em camada (o cabeçalho
preso da D3 mexe: `position: sticky`).

**Release:** a D1 é só aditiva (parâmetro com `.catch`, campo novo na resposta), sem migration; o site novo com a API
velha não mostra a aba (sinal de presença: a **chave** `prazo` no `recorte`, que a API de antes já manda com 5 chaves),
e a API nova com o site velho ignora o campo. A PR diz isso.

**Mapa de levas** (refeito na pré-revisão de 02/12, achados 8 e 20): 1ª — D1, D3, D-pen; 2ª — D2 (depende da D3: o mesmo
`gerente/Leads.tsx` e o mesmo `leads-do-gerente.spec.ts`); 3ª — D2c, D-prev; 4ª — D-provas-1; 5ª — D-provas-2 (o mesmo
`next dev` da 3240). A D-provas tinha 5 critérios: dividida. Task nenhuma passa de 4 critérios (C-n). `Modelo: sonnet`
sem motivo escrito = o padrão do papel (`ts-implementador`, `ts-testador-e2e`); só `opus` e `haiku` levam motivo próprio.

---

### D1 · API: o recorte "vencendo o prazo"

- **Agente:** ts-implementador (API) · overlay `agentes/implementador-api.md`
- **Modelo:** sonnet (padrão; o fragmento SQL já existe e é reusado)
- **Depende de:** nada
- **Files:**
  - `packages/api/src/hub/usecases/LeadsDoGerente.ts` (input `prazo: z.enum(['VENCENDO']).optional().catch(undefined)`; output: **o `recorte` que já existe (`:117-127,175`: triagem, atribuição, origem, crédito, ordem) ganha a chave `prazo: z.enum(['VENCENDO']).nullable()`; as 5 chaves de hoje ficam** — nada de `recorte: z.object({ prazo })` ao pé da letra)
  - `packages/api/src/hub/repositories/LeiturasDoHub.ts` (o tipo `FiltroDosLeadsDoGerente` ganha `prazo`; `LeadsDoGerenteLidos` ganha o `prazo` no `recorte`) e `DrizzleLeiturasDoGerente.ts` (`leadsDoGerente`: com `prazo`, `and ${vencendo}` e sem `estado`, L-5) e o `Mock*` se houver
  - `packages/api/src/hub/handlers/*` só se a rota repassa a query campo a campo (o implementador confere)
  - testes: `packages/api/src/hub/usecases/LeadsDoGerente.test.ts` (ou o arquivo de testes da leitura que existe ao lado) e `LeadsEClientesPaginados.test.ts`
- **Interfaces:** spec § Contratos (o bloco da API); L-5.
- **Critérios:** C-21, lado da API `[lógica]`: com `prazo=VENCENDO`, a lista só tem os vencendo e o `pagina.total`
  conta só eles; a contagem e os indicadores iguais aos de sem `prazo`; `prazo` com `estado` ignora o `estado`; `prazo`
  desconhecido é ignorado (200, `recorte.prazo` nulo); `estado` fora da lista continua 400 (= hoje); **o `recorte`
  devolve as 5 chaves de hoje mais `prazo` (um teste compara o objeto inteiro: sem `prazo` a API de antes tinha só
  as 5, e o site decide pela chave)**. Vermelho: trocar o fragmento por um `estado = 'CONTATO_PENDENTE'` sem o prazo e
  ver o teste falhar; vermelho 2: o `recorte` sem as 5 chaves (só `{ prazo }`) e ver o teste do objeto inteiro falhar.
- **Portão:** comum (API) + `cd packages/api && bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts` só com os
  arquivos da task (`hub/usecases/LeadsDoGerente*.test.ts`, `LeadsEClientesPaginados.test.ts`) no schema `dw_aprova_125_d`

### D2 · Site: indicadores em linha e a aba "Vencendo o prazo"

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet (padrão)
- **Depende de:** D1 (o contrato `recorte.prazo`; a D2 testa com a API de mentira), D3 (o mesmo `gerente/Leads.tsx`: a D2 parte do commit da D3)
- **Files:**
  - `packages/site/components/hub/gerente/Leads.tsx` (sai o bloco `dwhub-indicadores` dos três `Indicador`; nasce a linha de texto sob o título com `naFila`, `novosNaSemana`, `vencendoOPrazo`, `recuperadosNoMes`, `recuperadosSobreContatados` — C-20; a aba VENCENDO só com a **chave** `prazo` no `recorte`)
  - `packages/site/components/hub/gerente/conectadas/LeadsConectada.tsx` (as props novas da linha; `abaDaUrl` L-6; a chamada com `prazo=VENCENDO` sem `estado`; **o sinal é `'prazo' in recorte`, e o `recorteNaTela` (`:433`) segue lendo as 5 chaves de hoje**)
  - `packages/site/lib/hub/esqueleto.ts` (`:94-99`: a A02 sem os 3 indicadores no esqueleto, `indicadores: 0`, porque eles viram uma linha de texto) e `esqueleto.test.ts`
  - `packages/site/lib/hub/leadsDoGerente.ts` e `leadsDoGerente.test.ts` (`abaDaUrl`; **`vazioDaFila` ganha "Nenhum lead vencendo o prazo." na aba Vencendo (`:277-284`)**; :173, :174, :413 que citam "Vencendo o prazo")
  - `packages/site/components/hub/gerente/Leads.stories.tsx` (`Padrao` com a linha de texto e a aba), `gerente/Leads.test.tsx`
  - `packages/site/e2e/leads-do-gerente.spec.ts` (a aba nova, com `recorte` e a chave `prazo` no mock; **a "API de antes" com a resposta real dela: o `recorte` com as 5 chaves e sem `prazo`** — sem a aba; a aba vazia com o texto próprio)
  - texto: o comentário de `gerente/Leads.tsx` que descreve os indicadores e o da task 128 (#372)
- **Interfaces:** spec § Contratos; L-6; D-3.
- **Critérios:** C-20; C-21 lado do site `[lógica]` (vermelho: mostrar a aba só por existir `recorte` e ver o teste "API
  de antes sem a aba" — com o `recorte` de 5 chaves — falhar; filtrar no navegador e ver o teste do `prazo` na chamada
  falhar; a aba vazia com a frase "Nenhum lead na fila." em vez de "Nenhum lead vencendo o prazo." e ver o teste de
  `vazioDaFila` falhar).
- **Portão:** comum + `bun test ./components/hub/gerente/Leads.test.tsx ./lib/hub/leadsDoGerente.test.ts ./lib/hub/esqueleto.test.ts` + `cd packages/site && PLAYWRIGHT_PORT=3240 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/leads-do-gerente.spec.ts --workers=1`

### D3 · Sem o painel interno, caixa alta só no cabeçalho, números alinhados, cabeçalho preso

- **Agente:** ts-implementador (tela) · **Modelo:** sonnet (padrão)
- **Depende de:** nada nesta fatia (parte da B+C já mesclada na branch base)
- **Files:**
  - `packages/site/components/hub/gerente/Leads.tsx`, `corretor/Leads.tsx`, `gerente/Clientes.tsx`, `corretor/Clientes.tsx` (sai o `Painel` "Fila de leads"/"Carteira" em volta da tabela, e entra um **invólucro** com a região da lista: `role="region"` com o `aria-label` do título da página — C-22; o "Follow-up mensal" e o "Interesses" vão ao `Cabecalho`; **os subtítulos do painel que sai viram a nota da região (`data-slot="nota-da-lista"`, texto de hoje copiado, C-22): A02 `subtituloDaFila`, B02 "Sua carteira · liberar a continuação não precisa de aprovação", D04 e B04 "Etapa comercial mais recente de cada cliente"**). A D2 também mexe em `gerente/Leads.tsx`: D3 e D2 vão em levas diferentes (D3 na 1ª, D2 na 2ª, que parte do commit da D3)
  - `packages/site/components/hub/catalogo.css` (D-14: **`thead` preso só a partir de 1440 px**, com nenhum ancestral entre ele e o documento com `overflow` diferente de `visible`/`clip`; o `.dwhub-painel` tem `overflow: hidden` (`:913`) e o **invólucro novo não o repete a partir de 1440** (canto com `overflow: clip` ou raio no `thead` e na última linha); **a regra da #101 (`:5609-5621`: `overflow-x: auto` + `min-width: 925px`, seletor `:has(> .dwhub-painel-corpo > .dwhub-fila-de-leads)`, que morre com a C-22) vai para o invólucro novo, na mesma media query (901 a 1439 px)** (o `overflow-x: auto` no invólucro das quatro listas; o `min-width: 925px` continua só na tabela da B02, como hoje), sem `thead` preso ali; só nas quatro listas (D-8), nunca na D03; baixar o limite de 1440 só se a D3 medir `scrollWidth <= clientWidth` a 901 e 920 px depois das colunas da 125-B; o `::before` do cartão de rótulo e valor sem `text-transform: uppercase`, só no bloco do celular — C-23)
  - `packages/site/lib/hub/esqueleto.ts` (`:94-99`: a forma `lista` desenha um painel em volta da tabela; sem o `Painel`, o esqueleto das quatro listas — A02, A03, B04, B02 — sem painel) e `esqueleto.test.ts`
  - stories das quatro telas; `packages/site/e2e/encerrar-lead.spec.ts:198` (a região "Fila de leads" passa a ser "Meus leads"/"Leads para recuperar"); **`packages/site/e2e/largura-da-b02.spec.ts` inteiro (`:67` e as cinco larguras 901, 920, 960, 1024 e 1440, com o localizador novo da região; a 1024 o "Encerrar"/⋯ da 1ª linha não fica cortado sem rolagem lateral)**; `e2e/leads-do-gerente.spec.ts:124,125` (o subtítulo vira a nota); `lib/hub/tabelaNoCelular.test.ts` (o rótulo sem caixa alta)
- **Interfaces:** D-14.
- **Critérios:** C-22 (vermelho: tirar o `aria-label` da região e ver o e2e de `encerrar-lead` falhar; os quatro subtítulos continuam visíveis na nota); C-23 (**teste novo do `sticky`, com a página rolada até a 1ª linha passar do topo: a 1440, `thead.getBoundingClientRect().top === 0`; a 1024, o `thead` não prende e a tabela rola de lado, sem cortar o "Encerrar"; vermelho: um `overflow: hidden` no invólucro a 1440 e o `top` deixa de ser 0**).
- **Portão:** comum + `bun test ./components/hub/gerente/Leads.test.tsx ./components/hub/gerente/Clientes.test.tsx ./components/hub/corretor/Leads.test.tsx ./components/hub/corretor/Clientes.test.tsx ./components/hub/Tabela.test.tsx ./lib/hub/tabelaNoCelular.test.ts ./lib/hub/esqueleto.test.ts` (os testes dos arquivos da task e dos consumidores, não a suíte de `./components/hub`: L-104) + `cd packages/site && PLAYWRIGHT_PORT=3240 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/encerrar-lead.spec.ts e2e/largura-da-b02.spec.ts e2e/leads-do-gerente.spec.ts --workers=1`

### D-pen · O cabeçalho no pen (orquestradora)

- **Agente:** a orquestradora, pela CLI do Pen · **Modelo:** —
- **Depende de:** nada (o pen já tem a A e a B+C)
- **Files:** `design/dw-hub.pen`, os PNGs dos nós, script `ferramentas/pen/pen-125-d-cabecalho.txt`
- **O quê:** a A02 com a linha de texto no lugar dos três cartões e a aba "Vencendo o prazo"; as quatro listas (A02,
  `K18Emj`, `ZcQjY`, `C7IQs`, `nHnV7`, `n4Lt8X`, `yr68K`, `BGJkG`, `pfG6f`) sem o painel interno e com o atalho no
  cabeçalho e a nota da região (o subtítulo do painel que saiu, C-22) abaixo da barra. Deriva medida fora da caixa
  antes de exportar.
- **Critérios:** C-24 · **Portão:** o do A-pen

### D2c · Prova de clique da aba nova e do cabeçalho preso

- **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** D2, D3
- **Files:** `packages/site/e2e/barra-de-filtros-nas-listas.spec.ts` (cresce)
- **O quê:** clique na aba "Vencendo o prazo" (a lista e a URL mudam; a chamada leva `prazo`; a aba vazia diz "Nenhum
  lead vencendo o prazo."), no "Follow-up mensal" do cabeçalho; **a 1440, rolar a página com 10 linhas: o `thead` fica
  em y=0 sem cobrir a primeira linha nem o menu ⋯ aberto (encaixe L-379); entre 901 e 1439 px (901, 920, 960, 1024), a
  tabela rola de lado, o `thead` não prende (D-14) e o "Encerrar"/⋯ da 1ª linha não fica cortado**; de novo os scripts
  da A e da B+C (camada mudou).
- **Critérios:** C-21, C-22, C-23 · **Portão:** o comando do Playwright com a porta 3240 e os três scripts

### D-prev · Prévia ao P.O.

- **Agente:** ts-testador-e2e · **Modelo:** sonnet
- **Depende de:** D2, D3, D-pen
- **Files:** `.ferramentas/relatorios/livre-2-d/previa.html` na pasta principal (arquivo único, fora do repo) e cópia em
  `C:\Users\detup\Downloads\dw-hub-125-d-previa.html`
- **O quê:** a A02 a 1440 e 390 com a linha de texto e a aba nova, e as quatro listas sem o painel interno e com a nota
  da região no lugar do subtítulo, **e a D-3 (a API muda, contra o "sem API" da decisão 6), em destaque**; pendência no
  painel com `seguiu` (o protótipo foi aprovado).
- **Critérios:** — (prévia)
- **Portão:** o arquivo abre no Chrome sem rede (imagens embutidas)

### D-provas · Provas da 125-D (dividida em D-provas-1 e D-provas-2: eram 5 critérios numa task só)

**Antes do fluxo, comum:** o schema `dw_aprova_125_d` migrado para a prova da API (um lead em `CONTATO_PENDENTE` com
`updated_at` mais velho que o prazo da G05 — `regra_operacional` `leadSemContatoDias` —, um dentro do prazo e um `NOVO`,
semeados pelo próprio teste); o `next dev` na 3240 com a API de mentira com e sem a chave `prazo` no `recorte` (a "sem"
é a resposta real da API de antes: o `recorte` com as 5 chaves); o Storybook estático e o `PENCIL_MCP_BIN` para a
régua. Os prints de cada task vão em sua pasta de `docs/relatorios/2026-12-02-livre-2-d/prints/` (commit só dele no
fim, com o relatório).

#### D-provas-1 · A API, a A02 e o painel que sai (C-20, C-21, C-22)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** D1, D2, D3, D-pen, D2c
- **Files:** `docs/relatorios/2026-12-02-livre-2-d/prints/a02/`
- **O quê:** quadro da API (pedido `?prazo=VENCENDO`, resposta com o `recorte` de 6 chaves e o `total`, estado depois)
  com print; prints a 1440/390 da A02 com a linha de texto e a aba (C-20, C-21); o caminho "API de antes" (`recorte`
  de 5 chaves) sem a aba; a aba vazia com "Nenhum lead vencendo o prazo."; as quatro listas sem o painel interno, com a
  nota da região no lugar do subtítulo (C-22).
- **Critérios:** C-20, C-21, C-22
- **Portão:** o teste da API colado verde no schema da frente; os prints gravados (data e tamanho conferidos)

#### D-provas-2 · O cabeçalho preso e a régua (C-23, C-24)

- **Agente:** ts-testador-e2e · **Modelo:** sonnet · **Depende de:** D-provas-1 (o mesmo `next dev` da 3240), D-pen, D3, D2c
- **Files:** `docs/relatorios/2026-12-02-livre-2-d/prints/tabela/`
- **O quê:** a tabela a 1440 com a página rolada e o `thead` em y=0 (print e a medida colada), e a 1024 com a rolagem
  lateral sem `thead` preso (C-23, D-14); a régua `admin`, `corretor`, `gerente` colada (C-24).
- **Critérios:** C-23, C-24
- **Portão:** régua em código 0 ou só falhas conhecidas; `test:e2e:celular` na 3242 sem falha nova
