# 72 · Hub · Filtros e etiquetas da fila do Gerente — design

> Item 10 da reunião da noite de 29/09 (`2026-09-29-supertask-reuniao-gerente-design.md`), frente H.
> Junta o que as tasks 62, 63 e 65 deixaram para cá: o filtro da A02 pela triagem (62), os filtros "sem
> corretor" / "aguardando aceite" (63), e a etiqueta e o filtro do crédito, com o selo da carteira que
> seguia "Financiamento" depois da recusa (65). O ClickUp estava sem cota de leitura no dia; a spec parte
> dessas três. **Sem migration.**

## O que muda

### A02 · fila de leads do Gerente (`GET /hub/gerente/leads`, `LeadsDoGerente`)

Dois parâmetros novos, os dois na URL da tela (`/dwhub/leads?triagem=…&atribuicao=…`) e na da API:

| Parâmetro | Valores | Regra (`DrizzleLeiturasDoGerente`) |
|---|---|---|
| `triagem` | os cinco de `TriagemDoLead`, `NAO_TRIADO`, `DELEGADA` | a triagem gravada; `l.triagem is null` (delegado ou não); `l.triagem_delegada_a is not null` (triado ou não, a segunda opinião da 62) |
| `atribuicao` | `SEM_CORRETOR`, `AGUARDANDO_ACEITE` | sem responsável (`coalesce(c.corretor_id, l.responsavel_id)`) e sem envio no prazo; envio no prazo (`envioAguardando(agora)`, o mesmo relógio da coluna do envio) — o "Redistribuir" aguardando também conta |

- **Recorte da fila, como o corretor.** Os dois entram no `naFila` da leitura: recortam a lista, a
  contagem das abas e os indicadores da fila (na fila, novos, contato pendente, vencendo). A aba e a
  busca seguem recortando só a lista. Os recuperados medem trabalho feito fora da fila e seguem só o
  corretor. A régua da fila é a de sempre (`NA_FILA_DO_GERENTE` = `LEAD_NA_FILA_DO_GERENTE`), sem cópia.
- **Valor desconhecido é ignorado, não 400** (`z.enum(...).optional().catch(undefined)`): o site mais
  novo que a API não derruba a A02.
- **A leitura diz o recorte que aplicou** (`recorte: { triagem, atribuicao }`). É por ele que o site
  sabe que a API filtra: sem o campo (a API de antes, que ignora os parâmetros), a tela não oferece os
  filtros — em vez de um filtro à vista com a lista inteira embaixo.
- **Tela**: dois `Seletor` ("Todas as triagens", "Toda atribuição") ao lado do de corretor, dentro de um
  `.dwhub-filtros`, só com o `recorte` na leitura. As opções vêm de `TRIAGENS_DA_FILA` e
  `ATRIBUICOES_DA_FILA` (`lib/hub/leadsDoGerente.ts`), que um teste compara com as listas da API. A
  frase da fila vazia ganha "Nenhum lead com esses filtros.".

### Carteira · etiqueta do crédito (A03 do Gerente e do correspondente, B04 do corretor)

- A linha ganha `credito: 'AGUARDANDO_ANALISE' | 'NAO_APROVADO' | null`, só quando a etapa é
  "Financiamento": o processo que conta está em documentos recebidos (espera a análise de crédito da 65)
  ou em crédito não aprovado. A etapa mais avançada ou mais urgente (contrato, conformidade, documento
  faltando, troca) fala por ela.
- **O processo que conta** é a régua que a A05 já usava para a situação da negociação: o vivo, ou o
  encerrado em `CONFORME`/`CREDITO_NAO_APROVADO`, o mais novo. Extraída em
  `hub/repositories/creditoNaCarteira.ts` (`PROCESSO_QUE_CONTA`), usada pela A05 e pelas duas carteiras.
  Recusado → processo novo: vale o novo. Recusado → novo cancelado: volta a valer o recusado, como na A05.
- **Desempenho**: a carteira não tem índice de `processo_caixa` por `negociacao_id` fora do vivo, então
  o processo que conta sai de uma CTE só (`distinct on (negociacao_id)`), juntada por hash, e não de um
  `select` correlacionado por cliente.
- **Um campo à parte, e não uma etapa nova de `ETAPAS_COMERCIAIS`**: o site de antes lê
  `ETAPA_CLIENTE[etapa].tom` sem fallback, e uma etapa que ele não conhece derrubaria a A03 e a B04
  (Vercel e Render sobem em momentos diferentes). As abas não mudam: o cliente segue na aba
  "Financiamento".
- **Tela**: o selo troca "Financiamento" por "Aguardando análise" (warn) ou "Crédito não aprovado"
  (danger) — `seloNaCarteira`, que deixa o selo da etapa quando o valor é desconhecido. Na B04 o
  `aria-label` do link da negociação diz o selo novo.

### A03 · a fila de quem espera a análise (filtro do crédito)

- `GET /hub/admin/clientes?credito=AGUARDANDO_ANALISE|NAO_APROVADO` (`CarteiraDeClientes`), na URL da
  tela (`/dwhub/clientes?credito=…`). Recorta a lista e a contagem das abas, como o corretor. O
  correspondente, que também registra a análise, tem o mesmo filtro na A03 dele.
- É a "fila do Gerente esperando análise" que a 65 deixou para cá: a D05 de cada cliente continua sendo
  onde ele registra; o filtro leva a ela.
- Mesmas defesas da A02: valor desconhecido ignorado, `recorte: { credito }` na leitura, e o seletor
  ("Todo crédito") só aparece com ele.

## Pen

A A02 não tem régua (o nó `lQNyh` saiu do pen com o admin); A03 (`pfG6f`, `yr68K`) e B04 (`nHnV7`,
`n4Lt8X`) têm. Nada disso está no pen: os filtros e a etiqueta são condicionais (`filtros`,
`filtroDeCredito`, `credito`), e as histórias medidas, sem eles, renderizam igual. Histórias novas, sem
`fidelity`: `A02 FiltradoPorTriagem`, `D04 CarteiraComCredito`, `B04 ComCreditoNaoAprovado`. **Para a
task 36**: desenhar no pen os seletores de triagem e atribuição da A02, o de crédito da A03 e os dois
selos do crédito na coluna de etapa.

## Decisões por conta própria

- **"Sem corretor" exclui o envio aguardando.** Os dois filtros ficam disjuntos: "sem corretor" é o que
  pede ação do Gerente (enviar); o que espera o aceite está no outro. O recusado e o expirado voltam a
  "sem corretor".
- **"Não triado" inclui o delegado sem triagem**, e "delegada" inclui o já triado: cada opção responde uma
  pergunta ("quem ninguém triou", "quem está com um correspondente"), e um seletor só escolhe uma.
- **Os filtros novos recortam os indicadores da fila**, como o corretor (um fragmento só, `naFila`),
  para "LEADS NA FILA" e a aba "Todos" não dizerem números diferentes da mesma lista.
- **"Aguardando análise" no selo, "Aguardando análise de crédito" no filtro**: o curto cabe na coluna de
  etapa (220 px) ao lado de "Aguardando assinatura".

## Fica de fora

- Filtro do crédito na B04 do corretor (ele vê a etiqueta; a análise não é dele).
- Filtro pela origem do lead e "envio recusado/expirado nas últimas 24 h" na A02 (a linha já mostra o
  envio respondido, com a regra das 24 h que mora em `envioNaLinha`, no código da aplicação).
- O selo do crédito no cabeçalho da A04/D05 e da B16 (o cabeçalho da D05 já tem o painel do
  financiamento com o resultado).
- Etiquetas livres (tags) na fila: nenhuma decisão da reunião as pede; "etiqueta" aqui é o selo do
  resultado.

## Segundo review da #192: o envio condicional

- O "Enviar lead" aberto numa lista filtrada fica com a linha guardada quando o lead sai dela. O
  `POST /leads/:id/envios` aceita `responsavelEsperadoId` (opcional; `null` = "sem corretor"): presente e
  diferente do responsável de agora, depois das travas, é 409 `RESPONSAVEL_MUDOU` (o mesmo código do
  vínculo da task 75), antes de `JA_E_O_RESPONSAVEL`. O site o manda com o responsável que o diálogo
  mostra, e trata `RESPONSAVEL_MUDOU` e `JA_E_O_RESPONSAVEL` como linha velha: fecha, relê e diz o motivo.
- A linha guardada se renova a cada leitura em que o lead aparece (`envioComLinhaAtual`).
- `aListaEAFila` exige também as linhas lidas iguais à contagem `TODOS`: a lista cortada em 50 não é a fila.
- O painel do financiamento da B08 (`financiamentoEPendencia`) ordena por `ORDEM_DO_PROCESSO_QUE_CONTA`.

Terceiro review, fica como está: a conferência do responsável esperado trava o lead, e não o cliente. A
transferência de carteira (`TransferirCarteira`, `DesativarUsuario`) muda `cliente.corretor_id` sem travar
o lead; se ela e um envio correm juntas, o envio sai com a premissa "sem corretor" e o lead fica com o
corretor que o Gerente escolheu. A janela é de milissegundos, o resultado é o que o Gerente queria, e o
`JA_E_O_RESPONSAVEL` já tinha a mesma janela. Fechá-la pede travar o cliente (`FOR SHARE`) antes do lead.
Os dois outros leitores do "processo mais recente" (`documentoEmRevisao` do correspondente e a situação do
titular) respondem outra pergunta e não seguem `ORDEM_DO_PROCESSO_QUE_CONTA`.

## Deploy

Sem migration. **Site antes da API**: sem `recorte`, nenhum filtro novo aparece; sem `credito`, o selo
é o da etapa; o `responsavelEsperadoId` é ignorado pela API de antes (o envio volta a ser incondicional).
**API antes do site**: campos a mais ignorados; parâmetros novos só chegam do site novo, e o envio sem
`responsavelEsperadoId` não é conferido.

## Testes

- API: `LeadsDoGerente.test.ts` (cada filtro, contagem e indicadores, soma com corretor/aba/busca,
  enum completo, desconhecido ignorado, `recorte`), `CarteiraDeClientes.test.ts` (etiqueta, a régua do
  processo que conta, filtro com contagem, correspondente, desconhecido), `CarteiraDoCorretor.test.ts`
  (etiqueta na B04, documento faltando fala mais alto).
- Site: `leadsDoGerente.test.ts` (URL, caminho, listas iguais às da API, vazio), `creditoNaCarteira.test.ts`
  (lista igual à da API, selo, fallback, vazio), `Leads.test.tsx` e `Clientes.test.tsx` (os controles
  só com o dado; sem ele, como no pen).
- E2E mockado: `e2e/filtros-da-fila-do-gerente.spec.ts` (A02 na URL e na API, recarregar, "todas" tira
  o filtro, API de antes sem filtros; A03 com as etiquetas e o filtro do crédito).
