# Task 101 — Hub · Pendências da auditoria pré-uso

Data: 18/10/2026. Task: [101 · Hub · Pendências da auditoria pré-uso](https://app.clickup.com/t/86e3rjewu), com dez
subtasks escritas pelo Cauet em 16/10. **Cada subtask é a spec detalhada do seu item** (contexto com `arquivo:linha`,
o que fazer, critérios de aceite, testes, desenho). Esta página não as repete: registra as decisões que elas deixaram
em aberto, a divisão em PRs, os riscos aceitos e como verificar nesta máquina.

| Item | Subtask |
|---|---|
| 1 | [101.1 · Registrar o desfecho da visita (B05)](https://app.clickup.com/t/86e3rjfhy) |
| 2 | [101.2 · Encerrar um interesse (B05)](https://app.clickup.com/t/86e3rjfj3) |
| 3 | [101.3 · Encerrar um lead sem possibilidade (B02)](https://app.clickup.com/t/86e3rjfjg) — é o item 2 da task 44 (`2026-09-30-task-44-p2-restantes-do-corretor-design.md`) |
| 4 | [101.4 · Botões da barra que levam ao "Ainda não implementado"](https://app.clickup.com/t/86e3rjgq1) |
| 5 | [101.5 · Mensagens de erro que caem no "Tente de novo"](https://app.clickup.com/t/86e3rjgqq) |
| 6 | [101.6 · O caminho do corretor até Interesses e Follow-ups](https://app.clickup.com/t/86e3rjh9t) |
| 7 | [101.7 · Aba "Financeiro" na Equipe (D03/A11)](https://app.clickup.com/t/86e3rjha9) |
| 8 | [101.8 · 2FA conferido também pela API](https://app.clickup.com/t/86e3rjhap) |
| 9 | [101.9 · Teste das migrations 0040/0041 no schema corrente](https://app.clickup.com/t/86e3rjhb2) |
| 10 | [101.10 · B07 aberta sem cliente](https://app.clickup.com/t/86e3rjhbc) |

Base das subtasks: `4608992e` (#270). A `main` andou até a #274 desde então: os números de linha citados nelas podem
ter mudado. A implementação relocaliza pelo símbolo, não pela linha.

## Por que

A auditoria de 16/10 rodou a venda inteira contra a API real e clicou em todo botão do Hub com os quatro papéis. O
caminho de venda funciona; o time quer usar o Hub com dado real na semana que vem. Os dez itens são o que travaria ou
confundiria o uso: ações que a API tem e a tela não oferece, botões que levam ao "Ainda não implementado", erros que
mandam "tentar de novo" quando tentar de novo não resolve, um furo de segurança e um teste frágil. Nenhum pede
migration.

## Decisões

As subtasks pediam "confirmar com o Cauet". Pelo método de orquestração do Pablo (16/10), a pergunta de decisão sobe a
escada de modelos em vez de ir a ele: estas foram **decididas pelo advisor** em 18/10. As marcadas
**CONTESTÁVEL PELO P.O.** são as que o Gabriel ou o Cauet podem querer de outro jeito; o review da PR é o lugar.

**D1 · item 1 — ações da linha quando a visita já passou.** Proposta da subtask: com `agora >= inicioEm`, a linha mostra
"Registrar desfecho" e "Reagendar"; o cancelar fica dentro do diálogo do Reagendar (conferido: `Visita.tsx`, `ESCOLHAS`
tem `REAGENDAR` e `CANCELAR`). Antes da hora, como hoje. *Invalida se* o diálogo do Reagendar perder a opção de
cancelar: aí "Cancelar" volta como terceira ação.

**D2 · item 2 — encerrar com visita viva.** Só a tela: "Encerrar" aparece apenas sem visita viva; a API continua aceitando
(aba velha). Sem a trava `INTERESSE_COM_VISITA_AGENDADA`: a visita órfã já nasce hoje no `IniciarNegociacao`, que
encerra os interesses concorrentes sem tocar nas visitas, e a trava fecharia só o caminho mais raro, pondo mudança de
API numa entrega que é só de site. Se a trava vier um dia, vai no usecase, nunca na entidade (na entidade quebra a
venda, que passa pela mesma transição). **Risco aceito**, com linha no BACKLOG: "a visita viva fica órfã quando o
interesse encerra (pelo corretor ou pela negociação), e o cliente segue recebendo lembrete". **CONTESTÁVEL PELO P.O.**

**D3 · item 3 — motivo do encerramento do lead.** Sem motivo, como a spec da 44 já propôs: o estado quer dizer "sem
possibilidade no momento", e o lead se reabre. *Invalida se* o Gerente precisar de relatório por motivo.

**D4 · item 4 — botões da barra.** Opção A, tirar da barra da B02 e da B05 (a ação já está em cada linha, e o botão da
barra não sabe de quem é). A decisão 6 de 25/09 põe a remoção no pen, com o Gabriel: o código sai junto com o desenho,
no lote de pen que o Gabriel aprova (PR B → PR C). **CONTESTÁVEL PELO P.O.**

**D5 · item 5 — escopo das mensagens.** A parte A inteira (A1–A29) e, da parte B, só a regra por status da D01 (B1).
Entram também as mudanças de comportamento que a tabela pede e que são só de site: reler a lista nos códigos marcados
"reler"; A12 esconder o botão; A20 `maxLength` nos campos com o limite do schema; A21 e A22 `textoGeralDaAcao` antes do
mapa — estes dois corrigem pedido e empreendimento **criados em dobro** num 500 depois do commit, são bug e não texto.
A16 entra só com o texto (tirar a ação na origem é mudança de API). Ficam fora: B3 (apagar o caminho morto do "Abrir
lead"), o resto da parte B e o catálogo gerado de códigos (depende de enxugar o `ERROS_FINANCIAMENTO`, refactor da API).
O teste de regressão é a lista à mão, no padrão de `lib/hub/errosDaNegociacao.test.ts`. Os textos são os da tabela.

**D6 · item 6 — caminho até Interesses e Follow-ups.** Opção B: link no painel — "Interesses" no painel "Carteira" da B04
e "Follow-up mensal" no painel "Fila de leads" da B02, como a A02 do Gerente já faz. A navbar do corretor não muda (a
1024 px ela viraria gaveta, e toda tela do corretor está na régua). Vai no lote de pen com a D4.

**D7 · item 8 — 2FA.** Esta entrega implementa o código **atrás das duas flags desligadas**: enroll do fator para quem
já tem conta (login e guard levam à ativação em vez de encerrar a sessão), e a API lendo `aal` e, com
`AUTH_EXIGIR_AAL2=true`, tratando token de papel interno sem `aal2` como sessão inválida (401). Com as flags
desligadas, nada muda. **Ligar é ação do Gabriel**, na ordem da subtask: flag do site (Vercel), esperar todos ativarem
o fator, flag da API (Render). A decisão de exigir o 2FA antes do primeiro cliente real é do P.O.: a PR diz isso.
**CONTESTÁVEL PELO P.O.**

**D8 · item 10 — B07 sem cliente.** Painel "Escolha o cliente para iniciar a negociação." com o link "Ir para Clientes",
sem chamar a API. O site valida o `?cliente=` com o mesmo `z.uuid()` que a API usa (`hub/usecases/NovaNegociacao.ts`):
se o site aceitasse um UUID que a API recusa, a tela voltaria ao 400.

## Divisão em PRs

O site publica no merge (Vercel). A API só sai pelo release do Actions, que hoje depende do Gabriel (o CI está parado
pela cobrança, P1 da task). Por isso **mudança de API não vai na mesma PR que o site que depende dela**, e toda PR de
site tolera a API de antes.

| PR | Branch | Conteúdo | Depende de |
|---|---|---|---|
| A | `feat/task-101-a-corretor` | itens 9, 10, 1, 2 e o item 5 do corretor (A1–A13) | nada: só site, mais um teste da API |
| B (= B+C) | `feat/task-101-b-telas` | pen e código juntos: "Encerrar" e diálogo na B02 (item 3, com a leitura `podeEncerrar` na API), botões fora da barra da B02 e da B05 (item 4), links nos painéis da B02 e da B04 (item 6) | A (empilhada sobre a #276: mexe na B05 que ela reescreveu). O site trata `podeEncerrar` ausente como `false` |
| D1 | `feat/task-101-d1-financeiro-api` | item 7, só a API (aba, contagem, papel do convite) | nada |
| E | `feat/task-101-e-mensagens` | item 5, A14–A29 e B1 | nada |
| F | `feat/task-101-f-2fa` | item 8, atrás das flags | nada |
| D2 | `feat/task-101-d2-financeiro-tela` | item 7, a aba no pen (D03/A11) e no site | D1 **no ar** (release do Gabriel; a CI está parada) — por isso vai por último |

**Mudança de 18/10 (o Pablo aprova o desenho).** A divisão original separava o pen (B, aprovado pelo Gabriel) do
código (C). Com o Pablo aprovando o desenho, B e C viram uma PR: uma PR só de pen deixaria a régua da `main` vermelha
(o pen muda e as stories não). O desenho é feito pela CLI do Pen em modo headless (`pen interactive --in/--out`, sem o
app e sem Ctrl+S), com cada edição guardada como arquivo de comandos para poder ser reaplicada. A aba "Financeiro" da
D03/A11 vai com o site do item 7 (D2), pela mesma razão. A D4 (tirar os botões) continua **CONTESTÁVEL PELO P.O.**: a
decisão de 25/09 punha a remoção com o Gabriel, e o review da PR é onde ele pode discordar.

Cada PR tem o seu plano em `docs/superpowers/plans/`, escrito quando ela for a próxima. Um plano único das dez passaria
de 3000 linhas, e metade depende do pen.

Por que o item 2 cabe na A: a story da B05 (`ywYcV`) escreve as ações à mão, sem passar pelo `acoesDaLinha`, então o
"Encerrar" novo não muda o PNG da régua. Os diálogos novos da B05 (desfecho, encerrar interesse) usam a casca do
`Dialogo` sem nó, como o `DialogoDeEntrega` e o `DialogoDeCancelarPedido`; o desenho deles fica pedido no lote B.

## Riscos aceitos e o que fica fora

- Visita órfã ao encerrar o interesse (D2): linha nova no BACKLOG.
- Sem CI (P1), o `dw-verificador` é a única bateria: roda as áreas tocadas inteiras, não só os arquivos novos.
- A varredura por papel (`playwright.auditoria.config.ts`) depende da branch `worktree-auditoria-pre-uso`, local do
  Cauet e sem push: fica fora da verificação desta máquina, e cada PR diz isso.
- O que a task põe em "Fora do escopo" (CI, `HUB_URL`, Resend, backup, landing, convites, LGPD) e o item 3 da task 44
  (HEIC/JFIF na B09) seguem fora.

## Como verificar nesta máquina

Esta máquina não roda Docker: o banco de teste é o Postgres do Railway (database `pablo`), num schema por worktree
(`dw_aprova_101_<letra>`), nunca o 5437 citado na task.

- **API:** de dentro de `packages/api` da worktree, pela bateria (`dw-aprova-ferramentas/bateria.ts`) com as áreas
  tocadas. Nunca da raiz.
- **Site:** `cd packages/site && bun test app lib components && bun x tsc --noEmit`.
- **e2e mockado:** os specs novos e os vizinhos que citam as telas tocadas (`bun x playwright test <spec>`).
- **Percurso:** só com a URL do schema da worktree (a semente trunca).
- **Régua:** `bun fidelity --group corretor` (e `gerente`/`admin` na D), com o app Pen aberto no `design/dw-hub.pen` da
  worktree `dw-aprova-titular`.
- **Prova do item 9:** primeiro ver se os schemas `dw_aprova_*` que já existem no `pablo` derrubam o teste sem o filtro.
  Se não, criar um schema de nome único (`dw_aprova_101_prova`) com `jornada.tipo_renda`, ver o vermelho e o verde e
  apagar o schema no fim. Nunca `schema x` num database compartilhado.
- **Revisão:** `dw-revisor` (skill `revisar-pr`) antes de abrir cada PR.

## Critério de pronto da task

As dez subtasks com os critérios de aceite delas cumpridos (D7 com as flags desligadas), cada PR mesclada pelo
Gabriel, o BACKLOG com a 101 e o risco da D2, e as subtasks fechadas no ClickUp.
