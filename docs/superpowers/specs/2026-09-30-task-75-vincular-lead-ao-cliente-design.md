# Task 75 · API + Hub · Vincular o lead da captura ao cliente

Task nova da supertask da reunião de 29/09 (noite), acrescentada pelo Gabriel em 30/09 (sem card no ClickUp
ainda). Parte da proposta da spec da 63 ("Decisões", item 2: `VincularLeadAoCliente`) e da recomendação da
62 ("Vínculo lead ↔ cliente"), e fecha a lacuna LGPD que a 60 e a 61 deixaram em "Fica de fora".
Migration `0060_pedido_do_lead_da_captura`.

## Por que

A 60 fez todo cliente entrar por um lead e abriu a captura (`POST /leads/captura`: nome e WhatsApp,
`lead.cliente_id` nulo). Dois buracos:

1. **O lead da captura e o cliente do CPF que chega depois não se ligavam.** O corretor que falou com a
   pessoa cadastrava o cliente (com lead próprio), e o lead da captura ficava na fila do Gerente para sempre,
   com a origem (campanha, anúncio, link) e a triagem separadas do cliente.
2. **LGPD: o lead da captura estava fora dos fluxos do titular.** A busca da A15.1 procurava só em
   `cliente`, a cópia lia o lead por `cliente_id`, e `PedidoDoTitular.clienteId` não era anulável. É o
   pré-requisito duro da 61 (`CAPTURA_LIGADA`) em produção.

## O que muda

### Modelo (migration 0060)

`pedido_titular` ganha `lead_id → lead` (índice próprio), e `cliente_id` perde o `NOT NULL`.
`CHECK pedido_titular_um_titular`: um dos dois, nunca os dois. É a mudança mínima: o titular é um cliente
**ou** o lead da captura sem cliente. A entidade (`PedidoDoTitular`) confere o mesmo no `registrar` e no
`restore` (`PEDIDO_SEM_TITULAR` / `PEDIDO_CORROMPIDO`) e expõe `titular` (`{ tipo: 'CLIENTE' | 'LEAD', id }`).
Quando o lead ganha cliente, os pedidos dele **passam ao cliente** na mesma transação
(`passarDoLeadAoCliente`): o pedido aponta sempre para onde estão os dados da pessoa, e nenhuma leitura
precisa resolver "o lead que virou cliente".

Nada muda em `lead` nem em `envio_de_lead`: a fusão apaga o lead da captura (ver "Decisões").

### `POST /leads/:id/vinculo` — `VincularLeadAoCliente` (Gerente)

`{ cpf }` ou `{ clienteId }` (a sugestão do mesmo WhatsApp) → 200 `{ leadId, clienteId, clienteNovo,
fundido }`. Só o lead da captura sem cliente, na fila do Gerente (a régua da A02, conferida com o lead
travado). Três casos, pelo CPF:

| CPF | O que acontece |
|---|---|
| sem cliente | o cliente nasce (`origem = HUB`) com o nome e o WhatsApp da captura, o corretor = o responsável do lead; o lead ganha o cliente |
| cliente sem lead | o lead da captura passa a ser o dele |
| cliente com lead | **fusão** (`Lead.fundir`): fica o lead do cliente; o da captura é apagado |

- **O responsável** (decisão 4 e `CHECK lead_responsavel_so_na_captura`): o `lead.responsavel_id` sai do lead
  e vira o `cliente.corretor_id` do cliente sem corretor, com o que está vivo dele
  (`CarteiraDoCorretor.transferirCliente`, como o aceite da 63). Cliente de **outro** corretor com o lead de
  alguém: `CLIENTE_DE_OUTRO_CORRETOR` (409), nada gravado — o Gerente manda o lead ao corretor do cliente
  antes (ver "Decisões").
- **Na fusão**, do lead da captura vêm: a origem **inteira do mais antigo** dos dois (campanha, anúncio, link,
  canal e corretor de origem juntos — "gravada uma vez" é a do primeiro contato, e misturar campos contaria
  uma chegada que não houve), **salvo com o cliente que já tem corretor**, em que fica a origem que aponta
  para ele (a da captura só se a do lead do cliente não aponta), senão a do lead do cliente, sem o corretor
  de origem que não é o do cliente (decisão 8, review da #197); o nome e o WhatsApp deixados na captura, se o do cliente não tem; o estado **mais adiantado**
  do atendimento (`NOVO` → `CONTATO_PENDENTE` → `CONTATO_REALIZADO` → `EM_AVALIACAO`; o `RECUPERADO` do lead do
  cliente fica, com o rastro; o `SEM_POSSIBILIDADE` cede ao estado da captura — decisão 9), e com ele a espera
  (`updated_at`); a triagem mais recente; a delegação viva, se o do cliente não tem. Os envios ao corretor
  (`envio_de_lead`) passam ao lead do cliente com a ordem de nascimento. A regra mora na entidade.
- **Com envio aguardando** resposta, no lead da captura ou no do cliente: `ENVIO_EM_ANDAMENTO` (409). O
  aceite gravaria o responsável no lugar que o vínculo muda; a espera é de 5 minutos no máximo.
- Recusas: `LEAD_NAO_ENCONTRADO`/`CLIENTE_NAO_ENCONTRADO` 404, `LEAD_JA_VINCULADO`, `LEAD_FORA_DA_FILA`,
  `ENVIO_EM_ANDAMENTO`, `RESPONSAVEL_MUDOU`, `CLIENTE_DE_OUTRO_CORRETOR` 409; sem CPF nem cliente (ou os
  dois), CPF inválido: 400.
- **Auditoria** `vincular_lead`, no lead que ficou e no `cliente_id`: `leadDaCapturaId` (é por ele que a
  trilha de antes do vínculo se acha depois da fusão), `clienteNovo`, `fundido`, `responsavelId`,
  `corretorDoClienteId`, `pedidosDoTitular` e `envios` (contagens). Sem CPF, nome nem telefone. Rótulo na A12
  ("Lead da captura vinculado ao cliente · cliente cadastrado pelo CPF" / "· unido ao lead que o cliente já
  tinha").

**Travas, na ordem** — pedido do titular → usuário → cliente → lead → envio:

1. os pedidos do titular do lead (`travarDoLead`, `FOR UPDATE`): a correção do contato do lead
   (`CorrigirDados`) trava o pedido e depois o lead; travar o lead antes fechava o círculo (o teste de
   corrida dava `deadlock detected` sem esta trava);
2. o responsável da captura com `FOR SHARE` (a saída dele espera ou é esperada; só corretor ativo recebe o
   cliente; o `cliente.corretor_id` gravado toma `KEY SHARE` na linha dele);
3. o cliente com `FOR NO KEY UPDATE` (`travarSemChave`, como o aceite da 63): serializa com o `AbrirLead` e
   com a negociação que abre (`FOR UPDATE`), sem fechar ciclo com a visita que o corretor agenda (a FK dela
   pede `KEY SHARE`). O cliente novo do CPF entra pelo `insertOrFind`: o mesmo CPF chegando pelo app ao mesmo
   tempo acha o que ficou, e o vínculo segue com ele (e funde, se ele trouxe lead);
4. o lead da captura (`FOR UPDATE`), **relido**: o lead lido antes sem trava diz só quem travar; o
   responsável que mudou na espera (um aceite, a saída do corretor) é `RESPONSAVEL_MUDOU`, e o lead que ganhou
   cliente é `LEAD_JA_VINCULADO`. Depois, o lead do cliente (`findByClienteIdForUpdate`);
5. a hora do prazo do envio é lida depois das travas; o corretor do cliente é relido depois da trava do
   cliente.

O `AceitarLead` ganhou a conferência do outro lado: o lead que ganhou cliente enquanto o aceite esperava é
`LEAD_FORA_DA_FILA` (o vínculo recusa envio aguardando, então isso só acontece com os relógios de duas
instâncias discordando no limite do prazo; sem a conferência, o responsável ia para o lugar errado e o
aceite dava 500).

**Corridas cobertas por teste** (Drizzle, uma transação aberta de fora): dois Gerentes vinculando o mesmo
lead; o aceite que termina enquanto o vínculo espera; o aceite no limite do prazo depois do vínculo; o
`AbrirLead` do cliente ao mesmo tempo (o vínculo espera e funde); a saída do responsável; a correção do
contato (pedido → lead). A prova do vermelho foi feita tirando cada conferência.

### Os fluxos do titular alcançam o lead da captura

- **A15.1 (busca do "Registrar pedido")**: com `comLeads=true`, a busca traz também o lead da captura sem
  cliente, pelo nome ou pelo WhatsApp (8 dígitos ou mais, contidos), sem CPF. O lead com cliente não aparece
  como lead (ele é o cliente). **Site de antes, API nova**: sem o parâmetro, a busca é a de antes, só
  clientes, no formato de antes (o site de antes montaria "CPF null" e mandaria `clienteId` nulo).
- **`RegistrarPedido`**: `clienteId` ou `leadId`. O lead é lido travado; se já tem cliente (a busca estava
  velha), o pedido vai ao cliente. Evento `registrar_pedido_titular` com `leadId` e sem `cliente_id`.
- **A15 (fila) e A16 (detalhe)**: o lead aparece com o nome e o WhatsApp, sem CPF, como lead; a busca da
  fila acha pelo WhatsApp também. No detalhe, `leadId`, `cpf: null`, sem "Abrir cliente", e a situação é o
  responsável do lead (o lead não negocia).
- **Cópia dos dados**: `dadosDoTitular(titular)`. Do lead sem cliente: o cadastro com o nome e o WhatsApp
  (sem CPF; "Como chegou: pela página de contato do site"), o acompanhamento comercial (origem, campanha,
  anúncio, link, triagem e descrição), o registro de ações (os eventos do lead e dos pedidos dele, pelo índice
  da entidade) e os pedidos com as respostas; o resto vai vazio, e o PDF diz "nada registrado". A cópia do
  cliente passa a levar o nome e o WhatsApp deixados na captura (no lead) e o que se fez **antes do
  vínculo**: os eventos do lead dele, do lead da captura fundido (achado pelo `vincular_lead`) e dos pedidos
  que passaram a ele — eventos sem `cliente_id`, que a leitura por `cliente_id` perdia.
- **Correção** (`CorrigirDados`): do lead, o nome e o WhatsApp, no próprio lead (`corrigirContato`,
  `gravarContato`); e-mail e endereço são `CAMPO_FORA_DO_LEAD` (422), e o WhatsApp de outro lead da captura é
  `TELEFONE_DE_OUTRO_LEAD` (409 — é a mesma pessoa, a vincular). Ninguém a avisar. A A16 mostra só os dois
  campos. Do cliente vinculado, a correção do nome e do telefone alcança também a cópia deixada na captura,
  que ficou no lead dele e a cópia dos dados mostra (`corrigirCopiaDoContato`, review da #194); o aviso
  "atualize no banco" sai só pelo que mudou no cadastro (`noCadastro` no evento), porque a cópia no lead nunca
  vai à Caixa.
- **Resposta e recusa**: o lead não tem e-mail; a resposta sai pelo canal que quem atende informa
  (`SEM_EMAIL`), e a cópia vai pelo "Copiar link", como a do cliente sem e-mail.
- **Eliminação**: hoje, para o cliente, é o pedido `ELIMINACAO` registrado, confirmado, analisado e
  respondido (ou recusado) à mão — a execução (apagar documento por documento, anonimizar o cadastro, avisar
  quem tem cópia) é a entrega 3 da spec dos pedidos do titular, que espera o P.O. O lead da captura passa a
  ter **o mesmo caminho**: o pedido de eliminação dele se registra e se responde. A entrega 3, quando vier,
  precisa cobrir o lead da captura: apagar (ou anular) `nome`, `telefone`, `link`, `observacao` e
  `triagem_descricao` — o que pede afrouxar o `CHECK lead_tem_contato` para o lead eliminado e tirá-lo da
  fila do Gerente — e os envios dele ficam (não têm dado pessoal).

### Leituras da A02

Cada linha ganha `podeVincular` (o lead da captura sem envio aguardando: a régua do usecase) e
`mesmoWhatsApp` (o cliente mais antigo com o mesmo `telefone`, só no lead da captura).

A fila do dia do corretor (B01) já tratava como "Lead sem contato desde a captura" o lead com `telefone` ou
`link` (`DA_CAPTURA`), que até aqui só o lead sem cliente tinha — e esse nunca entrava na B01. O lead
vinculado (ou fundido) guarda o contato e o link da captura e tem cliente: ainda sem contato, ele passa a
ser esse item, que leva à B02, onde o corretor registra o contato. É o que a 60 previa para ele.

### Site

- **A02**: "Vincular" na coluna AÇÕES do lead da captura (só com `podeVincular`, que a API de antes não
  manda; volta quando o prazo do envio passa no relógio do servidor, como o "Enviar"). O diálogo "Vincular
  ao cliente" oferece o cliente com o mesmo WhatsApp (escolhido de saída quando existe) ou o CPF, com máscara
  e a régua do cadastro antes da API; `readOnly` enquanto vincula. Sucesso: relê e só então fecha, com o
  aviso verde pelo que a API fez. Linha velha (`LEAD_JA_VINCULADO`, `LEAD_FORA_DA_FILA`,
  `LEAD_NAO_ENCONTRADO`, `ENVIO_EM_ANDAMENTO`, `RESPONSAVEL_MUDOU`): relê, fecha e diz sobre a lista;
  `CLIENTE_DE_OUTRO_CORRETOR` fica no diálogo dizendo o que fazer. A linha que deixa de ser vinculável na
  releitura fecha o diálogo sozinha; a que só saiu da lista filtrada (a regra do envio na #192) segura o
  diálogo com a última linha vista (`linhaDoVinculoAberto`, review da #194).
- **A15.1**: a busca pede `comLeads=true`; o lead aparece como "Maria (lead da página de contato, sem CPF) ·
  WhatsApp (83) 9 9876-5432" e vai com `leadId`. O vazio da busca diz "Ninguém com esse nome, CPF ou
  WhatsApp." (o texto de ajuda do campo, que está no pen, fica: continua verdadeiro).
- **A16**: o lead sem CPF na linha "Titular", sem "Abrir cliente", e a correção só com nome e WhatsApp.
- `lib/hub/vinculoDoLead.ts`, `lib/hub/titularDoPedido.ts` (regra pura com teste) e o rótulo
  `vincular_lead` na trilha.

## Decisões (por conta própria)

1. **Quem vincula é o Gerente, por ação explícita na A02** — não o sistema pelo WhatsApp igual, nem o
   corretor. Juntar os dados de duas pessoas é o pior erro num sistema que entrega "tudo sobre você" a quem
   pede (a cópia): o WhatsApp da captura pode ser o da mãe ou o do cônjuge do cliente. O número igual vira
   **sugestão** na linha (`mesmoWhatsApp`), com um clique para confirmar; o CPF é o que decide. O corretor
   que consegue o CPF cadastra o cliente como hoje ("Novo lead"/cadastro), e o Gerente funde depois — é o
   caso da fusão.
2. **Fusão apaga o lead da captura**, em vez de encerrá-lo "apontando para o outro" (a proposta da 63). O
   lead encerrado sem cliente continuaria no índice `lead_captura_telefone_unq`: a pessoa que voltasse pela
   página cairia nele (o `CapturarLead` devolve o lead sem cliente do mesmo WhatsApp), e ele seria mais um
   titular sem cliente a alcançar. Apagado, tudo o que era dele vai ao lead do cliente, os envios e os
   pedidos passam, e a trilha se acha pelo `leadDaCapturaId` do `vincular_lead`. Nada mais referencia `lead`
   hoje; a 71 (follow-up, noutra branch), se apontar para o lead, entra no `fundir`.
3. **Cliente de outro corretor é recusado**, e não resolvido por uma regra ("o do cliente vale"): tirar o
   lead de quem o aceitou sem dizer seria a transferência de carteira escondida. O Gerente envia o lead ao
   corretor do cliente (5 minutos) e vincula.
4. **O pedido passa ao cliente** no vínculo, e não é resolvido na leitura: o `PedidoDoTitular` fica simples
   (um titular vivo), e a fusão pode apagar o lead.
5. **Correção do lead implementada** (nome e WhatsApp), embora a task só pedisse busca, cópia e eliminação:
   sem ela, um pedido de correção de lead só se respondia "à mão" sem ter como corrigir. Custou a trava dos
   pedidos no vínculo.
6. **Eliminação no mesmo nível do cliente** (o pedido registrado e respondido à mão; a execução é a entrega
   3, que espera o P.O.). Construir a eliminação só para o lead mudaria o `CHECK lead_tem_contato` e a fila
   do Gerente antes de o P.O. decidir o que a eliminação apaga.
7. **Busca por telefone** a partir de 8 dígitos, contidos: com menos, "9876" acharia metade da fila.
8. **Cliente que já tem corretor: o follow-up não troca de dono** — confirmado pelo Pablo em 30/09. Com o
   cliente já de um corretor, a origem continua a daquele corretor, e o follow-up (task 71), que volta ao
   corretor de origem do lead (`DONO_DO_FOLLOW_UP`), fica com o mesmo corretor. A primeira versão da PR não
   garantia isso (review interna da #194): a fusão levava a origem da captura quando ela era a mais antiga, e o
   vínculo ao cliente sem lead levava o corretor do link, e nos dois casos o follow-up passava ao corretor do
   link. Agora, com o cliente que já tem corretor, a fusão fica com a origem inteira do lead do cliente, e no
   cliente sem lead o corretor do link não vira o de origem (o canal, a campanha, o anúncio e o link da
   captura ficam: são o único registro de como a pessoa chegou; o follow-up desse cliente já ia ao
   `cliente.corretor_id` e segue indo). O cliente sem corretor recebe o responsável da captura e a origem dela,
   como antes. **Review da #197:** a fusão passou a seguir a mesma regra do vínculo sem fusão. Mantendo a
   origem do lead do cliente inteira, o cliente transferido de Y para Z (A11) com o lead ainda dizendo Y
   mandava o follow-up a Y mesmo com a captura do link de Z, e a captura mais antiga que já era de Z perdia a
   campanha, o anúncio e o link. Agora fica a origem que aponta para o corretor do cliente (a da captura só se
   a do lead do cliente não aponta); nenhuma apontando, a do lead do cliente, sem o corretor de origem — o
   follow-up cai no `cliente.corretor_id`.
9. **O "sem possibilidade" do lead do cliente cede à captura na fusão** (review interna da #194): é decisão
   sobre aquele momento (a transição volta a `CONTATO_PENDENTE`), e a pessoa que volta pela página de contato
   abriu um atendimento novo. Mantido o encerramento, o lead fundido saía da fila do Gerente e da B01, e
   ninguém a chamava. O `RECUPERADO` continua ficando.

## LGPD: o pré-requisito da 61

Com esta task, o lead da captura **está ao alcance dos pedidos do titular**: a busca da A15.1 o acha pelo
nome e pelo WhatsApp, o `PedidoDoTitular` aponta para ele, a cópia o inclui, a correção e a resposta
funcionam, e a eliminação segue o mesmo caminho do cliente. O item 1 dos pré-requisitos da 61 está
cumprido. `CAPTURA_LIGADA` **continua desligada** até os outros: o número real do WhatsApp, a página da
política de privacidade, o `CORS_ORIGINS` com a origem do site e o foco depois do 201 (spec da 61,
"Decisões" e "Fica de fora").

## Fica de fora

- A execução da eliminação (entrega 3), para cliente e lead (acima, com o que ela precisa fazer no lead).
- O vínculo pelo corretor (B02): o corretor cadastra o cliente, e o Gerente funde.
- O vínculo automático quando o CPF chega pelo app com o mesmo WhatsApp (decisão 1).
- Desfazer um vínculo.
- Pen: o diálogo "Vincular ao cliente" e o "Vincular" da coluna AÇÕES não existem no pen (a coluna já era
  fora dele, task 63); a A16 do lead e a correção com dois campos também não. A A15.1 não mudou no que o pen
  desenha. O Chromium da régua não roda aqui.
- A cópia gerada no meio de um vínculo (o `GerarCopiaDosDados` lê fora de transação e registra depois): sai
  com o que era do lead, e o pedido já é do cliente. Quem atende gera de novo; a janela é de segundos.

## Migration

`0060_pedido_do_lead_da_captura` (journal `when` 1790747300000): `pedido_titular.cliente_id` sem `NOT NULL`,
`ADD COLUMN IF NOT EXISTS lead_id`, a FK e o `CHECK pedido_titular_um_titular` num `DO` que confere
`pg_constraint`, e o índice `IF NOT EXISTS`. Idempotente. Todo pedido de hoje tem `cliente_id` e cumpre o
`CHECK`; nada a converter. **Compatível com a API de antes** (ela sempre grava `cliente_id`). A API do lote
lê `lead_id` em toda leitura de pedido (fila, detalhe, repositório): sem a 0060, a A15, a A16 e as ações do
titular dão 500 — a ordem é a 0060 **antes** de a API subir. Depende da 0050 (`lead` sem cliente).

## Pronto quando

- Entidades: `PedidoDoTitular` com o lead como titular (um só, `passarAoCliente`); `Lead.vincularAoCliente`,
  `Lead.fundir`, `Lead.corrigirContato`, com teste.
- `VincularLeadAoCliente` com os três casos, as recusas, a auditoria e as corridas; rota com teste HTTP.
- `RegistrarPedido`, `CorrigirDados`, resposta e recusa com o lead; a cópia do lead e a do cliente com o que
  veio antes do vínculo; A15/A15.1/A16 com o lead; A02 com `podeVincular` e `mesmoWhatsApp`.
- Site: libs com teste, A02 com o diálogo, A15.1 e A16, rótulo na trilha; e2e mockado `vinculo-do-lead`.
