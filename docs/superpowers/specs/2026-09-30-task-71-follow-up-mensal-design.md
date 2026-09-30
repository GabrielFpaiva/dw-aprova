# Task 71 · API + Hub · Follow-up mensal

Da supertask da reunião de 29/09 (noite), frente H, decisões 4, 7 e 13
(`2026-09-29-supertask-reuniao-gerente-design.md`): "O follow-up mensal nasce do crédito recusado, do
condicionado e da desistência pela parcela (motivo novo no cancelamento da negociação). Guarda a próxima
data (+30 dias), o motivo e o corretor. Uma rotina diária notifica o corretor no dia; registrar o contato
agenda o próximo ou encerra." E da decisão 4: "O follow-up volta sempre ao corretor de origem; sem ele, ao
responsável". Migration `0058_follow_up_mensal`. Depende da 60 (`lead.corretor_origem_id`) e da 65
(`CREDITO_NAO_APROVADO`, que "encerra o processo, não a negociação").

## O que muda

### Modelo (migration 0058)

Tabela `follow_up`, módulo novo `packages/api/src/followup` (espelha `financeiro`):

| Coluna | O quê |
|---|---|
| `cliente_id`, `negociacao_id` (FKs) | de quem é, e a negociação que não seguiu |
| `processo_id` (FK, anulável) | o processo do crédito não aprovado; nulo na desistência pela parcela (`CHECK follow_up_processo_check`) |
| `motivo` | `CREDITO_RECUSADO`, `CREDITO_CONDICIONADO`, `DESISTENCIA_PELA_PARCELA` |
| `estado`, `encerramento`, `encerrado_em` | `ATIVO`/`ENCERRADO`; o encerrado diz como (`SEM_INTERESSE`, `RETOMOU`) — `CHECK follow_up_encerramento_check` |
| `proximo_contato_em` (`date`) | o dia civil de Fortaleza do próximo contato |
| `contatos`, `ultimo_contato_em` | quantos contatos o corretor registrou (`CHECK follow_up_contatos_check`) |
| `avisado_para` (`date`) | a data que a rotina já avisou: um aviso por data, na linha travada |
| `criado_em`, `atualizado_em` | relógio da aplicação (a entidade grava), como o `processo_caixa` |

Índice único parcial `follow_up_ativo_do_cliente` (um vivo por cliente) e `follow_up_proximo_idx`
(os ativos pelo dia). E o valor `FOLLOW_UP` em `tipo_notificacao`.

### O corretor é regra de leitura, não coluna (decisão por conta própria)

A ata diz "guarda o corretor". Guardado, ele envelheceria: a redistribuição troca o responsável, e a
saída de um corretor deixaria o follow-up com quem não entra mais no Hub (o item que nunca sai da fila).
O dono é calculado em toda leitura por um fragmento SQL só, `DONO_DO_FOLLOW_UP`
(`followup/repositories/regras.ts`): o corretor de origem do lead (`lead.corretor_origem_id`), se ativo e
ainda corretor; senão o responsável (`cliente.corretor_id`), se ativo e corretor; senão ninguém — e o
follow-up é do Gerente, que vê todos. A lista, a fila do dia, a rotina e o `RegistrarContatoDoFollowUp`
usam o mesmo fragmento.

**Quando a 63 entrar** (`lead.responsavel_id` para o lead da captura): o follow-up só nasce de uma
negociação, então o cliente já existe e o aceite da 63 grava `cliente.corretor_id`. Se a 63 deixar o
responsável só no lead, ele entra no `DONO_DO_FOLLOW_UP` como terceira opção, antes do Gerente.

### "Retomado": o cliente voltou a negociar

`RETOMADO` (o mesmo arquivo): existe negociação ou processo da Caixa do cliente **criado depois** do
follow-up. Monótono de propósito: o processo novo que também tem o crédito recusado não "desretoma" o
antigo. O retomado sai de toda leitura (lista, contagem, fila do dia, rotina), e o contato nele é 409
`FOLLOW_UP_RETOMADO`. A linha fica `ATIVO` no banco até alguém agendar outro follow-up para o cliente,
que a encerra como `RETOMOU` (abaixo).

### Onde nasce (`agendarFollowUp`)

- **`RegistrarAnaliseDeCredito`** (task 65): `RECUSADO` → `CREDITO_RECUSADO`, `CONDICIONADO` →
  `CREDITO_CONDICIONADO`, na mesma transação, depois da trava do processo. O evento
  `registrar_analise_de_credito` ganha `followUpId` e `followUpNovo`.
- **`CancelarNegociacao`**: o pedido ganha `desistenciaPelaParcela?: boolean` (o "motivo novo" da ata:
  o motivo continua texto livre, e a marca diz a categoria). Marcado, agenda `DESISTENCIA_PELA_PARCELA`
  depois das travas do cliente, do processo e da negociação. A resposta ganha `followUpId`,
  `followUpNovo` e `proximoContatoEm` (nulos sem a marca; o dia é o do vivo que continua, quando é
  ele); o evento, `followUpId` e `followUpNovo`.
- **Um vivo por cliente:** o que o cliente já tem continua, com a data e o motivo dele (o crédito
  recusado e, na mesma negociação, o cancelamento pela parcela são o mesmo cliente parado); o vivo
  **retomado** é encerrado como `RETOMOU` e o novo toma o lugar.
- O próximo contato é o dia do registro em Fortaleza + 30, lido depois das travas.
- **Travas:** o `INSERT` toma `FOR KEY SHARE` no cliente, na negociação e no processo; quem agenda já
  travou (ou só leu) os três, e o follow-up é sempre a última linha travada — nenhum caminho trava o
  follow-up antes deles (o contato e a rotina só atualizam colunas sem FK). Os caminhos que travam o
  cliente (`DeclararRenda`, `AbrirLead`, `CorrigirDados`) não travam processo nem negociação depois;
  **o `exigirCreditoLiberado` trava** — `IniciarNegociacao` e `AbrirNegociacaoDireta` tomam o cliente
  `FOR UPDATE` e então esperam o índice único da negociação viva do cliente e a unidade. Contra ele, o
  `CancelarNegociacao` pela parcela (que segura a negociação que encerra e a unidade) fechava o ciclo
  com a trava do cliente tomada só no `INSERT` do follow-up: "deadlock detected" (review da #191). Por
  isso ele toma o cliente `FOR KEY SHARE` antes de tudo (`travarClienteParaAgendar`), na ordem cliente →
  processo → negociação → unidade → follow-up (`CancelarNegociacao.corrida.test.ts`). `KEY SHARE`, não
  `SHARE`: é a trava que o `INSERT` já tomaria, e não disputa com quem só atualiza o cliente. O
  `RegistrarAnaliseDeCredito` não muda a negociação nem a unidade, então quem abre negociação nova do
  cliente esbarra no índice da negociação viva sem esperar por ele.

### O contato (`POST /follow-ups/:id/contato`, `RegistrarContatoDoFollowUp`)

`{ desfecho: 'PROXIMO' | 'SEM_INTERESSE' | 'RETOMOU' }` → `{ estado, proximoContatoEm, contatos }`.
Corretor (só os dele, pela regra acima; o de outro é 404, como a carteira alheia) e Gerente (qualquer
um). O follow-up é lido travado; `PROXIMO` agenda a 30 dias **de hoje** (não da data antiga, que pode
ter passado; o contato antes do dia também reagenda); os outros dois encerram. 409
`FOLLOW_UP_ENCERRADO` e `FOLLOW_UP_RETOMADO` sem gravar. Evento `registrar_contato_do_follow_up`
`{ desfecho, proximoContatoEm, contatos }`.

### A lista (`GET /follow-ups`, `ListarFollowUps`)

Os vivos (ativos, não retomados), o atrasado primeiro, até 100 linhas; a contagem (`total`, `hoje`,
`atrasados`) sai da mesma consulta, antes do corte. Cada linha: cliente, WhatsApp inteiro (a lista é de
quem liga), motivo, a condição do condicionado (do processo), o próximo contato com a `situacao`
(`ATRASADO`/`HOJE`/`AGENDADO`, calculada na leitura pelo relógio da aplicação), os contatos, o corretor
(nulo = do Gerente) e `daCarteira` (o nome leva à B16/A04 só a quem a abre: o corretor de origem que
não é o responsável recebe o nome sem link).

### A rotina (`AvisarFollowUpDoDia`, na rotina das 8 h)

Sem job novo no `pg_cron`: a `RodarRotinaDiaria` (a das 8 h, que já existe) chama os candidatos
(`followUpsDoDia`: ativos, não retomados, com o próximo contato até hoje e `avisado_para` diferente
dele) e, para cada um, o `AvisarFollowUpDoDia`, **antes** do resumo diário — quem escolheu o resumo
recebe o follow-up na mesma rodada. O usecase trava a linha, confere de novo (senão `JA_SINALIZADO`,
pulado), decide o destinatário pela regra de leitura e o grava em `dados.corretorId`, marca
`avisado_para` e audita `avisar_follow_up_do_dia`. O que a rotina perdeu (um dia fora do ar) sai no dia
seguinte como "Follow-up atrasado desde dd/mm". A saída da rotina ganha `followUpsAvisados`.
A leitura dos candidatos passa pelo `tentar`, como a varredura das cópias: falhando, conta uma falha e o
resumo diário sai do mesmo jeito (review da #191).

**Aviso** (`regras.ts`): tipo `FOLLOW_UP` (novo, desligável na G04), "Follow-up de hoje" ou "Follow-up
atrasado desde 30/10", descrição "Jéssica Oliveira · crédito recusado · fale com o cliente", ao
`corretorId` gravado; sem ele (ou inativo), aos Gerentes. O link do e-mail (`caminhoNoHub`, entidade
`follow_up`) leva a `/dwhub/follow-ups` para corretor e Gerente — não ao cliente, que o corretor de
origem pode não ter na carteira.

### O que o follow-up tira de outras filas

- **B01, "Cliente novo"**: o cliente com follow-up vivo não é "cliente novo" (a desistência pela parcela
  deixa o cliente sem negociação viva, e a B01 cobraria todo dia o contato que o follow-up adiou).
- **Rotina, "cliente sem contato"**: o cliente com follow-up vivo não é sinalizado — o crédito recusado
  deixa a negociação viva, e o sinal de 7 dias cobraria o mesmo contato.

### Leituras que ganharam o follow-up

- **B01 (fila do dia do corretor)**: item `FOLLOW_UP` no dia (e depois, enquanto não houver contato),
  "Follow-up · crédito recusado · fale com o cliente", para `/dwhub/follow-ups`, "desde" a meia-noite do
  dia do contato.
- **Cópia do titular (LGPD)**: seção "Follow-up mensal" (motivo, desde, contatos, próximo contato ou
  como encerrou). O corretor fica de fora, como quem registrou a análise. O ativo retomado (`RETOMADO`,
  o mesmo fragmento das outras leituras) sai como encerrado, "voltou a negociar", sem próximo contato
  (review da #191).

### Hub

- **`/dwhub/follow-ups`** (corretor e Gerente, área Leads do menu): indicadores "Para hoje",
  "Atrasados", "Em acompanhamento" e a tabela (cliente, WhatsApp, motivo com a condição no `title`,
  corretor só para o Gerente, próximo contato com o selo da situação, contatos, "Registrar contato").
  O diálogo (`DialogoDeContato`) escolhe o desfecho, grava, relê e só então fecha; a recusa de linha
  velha (`FOLLOW_UP_ENCERRADO`, `_RETOMADO`, `_NAO_ENCONTRADO`) fecha, relê e diz o que houve sobre a
  lista. Leitura viva (`LEITURAS_VIVAS`): o Gerente e o corretor de origem registram no mesmo cliente;
  a linha que some da releitura leva o diálogo junto.
- **Como se chega**: o corretor, pelo item da B01 e pelo e-mail; o Gerente, pelo e-mail e pela ação
  "Follow-up mensal" do painel da A02 (a A02 não tem régua desde a 53).
- **Cancelar negociação** (B08 do corretor, A06 do Gerente): a marca "Desistiu pelo valor da parcela:
  volto a falar com o cliente em 30 dias". Só aparece com quem a trate (`aoMarcarPelaParcela`): a story
  B08.2 da régua (wJ9yy) fica igual ao pen. Depois do cancelamento marcado, a tela diz o dia de verdade
  (verde): "O próximo contato do follow-up fica para dd/mm/aaaa" ou, quando o cliente já tinha um vivo,
  "já estava no follow-up; o próximo contato continua em dd/mm/aaaa" — o vivo mantém a data dele, e
  "em 30 dias" mentia (review da #191). Sem `proximoContatoEm` na resposta, não diz prazo; sem
  `followUpId` (a API de antes, que descarta o campo), diz que o follow-up não foi agendado.
- **G04**: "Follow-up mensal" entre os alertas desligáveis. **B01**: selo "Follow-up", e o selo passa por
  `seloDaFila`, com fallback neutro para tipo desconhecido. **A12/Históricos**: "Contato do follow-up
  registrado · próximo contato em 29/11/2026", "Follow-up do dia avisado · crédito recusado · contato
  de 30/10/2026", e "follow-up em 30 dias" no cancelamento e na análise que o agendaram.

## Deploy com site e API em momentos diferentes

- **API nova, site de antes**: a B01 de antes lê o selo por `SELO[item.tipo]` sem fallback e cairia
  com o tipo `FOLLOW_UP` — mas nenhum follow-up vence antes de 30 dias da API nova no ar, e o site do
  lote sobe junto. O cancelamento de antes não manda a marca (campo opcional).
- **Site novo, API de antes**: `/dwhub/follow-ups` dá "não encontramos" (404) e a A02 oferece o link até
  a API subir; o cancelamento marcado cancela sem agendar, e a tela diz isso (`avisoDoCancelamento`).

## Fica para depois

- **Link permanente no menu do corretor.** A B02 e a navbar têm régua de fidelidade e o pen não desenha
  o follow-up: o corretor chega pela B01 e pelo e-mail. Tela, diálogo e marca vão para a lista da task 36.
- **Encerrar o retomado sozinho.** Ele sai de toda leitura e é encerrado quando outro follow-up nasce
  para o cliente; uma varredura que os feche na rotina é trivial se alguém quiser o banco limpo.
- **Escolher a data** do próximo contato (a ata diz +30; ninguém pediu outra) e **nota do contato**
  (texto livre sobre o cliente, que pediria o mesmo cuidado da anotação da 67).
- **Filtros** da lista (por motivo, por corretor) e o follow-up na carteira (A03, B04): task 72.
- **Duas origens ao mesmo tempo** (o crédito recusado e o cancelamento pela parcela no mesmo instante,
  em negociações diferentes do mesmo cliente): o índice único recusa o segundo com 500. Na mesma
  negociação as duas serializam pela trava do processo e da negociação; em duas vivas não acontece (um
  cliente, uma negociação viva).

## Migration `0058_follow_up_mensal`

Três tipos, o `ADD VALUE IF NOT EXISTS 'FOLLOW_UP'` (não usado na migration, então roda na transação do
`migrate`), a tabela, as FKs, os dois índices e os três `CHECK`s. Nenhum dado antigo muda e nenhuma linha
nasce: sem backfill. Idempotente (tipos e FKs num `DO` que confere `pg_type`/`pg_constraint`, `IF NOT
EXISTS` no resto): pode ir à mão pelo pooler antes da API do lote, com o ok do Gabriel, e o `migrate` do
fim do lote a roda de novo sem efeito. **Tem de estar no banco antes da API do lote**: a B01 do corretor,
a análise de crédito recusada e a rotina das 8 h leem ou gravam a tabela. `when` do journal
1790747100000 (reservado).

## Pronto quando

- API: `FollowUp.test.ts` (entidade), `FollowUpRepository.test.ts` (ida e volta, `CHECK`s, índice,
  `RETOMADO`, `DONO_DO_FOLLOW_UP`), `FollowUpUsecases.test.ts` (lista e contato),
  `RegistrarAnaliseDeCredito.test.ts` e `CancelarNegociacao.test.ts` (onde nasce),
  `FollowUpDoDia.test.ts` (rotina, aviso, resumo, preferência, "sem contato"), `VisaoGeralCorretor.test.ts`
  (B01), `LeiturasDaCopia.test.ts` e `PdfLibMontadorDaCopia.test.ts` (cópia), `email.test.ts` (link).
- Site: `followUp.test.ts`, `FollowUps.test.tsx`, `VisaoGeralConectada.test.ts`, `alertas.test.ts`,
  `leituraDaAuditoria.test.ts`; e2e mockado `e2e/follow-up-mensal.spec.ts`.
