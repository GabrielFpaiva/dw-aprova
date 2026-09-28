# Backlog — ordem de entrega

Revisado em **28/09/2026**, cruzando cada task aberta do ClickUp com a `main` em `dc73bf3`
(PR #90). O número na frente do nome da task no ClickUp é a posição nesta lista.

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
   e `Infra`. Exemplo: `15 · Hub · Paginação da lista de clientes`.
2. **Posição:** escolher o grupo pela pergunta *"sem isto, a DW consegue operar o Hub com dado real?"*
   - não consegue, e mexe no modelo ou no banco → junto das 01–03;
   - não consegue, e é tela ou bug que trava o uso → junto das 04–06;
   - consegue, mas incomoda → junto das 08–11;
   - é do app do cliente ou do push → junto das 12–14.
3. **Número:** se cair no fim, pega o próximo livre. Se cair no meio, renumerar as de baixo no
   ClickUp **e** nesta página, no mesmo momento, para os dois não divergirem.
4. **Lista:** até o grupo das 04–06, vai para a `Sprint Atual`; do resto, para o `Backlog`.
   Prioridade `high` na Sprint Atual e `normal` no Backlog; `urgent` só para o que já está
   errado em produção.
5. **Descrição:** caminhos `dono/`, papel `DONO`. Não existe mais `admin/` nem `ADMIN_GERAL`.
   Se depender de outra task, dizer qual na descrição e na coluna "Depende de" desta página.

## Sprint Atual — o que trava a operação

| # | Tarefa | Quem | Depende de |
|---|---|---|---|
| 01 | [API · Conformidade e inconformidade](https://app.clickup.com/t/86e3de9g5) | Pablo | — |
| 02 | [API · Documentos em duas levas](https://app.clickup.com/t/86e3cunh8) | Gabriel | — (anda junto da 01) |
| 03 | [API · Etapa pós-simulação (`AGUARDANDO_ASSINATURA`)](https://app.clickup.com/t/86e3cunjb) | Cauet | 01 e 02 |
| 04 | [Hub · Bugs de navegação](https://app.clickup.com/t/86e3dbptv) | Pablo | — |
| 05 | [Hub · Ligar botões e tirar "Caixa" dos textos](https://app.clickup.com/t/86e3dbpx7) | Cauet | — (em progresso) |
| 06 | [Hub · Telas de empreendimento e unidade](https://app.clickup.com/t/86e3dbq47) | Pablo | — (a API já existe) |
| 07 | [Landing · Tirar os dados de demonstração](https://app.clickup.com/t/86e3dgpc9) | sem dono | dados da DW (CRECI, telefone, empreendimentos) |

- **01 → 03** é a trilha crítica: as três mexem no `ProcessoCaixa` e no enum de etapas, e a 03
  só fecha com a conformidade e a segunda leva prontas. Uma migration só para 01 e 03, se der.
- **04, 05 e 06** são front e correm em paralelo à trilha da API.
- **04** é a que mais bloqueia o corretor no dia a dia: o "Ver detalhes" do imóvel o manda para
  uma tela só do Dono.
- **06**: sem essas telas o estoque real só entra por SQL.
- **07** não é código; é cobrar a DW. É `urgent` porque a landing está no ar com CRECI falso.

## Backlog — acabamento do Hub

| # | Tarefa | Quem |
|---|---|---|
| 08 | [Hub · Formulário de envio externo (tirar o `window.prompt`)](https://app.clickup.com/t/86e3de9px) | Gabriel |
| 09 | [Hub · Abas do detalhe do cliente do Dono](https://app.clickup.com/t/86e3dbq00) | Gabriel |
| 10 | [Hub · Filtros e buscas mortos](https://app.clickup.com/t/86e3dbq8w) | Pablo |
| 11 | [Hub · G02 central de notificações](https://app.clickup.com/t/86e3dbq6d) | Cauet |

A 08 é a primeira porque o `window.prompt` fica na tela do correspondente, no fluxo principal.
A 09 desceu da Sprint Atual: é tela do Dono, que só lê.

## Backlog — app do cliente

| # | Tarefa | Quem |
|---|---|---|
| 12 | [App · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903) | Gabriel |
| 13 | [Infra · Firebase e push no celular](https://app.clickup.com/t/86e3dq508) | Gabriel |
| 14 | [App · Catálogo, interesse, acompanhamento e push](https://app.clickup.com/t/86e34a90r) | Gabriel |

`packages/app` ainda não existe. A 12 desceu da Sprint Atual pelo critério acima.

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

As tasks 01, 04, 05, 09 e 10 foram escritas em 23/09, antes do Hub sem admin. Os caminhos
`admin/` viraram `dono/` e `ADMIN_GERAL` virou `DONO`. Cada uma ganhou um comentário no ClickUp
com o que mudou; **ler o comentário antes da descrição**. O principal:

- **01:** o processo já morre com a negociação cancelada (etapa `DESISTENCIA`, fase 1A). O resto segue aberto.
- **05:** o "Novo cliente" do corretor já está ligado (fase 1C).
- **04:** conferir o avanço de etapa do corretor contra a fase 1D antes de fazer.
