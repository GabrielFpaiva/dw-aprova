# Supertask · Hub pronto para a reunião de 29/09 (corretor e correspondente)

Para o **Pablo** executar com agentes (15 frentes), cada um no seu worktree. Escrita em 28/09 à noite, sobre a `main`
em `423c6e9` (PR #123). O objetivo é um só: **na reunião, um corretor e um correspondente levam um
cliente do cadastro até a entrega do imóvel, em produção, sem travar, sem tela "em construção" no
caminho e com cada tela carregando e reagindo bem.**

## 1. O percurso da reunião

É o roteiro que a demonstração segue, e o teste final da supertask (agente **A1**). Cada passo diz se
hoje funciona.

| # | Quem | Tela | O que faz | Hoje |
|---|---|---|---|---|
| 1 | Corretor | Login → B01 visão geral | entra no Hub | ✅ |
| 2 | Corretor | B14 novo cliente | cadastra o cliente (CPF, telefone) | ✅ |
| 3 | Corretor | B16 cliente → Interesses / B10 | registra interesse numa unidade | ✅ (#120) |
| 4 | Corretor | B07 nova negociação | abre a negociação na unidade | ✅ |
| 5 | Corretor | B16 → Documentos (B09) | declara a renda e anexa a primeira leva no modal | ✅ (#98, #114, #119) |
| 6 | Corretor | B16 → próximo passo | sinaliza "documentação anexada"; o processo nasce com um correspondente | ✅ |
| 7 | Correspondente | C01 → C02 | vê o processo na fila e abre | ✅ (#113) |
| 8 | Correspondente | C03 | abre cada documento no visualizador e aprova ou devolve | ✅ (#102) |
| 9 | Correspondente | C04 | anexa o PDF da simulação, confere e salva | ✅ (#116) |
| 10 | Corretor | B16 → Financiamento / próximo passo | aceita a simulação → `AGUARDANDO_ASSINATURA` | ✅ (#117) |
| 11 | Correspondente | C02 | registra o envio ao banco (protocolo e data) | 🔴 **dois `window.prompt`** (`ProcessoConectada.tsx:95`); agente **A2** |
| 12 | Correspondente | C02 | avança para "em análise" | ✅ |
| 13 | Correspondente | C05 | registra conformidade (ou inconformidade, e o corretor corrige) | ✅ (#93) |
| 14 | Corretor | B16 / B08 | registra o contrato assinado | ✅ |
| 15 | Corretor | B08 | registra a entrega do imóvel | 🔴 **leva à tela "ainda não implementado"** (`NegociacaoConectada.tsx:400`); agente **A3** |

Produção, conferido em 28/09 às 23h: as migrations até a `0043` estão aplicadas (a tabela
`simulacao_proponente` já não existe). O aviso do `docs/BACKLOG.md` sobre a `0043` ficou velho.

## 2. Regras para todo agente

Todo prompt de agente começa com estas regras. Elas estão no `CLAUDE.md` e valem aqui sem exceção.

- **Um worktree por agente**, criado da `origin/main` atual: `git worktree add .worktrees/<agente> -b <branch> origin/main`.
  Duas sessões na mesma pasta trocam a branch uma da outra.
- **Testes da API só de dentro de `packages/api`** (`bun test`). Da raiz, o nx injeta o `.env` que
  aponta para o banco **remoto**, e a bateria dá `TRUNCATE`.
- Postgres local na **5437**. O banco local é um só para todos os worktrees: migration nova num
  worktree muda o banco dos outros.
- Teste antes da implementação (entidades, usecases, `lib/hub`). Tela: story com dado fixo e, se a tela
  tem nó no pen, `bun fidelity --pen <id>`.
- `biome check --write` **só nos caminhos que o agente mexeu**, por causa da armadilha do `useImportType` com a injeção de dependência.
- Antes de abrir a PR: `/revisar-pr` sobre o diff contra a `main`. O que procede vira
  `fix: address the review of #N`.
- Sem atribuição ao Claude em commit ou PR. O último commit de cada push com autor e committer
  `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`, senão o Vercel não publica.
- Texto de tela em português; nada de "Caixa" nas telas (pode ser outro banco).
- Migration nova vai à mão no banco de produção pelo pooler, depois do deploy da API que não depende dela.
  Nenhum agente desta supertask deveria precisar de migration; se precisar, pare e fale com o Gabriel.

**Arquivos quentes**, que vários agentes tocariam. Cada um tem um dono, e os outros pedem a mudança a ele
em vez de editar:

| Arquivo | Dono |
|---|---|
| `packages/site/components/hub/catalogo.css` | A7 (carregamento) e A8 (animação) acrescentam **no fim**, em blocos com comentário de cabeçalho; ninguém reescreve regra existente sem ser o dono da tela |
| `packages/site/components/hub/TelaHub.tsx`, `Esqueleto.tsx`, `EstadoDaTela.tsx` | A7 |
| `packages/site/lib/hub/api.ts` | N5 |
| `packages/site/components/hub/Tabela.tsx` | N1 (a navegação da linha); N2 (rolagem no celular) e N3 (estado vazio) pedem a ele |
| `catalogo.css`, as media queries de largura | N2, num bloco só no fim do arquivo |
| `packages/site/lib/hub/pendencias.ts` e o teste de contagem | o último agente a mesclar reconta; conflito ali é só o número |
| `corretor/conectadas/NegociacaoConectada.tsx` | A3 |
| `packages/site/app/globals.css`, `components/hero/*`, `components/TrocaDeRota.tsx` | A9 (landing) |
| `correspondente/conectadas/ProcessoConectada.tsx` | A2 |

## 3. As ondas

A **onda 1** é o que a reunião precisa. A **onda 2** é acabamento: roda em paralelo, mas não pode
atrasar a 1. A **onda 3** junta tudo.

| Agente | O que faz | Onda | Itens do anexo B |
|---|---|---|---|
| A1 | E2E do percurso inteiro contra a API real | 1 | nenhum |
| A2 | Envio ao banco num diálogo | 1 | nenhum |
| A3 | Entrega do imóvel | 1 | nenhum |
| A4 | Bugs do corretor | 1 | 2 a 5, 19 a 33 |
| A5 | Bugs do correspondente | 1 | 34 a 38 |
| N1 | Navegação sem recarregar a página | 1 | 1 |
| N2 | Celular e telas estreitas | 1 | 10 a 14, 65 a 69 |
| N4 | Textos (os P0) | 1 | 6 a 8 |
| N5 | Cache e releitura entre usuários | 1 | 15 e 18 (16 e 17 já em correção) |
| A6 | Pendências visíveis: implementar ou esconder | 2 | P2 `A6` |
| A7 | Carregamento com a forma da tela | 2 | 57 a 64 e o anexo A7 |
| A8 | Animações | 2 | P2 `A8` |
| N3 | Erros, vazio e sessão (o 46 antes da reunião) | 2 | 44 a 47 |
| N4 | Textos (o resto) | 2 | 48 a 56 |
| N6 | Telas do Dono | 2 | 9, 39 a 43 |
| A9 | Landing | à parte | nenhum |

### Onda 0 · o Pablo, antes dos agentes (30 min)

1. Subir o ambiente local: `bun run stack:up` e as migrations locais com a URL explícita (ver `CLAUDE.md`).
2. Conferir as contas de teste de produção, que estão com o Gabriel: um Dono, um corretor e um
   correspondente disponível. Sem correspondente disponível, a sinalização do passo 6 recusa.
3. Conferir no Render a variável **`HUB_URL`** da API (`https://www.dwimoveisjp.com.br/dwhub`). Sem ela, o
   link do convite e o de todo e-mail de notificação caem em `localhost` (anexo B, "Antes do teste").
4. Ler as seções 1 e 2 deste documento e disparar os agentes da onda 1.

### Onda 1 · o percurso funcionando

#### A1 · Percurso de ponta a ponta (o teste da reunião)

- **Objetivo:** um E2E do Playwright que faz os 15 passos da seção 1 contra a **API local de verdade**
  (não `page.route`), com um corretor e um correspondente semeados. É ele que diz "pronto para a reunião".
- **Onde:** `packages/site/e2e/percurso-da-reuniao.spec.ts` e uma semente em
  `packages/api/scripts/seed-percurso.ts`, no molde de `seed-demo-correspondente.ts`.
- **Como:** rodar a API de dentro de `packages/api`, com o `.env` local, e o site com
  `NEXT_PUBLIC_API_URL` apontando para ela. Os PDFs de teste (documento e simulação) ficam em
  `packages/site/e2e/fixtures/`. Os browsers do Playwright não estão baixados nas máquinas: use
  `channel: 'chrome'` numa config local.
- **Pronto quando:** o spec passa de ponta a ponta. Enquanto A2 e A3 não mesclarem, os passos 11 e 15
  ficam em `test.fixme` com o nome do agente. Cada outra falha que aparecer vira um item, com arquivo e
  passo, numa lista que o Pablo distribui para A4 e A5.

#### A2 · Registrar envio ao banco sem `window.prompt` (task 11 do backlog)

- **Objetivo:** o "Registrar envio" da C02 abre um `Dialogo` com **protocolo** (texto) e **data do envio**
  (data, padrão hoje). A validação fica no diálogo, antes de chamar a API.
- **Onde:** `correspondente/conectadas/ProcessoConectada.tsx:83-103`; um componente novo
  `correspondente/DialogoDeEnvio.tsx` com o `Dialogo` compartilhado (ver `corretor/DialogoDeRenda.tsx` como modelo); a lógica
  de validar e montar o corpo em `lib/hub/` com teste.
- **API:** `POST /processos-caixa/:id/envio` com `{ protocolo, enviadoEm }`, que já existe.
- **Pronto quando:** o teste da lógica passa, há story do diálogo, um E2E com API simulada cobre
  sucesso e erro, e o passo 11 do A1 sai do `fixme`.

#### A3 · Registrar a entrega do imóvel (task 12 do backlog)

- **Objetivo:** com a negociação em `CONTRATO_ASSINADO`, o corretor confirma a entrega num diálogo
  ("Confirmar entrega do imóvel"), e a negociação vai para `IMOVEL_ENTREGUE`.
- **Onde:** `corretor/conectadas/NegociacaoConectada.tsx:400` (hoje `pendente('registrar-entrega-do-imovel')`);
  sai o item `registrar-entrega-do-imovel` de `lib/hub/pendencias.ts`.
- **API:** `PATCH /negociacoes/:id/etapa`, que já existe. Conferir no usecase qual corpo ele espera para a entrega.
- **Pronto quando:** diálogo com story, E2E com API simulada, pendência removida (o teste
  `pendenciasEmUso` confirma), e o passo 15 do A1 sai do `fixme`.

#### A4 · Varredura de bugs do corretor

- **Objetivo:** percorrer B01, B02, B04, B05, B07, B08, B09, B10, B14 e B16 (todas as abas)
  **com a API local e dado real**, e corrigir o que quebra, trava ou mente, sempre com teste.
- **Entrada:** a lista do A1 e, do anexo B, os itens **2, 3, 4, 5** (P0), **19 a 33** (P1) e os P2 marcados `A4`.
- **Regra:** um commit por bug, com o teste que falhava antes. Mudança de regra de negócio vai para a API,
  não para a tela.

#### A5 · Varredura de bugs do correspondente

- **Objetivo:** o mesmo do A4 para C01, C02 (todas as abas), C03, C04, C05, C06 e C07.
- **Entrada:** do anexo B, os itens **34 a 38** (P1) e os P2 marcados `A5`. O 35 (conformidade com
  correção aberta) muda regra do `ProcessoCaixa`: decidir com o Gabriel entre recusar e fechar a correção junto.
- Atenção à C04: depois da #116, só o PDF e os 7 valores de base são obrigatórios. Não reintroduzir
  exigência nos outros campos.

### Onda 2 · acabamento (paralela)

#### A6 · Pendências visíveis no percurso

Tudo que ainda leva à tela "ainda não implementado" (G06) e aparece no caminho da reunião precisa de uma
decisão: **implementar** ou **esconder** (o controle sai da tela, e o item sai de `pendencias.ts`).
Sugestão, a confirmar com o Gabriel antes de começar:

| Pendência | Onde aparece | Sugestão |
|---|---|---|
| `nova-simulacao-pela-lista` | verde da navbar da C01 | implementar: diálogo que escolhe o processo e abre a C04 |
| `cadastrar-lead` | verde da navbar da B01 | esconder (o lead vem do app) |
| `iniciar-negociacao-pelo-estoque` | B10 | implementar: escolher o cliente e abrir a B07 com `?cliente=` |
| `filtros-das-listas`, `busca-nas-listas` | quase todas as listas | esconder os seletores e a busca que não fazem nada |
| `central-de-notificacoes`, `busca-global` | navbar, em todas as telas | esconder o sino e a busca até existirem |
| `nova-acao-sem-definicao` | B16, A03 | esconder |
| `historico-do-processo` | C02 | implementar se sobrar tempo: a aba lê os eventos do processo |

Junto: a bolinha do sino está sempre acesa (`temNotificacao: true` fixo em 35 telas, anexo B, P2 `A6`).
Passar `false` até a central existir.

#### A7 · Carregamento com a forma de cada tela

- **Hoje:** toda tela que lê dados mostra o `EstadoDaTela`, com o **mesmo esqueleto genérico**
  (título, 4 cartões, uma lista), seja uma lista, um detalhe com abas ou um formulário.
- **Objetivo:** esqueletos com a forma de cada tipo de tela, para o carregamento parecer a própria tela
  chegando: **lista** (cabeçalho e tabela), **detalhe** (cabeçalho de entidade, abas e dois painéis),
  **formulário** (campos e botão), **visão geral** (indicadores e fila) e **conteúdo de aba** (o
  `EsqueletoDePainel` já existe).
- **Onde:** `Esqueleto.tsx` ganha as variantes; `EstadoDaTela` recebe `forma?: 'lista' | 'detalhe' |
  'formulario' | 'visao-geral'`; cada `conectadas/*Conectada.tsx` passa a sua. A forma de cada tela,
  medida no código, está no **"Anexo A7"** do anexo B.
- **Também, do anexo B:** itens **57 a 64** (o F5 que faz tudo em fila, o esqueleto de 4 cartões onde há
  3, o `TelaHub` que remonta, a aba nova com a lista antiga sem sinal, os diálogos que fecham antes de
  reler, rota sem `loading.tsx`, capa sem placeholder, o interruptor da C06) e o 18.
- Também: diálogos que leem algo ao abrir (o visualizador da B09/C03, a troca de unidade da B08)
  mostram o esqueleto do conteúdo, e não um branco.
- **Pronto quando:** cada tela tem uma story `Carregando` com a forma certa, a régua de fidelidade não
  piora nas telas prontas, e nenhum `Esqueleto` genérico sobra fora do `EstadoSemPerfil`.

#### A8 · Animações

- **Hoje:** o `motion` está na navbar, no `TelaHub`, no `Dialogo`, no splash, no visualizador e no aviso
  flutuante. O Hub já respeita `prefers-reduced-motion` (`MotionConfig reducedMotion="user"` em
  `app/dwhub/(protegido)/layout.tsx:170`, e quatro blocos no `catalogo.css`): tudo que for novo segue isso.
- **Objetivo, nesta ordem:**
  1. Os P2 marcados `A8` no anexo B: diálogo sem saída animada, diálogos feitos à mão sem animação,
     sublinhado das abas sem transição (usar `layoutId` como a navbar), miniaturas que piscam.
  2. Entrada do conteúdo da tela e troca de aba: fade com deslocamento curto (8 px, 180 ms).
  3. Listas: as linhas entram em cascata curta, só na primeira carga e não a cada releitura.
  4. Mudança de estado: selo que troca (em revisão → aprovado), próximo passo que muda e contadores de
     indicador animam a transição.
  5. Sucesso de ação: o `AvisoFlutuante` (#114) passa a ser usado em toda ação que termina bem e hoje
     não avisa nada (aprovar documento, salvar simulação, registrar envio, conformidade, contrato, entrega).
- **Regra:** duração até 250 ms, nenhuma animação bloqueia clique, e nada anima na régua de
  fidelidade (as stories rodam com movimento reduzido).
- **Pronto quando:** as stories das telas com animação têm uma variante com movimento e a régua segue
  igual; um E2E confirma que, com `reducedMotion: 'reduce'`, nada se desloca.

### Frentes da varredura (N1 a N6)

Vieram do anexo B. A onda de cada uma está no título.

#### N1 · Navegação sem recarregar a página (onda 1)

- **Anexo B, item 1.** A linha da `Tabela` (`Tabela.tsx:60`) e 28 botões navegam com
  `window.location.href/assign`. Cada clique recarrega o site inteiro: a splash volta, o perfil é relido e o
  cache da #111 some. Na reunião, isso aparece em todo clique.
- **Fazer:** trocar por `router.push`/`replace` do `next/navigation` (a linha com ctrl/cmd continua abrindo em
  nova aba). Os 28 pontos estão listados no item 1. Onde a troca é depois de uma escrita, reler antes de navegar.
- **Pronto quando:** um E2E conta os `load` do documento num percurso de 5 cliques e dá 1; o `grep` de
  `window.location` em `components/` e `lib/` só sobra onde é de propósito (sair, download), com comentário.

#### N2 · Celular e telas estreitas (onda 1, em paralelo)

- **Anexo B, itens 10 a 14 (P0) e 65 a 69 (P1).** Não há nenhuma media query de largura no Hub. A 390 px,
  a coluna principal fica com 0 px, a tabela corta as últimas colunas, o diálogo não rola e a navbar
  esconde o Sair.
- **Fazer, nesta ordem:** `.dwhub-colunas` empilha abaixo de ~900 px; tabela com rolagem horizontal no
  celular; diálogo com `max-height: calc(100dvh - 32px)`, rolagem e rodapé preso; navbar em gaveta abaixo de ~900 px;
  depois os P1 (toque de 44 px, contraste, `aria-describedby`).
- **Pronto quando:** um teste na régua confere `scrollWidth <= innerWidth` em 390 e 768 px nas stories das
  telas do percurso, e o percurso da seção 1 roda num celular de verdade.

#### N3 · Erros, vazio e sessão (onda 2)

- **Anexo B, itens 44 a 47** e os P2 marcados `N3`. Sessão expirada vira loop de "tente de novo" (401
  sem tratamento); tabela vazia mostra só o cabeçalho; erro 500 da API não fica registrado no Render.
- O 46 (logar 500 no Router) entra **antes da reunião**: sem ele, um erro amanhã não deixa rastro.

#### N4 · Textos (onda 1 para os P0, onda 2 para o resto)

- **P0, antes da reunião:** item **6** (a linha do documento mostra o UUID de quem aprovou, em vez do
  nome), **7** (o link de todo e-mail leva a `/dwhub/notificacoes`, que dá 404) e **8** (a auditoria e as
  abas Histórico mostram enum cru, inclusive o último "caixa" visível).
- **Depois:** itens **48 a 56** e os P2 marcados `N4`.

#### N5 · API e cache (onda 1)

- **Item 15, promovido a P0:** o SWR não relê ao voltar o foco nem por intervalo (`api.ts:190`). Com
  corretor e correspondente usando ao mesmo tempo, na reunião, um não vê a ação do outro sem F5.
  `revalidateOnFocus` e `refreshInterval` de ~30 s em negociação, processo, filas e documentos.
- **Itens 16 e 17 ficam fora:** a outra sessão já os corrige na branch `fix/cache-regressoes-111`.
  Antes de começar, atualize a sua branch com a `main` depois que essa PR mesclar.
- Item 18 com o A7 (uma releitura só depois da escrita).

#### N6 · Telas do Dono (onda 2)

- **Anexo B, item 9 (P0, texto)** e **39 a 43**. O Dono não está no percurso da reunião; os textos do item 9
  ("Entra na sua carteira", para o Dono) entram com o N4 se sobrar tempo.

#### A9 · Landing: heros centrados, carrossel de apartamentos e troca de página deslizante

Pedido do Gabriel em 28/09. Não toca o Hub e não disputa arquivo com A1 a A8, a não ser o
`TrocaDeRota.tsx`, que o Hub usa só pela `chaveDaRota` (não mude a chave).

1. **Títulos dos heros centralizados.** Hoje ficam à esquerda. Os quatro:
   `components/hero/Capa.tsx:71` (home, a frase que troca), `app/(marketing)/como-funciona` via
   `components/como-funciona/Storytelling.tsx:64`, `app/(marketing)/duvidas/page.tsx:36` e
   `app/(marketing)/colaboradores/page.tsx:38`. Centralizar o bloco inteiro do hero (título, subtítulo e
   botões), não só o texto, e conferir em 390, 768, 1280 e 1920 px.
2. **Cards dos apartamentos em carrossel.** Hoje são uma pilha que gira ao lado do título
   (`components/hero/PilhaImoveis.tsx`). Passam a desfilar numa faixa horizontal **embaixo do hero**,
   da direita para a esquerda, em laço contínuo (os cards de `IMOVEIS`, em `lib/conteudo.ts`, duplicados
   para o laço não ter emenda).
   - Pausa com o mouse em cima e com foco de teclado; no toque, arrastar move a faixa.
   - Com `prefers-reduced-motion`, a faixa fica parada e rola à mão (o `useMovimento` já existe).
   - A home é "uma tela só, sem rolagem acima de 820×760" (comentário em `app/(marketing)/page.tsx`).
     O carrossel cabe nessa altura, ou a regra muda com o ok do Gabriel.
   - Os comentários da `PilhaImoveis` contam o que deu errado nas versões anteriores (card atrás do
     outro, hover que não existe no toque). Leia antes.
3. **Troca de página pela navbar fluida e deslizante.** Hoje a `TrocaDeRota` só anima a entrada. O
   comentário dela explica por quê: a API nativa de view transitions congelava o clique por mais de
   meio segundo, e o `<ViewTransition>` do React não existia no estável.
   - Primeiro, investigar se o Next 16.3.4 com React 19.2.8 já oferece a transição das duas páginas
     juntas sem segurar a navegação (`experimental.viewTransition` do Next ou `unstable_ViewTransition`).
     Critério: o movimento começa no mesmo quadro do clique. Meça no Chrome com o painel de desempenho.
   - Se não oferecer, manter só a entrada e deixá-la mais rica: a página nova desliza no sentido do
     item da navbar (para a direita se o destino fica à direita), com 250 ms, e um indicador fino de
     carregamento no topo enquanto a rota carrega.
   - Com `prefers-reduced-motion`, só opacidade.
- **Pronto quando:** screenshots antes e depois nos quatro tamanhos anexados na PR; nenhum clique da
  navbar congela (medido); `TrocaDeRota.test.ts` e `conteudo.test.ts` passando.

### Onda 3 · juntar e publicar (o Pablo)

1. Ordem de merge: **N5 e N1** (mexem em quase toda tela; primeiro, para os outros já partirem deles) →
   **A2 e A3 → A4, A5 e os P0 do N4 → A1** (o A1 tira os `fixme`) → **N2** → **A6 → A7 → A8 → N3 → N6**. O **A9**
   (landing) entra quando estiver pronto, independente dos outros. Entre cada
   um, atualizar a próxima branch com a `main`.
2. Depois do último merge: `bun test` dentro de `packages/api`, `bun test lib` e `tsc` em
   `packages/site`, `bun fidelity --group corretor` e `--group correspondente`, e o A1 de novo.
3. Deploy (Render e Vercel) e o percurso da seção 1 **à mão em produção**, com as contas de teste.
4. Atualizar o `docs/BACKLOG.md` (11, 12 e o que o A6 fechar) e mover no ClickUp.

## 4. Fora desta supertask

- **Os marcos de dentro de `AGUARDANDO_ASSINATURA`** (formulário liberado, entrevista, assinado
  recebido) e a **trava da segunda leva no envio**, que são a task 03. Mudam o modelo e pedem migration.
  O percurso da reunião funciona sem eles: o envio (passo 11) já tira o processo dessa etapa.
- App do cliente, push, Serasa, telas só do Dono. Da landing, só o que o A9 descreve.

## Anexo A · Prompt-base de um agente

```
Você é o agente <A#> da supertask docs/superpowers/specs/2026-09-29-supertask-reuniao-corretor-correspondente.md.
Leia a seção 2 (regras) e a sua seção. Crie o worktree .worktrees/<a#> a partir da origin/main e trabalhe só nele.
Arquivos quentes da seção 2 têm dono: não edite o que não é seu.
Entregue uma PR com: o que mudou, como verificou (comandos e resultados) e o que ficou de fora.
Rode /revisar-pr antes de abrir.
```

## Anexo B · Varredura do front

Em `docs/superpowers/specs/2026-09-29-supertask-anexo-b-auditoria.md`: 15 itens P0, 54 P1 e os P2
agrupados, cada um com arquivo:linha e a frente entre colchetes. Termina com a forma do esqueleto tela por
tela, que o A7 usa.
