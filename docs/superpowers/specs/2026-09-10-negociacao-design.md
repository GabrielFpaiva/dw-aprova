# Interesse, negociação e solicitações — design

**Task:** `API · Negociação e solicitações administrativas` — id do ClickUp a confirmar quando a cota liberar
**Escrito em:** 2026-09-10 · **Branch:** `feat/negociacao`, saindo de `main`

Três agregados numa spec só porque são um fluxo só: o interesse nasce no app, morre quando a
negociação começa, e a negociação só muda de unidade ou termina antes da hora por decisão do
administrador. Separá-los em três tasks faria a primeira entregar uma fila que não converte,
e a segunda mexer de novo em tudo que a primeira escreveu.

O recorte foi decidido em 10/09 junto com quatro escolhas de produto que este documento
registra: o interesse nasce no app, as oito etapas do fluxo comercial do Hub se dividem
quatro e quatro entre interesse e negociação, a solicitação de troca pré-bloqueia a unidade
nova, e a negociação passa a carregar o correspondente.

## O que esta task cobre

`Interesse`, `Negociacao` e `Solicitacao` na API, com rotas internas para o Hub e duas rotas
externas para o app. Nenhuma tela: o Hub não tem rota `/dwhub` ainda e `packages/app` não
existe. As telas 24 a 36 do `docs/dw-hub-wireframe-map.md` são as consumidoras.

Não cobre `Visita`, `Documento`, `ProcessoCaixa`, `Notificacao` nem `EventoAuditoria`. Cada
um tem seção própria em "Fora de escopo", com o que fica devendo.

## 1. Interesse

Módulo `packages/api/src/interesse/`, no molde de `jornada`.

Tabela `interesse`: `id`, `clienteId`, `unidadeId`, `corretorId`, `estado`, `observacao`,
`criadoEm`, `encerradoEm`.

### Estados

```
RECEBIDO ──► CONTATO_REALIZADO ──► VISITA_AGENDADA ──► UNIDADE_ESCOLHIDA ──► CONVERTIDO
    │                │                    │                    │
    └────────────────┴────────────────────┴────────────────────┴──► NAO_SELECIONADO
```

Avançar é linear — não se pula etapa, porque a barra de progresso da tela 25 mente se puder.
`CONVERTIDO` e `NAO_SELECIONADO` são terminais; só `IniciarNegociacao` produz o primeiro.

### O interesse não toca no estoque

A unidade continua `DISPONIVEL` com N interesses em cima. É a linha que separa este agregado
do próximo, e é regra de negócio da DW: `Tenho interesse` não reserva nada, senão o primeiro
curioso trava o apartamento para todo mundo.

### Índice único parcial

`(clienteId, unidadeId)` onde o estado não é terminal. O mesmo cliente não mantém dois
interesses vivos na mesma unidade — duplo toque no botão do app reproduz isso no primeiro
dia. A violação vira `INTERESSE_JA_REGISTRADO`, não 500.

Ele é parcial de propósito: interesse encerrado precisa continuar existindo, e o cliente
que voltar à mesma unidade meses depois abre um novo.

### `corretorId` é copiado, não derivado

Sai do dono da carteira do cliente no momento do registro e não é relido depois. Se o
cliente for redistribuído, a fila de quem atendeu não se reescreve para trás — o histórico
diz quem atendeu, não quem atenderia hoje.

### Usecases

| Usecase | `papeis` | Rota |
|---|---|---|
| `RegistrarInteresse` | `CLIENTE` | `POST /interesses` (externa) |
| `ListarInteresses` | `CORRETOR`, `ADMIN_GERAL` | `GET /interesses` (interna) |
| `AvancarInteresse` | `CORRETOR`, `ADMIN_GERAL` | `PATCH /interesses/:id/etapa` |
| `EncerrarInteresse` | `CORRETOR`, `ADMIN_GERAL` | `POST /interesses/:id/encerrar` |

O cliente só cria para si: o `clienteId` sai do `ctx`, nunca do corpo. Aceitar o id no corpo
deixaria qualquer cliente autenticado registrar interesse no nome de outro.

A leitura reusa `escopoDe()` de `cliente/objects/EscopoDeClientes` — o corretor alcança sua
carteira, o `ADMIN_GERAL` alcança tudo. Aquele objeto foi escrito em 08/09 prevendo
exatamente este reuso; o comentário no topo dele cita `Interesse` pelo nome.

`RegistrarInteresse` exige a unidade em `DISPONIVEL`. Registrar interesse em unidade já
negociada produziria fila que o corretor não tem como atender.

### O que `VISITA_AGENDADA` é, e o que não é

É etapa, não agendamento. O agregado `Visita` — telas 26 e 27, evento no Google Agenda, push
24h e 2h antes — não entra aqui. O corretor marca a etapa à mão e a visita real fica na task
dela. Quem ler o enum sem este parágrafo vai supor que existe uma data guardada em algum
lugar; não existe.

## 2. Negociação

Módulo `packages/api/src/negociacao/`.

Tabela `negociacao`: `id`, `clienteId`, `unidadeId`, `corretorId`, `interesseId`,
`correspondenteId` (nulo), `etapa`, `criadaEm`, `encerradaEm`, `motivoEncerramento`.

### Etapas

```
INICIADA ──► FINANCIAMENTO_EM_ANDAMENTO ──► CONTRATO_ASSINADO ──► IMOVEL_ENTREGUE
    │                    │                          │
    └────────────────────┴──────────────────────────┴──► CANCELADA
```

`IMOVEL_ENTREGUE` e `CANCELADA` são terminais.

### A etapa comanda o estoque

| Etapa | Unidade |
|---|---|
| `INICIADA` | `DISPONIVEL → EM_NEGOCIACAO` |
| `CONTRATO_ASSINADO` | `EM_NEGOCIACAO → RESERVADA` |
| `IMOVEL_ENTREGUE` | `RESERVADA → VENDIDA` |
| `CANCELADA` | qualquer um deles → `DISPONIVEL` |

`FINANCIAMENTO_EM_ANDAMENTO` não move a unidade: ela já está `EM_NEGOCIACAO` e continua.

Cada transição grava `unidade_historico` na mesma transação da mudança de estado, como a
spec de `Empreendimento e Unidade` exige. A unidade é movida pelo método da entidade
`Unidade`, que já impõe a máquina — a negociação decide *quando*, nunca *se pode*.

Este mapa é a decisão mais fácil de contestar do documento. `RESERVADA` poderia significar
"financiamento aprovado" em vez de "contrato assinado"; escolhi contrato porque é o evento
que a DW tem como observar sem depender de dado da Caixa, que é de outra sprint.

### Dois índices únicos parciais, ambos onde a etapa não é terminal

- **`unidadeId`** — uma negociação ativa por unidade. É a regra que o
  `docs/dw-hub-infra-backlog.md` manda garantir no banco, e a spec de estoque diz
  explicitamente que ela mora aqui.
- **`clienteId`** — uma negociação ativa por cliente. A tela 20 do Hub é "negociação ativa",
  no singular, e o app mostra uma. Se a DW admitir um cliente negociando dois imóveis ao
  mesmo tempo, este índice cai e nada mais no desenho muda.

### `IniciarNegociacao`

`papeis`: o corretor dono da carteira do cliente, e o `ADMIN_GERAL`. Tudo numa transação:

1. Carrega o interesse; exige `UNIDADE_ESCOLHIDA`. Interesse em qualquer outra etapa
   responde `INTERESSE_NAO_ESTA_PRONTO` — iniciar negociação antes de o cliente escolher é
   como o estoque trava sem motivo.
2. Move a unidade para `EM_NEGOCIACAO` e grava o histórico.
3. Insere a negociação em `INICIADA`.
4. Chama `EscolherCorrespondente` passando o `ctx` recebido, para que a escolha rode na
   mesma transação.
5. Encerra como `NAO_SELECIONADO` os outros interesses vivos **do mesmo cliente** e os
   interesses vivos **de outros clientes nesta unidade**; marca o de origem `CONVERTIDO`.
6. Devolve o id.

**`SEM_CORRESPONDENTE_DISPONIVEL` não aborta.** A negociação nasce com `correspondenteId`
nulo e entra na fila de decisão do administrador. É o comportamento que o próprio
`EscolherCorrespondente` documenta: atribuir a alguém inativo para "não travar" manda o
processo para quem não vai olhar para ele. Abortar seria pior ainda — o cliente escolheu o
imóvel e a venda pararia porque a equipe interna está incompleta.

### A corrida é arbitrada pelo índice, não pelo `SELECT`

Dois corretores com clientes diferentes clicando na mesma unidade leem "disponível" antes de
qualquer um gravar. Quem decide é o único parcial de `unidadeId`: a violação é capturada e
vira `UNIDADE_JA_EM_NEGOCIACAO`, que é resposta de negócio, não 500. Mesmo padrão do
`IniciarJornada`, mesma função `ehViolacaoDeUnicidade`, com a constraint nova registrada em
`shared/db/UniqueViolation`.

### O que muda fora deste agregado

Três coisas que hoje estão escritas para um mundo sem `Negociacao`:

1. **`DrizzleProcessosDoCorrespondente`** passa a contar negociações abertas com
   correspondente atribuído, e `transferir` vira `UPDATE` em lote de `correspondenteId` na
   mesma transação. Sai da carga zero. O teste de atomicidade do lote, hoje provado só
   contra o mock, é reescrito em modo `integration` — a pendência que o design de
   `Usuario e equipe` deixou anotada em 09/09.
2. **`escopoDe()` no módulo `cliente`**: o `CORRESPONDENTE` deixa de alcançar ninguém e passa
   a alcançar os clientes das negociações atribuídas a ele. O teste que hoje afirma 403 para
   o correspondente afirma o oposto, e o comentário que diz "é aqui que a mudança entra
   quando eles nascerem" sai junto.
3. **`ListarEquipe`** para de mostrar carga zero para todo mundo, sem que uma linha dela mude.

### Usecases

| Usecase | `papeis` | Rota |
|---|---|---|
| `IniciarNegociacao` | corretor da carteira, `ADMIN_GERAL` | `POST /negociacoes` |
| `ListarNegociacoes` | escopo por papel | `GET /negociacoes` |
| `ObterNegociacao` | escopo por papel | `GET /negociacoes/:id` |
| `AvancarEtapa` | corretor da carteira, `ADMIN_GERAL` | `PATCH /negociacoes/:id/etapa` |
| `ObterMinhaNegociacao` | `CLIENTE` | `GET /negociacao` (externa) |

`ObterMinhaNegociacao` devolve o que a tela do app mostra: etapa, unidade, valor e última
atualização. Não devolve nome do correspondente, dados internos da equipe nem qualquer campo
que o cliente não veria numa conversa com o corretor. Rota no singular porque o índice único
de `clienteId` garante uma só.

`AvancarEtapa` não produz `CANCELADA`. Cancelar depois de iniciada passa pela seção 3 — é
justamente a decisão que a DW quis nas mãos do administrador.

## 3. Solicitação

Módulo `packages/api/src/solicitacao/`.

Tabela `solicitacao`: `id`, `negociacaoId`, `tipo`, `solicitanteId`, `motivo`, `estado`,
`unidadeNovaId` (nulo fora da troca), `decisorId`, `motivoDecisao`, `criadaEm`, `decididaEm`.

**Tipos:** `TROCA_DE_UNIDADE` e `CANCELAMENTO`.
**Estados:** `PENDENTE → APROVADA | RECUSADA | CANCELADA`.

`motivo` é obrigatório na abertura e `motivoDecisao` é obrigatório na recusa. A fila da tela
34 sem motivo vira uma lista de decisões que ninguém consegue explicar depois.

### A liberação não é solicitação

O `docs/dw-hub-infra-backlog.md` lista "troca, cancelamento e liberação" neste agregado.
Liberar unidade bloqueada é ação direta do `ADMIN_IMOVEIS` sobre o estoque, já coberta pela
task de `Empreendimento e Unidade`, e não tem duas partes para arbitrar. Fica de fora por
decisão, não por esquecimento.

### A troca pré-bloqueia a unidade nova

Decidido em 10/09. Ao solicitar, numa transação: exige a unidade nova `DISPONIVEL`, move para
`EM_NEGOCIACAO` com histórico, insere a solicitação `PENDENTE`. A negociação continua
apontando para a unidade antiga, que segue bloqueada.

Aprovar, então, **nunca falha por estoque**: reaponta `negociacao.unidadeId` para a nova e
devolve a antiga para `DISPONIVEL`, na mesma transação. É a troca atômica que o backlog de
infra exige. Recusar ou cancelar devolve a **nova** para `DISPONIVEL` e deixa a negociação
onde estava.

A alternativa era bloquear só no deferimento. Ela não prende estoque, mas move o risco para o
pior momento: o admin aprova uma troca que falha porque outro corretor levou a unidade
enquanto a solicitação esperava, e quem explica isso ao cliente é o corretor.

O custo desta escolha, dito com clareza: **duas unidades ficam fora do estoque enquanto o
administrador não decide.** Três guardas seguram isso:

- **único parcial em `negociacaoId` onde `PENDENTE`** — uma solicitação aberta por
  negociação. Ninguém empilha bloqueios pedindo três trocas seguidas.
- **único parcial em `unidadeNovaId` onde `PENDENTE`** — dois corretores não pré-bloqueiam a
  mesma unidade nova. O perdedor recebe `UNIDADE_JA_EM_NEGOCIACAO`, mesmo tratamento de
  violação do `IniciarNegociacao`.
- **`CancelarSolicitacao` pelo solicitante** — a saída sem passar pelo administrador, para a
  troca pedida por engano.

Expiração automática de solicitação esquecida exige agendamento, que é `pg_cron` e é o item
10 do backlog de infra. Fora desta task; a fila do administrador mostra a idade da
solicitação, e por ora é isso que segura.

### O cancelamento não mexe em estoque na abertura

A unidade segue `EM_NEGOCIACAO` até a decisão. Aprovar leva a negociação a `CANCELADA` e a
unidade a `DISPONIVEL`; recusar deixa tudo como estava. Os interesses encerrados quando a
negociação começou **não ressuscitam** — quem perdeu a unidade já foi avisado, e ressuscitar
interesse morto encheria a fila do corretor de gente que seguiu a vida.

### Quem decide

`ADMIN_GERAL`. O `ADMIN_IMOVEIS` cuida do estoque, e a decisão aqui é comercial mesmo quando
move unidade: aprovar uma troca é decidir sobre a venda, não sobre o apartamento. Se na DW
quem despacha essa fila for o administrador de imóveis, é uma linha no `papeis` do handler.

### Usecases

| Usecase | `papeis` | Rota |
|---|---|---|
| `AbrirSolicitacao` | corretor da carteira | `POST /negociacoes/:id/solicitacoes` |
| `ListarSolicitacoes` | `ADMIN_GERAL`, corretor (as suas) | `GET /solicitacoes` |
| `AprovarSolicitacao` | `ADMIN_GERAL` | `POST /solicitacoes/:id/aprovar` |
| `RecusarSolicitacao` | `ADMIN_GERAL` | `POST /solicitacoes/:id/recusar` |
| `CancelarSolicitacao` | o solicitante | `POST /solicitacoes/:id/cancelar` |

## Erros

`DomainErrors`, lançados pelas entidades:

- `TRANSICAO_DE_INTERESSE_INVALIDA` — origem e destino no payload
- `TRANSICAO_DE_NEGOCIACAO_INVALIDA` — idem
- `SOLICITACAO_JA_DECIDIDA`
- `MOTIVO_OBRIGATORIO`

`ApplicationErrors`, lançados pelos usecases, com o status HTTP que o handler mapeia:

- `INTERESSE_JA_REGISTRADO` — 409
- `INTERESSE_NAO_ESTA_PRONTO` — 409
- `UNIDADE_JA_EM_NEGOCIACAO` — 409
- `UNIDADE_INDISPONIVEL` — 409
- `CLIENTE_JA_NEGOCIA` — 409
- `SOLICITACAO_PENDENTE_EXISTE` — 409
- `INTERESSE_NAO_ENCONTRADO`, `NEGOCIACAO_NAO_ENCONTRADA`, `SOLICITACAO_NAO_ENCONTRADA` — 404

## Testes e validação

Teste antes da implementação nas entidades e nos usecases, como manda o `CLAUDE.md`. Mock e
Drizzle por repositório, com o contrato compartilhado testado nos dois.

Os mocks copiam na escrita e na leitura pelo caminho do `restore`, como o
`MockJornadaRepository` passou a fazer. Guardar o objeto vivo faz o mock afirmar persistência
que o banco não daria.

**Três testes rodam em modo `integration`, contra o Postgres da 5437, porque mock não arbitra
corrida:**

1. Dois `IniciarNegociacao` simultâneos na mesma unidade: um vence, o outro recebe
   `UNIDADE_JA_EM_NEGOCIACAO`.
2. Duas solicitações de troca simultâneas para a mesma unidade nova: idem.
3. `RedistribuirProcessos` em lote com a tabela `negociacao` real — o teste que o design de
   `Usuario e equipe` deixou devendo.

Migration `0009` com as três tabelas, os cinco índices únicos parciais e as FKs.

## Fora de escopo, registrado

- **`Visita`** — `VISITA_AGENDADA` é etapa sem data guardada. Telas 26 e 27 ficam sem API.
- **`Notificacao`** — o cliente deveria receber aviso no app após a decisão do administrador.
  O agregado não existe, e inventá-lo aqui recriaria a taxonomia dupla que a auditoria do
  board desfez em 08/09.
- **`EventoAuditoria`** — as transições gravam `unidade_historico`, que já é append-only.
  A auditoria consultável da tela A12 continua na fila.
- **`Documento` e o acesso de 30 dias** — a regra de LGPD que encerra o acesso do corretor 30
  dias depois do fim da negociação depende de `AcessoDocumento`. A negociação passa a ter
  `encerradaEm`, que é a data de que aquela regra vai precisar.
- **`ProcessoCaixa`** — o correspondente fica na negociação por ora. Quando o processo
  nascer, `ProcessosDoCorrespondente` passa a contá-lo e a contagem migra.
- **Expiração de solicitação parada** — depende de `pg_cron`, item 10 do backlog de infra.

## Ordem de implementação

1. `Interesse` inteiro — não depende de nada que não exista.
2. `Negociacao`, que consome o interesse e move a unidade.
3. As três mudanças fora do agregado: port, `escopoDe()`, teste do lote em `integration`.
4. `Solicitacao`, que consome a negociação.

O interesse primeiro porque é o único dos três que pode ser provado sozinho. Se o recorte
precisar encolher no meio do caminho, ele é o corte natural.
