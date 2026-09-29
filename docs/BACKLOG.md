# Backlog — ordem de entrega

Revisado em **28/09/2026 (noite)**, cruzando cada task com a `main` em `91b9cb0` (PR #117). O
número na frente do nome da task no ClickUp é a posição nesta lista.

> ⚠️ **O ClickUp ficou para trás desta página.** A cota diária do conector (100 chamadas) acabou em
> 28/09, então as movimentações abaixo em "Pendente no ClickUp" ainda não foram feitas lá.

- [Sprint Atual](https://app.clickup.com/90171414705/v/li/901716835791) · Backlog `901716835789` · Concluídos `901716835798`
- O que já foi entregue, sprint a sprint: `sprint-atual.md`

## O critério

Entregar primeiro o que deixa a DW **operar o Hub de ponta a ponta com dado real**: o corretor
cadastra, negocia, junta documento; o correspondente leva ao banco e fecha na conformidade; o Dono
carrega o estoque. O app do cliente vem depois — o Hub funciona sem ele, porque o corretor cadastra
o cliente (A14).

O modelo do financiamento vem antes de tudo porque a troca do enum no Postgres é barata agora e
cara depois que houver processo gravado em produção.

## Como entra uma task nova

1. **Nome:** `NN · Área · O que é`, com a área entre `API`, `Hub`, `Landing`, `App do cliente`
   e `Infra`. Exemplo: `32 · Hub · Paginação da lista de clientes`.
2. **Posição:** escolher o grupo pela pergunta *"sem isto, a DW consegue operar o Hub com dado real?"*
   - não consegue, e mexe no modelo ou no banco → junto das 01–03;
   - não consegue, e é tela ou bug que trava o uso → junto das 04–09;
   - consegue, mas incomoda → junto das 11–28, com o fluxo principal (corretor e
     correspondente) antes do que só o Dono vê;
   - é do app do cliente ou do push → junto das 29–31.
3. **Número:** se cair no fim, pega o próximo livre. Se cair no meio, renumerar as de baixo no
   ClickUp **e** nesta página, no mesmo momento, para os dois não divergirem.
4. **Lista:** até o grupo das 04–09 (mais a 10, da landing), vai para a `Sprint Atual`; do resto, para o `Backlog`.
   Prioridade `high` na Sprint Atual e `normal` no Backlog; `urgent` só para o que já está
   errado em produção.
5. **Descrição:** caminhos `dono/`, papel `DONO`. Não existe mais `admin/` nem `ADMIN_GERAL`.
   Se depender de outra task, dizer qual na descrição e na coluna "Depende de" desta página.

## Sprint Atual — o que trava a operação

| # | Tarefa | Quem | Situação |
|---|---|---|---|
| 01 | [API · Conformidade e inconformidade](https://app.clickup.com/t/86e3de9g5) | Pablo | ✅ #93, #94 |
| 02 | [API · Documentos em duas levas](https://app.clickup.com/t/86e3cunh8) | Gabriel | ✅ #98 (falta a trava da segunda leva no envio, ver 03) |
| 03 | [API · Etapa pós-simulação (`AGUARDANDO_ASSINATURA`)](https://app.clickup.com/t/86e3cunjb) | Cauet | 🟡 a etapa existe (#93); faltam os marcos de dentro dela (formulário liberado, entrevista, assinado recebido) e a trava da segunda leva |
| 04 | [Hub · Bugs de navegação](https://app.clickup.com/t/86e3dbptv) | Pablo | ✅ #99, #106 |
| 05 | [Hub · Ligar botões e tirar "Caixa" dos textos](https://app.clickup.com/t/86e3dbpx7) | Cauet | ✅ #91, #96 |
| 06 | [Hub · Telas de empreendimento e unidade](https://app.clickup.com/t/86e3dbq47) | Pablo | ✅ #105 |
| 07 | [Hub · Convidar usuário e reenviar convite (D03)](https://app.clickup.com/t/86e3ff5py) | — | ✅ #101, #104 |
| 08 | [Hub · Visualizador de documento na C03 (mostrar o arquivo real)](https://app.clickup.com/t/86e3ff5xf) | — | ✅ #102 |
| 09 | [Hub · Abrir documento pelo corretor (B09)](https://app.clickup.com/t/86e3ff5xu) | — | ✅ #107 |
| 10 | [Landing · Tirar os dados de demonstração](https://app.clickup.com/t/86e3dgpc9) | sem dono | aberta — dados da DW (CRECI, telefone, empreendimentos) |

Da Sprint Atual sobram a **03** e a **10**. A 03 é a próxima da trilha crítica: com ela o processo
anda de `AGUARDANDO_ASSINATURA` até o envio ao banco com marcos, e a segunda leva passa a travar o
envio. A 10 não é código; é cobrar a DW.

## Backlog — acabamento do Hub

| # | Tarefa | Quem | Depende de |
|---|---|---|---|
| 11 | [Hub · Formulário de envio externo (tirar o `window.prompt`)](https://app.clickup.com/t/86e3de9px) | Gabriel | — |
| 12 | [Hub · Registrar a entrega do imóvel (B08)](https://app.clickup.com/t/86e3ff5y5) | sem dono | — (a API já existe; falta o diálogo no pen) |
| 13 | [Hub · Abas da negociação do corretor (B08)](https://app.clickup.com/t/86e3ff6fn) | sem dono | 🟡 Financiamento feita (#117); a negociação vive dentro do cliente (#109). Faltam Documentos, Visitas e Histórico |
| 14 | [Hub · Histórico de documentos do cliente (B09)](https://app.clickup.com/t/86e3ff6f3) | sem dono | 09 |
| 15 | [Hub · Iniciar negociação a partir do estoque (B10)](https://app.clickup.com/t/86e3ff643) | sem dono | combinar com a 04 |
| 16 | [Hub · Nova simulação a partir da lista (A03, A07, C01)](https://app.clickup.com/t/86e3ff5ym) | sem dono | — |
| 17 | [Hub · Registrar interesse do cliente pelo Hub (B14)](https://app.clickup.com/t/86e3ff64q) | sem dono | 🟡 API e B10 com `?cliente=` prontas (#93); falta um botão fixo no cliente — o da navbar saiu no #112 (só aparecia enquanto a tela carregava) |
| 18 | [Hub · Cadastrar lead pelo Hub (B01)](https://app.clickup.com/t/86e3ff64d) | sem dono | — |
| 19 | [Hub · Aba Histórico do processo (C02)](https://app.clickup.com/t/86e3ff6ev) | sem dono | escopo em `specs/2026-09-29-decisoes-da-supertask.md`, item 6; melhor depois do índice do item 5 |
| 20 | [Hub · Filtros e buscas mortos](https://app.clickup.com/t/86e3dbq8w) | Pablo | — |
| 21 | [Hub · Botões da navbar sem função definida: remover ou definir](https://app.clickup.com/t/86e3ff6qe) | sem dono | decisão do Gabriel no pen |
| 22 | [Hub · Busca global da navbar (G01)](https://app.clickup.com/t/86e3ff65f) | sem dono | — |
| 23 | [Hub · G02 central de notificações](https://app.clickup.com/t/86e3dbq6d) | Cauet | — |
| 24 | [Hub · Abas do detalhe do cliente do Dono](https://app.clickup.com/t/86e3dbq00) | Gabriel | — (as do corretor já existem: Documentos, Negociação e Financiamento, #109 e #117) |
| 25 | [Hub · Permissões do usuário (D03)](https://app.clickup.com/t/86e3ff6p6) | sem dono | melhor depois da 07 |
| 26 | [Hub · Redistribuir carteira pela linha da equipe (D03)](https://app.clickup.com/t/86e3ff6pj) | sem dono | — |
| 27 | [Hub · Detalhe e histórico da unidade (A10)](https://app.clickup.com/t/86e3ff6g0) | sem dono | 06 |
| 28 | [Hub · Detalhe de um evento da auditoria (A12)](https://app.clickup.com/t/86e3ff6pu) | sem dono | — |

A ordem segue o fluxo principal. **11 a 19** são o que o corretor e o correspondente usam para
levar um cliente do cadastro à entrega; a 11 é a primeira porque o `window.prompt` fica na tela
do correspondente. **20 a 23** são a navegação comum (filtros, navbar, busca, notificações); a 21
anda junto da 05, que liga os botões com destino. **24 a 28** são telas que só o Dono vê, e ele só lê.

As tasks que vieram do PR #91 (07 e as de controle sem destino) levam hoje à tela G06 "Ainda não
implementado" por uma pendência em `packages/site/lib/hub/pendencias.ts`, e cada uma diz qual. Ao
entregar, liga-se o controle e tira-se o item da lista: o teste `pendenciasEmUso` falha se sobrar
item sem uso.

## Backlog — app do cliente

| # | Tarefa | Quem |
|---|---|---|
| 29 | [App · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903) | Gabriel |
| 30 | [Infra · Firebase e push no celular](https://app.clickup.com/t/86e3dq508) | Gabriel |
| 31 | [App · Catálogo, interesse, acompanhamento e push](https://app.clickup.com/t/86e34a90r) | Gabriel |

`packages/app` ainda não existe. A 29 desceu da Sprint Atual pelo critério acima.

## Entregue em 28/09 sem task no ClickUp

Saiu do teste em produção de 28/09 (Gabriel e Cauet). Nenhuma tem task; ficam registradas aqui.

| PR | O que é |
|---|---|
| #90 | Escala de tipo e espaçamento como tokens |
| #97, #100, #115 | Correções do primeiro teste em produção; campo em foco com uma borda só (inclusive o `select` do Declarar renda e o valor da G05) |
| #108 | Carregamento e troca de tela fluidos, com splash na entrada |
| #109 | A negociação do corretor mora dentro da página do cliente, com o card do próximo passo |
| #111 | Cache das leituras do Hub: 1 minuto, invalidado por qualquer escrita |
| #112 | Próximo passo do cliente só no card (eram três botões iguais) |
| #113 | Correspondente abre o processo pela lista de clientes |
| #114 | B09 anexa documento em modal e avisa quando termina |
| #116 | Simulação: só PDF e valores de base obrigatórios, sem proponentes — ⚠️ **a migration `0043` ainda não foi aplicada em produção** |
| #117 | Aba Financiamento do cliente mostra a simulação; o próximo passo avisa que ela chegou |

## Pendente no ClickUp

Cota do conector esgotada em 28/09. Na próxima sessão, fazer nesta ordem:

1. Mover para `Concluídos`, com comentário apontando a PR: **01, 02, 04, 05, 06, 07, 08, 09**.
2. Comentar na **03** o que falta (marcos de `AGUARDANDO_ASSINATURA` e trava da segunda leva) — a 02 fecha, e esse resto fica com a 03.
3. Comentar na **13**, **17** e **24** a situação da tabela acima.

## Fechadas nesta revisão

Nenhuma task foi apagada: as quatro que pareciam velhas já estavam entregues na `main`, então
foram para `Concluídos` com um comentário dizendo onde.

| Tarefa | Onde está |
|---|---|
| [API · Consulta de crédito](https://app.clickup.com/t/86e3cu3de) | PRs #65 e #75. O Serasa fica desligado até existir credencial — pendência comercial |
| [API · Varredura de `ENVIANDO` órfão](https://app.clickup.com/t/86e3cn6w3) | `rotina/usecases/RecolherAnexoAbandonado.ts` |
| [Infra · Supabase local lento (Realtime)](https://app.clickup.com/t/86e3cn6we) | PR #59 |
| [Pen · Limpeza da fase 3 do Hub sem admin](https://app.clickup.com/t/86e3eeqt7) | PR #87 |

## Descrições que envelheceram

As tasks 01, 04, 05, 20 e 24 foram escritas em 23/09, antes do Hub sem admin. Os caminhos
`admin/` viraram `dono/` e `ADMIN_GERAL` virou `DONO`. Cada uma ganhou um comentário no ClickUp
com o que mudou; **ler o comentário antes da descrição**. O principal:

- **01:** o processo já morre com a negociação cancelada (etapa `DESISTENCIA`, fase 1A). O resto segue aberto.
- **05:** o "Novo cliente" do corretor já está ligado (fase 1C).
- **04:** conferir o avanço de etapa do corretor contra a fase 1D antes de fazer.
