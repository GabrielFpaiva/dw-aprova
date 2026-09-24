# Hub sem admin: o corretor opera, o dono cuida da casa

**Data:** 2026-09-23
**Status:** proposta, aguardando revisão do Gabriel

## Por quê

As telas do admin (A01–A16) ficaram complexas sem motivo. Boa parte do dia a dia do corretor
passa por uma aprovação do admin (troca de unidade, cancelamento), e o admin repete as telas de
operação do corretor e do correspondente. A mudança tira essa camada: quem está com o cliente
decide, e sobra um perfil enxuto só para o que não é de nenhum corretor.

**Sucesso:** o corretor faz o trabalho dele sem abrir solicitação; não existe fila de aprovação
no dia a dia; o dono não tem telas de operação.

## Decisões (Gabriel, 23/09)

| # | Decisão |
|---|---|
| 1 | O corretor continua vendo **só a própria carteira**. Some a aprovação, não a separação entre corretores. |
| 2 | As tarefas da casa ficam com um perfil novo, **Dono**, que não aprova nada do dia a dia do corretor. |
| 3 | A revisão de documento (aprovar/devolver) passa a ser **só do corretor**. O correspondente recebe pronto; se achar erro, cria pendência. |
| 4 | Abrir o processo na Caixa e registrar o contrato assinado: **corretor e correspondente**. |
| 5 | O admin de imóveis some; o **estoque vai para o Dono**. |
| 6 | A regra dos 30 dias de acesso ao documento (B09) **fica**. Passado o prazo, o corretor pede e o **Dono libera** — a única aprovação que sobra. |
| 7 | O corretor tem o **WhatsApp do cliente** à mão. |

## Papéis

Antes: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `ADMIN_IMOVEIS`, `ADMIN_GERAL`.
Depois: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `DONO`.

| Papel | Faz |
|---|---|
| Corretor | Carteira própria inteira: leads, clientes, interesses, visitas, negociações, documentos (anexa **e revisa**), troca de unidade, cancelamento, abre o processo na Caixa ao sinalizar documentação completa, registra o contrato assinado. |
| Correspondente | Como hoje, menos a revisão de documento: processos atribuídos, simulação, retorno da Caixa, pendência, abrir processo, registrar contrato. |
| Dono | Equipe (convidar, desativar, editar papel), leads sem corretor, redistribuição quando alguém sai, configurações (G04/G05), auditoria, pedidos do titular (LGPD), estoque, liberação de acesso após 30 dias. Não vê as telas de operação. |

## O que muda no domínio (`packages/api`)

**Papel** (`shared/auth/Papel.ts`): sai `ADMIN_GERAL` e `ADMIN_IMOVEIS`, entra `DONO`.
`PAPEIS_INTERNOS` passa a ser `CORRETOR, CORRESPONDENTE, DONO`.

**Solicitação:** `TROCA_DE_UNIDADE` e `CANCELAMENTO` deixam de ser solicitação e viram ação
direta do corretor sobre a negociação dele. `AprovarSolicitacao` já executa as duas (`moverUnidade`,
`cancelarNegociacao()`); esse código muda de lugar para dois usecases do corretor, com a mesma
auditoria. `AbrirSolicitacao` passa a aceitar só `LIBERACAO_DE_ACESSO` (o enum mantém os três
valores, porque há linhas decididas no banco); `AprovarSolicitacao` e `RecusarSolicitacao`
passam a `[Papel.DONO]`.

**Documento:** `AprovarDocumento`, `DevolverDocumento` e `ListarParaRevisao` passam de
`[CORRESPONDENTE, ADMIN_GERAL]` para `[CORRETOR]`, restritos à carteira dele.

**Financiamento:** `AbrirProcessoCaixa` e `RegistrarContratoAssinado` passam a
`[CORRETOR, CORRESPONDENTE]`. `RedistribuirProcessos` passa a `[DONO]`.

**Equipe e configurações:** tudo que hoje é `[ADMIN_GERAL]` em `equipe/`, auditoria, regras
operacionais e alertas passa a `[DONO]`. O que é `ADMIN_IMOVEIS` em `estoque/` passa a `[DONO]`.

**Leitura do Hub (`hub/usecases`):** as leituras só do admin que servem a telas de operação
(`CarteiraDeClientes`, `ListaDeNegociacoes`, `FilaDeProcessos`, `DetalheDoCliente`,
`DetalheDaNegociacao`, `DetalheDoProcesso`, `ClientePorCpf`, `VisaoGeralAdmin`) são removidas ou
fundidas nas equivalentes do corretor. Ficam para o Dono: `EquipeComCarga`, `TrilhaDeAuditoria`,
`FilaDeLeads` (só os leads sem corretor) e uma visão geral nova, pequena.

**Notificações** (`shared/notificacao/regras.ts`): o destinatário "admins ativos" vira "donos
ativos", e só para o que ainda é do Dono (liberação de acesso, lead sem corretor, pedido LGPD).
`SOLICITACAO_ADMINISTRATIVA` fica restrita à liberação.

**Cliente:** o `CadastrarCliente` do Hub já exige telefone. Quem entra pelo onboarding do app
pode estar sem (`Cliente.telefone` nasce nulo). O botão de WhatsApp aparece só quando há
telefone; sem ele, a tela mostra "sem telefone cadastrado".

## Migração de dados

Uma migration Drizzle:
1. `usuario.papel`: `ADMIN_GERAL` e `ADMIN_IMOVEIS` → `DONO`.
2. O mesmo no `app_metadata` do Supabase Auth (o claim que o `verifyToken` lê), por script
   idempotente rodado junto do deploy.
3. Se ainda houver solicitação `PENDENTE` de `TROCA_DE_UNIDADE` ou `CANCELAMENTO`, a migração
   falha de propósito: o admin decide essas antes da fase 2 (a troca pré-bloqueia unidade, e
   cancelar por SQL deixaria apartamento preso).

`acesso_negado` e a auditoria são append-only e guardam o papel da época: ficam como estão.

## Telas

**Corretor (B01–B13):**
- Botão de WhatsApp (`https://wa.me/55<telefone>`) no cabeçalho do cliente, no cabeçalho da
  negociação e na linha da lista de clientes.
- A negociação ganha "Trocar unidade" e "Cancelar negociação" diretos, com motivo obrigatório,
  no lugar do "Pedir ao admin".
- Os documentos da negociação ganham "Aprovar" e "Devolver", que hoje estão na C03.
- "Documentação completa" abre o processo; "Registrar contrato assinado" aparece na etapa
  `AGUARDANDO_ASSINATURA`.
- A14 (criar cliente) vira do corretor, com ele como responsável.

**Dono:** visão geral nova (equipe, leads sem corretor, liberações pendentes, pedidos LGPD
vencendo), A02 reduzida aos leads sem corretor, A11 (equipe), A12 (auditoria), A09/A10/A13
(estoque), A15/A16 (LGPD), G04/G05.

**Saem:** A03–A08 (clientes, negociações e financiamentos vistos pelo admin), a fila de
solicitações e a C03 como tela de revisão do correspondente (vira leitura).

Navbar do Dono: `Visão geral · Leads sem corretor · Equipe · Imóveis`, com auditoria,
configurações e LGPD no menu do perfil.

Tudo passa pelo `dw-hub.pen` antes do código, como manda a régua de fidelidade.

## Fases

Cada fase é uma PR que funciona sozinha.

1. **Corretor direto + WhatsApp.** Troca de unidade e cancelamento diretos, revisão de
   documento com o corretor, abrir processo e contrato liberados ao corretor, e botão de
   WhatsApp. O admin ainda existe, mas perde essas funções.
2. **Dono.** Papel `DONO`, migração de dados e do Auth, permissões do `equipe/`, `estoque/`,
   configurações e LGPD, notificações, telas do Dono, remoção de A03–A08 e das leituras
   órfãs.
3. **Limpeza.** Pen, `dw-hub-wireframe-map.md`, specs antigas que citam o admin, `mapaPapeis.ts`
   da tela 05.

## Testes

- Cada usecase que muda de papel ganha o teste do papel novo e o de recusa do papel que saiu,
  contra o Postgres da 5437, como os atuais.
- Troca de unidade e cancelamento diretos: os testes de corrida que hoje cobrem
  `AprovarSolicitacao` passam para os usecases novos.
- Corretor não aprova documento de cliente de outro corretor.
- Migração: teste que parte de usuários `ADMIN_GERAL`/`ADMIN_IMOVEIS` e confere `DONO`; e
  teste que a migração recusa quando há troca ou cancelamento pendente.
- `bun fidelity --group corretor` e `--group dono` verdes no fim das fases 1 e 2.

## Notas de implementação (levantadas ao ler o código, 23/09)

- O alcance por carteira do corretor **já existe**: `carregarNoAlcance` (documento),
  `carregarNegociacaoNoAlcance` (negociação) e `carregarProcessoDoCliente` (financiamento)
  aceitam `CORRETOR`. Em boa parte da fase 1 basta trocar a lista `papeis`.
- `AprovarDocumento`/`DevolverDocumento` hoje não recusam `PRAZO_EXPIRADO` (só
  `FORA_DE_ESCOPO`). Com o corretor revisando, exigir `motivo.alcanca === true`.
- `ListarParaRevisao` para o corretor: filtrar por `negociacoes.findIdsDoCorretor`, que já existe.
- A troca direta reaproveita o que `AbrirSolicitacao` + `AprovarSolicitacao` já fazem, na
  mesma transação: `exigirEtapaQueAdmiteTroca`, `exigirSemFinanciamentoVivo`, unidade nova
  `DISPONIVEL` → `entrarEmNegociacao`, a atual → `cancelarNegociacao`, `negociacao.trocarUnidade`.
  O cancelamento direto: `negociacao.cancelar(motivo)` + `moverUnidade(atual, cancelarNegociacao)`.
  Travar a negociação com `findByIdTravada`. Os testes de corrida de `AbrirSolicitacao` e
  `Decisoes.corrida` servem de molde.
- Na fase 1 o admin ainda existe: as solicitações de troca/cancelamento já pendentes são
  decididas por ele normalmente. Só `AbrirSolicitacao` deixa de aceitar esses dois tipos. A
  migração da fase 2 falha de propósito se ainda houver alguma pendente desses tipos.
  `TipoSolicitacao` mantém os três valores (há linhas decididas no banco); o que muda é o
  input.
- B08 (`NegociacaoConectada.tsx`) está com `podePedir={false}` porque o pen nunca desenhou o
  diálogo de motivo/unidade nova. Os diálogos de "Trocar unidade" e "Cancelar negociação"
  precisam entrar no pen antes do código.

## Impacto no trabalho em andamento

- **Pablo:** a task da G05 continua (a tela é do Dono). A task 1 dele (prazo de 30 dias
  editável) continua, e a liberação sai do admin para o Dono. Os pedidos do titular (LGPD)
  ficam com o Dono. As "Telas de acesso" precisam do papel novo na tela 05.
- **Cauet:** Financiamento Caixa — abrir processo e registrar contrato agora aceitam o corretor.
- O botão "Trocar correspondente" da A05/A08 some com as telas; a redistribuição fica na
  equipe do Dono.

## Fora do escopo

- Visibilidade entre corretores (continua cada um com a sua carteira).
- Mudanças no app do cliente.
- Política de retenção de documentos.
