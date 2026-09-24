# Pedidos do titular — entrega 1: fila e atendimento

> Desenhado em 2026-09-23. Task: [LGPD · Pedidos do titular](https://app.clickup.com/t/86e34a927).
> Telas: `A15` (fila, nó `LlKRv`) e `A16` (detalhe, nó `prOQ7`) em `design/dw-hub.pen`, commit
> `c24b276`. Os diálogos que o pen não traz (ver "As telas") são desenhados nesta entrega, no mesmo
> arquivo e com os mesmos componentes.
> Perguntas ao P.O. e respostas: seção "Decisões do P.O.", no fim.

## O problema

Se o cliente pede cópia dos dados, correção ou eliminação, hoje não existe onde registrar o pedido
nem como responder no prazo da LGPD. As regras de 03/09 (`docs/dw-hub-wireframe-map.md`, "Regras de
LGPD") protegem o documento — download com finalidade, acesso do corretor que expira, auditoria —
mas deixaram de fora o canal do titular.

## A divisão em três entregas

A task inteira é grande demais para uma spec. Cada entrega tem spec, plano e implementação próprios:

1. **Fila e atendimento** (esta spec): o pedido, o prazo de 15 dias com pausa, o histórico, a
   resposta enviada e anexada, e a execução dos dois tipos simples — "com quem compartilhamos" e
   correção.
2. **Cópia dos dados**: PDF legível e `.zip` dos arquivos com marca d'água, entregues por link de
   validade curta ao e-mail cadastrado.
3. **Eliminação**: documento por documento, com motivo para manter; anonimização do cadastro; aviso
   ao correspondente e ao corretor para apagarem as cópias fora do Hub.

**Os quatro tipos já entram na fila na entrega 1**, para o prazo começar a contar desde já. Pedido
de cópia ou de eliminação pode ser registrado, confirmado, pausado, comentado e respondido à mão;
o que só chega com as entregas 2 e 3 é a execução automática.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde mora | **agregado novo `titular/`**, entidade `PedidoDoTitular` | `solicitacao/` é pedido interno do corretor sobre uma negociação, sem prazo, pausa nem titular; misturar confundiria os dois |
| Quem é o titular | **sempre uma linha de `cliente`** | o lead aponta para `cliente` (`lead.cliente_id`), então cliente e lead estão cobertos (P.O. 1.4); a equipe fica fora |
| Histórico | **tabela própria `evento_pedido_titular`, append-only** | comentário e resposta carregam dado pessoal, e a `evento_auditoria` proíbe dado sensível em `dados`; a entrega 3 vai anonimizar o cadastro e não pode esbarrar numa tabela imutável cheia de nome e e-mail |
| O que a auditoria recebe | **só a ação, o id do pedido, o tipo e o motivo** — nenhum texto, nenhum valor corrigido | a regra de `shared/auditoria/acoes.ts`: auditoria sem dado sensível |
| Correção no histórico | **só os nomes dos campos corrigidos**, nunca o valor antigo | o valor antigo numa tabela imutável seria dado pessoal que ninguém consegue apagar depois |
| Prazo | **`vence_em` gravado**, `recebido_em + 15 dias`, empurrado pelo tempo de cada pausa | a fila ordena por índice; dias corridos (P.O. 3.1) |
| Identidade | **etapa própria**, com o meio obrigatório | o pen mostra "Identidade confirmada" e "Em análise" com datas diferentes; o prazo corre desde o recebimento, mesmo antes da confirmação |
| Resposta ao titular | **o Hub envia por e-mail (Resend)**, depois do commit | o texto anexado ao pedido é o texto que saiu; a entrega 2 precisa do mesmo canal para o link da cópia |
| Titular sem e-mail | a resposta **exige o canal por onde foi entregue fora do Hub** | é a única saída que não passa pelo e-mail; fica registrada |
| Aviso ao correspondente (P.O. 5.2) | **tipo novo `AVISO_LGPD`, obrigatório**: sempre na central (`G02`) e sempre por e-mail, sem chave na `G04` | cumpre obrigação legal e fica registrado; não pode ser desligado. A entrega 3 reusa o tipo para o "apague as cópias" |
| Endereço (P.O. 5.1) | **coluna nova `cliente.endereco`**, texto livre, anulável | o cadastro não guardava endereço; decisão de 23/09 de criar o campo agora. Passa a entrar na cópia (entrega 2) e na anonimização (entrega 3) |
| Quinto motivo de recusa | **`IDENTIDADE_NAO_CONFIRMADA`**, além dos quatro da 6.2 | sem ele, o pedido de quem some sem provar quem é ficaria pausado para sempre. Acréscimo nosso, não do P.O. |
| "Exportar" da A15 | **fora** | o botão está escondido no pen (`enabled: false`, nó `bj7rb`) |

## O modelo

### `pedido_titular`

| Coluna | Observação |
|---|---|
| `id` | uuid |
| `cliente_id` | FK `cliente`, not null |
| `tipo` | `COPIA` · `CORRECAO` · `ELIMINACAO` · `COMPARTILHAMENTO` |
| `estado` | `RECEBIDO` · `IDENTIDADE_CONFIRMADA` · `EM_ANALISE` · `AGUARDANDO_TITULAR` · `RESPONDIDO` · `RECUSADO` |
| `canal` | `WHATSAPP` · `EMAIL` · `TELEFONE` — por onde o pedido chegou (P.O. 1.1: só a DW registra) |
| `descricao` | o que o titular pediu, nas palavras dele. Obrigatória |
| `recebido_em` | quando o titular pediu. O admin informa; padrão "agora"; não pode ser futuro |
| `vence_em` | `recebido_em + 15 dias` + a soma das pausas |
| `meio_confirmacao` | `CONTATO_CADASTRADO` · `DOCUMENTO_CONFERIDO`; nulo até a confirmação. Não se guarda cópia do documento (P.O. 1.3) |
| `pausado_em`, `estado_antes_da_pausa` | preenchidos só em `AGUARDANDO_TITULAR` |
| `motivo_recusa` | `NEGOCIACAO_EM_ANDAMENTO` · `PROCESSO_NA_CAIXA` · `CONTRATO_COM_GUARDA` · `OBRIGACAO_LEGAL` · `IDENTIDADE_NAO_CONFIRMADA`; só em `RECUSADO` |
| `resposta_email` | `PENDENTE` · `ENVIADO` · `FALHOU` · `SEM_EMAIL`; nulo até responder ou recusar |
| `resposta_canal` | `WHATSAPP` · `TELEFONE` · `PRESENCIAL`, só com `SEM_EMAIL` |
| `registrado_por` | FK `usuario` |
| `encerrado_em` | quando virou `RESPONDIDO` ou `RECUSADO` |
| `created_at`, `updated_at` | |

CHECKs no banco, para a regra não depender só da entidade:
- `pausado_em` e `estado_antes_da_pausa` preenchidos se e somente se `estado = AGUARDANDO_TITULAR`;
- `motivo_recusa` preenchido se e somente se `estado = RECUSADO`;
- `encerrado_em` e `resposta_email` preenchidos se e somente se o estado é final;
- `resposta_canal` preenchido se e somente se `resposta_email = SEM_EMAIL`;
- `meio_confirmacao` preenchido quando o estado é `IDENTIDADE_CONFIRMADA`, `EM_ANALISE` ou
  `RESPONDIDO`, e quando é `RECUSADO` por qualquer motivo que não `IDENTIDADE_NAO_CONFIRMADA`.
  Em `RECEBIDO` fica nulo; em `AGUARDANDO_TITULAR`, depende de onde a pausa saiu.

Índices: `(estado, vence_em)` para a fila; `cliente_id`. RLS ligado sem policy, como o resto.

### `evento_pedido_titular`

Append-only pelo mesmo trigger de `evento_documento` (`bloquear_alteracao_append_only`).

| Coluna | Observação |
|---|---|
| `id`, `pedido_id` (FK), `em` | |
| `tipo` | `RECEBIDO` · `IDENTIDADE_CONFIRMADA` · `ANALISE_INICIADA` · `PAUSADO` · `RETOMADO` · `COMENTARIO` · `DADOS_CORRIGIDOS` · `AVISO_ENVIADO` · `RESPONDIDO` · `RECUSADO` · `RESPOSTA_REENVIADA` |
| `autor_id` | FK `usuario` |
| `texto` | o comentário, o que se espera do titular na pausa, ou a resposta enviada. Nulo nos demais |
| `dados` | jsonb: o meio de confirmação, os **nomes** dos campos corrigidos, o id do destinatário do aviso, o motivo da recusa |

A resposta ao titular é o `texto` do evento `RESPONDIDO` ou `RECUSADO` — é o "a resposta enviada
fica anexada ao pedido" (P.O. 8.1). O resultado do envio vive em `pedido_titular.resposta_email`,
porque o evento é imutável e o envio acontece depois do commit.

### `cliente.endereco`

`varchar(300)`, anulável. Só a correção preenche nesta entrega. A entidade `Cliente` ganha
`corrigirDados({ nome?, email?, telefone?, endereco? })`, com a mesma normalização do
`CadastrarCliente` (telefone só dígitos, e-mail em minúsculas). CPF não se corrige (P.O. 5.1).

### `tipo_notificacao` ganha `AVISO_LGPD`

Fora de `G04`: a derivação decide o e-mail como `PENDENTE` sem ler a preferência. Não entra nas
chaves de preferência nem no resumo das 8 h.

## A máquina de estados

```
RECEBIDO ──confirmar identidade──▶ IDENTIDADE_CONFIRMADA ──iniciar análise──▶ EM_ANALISE
   │                                   │          │                             │  │
   │                                   │          └──recusar──▶ RECUSADO ◀──────┘  └──responder──▶ RESPONDIDO
   │                                   │
   └──────────── pausar ───────────────┴──────────── pausar ─────────────── (de EM_ANALISE também)
                                            ▼
                                   AGUARDANDO_TITULAR ──retomar──▶ estado anterior
                                            │
                                            └──recusar (só IDENTIDADE_NAO_CONFIRMADA)──▶ RECUSADO
```

- **Pausar** vale em `RECEBIDO`, `IDENTIDADE_CONFIRMADA` e `EM_ANALISE`. Guarda o estado de onde saiu.
- **Retomar** volta ao estado guardado e faz `vence_em += agora − pausado_em` (P.O. 3.2).
- **Recusar** vale em `IDENTIDADE_CONFIRMADA` e `EM_ANALISE`. De `RECEBIDO`, ou de
  `AGUARDANDO_TITULAR` **pausado a partir de `RECEBIDO`**, só com o motivo
  `IDENTIDADE_NAO_CONFIRMADA` — é o titular que não provou quem é. Pausado depois da identidade
  confirmada, não se recusa da pausa: retoma-se e recusa pelo motivo real (decisão da review do #63,
  24/09). Recusar a partir da pausa encerra a pausa: `vence_em` não muda mais, porque o pedido
  terminou.
- **Responder** só em `EM_ANALISE`.
- **Comentar** em qualquer estado, inclusive encerrado.
- **Corrigir dados** só em `EM_ANALISE` e só em pedido `CORRECAO`. Pode ser feito mais de uma vez
  antes de responder.

Cada transição recebe `agora` como parâmetro (padrão `new Date()`), como `AcessoAoDocumento`, para o
teste do prazo não depender da hora da máquina. As leituras usam o `Relogio` do `hub/`. O dia é contado no fuso `America/Fortaleza`, o mesmo do carimbo da
`C07`: "vence em 2 dias" compara datas civis desse fuso.

## A API

Todos os usecases de escrita: `papeis = [Papel.ADMIN_GERAL]`, `auditoria: 'registra'`.

| Usecase | Rota | O que faz |
|---|---|---|
| `RegistrarPedido` | `POST /titular/pedidos` (201) | `clienteId`, `tipo`, `canal`, `descricao`, `recebidoEm?` |
| `ConfirmarIdentidade` | `POST /titular/pedidos/:id/identidade` | `meio` |
| `IniciarAnalise` | `POST /titular/pedidos/:id/analise` | — |
| `PausarPedido` | `POST /titular/pedidos/:id/pausa` | `texto`: o que se espera do titular |
| `RetomarPedido` | `POST /titular/pedidos/:id/retomada` | — |
| `ComentarPedido` | `POST /titular/pedidos/:id/comentarios` | `texto` |
| `CorrigirDados` | `POST /titular/pedidos/:id/correcao` | `nome?`, `email?`, `telefone?`, `endereco?` — pelo menos um |
| `ResponderPedido` | `POST /titular/pedidos/:id/resposta` | `texto`, `canal?` (obrigatório se o titular não tem e-mail) |
| `RecusarPedido` | `POST /titular/pedidos/:id/recusa` | `motivo`, `complemento`, `texto`, `canal?` |
| `ReenviarResposta` | `POST /titular/pedidos/:id/reenvio` | só com `resposta_email = FALHOU` |

**`CorrigirDados` e o aviso.** Se o cliente tem negociação ativa (etapa fora de
`ETAPAS_ENCERRADAS`) com `correspondente_id`, o evento de auditoria `corrigir_dados_do_titular`
deriva um `AVISO_LGPD` para o correspondente — com a regra de sempre: responsável inativo passa aos
administradores. O histórico do pedido ganha `DADOS_CORRIGIDOS` e, havendo aviso, `AVISO_ENVIADO`
com o id do destinatário. O aviso diz **quais campos** mudaram, não os valores; o correspondente
abre o cliente para ver.

**`ResponderPedido` com "com quem compartilhamos".** O texto fixo vem da leitura do detalhe
(`respostaSugerida`), preenchido no diálogo; o admin pode editar antes de enviar:

> Seus dados pessoais e os documentos que você enviou são compartilhados com a Caixa Econômica
> Federal, para a análise de crédito do financiamento imobiliário. Não compartilhamos seus dados
> com mais ninguém.

**O envio.** Depois do commit, como `shared/notificacao/despacho.ts`: e-mail para `cliente.email`
pelo `EmailProvider` (Resend), com prazo de 10 s. Sucesso grava `ENVIADO`; falha grava `FALHOU`, e o
pedido continua encerrado — a resposta existe, o que falhou foi a entrega. `ReenviarResposta` tenta
de novo e registra `RESPOSTA_REENVIADA`. Titular sem e-mail: `canal` obrigatório,
`resposta_email = SEM_EMAIL`, nada é enviado.

O e-mail tem assunto fixo ("Resposta ao seu pedido sobre dados pessoais — DW Imóveis"), o texto da
resposta e, na recusa, o motivo por extenso seguido do complemento (P.O. 6.2: o motivo vai na
resposta).

**Leituras**, em `hub/`, no padrão das A01–A12 (`LeiturasDoHub`, SQL direto, sem Mock):

| Usecase | Rota | Para |
|---|---|---|
| `FilaDePedidosDoTitular` | `GET /hub/admin/pedidos-do-titular?aba=&tipo=&busca=` | A15 |
| `TitularesParaPedido` | `GET /hub/admin/pedidos-do-titular/titulares?busca=` | a busca do diálogo de registro: nome (contém) ou CPF (dígitos exatos), até 10 |
| `DetalheDoPedidoDoTitular` | `GET /hub/admin/pedidos-do-titular/:id` | A16 |

`/titulares` é registrada antes de `/:id`.

A fila devolve:
- os indicadores — abertos (e quantos aguardam o titular), vencem em até 3 dias (e a data do mais
  próximo), respondidos no mês civil (e quantos recusados);
- as contagens das abas — Todos, Abertos, Aguardando titular, Respondidos, Recusados;
- as linhas, ordenadas: abertos não pausados por `vence_em`; depois os pausados por `pausado_em`;
  depois os encerrados por `encerrado_em` decrescente. Cada linha: titular (nome, e se é lead),
  tipo, canal, `recebido_em`, prazo (dias restantes, "pausado" ou nulo se encerrado), estado e
  `resposta_email`.

"Lead" na linha: o cliente tem `lead` e nunca teve negociação.

O detalhe devolve o pedido, o titular (nome, CPF mascarado, e-mail e telefone para o diálogo de
correção, `temEmail`, se é lead), `temProcessoAtivo` (para o aviso do diálogo de correção),
`respostaSugerida` e o histórico com o nome do autor de cada evento.

**Erros**

| Código | HTTP |
|---|---|
| `PEDIDO_NAO_ENCONTRADO`, `CLIENTE_NAO_ENCONTRADO` | 404 |
| `PEDIDO_EM_ESTADO_INVALIDO` | 409 |
| `RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO` | 409 |
| `CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO` | 409 |
| `CORRECAO_SEM_CAMPOS` | 422 |
| `RECEBIDO_EM_NO_FUTURO` | 422 |
| `RESPOSTA_SEM_CANAL` | 422 |
| `REENVIO_SEM_FALHA` | 409 |

**Auditoria.** Entram em `DADOS_POR_ACAO`: `registrar_pedido_titular` `{ tipo, canal }`,
`confirmar_identidade_do_titular` `{ meio }`, `iniciar_analise_do_pedido`, `pausar_pedido_titular`,
`retomar_pedido_titular`, `comentar_pedido_titular`, `corrigir_dados_do_titular` `{ campos }`,
`responder_pedido_titular` `{ email }`, `recusar_pedido_titular` `{ motivo, email }`,
`reenviar_resposta_ao_titular`. Entidade `pedido_titular`, `cliente_id` preenchido. Nenhum texto.

## As telas

Hub do administrador geral, rota `/dwhub/pedidos-do-titular` e `/dwhub/pedidos-do-titular/[id]`,
com `ExigePapel papeis={['ADMIN_GERAL']}`. O item de menu entra na `Navbar` do admin.

**Do pen, implementadas pela régua de fidelidade:**
- **A15** inteira, menos o "Exportar" escondido. Linha abre a A16; "Registrar pedido" fica na
  navbar, como no desenho.
- **A16**: cabeçalho, quadro "Pedido", histórico com "Comentar", "Recusar pedido" e "Enviar
  resposta". Os blocos "Documentos do titular" e "Cópias fora do Hub" são da entrega 3; até lá, a
  coluna esquerda de todo pedido que não é correção mostra a descrição do pedido.

**Desenhadas nesta entrega**, no `dw-hub.pen`, com os componentes e o padrão de diálogo que o pen
já usa (fundo escurecido e diálogo da B03/B06, `C · Campo`, `C · Botão`, `C · Selo`):

| Nó | O que é |
|---|---|
| `A15.1` | Registrar pedido: busca do titular, tipo, canal, recebido em, descrição |
| `A16.1` | Confirmar identidade: contato cadastrado ou documento conferido |
| `A16.2` | Pausar: o que se espera do titular |
| `A16.3` | Pedido de correção: coluna esquerda com nome, e-mail, telefone e endereço; aviso de que o correspondente será avisado quando há processo ativo |
| `A16.4` | Enviar resposta: texto (pré-preenchido em "com quem compartilhamos"); canal de entrega quando não há e-mail |
| `A16.5` | Recusar: motivo, complemento, texto da resposta |
| `A16.6` | Estados do cabeçalho: a ação principal por estado ("Confirmar identidade", "Iniciar análise", "Pausar" / "Retomar", "Responder" / "Recusar") e o selo "envio falhou" com "Reenviar" |

Cada tela e diálogo tem story com dado fixo e `parameters.fidelity = { pen }`. Grupo novo `titular`
no `fidelity.config.json`; a entrega fecha com `bun fidelity --group titular` saindo com código 0.

## Testes

Teste antes da implementação, na entidade e nos usecases.

- **`PedidoDoTitular`**: cada transição válida e cada inválida; `vence_em` = recebido + 15 dias;
  a pausa empurra o vencimento exatamente pelo tempo pausado, inclusive em duas pausas; recusar da
  pausa só com `IDENTIDADE_NAO_CONFIRMADA`; responder exige `EM_ANALISE`; correção só em
  `CORRECAO`.
- **Usecases** (Mock): o evento de histórico certo para cada ação; auditoria sem texto nenhum;
  `AVISO_LGPD` só com negociação ativa e correspondente; e-mail depois do commit, com `FALHOU` e
  `SEM_EMAIL`; `RESPOSTA_SEM_CANAL`.
- **Drizzle**: os CHECKs; o trigger append-only de `evento_pedido_titular`; a ordem da fila.
- **`cobertura.test.ts`**: as ações novas.
- **Notificação**: `AVISO_LGPD` ignora a preferência e sai `PENDENTE`.

O banco de teste é Postgres compartilhado com schema próprio (`tests/setup.ts`, `TESTE_NA_NUVEM=1`).
A bateria desta entrega roda num schema só dela, para não truncar a de outra sessão.

## Fora de escopo

- **Cópia dos dados** — entrega 2.
- **Execução da eliminação**, anonimização, aviso para apagar cópias fora do Hub — entrega 3.
- **Conta de acesso do cliente.** O P.O. (6.1) diz que a eliminação desativa a conta; o cliente não
  tem conta hoje (`shared/auth/tokenDeCliente.ts`, token de 30 min). Resolver na entrega 3.
- **"Exportar"** da A15 — escondido no pen.
- **Alerta de prazo** e indicador na A01 — P.O. 3.3 e 8.3: por enquanto não.
- **Formulário público** — P.O. 1.1.
- **Política de retenção** — P.O. 7.1: sai sem, guarda por tempo indeterminado. Quem define e até
  quando está pendente com a DW.

## O que a implementação mudou

- **`evento_pedido_titular.ordem`** (identity): dois eventos da mesma ação têm o mesmo `em` — a
  correção e o aviso —, e ordenar só por `em` embaralhava o histórico. A leitura ordena por
  `em, ordem`.
- **O aviso da correção vai ao correspondente e ao corretor** da negociação ativa, os que estiverem
  ativos; nenhum dos dois, aos administradores gerais. Quem corrigiu sai da lista. Quem resolve é
  `avisadosDaCorrecao` (`shared/notificacao/regras.ts`), chamado pelo usecase **antes** de gravar o
  histórico: `AVISO_ENVIADO` só existe quando alguém foi avisado de fato, e guarda os papéis
  ("Correspondente e corretor avisados"). A auditoria leva `{ campos, avisados }` (ids), e a regra
  só repassa a lista. Pedido da orquestração de 23/09 (spec `hub-sem-admin`).
- **`QUEM_ATENDE_O_TITULAR`** (`titular/papeis.ts`, e o equivalente em `rotulosDoPedido.ts` no site)
  concentra o papel: na fase 2 de hub-sem-admin o administrador geral vira o Dono, e a troca é uma
  linha.
- **`exigirCorrecaoEmAnalise()`** é público na entidade: o usecase confere o pedido antes de mexer
  no cadastro, que é outro agregado.
- **Situação do titular** no detalhe (`DetalheDoPedidoDoTitular.titular.situacao`): negociação ativa
  e etapa, processo mais recente na Caixa, contrato assinado em qualquer negociação, corretor (o da
  negociação, ou o da carteira) e correspondente — é com isso que quem atende justifica uma recusa.
- **Telas desenhadas nesta entrega**, com os nós do pen: `A15.1` j7t56h, `A16.1` c41Nn, `A16.2`
  YnG4w, `A16.3` B4eprU, `A16.4` RJzqU, `A16.5` rSouz, `A16.6` LLkFO, `A16.7` iYymZ, `A16.8`
  aF8MN (comentário interno, que o pen não tinha), o bloco "Situação do titular" nas A16 e
  `G · Menu do perfil` cjkut. A entrada da A15 é o menu do avatar, cujos itens por papel o
  `ExigePapel` fornece por contexto.
- **Recusa de titular sem e-mail** pede o canal de entrega, como a resposta.
- **Review do #63 (24/09):** o reenvio vale também para a resposta que ficou `PENDENTE` além de
  `ENVIO_ESQUECIDO_MS` (60 s), e o passo depois do commit nunca vira 500 — falhou, fica `PENDENTE`;
  a A16 mostra "Envio pendente" com "Reenviar resposta". O log do envio leva só o código do erro. O
  `AVISO_LGPD` aponta para o **cliente** (`Aviso.alvo`), que corretor e correspondente abrem, e o
  papel de cada avisado vem do cadastro. A leitura troca `temProcessoAtivo` por `negociacaoAtiva`,
  pelo critério do aviso, e a nota da correção diz quem será avisado. O cliente da correção é lido
  com `FOR UPDATE`. No A15.1, o pedido de **hoje** não manda `recebidoEm` (a API usa o instante do
  registro; o meio-dia de hoje seria futuro de manhã). O menu do avatar lê o papel em
  `GET /equipe/me` quando abre, e não depende mais do `ExigePapel` — o item aparece na A01.

## Decisões do P.O. (23/09)

| # | Pergunta | Resposta |
|---|---|---|
| 1.1 | Por onde entra | Só a DW registra, sem formulário |
| 1.2 | Quem atende | Só o admin geral, sem papel de DPO |
| 1.3 | Identidade | Campo obrigatório: contato cadastrado ou documento conferido; sem cópia do documento |
| 1.4 | Quem é titular | Cliente e lead; equipe fora |
| 2.1 | Tipos | Cópia, correção, eliminação e "com quem compartilhamos" (resposta fixa: a Caixa) |
| 3.1 | Prazo | 15 dias corridos para todos |
| 3.2 | Pausa | Sim, em "aguardando titular" |
| 3.3 | Alerta | Nenhum; fila ordenada pelo prazo e indicador "vencem em até 3 dias" |
| 4.1–4.4 | Cópia | Tudo, inclusive quem acessou; PDF e `.zip`; link curto ao contato cadastrado; com marca d'água — entrega 2 |
| 5.1 | Correção | Nome, e-mail, telefone e endereço; CPF não |
| 5.2 | Aviso | Correspondente avisado se o processo está ativo, e o aviso fica registrado |
| 5.3 | Arquivo errado | É o reenvio normal, não pedido do titular |
| 6.1–6.6 | Eliminação | Entrega 3 |
| 7.1 | Retenção | Sai sem política; quem define e até quando: a confirmar |
| 8.1 | Histórico | Recebido, identidade confirmada, em análise, respondido/recusado com motivo, comentários; a resposta fica anexada |
| 8.2 | Telas | A15 e A16 no pen |
| 8.3 | Painel | Não por enquanto |
