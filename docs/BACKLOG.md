# Backlog — ordem de entrega

Atualizado em **02/12/2026**: 101, 106, 107, 112, 114, 117, 121, 122 e 124 entregues, 125 com spec e planos na `main` (#404), 129 (logos) entregue (#405), e as tasks abertas sem número na seção "Abertas no ClickUp, sem número". Em 22/10: do redesenho do app (108 a 117) entraram 108 (#323), 109 (#325), 110 (#326), 111 (#327), 113 (#324) e 116 (#328). Em 20/10: a frente 4 da task 29 (identidade pela Didit, pré-aprovação e conta) entrou no código, com as PRs e o passo a passo de ligar na linha dela; a task 31 (acompanhamento da compra, segunda leva de documentos e push de visita) foi entregue, com as PRs na linha dela. Em 19/10: a frente 3 da task 29 (o app do cliente) está em andamento, A–C na `main`, e o incidente
da migration `0074` (já resolvido) está registrado na seção "Backlog — app do cliente". Em 15/10: as tasks entregues até a #266 estão
marcadas ✅ aqui e `concluído` no ClickUp.

Revisado em **29/09/2026 (noite)**, depois da supertask da reunião
(`superpowers/specs/2026-09-29-supertask-reuniao-corretor-correspondente.md`), cruzando cada task com
a `main` em `1961de7a` (PR #145, a última da supertask). O número na frente do
nome da task no ClickUp é a posição nesta lista.

> O ClickUp foi sincronizado com esta página em 29/09 (tarde): toda task aberta aqui tem a sua lá, com o
> mesmo número, e as entregues estão com status `concluído`. O time fecha a task mudando o status na
> própria List, sem mover para `Concluídos`.

- [Sprint Atual](https://app.clickup.com/90171414705/v/li/901716835791) · Backlog `901716835789` · Concluídos `901716835798`
- O que já foi entregue, sprint a sprint: `sprint-atual.md`
- As decisões de 29/09 que viraram task: `superpowers/specs/2026-09-29-decisoes-da-supertask.md`

## O critério

Entregar primeiro o que deixa a DW **operar o Hub de ponta a ponta com dado real**: o corretor
cadastra, negocia, junta documento; o correspondente leva ao banco e fecha na conformidade; o Gerente
carrega o estoque. O app do cliente vem depois — o Hub funciona sem ele, porque o corretor cadastra
o cliente (A14).

O modelo do financiamento vem antes de tudo porque a troca do enum no Postgres é barata agora e
cara depois que houver processo gravado em produção.

## Como entra uma task nova

1. **Nome:** `NN · Área · O que é`, com a área entre `API`, `Hub`, `Landing`, `App do cliente`,
   `Pen` e `Infra`. Exemplo: `32 · Hub · Paginação da lista de clientes`.
2. **Posição:** escolher o grupo pela pergunta *"sem isto, a DW consegue operar o Hub com dado real?"*
   - não consegue, e mexe no modelo ou no banco → junto das 01–03;
   - não consegue, e é tela ou bug que trava o uso → junto das 04–09;
   - consegue, mas incomoda → junto das 11–28, com o fluxo principal (corretor e
     correspondente) antes do que só o Gerente vê;
   - é do app do cliente ou do push → junto das 29–31.
3. **Número:** se cair no fim, pega o próximo livre. Se cair no meio, renumerar as de baixo no
   ClickUp **e** nesta página, no mesmo momento, para os dois não divergirem.
4. **Lista:** até o grupo das 04–09 (mais a 10, da landing), vai para a `Sprint Atual`; do resto, para o `Backlog`.
   Prioridade `high` na Sprint Atual e `normal` no Backlog; `urgent` só para o que já está
   errado em produção.
5. **Descrição:** caminhos `gerente/`, papel `GERENTE` (era `dono/` e `DONO` até a task 59). Não
   existe mais `admin/` nem `ADMIN_GERAL`.
   Se depender de outra task, dizer qual na descrição e na coluna "Depende de" desta página.

As tasks que saíram da supertask (32 a 39) pegaram os números livres do fim, sem renumerar as de
cima, porque o ClickUp está atrasado e renumerar lá agora faria os dois divergirem. A posição de cada
uma na fila está dita na seção delas.

## Sprint Atual — ordem de pegada (10/10)

Tudo na `Sprint Atual`. Primeiro 36 → 37 → 24 (as três são do pen/régua; a 24 fecha com a 36). Depois, nesta ordem
(as quatro primeiras `high`, as outras `normal`). O ClickUp não ordena por API: a posição é esta lista.

1. **45**: aceite com documento faltando. Decisão do Gabriel (travar o aceite ou mover a checagem para o envio); destrava o resto do fluxo.
2. **42**: paginação das listas. Hoje A03, B04, A07 e A12 cortam em 50 sem avisar; com dado real isso esconde linha. Pede desenho no pen.
3. **33**: banco que analisa o processo. Muda o modelo e pede migration, mais barata agora do que com processo gravado.
4. **34**: abrir o documento já carimbado pela API (resolve o PDF da B09 no celular).
5. **38**: CI do GitHub sem runner.
6. **35**: "Manter venda" no aviso de desistência (A01); diálogo no pen antes.
7. **25**: permissões do usuário (D03).
8. **26**: redistribuir carteira pela linha da equipe (D03).

Backlog, por ordem: **30 → 29 → 31** (app do cliente, `low`).

Entregue em 09/10 sem task própria: `release-pipeline` (#210), o notch do papel na navbar e o envio no celular
(#231, #234, #235) e o link de WhatsApp dos membros da equipe (#235).

## Sprint Atual — o que trava a operação

| # | Tarefa | Quem | Situação |
|---|---|---|---|
| 01 | [API · Conformidade e inconformidade](https://app.clickup.com/t/86e3de9g5) | Pablo | ✅ #93, #94 |
| 02 | [API · Documentos em duas levas](https://app.clickup.com/t/86e3cunh8) | Gabriel | ✅ #98; a trava da segunda leva no envio entrou com a 03 (#206) |
| 03 | [API · Etapa pós-simulação (`AGUARDANDO_ASSINATURA`)](https://app.clickup.com/t/86e3cunjb) | Cauet | ✅ #206 (marcos de dentro da etapa, trava da segunda leva e volta à simulação com novo aceite) |
| 04 | [Hub · Bugs de navegação](https://app.clickup.com/t/86e3dbptv) | Pablo | ✅ #99, #106 |
| 05 | [Hub · Ligar botões e tirar "Caixa" dos textos](https://app.clickup.com/t/86e3dbpx7) | Cauet | ✅ #91, #96 |
| 06 | [Hub · Telas de empreendimento e unidade](https://app.clickup.com/t/86e3dbq47) | Pablo | ✅ #105 |
| 07 | [Hub · Convidar usuário e reenviar convite (D03)](https://app.clickup.com/t/86e3ff5py) | — | ✅ #101, #104 |
| 08 | [Hub · Visualizador de documento na C03 (mostrar o arquivo real)](https://app.clickup.com/t/86e3ff5xf) | — | ✅ #102 |
| 09 | [Hub · Abrir documento pelo corretor (B09)](https://app.clickup.com/t/86e3ff5xu) | — | ✅ #107 |
| 10 | [Landing · Tirar os dados de demonstração](https://app.clickup.com/t/86e3dgpc9) | sem dono | ❌ não vai mais ser feita (08/10): os dados de demonstração ficam no ar por decisão (`32979808`) |

Do grupo original da Sprint Atual sobram a **03** e a **10**. A 03 é a próxima da trilha crítica: com ela o processo
anda de `AGUARDANDO_ASSINATURA` até o envio ao banco com marcos, e a segunda leva passa a travar o
envio. Pela decisão 1 de 29/09, é também nela que entra a volta à simulação com novo aceite, se o
banco mudar as condições depois do aceite (hoje simulação nova só entra antes dele). O percurso da
reunião funciona sem a 03: o envio ao banco já tira o processo dessa etapa. A 10 não é código; é
cobrar a DW.

### Puxadas para a Sprint Atual em 29/09

Com o percurso da reunião de pé, as 10 seguintes da fila vieram para a Sprint Atual (prioridade `high`
no ClickUp), na ordem em que se pegam. As linhas continuam nas seções de origem, com o "Depende de"
de cada uma.

1. **32**: índice de `evento_auditoria`. Vem antes da 19.
2. **19**: aba Histórico do processo (C02). Depende da 32.
3. **14**: histórico de documentos do cliente (B09).
4. **18**: cadastrar lead pelo Hub (B01).
5. **36**: atualizar o `dw-hub.pen` com o que mudou em 29/09.
6. **37**: régua dos grupos `corretor` e `correspondente`. Depende da 36.
7. **20**: filtros e buscas mortos.
8. **22**: busca global da navbar (G01).
9. **23**: central de notificações (G02).
10. **24**: abas do cliente do Dono. Só falta o pen, e fecha com a 36.

Situação no fim de 29/09: **14** (#150) e **22** (#152) entregues; **18** e **20** em andamento (Pablo); a
**32** entregue (#161), e a próxima é a **19**, que dependia dela. Entraram depois, fora dessa fila:

| # | Tarefa | Quem | Situação |
|---|---|---|---|
| 53 | [Hub · Leads de prioridade do Dono (A02)](https://app.clickup.com/t/86e3gaeef) · [spec](superpowers/specs/2026-09-30-task-53-leads-do-dono-design.md) | Pablo | ✅ #157 |
| 54 | [Hub · Contagem de documentos menor que os recebidos (8 recebidos, mostra 7)](https://app.clickup.com/t/86e3gb0ew) | Pablo | ✅ #164 (as contagens vêm da lista que elas contam) |

A regra 4 de "Como entra uma task nova" continua valendo para task nova. Estas subiram por decisão do
Gabriel, e não por mudança de grupo.

## Backlog — acabamento do Hub

| # | Tarefa | Quem | Depende de |
|---|---|---|---|
| 11 | [Hub · Formulário de envio externo (tirar o `window.prompt`)](https://app.clickup.com/t/86e3de9px) | Gabriel | ✅ #129 (diálogo com protocolo e data na C02) |
| 12 | [Hub · Registrar a entrega do imóvel (B08)](https://app.clickup.com/t/86e3ff5y5) | sem dono | ✅ #130 (diálogo na B08 e próximo passo na B16) |
| 13 | [Hub · Abas da negociação do corretor (B08)](https://app.clickup.com/t/86e3ff6fn) | sem dono | ✅ #121, #122 (Documentos, Visitas e Histórico) e #149 (os números de Documentos e Visitas, como no pen) |
| 14 | [Hub · Histórico de documentos do cliente (B09)](https://app.clickup.com/t/86e3ff6f3) | sem dono | ✅ #150 (histórico de envios e revisões na B09) |
| 15 | [Hub · Iniciar negociação a partir do estoque (B10)](https://app.clickup.com/t/86e3ff643) | sem dono | ✅ #134 (diálogo escolhe o cliente e abre a B07 com `?cliente=`) |
| 16 | [Hub · Nova simulação a partir da lista (A03, A07, C01)](https://app.clickup.com/t/86e3ff5ym) | sem dono | ✅ #134 (diálogo escolhe o processo e abre a C04) |
| 17 | [Hub · Registrar interesse do cliente pelo Hub (B14)](https://app.clickup.com/t/86e3ff64q) | sem dono | ✅ #120 (botão fixo no Resumo da B16, que abre a B10 com `?cliente=` e volta ao cliente) |
| 18 | [Hub · Cadastrar lead pelo Hub (B01)](https://app.clickup.com/t/86e3ff64d) | sem dono | ✅ #151 (cadastrar lead pela B01) e #158 (consulta de crédito do lead novo) |
| 19 | [Hub · Aba Histórico do processo (C02)](https://app.clickup.com/t/86e3ff6ev) | Gabriel | ✅ #198 · a aba voltou, com `GET /hub/correspondente/processos/:id/historico` (sem migration). 32. A aba estava escondida desde a #134. Escopo decidido em `specs/2026-09-29-decisoes-da-supertask.md`, item 6: eventos do processo, das simulações, dos retornos e dos documentos da negociação dele; quem vê é o correspondente atribuído (inclusive a trilha do anterior); quando, quem e a ação pelos rótulos da auditoria, sem `dados` crus; abrir não grava evento. Precisa de leitura nova na API |
| 20 | [Hub · Filtros e buscas mortos](https://app.clickup.com/t/86e3dbq8w) | Pablo | ✅ #153 (filtros e buscas de volta e filtrando de verdade) |
| 21 | [Hub · Botões da navbar sem função definida: remover ou definir](https://app.clickup.com/t/86e3ff6qe) | sem dono | ✅ #134 (a "Nova ação" sem definição saiu; o sino e a busca ficam com a 22 e a 23) |
| 22 | [Hub · Busca global da navbar (G01)](https://app.clickup.com/t/86e3ff65f) | sem dono | ✅ #152 (busca global da navbar, recortada por papel) |
| 23 | [Hub · G02 central de notificações](https://app.clickup.com/t/86e3dbq6d) | Cauet | ✅ #227 (central de notificações e o sino da navbar) (09/10) |
| 24 | [Hub · Abas do detalhe do cliente do Dono](https://app.clickup.com/t/86e3dbq00) | Gabriel | ✅ #239 (site pronto em #121 e #122; FZBr5 no pen, na story e na régua) (12/10) |
| 25 | [Hub · Permissões do usuário (D03)](https://app.clickup.com/t/86e3ff6p6) | sem dono | ✅ #255 (trocar o papel em toda linha da D03, D03.6; o Gerente que se rebaixa sai da D03) (13/10) |
| 26 | [Hub · Redistribuir carteira pela linha da equipe (D03)](https://app.clickup.com/t/86e3ff6pj) | sem dono | ✅ #256 (passar a carteira ou os processos pela linha da D03, D03.7 e D03.8). O aviso a quem recebe ficou para a 98 (13/10) |
| 27 | [Hub · Detalhe e histórico da unidade (A10)](https://app.clickup.com/t/86e3ff6g0) | sem dono | ❌ não vai mais ser feita (08/10): a unidade sai do sistema, ver a 93 |
| 28 | [Hub · Detalhe de um evento da auditoria (A12)](https://app.clickup.com/t/86e3ff6pu) | sem dono | ✅ #257 (painel A12.1 com o detalhe do evento, sem leitura nova; o "Ver detalhe" saiu da navbar) (13/10) |
| 98 | [Hub · Avisar quem recebe a carteira ou os processos redistribuídos](https://app.clickup.com/t/86e3pen6d) | sem dono | ✅ #264 (13/10) |
| 99 | [Testes · `FollowUpDoDia` depende do relógio real](https://app.clickup.com/t/86e3ppynk) | sem dono | ✅ #261 (o cliente do teste nasce numa data fixa; a regra não mudou) (13/10) |
| 100 | Hub · Desenho e régua do diálogo "Editar contato" (task 29): nó no `dw-hub.pen`, story com `parameters.fidelity` e `bun fidelity --group` | Gabriel | ✅ (22/10): nós `bmBi8` (sem e-mail) e `72mEB` (com e-mail) no `dw-hub.pen`, story e régua no grupo `admin` |
| 101 | [Hub · Pendências da auditoria pré-uso](https://app.clickup.com/t/86e3rjewu) · [spec](superpowers/specs/2026-10-18-task-101-pendencias-da-auditoria-design.md) | Pablo | ✅ #276 (19/10), as dez subtasks |
| 102 | [Hub · Pendências da lapada 2 da auditoria](https://app.clickup.com/t/86e3rza9m) | Cauet | ✅ #298 (20/10): links do Hub, passo instável do percurso e bateria contra a API real; decisões 102.4/102.5 registradas no ClickUp |
| 105 | Hub · As levas da corretora e a aprovação obrigatória dos documentos · [spec](superpowers/specs/2026-10-19-task-105-levas-e-aprovacao-dos-documentos-design.md) | Cauet | ✅ #297 (20/10): levas por perfil, aprovação obrigatória e estado civil; dúvidas de negócio permanecem registradas no ClickUp |
| 106 | [Supertask · Ajustes do Pablo de 21/10 (app, Hub e site)](https://app.clickup.com/t/86e3uew8p) · [spec](superpowers/specs/2026-10-21-task-106-ajustes-do-pablo-design.md) | Pablo | ✅ as 13 subtasks (fechada em 23/10): #319, #320, #321, #322, #331, #332, #338 e #341 |

A ordem segue o fluxo principal. **11 a 19** são o que o corretor e o correspondente usam para
levar um cliente do cadastro à entrega; das que sobram, a 19 é a primeira, logo depois do índice da
32. **20 a 23** são a navegação comum (filtros, navbar, busca, notificações), hoje escondida na tela
até existir. **24 a 28** são telas que só o Dono vê, e ele só lê.

Com o desenho das abas do cliente na 36, `packages/site/lib/hub/pendencias.ts` ficou com cinco itens, todos com `task: null`; a 25 e a 26 tiraram o "Permissões" e o "Redistribuir" da D03, e restam três. A pendência da 24 saiu; seu FZBr5 foi desenhado e passou na régua. O que foi escondido saiu
da lista junto com o controle. Ao entregar uma pendência,
liga-se o controle e tira-se o item: o teste `pendenciasEmUso` falha se sobrar item sem uso, e agora
também se aparecer `<Busca>` sem `aoMudar`.

## Backlog — saído da supertask de 29/09

Tasks novas das decisões de 29/09, do que as PRs deixaram de fora e da infraestrutura que travou o
dia. Nenhuma trava o percurso da reunião, que passa de ponta a ponta (A1, #136).

| # | Tarefa | Quem | Depende de |
|---|---|---|---|
| 32 | [API · Índice de `evento_auditoria` por `(entidade, entidade_id, em)`](https://app.clickup.com/t/86e3g4udu) · [spec](superpowers/specs/2026-09-30-task-32-indice-evento-auditoria-design.md) | Gabriel | ✅ #161 (migration `0044`, aplicada em produção à mão em 29/09) |
| 33 | [API · Guardar qual banco analisa o processo](https://app.clickup.com/t/86e3g4uej) · [spec](superpowers/specs/2026-09-30-task-33-banco-do-processo-design.md) | sem dono | ✅ #245 (banco gravado no envio; migration 0070 com `release: hold`, falta aplicar em produção) (12/10) |
| 34 | [API · Abrir documento já carimbado pela API](https://app.clickup.com/t/86e3g4ug6) · [spec](superpowers/specs/2026-09-30-task-34-abrir-documento-carimbado-design.md) | sem dono | ✅ #249 (o PDF abre com a marca da abertura; imagem segue sem carimbo) (12/10) |
| 35 | [Hub · "Manter venda" no aviso de desistência (A01)](https://app.clickup.com/t/86e3g4uhc) · [spec](superpowers/specs/2026-09-30-task-35-manter-venda-design.md) | Gabriel | ✅ #250 (Gerente mantém a venda depois do aviso de desistência; A01, A06 e aviso ao corretor) (12/10) |
| 36 | [Pen · Atualizar o `dw-hub.pen` com o que mudou em 29/09](https://app.clickup.com/t/86e3g4um1) · [spec](superpowers/specs/2026-09-30-task-36-pen-depois-de-29-09-design.md) | Gabriel | ✅ #239 (admin 7/7, Gerente 14/14 e titular 14/14 na régua) (11/10) |
| 37 | [Hub · Régua de fidelidade dos grupos `corretor` e `correspondente`](https://app.clickup.com/t/86e3g4un2) · [spec](superpowers/specs/2026-09-30-task-37-regua-corretor-correspondente-design.md) | sem dono | ✅ #241 (corretor 32/32 e correspondente 10/10 na régua; pen e 14 PNGs atualizados) (12/10) |
| 38 | [Infra · CI do GitHub sem runner](https://app.clickup.com/t/86e3g4unv) · [spec](superpowers/specs/2026-09-30-task-38-ci-sem-runner-design.md) | sem dono | ✅ #240 (só o código: job `mudancas` liga o que a PR precisa, `concurrency` cancela o run velho; o push da `main` segue completo e a cobrança do Actions é do Gabriel) (12/10) |
| 39 | [Infra · Limite diário de deploy da Vercel](https://app.clickup.com/t/86e3g4upb) · [spec](superpowers/specs/2026-09-30-task-39-limite-de-deploy-da-vercel-design.md) | Gabriel | ✅ alavanca 3 da spec (15/10): a Vercel só publica a `main` (`git.deploymentEnabled` em `packages/site/vercel.json`). A alavanca 2 (Ignored Build Step) não serve: a Vercel conta o build cancelado no teto |
| 40 | [API · Validações que só a tela faz](https://app.clickup.com/t/86e3g50y5) · [spec](superpowers/specs/2026-09-30-task-40-validacoes-que-so-a-tela-faz-design.md) | sem dono | ✅ #229 (09/10) |
| 41 | [API · Selo "Imóvel entregue" na carteira](https://app.clickup.com/t/86e3g50yg) · [spec](superpowers/specs/2026-09-30-task-41-selo-imovel-entregue-design.md) | sem dono | ✅ #232 (09/10) |
| 42 | [Hub · Paginação das listas](https://app.clickup.com/t/86e3g50z8) · [spec](superpowers/specs/2026-09-30-task-42-paginacao-das-listas-design.md) | sem dono | ✅ #244 e #247 (contrato de página nas 4 rotas, aviso de lista cortada, botões da paginação e o desenho no pen) (12/10) |
| 43 | [Hub · Link do e-mail leva à tela certa](https://app.clickup.com/t/86e3g50zp) · [spec](superpowers/specs/2026-09-30-task-43-link-do-email-leva-a-tela-certa-design.md) | sem dono | ✅ #230 (09/10) |
| 44 | [Hub · P2 restantes do corretor](https://app.clickup.com/t/86e3g5103) · [spec](superpowers/specs/2026-09-30-task-44-p2-restantes-do-corretor-design.md) | sem dono | ✅ #238 (09/10) |
| 45 | [Produto · Aceite com documento faltando](https://app.clickup.com/t/86e3g510t) · [spec](superpowers/specs/2026-09-30-task-45-aceite-com-documento-faltando-design.md) | Gabriel | ✅ #243 (decisão A: o aceite espera a primeira leva completa; `docs/aceites-com-documento-faltando.sql` lista os antigos) (12/10) |
| 46 | [Hub · Acessibilidade dos diálogos feitos à mão e do Seletor](https://app.clickup.com/t/86e3g5119) · [spec](superpowers/specs/2026-09-30-task-46-acessibilidade-dos-dialogos-design.md) | sem dono | ✅ #236 (09/10) |
| 47 | [Hub · Navbar a 1024 px](https://app.clickup.com/t/86e3g511w) · [spec](superpowers/specs/2026-09-30-task-47-navbar-a-1024-design.md) | sem dono | ✅ #233 (09/10) |
| 48 | [Hub · Textos e mensagens que sobraram](https://app.clickup.com/t/86e3g512v) · [spec](superpowers/specs/2026-09-30-task-48-textos-que-sobraram-design.md) | sem dono | ✅ #237 (09/10) |
| 49 | [API · Log de erro sem dado pessoal fora do Router](https://app.clickup.com/t/86e3g513x) · [spec](superpowers/specs/2026-09-30-task-49-log-de-erro-no-middleware-design.md) | sem dono | ✅ #228 (09/10) |
| 50 | [Testes · Cobertura que faltou](https://app.clickup.com/t/86e3g5155) · [spec](superpowers/specs/2026-09-30-task-50-cobertura-que-faltou-design.md) | sem dono | ✅ #252 (escrita durante a releitura automática) e #259 (devolução e inconformidade no percurso); o item 3 fica com o PDF sintético (decisão de 12/10) (13/10) |
| 51 | [Hub · Dar corretor a um cliente](https://app.clickup.com/t/86e3g516e) · [spec](superpowers/specs/2026-09-30-task-51-dar-corretor-a-um-cliente-design.md) | Gabriel | ❌ não vai mais ser feita (08/10): a 63 já cobre |
| 52 | [Segurança · Emissão do token de cliente](https://app.clickup.com/t/86e3g517y) · [spec](superpowers/specs/2026-09-30-task-52-emissao-do-token-de-cliente-design.md) | Gabriel | ✅ camada 1 #254 (rotas de escrita do app fechadas por `APP_DO_CLIENTE_ABERTO`) e camada 2 #265 (limite por CPF e teto de clientes novos). O que sobrou passou para a 29 (15/10) |

Cada task de 32 a 52 tem uma spec (`superpowers/specs/2026-09-30-task-NN-*-design.md`) com como é hoje
(arquivo:linha), o que muda, o que fica fora, as perguntas para o Gabriel e o critério de pronto. As
40 a 52 saíram da seção "P2 que ficaram de fora", abaixo.

A **32** vem primeiro, porque a 19 é mais uma leitura por entidade. A **36** e a **37** fecham a
régua das telas da supertask, que nenhuma PR de 29/09 rodou (o app Pen não estava no ambiente), e
entram antes de qualquer tela nova do corretor ou do correspondente. A **33** e a **35** esperam o
Gabriel.

O que a **36** levou ao pen (11/10, aguardando integração):

- os tokens `$text-muted` mais escuro (4,5:1) e `$warn-dark`, do selo de alerta (N2, #138);
- a gaveta da navbar abaixo de 900 px e o link do PDF no celular, na B09 e na C03 (N2, #138);
- os controles sem função retirados; filtros que voltaram na 20 e Histórico da C02 que voltou na 19 preservados; busca e sino ligados no desenho mobile atual;
- "Última atividade" no lugar de "Último acesso" na A11 (decisão 8, #143);
- os textos neutros da C02 ("quem cuida do cliente é X", sem "corretora … por ela"), que as stories
  reproduzem e mudam junto (#140);
- a regra de atribuição da fase 1D na B07, na C06 e na D03 (N4, #144), e o rótulo do tempo médio
  da C06, que mede até a primeira resposta (#131);
- A10 identificada como arquivo da task 93, com Bloquear retirado das linhas não disponíveis; A09/B10 atualizadas para empreendimentos;
- o LigPx, a B08 com a aba Documentos, que hoje é a B09 embutida (#121), e os números de Documentos
  e Visitas na linha de abas (task 13);
- o FZBr5, as abas do cliente do Dono, que funcionam no site em somente leitura (#121, #122). Com ele,
  a 24 fecha.
- as telas do correspondente da task 55: "Disponibilidade" no menu (C06 destaca a área), a C01 sem o
  verde "Nova simulação", a C02 e a C05 sem o "Registrar conformidade" da navbar, e a C02 sem botão
  bloqueado no cabeçalho.
- o "Iniciar negociação" da B16 em verde cheio com texto branco, e o rótulo "Documento de identidade
  (RG, CPF ou carteira de motorista)" onde o pen escreve "RG e CPF" (task 56).
- Estado civil e primeiro imóvel na B14 e no cabeçalho do cliente (tasks 57/84), sem o consentimento de consulta retirado na 58;
- B09 com renda na lateral, anexo em modal e aviso; cinco alvos novos com stories/PNGs; menu completo do Gerente e tokens dos botões atualizados. A spec da 36 registra a validação e as divergências para a 37.

## Backlog — reunião de 29/09 (noite)

As 19 anotações da reunião, com as decisões do Gabriel da mesma noite: [spec da supertask](superpowers/specs/2026-09-29-supertask-reuniao-gerente-design.md).
A ordem das frentes (A → H) é a de entrega; cada task abre a própria spec antes do código. Todas vão
para o `Backlog` do ClickUp com prioridade `normal`.

No ClickUp, as 55–74 são subtasks da [supertask da reunião](https://app.clickup.com/t/86e3gk3t9), no
`Backlog`, cada uma com como é hoje (arquivo:linha), o que muda e o critério de pronto. A 51 está
marcada como absorvida pela 63.

| # | Frente | Tarefa | Depende de |
|---|---|---|---|
| 55 | A · ajustes rápidos | [Hub · Telas do correspondente: Disponibilidade na navbar, sem botão bloqueado, sem "Nova simulação" na visão geral, um "Registrar conformidade" só](https://app.clickup.com/t/86e3gk3vf) · [spec](superpowers/specs/2026-09-30-task-55-telas-do-correspondente-design.md) | ✅ #172 |
| 56 | A · ajustes rápidos | [Hub · "Abrir negociação" verde e rótulo do documento de identidade](https://app.clickup.com/t/86e3gk3vm) · [spec](superpowers/specs/2026-09-30-task-56-iniciar-negociacao-verde-e-identidade-design.md) | ✅ #173 |
| 57 | A · ajustes rápidos | [API · Certidões e FGTS opcionais, estado civil declarado](https://app.clickup.com/t/86e3gk3vn) · [spec](superpowers/specs/2026-09-30-task-57-certidoes-opcionais-e-estado-civil-design.md) | ✅ #174, #175 · em produção desde 30/09. — (migration 0046; a 2ª leva da renda formal fica vazia, e a trava da 03 precisa saber) |
| 58 | B · Serasa | [API · O Serasa sai do fluxo](https://app.clickup.com/t/86e3gk3vp) · [spec](superpowers/specs/2026-09-30-task-58-serasa-fora-do-fluxo-design.md) | ✅ #177 (sem migration) |
| 59 | C · Gerente | [API + Hub · Dono vira Gerente](https://app.clickup.com/t/86e3gk3vx) · [spec](superpowers/specs/2026-09-30-task-59-dono-vira-gerente-design.md) | ✅ #180 · em produção desde 30/09. — (entra com a fila de PRs vazia; migration) |
| 60 | D · lead como porta de entrada | [API · Lead para todo cliente, com origem, na fila do Gerente](https://app.clickup.com/t/86e3gk3zp) · [spec](superpowers/specs/2026-09-30-task-60-lead-para-todo-cliente-design.md) | ✅ #183 · em produção desde 30/09. 58, 59 (migration 0050; não vai à produção sem a 63: sem distribuição automática, o cliente sem corretor só sai da fila pela atribuição) |
| 61 | D · lead como porta de entrada | [Landing · Página de captura com UTM que leva ao WhatsApp](https://app.clickup.com/t/86e3gk40d) · [spec](superpowers/specs/2026-09-30-task-61-pagina-de-captura-design.md) | ✅ #186 · em produção desde 30/09. 60 (sem migration; `/contato` atrás de `CAPTURA_LIGADA`, desligada por padrão. O pré-requisito LGPD — o lead da captura ao alcance dos pedidos do titular: busca da A15.1, `PedidoDoTitular`, cópia, correção, eliminação — está cumprido pela [75](superpowers/specs/2026-09-30-task-75-vincular-lead-ao-cliente-design.md). ⚠️ A flag ainda não se liga em produção: faltam o número real do WhatsApp, a página da política de privacidade, o `CORS_ORIGINS` com a origem do site e o foco depois do 201) |
| 62 | D · lead como porta de entrada | [Hub · Triagem do lead e delegação ao correspondente](https://app.clickup.com/t/86e3gk40y) · [spec](superpowers/specs/2026-09-30-task-62-triagem-do-lead-design.md) | ✅ #187 · em produção desde 30/09. 60 (migration 0054; o vínculo lead↔cliente da captura fica para a 63) |
| 63 | E · atribuição | [API + Hub · Atribuir lead ao corretor com aceite em 5 min](https://app.clickup.com/t/86e3gk41d) · [spec](superpowers/specs/2026-09-30-task-63-atribuicao-com-aceite-design.md) | ✅ #189 · em produção desde 30/09. 60 (absorve a 51; migration 0055; o vínculo lead da captura ↔ cliente ficou para uma task nova, proposta na spec) |
| 64 | E · atribuição | [Hub · Convite de corretor com CRECI, WhatsApp e CPF](https://app.clickup.com/t/86e3gk41q) · [spec](superpowers/specs/2026-09-30-task-64-convite-com-creci-design.md) | ✅ #181, #182 (refeita na #204: o corretor informa CRECI, WhatsApp e CPF no aceite) · em produção desde 30/09. — (migration 0051; o site vai numa PR depois da API do lote no ar) |
| 65 | F · jornada | [API + Hub · Análise de crédito como etapa do processo](https://app.clickup.com/t/86e3gk467) · [spec](superpowers/specs/2026-09-30-task-65-analise-de-credito-design.md) | ✅ #185 · em produção desde 30/09. 59 (migration 0052) |
| 66 | F · jornada | [Hub · Simulação pelo corretor](https://app.clickup.com/t/86e3gk46b) · [spec](superpowers/specs/2026-09-30-task-66-simulacao-pelo-corretor-design.md) | ✅ #176 |
| 67 | F · jornada | [API + Hub · Etapas personalizadas na linha do tempo](https://app.clickup.com/t/86e3gk46z) · [spec](superpowers/specs/2026-09-30-task-67-etapas-personalizadas-design.md) | ✅ #179 · em produção desde 30/09. — (migration 0049) |
| 68 | G · financeiro | [API · Módulo financeiro e papel `FINANCEIRO`](https://app.clickup.com/t/86e3gk47g) · [spec](superpowers/specs/2026-09-30-task-68-modulo-financeiro-design.md) | ✅ #184 · em produção desde 30/09. 59 (migration 0053) |
| 69 | G · financeiro | [API + Hub · Etapas depois da conformidade](https://app.clickup.com/t/86e3gk484) · [spec](superpowers/specs/2026-09-30-task-69-etapas-depois-da-conformidade-design.md) | ✅ #190 · em produção desde 30/09. 68 (sem migration; o PDF da nota fica para depois) |
| 70 | G · financeiro | [API + Hub · VGV e comissão](https://app.clickup.com/t/86e3gk4c7) · [spec](superpowers/specs/2026-09-30-task-70-vgv-e-comissao-design.md) | ✅ #188 · em produção desde 30/09. 68 (migration 0057). Fica para depois: o `ObterFinanceiro` expor `negociacao.comissao` para a nota vir preenchida (specs da 69 e da 70) |
| 71 | H · acompanhamento | [API + Hub · Follow-up mensal](https://app.clickup.com/t/86e3gk4c9) · [spec](superpowers/specs/2026-09-30-task-71-follow-up-mensal-design.md) | ✅ #191 · em produção desde 30/09. 60, 65 (migration 0058; o corretor do follow-up é o de origem, senão o responsável, calculado na leitura — com a 63, `lead.responsavel_id` entra como terceira opção se preciso) |
| 72 | H · acompanhamento | [Hub · Filtros e etiquetas da fila do Gerente](https://app.clickup.com/t/86e3gk4cb) · [spec](superpowers/specs/2026-09-30-task-72-filtros-da-fila-do-gerente-design.md) | ✅ #192 · em produção desde 30/09. 62, 63, 65 (sem migration) |
| 73 | H · acompanhamento | [API + Hub · Metas e desempenho dos corretores](https://app.clickup.com/t/86e3gk4ck) · [spec](superpowers/specs/2026-09-30-task-73-metas-e-desempenho-design.md) | ✅ #193 · em produção desde 30/09. 70 (migration 0061: a meta; migration 0062, na #197: o `negociacao.vendedor_id`, o vendedor congelado na assinatura — a venda de quem sai fica com ele). Fica para depois: a meta na B01 do corretor |
| 74 | H · acompanhamento | [API + Hub · Fotos do empreendimento no Storage](https://app.clickup.com/t/86e3gk4ct) · [spec](superpowers/specs/2026-09-30-task-74-fotos-no-storage-design.md) | ✅ #178 · em produção desde 30/09. — (migration 0047: bucket público `empreendimentos`) |
| 75 | D · lead como porta de entrada | API + Hub · Vincular o lead da captura ao cliente (sem card no ClickUp ainda) · [spec](superpowers/specs/2026-09-30-task-75-vincular-lead-ao-cliente-design.md) | ✅ #194 · em produção desde 30/09. 60, 62, 63 (migration 0060; é o pré-requisito LGPD da 61: o lead da captura nos fluxos do titular) |
| 76 | H · acompanhamento | [Hub · Filtros e selos que faltaram na fila do Gerente](https://app.clickup.com/t/86e3gxvhx) | ✅ #197 · em produção desde 30/09. 72 (sem migration; sem a régua de fidelidade: o selo do envio vivo e os filtros novos ficam fora do pen até a task 36). O filtro de crédito lê o resultado da última análise (`credito_resultado`), não a etiqueta da carteira: o lead em recuperação não tem negociação viva |

## Reunião de 08/10

Mudanças pedidas na reunião de 08/10/2026. Todas na `Sprint Atual` do ClickUp, prioridade `high`.

**Ordem de entrega:** 86 → 94 → 90 → 95 → 87 → 84 → 85 → 88 → 96 → 89 → 92 → 91 → 93. Primeiro as correções só de
tela, depois as que mudam o fluxo, e a 93 por último porque tira a unidade de quase toda a API. A ordem também está
num comentário de cada task no ClickUp.

| # | Tarefa | Observação |
|---|---|---|
| 84 | [API + Hub · Pergunta "É o seu primeiro imóvel?" no cadastro do cliente](https://app.clickup.com/t/86e3n5z7h) | ✅ #216 · Obrigatória, no Hub (A14) e no app. Só registra e mostra; não muda regra nenhuma. Migration |
| 85 | [API + Hub · Cliente sem triagem não trava: vê os imóveis e registra interesse](https://app.clickup.com/t/86e3n5z8a) | ✅ #217 · A negociação continua esperando o crédito. Sai o texto de "em análise" |
| 86 | [Hub · Botão "Aprovar documento" duplicado na C03](https://app.clickup.com/t/86e3n5z9b) | ✅ #212 · Sai o da navbar; fica o do painel Decisão |
| 87 | [API + Hub · "Cadastrar nova simulação" some depois da aprovação; entra "Refazer simulação" escondido](https://app.clickup.com/t/86e3n5zar) | ✅ #215 · A volta à simulação fica num botão "Refazer simulação" escondido na C02 (menu de mais ações), que pede um motivo e exige novo aceite |
| 88 | [API + Hub · Corretor registra o formulário assinado e sobe o PDF](https://app.clickup.com/t/86e3n5zbe) | ✅ #219 · Hoje só o correspondente registra (#206) |
| 89 | [API + Hub · Documento personalizado: pedir ou anexar um documento fora da lista](https://app.clickup.com/t/86e3n5zc3) | ✅ #222 · Corretor ou correspondente, com nome e descrição. Migration |
| 90 | [Hub · Painel de financiamento da negociação do corretor esticado](https://app.clickup.com/t/86e3n5zcv) | ✅ #214 · B08/B16 |
| 91 | [Hub · Responsivo: listas viram cards no celular](https://app.clickup.com/t/86e3n5zdt) | ✅ #224 · Sem rolagem para o lado. Desenhar o card no pen antes |
| 92 | [API + Hub · WhatsApp à vista em todas as telas e para todos os papéis](https://app.clickup.com/t/86e3n5zfj) | ✅ #221 · Todos os papéis informam no aceite; quem já tem conta, no perfil sem obrigar; ícone oficial. Migration |
| 93 | [API + Hub · Sem unidade: o cliente escolhe só a preferência de andar](https://app.clickup.com/t/86e3n5zh0) | ✅ #223 (API), #225 (telas) · Térreo, intermediário ou último. Valor do empreendimento; o cadastro de unidade sai. Absorve a 27. Migration |
| 94 | [Hub · Novos nomes da triagem: Nada consta, Com restrição, Pendente](https://app.clickup.com/t/86e3n5znw) | ✅ #213 · Nome limpo → Nada consta, Nome sujo → Com restrição, Nome limpável → Pendente. Só o texto; o enum fica |
| 95 | [Hub · Ordenar a lista de leads pelos mais recentes](https://app.clickup.com/t/86e3n5zp2) | ✅ #218 · Na A02 do Gerente, com a escolha na URL |
| 96 | [API + Hub · Print e descrição opcionais no resultado da análise de crédito](https://app.clickup.com/t/86e3n5zux) | ✅ #220 · O correspondente anexa um print e escreve uma descrição, inclusive quando aprova. Opcional. Migration |
| 97 | [API + Hub · Cancelar um pedido de documento personalizado](https://app.clickup.com/t/86e3nutbu) | ✅ #226 · Quem pediu cancela o pedido feito por engano enquanto ninguém anexou; some das pendências da B09, da C02 e da fila do corretor, com evento na trilha |

## Backlog — app do cliente

| # | Tarefa | Quem |
|---|---|---|
| 29 | [App · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903) · herda da 52 a camada 3 (código no contato antes do token) e o cliente sem verificação fora da carteira (pergunta 3 da spec) | Gabriel · ✅ fechada (20/10) · **frente 1 (API) entregue, #269 (16/10)**: `POST /clientes/identificacao` agora responde 202 sem token e o token só sai em `/clientes/identificacao/codigo`, com o código de 6 dígitos enviado ao e-mail (também `/contato`, `/reenviar` e `/clientes/sessao/renovar`); refresh de 30 dias; cliente do app fica sem corretor até verificar; troca de e-mail revoga as sessões; Hub ganhou "Editar contato" (`PATCH /clientes/:id/contato`). Migration `0072`, só aditiva. As rotas seguem atrás de `APP_DO_CLIENTE_ABERTO=false` até o app existir. O "Editar contato" também atualiza o telefone na cópia do lead e recusa o telefone que já está em outro lead; o refresh repetido em até 30 s ganha um par novo sem derrubar as sessões. O desenho do diálogo foi para a task 100. **Frente 2 entregue, #270 (16/10):** a entrada do app pede 2 contracheques (formal e as duas rendas) e nada do informal, pela régua da primeira leva. **Frente 3 entregue (19/10)** (spec e plano na #271; feita por um pipeline de cinco agentes): **A** (#272) aceite dos termos na identificação e no cliente, migration `0074`, jornada que nasce na verificação do código e página `/termos` no site; **B** (#273) as telas novas da entrada (e-mail, código, fale com a DW), as variantes de aviso e de erro e os ajustes das telas 03, 04, 05, 06, 07, 13, 16 e 17 no `dw-aprova-e-hub.pen`, desenho aprovado pelo Gabriel; **C** (#274) esqueleto do `packages/app` (Vite, React, TanStack, sessão com uma renovação por vez, cliente da API, guarda pela jornada, Storybook, régua, Capacitor, `vercel.json`); **D** (#285) a entrada da abertura ao código, com o corretor do link, na régua (`app-entrada` 10/10) e com e2e contra a API; **E** (#284) análise, resultado, explorar com o aviso da identidade, detalhe e registro de interesse (`app-explorar` 8/8), com o e2e do explorar na #287; **#283** o caminho manual da migration em produção enquanto o Actions está parado; **F** o passo a passo do APK de teste (`packages/app/README.md`; sem Android SDK nesta máquina, o APK é gerado pelo Gabriel) e este registro. O app está publicado em `https://dw-aprova-app.vercel.app` (só a `main`). **Fica de fora da frente 3:** face e identidade, pré-aprovação, renda e documentos no app, sair da conta, Minha compra, Notificações e as lojas. **Para abrir o app aos clientes falta só ligar `APP_DO_CLIENTE_ABERTO=true` no Render**, decisão do Gabriel: os termos (versão `2026-10`) foram lidos e aprovados pela DW em 19/10, e o `CORS_ORIGINS` já tem `https://dw-aprova-app.vercel.app` e `https://localhost` (o Android), postos pelo Gabriel em 19/10. A prova de vida ficou para a frente 4. **Frente 4 (identidade pela Didit, pré-aprovação e conta) no código em 20/10** (spec e plano na #290; pipeline de agentes): **A** (#294) o desenho das telas do app e do bloco do Hub, aprovado pelo Gabriel, e o ajuste da 05D e da 04A (#306); **B** (#292) a identidade na API atrás da porta (Mock e `NaoConfigurada`), `POST`/`GET /identidade/sessao`, o aviso `POST /webhooks/didit`, a decisão na jornada e o `RG_CPF` em PDF, migration `0075_prova_de_vida`; **C** (#299) a pré-aprovação na API (renda, comprovante, análise, conta sem senha, as rotas `/pre-aprovacoes` do Hub, a conferência do corretor e a trava da negociação), migration `0076_conferido_pelo_corretor`; **D** (#300) o adaptador da Didit e a rotina diária que confere e apaga a sessão e o User na Didit; **E** (#301) a identidade no app (04A, espera, 04G, 04H, o modal da Didit, a câmera no APK e a faixa do explorar); **F1** (#293) o envio de arquivo do app; **F2** (#314) a renda, os documentos, a análise e a conta no app; **G** (#312) o bloco "Pré-aprovação do app" no Hub e a fila; **H** (#313) os termos `2026-11` (biometria e Didit) no site e na API, com a entrada aceitando ainda a `2026-10` para o app instalado antes (P17), texto liberado pelo Gabriel em 20/10, e o passo a passo de ligar em `docs/identidade-didit.md`. As migrations `0075` e `0076` estão em produção. **A 29 está fechada (20/10)**: F2, G e H na `main`. **Para ligar, falta só o que é do Gabriel** (`docs/identidade-didit.md`): a conta e o workflow na Didit com `front_image` e `back_image` liberados, a retenção de 1 mês e o webhook; `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` e `DIDIT_WEBHOOK_SECRET` no Render; `APP_DO_CLIENTE_ABERTO=true`; gerar o APK com a câmera e testar de ponta a ponta. **Trocada em 17/11 pela identidade no celular** (a Didit é paga; a Human confere no aparelho): o passo a passo de ligar agora é `docs/identidade-no-celular.md` |
| 30 | [Infra · Firebase e push no celular](https://app.clickup.com/t/86e3dq508) · [spec web](superpowers/specs/2026-10-21-task-30-aviso-de-visita-na-web-design.md) | Gabriel · ✅ #318 (21/10) · **21/10:** Firebase `dwaprova` criado, `FCM_SERVICE_ACCOUNT` no Render e APK com `VITE_PUSH=true` gerado (falta testar no celular). Na branch `feat/task-30-aviso-web`: push também no navegador (plugin web, service worker, CSP) e e-mail para quem não recebeu push, atrás de `LEMBRETE_POR_EMAIL=true`, sem botão. Para ligar (Gabriel): `VITE_PUSH=true` e as `VITE_FIREBASE_*` na Vercel; `LEMBRETE_POR_EMAIL=true` no Render. Passo a passo em `packages/app/README.md`, "Push de visita" |
| 107 | [App · Push de visita no iPhone (App Store)](https://app.clickup.com/t/86e3uggvg) | Gabriel · ✅ fechada no ClickUp em 23/11, com o app na App Store |
| 108 | [App do cliente · Botões chapados `#157a45` e "Continuar" no consentimento](https://app.clickup.com/t/86e3upprd) | Gabriel | ✅ #323 (22/10) |
| 109 | [App do cliente · Identidade visual nova (base das 110 a 117)](https://app.clickup.com/t/86e3uppre) | Gabriel | ✅ #325 (22/10) |
| 110 | [App do cliente · Ícones novos](https://app.clickup.com/t/86e3upprf) | Gabriel | ✅ #326 (22/10) |
| 111 | [App do cliente · Animação de navegação entre telas](https://app.clickup.com/t/86e3upprg) | Cauet | ✅ #327 (22/10) |
| 112 | [App do cliente · Sino de notificações no Explorar](https://app.clickup.com/t/86e3upprh) | Cauet | ✅ #340 (23/10) |
| 113 | [App do cliente · Três pontinhos do início funcionais](https://app.clickup.com/t/86e3upprj) | Cauet | ✅ #324 (22/10) |
| 114 | [App do cliente · Saudação com nome e frase digitada](https://app.clickup.com/t/86e3upprm) | Cauet | ✅ #333 (22/10) |
| 115 | [App do cliente · Ícone do assistente no detalhe do imóvel](https://app.clickup.com/t/86e3upprn) | Gabriel | ✅ #330 (22/10) |
| 116 | [App do cliente · Meu perfil](https://app.clickup.com/t/86e3upprp) | Gabriel | ✅ #328 (22/10) |
| 117 | [App do cliente · Minha compra](https://app.clickup.com/t/86e3upprw) | Cauet | ✅ #334 (22/10) |
| 31 | [App · Catálogo, interesse, acompanhamento e push](https://app.clickup.com/t/86e34a90r) | Gabriel · ✅ entregue em 20/10: leituras do app e o "Sair" na API (#289), Meus documentos na API (#291) e as corridas dela (#296), o desenho (#295), Minha compra, Perfil e "Sair" no app (#302), Meus documentos no app (#303), o push de visita atrás da flag (#304) e a compra entregue que voltou a aparecer (#305). Ficou fora: a aba Notificações, push além da visita, a preferência de aviso na API, web push e iOS, documento personalizado pelo app e a validade do comprovante. Para ligar o push, ver a 30 |

`packages/app` existe desde a #274 (16/10); como rodar está em `packages/app/README.md`. A 29 desceu da Sprint Atual pelo critério acima. A API do catálogo
já responde ao token de cliente só com o publicado (#141, #143).

### Incidente de 19/10: a `0074` não estava em produção

A #272 (aceite dos termos) entrou na `main` em 16/10 com a migration `0074` ainda fora do banco de produção. O Render
publica a `main` sozinho a cada merge (o serviço real, `dw-aprova-z2lo`, tem o auto-deploy ligado, ao contrário do que
diz o `render.yaml`) e não aplica migration. Em 19/10 a API em produção estava em `5a382680` com 72 migrations: ela lia
as colunas `termos_versao` e `termos_aceitos_em`, que só existem depois da `0074`. O Drizzle só inclui todas as colunas
do schema quando a leitura não escolhe colunas (`select().from(cliente)`, como o `DrizzleClienteRepository` faz para
a linha inteira): essas leituras, e a do desafio de identificação, falham com 500 enquanto a coluna não existir. Quem
escolhe colunas (como o `travar`, que só lê o `id`) não é afetado. Isso é o que o código diz; o estrago em produção
não foi medido. A `0074` só acrescenta quatro colunas
anuláveis. **Resolvido em 19/10:** a migration foi aplicada em produção, e `GET /version` passou de 72 para 73 migrations,
com o commit `33cf49f6` no ar.

**Regra nova: migration que só acrescenta entra em produção antes do merge.** Com o Render publicando a `main` sozinho
e o Actions parado por cobrança, a PR com uma migration que só acrescenta (`CREATE`, `ADD COLUMN` anulável, como a
`0074`) só é mesclada depois de a migration estar aplicada em produção e de `GET /version` mostrar o número novo. A
ordem é segura porque a API anterior continua funcionando com o banco novo (`docs/release-pipeline.md`). Enquanto o
Actions estiver parado, o caminho é o da `0073`: `drizzle-kit migrate` no pooler, feito pelo Gabriel ou com o ok dele.
Quem mescla confere o `/version` antes. Migration que apaga, renomeia, muda tipo ou cria constraint que a API anterior
viola **não** segue esta regra: ela é a que o `release-pipeline` retém (`approve_hold`), e o código que deixa de usar
a coluna vai antes dela. O `CLAUDE.md` ainda diz "nunca aplique migration em produção à mão" e "auto-deploy desligado";
a correção está proposta na #282. Os merges com migration ficaram suspensos até a `0074` entrar.

## P2 que ficaram de fora em 29/09

Achados que as PRs da supertask registraram em "Fora desta PR" e ainda valem. Em 30/09 viraram as
tasks **40 a 52** (tabela acima, cada uma com spec). Ficam sem task própria: o CSS do sino sem uso
(#134), que vai junto na próxima PR de tela; a spec de 23/09 dos pedidos do titular, que vai junto da
33; e o percurso num celular de verdade (#138), que é o teste do P.O. em 30/09.

| Origem | O que é |
|---|---|
| #129 | A API aceita `enviadoEm` no futuro no envio ao banco; só a tela barra |
| #130 | Depois da entrega, o selo do cliente na A03/B16 segue "Contrato assinado": a leitura `CARTEIRA` junta as duas etapas |
| #131 | Listas cortadas em 50 sem aviso (fila, clientes, auditoria): pedem um contrato de paginação |
| #131 | O leitor da simulação com pergunta na página 2 só foi testado com PDF sintético, não com um real |
| #132 | O login não guarda o destino: quem clica no e-mail sem sessão cai em `/dwhub` depois de entrar |
| #132 | O corretor avisado do resultado da conformidade vai para `/dwhub`: a notificação não guarda a negociação |
| #133, anexo B | Os demais P2 do A4: aviso de desistência sem confirmação e reenviável, encerrar lead sem tela, HEIC/JFIF sem aviso e upload sem progresso, aba "ainda não tem negociação" para cliente com negociação cancelada, aceite com documento faltando (decisão de produto) |
| #134 | Regras de CSS do sino sem uso no `catalogo.css` |
| #135 | Escrita durante uma releitura automática coberta só por teste unitário, sem e2e |
| #136 | Devolução de documento e inconformidade seguida de correção fora do E2E do percurso |
| #137 | Ações de escrita fora do `useAcao` (Equipe, Documentos, simulação) mostram texto genérico no 403 |
| #137 | `App.onError` ainda faz `console.error` cru para falha de middleware, sem o filtro de dado pessoal do Router |
| #137 | O limite de 72 da senha do convite conta caracteres, e o bcrypt conta bytes |
| #138 | A navbar do Dono ainda vaza a 1024 px |
| #138 | O `Seletor` não fecha com Esc; seis diálogos feitos à mão usam o id fixo do título |
| #138 | O percurso num celular de verdade não foi registrado |
| #140 | Na linha "Em análise" da C02, a data aparece repetida |
| #140 | Com o correspondente inativo, o aviso vai aos Donos, mas a B09 diz "O correspondente foi avisado" |
| #141 | Risco aceito: o token de cliente sai para qualquer CPF válido, e o catálogo publicado, com preço, pode ser raspado |
| 101, D2 | Risco aceito: a visita viva fica órfã quando o interesse encerra (pelo corretor ou pelo `IniciarNegociacao`), e o cliente segue recebendo lembrete. Se um dia travar, a checagem vai no usecase, nunca na entidade |
| #142 | Diálogos que não usam o `Dialogo` seguem sem gestão de foco |
| 101-A | A B05 decide entre "Registrar desfecho" e "Cancelar" pelo relógio do aparelho: adiantado, o desfecho aparece antes da hora e a API recusa. Pede `agora` na leitura `/hub/corretor/interesses` (como o `agoraPeloServidor` da #189), que é mudança de API |
| 101-E | Pedido do titular: a correção de dados (A16) e o `canal` da resposta e da recusa caem em `ENTRADA_INVALIDA` sem texto próprio (o 400 ali é de formato ou de lista fechada, não de limite). Pede validação de formato no `CorrecaoDeDados` e textos por campo |
| 101-A | O `DialogoDeCancelarPedido` liga o `disabled` nativo do primário enquanto envia (#134): o foco cai no `body` ao confirmar pelo teclado. Os dois diálogos novos da B05 já não fazem isso |
| 101-A | O "Atender" da B05 (`mensagemDoAtendimento`, pelo `useAcao`) e os mapas de follow-up, Gerente e triagem dizem "A lista foi atualizada" depois de um `recarregar()` que esconde a falha (#226). A B07 e o resto da B05 já usam o `recarregarComResultado` |
| #144 | A spec de 23/09 dos pedidos do titular ainda cita a resposta fixa com o banco; a decisão 12 a substitui |
| decisão 2 | O Dono não tem ação de "dar corretor a este cliente" (só a transferência da carteira inteira); entra se o "fale com o Dono" virar rotina |

## Entregue em 29/09 — supertask da reunião

A supertask levou o percurso da reunião (corretor e correspondente, do cadastro à entrega do imóvel)
a passar de ponta a ponta contra a API real: **15/15** no E2E do A1. Fecharam a **11** (#129), a
**12** (#130), a **15** e a **16** (#134) e a **21** (#134).

| PR | Frente | O que é |
|---|---|---|
| #126 | — | Duas regressões do cache da #111 (itens 16 e 17 do anexo B) |
| #127, #135 | N5 | As telas compartilhadas releem sozinhas a cada 30 s e no foco, sem acender a barra do topo |
| #128 | N1 | O Hub troca de tela sem recarregar a página |
| #129 | A2 | Envio ao banco num diálogo, sem `window.prompt` (task 11) |
| #130 | A3 | Entrega do imóvel na B08 e na B16 (task 12) |
| #131 | A5 | Varredura do correspondente: conformidade com correção aberta recusada, aviso do "Corrigido", PDF de 2 páginas |
| #132 | N4 | Textos P0: nome de quem aprovou, link dos e-mails, auditoria sem enum cru |
| #133 | A4 | Varredura do corretor: P0 2 a 5 e P1 19 a 33 |
| #134 | A6 | Nada no percurso leva ao "ainda não implementado": nova simulação e iniciar negociação implementadas, o resto escondido |
| #136 | A1 | E2E do percurso da reunião contra a API real |
| #137 | N3 | Erros, vazio e sessão: 5xx no log, sessão expirada, sem permissão, tabela vazia |
| #138 | N2 | O Hub no celular e em telas estreitas |
| #139 | A9 | Landing: heros centrados, carrossel de empreendimentos e troca de página deslizante |
| #140 | — | Achados do E2E do percurso (contracheque na C02, renda em reais, fila da C01, textos) |
| #141 | N6 | Telas do Dono: bloquear em diálogo, valor digitado, auditoria da unidade, app lê o estoque publicado, desativar com destino |
| #142 | A7 | Carregamento com a forma de cada tela, uma releitura só por escrita e quadro único do Hub |
| #143 | — | Decisões pendentes da supertask e as correções que cabiam sem migration |
| #144 | N4 | Textos 48 a 56 e resposta ao titular pedindo o nome do banco |
| #145 | A8 | Animações do Hub, pela seção A8 da spec, respeitando `prefers-reduced-motion` |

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
| #116 | Simulação: só PDF e valores de base obrigatórios, sem proponentes (a migration `0043` está aplicada em produção desde 28/09) |
| #117 | Aba Financiamento do cliente mostra a simulação; o próximo passo avisa que ela chegou |

## Fechadas na revisão de 28/09

Nenhuma task foi apagada: as quatro que pareciam velhas já estavam entregues na `main`, então
foram para `Concluídos` com um comentário dizendo onde.

| Tarefa | Onde está |
|---|---|
| [API · Consulta de crédito](https://app.clickup.com/t/86e3cu3de) | PRs #65 e #75. O Serasa fica desligado até existir credencial — pendência comercial |
| [API · Varredura de `ENVIANDO` órfão](https://app.clickup.com/t/86e3cn6w3) | `rotina/usecases/RecolherAnexoAbandonado.ts` |
| [Infra · Supabase local lento (Realtime)](https://app.clickup.com/t/86e3cn6we) | PR #59 |
| [Pen · Limpeza da fase 3 do Hub sem admin](https://app.clickup.com/t/86e3eeqt7) | PR #87 |

## Fixes — 01/10/2026

| # | Área | Tarefa | ClickUp |
|---|---|---|---|
| 77 | Hub · Convite de equipe | Dono fornece email, sistema gera link copiável, envia por email, convidado se cadastra | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #201, #204 e `521846ff` (link copiável, 08/10) |
| 78 | Hub · Tela de financiamentos | Bloqueada para Dono, visível para Gerente na visualização de imóveis | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #201 |
| 79 | Hub · Tela de leads (layout) | Compactar, remover CPF, triagem perto do nome, leads sem triagem destacados | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #201, #202 |
| 80 | Hub · Tela de leads (ações) | Botões em coluna, Enviar mais preciso/visível, Triar/Delegar mais visíveis | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #202 |
| 81 | Hub · Tela de leads (seleção) | Checkbox nas linhas, botões Delegar/Enviar lado esquerdo da search bar (bulk), Delegar some após triagem | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #201 |
| 82 | Hub · Tela de leads (filtros) | Remover filtro de Corretores | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #201 |
| 83 | API/Hub · Permissões | Gerente pode adicionar documentos | [86e3hqawj](https://app.clickup.com/t/86e3hqawj) · ✅ #201 |

Task de rastreamento: [Fixes: Alterações de UX/funcionalidade (8 itens)](https://app.clickup.com/t/86e3hqawj) no Backlog.

## Backlog — ajustes do Hub (10/11/2026)

Pedido do Gabriel no dia 10/11. As tasks 120 a 129 estão no ClickUp, na `Sprint Atual`, com prioridade `normal`. A 129 não é desse pedido: entrou em 02/12.

| # | Tarefa | Detalhe | Status |
|---|---|---|---|
| 120 | [Hub · Navbar: clicar em Leads rola a página para baixo](https://app.clickup.com/t/1dfutbf0hn4) | Corrigir só a rolagem. Leads continua na mesma página. | ✅ funciona na tela (10/11), sem PR |
| 121 | [API · Leads e clientes paginados (10 por página)](https://app.clickup.com/t/1dfutbf0hn5) | Paginação no servidor: a API manda uma página, com o total. Vale para corretor, gerente e dono, cada um no seu escopo. | ✅ #381 (12/11) e #385 (13/11) |
| 122 | [Hub · Páginas de Leads e de Clientes com 10 por página](https://app.clickup.com/t/1dfutbf0hn6) | Depende de 121. Quem vê: corretor, gerente e dono. | ✅ #382 (12/11) e #384 (13/11) |
| 123 | [Hub · Empreendimentos em grid horizontal](https://app.clickup.com/t/1dfutbf0hn7) | 4 colunas no desktop e 2 no celular (no lugar da lista vertical). | ✅ #377 (10/11, mesclada) |
| 124 | [Hub · Meu perfil](https://app.clickup.com/t/1dfutbf0hn8) | Layout, informação que falta e edição. | ✅ #386, #387 (16/11) e #388 (17/11) |
| 125 | [Hub · Auditoria: filtros, visual e tabela](https://app.clickup.com/t/1dfutbf0hn9) | Filtros ruins, visual genérico e tabela sem hierarquia. | em andamento, Pablo · [spec](superpowers/specs/2026-12-02-task-125-filtros-visual-e-tabela-design.md) e três planos na `main` (#404, 02/12); o código vem em três PRs (A, B+C, D) · D-3, D-7 e D-15 esperam o P.O. |
| 126 | [Hub · Tela de carregamento com anel girando](https://app.clickup.com/t/1dfutbf0hna) | Um anel ou arco girando em volta da logo, no desktop e no celular. | ✅ já na `main`: órbita e selo animados em `SplashDoHub.tsx` (#311, 21/10; a splash de entrada é da #108). Não é da #372 |
| 127 | [Hub · Selecionar (lote) ao lado da busca no celular](https://app.clickup.com/t/1dfutbf0hnb) | Só o ícone, na mesma linha da busca, em Leads, Clientes e demais listas. Hoje é texto e fica em linha separada (`gerente/Leads.tsx`, o botão "Selecionar"). | ✅ #376 (10/11, mesclada) |
| 128 | [Hub · Filtros à direita dos indicadores e cards quadrados (desktop)](https://app.clickup.com/t/1dfutbf0hnc) | Leads do gerente. | ✅ #372 (10/11, mesclada) · a conferir |
| 129 | [Landing · Logos novas da DW (horizontal e vertical)](https://app.clickup.com/t/1dfutbf2c5u) | IMÓVEIS e APROVA, para fundo escuro e claro, no site, nos e-mails e na abertura do app. Os ícones e a tela de carregamento do app vieram numa segunda PR (`design/marca/icones.py`); nas lojas, aparecem na próxima versão. | ✅ #405 (02/12); ícones #407 |

## Abertas no ClickUp, sem número (02/12/2026)

| Tarefa | Situação |
|---|---|
| [Aprova: teste na Play, publicação e troca do link do APK](https://app.clickup.com/t/1dfutbf1bww) | ✅ no ar na Google Play (04/12), com o botão no lugar do APK no site. O download direto não volta (decisão do Gabriel, 02/12; a [task do APK](https://app.clickup.com/t/1dfutbf1bxv) foi fechada) |
| [Hub: casca Capacitor e publicação na Play](https://app.clickup.com/t/1dfutbf1bwx) | em análise no Google |
| [LP: conferir os links de instalação e o botão da Play](https://app.clickup.com/t/1dfutbf1bwy) | os três links no site (Play, App Store e versão web); falta testar a instalação em aparelho |
| [Bot Duda: atendimento no Instagram (fase 1)](https://app.clickup.com/t/1dfutbf26x8) | pendente, com a spec por aprovar |
| [LP · Melhorar a home e o /seu-apartamento](https://app.clickup.com/t/1dfutbf3m92) | em revisão: #431, Pablo (14/12) · o app na primeira tela das duas páginas e as lojas sem cadastro na campanha · [spec](superpowers/specs/2026-12-14-lp-home-e-campanha-pelo-app-design.md) |

## Descrições que envelheceram

As tasks 01, 04, 05, 20 e 24 foram escritas em 23/09, antes do Hub sem admin. Os caminhos
`admin/` viraram `dono/` e `ADMIN_GERAL` virou `DONO`. Cada uma ganhou um comentário no ClickUp
com o que mudou; **ler o comentário antes da descrição**. O principal:

- **01:** o processo já morre com a negociação cancelada (etapa `DESISTENCIA`, fase 1A). O resto segue aberto.
- **05:** o "Novo cliente" do corretor já está ligado (fase 1C).
- **04:** conferir o avanço de etapa do corretor contra a fase 1D antes de fazer.
- **20:** desde a #134 os filtros e as buscas sem função não aparecem; quem pegar a task os traz de volta funcionando.
