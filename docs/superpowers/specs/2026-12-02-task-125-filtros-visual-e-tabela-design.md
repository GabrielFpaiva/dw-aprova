# Task 125 · Hub · Filtros, visual e tabela — design (livre-2)

**Código:** `livre-2` (pedido livre L-119, ordem `p-mx66ifjn-u1vk`, Pablo, 02/12/2026). Sem card: nada se move no ClickUp.
**Base:** `origin/main` `2d0512db`. **Fonte da tarefa:** o pedido (no diário `.ferramentas/diarios/livre-2.md` da pasta
principal) e a auditoria aprovada `C:\Users\detup\Downloads\dw-hub-task-125-auditoria.html` (F1–F7, V1–V5, T1–T8; lida
em `2d0512db`). Linha 125 do `docs/BACKLOG.md`.

## As cinco linhas

1. **Papéis:** GERENTE (A02, D04/A03, D03, A07), CORRETOR (B02, B04; a gerente em modo corretor também, task 118),
   CORRESPONDENTE (D04/A03 recortada, A07 — mesma tela do gerente). FINANCEIRO não é tocado.
2. **Telas:** A02 Leads para recuperar (`gerente/Leads.tsx`; **sem nó no pen hoje**), B02 Meus leads (`K18Emj`,
   `ZcQjY`, `C7IQs`; grupo `corretor`), D04/A03 Clientes (`yr68K`, `BGJkG` grupo `gerente`; `pfG6f` grupo `admin`),
   B04 Meus clientes (`nHnV7`, `n4Lt8X`; `corretor`), D03 Equipe (`Hznv4`, `xjBPH`, `MPaej`, `bMO7v`, `bQnOe`, `NqphL`,
   `ifutS`, `OdCdp`, `ywAkd`; `gerente`) **e a A11 Equipe (`JK41B`; `admin`, `fidelity.config.json:64`): a D03 e a
   A11 são a mesma `Equipe.tsx:98` e a `Equipe.a11.stories.tsx:20` muda junto**, A07 Financiamentos (`s1u8HC`; `admin`).
3. **Módulos:** só o site (`components/hub/`, `lib/hub/`, `catalogo.css`), mais um filtro novo na leitura da A02 na
   API (`hub/usecases/LeadsDoGerente.ts`, `hub/repositories/DrizzleLeiturasDoGerente.ts`) na 125-D. Nenhuma máquina
   de estado muda; a ação principal **lê** as que existem (`lead/entities/Lead.ts` `TRANSICOES`, via os campos da linha).
4. **Fora do lugar óbvio:** o Hub também roda na casca Capacitor (`packages/hub`, #401/#402, `server.url` de produção):
   o voltar do Android faz `goBack()` no WebView. Nenhuma notificação, e-mail, auditoria, migration ou flag.
   Release: a 125-D sobe uma mudança só aditiva na API (parâmetro novo com `.catch`), sem migration.
5. **Repos e contratos:** um repo. Contrato API ↔ site novo só na 125-D (o recorte "vencendo o prazo", § Contratos),
   com sinal de presença; as fatias A, B e C não mudam a API.

## Fatos que corrigem a auditoria (conferidos no código em `2d0512db`)

- **As abas e os indicadores já seguem os filtros** na A02 e na D04/A03 (task 72): `DrizzleLeiturasDoGerente.ts`
  monta `naFila` com corretor, triagem, atribuição, origem e crédito, e a contagem e os indicadores contam sobre ele
  (comentário da função `leadsDoGerente`); `CarteiraDeClientes.ts` recorta lista e contagem pelo corretor e pelo
  crédito. Só a **aba** e a **busca** não recortam as contagens. O F4 ("as abas continuam em 34 com três filtros")
  veio da story, que tem dado fixo. Consequência na D-2.
- **A API não filtra por "vencendo o prazo"**: manda `vencendoOPrazo` por linha e a contagem em
  `indicadores.vencendoOPrazo` (o mesmo fragmento SQL `vencendo`), mas o `GET /hub/gerente/leads` não tem parâmetro
  para recortar a lista. O `estado` é `z.enum` **sem** `.catch` (valor novo dá 400 na API no ar). Consequência na D-3.
- **A A02 não tem nó no pen**: o `lQNyh` saiu do `dw-hub.pen` com o admin; a story não tem `parameters.fidelity`
  (`gerente/Leads.stories.tsx:16`). Consequência na D-4.
- **O "Todos os status" da B02 não é só repetição das abas**: tem "Recuperado", que não tem aba
  (`corretor/Leads.tsx:52-64`). Tirar o seletor sem dar aba ao Recuperado esconde esses leads. A contagem da API já traz
  `RECUPERADO` (`LeadsDoCorretor.ts:25-28`, `ESTADOS_DA_FILA_DO_CORRETOR`). Consequência na D-6.
- **O CPF mascarado mostra o grupo do meio**, não o fim: `•••.482.•••-••` (`api/src/hub/objects/mascaras.ts:5-9`). O
  "···318" do protótipo é o mesmo grupo do meio, escrito curto: a Ana Paula Moreira do protótipo é a das stories,
  `•••.318.•••-••` (`gerente/Leads.stories.tsx:58`). O site poderia tirá-lo da máscara de hoje sem mudar a API, mas
  "···318" se lê como o fim do CPF. Consequência na D-7.
- **A 125 desfaz o layout da task 128** (#372, 10/11: "Filtros à direita dos indicadores e cards quadrados") e **mantém
  o da 127** (#376: "Selecionar" só ícone, na linha da busca, no celular).

## Escopo por fatia

| Fatia | Telas | O que muda |
|---|---|---|
| **125-A** barra de filtros | A02, B02, D04/A03, B04, D03, A07 | `BarraDeFiltros` nova; `Seletor` com `ativo` (para os que ficam fora da barra); `FolhaDeFiltros`: painel ancorado no desktop, folha de baixo no celular (D-17); sai o "Todos os status" da B02 (com a aba Recuperado) e o "Filtrar por perfil" da D03, que repete as abas dela; a ordem vai para a barra |
| **125-B** linha com hierarquia | A02, B02, D04/A03, B04 | papéis de coluna novos na `Tabela` (opt-in); nome em duas linhas; uma ação visível + menu ⋯; urgência na linha (A02); CPF sai das colunas; "aguardando aceite" em texto; mapa de cores das listas |
| **125-C** cartão do celular | as quatro da B | abaixo de 900 px, a tabela que declara os papéis monta o cartão de 3 linhas, sem rótulo por campo |
| **125-D** cabeçalho e acabamento | A02 (indicadores, aba nova), as quatro da B (painel interno, `tabular-nums`, cabeçalho preso) | indicadores da A02 viram uma linha de texto; aba "Vencendo o prazo" com filtro novo na API (D-3, contestável); sai o título repetido do painel interno; caixa alta só no cabeçalho da tabela |

**Fora, porque…** (cada sítio do inventário que não entra):
- Notificações (G02), Interesses (B05), Imóveis (A09), C01 (empreendimento), B01 e A12 (período), Desempenho (mês): não
  são lista com `Tabela` e busca. Ganham **só** o estado ativo do `Seletor` onde há opção "todos" (D-5); o período e o
  mês não têm "todos" e ficam como estão.
- Pedidos do titular (A15): o filtro é local e cíclico (botão sem lista, sem URL); passar à URL é outra mudança.
- Fila do Financeiro, Follow-up, Desempenho, C01, AbasDeLeitura, Pedidos do app: a `Tabela` deles não declara os papéis
  novos e fica idêntica (opt-in, D-8). A D03 e a A07 entram só na 125-A: a regra da ação por estado (D-9) só foi
  decidida para leads, e o cartão novo depende dela.
- Indicadores de D01, B01, C01, C06, D03, A07, Follow-up e A15: são painel de números, não os "3 indicadores" da
  decisão (3), que é da A02. Ficam.
- Ordenar clicando na coluna (T8): a API ordena só por prazo, recentes e antigos; ordenar por "Espera" ou "Atualizado"
  é mudança de API fora da 125. Fica o `BotaoDeOrdem`, agora na barra.
- C01 "Leads para triar": a coluna CPF **fica** — o correspondente tria pelo CPF.
- Tipografia e paleta: `app/dwhub/tokens.css` não muda (decisão 2 do P.O.).

## Decisões

Cada uma com quem decidiu. `CONTESTÁVEL PELO P.O.` vai também ao painel ("Para o P.O."), com o efeito de cada opção.

- **D-1 · Telas.** As do escopo acima. *Decidido por:* P.O. (decisão 1: A02, B02, D04, B04 confirmadas, "as demais que
  usam Tabela/Seletor entram também") e advisor no recorte das demais (as listas com `Tabela` e busca; o resto só com o
  `Seletor` ativo).
- **D-2 · "N de M".** N = `pagina.total` (o total do recorte: aba, filtros e busca). M = a contagem da **aba ativa**
  (a que a aba mostra: já recortada pelos filtros, sem a busca). Com N = M a barra diz só "N leads" ("N clientes",
  "N pessoas", "N processos"); com N < M, "N de M leads". M é `contagem[aba ativa]`, inclusive na aba Todos
  (`contagem.TODOS`); o que **não** se faz é tratar M como "o total sem filtro", que a API não manda. Enquanto a lista
  relê (troca de aba, filtro ou busca, com a lista anterior à vista), a barra não mostra o número, como a folha.
  Por tela:

  | Tela | N | M | Recortam M | Não recortam M (podem dar N < M) |
  |---|---|---|---|---|
  | A02 | `pagina.total` | `contagem[aba]` (VENCENDO: `indicadores.vencendoOPrazo`) | triagem, atribuição, origem, crédito (o corretor também recorta na API, mas **a API aceita e o site não manda**: `lerFiltrosDosLeads` devolve `corretor: null` sempre, D-16) | busca |
  | B02 | `pagina.total` | `contagem[aba]` | — | busca |
  | D04/A03 | `pagina.total` | `contagem[aba]` | corretor, crédito | busca |
  | B04 | `pagina.total` | `contagem[aba]` | — | etapa, busca |
  | D03 | linhas depois da busca local | `contagem[aba]` | — | busca (local) |
  | A07 | `pagina.total` | `contagem[aba]` | — | busca |

  Na B04 a etapa recorta a lista e não a contagem (`CarteiraDoCorretor.ts`, "uma etapa só, somada à aba e à busca"):
  com etapa e sem busca, "3 de 12 clientes" é o certo (3 dos 12 da aba). O executor confere cada linha da tabela no
  usecase de cada leitura antes de ligar o texto (lista §2, "derive"). *Decidido por:* advisor (a decisão 6
  manda "sem mudança na API" e "contagens como hoje"; o "só o corretor recorta" dela está errado para A02 e D04).
  `CONTESTÁVEL PELO P.O.`: a outra opção é a API mandar o total sem filtros (mudança de API, fora da 125).
- **D-3 · Aba "Vencendo o prazo" (125-D).** Filtro novo na leitura da A02: parâmetro **separado** `prazo=VENCENDO`
  (`.optional().catch(undefined)`), que recorta a lista com o **mesmo** fragmento `vencendo` dos indicadores; a contagem
  da aba é `indicadores.vencendoOPrazo`, que já existe. Sinal de presença: **o `recorte` que a leitura já manda**
  (`LeadsDoGerente.ts:117-127,175`: triagem, atribuição, origem, crédito, ordem) **ganha a chave `prazo`**
  (`'VENCENDO' | null`), e o sinal é a **chave** (`'prazo' in recorte`), nunca o objeto: a API de antes já devolve
  `recorte` (com as 5 chaves de hoje, sem `prazo`) e o site novo, se testasse o objeto, mostraria uma aba que a API
  velha não sabe recortar. As 5 chaves ficam: o `recorteNaTela` (`LeadsConectada.tsx:433`) as lê. Na URL do site a aba é
  `estado=VENCENDO` (a chave das abas da A02), traduzida para `prazo=VENCENDO` sem `estado` na chamada. Só na A02: a fila
  do corretor não traz o campo. *Decidido por:* advisor (a decisão 3 manda a aba; a 6 fala das contagens); o sinal pela
  chave e as 5 chaves, *decidido por:* orquestradora, pré-revisão de 02/12 (achado 1). **Decisão 6 do P.O. ("sem
  mudança na API"):** ela vale para o "N de M" e as contagens (relatório aprovado: "Sem API e sem migration" está na
  125-A; a pergunta das contagens fala de "sem mexer na API"). A aba "Vencendo o prazo" (decisão 3) não recorta a lista
  sem a API: a leitura não aceita esse recorte (§ Fatos), e filtrar no navegador cortaria só a página de 10 (lista §2).
  A mudança é só aditiva (parâmetro com `.catch` e uma chave nova), sem migration, e só na 125-D. `CONTESTÁVEL PELO
  P.O.`: a outra opção é a 125-D sem a aba (os indicadores em linha com "4 vencendo o prazo" só como texto, e a ordem
  por prazo, que já põe os vencendo no topo), sem tocar a API. A pendência vai ao painel com `seguiu` junto com a PR de
  docs; se o P.O. escolher a outra opção antes da 125-D, a D1 sai e a D2 fica sem a aba.
- **D-4 · A02 entra no pen.** A 125-A desenha o nó novo "A02 · Leads para recuperar" no `dw-hub.pen`, a story `Padrao`
  ganha `parameters.fidelity = { pen: usvJ9 }` (o nó que a A-pen criou, "A02 · Leads para recuperar"), e o nó entra no
  grupo `admin` do `fidelity.config.json` (o das telas A). Os componentes novos do pen são `Z3haB` (C · Barra de
  filtros), `qZ4Xk` (C · Filtro), `z1YHm` (C · Filtro ativo) e `clYXf` (C · Chip de filtro). *Decidido por:* advisor (o
  pedido manda desenhar antes e fechar com a régua).
- **D-5 · Estado ativo do `Seletor` é prop explícita** (`ativo?: boolean`), nunca deduzida do rótulo: período e mês não
  têm "todos". As telas passam `ativo` quando o valor não é o "todos". **O `ativo` vale para os `Seletor` que ficam
  fora da barra de filtros** (período, mês e os demais com opção "todos": Notificações, Interesses, Imóveis, Auditoria,
  visão geral do correspondente); na barra das seis telas os `Seletor` das dimensões saem e viram o painel (D-17).
  *Decidido por:* advisor.
- **D-6 · B02 ganha a aba "Recuperado"** (entre "Em avaliação" e "Sem possibilidade"), no lugar do que só o seletor
  dava. *Decidido por:* advisor (sem ela, tirar o seletor esconde leads; a contagem já vem).
- **D-7 · CPF na 2ª linha** com a máscara de hoje (`CPF •••.482.•••-••`), não "···318".
  A forma curta não precisa de API (é o grupo do meio, extraído no site), mas induz a ler os dígitos como os últimos, e
  quem conferir o CPF com o cliente pelo fim erra. *Decidido por:* advisor; a premissa foi corrigida na conferência
  antes da PR (02/12). `CONTESTÁVEL PELO P.O.`: a forma curta "CPF ···318" é só troca de render no site (B3, B4, B5),
  sem API e sem LGPD nova.
- **D-8 · Tudo o que a `Tabela` ganha é opt-in** por papel de coluna; quem não declara fica idêntico. *Decidido por:*
  advisor.
- **D-9 · A ação principal por estado** é a regra L-2/L-3 abaixo. Nas listas de lead, o ⋯ só lista ação cuja rota
  aceita o papel de quem lê (na A02 não há Encerrar, Registrar, Liberar nem Reabrir: as rotas são só `CORRETOR`).
  Os rótulos ficam os de hoje (o botão de contato diz para onde o lead vai, alterações de 06/10: "Marcar contato
  realizado", não "Registrar contato"). Precedência da A02 tirada do protótipo aprovado (Patrícia, sem triagem e sem
  corretor, mostra "Enviar"). *Decidido por:* P.O. (decisão 5) e advisor (precedência e rótulos).
  `CONTESTÁVEL PELO P.O.` (os rótulos).
- **D-10 · Mapa de cores das listas** (V3), aplicado aos mapas que as quatro listas leem (`ESTADO` de
  `gerente/Leads.tsx` e `corretor/Leads.tsx`, `ETAPA_CLIENTE` de `components/hub/etapas.ts`): vermelho = ação agora
  (vencendo o prazo, não conforme); âmbar = esperando alguém (contato pendente, contato realizado, em avaliação,
  aguardando aceite, visita agendada, negociação iniciada, financiamento); verde = deu certo (recuperado, em
  conformidade, contrato assinado, imóvel entregue); azul = só "novo"; cinza = etapa sem pendência (interesse recebido,
  escolheu o imóvel, sem negociação, sem possibilidade). O verde da marca fica no botão de ação principal.
  `ETAPA_CLIENTE` é lido também pelo cabeçalho do cliente (`ClienteConectada.tsx:752`) e pelo novo cliente
  (`NovoClienteConectada.tsx:63`, só o rótulo): o tom muda lá também, e os nós deles entram na régua da 125-B.
  O `ETAPA_DO_INTERESSE`, `SITUACAO_NEGOCIACAO` e `ETAPA_BANCARIA` não mudam ("o tom é da fila", `etapas.ts:15`).
  **O FINANCIAMENTO (info → âmbar) chega também ao cabeçalho do cliente pelo `rotuloNoCabecalho`
  (`etapas.ts:120-126`)**, então os nós das stories que o mostram entram na régua (C-17). **Na B02, `CONTATO_PENDENTE`
  passa de `danger` a `warn`** (o vermelho é só da urgência da A02, L-4): decisão D-15, contestável pelo P.O.
  *Decidido por:* P.O. (decisão 7, "o recomendado no relatório") e advisor (a tabela etapa → cor, que o relatório
  deixava para o Gabriel). `CONTESTÁVEL PELO P.O.`
- **D-11 · Voltar do Android com a folha de filtros aberta:** igual aos diálogos de hoje — o WebView volta a página; a
  folha não entra no histórico. *Decidido por:* advisor (os filtros já usam `replace`, `useFiltrosNaUrl.ts:41`).
- **D-12 · Folha de filtros aplica na hora (e o painel do desktop, D-17, também).** Cada escolha na folha troca a URL como o `Seletor` faz hoje (mesma
  `trocar`), e o botão do pé, "Ver N leads", só fecha. Não há estado de rascunho. *Decidido por:* advisor (a URL é a
  fonte, `filtrosNaUrl.ts:1-5`; um rascunho criaria um segundo estado que a releitura de 30 s não conhece).
- **D-13 · PRs:** uma de docs (esta spec e os planos, L-191), depois 125-A, 125-B+C (juntas: a mesma `Tabela`) e
  125-D, **empilhadas** nessa ordem (mesmos arquivos e o pen, que é sequencial). *Decidido por:* P.O. (ordem) e advisor
  (empilhar).
- **D-14 · Cabeçalho da tabela preso só a partir de 1440 px (125-D; emenda a C-23).** Entre 901 e 1439 px o invólucro
  que substitui o `Painel` interno herda a **rolagem lateral** da #101 (`catalogo.css:5609-5621`, `overflow-x: auto` +
  `min-width: 925px`), **sem `thead` preso**: `position: sticky` não prende dentro de um ancestral com `overflow`
  diferente de `visible`/`clip`, e rolagem aninhada com altura máxima mudaria o comportamento da página. A frase
  anterior da C-23 ("dentro do painel que rola entre 901 e 1439 px") era fisicamente impossível. A D3 leva o
  `e2e/largura-da-b02.spec.ts` inteiro (as cinco larguras 901, 920, 960, 1024 e 1440, com o localizador novo da região).
  Motivo: o relatório aprovado dá o cabeçalho fixo como T8, gravidade baixa. *Decidido por:* ts-consultor (02/12).
  Contestável pelo P.O.: não. INVALIDA_SE: B02 ou A02 a 1440x900, lista com 10 linhas, página rolada até a 1ª linha
  passar do topo, e o `thead` não fica em y=0 (algum ancestral entre o `thead` e o documento com `overflow` diferente de
  `visible`/`clip`); ou a 1024 px o "Encerrar" (ou o ⋯ que o substituir) da 1ª linha fica cortado sem rolagem lateral
  depois da troca do Painel.
- **D-15 · A B02 também passa `CONTATO_PENDENTE` a âmbar (125-B, B2; emenda a D-10).** O vermelho da B02 (que era o
  único: `CONTATO_PENDENTE` em `danger`) sai sem urgência no lugar, porque a leitura do corretor não traz
  `vencendoOPrazo`; fica `warn`, como a A02 já usa (`gerente/Leads.tsx:44`). Motivo: o relatório aprovado diz "Vermelho:
  prazo vencido, não conforme" e "Âmbar: esperando alguém: contato pendente…" (linhas 401-402); duas cores para o mesmo
  estado confundiriam a gerente em modo corretor (task 118); pela L-3, `CONTATO_PENDENTE` tem o botão principal de
  contato, então a linha não fica sem destaque. A prévia da B02 (BC-prev) mostra a aba "Contato pendente" antes e depois.
  *Decidido por:* ts-consultor (02/12). **`CONTESTÁVEL PELO P.O.`: SIM** — para o corretor, contato pendente é ação
  dele; o P.O. pode querer o vermelho de volta na B02 ou o vencimento na leitura do corretor (`vencendoOPrazo` na
  `/hub/corretor/leads`: outra task, vai à pendência do painel como caminho alternativo). INVALIDA_SE: B02 com um lead
  em CONTATO_PENDENTE cuja linha sai sem botão principal (`contato` nulo, ou o botão não é o cheio): selo âmbar, sem
  botão, sem faixa, nada distingue a linha de "Em avaliação"; ou o P.O., vendo a prévia da B02, pede o vermelho de volta.
- **D-16 · O corretor fica fora da barra da A02 (125-A, A3; o achado 14 da pré-revisão é falso).** `lerFiltrosDosLeads`
  devolve `corretor: null` sempre (`lib/hub/leadsDoGerente.ts:120-131`, review da #201); `e2e/leads-do-gerente.spec.ts:152-159`
  ("o corretor de um link antigo não filtra a fila") e `leadsDoGerente.test.ts:33-46` fixam isso. Nada muda: as
  dimensões da barra da A02 são só triagem, atribuição, origem e crédito (`corretores`, `corretorEscolhido` e
  `aoFiltrarCorretor` de `gerente/Leads.tsx:140-152` não entram na barra), e a dimensão `corretor` do contrato é só da
  D04/A03. Se a A3 passar a usar a `trocar` genérica do `useFiltrosNaUrl`, um `?corretor=` de link antigo continua fora
  da chamada. *Decidido por:* ts-consultor (02/12). Contestável pelo P.O.: não. INVALIDA_SE: abrir
  `/dwhub/leads?estado=NOVO&corretor=<uuid>` como GERENTE e a chamada a `/hub/dono/leads` sair com `corretor=` (o teste de
  `leads-do-gerente.spec.ts:153` falha); ou aparecer no código, e-mail ou notificação um link para
  `/dwhub/leads?corretor=…`.
- **D-17 · No desktop o filtro é UM botão "Filtrar (n)" que abre o `FolhaDeFiltros` (125-A; emenda a C-2, C-6 e ao
  contrato da `BarraDeFiltros`).** A barra do protótipo aprovado pelo P.O. (relatório da auditoria, linhas 284-291 e
  340-346) tem um botão "⚲ Filtrar (n)", chips, "Limpar tudo", "N de M" e a ordem, **sem `Seletor` das dimensões em
  linha**. A C-2 anterior (os `Seletor` das dimensões em linha, cada um com `ativo`, com o rótulo "<nome>: <valor>")
  **divergia do protótipo**. Regra: no desktop (≥ 901 px) o "Filtrar (n)" abre o MESMO `FolhaDeFiltros` como painel
  ancorado sob o botão (diálogo com as dimensões e as opções à vista, a escolhida marcada, aplica na hora — D-12 —, Esc,
  toque fora e ✕ fecham e devolvem o foco ao botão, fundo `inert`); abaixo de 900 px é a folha de baixo, com o botão
  "Filtros (n)". Um componente só nas duas larguras: ao cruzar 900 px a folha aberta só muda de posição pelo CSS, sem
  desmontar e sem prender o `inert` (isto fecha o achado 17); os dois gatilhos são o mesmo botão, com o rótulo por CSS
  ou por largura medida no clique, nunca dois controles trocados por JS. O `Seletor` com `ativo` (D-5, C-1) continua
  valendo para os `Seletor` que ficam fora da barra. *Decidido por:* orquestradora, pelo protótipo aprovado (auditoria,
  02/12). Contestável pelo P.O.: não (é o desenho que ele aprovou). INVALIDA_SE: o protótipo aprovado mostrar `Seletor`
  das dimensões em linha no desktop (a leitura das linhas 284-291 e 340-346 estaria errada).

## Regras `[lógica]`

Funções de entrada em `packages/site/lib/hub/`; testes ao lado (`bun test ./lib/hub/<arquivo>.test.ts`).

### L-1 · Os filtros ligados e a barra — `lib/hub/barraDeFiltros.ts` `filtrosLigados()`, `textoDoTotal()`

- Entrada de `filtrosLigados(dimensoes)`: lista de `{ chave, nome, opcoes: {id, rotulo}[], escolhido: string | null,
  todos: string }`. Saída: os chips `{ chave, rotulo: "<nome>: <rótulo da opção>" }` na ordem das dimensões, só das
  dimensões com `escolhido` não nulo; `escolhido` que não está nas opções (opção que sumiu, `rotuloDoFiltro` com
  `ausente`) vira chip `"<nome>: <ausente>"` quando a dimensão traz `ausente`, senão não vira chip (o `lerFiltro` já
  descartou o valor fora da lista). `n` do "Filtrar (n)" = número de chips. A busca, a aba e a ordem **não** são chips.
  Ids duplicados nas opções: o **primeiro** vence. `ausente` só de espaços conta como presente; só `''` é "sem
  ausente". Mesma chave em duas dimensões: dois chips, um campo só no `mudancasDeLimparTudo`.
- `Limpar tudo` = uma única `trocar` com `null` em todas as chaves das dimensões **e** `busca: null`; aba e ordem ficam
  (`mudancasDeLimparTudo` devolve só as chaves das dimensões e `busca`: a `trocar` de `criarTrocaDeFiltros` já tira a
  `pagina`). **E o componente também zera o campo da busca na hora** (`busca.aoMudar('')`; na A02, `clearTimeout` do
  timer próprio de `LeadsConectada.tsx:195-222` e `setTexto('')`): com a URL ainda sem busca, `trocar({ busca: null })`
  não muda a URL e o campo gravaria o texto velho depois (`useFiltrosNaUrl.ts:66-85`). Só aparece com n ≥ 1 ou busca
  não vazia (aparada): regra do componente; pode virar `mostrarLimparTudo(n, busca)` exportado de `barraDeFiltros.ts`
  se o executor quiser testá-la pura (opcional).
- Remover um chip = `trocar({ [chave]: null })`.
- `textoDoTotal(total, daAba, unidade: [singular, plural])` — **3 parâmetros, sem flag de "relendo"**: `null` quando
  `total` é indefinido (a API de antes da 121, sem `pagina`; **e enquanto a lista relê, o chamador passa `total`
  indefinido**); `"N <unidade>"` quando `daAba` é indefinido ou `total === daAba`; `"N de M <plural>"` quando `total < daAba`;
  quando `total > daAba` (leitura velha de um lado só: a contagem e a página vêm da mesma resposta, mas uma aba sem
  contagem dá `daAba` indefinido), `"N <unidade>"`. Singular só com `N === 1` (e "de M" usa o plural sempre: "1 de 3
  leads"). Zero: `total = 0` e `daAba > 0` dá **sempre** `"0 de M leads"` (`0 de 5 leads`, com ou sem busca: a função
  não recebe a busca); `total = 0` e `daAba` 0 ou indefinido dá `"0 leads"`. `±Infinity` é indefinido; `-0` imprime
  "0".

### L-2 · A ação principal da A02 — `lib/hub/acaoDaLinha.ts` `acoesDoLeadDoGerente()`

Entrada: `{ temTriagem: boolean (a coluna de triagem ligada), triagem: { encerrada: boolean } | null, delegadaA:
string | null, acaoDeEnvio: 'Enviar ao corretor' | 'Redistribuir' | null, acaoDeVinculo: boolean }`.
Saída: `{ principal: Acao | null, menu: Acao[] }`, `Acao` ∈ `TRIAR | DELEGAR | RETOMAR | ENVIAR | REDISTRIBUIR |
VINCULAR`. Disponibilidade (a de hoje, `gerente/Leads.tsx:464-560`):

| Ação | Disponível quando |
|---|---|
| TRIAR | `temTriagem` e `!triagem?.encerrada` |
| DELEGAR | `temTriagem` e `triagem === null` e `delegadaA === null` |
| RETOMAR | `temTriagem` e `delegadaA !== null` |
| ENVIAR | `acaoDeEnvio === 'Enviar ao corretor'` |
| REDISTRIBUIR | `acaoDeEnvio === 'Redistribuir'` |
| VINCULAR | `acaoDeVinculo` |

Principal, a primeira disponível nesta ordem: **RETOMAR → ENVIAR → TRIAR**; nenhuma → `null`. O menu ⋯ = as outras
disponíveis, na ordem TRIAR, DELEGAR, ENVIAR, REDISTRIBUIR, VINCULAR, sem a principal. Menu vazio → sem botão ⋯.
REDISTRIBUIR, DELEGAR e VINCULAR nunca são principais.

### L-3 · A ação principal da B02 — `lib/hub/acaoDaLinha.ts` `acoesDoLeadDoCorretor()`

Entrada: `{ estado: EstadoDoLead, contato: string | null (o rótulo de rotuloDoContato), podeLiberar: boolean,
podeEncerrar: boolean, podeInformarCpf: boolean }`. `Acao` ∈ `CONTATO (com o rótulo) | LIBERAR | INFORMAR_CPF |
ENCERRAR`; o rótulo "Reabrir" é o CONTATO no `SEM_POSSIBILIDADE`.

| estado | principal |
|---|---|
| NOVO, CONTATO_PENDENTE | CONTATO, se `contato` |
| CONTATO_REALIZADO, EM_AVALIACAO | LIBERAR se `podeLiberar`; senão CONTATO, se `contato` |
| RECUPERADO, SEM_POSSIBILIDADE | nenhuma |

Menu ⋯ = as disponíveis que não são a principal, na ordem CONTATO, LIBERAR, INFORMAR_CPF, ENCERRAR. Disponíveis:
CONTATO com `contato`; LIBERAR com `podeLiberar`; INFORMAR_CPF com `podeInformarCpf`; ENCERRAR com `podeEncerrar`.
ENCERRAR nunca é principal e é o único item em vermelho, sempre o último.

### L-4 · A urgência da linha (A02) — `acaoDaLinha.ts` `urgenciaDoLead(vencendoOPrazo, prazoDeContatoDias)`

`vencendoOPrazo` → a linha leva `data-urgente` (faixa vermelha na borda e a espera em vermelho com "prazo era N d",
N = `prazoDeContatoDias` da leitura); o selo do **estado** continua o do estado (não vira "Vencendo o prazo").
Sem `vencendoOPrazo` → nada. Sem `prazoDeContatoDias` na leitura → a faixa sem o "prazo era".

### L-5 · O recorte "vencendo o prazo" na API — `DrizzleLeiturasDoGerente.leadsDoGerente`

Com `filtro.prazo === 'VENCENDO'`: a lista é `naFila and vencendo and busca` (o mesmo `sql` de `vencendo`; a busca
recorta como nas outras abas), sem `estado`; a contagem e os indicadores não mudam (eles não seguem a aba nem a busca);
`pagina.total` é o do recorte. Com `prazo` e um `estado` **válido** juntos (chamada direta; o site nunca manda os dois):
vale o `prazo` e o `estado` é ignorado. Um `estado` fora da lista continua 400 (= hoje, o enum não tem `.catch`).
`prazo` desconhecido: ignorado, `recorte.prazo: null`. `recorte.prazo` diz o que foi aplicado. A lista e a contagem
usam o mesmo `agora` da requisição (= hoje: `leadsDoGerente(agora, …)`). O `Mock*` da leitura, se existir, aplica o
mesmo recorte, provado pelos mesmos casos.

### L-6 · A aba da A02 vinda da URL — `lib/hub/leadsDoGerente.ts` `abaDaUrl()` (ou a função que lê `estado` hoje)

- O sinal de presença é a **chave** `recorte.prazo` na resposta (`'prazo' in (dados.recorte ?? {})`), com `null`
  contando como presente; não basta existir `recorte`: **a API de antes já manda `recorte` com as 5 chaves de hoje**
  (triagem, atribuição, origem, crédito, ordem; `LeadsDoGerente.ts:117-127,175`), e o teste da "API de antes" usa essa
  resposta real, não uma sem `recorte`.
- `estado=VENCENDO` na URL: a chamada vai **otimista**, com `prazo=VENCENDO` e sem `estado`, também na carga fria (F5,
  link colado, sem leitura anterior). A resposta decide a aba: com o sinal → aba VENCENDO; sem o sinal (a API de antes
  ignora a chave `prazo` desconhecida e devolve a fila inteira) → aba TODOS, sem segunda chamada. A URL não é reescrita;
  se a API mudar no meio da sessão, a aba acompanha na releitura seguinte.
- A chave da leitura (o caminho com os filtros, `caminhoComFiltros`) inclui o `prazo`: TODOS e VENCENDO vão sem `estado`
  e não podem cair no mesmo cache.
- Outro `estado` → como hoje. `estado=VENCENDO` fora da A02 (B02, inclusive a gerente em modo corretor) é descartado
  pelo `lerFiltro` de cada tela e nunca vai à API do corretor, onde o `estado` não tem `.catch`.
- A aba aparece com o sinal mesmo com `vencendoOPrazo = 0` (mostra "0").
- A fila vazia na aba Vencendo: `vazioDaFila` (`leadsDoGerente.ts:277-284`) ganha o texto próprio **"Nenhum lead vencendo
  o prazo."** (sem busca e sem filtro de dimensão; a precedência de hoje fica: busca, filtros, depois a aba). Sem isso a
  aba mostraria "Nenhum lead na fila.", que é falso (a fila pode ter leads).

### Respostas às perguntas do `ts-logico` em modo spec (02/12)

Dois despachos (L-1 a L-4: 258 células, 21 perguntas; L-5, L-6 e D-2: 8 perguntas). As de L-5, L-6 e D-2 já estão nas
regras acima. As do site, decididas pela recomendação do lógico ou pela regra vizinha (*decidido por:* orquestradora,
com a tabela do lógico):

- `total` ou `daAba` nulo, `NaN`, negativo ou não inteiro conta como indefinido. Números com separador de milhar do
  `pt-BR` ("1.234 leads").
- `escolhido === ''` é "nenhum" (o `comTodos` usa o id vazio para o "todos"); `ausente === ''` é "sem ausente"; a
  dimensão ligada (o chip) é **"a dimensão tem chip"** (`filtrosLigados` a incluiu), não `escolhido !== null`:
  `escolhido === ''` e um `escolhido` fora das opções, numa dimensão sem `ausente`, **não** ligam a dimensão
  (*decidido por:* orquestradora, pela recomendação do `ts-logico` de L-1, 02/12; com a D-17 a barra não tem `Seletor`
  de dimensão: "ligada" é o que tem chip e o que o painel marca, e o `n` conta). Busca só de espaços é vazia
  (`lerTexto` apara). `contato === ''` é `null`.
- "Limpar tudo" cancela a busca que ainda espera o atraso: o campo fica vazio na hora e a escrita atrasada não volta
  com o texto velho (C-8; na A02, `clearTimeout` do timer próprio e `setTexto('')`; nas telas com `useBuscaNaUrl`,
  `busca.aoMudar('')`). Na folha, o foco vai ao título da folha depois de limpar.
- Rótulos (o mesmo botão, rótulo por CSS ou por largura medida no clique, D-17): desktop "Filtrar", e "Filtrar (n)" só
  com n ≥ 1; celular "Filtros" e "Filtros (n)". Rodapé da folha e do painel: "Ver
  1 <singular>", "Ver N <plural>", "Ver 0 <plural>", **com a `unidade` da tela (`total.unidade`: "Ver 3 clientes" na
  D04/B04, "Ver 3 leads" na A02/B02, "Ver 3 pessoas" na D03, "Ver 3 processos" na A07)**; relendo, "Ver <plural>" sem
  número. O ✕ do chip tem o nome "Tirar o filtro <nome>: <valor>".
  `ausente` só nas dimensões cujas opções vêm da leitura (o corretor da D04), com o texto que a tela já usa hoje.
- `urgenciaDoLead` devolve `{ urgente: boolean; prazoEraDias: number | null }`; `prazoDeContatoDias` ≤ 0 ou não inteiro
  dá `prazoEraDias: null`. O "prazo era N d" é a 2ª linha da célula Espera. Sem ele, a célula leva "Vencendo o prazo"
  só para o leitor de tela (`dwhub-so-leitor`): a urgência nunca fica só na cor.
- B02 com estado que o site não conhece (a API subiu antes): sem principal, o menu com as disponíveis. `NOVO` ou
  `CONTATO_PENDENTE` sem `contato` e com `podeLiberar`: sem principal, Liberar no menu (não acontece com a API de hoje:
  `PROXIMO_CONTATO` sempre dá contato a esses dois).
- Foco depois de uma ação da linha (principal ou do menu) que muda a linha: a região da lista (`focoDeRetorno`, = hoje,
  #280), nunca o botão que trocou de rótulo.
- Ficam como a spec decidiu, e vão na prévia ao P.O.: "Redistribuir" nunca é principal (a linha com corretor e envio
  só no ⋯ fica sem botão visível) e "Reabrir" só no ⋯ (decisão 5).

### Perguntas do `ts-logico` de L-1 (execução, 02/12)

Decididas pela orquestradora pela recomendação do lógico (*decidido por:* orquestradora, pré-revisão de 02/12); cada
uma já está escrita na regra de L-1 ou acima:

1. "Dimensão ligada" = a dimensão tem chip (`filtrosLigados` a incluiu): é o que o painel marca e o que o `n` conta. O
   `ativo` do `Seletor`, que só existe fora da barra (D-17), é "o valor não é o 'todos'" (D-5).
2. "Lista relendo": o chamador passa `total` indefinido; `textoDoTotal` tem 3 parâmetros (L-1).
3. "0 de M" com ou sem busca: `total = 0`, `daAba = 5` dá "0 de 5 leads" sempre (L-1).
4. "Limpar tudo" só com n ≥ 1 ou busca não vazia (aparada): regra do componente; `mostrarLimparTudo(n, busca)` exportado
   de `barraDeFiltros.ts` é opcional (L-1).
5. Ids duplicados nas opções: o primeiro vence (L-1).
6. Mesma chave em duas dimensões: dois chips, um campo no `mudancasDeLimparTudo` (L-1).
7. `mudancasDeLimparTudo` só com as chaves das dimensões e `busca` (a `trocar` já tira a `pagina`) (L-1).
8. `ausente` só de espaços conta como presente; só `''` é "sem ausente" (L-1).
9. `±Infinity` é indefinido; `-0` imprime "0" (L-1).

## Contratos

```ts
// packages/site/components/hub/BarraDeFiltros.tsx (125-A)
export interface DimensaoDoFiltro {
	chave: string                     // a chave da URL: 'triagem', 'origem', 'corretor'...
	nome: string                      // 'Triagem', 'Origem', 'Corretor' (o chip: "Origem: Instagram")
	icone: LucideIcon
	opcoes: readonly OpcaoDoSeletor[] // sem a de "todos"
	escolhido: string | null
	todos: string                     // 'Todas as triagens' (a 1ª opção do menu e da folha)
	ausente?: string
}
export interface BarraDeFiltrosProps {
	abas?: ReactNode                  // as `Abas` da tela: a barra as traz na 1ª linha ("numa barra só", C-2)
	dimensoes: readonly DimensaoDoFiltro[]    // vazio: sem o botão "Filtrar"/"Filtros" e sem o painel (a B02)
	aoTrocar: (mudancas: MudancaDeFiltros) => void // a `trocar` de useFiltrosNaUrl
	busca?: { placeholder: string; valor: string; aoMudar: (t: string) => void }
	total?: { total?: number; daAba?: number; unidade: readonly [string, string] } // `unidade` serve ao "N de M" e ao rodapé "Ver N <unidade>" da folha: ['lead','leads'], ['cliente','clientes'], ['pessoa','pessoas'], ['processo','processos']
	ordem?: BotaoDeOrdemProps
	extra?: ReactNode                 // o "Selecionar" do lote da A02 (#376)
}
// O "Filtrar (n)" é **um botão só** nas duas larguras (D-17): ele abre o MESMO `FolhaDeFiltros`, que no desktop
// (≥ 901 px) é um painel ancorado sob o botão e abaixo de 900 px é a folha de baixo, com o rótulo "Filtros (n)". O
// rótulo troca por CSS (ou por largura medida no clique), nunca por dois controles trocados por JS. O painel é um
// diálogo: as dimensões e as opções à vista, a escolhida marcada, aplica na hora (D-12), Esc, toque fora e ✕ fecham e
// devolvem o foco ao botão, fundo `inert`. Cruzar 900 px com ele aberto só muda a posição, pelo CSS: sem desmontar e
// sem prender o `inert`. Os `Seletor` das dimensões **não existem** na barra. O "Selecionar" (`extra`) é um botão só,
// com o rótulo por CSS (texto no desktop, só ícone no celular, #376). Decisão da orquestradora pelo protótipo
// aprovado (D-17); fecha os achados 17 e 18 da pré-revisão.

// packages/site/components/hub/Seletor.tsx (125-A): prop nova
ativo?: boolean // data-ativo no gatilho; aria-label passa a "<nome>: <rótulo>, filtro ligado"

// packages/site/components/hub/Tabela.tsx (125-B/C): papéis novos da Coluna, todos opcionais
papel?: 'titulo' | 'estado' | 'contexto' | 'acao' | 'numero'
// LinhaDaTabela ganha
urgente?: boolean // data-urgente na <tr>
```

```ts
// packages/api/src/hub/usecases/LeadsDoGerente.ts (125-D)
// input: prazo: z.enum(['VENCENDO']).optional().catch(undefined)
// output: o `recorte` que já existe (triagem, atribuição, origem, crédito, ordem; `LeadsDoGerente.ts:117-127,175`)
//         GANHA a chave `prazo: z.enum(['VENCENDO']).nullable()`. As 5 chaves de hoje ficam: trocar o objeto por
//         `z.object({ prazo })` ao pé da letra as apagaria e quebraria o `recorteNaTela` (`LeadsConectada.tsx:433`).
```

Erros: nenhum novo (`prazo` desconhecido é ignorado, `.catch`). Evento: nenhum. Consumidor do `recorte.prazo`: só a
`gerente/conectadas/LeadsConectada.tsx`. Versão no ar: **o sinal de presença é a chave** (`'prazo' in recorte`): o site
novo com a API velha recebe `recorte` (com as 5 chaves, sem `prazo`) e **não mostra a aba** (L-6); a API nova com o site
velho ignora a chave.

## Matriz de estados

Ações novas ou mudadas. "= hoje" quando a célula não muda.

| Ação | ao abrir | durante | sucesso | recusa / erro | sessão e rede | ida e volta do valor |
|---|---|---|---|---|---|---|
| Escolher no painel de filtros (desktop, ≥ 901 px) | clique em "Filtrar (n)": painel ancorado sob o botão com as dimensões e as opções à vista (a opção "todos" de cada dimensão e as opções), a escolhida marcada; foco no título do painel; fundo `inert` | aplica na hora (D-12): a lista relê com `manterAoTrocar` (= hoje); o rodapé mostra "Ver N <unidade>" (enquanto relê, "Ver <plural>" sem número); chips já mostram o novo | chip aparece, `Filtrar (n)` soma, "N de M" da leitura nova; o painel fica aberto até fechar (Esc, ✕, toque fora ou "Ver N"), e o foco volta ao botão "Filtrar" com `preventScroll` | leitura falha: o `EstadoDaTela` de erro de hoje, com os chips à vista para desfazer; no painel, o rodapé diz "Não foi possível contar" e o botão fecha | = hoje (401 → login) | o valor da URL volta ao chip pelo `lerFiltro`; valor fora das opções não vira chip (L-1) |
| Remover chip ✕ | — | relê como acima | chip some; o foco vai ao chip seguinte, ou ao "Filtrar" se era o último (o botão ✕ some com o chip); o foco programático usa `preventScroll` | = acima | = hoje | — |
| Limpar tudo | só com chip ou busca | o campo da busca zera **na hora** e a busca que ainda esperava o atraso é cancelada (A02: `clearTimeout` + `setTexto('')`; `useBuscaNaUrl`: `busca.aoMudar('')`); relê | chips e busca somem, aba e ordem ficam; foco no campo de busca (`preventScroll`) | = acima | = hoje | a busca limpa sai também do campo, mesmo com a URL ainda sem busca (digitar e limpar em menos de 300 ms não deixa o texto velho voltar) |
| Abrir a folha de filtros (< 900 px; o mesmo `FolhaDeFiltros` do painel do desktop) | folha de baixo com as dimensões e as opções à vista, a escolhida marcada; foco no título; fundo `inert` | **a janela cruza 900 px com ele aberto** (girar o aparelho, redimensionar): a folha vira painel (ou o contrário) **só pelo CSS, sem desmontar**: o foco, a escolha e a rolagem interna ficam; o `inert` do fundo acompanha o diálogo e sai quando ele fecha, em qualquer largura | — | — | voltar do Android: a página volta (D-11) | — |
| Escolher na folha | — | aplica na hora (D-12); o rodapé mostra "Ver N <unidade>" com o `pagina.total` da leitura nova; enquanto relê, "Ver <plural>" sem número | — | leitura falha: a folha fica, o rodapé diz "Não foi possível contar" e o botão fecha | = hoje | = painel do desktop |
| Fechar a folha ou o painel (Esc, ✕, "Ver N", toque fora) | — | — | foco volta ao botão ("Filtrar (n)" ou "Filtros (n)", é o mesmo) com `preventScroll`; o `inert` do fundo sai | — | — | — |
| Ação principal da linha | = a ação de hoje (mesmo diálogo, mesma rota) | `carregando` no próprio botão (= hoje) | = hoje; se a ação tira o botão (Retomar, Liberar), `focoDeRetorno` na região da lista (= hoje, #280) | = hoje (`ErroFlutuante`) | = hoje | — |
| Abrir o menu ⋯ | menu com as ações de L-2/L-3, foco no 1º item; Esc fecha e devolve o foco ao ⋯ | o menu é `position: fixed`: **fecha ao rolar ou redimensionar com o foco no ⋯, e quando a linha sai da leitura** (releitura de 30 s da A02), com o foco na região da lista (também se o menu já estava fechado e o foco no ⋯); **a linha muda de lugar na releitura: o menu acompanha o ⋯** (revisão rolante da B1b, 02/12) | escolher **devolve o foco ao ⋯** e fecha o menu, e só então chama a ação (diálogo ou chamada de hoje); o `focoDeRetorno` do diálogo é o ⋯ quando ele continua na linha, senão a região da lista (`tabIndex={-1}`; a A02 ganha a região, que hoje não tem `focoDeRetorno`) | = hoje | = hoje | — |
| Aba "Vencendo o prazo" (125-D) | só com a chave `prazo` no `recorte` da leitura (`'prazo' in recorte`) | relê | aba ativa, lista recortada, "N de M" com M = `vencendoOPrazo`; lista vazia: "Nenhum lead vencendo o prazo." | API de antes (manda `recorte` com as 5 chaves, sem `prazo`): a aba não aparece; URL com `estado=VENCENDO` cai em TODOS | = hoje | — |

## Critérios

`C-n · sítio: regra · fonte`. O plano liga cada um a uma task e a um teste. A decisão 2 do P.O. (sem trocar fonte nem
paleta) vale para todas as fatias e se prova no portão comum: `git diff --exit-code origin/main --
packages/site/app/dwhub/tokens.css` sem diferença.

### 125-A

- **C-1** · `Seletor` (todos os 13 usos): com `ativo`, o gatilho leva `data-ativo` (borda e texto `--navy`, fundo
  `--navy-soft`, ícone `--navy`); sem `ativo`, idêntico a hoje (régua dos grupos com story de `Seletor` sem mudança
  fora das telas da 125) · F1, lista §8 "estilo global que muda o que o pen desenha". **O `ativo` vale para os `Seletor`
  que ficam fora da barra (período, mês e os com opção "todos", D-5); na barra os `Seletor` das dimensões saem e viram
  o painel de filtros (D-17)**.
- **C-2** · `BarraDeFiltros` em A02, B02, D04/A03, B04, D03, A07: abas, busca, o botão "Filtrar (n)" **que abre o
  `FolhaDeFiltros`: no desktop um painel ancorado sob o botão, com as dimensões e as opções à vista, a escolhida
  marcada, aplicando na hora (D-12); abaixo de 900 px a folha de baixo, com o rótulo "Filtros (n)" (D-17); não há
  `Seletor` das dimensões em linha**, chips removíveis, "Limpar tudo", "N de M" (L-1, D-2) e a ordem, numa barra só (as
  `Abas` entram pela prop `abas`), logo acima da tabela; os filtros saem do `Cabecalho` (A02 `FiltrosDaFila`; D04
  seletores; B04 etapa). **Todo interativo novo leva `data-slot`** (o ✕ do chip, "Limpar tudo", "Filtrar"/"Filtros", o ⋯
  e os itens do menu), e **todo foco programático usa `preventScroll`** (o chip seguinte, a busca depois de "Limpar
  tudo") · F2, F3, F5, lista §6 e §8.
- **C-3** · `textoDoTotal` `[lógica]` (L-1) e `filtrosLigados` `[lógica]` (L-1), com os casos de borda: 0, 1, N = M,
  N < M, `daAba` indefinido, escolhido ausente · F4, D-2, lista §2 "contagem que não é a da lista".
- **C-4** · B02: sai o seletor "Todos os status"; nasce a aba "Recuperado" com `contagem.RECUPERADO`; a URL
  `?estado=RECUPERADO` abre essa aba (antes abria pelo seletor) · F6, D-6, lista §2 "controle escondido que o texto
  ainda cita" (procurar "Todos os status" e "Filtrar por status" em textos e testes).
- **C-5** · D03 **e A11** (a mesma `Equipe.tsx:98`; story `Equipe.a11.stories.tsx:20`, nó `JK41B`, grupo `admin`): sai
  o "Filtrar por perfil" (repete as abas); a aba continua na URL `aba` · F6 aplicada à D03.
- **C-6** · Celular (< 900 px): a barra vira uma linha "busca + Filtros (n) + Selecionar (só ícone, #376)", os chips
  numa linha que rola de lado **dentro dela** (sem rolagem da página a 390 px), e "N de M · Limpar" embaixo; a folha
  de baixo (`FolhaDeFiltros`) com as opções à vista, "Limpar tudo" no topo e "Ver N <unidade>" fixo no pé; matriz acima
  (foco, Esc, `inert`, voltar do Android). **É o mesmo componente do painel do desktop (≥ 901 px, ancorado sob o
  botão "Filtrar (n)", diálogo com Esc, toque fora e ✕ que fecham e devolvem o foco ao botão, fundo `inert`): ao cruzar
  900 px com ele aberto, a folha só muda de posição pelo CSS, sem desmontar e sem prender o `inert` (o `inert` sai
  quando fecha, em qualquer largura); o gatilho é o mesmo botão, com o rótulo por CSS ou por largura medida no clique,
  nunca dois controles trocados por JS; o mesmo vale para o "Selecionar"**; o foco programático usa `preventScroll`; os
  interativos levam `data-slot` · F7, lista §6 "modal sem foco" e #322, §9 "gaveta ou menu que some com o foco dentro",
  "regra de celular fora da media query", "estado de página preso em JS".
- **C-7** · As abas a 390 px não cortam sem aviso: a lista de abas rola de lado com a borda esmaecida e a aba ativa
  entra na vista ao trocar, **sem rolar a página** (foco programático da aba ativa com `preventScroll`; a rolagem é
  só a da lista de abas) · F7, lista §6.
- **C-8** · A busca, os filtros e a página continuam na URL como hoje (`useFiltrosNaUrl`, `useBuscaNaUrl`); trocar
  filtro volta à página 1 (= hoje); a busca digitada durante a troca de um chip não se perde; **"Limpar tudo" também
  zera o campo e cancela a busca que ainda espera o atraso: digitar e limpar em menos de 300 ms não deixa o texto
  voltar (A02: `clearTimeout`; telas com `useBuscaNaUrl`: `busca.aoMudar('')`)**; **a busca por CPF continua (decisão 4
  do P.O.): o placeholder de hoje passa sem mudança à prop `busca.placeholder` ("Buscar por nome ou CPF" em
  `gerente/Leads.tsx:373`, `gerente/Clientes.tsx:129` e `corretor/Clientes.tsx:156`; "Buscar lead" em
  `corretor/Leads.tsx:192`), e "Nenhum lead com esse nome ou CPF." (`leadsDoGerente.ts:278`) fica** · lista §3 "busca
  com espera que usa a URL do render", "campo que escreve na URL e não a segue".
- **C-9** · O pen: nó novo da A02 (`usvJ9`, D-4) e B02, D04/A03, B04, D03 (os 9 nós) **e A11 (`JK41B`, grupo `admin`)**, A07
  redesenhados com a barra; régua dos grupos `admin`, `corretor`, `gerente` em código 0 ou só com falhas de
  `falhas-conhecidas.md`.

### 125-B

- **C-10** · `Tabela` com `papel`: `titulo` (nome forte + 2ª linha `contexto` em `--text-secondary`), `estado`,
  `acao` (um botão + ⋯), `numero` (`tabular-nums`, à direita); colunas sem `papel` iguais a hoje; a `Tabela` das
  telas fora do escopo não muda (teste: HTML de uma tabela sem papéis idêntico ao de antes) · D-8, T1, T5.
- **C-11** · A02: colunas Lead (titulo: nome; 2ª linha origem · WhatsApp · CPF mascarado), Situação (estado + triagem
  em texto com ponto), Corretor (com "Aguardando <nome> · <tempo>" em texto âmbar na 2ª linha, sem a caixa), Espera
  (numero), ação; sem a coluna Triagem com sobra; a sobra vai à coluna Lead · T1, T5, T6.
- **C-12** · B02: sai a coluna CPF (vai à 2ª linha), Lead / Motivo / Espera / Situação / ação · T2.
- **C-13** · D04/A03 e B04: sai a coluna CPF, **e o CPF mascarado vai à 2ª linha do nome** (`CPF •••.482.•••-••`,
  D-7: a decisão 4 do P.O. vale para todas as tabelas, não só A02 e B02; *decidido por:* orquestradora, pré-revisão de
  02/12); Unidade vai à 2ª linha do nome; Corretor e Correspondente viram "Equipe" em duas linhas (D04); Etapa logo
  depois do nome; Atualizado (numero) · T1, T2, T5.
- **C-14** · `acoesDoLeadDoGerente` e `acoesDoLeadDoCorretor` `[lógica]` (L-2, L-3) nas linhas da A02 e da B02; o
  ⋯ (`MenuDaLinha`) é botão com `aria-haspopup="menu"`, nome "Mais ações para <nome>", menu com foco, setas, Esc;
  "Encerrar" em vermelho só dentro do menu; o clique no ⋯, **no contêiner `[role="menu"]`** e nos itens não navega pela
  linha (`efeitoDoClique`: `[role="menu"]` entra no `CONTROLE`, `Tabela.tsx:45`; os itens já são `button`); o item
  **devolve o foco ao ⋯ antes de chamar a ação**, e a A02 ganha a região da lista (`tabIndex={-1}`) para quando o ⋯
  sai; o menu (`position: fixed`) fecha ao rolar, ao redimensionar e quando a linha sai da leitura; o ⋯ e os itens
  levam `data-slot`; **a ausência de uma ação só se prova com o menu aberto** (menu fechado passa sempre) · T3, D-9,
  lista §6 "linha clicável" e #280, "diálogo cuja ação tira da página o botão que o abriu".
- **C-15** · `urgenciaDoLead` `[lógica]` (L-4): faixa vermelha na borda da linha urgente, espera em vermelho com
  "prazo era N d", e o selo do estado real (sai o selo "Vencendo o prazo" que o substituía) · T4.
- **C-16** · Mapa de cores (D-10) nos três mapas; a busca global (`lib/hub/buscaGlobal.ts`) e o cabeçalho do cliente
  conferidos na régua; uma linha da A02 tem no máximo um botão cheio (a principal); **na B02 (D-15), toda linha
  `CONTATO_PENDENTE` tem o selo `data-tom="warn"` e exatamente um botão cheio (o do contato)** · V3.
- **C-17** · O pen: A02, B02 (`K18Emj`, `ZcQjY`, `C7IQs`), D04/A03 (`yr68K`, `BGJkG`, `pfG6f`), B04 (`nHnV7`,
  `n4Lt8X`) e os nós do cabeçalho do cliente que mudam de tom (`M6Ly8`, `m4HQL`, `FZBr5`) **e os que mostram o
  FINANCIAMENTO por `rotuloNoCabecalho` (`etapas.ts:120-126`): `RAxNU` (`corretor/Cliente.stories.tsx:20-21`, espalha
  `A04.args`; grupo `corretor`), `d2fJ5Q` e `s9YuJ` (`gerente/Cliente.stories.tsx:89,103`, `argsDaOrfa`; grupo
  `gerente`)**, **a janela de editar contato com o chip "Financiamento" em âmbar (`72mEB`, `bmBi8`) e a A02 (`usvJ9`)
  com o ponto da triagem como elipse de 7 px (`qdCQD`, 125-BC-fix7), não o caractere "●"**, com a linha nova; régua em
  código 0.

### 125-C

- **C-18** · Abaixo de 900 px, a `Tabela` com `papel` monta o cartão: 1ª linha título + `numero` (espera ou
  atualizado) à direita; 2ª linha `estado`; 3ª linha `contexto` em cinza; embaixo a `acao`; sem rótulo por campo; a
  tabela sem `papel` continua no cartão de rótulo e valor (= hoje, `tabelaNoCelular.test.ts`) · T7.
- **C-19** · O cartão cabe em 390 px sem rolagem lateral, o toque tem 44 px, e o cartão da A02 com urgência leva a
  faixa na borda esquerda; prova no `test:e2e:celular` (390 e 768) · lista §9.

### 125-D

- **C-20** · A02: os 3 cartões de indicador viram uma linha de texto sob o título ("34 na fila · 8 novos esta semana
  · 4 vencendo o prazo · 19 recuperados no mês (56%)"), com os números da leitura (`naFila`, `novosNaSemana`,
  `vencendoOPrazo`, `recuperadosNoMes`, `recuperadosSobreContatados`) · V1, V2.
- **C-21** · Aba "Vencendo o prazo" (D-3, L-5, L-6) `[lógica]`: API com `prazo` no `recorte` que já existe; site
  mostra a aba só com a **chave** `prazo` no `recorte` (`'prazo' in recorte`: a API de antes manda `recorte` sem ela e o
  teste da "API de antes" usa as 5 chaves reais); contagem = `indicadores.vencendoOPrazo`; fila vazia na aba: "Nenhum
  lead vencendo o prazo." (`vazioDaFila`); nunca filtra no navegador · lista §2 "filtro no cliente depois do corte da
  API" e "contagem que não é a da lista", §3 "campo novo na resposta com o site à frente da API", contexto §7.
- **C-22** · Sai o painel interno com título repetido ("Fila de leads", "Carteira") nas quatro listas; o "Follow-up
  mensal" da A02/B02 vai ao cabeçalho da página; a região da lista continua com nome acessível (o `aria-label` que os
  e2e usam passa a ser o do título da página). **Os subtítulos do painel que sai não somem: cada um vira a nota da
  região (uma linha em `--text-secondary`, `data-slot="nota-da-lista"`, logo abaixo da barra), com o texto de hoje
  copiado**: A02 `subtituloDaFila` ("Vencendo o prazo de 2 dias primeiro, depois o mais antigo", muda com a ordem;
  `leads-do-gerente.spec.ts:125` segue `toBeVisible`); B02 "Sua carteira · liberar a continuação não precisa de
  aprovação"; D04 e B04 "Etapa comercial mais recente de cada cliente" (*decidido por:* orquestradora, pré-revisão de
  02/12, achado 3). O "Aceite em até 5 minutos…" do painel "Enviados pelo Gerente" da B02 não é o painel que sai e fica
  · V1, lista §6 "link repetido…" (nome do grupo).
- **C-23** · Caixa alta só no cabeçalho da tabela: o rótulo do cartão no celular das tabelas sem `papel` deixa de ser
  caixa alta (só abaixo de 900 px, fora da régua); `tabular-nums` nas colunas `numero`; **cabeçalho da tabela preso ao
  rolar só a partir de 1440 px (D-14)**: `position: sticky` no `thead`, sem nenhum ancestral com `overflow` diferente
  de `visible`/`clip`; **entre 901 e 1439 px o invólucro que substitui o `Painel` herda a rolagem lateral da #101
  (`catalogo.css:5609-5621`) e o `thead` não prende**; só nas quatro listas (D-8), não na D03 · V4, V5, T8.
- **C-24** · O pen da A02 com o cabeçalho novo e as quatro listas sem o painel interno; régua em código 0.

## Testes que fixam o que muda (L-355)

| Arquivo:linha | O que fixa | Fatia | Roda aqui? |
|---|---|---|---|
| `components/hub/FiltrosDasListas.test.tsx:45-216` (B04 `:50`, A03 `:101,:206`, A07 `:118`, A11 `:141`) | `aria-label` "Filtrar por …" e "Todos os status" (:47); a A3 e a A4 editam o mesmo arquivo: a A4 depois da A3 | A | sim |
| `e2e/filtros-da-fila-do-gerente.spec.ts:123,315` | opção "Todas as triagens" e o botão "Filtrar por triagem" | A | sim (Chrome, porta da frente) |
| `e2e/filtros-das-listas.spec.ts:80-284` | `listbox`/`option` dos seletores | A | sim |
| `e2e/paginacao-das-listas.spec.ts:85-145` | "Mostrando …", "Anterior"/"Próxima", aba "Sem negociação" | A (a barra), D | sim |
| `components/hub/gerente/Leads.test.tsx:41,177` | 2 selos "Vencendo o prazo"; `data-slot="envio-aguardando"` | B | sim |
| `components/hub/gerente/Leads.test.tsx:178,287` | "Aguardando Rafael Lima" (a caixa `envio-aguardando` vira texto, T6) | B | sim |
| `lib/hub/leadsDoGerente.test.ts:173,174,413` | "Vencendo o prazo" | B, D | sim |
| `e2e/leads-do-gerente.spec.ts:122,125` | selo "Vencendo o prazo" | B | sim |
| `components/hub/Tabela.test.tsx:5,130-198` | coluna CPF, `data-rotulo`, `data-titulo`, `data-acoes` | B, C | sim |
| `lib/hub/tabelaNoCelular.test.ts:32-55` | o cartão de rótulo e valor no CSS | C | sim |
| `e2e/encerrar-lead.spec.ts:198`, `e2e/largura-da-b02.spec.ts:67` | região "Fila de leads" | D (o painel sai) | sim |
| `e2e/largura-da-b02.spec.ts` inteiro (as 5 larguras 901, 920, 960, 1024, 1440) e `catalogo.css:5609-5621` (a regra da #101, seletor `:has(> .dwhub-painel-corpo > .dwhub-fila-de-leads)`, que morre com a C-22) | a tabela passa da tela a 901 px sem o `Painel`; o localizador da região | D (D-14) | sim |
| `e2e/leads-do-gerente.spec.ts:124,125` | o subtítulo "Vencendo o prazo de 2 dias primeiro, depois o mais antigo" (vira a nota da região, C-22) | D | sim |
| `components/hub/corretor/Leads.tsx:41` (nenhum teste fixava o tom; `corretor/Leads.test.tsx:155-160` é o link Encerrar, `danger`, e fica) | o selo `CONTATO_PENDENTE` da B02 passa de `danger` a `warn` (L-3, D-15); teste novo | B | sim |
| `e2e/leads-do-gerente.spec.ts:127-129`, `e2e/envio-do-lead.spec.ts:118`, `e2e/encerrar-lead.spec.ts:124,147,256,282`, `e2e/novo-lead.spec.ts:463`, `e2e/vinculo-do-lead.spec.ts:117`, `e2e/triagem-do-lead.spec.ts:204` | ausência de botão provada **com o menu fechado** (passa sempre): abrir o ⋯ antes de afirmar | B | sim |
| `e2e/envio-do-lead.spec.ts:100,143,174` e `e2e/filtros-da-fila-do-gerente.spec.ts:216,286` | "Enviar" na linha da A02 (principal ou ⋯, L-2) | B | sim |
| `lib/hub/esqueleto.ts:94-99` (+ `esqueleto.test.ts`) | A02 `indicadores: 3`; a forma `lista` com painel | D | sim |
| `components/hub/gerente/Equipe.a11.stories.tsx:20` (`JK41B`, grupo `admin`, `fidelity.config.json:64`) | A11 = a mesma `Equipe.tsx:98` | A | sim |
| `e2e/storybook/celular.spec.ts` | 390/768 das stories | A, C | sim, menos a B16 (falha conhecida) |
| os `getByRole` de "Encerrar", "Delegar", "Triar", "Liberar", "Retomar", "Enviar", "Registrar", "Vincular" nos 26 specs | botão na linha → no ⋯ | B | sim; o inventário linha a linha é a 1ª task da 125-B |

O CI roda também `test:e2e:2fa` e `test:e2e:celular`; nenhum deles está na lista de cegos desta máquina, fora a B16.

## Ordem, frentes e recursos

1. PR de docs: `docs/task-125-spec` (esta spec e os três planos).
2. **125-A** em `Trabalho/.frentes/dw-aprova/dw-aprova-125-a`, `feat/task-125-a-barra-de-filtros`, de `origin/main`.
   Porta do e2e do site **3180** (celular 3182). Sem banco (o site testa com a API de mentira).
3. **125-B+C** empilhada na A: `dw-aprova-125-bc`, `feat/task-125-bc-linha-e-cartao`, de `feat/task-125-a-…`. Porta
   **3190** (3192).
4. **125-D** empilhada na B+C: `dw-aprova-125-d`, `feat/task-125-d-cabecalho`. Porta **3240** (3242); schema
   `dw_aprova_125_d` na 5440 para os testes da API.
5. O `design/dw-hub.pen` é de uma fatia por vez, na ordem A → B+C → D; script de cada edição em
   `.claude/tres-saberes/projetos/dw-aprova/ferramentas/pen/pen-125-<fatia>-<tema>.txt`; a ordem de merge escrita em
   cada PR ("mescla depois da #<anterior>").

## Riscos abertos

- O nó novo da A02 é desenho do zero, a partir do protótipo da auditoria; a régua mede a story contra ele, então a
  prévia ao P.O. (L-377) é a prova de que o desenho é o certo.
- Reexportar alvos pela CLI deriva o antialias fora do componente (lista §8, #319, #348): cada fatia mede o diff fora
  da caixa antes de aceitar.

## Pré-revisão do plano (02/12)

O `ts-revisor` em modo plano achou 0 P1 e 20 P2; o `ts-consultor` decidiu Q1, Q2 e Q3 (D-14, D-15, D-16); a
orquestradora decidiu o resto, as 9 respostas ao `ts-logico` de L-1 e, depois, a D-17 (o filtro do desktop é um botão
que abre o painel, pelo protótipo aprovado), que reescreve a emenda dos achados 17 e 18. Uma linha por achado: onde foi emendado. Os planos
são `plans/2026-12-02-task-125-a-barra-de-filtros.md` (A), `…-bc-linha-e-cartao.md` (BC) e `…-d-cabecalho.md` (D).

| # | Onde foi emendado |
|---|---|
| 1 | D-3, § Contratos (bloco da API e "Versão no ar"), L-6, C-21 e matriz (aba "Vencendo o prazo"): o `recorte` que existe ganha a chave `prazo`, o sinal é `'prazo' in recorte`, as 5 chaves ficam; plano D: D1 (o `recorte` de 6 chaves, vermelho do objeto inteiro), D2 (`LeadsConectada`, a "API de antes" com as 5 chaves), D-provas-1 |
| 2 | **D-14** (Q1) e C-23; "Testes que fixam" (`largura-da-b02.spec.ts` inteiro e `catalogo.css:5609-5621`); plano D: D3 (CSS, e2e das cinco larguras, teste do `sticky`), D2c, D-provas-2 |
| 3 | C-22 (cada subtítulo vira a nota da região, `data-slot="nota-da-lista"`) e "Testes que fixam" (`leads-do-gerente.spec.ts:124,125`); plano D: D3 (Files e critério), D-pen |
| 4 | **D-15** (Q2) e D-10; C-16 (teste da B02); "Testes que fixam" (`corretor/Leads.tsx:41`, teste novo); plano BC: B2 (Files, critério, portão), BC-prev, BC-pen, B4c |
| 5 | C-17 (`RAxNU`, `d2fJ5Q`, `s9YuJ`) e D-10; plano BC: BC-pen, B-provas-b |
| 6 | Escopo (linha das telas), C-5 e C-9 (A11 `JK41B`, `Equipe.a11.stories.tsx:20`) e "Testes que fixam"; plano A: A-pen, A4 (Files, C-5), A-provas-1/2 |
| 7 | "Testes que fixam" (`FiltrosDasListas.test.tsx`); plano A: A4 (Files, Depende de A3, nota de corrida reescrita), A4c depois da A3c, mapa de levas refeito |
| 8 | Plano A: A3 depende da A-pen; plano D: D2 depende da D3; plano BC: C1c depende de C1, B3, B4 e B5 (e B3c/B4c/C1c em specs próprios, sem arquivo comum) |
| 9 | Matriz (menu ⋯) e C-14; plano BC: B1b (o item devolve o foco ao ⋯ antes da ação) e B3 (região com `tabIndex={-1}` na A02, `focoDeRetorno`) |
| 10 | C-14; plano BC: B1b (`[role="menu"]` no `CONTROLE` de `Tabela.tsx:45`; vermelho: clicar no contêiner numa linha com `href` não navega) |
| 11 | Matriz (menu ⋯, "durante") e C-14; plano BC: B1b (fecha ao rolar e ao redimensionar com o foco no ⋯; quando a linha sai da leitura, foco na região: ts-consultor, 02/12), B3c |
| 12 | "Testes que fixam" (ausência com o menu aberto; `envio-do-lead.spec.ts:100,118,143,174`, `filtros-da-fila-do-gerente.spec.ts:216,286`); plano BC: tabela dos e2e, B3 e B4 (Files e critérios) |
| 13 | L-1 ("Limpar tudo"), matriz, C-8 e respostas ao lógico; plano A: A2 (`aoMudar('')`), A3 (`clearTimeout` na A02; `aoMudar('')` na B02), A4, A3c; teste "digitar e limpar em menos de 300 ms" na A3 e na A4 |
| 14 | **falso: nada muda** — `lerFiltrosDosLeads` devolve `corretor: null` sempre (`leadsDoGerente.ts:120-131`) e `leads-do-gerente.spec.ts:152-159` e `leadsDoGerente.test.ts:33-46` fixam isso; **D-16**, linha da A02 da tabela da D-2 ("a API aceita, o site não manda") e plano A: A3 (as dimensões da barra são só triagem, atribuição, origem e crédito) |
| 15 | C-13 (CPF mascarado na 2ª linha da D04/A03 e da B04); plano BC: B5 (Files, critério, vermelho) |
| 16 | "Testes que fixam" (`esqueleto.ts:94-99`); plano D: D2 (A02 sem os 3 indicadores: `indicadores: 0`) e D3 (a forma `lista` sem painel), com `esqueleto.test.ts` |
| 17 | **D-17**, matriz (escolher no painel, abrir e fechar a folha) e C-6: um `FolhaDeFiltros` só nas duas larguras; ao cruzar 900 px a folha aberta só muda de posição pelo CSS, sem desmontar e sem prender o `inert` (substitui a primeira redação, "fecha ao passar de 900 px, dois layouts montados"); o mesmo botão com rótulo por CSS, também no "Selecionar"; plano A: A2 (vermelho) e A2c |
| 18 | **D-17**, § Contratos (`abas`, `total.unidade`, o "Filtrar (n)" é um botão que abre o painel no desktop), C-2 (sem `Seletor` das dimensões em linha), C-1 e D-5 (o `ativo` fica para os `Seletor` fora da barra) e respostas ao lógico (rodapé "Ver N <unidade>"); plano A: A-pen (ids `usvJ9`, `Z3haB`, `qZ4Xk`, `z1YHm`, `clYXf`), A2, A2c, A3, A4 (a `unidade` de cada tela) |
| 19 | C-2, C-6, C-7 e C-14 (`data-slot` nos interativos novos; `preventScroll` no foco programático); plano A: A2; plano BC: B1b |
| 20 | L-6 e C-21 (`vazioDaFila`: "Nenhum lead vencendo o prazo."); plano D: D2; portões por arquivos da task e consumidores: B2 (plano BC), D3 (plano D), A4 (plano A), e A3, B3, B4, B5 pelo mesmo critério; BC-provas dividida em B-provas-a (C-10 a C-13), B-provas-b (C-14 a C-17), as duas na 3190, e C-provas (C-18, C-19), na 3192; A-provas e D-provas divididas pela regra de no máximo 4 critérios por task |
| lógico 1-9 | L-1 (corpo) e "Perguntas do `ts-logico` de L-1 (execução, 02/12)"; plano A: A1 |
| Q1 / Q2 / Q3 | D-14 / D-15 / D-16 |

**ACHADO_NOVO** (vão à lista de revisão do repo depois que a PR tiver número): (a) sinal de presença por um objeto que
a API de antes já manda: a nova chave é o sinal, e o teste da "API de antes" usa a resposta real dela; (b) ação que vai
para um menu ⋯: a ausência só se prova com o menu aberto, e o `CONTROLE` da linha clicável inclui o contêiner
`[role="menu"]`.
