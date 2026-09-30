# Task 60 · API · Lead para todo cliente, com origem, na fila do Gerente

Da supertask da reunião de 29/09 (noite), frente D, decisões 3 e 4
(`2026-09-29-supertask-reuniao-gerente-design.md`): o lead deixa de ser "o acompanhamento comercial de um
bloqueio" e vira a **porta de entrada de todo cliente**, com a origem comercial gravada uma vez, e todo
lead cai na fila do Gerente. Migration `0050_lead_porta_de_entrada`. Depende da 58 (Serasa fora) e da 59
(Gerente).

## Como era

- O lead nascia em três lugares só: o bloqueio do bureau (`AplicarResultadoDeCredito`, sem chamador desde
  a 58), o "Abrir lead" manual (`AbrirLead`) e o "Novo lead" da B01 (`CadastrarLeadPeloHub`, task 18).
  O cliente do app (`IdentificarCliente`) e o do cadastro manual (`CadastrarCliente`) nasciam sem lead.
- O cliente sem corretor ia ao de menos clientes em atendimento (`EscolherCorretor`): no app sem link e
  quando o Gerente cadastrava (sem corretor ativo, o Gerente era recusado com `SEM_CORRETOR_ATIVO`).
- A origem era só `lead.origem` (a lista `OrigemDoLead` da task 18) e a observação.
- O lead vivo travava a negociação (`exigirCreditoLiberado`, task 18) até a liberação com motivo.

## O que muda

### Modelo (migration 0050)

`lead` ganha, todas anuláveis:

| Coluna | O quê |
|---|---|
| `campanha varchar(120)` | `utm_campaign` |
| `anuncio varchar(120)` | `utm_content` |
| `link varchar(2000)` | a URL inteira por onde a pessoa chegou, com a UTM |
| `corretor_origem_id uuid → usuario` | o corretor do link, ou quem cadastrou no Hub; índice próprio |
| `nome varchar(120)`, `telefone varchar(20)` | o contato do lead da captura, antes do CPF |

- **`cliente_id` passa a ser anulável.** O lead da página de captura (task 61) chega com nome e WhatsApp,
  sem CPF, e o cliente nasce no CPF. `CHECK lead_tem_contato`: `cliente_id` ou (`nome` e `telefone`).
  `cliente_id` continua `unique` (um lead por pessoa); para a captura, a unicidade é o índice parcial
  `lead_captura_telefone_unq (telefone) where cliente_id is null`.
- **A `origem` é o canal**, como a supertask manda: sem segunda coluna de origem. `CAPTURA`/`HUB`/`APP`
  (a porta) não viraram coluna: `cliente.origem` diz APP/HUB, e o lead com `link` (ou sem cliente) veio da
  captura. A captura (61) grava `origem` a partir do `utm_source`.
- Os estados do lead não mudam aqui: a triagem (62) e o envio com aceite (63) acrescentam o que precisam.
- Na entidade, a origem é um value object (`lead/objects/OrigemComercial.ts`): nasce com o lead e
  nenhuma transição mexe nela; o `save` do repositório nunca a regrava (só no insert).

### Todo cliente novo nasce com lead

| Porta | Lead | Corretor de origem | Responsável (`cliente.corretor_id`) |
|---|---|---|---|
| App, CPF novo (`IdentificarCliente`) | `NOVO`, na mesma transação | o do link | o do link; **sem link, nenhum** |
| Cadastro manual (`CadastrarCliente`) | `NOVO`, `leadId` na resposta | o corretor que cadastrou | quem cadastrou; **o Gerente: nenhum** |
| "Novo lead" (`CadastrarLeadPeloHub`) | `NOVO` (como antes) | o corretor que cadastrou | idem |
| Captura (`CapturarLead`, novo) | `NOVO`, **sem cliente** | o do `corretor=` da URL | — (não há cliente) |

- O cliente do app que já existia não ganha lead ao voltar (só o CPF novo).
- **O `EscolherCorretor` virou `CorretorDoLink`**: devolve o corretor do código, se ativo, e nada sem
  código. A distribuição automática acabou; `CarteiraDoCorretor.emAtendimento` fica no repositório, sem
  chamador. Sai o `SEM_CORRETOR_ATIVO` (o Gerente cadastra sem corretor ativo).

### `POST /leads/captura` (público, `lead/handlers/external.ts`)

`{ nome, telefone, origem?, campanha?, anuncio?, link?, corretor? }` → 201 `{ recebido: true }`. Com o
limite por origem (`criarRateLimit`), como o `POST /clientes/identificacao`. O `link` só aceita
`http(s)` (o Hub pode mostrá-lo como link). O mesmo WhatsApp sem cliente devolve o lead que já estava na
fila, com a origem do primeiro, e responde igual: a resposta não conta de fora quem já procurou a DW.
Evento `capturar_lead` (`novo`, `origem`, `corretorOrigemId`), sem nome, telefone nem link; o autor é
`SISTEMA` (a pessoa não tem identidade).

O `telefone` perde o DDI (review da #183): o WhatsApp copiado do perfil vem como "+55 83 99876-5432", e o
`TelefoneSchema` (10–11 dígitos) o recusava. Só na entrada da captura, e só o `55` na frente de 12 ou 13
dígitos; com 10–11 dígitos o `55` da frente é o DDD do Rio Grande do Sul e o número fica como veio.

### A trava do lead vivo sai (decisão por conta própria)

Com um lead para cada cliente, "lead vivo não negocia até a liberação" travaria toda negociação. O
`exigirCreditoLiberado` agora só olha a jornada `BLOQUEADO_CORRETOR` (de antes da 58), cujo lead continua
sendo a saída pelo `LiberarContinuacao`. O `credito_pendente` da B16 e da B07 acompanha. Fica a outra
metade da #151: cliente que já negocia não ganha lead (`AbrirLead`). A 62 pode trazer uma trava pela
triagem (ex.: `NOME_SUJO`), se o Gabriel quiser.

**O que contava com a trava** (review da #183). Lead vivo e negociação viva passam a coexistir, e as
leituras que supunham o contrário mudaram:

- **Fila do dia do corretor (B01).** O "Lead sem contato" só olhava o estado do lead: todo cliente novo
  ficava nele para sempre, mesmo negociando, contava no "vencendo hoje" e levava à B02, onde a linha
  estava escondida. Agora o item sai para quem tem negociação viva (a régua da B02 e da A02) e é só do
  lead que a B02 resolve: o da captura ("Lead sem contato desde a captura"; captura é o lead com
  `telefone` ou `link`, que só a captura grava) e o da jornada bloqueada antes da 58 ("Lead sem contato ·
  bloqueado na simulação"). O cliente do app e do Hub, com o lead de entrada em qualquer estado, volta ao
  "Cliente novo · registre o interesse ou abra a negociação", que leva ao cliente. Do "Cliente novo" sai
  só o lead que a B02 resolve: o que já é "Lead sem contato" e o em atendimento (`CONTATO_REALIZADO`,
  `EM_AVALIACAO`) com a jornada bloqueada, que a B02 libera. O em atendimento sem jornada ficava fora dos
  dois e, na B02, sem ação nenhuma no `EM_AVALIACAO`: o corretor só o achava na carteira (re-review da
  #183). Um lead por cliente (`lead.cliente_id` é unique): nenhum cliente aparece duas vezes, e o que tem
  negociação viva não aparece em nenhum dos dois.
- **"Liberar" na B02.** Só aparece (`podeLiberar`) com a jornada em `BLOQUEADO_CORRETOR` ou
  `CPF_INFORMADO`, as duas que o `LiberarContinuacao` destrava. Sem jornada — o cliente do app, que
  nenhuma rota dá jornada hoje, e o do Hub — não há o que liberar: a rota responde 409 `NADA_A_LIBERAR`
  (antes: o do app dava 409 `JORNADA_NAO_ENCONTRADA` com "Avise o Gerente", e o do Hub ia a `RECUPERADO`,
  terminal, sem destravar nada — nenhuma transição sai dele, e os recuperados do Gerente contavam uma
  recuperação que não houve; a A02 o mantém, `ESTADOS_DA_FILA` inclui `RECUPERADO`). A jornada que o app
  já tirou do crédito continua liberando só o lead, pela corrida da #177. Na B02 o nome do lead leva ao
  cliente (`/dwhub/clientes/:id`): o `EM_AVALIACAO` sem jornada, sem "Liberar" nem "Registrar", tem ali o
  caminho para abrir a negociação, e a linha sai quando ela abre; a triagem da 62 redesenha esses
  estados. A recusa de linha velha (`NADA_A_LIBERAR`, `JORNADA_NAO_BLOQUEADA`, `TRANSICAO_INVALIDA`,
  `LEAD_NAO_ENCONTRADO`) relê a B02, fecha a B03 e deixa o texto sobre a lista relida.
- **O lead `NOVO` de quem teve a negociação cancelada** volta à A02 e à B02 (a régua é "sem negociação
  viva"), com o "esperando desde" da última mudança do lead — possivelmente de antes da negociação, e
  por isso já vencendo o prazo de contato. É o comportamento esperado da fila (o cliente voltou a
  precisar de contato); a 62/63 decide se o cancelamento reinicia a espera.

### Fila do Gerente (`GET /hub/gerente/leads`)

`left join` no cliente: o lead da captura entra com o nome que a pessoa deixou, `clienteId: null`,
`cpf: null` e `corretor: null`; a busca pelo nome o acha. O cliente sem responsável (app sem link, o que
o Gerente cadastrou) já vinha com `corretor: null`. No site (A02), a linha sem cliente sai sem link e
com "—" no CPF.

### Outros

- `ListarLeads`: `clienteId` anulável. `RegistrarContato`, `EncerrarSemPossibilidade` e
  `LiberarContinuacao` são do corretor, cujo escopo (a carteira) não alcança o lead sem cliente.
- A cópia do titular (LGPD) leva campanha, anúncio e link do lead.
- Auditoria: `identificar_cliente` ganha `leadId`; `cadastrar_cliente` ganha `leadId` e `corretorId`
  anulável; `cadastrar_lead_pelo_hub` com `corretorId` anulável; `capturar_lead` novo (título no site).
- Site: os textos do Gerente que diziam "vai para o corretor com menos clientes" (B14, "Novo lead",
  avisos) passam a dizer que o cliente entra na fila de leads, sem corretor.

## Como as tasks seguintes estendem

- **61 (captura):** só site. Chama `POST /leads/captura`, deduz `origem` do `utm_source` e manda
  `campanha`/`anuncio`/`link`/`corretor` da URL; depois abre o `wa.me`. O WhatsApp pode ir com o DDI
  (`+55 …`): a API o tira (ver `POST /leads/captura`). **Não vai à produção antes de o lead da captura
  estar ao alcance dos pedidos do titular** (ver "Fica de fora", LGPD).
- **62 (triagem):** colunas novas no `lead` (triagem, descrição, `triagem_delegada_a`); a fila do
  Gerente já traz o lead sem cliente. Falta ali o WhatsApp do lead da captura na linha, para o contato.
- **63 (atribuição):** a tabela de envios aponta para `lead.id`. Aceitar precisa gravar o responsável:
  para lead com cliente, `cliente.corretor_id`; para o da captura, o CPF ainda não existe — a 63 decide
  entre um responsável no próprio lead ou vincular o cliente antes (ver "fica de fora").
- **71 (follow-up):** volta ao `lead.corretor_origem_id`; sem ele, ao responsável (decisão 4).

## Fica de fora

- **Vincular o lead da captura ao cliente** quando o CPF chegar (pelo Hub ou pelo app): hoje o CPF novo
  cria outro cliente com lead próprio. É da 62/63 (quem trabalha o lead é quem pede o CPF).
- **Leads para os clientes antigos:** sem migração de dados; o cliente de antes segue sem lead (o
  `AbrirLead` manual continua para ele).
- **A lacuna até a 63:** sem a distribuição automática, o cliente sem corretor fica só na fila do
  Gerente, e o Hub ainda não tem como dar um corretor a um cliente. A 60 não deve ir para produção
  sem a 63 (as duas vão no lote da `integracao/supertask-gerente`).
- Estados novos do lead, o WhatsApp na linha da A02, a porta `leadgen` da Meta.
- **LGPD: o lead da captura fora dos fluxos do titular (lacuna conhecida, review da #183).** Nome e
  WhatsApp da página de captura são dado pessoal, e o lead sem cliente não é alcançado por nenhum fluxo
  do titular: a busca do "Registrar pedido" (A15.1, `titularesParaPedido`) procura só em `cliente`, a
  cópia (`DrizzleLeiturasDaCopia`) lê o lead por `cliente_id`, e o `PedidoDoTitular.clienteId` não é
  anulável. Hoje nenhum lead assim existe: ele só nasce pela página da 61 (ou por quem chamar a rota).
  Por isso é **pré-requisito duro da 61 em produção**: a 61 não vai ao ar antes de o lead da captura
  ser alcançável pelos fluxos do titular — pelo vínculo lead↔cliente da 62/63, ou por uma busca pelo
  telefone. A 60 não constrói esse fluxo. **Fechada pela task 75** (`2026-09-30-task-75-vincular-lead-ao-cliente-design.md`):
  o lead da captura é titular (`pedido_titular.lead_id`), a busca da A15.1 o acha pelo nome e pelo
  WhatsApp, a cópia o inclui, e o vínculo ao cliente do CPF leva os pedidos junto.

## Migration

`0050_lead_porta_de_entrada`: `ALTER` de `lead` (colunas anuláveis, FK, índice, índice único parcial,
`CHECK`), `cliente_id` sem `NOT NULL`. Toda linha antiga cumpre os `CHECK`s; sem dado para converter.
A API do lote lê e grava as colunas novas em toda leitura e todo cadastro de lead: sem a migration, a B02,
a A02 e os cadastros do Hub dão 500 — e **a primeira tela do app** também, porque o `IdentificarCliente`
grava o lead do CPF novo com as colunas novas (review da #183).

**Ordem: a 0050 vai antes de a API do lote subir** (pode ir adiantada, à mão, pelo pooler e com o ok do
Gabriel; `docs/migrations-pendentes.md`). Ela é compatível com a API de antes: só colunas anuláveis e um
`CHECK` que toda linha dela cumpre (a API de antes sempre grava `cliente_id`), e a A02 de antes faz
`inner join` no cliente, então nem enxerga o lead sem cliente. A ordem inversa (API nova sem a 0050)
derruba o app. Para poder ir adiantada, o SQL é idempotente (`ADD COLUMN IF NOT EXISTS`, índices
`IF NOT EXISTS`, as constraints num `DO` que confere `pg_constraint`), como a 0047: o `migrate` do fim do
lote a roda de novo sem efeito, e é aí que ela entra no journal. Não depende da 0046–0049.

## Pronto quando

- Entidade: `capturar` (sem cliente, contato obrigatório), origem comercial imutável; repositório: grava
  e lê a origem, um lead por telefone na captura, o lead sem cliente fora de toda carteira, o `CHECK`.
- `IdentificarCliente`, `CadastrarCliente`, `CadastrarLeadPeloHub`: lead no nascimento, corretor de
  origem, sem sorteio; `CorretorDoLink`; `CapturarLead` (usecase e rota, 201/400/429).
- `IniciarNegociacao`, `AbrirNegociacaoDireta`, `NovaNegociacao`, `DetalheDoCliente`: o lead vivo não
  trava; a jornada bloqueada, sim. `LeadsDoGerente` com o lead da captura.
- Site: A02 com a linha sem cliente, textos do Gerente, título do evento novo; e2e `novo-lead` e
  `leads-do-gerente`.
- Review da #183: a fila do dia sem o lead de quem negocia e com o cliente novo do app e do Hub; o
  "Liberar" só com jornada a destravar (`NADA_A_LIBERAR` sem ela); o DDI tirado na captura.
- Re-review da #183: o lead em atendimento sem jornada como "Cliente novo" na fila do dia, sem cliente
  duplicado; o nome na B02 como link para o cliente; a B03 que relê e fecha na recusa de linha velha.
