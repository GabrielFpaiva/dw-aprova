# Sprint atual — Financiamento, documento e a porta do Hub

Reescrita em **11/09/2026**, depois de a fundação do domínio comercial fechar. A versão
anterior (08/09) descrevia a sprint dos três agregados de fundação; o que ela registrou de
histórico está resumido em "Sprints anteriores".

- [Sprint Atual](https://app.clickup.com/90171414705/v/li/901716835791)
- [Plano das três sprints](https://app.clickup.com/90171414705/v/dc/2kza565h-877/2kza565h-57)
- Specs de implementação em `docs/specs/` e `docs/superpowers/specs/`

## Sprint Atual

| Responsável | Tarefa | Estado |
|---|---|---|
| Gabriel | [API · Interesse, negociação e solicitações administrativas](https://app.clickup.com/t/86e34a8u0) | **concluída** — PR [#28](https://github.com/GabrielFpaiva/dw-aprova/pull/28) |
| Cauet nunes | [API · Financiamento Caixa: processo, simulação e retorno](https://app.clickup.com/t/86e34a8ug) | entra agora |
| Gabriel | [API · Documento, acesso que expira e download registrado](https://app.clickup.com/t/86e34a8v1) | entra agora |
| Pablo Rocha | [Hub · Telas de acesso (5)](https://app.clickup.com/t/86e34a8x3) | entra agora |
| Gabriel | [API · Visita: agendamento e lembretes](https://app.clickup.com/t/86e34a8tf) | **concluída** — branch `feat/visita`, PR a abrir |

### Ordem, e por quê

1. ~~**Mergear a `feat/negociacao` antes de tudo.**~~ Feito em 16/09, pela PR #28.
   Financiamento e documento apontam para a negociação; documento conta o prazo de 30 dias a
   partir dela. Trabalhar em cima de uma branch não mesclada repetiria o problema que a
   `feat/usuario-e-equipe` teve ao sair de `feat/cliente-e-lead`.
2. **Financiamento Caixa** é o que tira o port `ProcessosDoCorrespondente` do improviso.
   Hoje ele conta negociações ativas porque não havia processo; quando `ProcessoCaixa`
   existir, decidir se a carga passa a contar processos — e se passar, muda a implementação
   Drizzle, não os usecases de equipe.
3. **Documento** depende do storage privado (pronto) e da negociação. `EventoAuditoria` é da
   task 86e34a8w1 e ainda não existe: seguir o precedente de `redistribuicao` — tabela
   append-only própria, trocada depois sem mexer em usecase.
4. **Telas de acesso** destravam as outras 29 telas do Hub — nenhuma roda sem login. O
   Supabase Auth e o fluxo de convite já existem na API; a tela 04 consome o aceite de
   convite, e precisa distinguir convite expirado de convite já usado, que a API separa.

## Entrega da sprint anterior — 11/09

`API · Interesse, negociação e solicitações administrativas` fechou tudo que a task listava
como "a concluir". Verificado no código, não só no relato:

- Migration **0009** com as três tabelas e as cinco constraints (índices únicos parciais),
  todas com RLS ligada.
- `interesse`, `negociacao` e `solicitacao`: entidade, repositório Mock e Drizzle, usecases
  e handlers, no molde de `jornada`.
- As duas pendências herdadas de `Usuario e equipe` fecharam: `DrizzleProcessosDoCorrespondente`
  conta negociações ativas de verdade e ganhou suíte de integração própria; `ListarEquipe`
  parou de responder carga zero.
- O correspondente passou a alcançar os clientes atribuídos a ele por negociação.
- Concorrência provada **contra o Postgres**: `IniciarNegociacao.corrida.test.ts`,
  `AbrirSolicitacao.corrida.test.ts`, `RegistrarInteresse.integracao.test.ts`.

Duas regras entraram depois da validação de 11/09, no que era trabalho ainda não commitado
em `src/solicitacao` — hoje os commits `db3e410`, `820e941` e `e64d9f0`:

- Regra nova `ETAPA_NAO_ADMITE_TROCA`. Depois de `CONTRATO_ASSINADO` o contrato é de um
  imóvel específico, então trocar vira cancelar o contrato e abrir outra negociação. A
  checagem roda na abertura **e de novo na aprovação**, porque a etapa pode avançar entre as
  duas — sem a segunda, a aprovação reaponta a unidade nova e só então `vender()` recusa a
  transição, deixando a venda travada sem rota de saída além de cancelar.
- `devolverUnidadeNova` parou de retornar em silêncio quando a unidade não é encontrada. Há
  FK para `unidade`, então isso é corrupção, e engolir produzia exatamente o apartamento
  preso sem erro nenhum que o helper existe para evitar.

Validação refeita em **16/09**, sobre os 25 commits, com o Postgres da 5437 de pé:

- `bun run tsc`: passou nos dois projetos.
- `bun run lint`: 334 arquivos, zero diagnóstico.
- `bun run test`: **631 testes, zero falhas** — 621 na API em 70 arquivos, 10 no site.

Com isso a branch virou a PR [#28](https://github.com/GabrielFpaiva/dw-aprova/pull/28) e a
task foi para `Concluídos`.

## Entrega de Visita — 19/09

`API · Visita: agendamento e lembretes` fechou as nove tasks do plano
(`docs/superpowers/plans/2026-09-18-visita.md`), da entidade até as rotas do Hub. Verificado
no código, não só no relato:

- Migration **0010** com `visita`, `visita_historico` e `visita_lembrete`, RLS ligada, e o
  índice único parcial `visita_interesse_viva_unica` (`unique (interesse_id) where estado =
  'AGENDADA'`) — é ele, e não um `SELECT` no usecase, quem arbitra dois corretores agendando
  no mesmo interesse ao mesmo tempo.
- `Visita`: entidade com máquina de estados (`AGENDADA → REALIZADA | NAO_COMPARECEU |
  CANCELADA`), repositório Mock e Drizzle com contrato testado contra o Postgres, fila de
  lembretes (`visita_lembrete`, gravada e cancelada nas transições, nunca enviada), cinco
  usecases (`AgendarVisita`, `ReagendarVisita`, `CancelarVisita`, `RegistrarDesfecho`,
  `ListarVisitas`) e as cinco rotas internas do Hub, no molde de `interesse`.
- `LinkDoGoogleAgenda`: URL do Google Agenda montada na API (sem chamada externa), para não
  duplicar a regra de fuso horário em cada front.
- Concorrência provada **contra o Postgres**: `AgendarVisita.corrida.test.ts` — duas
  requisições simultâneas no mesmo interesse, uma vence e a outra recebe
  `VISITA_JA_AGENDADA`; e a transação perdedora não deixa lembrete órfão nem etapa avançada
  para trás (visita, histórico e fila são um `withTransaction` só).

Duas decisões que o plano deixou em aberto e a implementação fechou, achadas no pre-flight
scan antes de escrever código (`.superpowers/sdd/2026-09-18-visita/progress.md`):

- Os helpers de teste `comInteresse()` e `comVisita()` reusavam sempre o mesmo cliente e a
  mesma unidade; três testes que precisavam de dois interesses estouravam o índice único
  `interesse_cliente_unidade_ativo_unico` antes de chegar onde queriam. Fechado: os testes
  que criam dois interesses semeiam uma segunda unidade, como
  `InteresseRepository.test.ts` já fazia — defeito do plano, não do desenho; o índice é da
  `main` e está certo.
- O plano descrevia o `beforeEach` com as quatro instâncias novas (`reagendar`, `cancelar`,
  `desfecho`, `listar`) em comentário, sem dizer explicitamente que era para declarar e
  instanciar ali. Fechado seguindo o `VisitaUsecases.test.ts` existente.

Duas coisas que a spec (`docs/superpowers/specs/2026-09-18-visita-agendamento-e-lembretes-design.md`)
já registrava e valem repetir aqui, porque afetam quem mexer na branch depois:

- Esta é a terceira migration `0010` em aberto — `feat/documento` e
  `feat/financiamento-caixa` também têm uma. É esperado: as três saíram da `main` em paralelo
  porque nenhuma depende das outras duas. Quem integrar por último renumera a migration e
  regenera o snapshot no rebase.
- A fila de lembretes (`visita_lembrete`) é gravada nas transições — agendar, reagendar,
  cancelar — mas **nada a lê nem a envia**. Disparo, `pg_cron` e o agregado `Notificacao` são
  de `API · Auditoria, notificações e rotinas periódicas`
  ([86e34a8w1](https://app.clickup.com/t/86e34a8w1), do Pablo); esta task só deixa a fila
  pronta para ele.

Validação final em **19/09**, sobre a branch `feat/visita` inteira, da raiz do repositório,
com o Postgres da 5437 de pé. A primeira rodada fechou com 8 erros de lint (formatação e
ordenação de import) em oito arquivos do próprio módulo `visita`
(`schema/visita.ts`, `Visita.test.ts`, `objects/Lembretes.ts`, `objects/LinkDoGoogleAgenda.ts`,
`visita/registry.ts`, `repositories/DrizzleLembreteRepository.ts`,
`repositories/DrizzleVisitaRepository.ts`, `repositories/MockLembreteRepository.ts`) — a
validação final é o portão da branch inteira, e esses oito arquivos nasceram nela, então não
são débito de outra task. Corrigidos com dois comandos estreitos em vez de
`biome check --write` amplo, para não disparar `lint/style/useImportType` sobre os imports de
token de DI (a armadilha registrada no `CLAUDE.md` do projeto): `biome format --write` nos
cinco arquivos de formatação e `biome check --write --only=assist/source/organizeImports` nos
três de ordenação. Conferido depois: nenhum `// biome-ignore lint/style/useImportType` sumiu
(mesmas 7 ocorrências antes e depois), nenhum import de token de DI virou `import type`, e o
boot em runtime (`bun run src/index.ts` contra o Postgres real) respondeu `api ouvindo em
http://localhost:3399` sem o erro `TypeInfo not known for "Object"`.

- `NX_SKIP_NX_CACHE=true bun run tsc`: passou nos dois projetos (`site` e `api`), sem
  diagnóstico.
- `bun run lint`: 369 arquivos, **zero erro**.
- `NX_SKIP_NX_CACHE=true bun run test`: **686 testes no total** (676 na API em 78 arquivos,
  10 no site), **685 passam, 1 falha** — `SupabaseDocumentoStorage · contrato > assina
  leitura de arquivo que existe, com o prazo pedido`, em
  `src/shared/storage/DocumentoStorage.test.ts`. Pré-existente e sem relação com `Visita`: o
  `expiresAt` que o container Supabase devolve fica cerca de 9,9 h à frente do relógio do
  host. Não investigada nem tocada nesta task.

## O board, em 11/09

As quatro movimentações foram feitas: `86e35yk9g` (dívida técnica da Jornada) saiu de
`Sprint Atual` para `Concluídos`, e `86e34a8ug`, `86e34a8v1` e `86e34a8x3` saíram do
`Backlog` para `Sprint Atual`. Conferido relendo as três listas.

`Backlog` ficou com 11, `Sprint Atual` com 4 e `Concluídos` com 12. `Próxima Sprint` segue
vazia de propósito — a proposta para ela é `API · Auditoria, notificações e rotinas
periódicas` (Pablo), `Hub · Visão do administrador` (Gabriel) e `Hub · Visão do corretor`
(Cauet), a decidir quando esta sprint fechar.

Nota de ferramenta: mover task entre Lists **não passa pela API v2** — `PUT /task/{id}` com
`list_id` devolve 200 e não move nada, e `POST /list/{id}/task/{task_id}` devolve
`403 TIML_001`, porque o plano não tem *Tasks in Multiple Lists*. Quem move é o
`clickup_move_task` do MCP, que usa outro caminho.

## Sprints anteriores

**08/09 — fundação do domínio comercial.** Entregues e em `Concluídos`: `Empreendimento e
Unidade` (PR #23), `Cliente e Lead` (PR #24), `Usuario e equipe` (PR #26, passou do Pablo
para o Gabriel em 09/09, 145 testes novos) e a dívida técnica da `Jornada`.

Na mesma data o board foi auditado: o folder tinha **duas taxonomias sobre o mesmo trabalho**
— 25 tarefas por agregado e entrega, e 30 subtarefas por persona sem spec, em que
`Implementar backend da visão do administrador` era sozinha seis agregados. **As 30 foram
deletadas**; o recorte por agregado ficou como o único. Também nessa auditoria: `API ·
Fundação HTTP` estava `pendente` com a própria descrição dizendo que estava feita; o agregado
`Jornada` não tinha tarefa nenhuma e ganhou uma retroativa ([86e35yjzr](https://app.clickup.com/t/86e35yjzr));
os 4 defeitos conhecidos da `Jornada` viraram a [86e35yk9g](https://app.clickup.com/t/86e35yk9g).

Decisões de design que a implementação tomou e a spec não tinha estão em
`docs/superpowers/specs/` — em especial `2026-09-09-usuario-e-equipe-design.md` (o convite é
nosso, a conta é do Auth; a carga do correspondente entra por port; a auditoria da
redistribuição ganhou tabela própria) e `2026-09-10-negociacao-design.md`.

Uma janela segue documentada e aberta: `AceitarConvite` cria a conta no Auth antes do
`COMMIT`, porque a FK exige. Um commit que falhe depois deixa conta órfã, e fechar isso
exigiria transação distribuída entre Postgres e Auth.

## Estado real do projeto

| Frente | Evidência no repositório local |
|---|---|
| Fundação | Bun + Nx, Hono, Zod, DI, transações e CI configurados |
| Jornada | 15 estados, `GET /jornada`; os 4 defeitos conhecidos, corrigidos |
| Auth | JWT/JWKS, perfil ativo e papel em `usuario`, autorização no `Handler`; convite com token hasheado |
| Banco | Nove migrations Drizzle; Supabase local na 5437 |
| Storage | Implementação real e mock; bucket privado e URLs assinadas |
| Estoque | `Empreendimento` e `Unidade` com estados e histórico |
| Cliente e Lead | Carteira, fila de leads e alcance por papel |
| Equipe | Convite, papéis, código do corretor, redistribuição individual e em lote |
| Comercial | `Interesse`, `Negociacao` e `Solicitacao` — em `feat/negociacao`, ainda não na `main` |
| Visita | Agendamento, reagendamento, cancelamento, desfecho e fila de lembretes (não disparada) — em `feat/visita`, ainda não na `main` |
| Financiamento | Nada além do port `ProcessosDoCorrespondente` |
| Documento | Nada além da infra de storage |
| Landing | Início, Como funciona, Dúvidas e Colaboradores em `packages/site` |
| App | `packages/app` ainda não existe |
| Hub | Rotas e telas `/dwhub` ainda não existem; há wireframes e especificações |

## Critério de pronto

Implementação revisável e executável, fluxo principal coberto por teste, entradas e
permissões tratadas, efeitos externos isolados e evidência de validação na tarefa.
Mudar o status conforme a execução real; organizar a sprint não conclui suas tarefas.
