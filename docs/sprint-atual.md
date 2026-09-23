# Sprint atual — consulta de crédito, regras operacionais e LGPD

Atualizada em **23/09/2026**. A sprint de financiamento, documento e telas do Hub fechou:
as treze tarefas dela foram concluídas e movidas para `Concluídos` no mesmo dia. O que
elas entregaram está registrado nas seções de entrega abaixo, que são histórico e ficam.

Versões anteriores deste documento: 11/09 (financiamento, documento e a porta do Hub) e
08/09 (os três agregados de fundação). O histórico das duas está em "Sprints anteriores".

- [Sprint Atual](https://app.clickup.com/90171414705/v/li/901716835791)
- [Plano das três sprints](https://app.clickup.com/90171414705/v/dc/2kza565h-877/2kza565h-57)
- Specs de implementação em `docs/specs/` e `docs/superpowers/specs/`

## Sprint Atual

| Responsável | Tarefa | Estado |
|---|---|---|
| Pablo Rocha | [API · Consulta de crédito: ligar o Serasa no Hub e no app](https://app.clickup.com/t/86e3cu3de) | pendente · `high` |
| Gabriel | [Hub · Os estados que a consulta de crédito acrescenta ao A14](https://app.clickup.com/t/86e3cugk4) | pendente |
| Pablo Rocha | [Hub · Regras operacionais (G05): tela e escrita auditada](https://app.clickup.com/t/86e3cn6vn) | pendente |
| Gabriel | [API · Lembretes de visita para o cliente (depende do push)](https://app.clickup.com/t/86e3cn6v7) | pendente · travada na escolha do canal |
| Pablo Rocha | [LGPD · Pedidos do titular](https://app.clickup.com/t/86e34a927) | pendente |
| Pablo Rocha | [Infra · Supabase local lento: o slot do Realtime trava o vacuum](https://app.clickup.com/t/86e3cn6we) | **em revisão** |

### Ordem, e por quê

1. **Consulta de crédito primeiro**, e as duas tarefas dela andam juntas: a API liga o
   Serasa e a tela do A14 ganha os estados que a consulta acrescenta. A entrevista de 23/09
   fechou o que faltava saber — a pré-análise do cadastro simples é **do corretor**, o
   correspondente não entra nesse ponto. Ver `fluxo-do-correspondente-2026-09-23.md`.
2. **Regras operacionais (G05)** reúne prazos que hoje vivem no código ou são calculados na
   leitura. A meta de tempo de análise que a C06 mostrava **não entra**: foi cortada em
   23/09, junto com "receber processo fora do horário comercial".
3. **Lembretes de visita** segue travado por decisão de infra, não de domínio: a fila
   `visita_lembrete` está pronta e o `pg_cron` existe, mas o canal de push (Expo Push ou
   FCM) não foi escolhido.
4. **LGPD · Pedidos do titular** é o que ficou de fora das regras de 03/09: canal de acesso,
   correção e eliminação por parte do titular.

### O que a entrevista de 23/09 colocou no Backlog

Não estão nesta sprint, mas nasceram agora e mudam o modelo de financiamento — a maior é
[API · Conformidade e inconformidade](https://app.clickup.com/t/86e3de9g5), que derruba os
quatro `TipoRetorno` e três etapas do `ProcessoCaixa`. Junto vieram a etapa
`AGUARDANDO_ASSINATURA`, os documentos em duas levas, a simulação por PDF, e nove tarefas
da varredura de botões mortos do Hub. Detalhe em `fluxo-do-correspondente-2026-09-23.md`.

## Entrega de Financiamento Caixa — 18/09

Implementação local na `feat/financiamento-caixa`, criada da `main`, conforme a
[spec](superpowers/specs/2026-09-17-financiamento-caixa-design.md). A implementação e a
validação estão registradas nesta branch; o board não foi alterado nesta execução.

- `ProcessoCaixa`, `Simulacao` e `RetornoCaixa`, com máquina de estados, validações,
  repositórios Mock/Drizzle e contratos executados contra ambos.
- Dez casos de uso internos sob `/processos-caixa`, com permissões e alcance por negociação,
  e `GET /financiamento` com os cinco campos públicos e identidade do contexto.
- A abertura avança a negociação; a assinatura chama a regra comercial que reserva a
  unidade. A rota comercial não pode mais produzir `CONTRATO_ASSINADO` diretamente.
- Migration **0012_rare_wilson_fisk**: três tabelas com RLS, unicidade parcial do processo
  vivo e do protocolo, checks de resolução, encerramento, envio e valores da simulação.
  Nasceu como 0010 e foi regerada como 0012 ao integrar a `main`, que trouxe a 0010 e a 0011
  de documento. O SQL saiu idêntico ao original — a renumeração mexeu só no journal e no
  snapshot.

Decisões que detalham os pontos abertos da spec:

- Várias exigências podem ser registradas enquanto o processo está em `PENDENCIA`. Resolver
  só devolve a `EM_ANALISE` quando não resta nenhuma aberta. Resolver após aprovação não
  retrocede a etapa. Leituras para alteração bloqueiam a raiz com `FOR UPDATE`, de modo que
  gravações e resoluções concorrentes no mesmo processo se serializam.
- A fila, sem filtro de etapa, mostra processos vivos. O app prioriza o vivo da negociação
  ativa; na ausência dele, mostra o último encerrado, para que `RECUSADO` e o contrato
  assinado continuem visíveis. Sem simulação, vale o estado sem números definido na spec.
- As simulações são ordenadas por `registradaEm` decrescente e os retornos por `recebidoEm`
  crescente, com desempate por id. Os portos dos filhos não permitem edição nem remoção;
  a única atualização é o carimbo de resolução da exigência.

Validação em **18/09**, com Postgres local na porta 5437:

- `NX_SKIP_NX_CACHE=true bun run tsc`: passou na API e no site.
- `bun run lint`: 376 arquivos, zero diagnósticos de erro.
- `NX_SKIP_NX_CACHE=true bun run test`: **803 testes, zero falhas** — 793 na API, 10 no site.
- Corridas de abertura e resolução, rollback após inserção de filho e falha ao reservar
  unidade, constraints reais, contratos dos repositórios e rotas HTTP/permissões cobertos.

Documento, auditoria, notificações e telas permanecem nas tasks próprias da spec.

## Entrega de Documento — 18/09

`API · Documento, acesso que expira e download registrado` está na PR
[#30](https://github.com/GabrielFpaiva/dw-aprova/pull/30). A migration **0010** cria
`documento`, `evento_documento` e `acesso_documento`, com RLS, índice único parcial para
documentos vivos e triggers que impedem alteração dos registros append-only até pela role
proprietária das tabelas.

O módulo entrega upload em duas etapas, revisão, devolução, checklist, fila de correções,
acesso que expira 30 dias após o encerramento da negociação e concessão posterior pelo admin
na fila existente de solicitações. O onboarding alimenta o contador da `Jornada`. O download
passa pela API, gera PDF carimbado e registra a finalidade declarada.

Três decisões da implementação complementam a spec:

- O app envia por `POST /documentos/onboarding`; o Hub usa `POST /documentos`. Rotas iguais
  no mesmo Hono fariam só a primeira funcionar.
- `solicitacao` declara o port `ConcessoesDeAcesso`, implementado por `documento`, para manter
  a regra dos 30 dias e a persistência no módulo que as possui.
- `REVOKE` sozinho não protege uma tabela contra a própria role dona; a migration também
  instala triggers para barrar `UPDATE` e `DELETE`.

Validação em **18/09**, com Postgres local na porta 5437:

- `NX_SKIP_NX_CACHE=true bun run tsc`: passou nos dois projetos.
- `bun run lint`: 402 arquivos, zero diagnósticos.
- `bun run test`: **779 testes, zero falhas** — 769 na API em 92 arquivos, 10 no site.
- API iniciou em `localhost:3334` sem erro de injeção de dependência.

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
  para trás (visita e fila são um `withTransaction` só).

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
- `NX_SKIP_NX_CACHE=true bun run test`: **687 testes no total** (677 na API em 78 arquivos,
  10 no site), **686 passam, 1 falha** — `SupabaseDocumentoStorage · contrato > assina
  leitura de arquivo que existe, com o prazo pedido`, em
  `src/shared/storage/DocumentoStorage.test.ts`. Pré-existente e sem relação com `Visita`: o
  `expiresAt` que o container Supabase devolve fica cerca de 9,9 h à frente do relógio do
  host. Não investigada nem tocada nesta task.

## Casos-limite do wireframe — 21/09

A task [`Dados: casos-limite que o wireframe expôs`](https://app.clickup.com/t/86e34d7yz) listou
cinco contradições nos dados de exemplo do desenho. Cada uma virou teste de regressão em
`packages/api/tests/casos-limite-do-wireframe.test.ts` — um arquivo só, porque o que eles
afirmam é a coerência **entre** os agregados, que nenhuma suíte de agregado enxerga sozinha.
18 testes, todos contra o Postgres.

Três casos já estavam de pé: a liberação do lead troca o bucket na mesma leitura que monta a
lista e a segunda liberação é recusada (um evento de auditoria, não dois); a troca pré-bloqueia
a unidade nova, então o segundo pedido pela mesma unidade não abre e aprovar nunca precisa
revalidar estoque; e a contagem de cada tela sai da mesma consulta que a lista, com bucket para
todo valor de todo enum — afirmado contra os enums, não contra a lista de abas.

Dois não fechavam, e foram corrigidos:

- **A fila de leads (A02) contava quem já tinha negociação viva.** A mesma pessoa esperava o
  primeiro contato ali e aparecia com financiamento andando na carteira (A03) — o corretor
  ligando para quem já está comprando. A fila passou a derivar do estágio real do cliente, pela
  mesma régua dos índices únicos de `negociacao`. Os indicadores de recuperação do mês continuam
  sobre todos os leads de propósito: medem trabalho feito, e zerariam justamente quando o lead
  recuperado vira venda.
- **O detalhe do cliente (A04) tirava a unidade só da negociação**, enquanto a lista (A03) tirava
  da negociação ou, na falta dela, do interesse vivo mais recente. Cliente ainda escolhendo
  aparecia com unidade numa tela e sem unidade na outra. As duas leem o mesmo `carteira.unidade_id`.

Validação: **1147 testes na API, zero falhas**, `tsc` e `lint` limpos, com o Postgres local na
5437. Os dois defeitos têm teste que falha sem a correção.

## O board, em 23/09

`Sprint Atual` ficou com **6** tarefas (5 pendentes e 1 em revisão) e `Concluídos` com
**27**: as 14 que já estavam lá mais as 13 movidas hoje. `Backlog` tem as tarefas novas da
entrevista e da varredura. `Próxima Sprint` segue vazia.

Duas limpezas: a tarefa duplicada `Hub · Tela de criar novo cliente` (86e3akm8h) foi
apagada — ficou a `86e3an9t9`, do Cauet, que é a mesma coisa —, e cinco documentos
encerrados saíram de `docs/`.

Ao contrário de 11/09, **mover entre Lists funcionou** pelo `clickup_move_task` do MCP nas
13, sem `403 TIML_001`.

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

Conferido em 23/09 lendo o repositório na `main` (`f0e185e`). A bateria de testes **não
foi executada** nesta atualização, então as contagens abaixo são de arquivo, não de casos.

| Frente | Evidência no repositório local |
|---|---|
| Fundação | Bun + Nx, Hono, Zod, DI, transações e CI configurados |
| Jornada | 15 estados, `GET /jornada`; os 4 defeitos conhecidos, corrigidos |
| Auth | JWT/JWKS, perfil ativo e papel em `usuario`, autorização no `Handler`; convite com token hasheado |
| Banco | **19 migrations** Drizzle (`0000` a `0018`), em `src/shared/db/drizzle/migrations`; Supabase local na 5437 |
| Storage | Implementação real e mock; bucket privado e URLs assinadas |
| Estoque | `Empreendimento` e `Unidade` com estados e histórico |
| Cliente e Lead | Carteira, fila de leads e alcance por papel |
| Equipe | Convite, papéis, código do corretor, redistribuição individual e em lote |
| Comercial | `Interesse`, `Negociacao` e `Solicitacao` — na `main` |
| Financiamento | Processo, simulação, retorno e rotas da API — na `main` |
| Documento | Agregado, regras de acesso, upload, revisão, download carimbado e auditoria — na `main` |
| Visita | Agendamento, reagendamento, cancelamento, desfecho e fila de lembretes — na `main` |
| Auditoria | `EventoAuditoria` append-only — na `main` |
| Notificação | Fila do Hub e e-mail por preferência, com rotas de leitura e de marcar como lida — na `main` |
| Rotina | Rotinas periódicas por `pg_cron` — na `main` |
| Hub (leitura) | `packages/api/src/hub`, um usecase por tela |
| Landing | Início, Como funciona, Dúvidas e Colaboradores em `packages/site` |
| App | `packages/app` **ainda não existe** |
| Hub (telas) | **25 páginas** sob `/dwhub` e **28 telas conectadas** em `packages/site/components/hub` — acesso, administrador, corretor e correspondente |

**Agregados na API, 14:** `cliente`, `documento`, `equipe`, `estoque`, `financiamento`,
`interesse`, `jornada`, `lead`, `negociacao`, `notificacao`, `rotina`, `solicitacao`,
`visita` e o lado de leitura em `hub`.

**Testes:** 148 arquivos na API e 11 em `packages/site`. O número de casos **não foi
verificado** — a última contagem registrada é a de 21/09, com 1147 na API, e não rodei a
bateria para conferir se ainda vale.

**Não verificado:** o caminho do clone local citado na seção 1 deste documento, que é da
máquina de quem escreveu em 09/09 e pode não ser o de quem lê.

## Critério de pronto

Implementação revisável e executável, fluxo principal coberto por teste, entradas e
permissões tratadas, efeitos externos isolados e evidência de validação na tarefa.
Mudar o status conforme a execução real; organizar a sprint não conclui suas tarefas.
