# Task 63 · API + Hub · Atribuir lead ao corretor com aceite em 5 min

Da supertask da reunião de 29/09 (noite), frente E, decisões 4 e 6
(`2026-09-29-supertask-reuniao-gerente-design.md`). Absorve a task 51 ("Dar corretor a um cliente",
`2026-09-30-task-51-dar-corretor-a-um-cliente-design.md`). Depende da 60: sem a distribuição automática,
o cliente sem corretor ficava na fila do Gerente sem saída — **a 60 não vai à produção sem esta**.
Migration `0055_envio_de_lead`.

## Como era

- A A02 (`GET /hub/gerente/leads`) listava todo lead da imobiliária, só leitura. O cliente sem corretor
  (o do app sem link, o que o Gerente cadastrou) e o lead da captura (sem cliente, task 60) apareciam com
  "—" no corretor, e ninguém podia dar um corretor a eles.
- A única troca de corretor era a carteira inteira (`TransferirCarteira`, A11).

## O que muda

### Modelo (migration 0055)

Tabela nova `envio_de_lead`, uma linha por envio (decisão 6):

| Coluna | O quê |
|---|---|
| `id uuid` | |
| `ordem bigint` (identidade) | a ordem de nascimento: "o último envio do lead" é por ela (review da #189) |
| `lead_id → lead` | o lead enviado |
| `corretor_id → usuario` | para quem |
| `enviado_por → usuario` | o Gerente que enviou |
| `enviada_em`, `expira_em` | `expira_em = enviada_em + 5 min`, gravado (`CHECK expira_em > enviada_em`) |
| `aceita_em`, `recusada_em` | anuláveis; no máximo um dos dois (`CHECK`) |

Índices: `(lead_id, ordem)` (o último envio do lead) e `(corretor_id, expira_em)` parcial nos sem resposta
(a lista do corretor). O prazo entra no índice porque o expirado nunca ganha resposta e ficaria nele para
sempre; a B02 procura `expira_em > agora` (review do Codex na #189). O último envio era por `enviada_em` com o
uuid de desempate, e dois envios no mesmo milissegundo ficavam em ordem aleatória: o recusado mais velho podia
passar por último, com um vivo depois dele, e deixar mandar um segundo envio vivo.

`lead.responsavel_id → usuario`, anulável, com `CHECK lead_responsavel_so_na_captura (responsavel_id is
null or cliente_id is null)`. É **onde mora o responsável do lead da captura**, que não tem cliente
(ver "Decisões"). O lead com cliente continua com o responsável em `cliente.corretor_id` (decisão 4). Só
corretor ativo: o trigger `exigir_responsavel_ativo` (o molde do `exigir_corretor_ativo` da 0038, relendo o
usuário com `FOR SHARE`) recusa no insert e na troca (review da #189).

`tipo_notificacao` ganha `LEAD_ENVIADO`.

### A situação do envio, calculada na leitura

Sem rotina (decisão 6). Um envio está:

- `ACEITO` com `aceita_em`; `RECUSADO` com `recusada_em`;
- `AGUARDANDO` sem resposta e com `agora < expira_em`;
- `EXPIRADO` sem resposta e com `agora >= expira_em`.

A regra mora na entidade (`lead/entities/EnvioDoLead.ts`, `situacao(agora)`) e, nas leituras SQL, num
fragmento só (`ENVIO_AGUARDANDO` em `DrizzleLeiturasDoGerente`), com o `agora` da aplicação passado como
parâmetro — nunca o `now()` do banco (lista do review, seção 7, relógio do banco × da aplicação). A A02, a
lista do corretor e os usecases leem a mesma régua.

**Um envio vivo por lead**: enviar trava a linha do lead (`FOR UPDATE`) e recusa se o último envio ainda
está `AGUARDANDO`. Não há índice único que diga isso — "vivo" depende do relógio —, então a trava é a
garantia; o teste de corrida prova.

### Usecases e rotas (`lead/handlers/internal.ts`)

| Rota | Usecase | Papel | Erros |
|---|---|---|---|
| `POST /leads/:id/envios` `{ corretorId }` → 201 `{ envioId, expiraEm }` | `EnviarLead` | Gerente | `LEAD_NAO_ENCONTRADO` 404, `CORRETOR_INVALIDO` 422, `LEAD_FORA_DA_FILA` 409, `JA_E_O_RESPONSAVEL` 409, `ENVIO_EM_ANDAMENTO` 409 |
| `POST /leads/envios/:id/aceite` | `AceitarLead` | Corretor | `ENVIO_NAO_ENCONTRADO` 404, `ENVIO_EXPIRADO` 409, `ENVIO_JA_RESPONDIDO` 409, `LEAD_FORA_DA_FILA` 409 |
| `POST /leads/envios/:id/recusa` | `RecusarLead` | Corretor | `ENVIO_NAO_ENCONTRADO` 404, `ENVIO_EXPIRADO` 409, `ENVIO_JA_RESPONDIDO` 409 |

- **Enviar** (Gerente): o destino é corretor ativo (lido com `FOR SHARE`, como a `EscolherCorrespondente`:
  uma desativação ao mesmo tempo não deixa o envio com conta inativa); o lead está na fila do Gerente
  (estado da A02 e sem negociação viva: a mesma régua da A02); o destino não é já o responsável (sem evento
  vazio); não há envio aguardando. Serve o lead sem responsável **e** a redistribuição (decisão 4: muda o
  responsável, nunca o `corretor_origem_id`).
- **Aceitar** (o corretor do envio): dentro do prazo, sem resposta, com o lead ainda na fila. Grava o
  responsável: `cliente.corretor_id`, e com ele os interesses vivos e as visitas agendadas daquele cliente
  (o que a transferência da carteira move, só deste cliente: `CarteiraDoCorretor.transferirCliente`); no
  lead da captura, `lead.responsavel_id`. O lead não muda de estado nem de "esperando desde" (a pessoa
  espera há o mesmo tempo).
- **Recusar**: marca `recusada_em`; o lead fica na fila do Gerente, que manda a outro.
- Envio de outro corretor responde 404 (não conta que existe).

**Travas, na ordem do repo** (usuário → cliente → lead → envio; a transferência da carteira trava o
usuário e depois escreve no cliente; `AbrirLead`/`IniciarNegociacao`, o cliente e depois o lead):

- Enviar: destino (`FOR SHARE`) → lead (`FOR UPDATE`) → último envio.
- Aceitar: o próprio corretor (`FOR SHARE`, e reconfere que está ativo e é corretor) → cliente
  (`FOR NO KEY UPDATE`, `travarSemChave`) → lead → envio (`FOR UPDATE`). A linha do cliente é o recurso comum
  com a negociação que abre ao mesmo tempo (#151): uma espera a outra, e o aceite que chega depois dela vê a
  negociação e responde `LEAD_FORA_DA_FILA`. `NO KEY UPDATE`, e não `FOR UPDATE` (review da #189): o "Agendar
  visita" do corretor antigo trava o interesse e insere a visita, cuja FK pede `KEY SHARE` no cliente; com
  `FOR UPDATE`, e o aceite reescrevendo o interesse depois, era deadlock. O `NO KEY UPDATE` ainda espera o
  `FOR UPDATE` do `exigirCreditoLiberado` e do `AbrirLead`.
- **Quem esperou o aceite relê o alcance depois da trava** (review da #189). O `IniciarNegociacao` e o
  `AbrirNegociacaoDireta` conferiam o alcance do corretor antigo antes de esperar o cliente travado pelo
  aceite, e seguiam com o valor de antes: a negociação nascia em nome de quem já não era o responsável.
  Depois do `exigirCreditoLiberado` (cliente travado) os dois releem o interesse / o cliente e recusam com
  `INTERESSE_NAO_ENCONTRADO` / `CLIENTE_NAO_ENCONTRADO`. O `LeadRepository.findById` com a carteira (o
  "Registrar contato" e o "Encerrar") relê a carteira numa consulta nova depois do `FOR UPDATE OF lead`: a
  linha do lead volta relida depois da espera, a do cliente do join não.
- **A hora de depois das travas** (review do Codex na #189): o `EnviarLead` lê o relógio depois de travar o
  lead (o envio que esperou outro Gerente nascia com parte dos 5 minutos gastos), e o aceite e a recusa
  conferem o prazo com a hora de depois de travar o envio (o que esperou além do prazo responde
  `ENVIO_EXPIRADO`).
- Recusar: lead → envio.

**Corridas cobertas por teste** (Drizzle, uma transação aberta de fora): dois Gerentes enviando o mesmo
lead (um `ENVIO_EM_ANDAMENTO`); aceite × recusa do mesmo envio; aceite × negociação aberta pelo corretor
antigo. Aceite depois do prazo responde `ENVIO_EXPIRADO` (relógio da aplicação, `setSystemTime`).

### Notificação

`enviar_lead` avisa o corretor do envio com `LEAD_ENVIADO` ("Lead enviado a você · aceite em 5 minutos";
descrição com o nome do lead e o prazo). Tipo novo, e não um reaproveitado: nenhum dos existentes diz
"responda em 5 minutos", e a G04 separa a preferência (o corretor pode querer este e não o resumo do
resto). O link do e-mail (`caminhoNoHub`, entidade `lead`) leva o corretor e o Gerente à `/dwhub/leads`,
onde o envio está (ou já não está, se expirou: a B02 não mostra envio vencido). A expiração e a recusa
não notificam (não há rotina; o Gerente vê na A02, que é leitura viva).

`LEAD_ENVIADO` **não entra no resumo das 8 h** (`TIPOS_SO_NA_HORA`, review da #189): um aviso de 5 minutos
no resumo do dia seguinte não serve para nada. Com o resumo escolhido, ele sai na hora; desligado na G04, não
sai. A G04 só mostra a linha ao corretor, o único que o recebe (`tipoNaG04Do`); o `PUT` segue com o mapa
inteiro.

Auditoria: `enviar_lead` (`envioId`, `corretorId`, `corretorNome`, `expiraEm`), `aceitar_lead`
(`envioId`, `deId` — o responsável anterior, nulo sem ele), `recusar_lead` (`envioId`). Rótulos na A12.

### Leituras

- **A02** (`leadsDoGerente`): cada linha traz o responsável (`coalesce(cliente.corretor_id,
  lead.responsavel_id)`), o último envio que não foi aceito (`AGUARDANDO` com o prazo, `RECUSADO` ou
  `EXPIRADO`, com o nome do corretor) e `podeEnviar` (sem envio aguardando). O recusado e o expirado ficam
  na linha **por 24 h depois do fim** (a recusa ou o prazo) e somem antes se quem os recebeu é o responsável
  de hoje (review da #189: o "Rafael recusou" ficava para sempre). A troca de responsável não tem data
  gravada (a transferência da A11 não passa pelo envio), então o teto de 24 h é o limite de um aviso que o
  Gerente já teve tempo de ver; o aceito já some porque é o último envio. O filtro por corretor e o
  seletor contam o lead da captura pelo responsável. A leitura traz `paraEnviar`: os corretores ativos
  (id, nome, e-mail), para a escolha.
- **B02** (`leadsDoCorretor`): a fila passa a incluir o lead da captura de quem é responsável (nome e
  WhatsApp, CPF vazio, sem link para cliente). O CPF vem `''`, e não `null` (review da #189): o site de
  antes desta task faz `cpf.replace` na busca e quebrava; com `''` ele só mostra a célula vazia (o link ele
  já não monta sem `clienteId`).
- **O `agora` da leitura** (A02 e B02, review da #189): a tela conta o prazo do envio a partir dele. Traz `enviados`: os envios `AGUARDANDO` para ele com o lead
  ainda na fila do Gerente (a mesma régua do aceite), com o prazo.
- **Escopo do lead** (`LeadRepository.findById`/`findMany` com a carteira): o lead da captura do
  responsável entra, para "Registrar contato" e "Encerrar" funcionarem nele.
- **Carteira** (`CarteiraDoCorretor.tamanho`/`transferir`): o lead da captura conta e muda de mãos com a
  carteira (`leads` nas contagens e no `transferir_carteira`).

### Site

- **A02 do Gerente**: coluna "AÇÕES" com "Enviar" (sem responsável) ou "Redistribuir" (com), só com
  `podeEnviar`; a coluna do corretor diz "Aguardando Rafael · até 14:32", "Rafael recusou" ou "Rafael não
  respondeu". O diálogo "Enviar lead a um corretor" busca por nome ou e-mail (autocomplete sobre
  `paraEnviar`, sem ida à API por tecla), escolhe numa lista de opções (`radiogroup`) e envia. Sucesso:
  relê a A02 e só então fecha, com aviso verde. Recusa de linha velha (`ENVIO_EM_ANDAMENTO`,
  `LEAD_FORA_DA_FILA`, `LEAD_NAO_ENCONTRADO`) relê, fecha e deixa o erro sobre a lista;
  `CORRETOR_INVALIDO` e `JA_E_O_RESPONSAVEL` relêem e mantêm o diálogo com o erro.
- **B02 do corretor**: painel "Enviados pelo Gerente" acima da fila, com "Aceitar" e "Recusar" e o prazo
  ("expira em 3 min"). A linha some quando o prazo passa, sem esperar a API (o relógio da tela anda a cada
  segundo), para não oferecer ação que responde 409.
- **O relógio da tela é o do servidor** (review da #189): contado no relógio do aparelho, o corretor com o
  relógio 5 minutos adiantado nunca via envio nenhum. A02 e B02 usam `useAgoraDoServidor`: o `agora` da
  leitura mais o tempo que passou desde que ela chegou, pelo relógio monotônico (`performance.now()`). O
  "Enviar" da A02 segue o `podeEnviar` da API e volta quando o prazo passa nesse relógio (o do servidor, sem
  a latência da ida). Com a API de antes (sem `agora`), o relógio do aparelho. A B02
  entra nas `LEITURAS_VIVAS` (o envio novo aparece sem F5). Na fila, o lead da captura sai sem link e com
  o WhatsApp no lugar do CPF.
- G04: `LEAD_ENVIADO` ("Lead enviado", "O Gerente enviou um lead para você aceitar em 5 minutos").

## Decisões (por conta própria)

1. **Responsável do lead da captura em `lead.responsavel_id`**, só enquanto não há cliente (`CHECK`). A
   alternativa, exigir o vínculo com o cliente antes de atribuir, trava a fila: o CPF só vem quando um
   corretor fala com a pessoa, e para falar com ela o lead precisa de um corretor.
2. **O vínculo lead da captura ↔ cliente fica de fora** (não é pré-requisito do envio). A spec da 62
   (`2026-09-30-task-62-triagem-do-lead-design.md`, "Recomendação para a 63") propõe um "Vincular ao
   cliente" no lead da captura; esta task não o implementa, e o motivo é de escopo e de ordem, não de
   mérito:
   - o envio não precisa dele: o responsável do lead da captura mora em `lead.responsavel_id` (decisão 1),
     e o corretor que aceitou já registra contato e encerra na B02;
   - o caso difícil do vínculo — o CPF que já tem cliente **com** lead — funde dois leads: um deles encerra
     apontando para o outro, o que pede estado ou coluna nova (migration) e a migração da triagem, cujas
     colunas são da 0054 da 62, fora desta base;
   - ele muda o cadastro de cliente (CPF, escopo da carteira, `CLIENTE_JA_CADASTRADO`/`FORA_DA_CARTEIRA`)
     e pede tela na B02, que é outra PR revisável.

   **Proposta para a task do vínculo** (feita na task 75, `2026-09-30-task-75-vincular-lead-ao-cliente-design.md`,
   com diferenças: só o Gerente vincula, a fusão apaga o lead da captura, e o cliente de outro corretor é
   recusado): `VincularLeadAoCliente` (o responsável do
   lead da captura ou o Gerente), com o CPF e os dados do cadastro. Trava o lead e, pelo CPF, o cliente
   (ordem cliente → lead). CPF novo: cria o cliente (origem `HUB`, `corretor_id` = `lead.responsavel_id`) e
   grava `lead.cliente_id`, zerando `responsavel_id` na mesma escrita (o `CHECK
   lead_responsavel_so_na_captura` obriga). CPF com cliente sem lead: o lead da captura passa a ser dele; o
   `cliente.corretor_id` vazio recebe o responsável, e o preenchido por outro corretor responde
   `CLIENTE_FORA_DA_CARTEIRA` (o Gerente redistribui antes). CPF com cliente com lead: o da captura encerra
   com referência ao outro, e a triagem migra se o outro não tiver. Um envio aguardando do lead da captura
   segue valendo (aponta para `lead.id`). A lacuna LGPD da 60 (lead da captura fora dos fluxos do titular)
   **continua** até ele: a 61 segue sem ir à produção antes.
3. **Sem motivo no envio.** A 51 pedia motivo porque a troca era exceção; aqui é a operação do dia do
   Gerente. A auditoria guarda quem, para quem e quando.
4. **Aceitar com negociação aberta no meio do prazo é recusado** (`LEAD_FORA_DA_FILA`), e não move a
   negociação: o corretor antigo abriu a venda nos 5 minutos, e tomá-la dele seria a transferência de
   carteira, que é outra ação. A B02 do corretor novo já não mostra esse envio.
5. **CRECI na busca**: a coluna `usuario.creci` é da 64 (migration 0051, fora desta base). A busca da
   tela casa `creci` quando o item o trouxer (`corretoresQueCasam`), e o `paraEnviar` da API ganha
   `creci` no `select` quando a 64 entrar — uma linha em `DrizzleLeiturasDoGerente` e o campo no schema.
6. **Desativar o corretor com envio aguardando**: o envio fica até expirar (no máximo 5 min) e o Gerente
   manda a outro depois. Cancelar envio não existe.

## Fica de fora

- O vínculo lead da captura ↔ cliente (decisão 2, com a proposta) e a lacuna LGPD da 60.
- Fila do dia (B01) do corretor: não mostra envio nem o lead da captura de que ele é responsável (o item
  da fila exige `clienteId`). O envio chega por notificação e pela B02; o lead da captura está na B02.
- Aviso ao Gerente na recusa e na expiração (sem rotina; a A02 relê sozinha).
- Filtros "sem corretor" / "aguardando aceite" na A02: são da 72.
- Pen: o diálogo de envio, a coluna de ações da A02 e o painel de enviados da B02 não existem no pen
  (entram como divergência documentada; o Chromium da régua não roda aqui).

## Merge com a 62

A 62 (#187) extraiu a régua da A02 como `NA_FILA_DO_GERENTE` em `DrizzleLeiturasDoGerente`; esta task a
extraiu como `LEAD_NA_FILA_DO_GERENTE` em `hub/repositories/envioDoLead.ts`, porque a B02 (os envios) também
a usa. No merge, fica uma só (a desta task, importada pelas duas leituras e pela lista de triagens da 62), e
o `exists` do seletor de corretores da 62 passa a contar o responsável (`coalesce(c.corretor_id,
l.responsavel_id)`, `left join` no cliente). A 62 sugere que o envio não encerre a delegação da triagem: é o
que acontece aqui (nenhum código desta task toca a triagem).

A 62 põe as colunas da triagem no próprio `lead` (sem tabela nova com FK). No merge, conferir que a ordem das
travas continua **usuário → cliente → lead → envio**: um usecase da triagem que trave o lead não pode travar
o cliente depois (o aceite trava o cliente e depois o lead), e quem grava na triagem com o lead travado pelo
`findById` com a carteira passa pela releitura do alcance depois da trava (review da #189).

## Migration

`0055_envio_de_lead` (journal `when` 1790746800000): `CREATE TABLE IF NOT EXISTS envio_de_lead` com FKs,
índices e `CHECK`s em blocos `DO`; `lead.responsavel_id` (`ADD COLUMN IF NOT EXISTS`, FK e `CHECK` em
`DO`); `ALTER TYPE tipo_notificacao ADD VALUE IF NOT EXISTS 'LEAD_ENVIADO'`; a função `exigir_responsavel_ativo` e os
triggers `lead_responsavel_ativo_ins`/`_upd` (`CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`). Da review da
#189: a coluna `ordem` (identidade) e os índices `(lead_id, ordem)` e `(corretor_id, expira_em)`; no banco de
quem rodou a primeira versão, `ADD COLUMN IF NOT EXISTS` e `DROP INDEX IF EXISTS` dos dois índices antigos.
Idempotente; nada a converter
(toda linha tem `responsavel_id` nulo). A API do lote lê a tabela e a coluna na A02 e na B02: sem a 0055,
as duas dão 500. Vai com o lote, **antes** de a API subir. Depende da 0050 (`lead.cliente_id` anulável).

## Pronto quando

- Entidade `EnvioDoLead` (situação pelo relógio, aceitar/recusar, prazo) com teste.
- `EnviarLead`, `AceitarLead`, `RecusarLead` (Mock e integração), com as corridas acima e a notificação.
- Repositórios Drizzle e Mock; contrato de `transferirCliente`; o lead da captura no escopo e na carteira.
- A02 e B02 com o envio; rotas com a tabela de papéis.
- Site: libs com teste (situação do envio, busca do corretor, erros, prazo), A02 e B02, e2e mockado.
