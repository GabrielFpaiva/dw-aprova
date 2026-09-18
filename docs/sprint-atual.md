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
| Gabriel | [API · Financiamento Caixa: processo, simulação e retorno](https://app.clickup.com/t/86e34a8ug) | **implementada e validada localmente** — `feat/financiamento-caixa` |
| Gabriel | [API · Documento, acesso que expira e download registrado](https://app.clickup.com/t/86e34a8v1) | entra agora |
| Pablo Rocha | [Hub · Telas de acesso (5)](https://app.clickup.com/t/86e34a8x3) | entra agora |

### Ordem, e por quê

1. ~~**Mergear a `feat/negociacao` antes de tudo.**~~ Feito em 16/09, pela PR #28.
   Financiamento e documento apontam para a negociação; documento conta o prazo de 30 dias a
   partir dela. Trabalhar em cima de uma branch não mesclada repetiria o problema que a
   `feat/usuario-e-equipe` teve ao sair de `feat/cliente-e-lead`.
2. **Financiamento Caixa** implementado. A carga do `ProcessosDoCorrespondente` continua
   contando negociações ativas: a atribuição cria trabalho antes da abertura bancária. A
   decisão está na seção 5 da spec; redistribuição e contagem seguem usando a mesma fonte.
3. **Documento** depende do storage privado (pronto) e da negociação. `EventoAuditoria` é da
   task 86e34a8w1 e ainda não existe: seguir o precedente de `redistribuicao` — tabela
   append-only própria, trocada depois sem mexer em usecase.
4. **Telas de acesso** destravam as outras 29 telas do Hub — nenhuma roda sem login. O
   Supabase Auth e o fluxo de convite já existem na API; a tela 04 consome o aceite de
   convite, e precisa distinguir convite expirado de convite já usado, que a API separa.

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
- Migration **0010_curved_lord_tyger**: três tabelas com RLS, unicidade parcial do processo
  vivo e do protocolo, checks de resolução, encerramento, envio e valores da simulação.
  É a próxima livre da `main`. A `feat/documento` também tem uma 0010: quem integrar depois
  precisa renumerar/regenerar a migration e seu snapshot no rebase.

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
| Banco | Migrations até 0010 nesta branch; Supabase local na 5437 |
| Storage | Implementação real e mock; bucket privado e URLs assinadas |
| Estoque | `Empreendimento` e `Unidade` com estados e histórico |
| Cliente e Lead | Carteira, fila de leads e alcance por papel |
| Equipe | Convite, papéis, código do corretor, redistribuição individual e em lote |
| Comercial | `Interesse`, `Negociacao` e `Solicitacao` — em `feat/negociacao`, ainda não na `main` |
| Financiamento | Processo, simulação, retorno e rotas da API implementados e validados em `feat/financiamento-caixa` |
| Documento | Nada além da infra de storage |
| Landing | Início, Como funciona, Dúvidas e Colaboradores em `packages/site` |
| App | `packages/app` ainda não existe |
| Hub | Rotas e telas `/dwhub` ainda não existem; há wireframes e especificações |

## Critério de pronto

Implementação revisável e executável, fluxo principal coberto por teste, entradas e
permissões tratadas, efeitos externos isolados e evidência de validação na tarefa.
Mudar o status conforme a execução real; organizar a sprint não conclui suas tarefas.
