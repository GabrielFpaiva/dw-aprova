# Notificações — fila no Hub e e-mail por preferência

> Desenhado em 2026-09-21. Task:
> [API · Notificações: fila no Hub e e-mail por preferência](https://app.clickup.com/t/86e3b2yj9),
> parte 2 de 3 da antiga "Auditoria, notificações e rotinas periódicas". A parte 1
> (`2026-09-18-auditoria-design.md`, PR #36) está na `main`.
> Telas consumidoras: `G02` Central de notificações e `G04` Alertas por e-mail, em
> `design/dw-hub.pen` (tela 11 e 71 do `docs/dw-hub-wireframe-map.md`).

## O problema

O Hub precisa avisar a pessoa certa quando algo espera por ela — documento para revisar,
exigência da Caixa, interesse novo, solicitação para decidir — e, se ela quiser, por e-mail.
Hoje nada avisa ninguém: o único e-mail que sai é o convite.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Modelo de preferência | **o da `G04`**: o Hub recebe sempre; por tipo, só liga/desliga o **e-mail**; mais a frequência (`NA_HORA` ou `RESUMO_DIARIO`) | é o que o desenho aprovado mostra ("No Hub você continua vendo tudo"); a task falava em "Hub, e-mail ou os dois", texto anterior ao desenho |
| De onde nasce a notificação | **do evento de auditoria**, na mesma gravação e na mesma transação | a task pede ("o mesmo ponto que grava o `EventoAuditoria` decide se avisa alguém"); nenhum usecase muda, e ação desfeita não deixa aviso órfão |
| Quando o e-mail sai | **depois do commit**, pela linha já gravada (outbox) | e-mail é efeito externo: não pode segurar transação nem desfazer a ação se falhar; a linha pendente fica para a parte 3 reenviar |
| O que vai no e-mail | **título e link para o Hub, sem dado do cliente** | nome de cliente e texto da Caixa não saem para o provedor nem para a caixa de entrada; quem abre o Hub vê o detalhe com a permissão dele |
| Preferência sem linha salva | **todos os e-mails ligados, `NA_HORA`** | alerta que ninguém recebe é o risco maior; desligar é um clique na `G04` |

Descartados:

- **Cada usecase chama `notificar`**: são cinco pontos hoje e a lista cresce com as telas; é o
  mesmo "o próximo esquece" que a auditoria recusou.
- **Trigger no banco sobre `evento_auditoria`**: montar título, achar destinatário e ler
  preferência em PL/pgSQL tira a regra do TypeScript e dos testes que o time já tem.
- **Enviar o e-mail dentro da transação**: prende conexão durante chamada de rede, o mesmo
  motivo pelo qual a auditoria abandonou a transação em volta do `handle`.

## Os tipos e quem recebe

Os sete tipos da `G04` entram no enum, para a tela de preferências já funcionar inteira. Cinco
nascem nesta task, de ações que já existem. Os outros dois são rotinas — parte 3.

| Tipo | Nasce de | Destinatário |
|---|---|---|
| `DOCUMENTO_PARA_REVISAR` | `confirmar_anexo`, `confirmar_documento_do_onboarding` (só com `retomada: false`) | o correspondente da negociação do documento; sem negociação, sem correspondente ou com ele inativo, os administradores gerais — são os dois papéis que `AprovarDocumento` aceita |
| `PENDENCIA_DO_CORRESPONDENTE` | `registrar_retorno` com `tipoRetorno = EXIGENCIA` | o corretor da negociação; inativo, os administradores gerais |
| `RETORNO_DA_CAIXA` | `registrar_retorno` com `APROVACAO`, `RECUSA` ou `CONTRATO_EMITIDO` | o corretor da negociação; inativo, os administradores gerais |
| `INTERESSE_NOVO` | `registrar_interesse` | o corretor do interesse; sem corretor ou com ele inativo, os administradores gerais |
| `SOLICITACAO_ADMINISTRATIVA` | `abrir_solicitacao` | os administradores gerais |
| `PROCESSO_PARADO` | rotina diária | parte 3 |
| `CLIENTE_SEM_CONTATO` | rotina diária | parte 3 |

Regras que valem para todos:

- **Quem agiu não é avisado da própria ação.** O administrador que anexa um documento não recebe
  "documento para revisar" do que ele mesmo anexou.
- **Só usuário ativo recebe.** `usuario.ativo = false` sai da lista.
- **Uma notificação por destinatário por evento** — garantido por índice único, não por cuidado.
- A exigência gera só `PENDENCIA_DO_CORRESPONDENTE`, não também `RETORNO_DA_CAIXA`: um evento,
  um aviso por pessoa.

### Texto

Título e descrição são montados na gravação e guardados na linha — como o nome do autor no
evento de auditoria, a notificação conta o que era verdade quando nasceu. Seguem a `G02`:

| Tipo | Título | Descrição |
|---|---|---|
| `DOCUMENTO_PARA_REVISAR` | Documento para revisar | `{tipo do documento} de {cliente}, anexado por {autor}` · `enviado pelo cliente` quando o autor é o cliente |
| `PENDENCIA_DO_CORRESPONDENTE` | Retorno da Caixa com exigência | `{cliente} · a Caixa pediu correção` |
| `RETORNO_DA_CAIXA` | Financiamento aprovado · Financiamento recusado · Contrato emitido | `{cliente} · {empreendimento} · {bloco} · {número}` |
| `INTERESSE_NOVO` | Interesse novo | `{cliente} · {empreendimento} · {bloco} · {número}` |
| `SOLICITACAO_ADMINISTRATIVA` | Solicitação administrativa | `{autor} pediu {troca de unidade · cancelamento · liberação de acesso} para {cliente}` |

Cliente sem nome (o onboarding ainda não pediu) aparece como `Cliente sem nome`.

## As tabelas (migration 0016)

### `notificacao`

| Coluna | Tipo | Para quê |
|---|---|---|
| `id` | uuid | chave |
| `destinatario_id` | uuid, FK `usuario`, `ON DELETE CASCADE` | de quem é; usuário removido leva as próprias notificações |
| `tipo` | enum `tipo_notificacao` | um dos sete |
| `titulo`, `descricao` | text, não nulos | o texto da `G02`, congelado |
| `entidade`, `entidade_id` | text, uuid | para onde o clique leva — copiados do evento |
| `cliente_id` | uuid, anulável | idem |
| `evento_auditoria_id` | uuid, não nulo, FK `evento_auditoria` | a ação que gerou; o evento nunca é apagado, então a FK é segura |
| `lida_em` | timestamptz, anulável | nulo = não lida |
| `email` | enum `estado_email_notificacao` | `DESLIGADO` · `PENDENTE` · `AGUARDANDO_RESUMO` · `ENVIADO` · `FALHOU` |
| `email_tentado_em` | timestamptz, anulável | última tentativa de envio |
| `criada_em` | timestamptz, `now()` | quando |

- Único `(evento_auditoria_id, destinatario_id)`.
- Índices `(destinatario_id, criada_em)` para a lista da `G02`, parcial
  `(destinatario_id) WHERE lida_em IS NULL` para a contagem de não lidas, e parcial `(email)
  WHERE email IN ('PENDENTE','AGUARDANDO_RESUMO','FALHOU')` para a rotina da parte 3.
- RLS ligada, sem policy, como `evento_auditoria`. **Não** é append-only: `lida_em` e `email` mudam.

### `preferencia_notificacao`

| Coluna | Tipo | Para quê |
|---|---|---|
| `usuario_id` | uuid, PK, FK `usuario`, `ON DELETE CASCADE` | uma linha por usuário, só depois que ele salva a `G04` |
| `tipos_sem_email` | `tipo_notificacao[]`, default `{}` | lista de exclusão: tipo novo nasce ligado para todo mundo |
| `frequencia` | enum `frequencia_email`, default `NA_HORA` | `NA_HORA` · `RESUMO_DIARIO` |
| `atualizada_em` | timestamptz | quando |

### O estado do e-mail, decidido na gravação

```
tipo em tipos_sem_email          → DESLIGADO          (nunca sai)
frequencia = RESUMO_DIARIO       → AGUARDANDO_RESUMO  (a parte 3 manda às 8 h)
senão                            → PENDENTE → ENVIADO | FALHOU
```

A decisão é da hora em que a notificação nasce: mudar a preferência depois não reescreve as
que já existem.

## O mecanismo

Duas partes, como a auditoria: a gravação fica em `shared/notificacao`, e as telas ficam num
módulo `src/notificacao`.

**Na gravação (`shared/notificacao/derivar.ts`):** `gravarEventos`, logo depois de inserir o
evento, chama `derivarNotificacoes(evento, eventoId, autor, tx)`. Ela consulta
`REGRAS_POR_ACAO[acao]`: sem regra, não faz nada. Com regra, a regra lê o que precisa pela
mesma `tx` (negociação, cliente, unidade, administradores ativos), tira o autor, lê as
preferências, insere as linhas e devolve os ids das que ficaram `PENDENTE`. Tudo na transação
da ação: ela desfeita, as notificações somem junto, e nenhum e-mail sai para o que não aconteceu.

`shared/notificacao` lê as tabelas pelo schema do Drizzle, como `gravar.ts` já lê `usuario`. Não
importa nada de módulo — `shared` continua sem depender de `src/<módulo>`.

**Depois do commit (`Handler.execute`):** o `ExecutionContext` ganha `notificacoesPendentes`,
uma lista que **é herdada** por usecase aninhado (o contrário de `registroDeAuditoria`). O
primeiro `execute` da cadeia a encontrar o `ctx` sem lista cria uma; o `auditar` acrescenta os
ids que `gravarEventos` devolveu; no fim desse mesmo `execute`, num `finally`, o `Handler` chama
`DespachoDeNotificacoes.despachar(ids)`.

- O despacho relê as linhas pelo id com `email = 'PENDENTE'`: id de transação desfeita não
  existe mais e é ignorado sozinho — por isso ele roda também quando o `handle` lançou depois
  de uma transação curta já confirmada.
- Para cada linha: busca o e-mail do destinatário, chama o `EmailProvider`, marca `ENVIADO` ou
  `FALHOU` e grava `email_tentado_em`. **Nunca lança**: erro vira `FALHOU` e um log. A resposta da
  requisição não muda por causa do e-mail.
- Vale para usecase `'somente-leitura'` também, porque ele pode chamar um que registra
  (`pedir_liberacao_de_acesso` chama `AbrirSolicitacao`).
- Chamado com `ctx.tx` de fora e sem lista, o `execute` não despacha: quem abriu a transação
  ainda não confirmou. Hoje nenhum caminho chega aqui sem passar por um `execute` de fora; se
  aparecer um, as linhas ficam `PENDENTE` para a parte 3.

`DespachoDeNotificacoes` entra no `SHARED_REGISTRY`.

> **Revisado durante a implementação.** O `Handler` não recebe dependência por construtor e não
> sabe de qual container veio: em produção é o raiz, no teste é o filho do `TestBed`. Resolver do
> raiz dentro do `Handler` pegaria o `EmailProvider` errado nos testes. Por isso quem monta o
> container define o despacho em uso (`definirDespacho`): o `src/index.ts` na inicialização, e o
> `TestBed.create` com o do próprio container (ou nulo, quando o teste não registra o
> `SHARED_REGISTRY`, e aí as notificações ficam `PENDENTE`). É estado de módulo, como
> `eventosEmMemoria`. Sem despacho definido, o `Handler` registra um aviso no log.
>
> **Revisão de código (2026-09-21).** Três ajustes:
> - `definirDespacho` recebe uma **fábrica**, e o despacho nasce no primeiro envio. O
>   `ResendEmailProvider` lança no construtor sem `RESEND_API_KEY`; resolvê-lo na inicialização
>   derrubaria a API inteira. Se a fábrica falhar, as linhas ficam `PENDENTE` e o erro vai ao log.
> - Os envios saem **em paralelo**, cada um com limite de 10 s (`limiteDoEnvioMs`): a requisição
>   espera o despacho, e o `fetch` do Resend não tem timeout. Envio que estoura vira `FALHOU`, mas
>   pode ter chegado ao Resend — um reenvio da parte 3 duplicaria esse e-mail.
> - Responsável **inativo** (correspondente, corretor) passa o aviso aos administradores, como o
>   responsável ausente já passava. Sem isso, o filtro de ativos esvaziava a lista e o aviso sumia.

**Transação em memória.** Com a marca de `transacaoEmMemoria()` não há banco para achar
destinatário, e nenhuma ação que notifica roda com Mock — `derivarNotificacoes` não faz nada nesse
caso.

**O e-mail.** Assunto `DW Aprova · {título}`; corpo com o título, a frase "Você tem uma nova
notificação no DW Aprova" e o link `${HUB_URL}/dwhub/notificacoes` — a rota nasce com a tela `G02`; até lá o link cai no
Hub sem a página. Sem nome de cliente, sem descrição. Texto interpolado passa por escape de HTML.

## As rotas (`src/notificacao/handlers/internal.ts`)

Todas exigem sessão do Hub, com `papeis = PAPEIS_INTERNOS`. Cada usuário só enxerga as próprias:
o `destinatario_id` sai de `ctx.usuario`, nunca da entrada.

| Rota | Usecase | Auditoria |
|---|---|---|
| `GET /notificacoes?naoLidas=&tipos=&pagina=` | `ListarNotificacoes` — itens mais novos primeiro, e `contagem: { total, naoLidas, porTipo }` para as abas da `G02` | somente-leitura |
| `PATCH /notificacoes/:id/lida` | `MarcarNotificacaoComoLida` — notificação de outro dá `NOTIFICACAO_NAO_ENCONTRADA` (404), sem revelar que existe | `marcar_notificacao_como_lida` `{ retomada }` |
| `POST /notificacoes/lidas` | `MarcarTodasComoLidas` — o "Marcar todas como lidas" | `marcar_todas_como_lidas` `{ quantidade }` |
| `GET /notificacoes/preferencias` | `VerPreferencias` — `{ emailPorTipo: Record<tipo, boolean>, frequencia }`, com o default quando não há linha | somente-leitura |
| `PUT /notificacoes/preferencias` | `EditarPreferencias` — mesmo formato; grava `tipos_sem_email` como os tipos com `false` | `editar_preferencias_de_notificacao` `{ tiposSemEmail, frequencia }` |

Os agrupamentos das abas da `G02` (Documentos, Caixa, Solicitações) são apresentação: o front
soma `porTipo`. A API não inventa categoria.

**As três escritas são auditadas**, pela regra da parte 1 — "toda escrita". Marcar como lida
repete `retomada: true` quando a notificação já estava lida, pelo precedente de `iniciar_anexo`,
e marcar todas grava `quantidade`.

Uma versão intermediária desta spec, de 23/09, chegou a passar as duas marcações para
`'somente-leitura'` por causa do ruído que elas geram na A12. **Isso foi revertido no mesmo
dia**: a regra não ganha exceção, e o ruído é resolvido do lado de quem lê — ver "Observações
para o time decidir".

## Testes

1. **Banco** (`notificacao.constraints.test.ts`): o índice único recusa a segunda notificação do
   mesmo evento para o mesmo destinatário.
2. **Regras** (`shared/notificacao/derivar.test.ts`, com Postgres): cada uma das cinco ações gera o
   tipo e o destinatário da tabela; o autor não é avisado; usuário inativo não recebe; documento
   sem correspondente cai nos administradores; `retomada: true` não avisa ninguém.
3. **Preferência bloqueia o e-mail** *(critério da task)*: tipo em `tipos_sem_email` → a
   notificação existe no Hub com `DESLIGADO` e o `MockEmailProvider` não recebe nada.
   `RESUMO_DIARIO` → `AGUARDANDO_RESUMO`, também sem envio.
4. **Falha no e-mail não desfaz a ação** *(critério da task)*: com um `EmailProvider` que lança,
   um usecase de teste com o `name` de `abrir_solicitacao` responde com sucesso, a linha da ação e
   o evento estão gravados e a notificação fica `FALHOU` (`despacho.test.ts`).
5. **Ação desfeita não notifica:** erro depois do `auditar` → nenhuma notificação, nenhum e-mail.
6. **Usecases do módulo:** lista só as próprias, filtros e contagem; marcar a de outro dá 404;
   marcar todas; preferências com e sem linha.
7. **Guarda de cobertura** da parte 1 passa com as três ações novas em `DADOS_POR_ACAO`.
8. **Rotas** (`rotas.test.ts`): sem sessão dá 401; `CLIENTE` não entra.

Validação final: `bun run tsc`, `bun run lint` e `bun run test` com o Postgres local de pé.

## Fora desta task

- **Parte 3** ([86e3b2ykg](https://app.clickup.com/t/86e3b2ykg)): `PROCESSO_PARADO`,
  `CLIENTE_SEM_CONTATO`, o envio do resumo diário (`AGUARDANDO_RESUMO`), o reenvio de `PENDENTE` e
  `FALHOU`, e o disparo dos lembretes de visita que `visita_lembrete` já enfileira.
- **Telas `G02` e `G04`** no `packages/site`: tasks de tela.
- **Notificação para o cliente no app** (o mapa pede aviso após a decisão da solicitação): o
  serviço de push não foi escolhido, e `destinatario_id` aqui é sempre usuário do Hub.

## Observações para o time decidir

- ✅ **Duas perguntas diferentes, e as duas decididas em 23/09** (ver
  `docs/fluxo-do-correspondente-2026-09-23.md`). A versão de 21/09 as tratava como uma só, e
  daí veio a confusão que custou uma reescrita.

  **Onde mora o controle: na `G02`.** Marcar como lida é ato de quem lê a caixa de entrada, e
  a `G02` é a caixa de entrada. A API já a serve inteira — `PATCH /notificacoes/:id/lida`,
  `POST /notificacoes/lidas` e a `contagem` que as abas usam —, e o docstring de
  `ListarNotificacoes` descreve a `G02` com abas e contagem, ou seja, com a marcação dentro
  dela. A A12 nunca foi candidata a hospedar o controle.

  **Se o evento de auditoria continua existindo: continua.** Aqui a spec de 21/09 deixava a
  escolha em aberto, porque seguir "toda escrita" põe cada clique no sininho na trilha global.
  Ficou a primeira saída: **`MarcarNotificacaoComoLida` e `MarcarTodasComoLidas` seguem como
  `auditoria = 'registra'`**, como estão na `main` (`MarcarNotificacaoComoLida.ts:24` e
  `MarcarTodasComoLidas.ts:19`). **A regra "toda escrita é auditada" não ganha exceção** — o
  projeto não tem nenhuma, e a primeira não vai ser esta.

  **O ruído na A12 se resolve com filtro, não apagando o registro.** A A12 ganha filtro por
  tipo de evento, e as duas marcações ficam **escondidas por padrão**: quem investiga não
  tropeça nelas, e quem precisar delas ainda as encontra. `TrilhaDeAuditoriaInputSchema`
  (`:13-19`) já aceita `de`, `ate`, `autorId` e `papel`, então o que falta é o filtro por
  tipo — a tela já desenha os quatro chips, e três deles estão ligados na API. Está na task
  [`Hub · Filtros e busca do administrador`](https://app.clickup.com/t/86e3dbq8w).

  Por que esta saída e não a outra: apagar o evento resolve a tela e cria um buraco na trilha.
  A A12 existe para responder quem fez o quê, e "ninguém viu o aviso de documento devolvido"
  é exatamente o tipo de pergunta que se faz depois que algo deu errado. Um filtro esconde sem
  perder; um `'somente-leitura'` perde para sempre.
- **Administradores recebem o que fica sem dono** (documento sem correspondente, interesse sem
  corretor). Hoje são poucos; com vários administradores, todos recebem a mesma notificação.
- **`evento_auditoria_id` é obrigatório.** As rotinas da parte 3 são usecases que auditam, então
  têm evento. Se a parte 3 preferir notificação sem evento, a coluna vira anulável lá.
- **O e-mail não diz de quem é o assunto.** Protege o dado do cliente e custa um clique a mais.
  Se o time quiser o nome do cliente no e-mail, é trocar o corpo — a notificação já guarda o texto.
