# Sprint atual — Fundação do domínio comercial

Reescrita em **08/09/2026**, depois da auditoria do board. A versão anterior descrevia nove
tarefas que **foram deletadas**; ver "O que mudou no board" abaixo.

- [Sprint Atual](https://app.clickup.com/90171414705/v/li/901716835791)
- [Plano das três sprints](https://app.clickup.com/90171414705/v/dc/2kza565h-877/2kza565h-57)
- Specs de implementação em `docs/specs/`

## O que mudou no board em 08/09

O folder tinha **duas taxonomias sobre o mesmo trabalho**. As 25 tarefas de 03/09 recortam
por agregado e entrega (`API · Empreendimento e Unidade`, `Hub · Visão do administrador`);
as 30 subtarefas de 04/09 recortavam por persona, cinco por área
(`Definir regras / Implementar backend / Construir telas / Testar / Integrar`), sem spec.

`Implementar backend da visão do administrador` era, sozinha, `Usuario e equipe` +
`Empreendimento e Unidade` + `Cliente e Lead` + `Negociação` + `Financiamento Caixa` +
`Auditoria`. A versão anterior deste documento avisava "não implementar os mesmos agregados
novamente nas tasks de cada visão" — o aviso era necessário porque o board induzia o erro.

**As 30 foram deletadas.** O recorte por agregado ficou como o único.

Também corrigido:

- `API · Fundação HTTP` estava `pendente` e sem responsável, com a própria descrição dizendo
  "Feito em 03/09/2026". Marcada concluída e movida para `Concluídos`.
- O agregado `Jornada` (PR #3) **não tinha tarefa nenhuma**. Criada retroativamente como
  concluída: [86e35yjzr](https://app.clickup.com/t/86e35yjzr).
- As 4 tarefas de Infra e as 2 de Landing concluídas estavam em `Backlog` e em
  `Próxima Sprint`. Movidas para `Concluídos`, que estava vazia.
- Os 4 defeitos conhecidos da `Jornada` não tinham tarefa. Criada
  [86e35yk9g](https://app.clickup.com/t/86e35yk9g), com os quatro confirmados no código.

## Sprint Atual

| Responsável | Tarefa | Spec |
|---|---|---|
| Gabriel | [API · Dívida técnica da Jornada](https://app.clickup.com/t/86e35yk9g) | na própria task |
| Gabriel | [API · Empreendimento e Unidade](https://app.clickup.com/t/86e34a8r2) | `docs/specs/api-empreendimento-e-unidade.md` |
| Gabriel *(era PABLO ROCHA)* | [API · Usuario e equipe](https://app.clickup.com/t/86e34a8rj) — **implementada**, branch `feat/usuario-e-equipe` | `docs/specs/api-usuario-e-equipe.md` · design em `docs/superpowers/specs/2026-09-09-usuario-e-equipe-design.md` |
| Cauet nunes | [API · Cliente e Lead](https://app.clickup.com/t/86e34a8t5) | `docs/specs/api-cliente-e-lead.md` |

Três agregados de fundação, um por pessoa, mais a dívida técnica. `Usuario e equipe` não
depende de ninguém e pode começar já. `Cliente e Lead` referencia unidade e o código do
corretor, então o `Lead` vem primeiro e o `Cliente` depois das outras duas.

`API · Cliente e Lead` está `em progresso` com o Cauet desde 04/09 sem código em nenhuma
branch inspecionada. Confirmar com ele antes de recomeçar do zero.

## Ordem, e por quê

1. **Dívida técnica da Jornada primeiro.** A `Jornada` é o molde que os três agregados novos
   vão copiar. `restore()` sem revalidação e mock guardando por referência viram três cópias
   do mesmo defeito se não forem consertados antes.
2. **Empreendimento e Unidade.** Cliente, interesse, negociação e financiamento apontam para
   uma unidade. É a raiz.
3. **Negociação antes de financiamento e acompanhamento** (próxima sprint). Uma negociação
   ativa por unidade e troca atômica antes de integrar corretor e correspondente.
4. **Contratos e testes de permissão antes das telas.** Esta sprint entrega fundação;
   notificações, auditoria consultável e push seguem o plano original.

## Usuario e equipe, em 09/09

Passou para o Gabriel: estava com o Pablo desde 08/09 e não avançou.

Entregue na branch `feat/usuario-e-equipe`, que **sai de `feat/cliente-e-lead`** e por isso só
mescla depois do PR #24. Migration **0008**.

**145 testes novos**, e a suíte inteira em 447 (era 441 antes de subir a `feat/cliente-e-lead`).
`bun run tsc`, `bun run lint` e `bun test` limpos, e a API sobe sem `TypeInfo not known`.

Três decisões que a spec não tomava estão em
`docs/superpowers/specs/2026-09-09-usuario-e-equipe-design.md`:

1. **O convite é nosso, a conta é do Auth.** Tabela `convite` com token hasheado; a conta no
   Supabase Auth nasce no aceite, por um port `ContasDeAcesso`. Delegar ao `inviteUserByEmail`
   perderia a distinção entre convite expirado e convite já usado, que a tela precisa fazer.
2. **A carga do correspondente entra por port.** `ProcessosDoCorrespondente` — o agregado de
   financiamento é da próxima sprint. A implementação Drizzle responde carga zero e recusa
   transferir, e é trocada sem tocar em usecase nenhum.
3. **A auditoria da redistribuição ganhou tabela própria**, `redistribuicao`, append-only,
   até `EventoAuditoria` existir.

**O que fica em aberto, e precisa entrar na task de Negociação/Financiamento:**

- ~~A atomicidade do lote está provada **contra o mock**, não contra o Postgres. Quando a
  tabela de processos existir, aquele teste precisa ser refeito em modo `integration`.~~
  **Resolvido**: com `negociacao` existindo, `DrizzleProcessosDoCorrespondente` tem sua
  própria suíte de integração e o teste do lote parcial roda contra o Postgres.
- ~~`ListarEquipe` mostra carga zero para todo mundo enquanto o port não tiver tabela.~~
  **Resolvido**: a carga agora é contagem real de negociações ativas por correspondente.
- `AceitarConvite` tem uma janela documentada: a conta no Auth é criada antes do `COMMIT`
  porque a FK exige, então um commit que falhe depois deixa conta órfã. Fechar exigiria
  transação distribuída entre Postgres e Auth.

Também corrigido de caminho: o `.env` da raiz estava sem `SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY` e `SUPABASE_BUCKET_DOCUMENTOS`, que o `.env.example` já traz.
Sem elas, toda rota que resolve um serviço do Supabase responde 500 — inclusive as de
storage, que já existiam.

## Estado real do projeto

| Frente | Evidência no repositório local |
|---|---|
| Fundação | Bun + Nx, Hono, Zod, DI, transações e CI configurados |
| Jornada | Agregado com 15 estados, `IniciarJornada`, `ObterJornada`; só `GET /jornada` exposto |
| Auth | JWT/JWKS, perfil ativo e papel consultado em `usuario`, autorização no `Handler` |
| Banco | Quatro migrations Drizzle; tabelas `jornada` e `usuario`; Supabase local na 5437 |
| Storage | Implementação real e mock; bucket privado e URLs assinadas, contrato testado |
| Landing | Início, Como funciona, Dúvidas e Colaboradores em `packages/site` |
| App | `packages/app` ainda não existe |
| Hub | Rotas e telas `/dwhub` ainda não existem; há wireframes e especificações |
| Domínio comercial | Nenhum agregado de estoque, cliente/lead, negociação, documento ou financiamento |

## Validação em 08/09

- `bun run tsc`: passou para API e site.
- `bun run lint`: passou após excluir `exports/` do Biome.
- `bun run test`: **125 passaram, zero falhas** — 115 na API, 10 no site.
- Os 4 defeitos da `Jornada` foram reconfirmados no código na branch
  `fix/video-e-fotos-revisados`.

## Nota sobre o ClickUp

Em 08/09 a conta bateu o limite de requisições da API — bloqueio de 24h, leitura inclusive.
As três specs de `docs/specs/` **ainda não foram coladas nas tasks**. Fazer isso quando o
limite liberar.

## Critério de pronto

Implementação revisável e executável, fluxo principal coberto por teste, entradas e
permissões tratadas, efeitos externos isolados e evidência de validação na tarefa.
Mudar o status conforme a execução real; organizar a sprint não conclui suas tarefas.
