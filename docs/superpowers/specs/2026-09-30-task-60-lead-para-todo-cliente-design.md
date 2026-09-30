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

### A trava do lead vivo sai (decisão por conta própria)

Com um lead para cada cliente, "lead vivo não negocia até a liberação" travaria toda negociação. O
`exigirCreditoLiberado` agora só olha a jornada `BLOQUEADO_CORRETOR` (de antes da 58), cujo lead continua
sendo a saída pelo `LiberarContinuacao`. O `credito_pendente` da B16 e da B07 acompanha. Fica a outra
metade da #151: cliente que já negocia não ganha lead (`AbrirLead`). A 62 pode trazer uma trava pela
triagem (ex.: `NOME_SUJO`), se o Gabriel quiser.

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
  `campanha`/`anuncio`/`link`/`corretor` da URL; depois abre o `wa.me`.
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

## Migration

`0050_lead_porta_de_entrada`: `ALTER` de `lead` (colunas anuláveis, FK, índice, índice único parcial,
`CHECK`), `cliente_id` sem `NOT NULL`. Toda linha antiga cumpre os `CHECK`s; sem dado para converter.
A API do lote lê as colunas novas em toda leitura de lead: sem a migration, a B02, a A02 e os cadastros
dão 500. Vai na ordem, no fim do lote (`docs/migrations-pendentes.md`).

## Pronto quando

- Entidade: `capturar` (sem cliente, contato obrigatório), origem comercial imutável; repositório: grava
  e lê a origem, um lead por telefone na captura, o lead sem cliente fora de toda carteira, o `CHECK`.
- `IdentificarCliente`, `CadastrarCliente`, `CadastrarLeadPeloHub`: lead no nascimento, corretor de
  origem, sem sorteio; `CorretorDoLink`; `CapturarLead` (usecase e rota, 201/400/429).
- `IniciarNegociacao`, `AbrirNegociacaoDireta`, `NovaNegociacao`, `DetalheDoCliente`: o lead vivo não
  trava; a jornada bloqueada, sim. `LeadsDoGerente` com o lead da captura.
- Site: A02 com a linha sem cliente, textos do Gerente, título do evento novo; e2e `novo-lead` e
  `leads-do-gerente`.
