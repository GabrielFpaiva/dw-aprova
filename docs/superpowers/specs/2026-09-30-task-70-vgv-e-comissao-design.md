# Task 70 · API + Hub · VGV e comissão

Da supertask da reunião de 29/09 (noite), frente G, decisão 11
(`2026-09-29-supertask-reuniao-gerente-design.md`): "O VGV é o valor da unidade, congelado na
negociação quando o contrato é assinado. A comissão é VGV × percentual, com o percentual em
`regra_operacional` (um só para todos, até alguém pedir por corretor)." E a nota da task 68: "o VGV é
da negociação (congelado no contrato), não do financeiro; [...] o valor da nota pode vir preenchido
com a comissão na tela, mas a entidade não os amarra". Migration `0057_vgv_e_comissao`.

Marcado **(Claude)** é decisão tomada sem o Gabriel; está também em "Decisões para conferir".

## Como era

- O valor mora só na unidade (`unidade.valor`, `numeric(12, 2)`), que o Gerente edita a qualquer hora
  (A10). A A06, a B08, o cartão da unidade da B16/A04 e o `GET /negociacao` do app mostravam
  `u.valor`: depois do contrato, mudar o preço da unidade mudava o valor "da venda" na tela.
- O contrato é `RegistrarContratoAssinado` (corretor, processo em `CONFORME`) →
  `AvancarEtapa.peloFinanciamento(CONTRATO_ASSINADO)`. A data do contrato só existia no evento de
  auditoria `avancar_etapa`.
- Nada no sistema falava de comissão.

## O que muda

### API

- **Dinheiro em texto, sem ponto flutuante.** `shared/objects/Dinheiro.ts`: `dinheiroNormalizado`
  (reais positivos, até 10 dígitos inteiros e duas casas, devolvidos com duas), `percentualNormalizado`
  (0,01 a 100, duas casas) e `comissaoDe(vgv, percentual)`, a conta em centavos inteiros (`bigint`) com
  o meio centavo para cima (o `round` do Postgres nos positivos). **É o único lugar que faz a conta**: a
  negociação grava o resultado, e quem lê ou soma (A06, task 73) lê o gravado — nada de refazer a conta
  no site ou num `SUM(vgv * pct)`.
- **A venda na negociação.** `Negociacao.venda` (`vgv`, `contratoAssinadoEm`, `comissaoPercentual`,
  `comissao`), gravada por `assinarContrato({ vgv, comissaoPercentual, em })`, que é o único caminho
  de `FINANCIAMENTO_EM_ANDAMENTO` para `CONTRATO_ASSINADO`: o `avancar()` comum recusa esse passo
  (`TRANSICAO_DE_NEGOCIACAO_INVALIDA`), então não existe contrato novo sem VGV. VGV ou percentual fora
  do formato: `VENDA_INVALIDA`. Com dado de hoje, acontece com a unidade de valor 0, que o cadastro
  aceitava: `POST /processos-caixa/:id/contrato-assinado` responde **422** `VENDA_INVALIDA`, e o site
  pede ao Gerente para corrigir o valor (review da #188). A entrega e o
  cancelamento guardam a venda. O `restore` aceita contrato sem venda (os de antes, sem evento) e
  recusa venda antes do contrato ou comissão que não seja VGV × percentual.
- **O congelamento.** `AvancarEtapa`, no destino `CONTRATO_ASSINADO`, lê a unidade **travada**
  (`findByIdTravada`, `FOR UPDATE`, depois da negociação: a ordem do cancelamento; o `EditarUnidade`
  não trava negociação, então não há impasse) e `comissaoPercentualVigente(tx)` na mesma transação.
  Uma edição de preço em voo termina antes, e o VGV é o valor que ela gravou (review da #188). Mudar depois o preço da unidade ou o
  percentual da G05 não mexe no contrato assinado — como o prazo de acesso do corretor.
- **O evento.** `avancar_etapa` para o contrato ganha `vgv`, `comissaoPercentual` e `comissao` (valor
  do imóvel, não dado pessoal). A A12 os lê: "Financiamento em andamento → Contrato assinado · VGV R$
  335.000 · comissão R$ 18.425 (5,5%)", ou "· sem comissão".
- **O percentual na G05.** `regra_operacional.comissao_percentual` (`numeric(5, 2)`, nulo = não
  definido). `GET /regras-operacionais` devolve `comissaoPercentual` (texto, `"5.50"`, ou `null`);
  `PUT` o aceita como texto, **opcional**: ausente (a G05 de antes) fica como está; `null` apaga. Fora
  de 0,01–100, com vírgula ou três casas: 422 `REGRA_FORA_DO_INTERVALO` com `campo:
  'comissaoPercentual'`. O `editar_regras_operacionais` grava o antes e o depois, como os prazos.
- **A leitura do Gerente.** `GET /hub/admin/negociacoes/:id` (A06, `DetalheDaNegociacao`) ganha
  `venda: { vgv, contratoAssinadoEm, comissaoPercentual, comissao } | null`. O `valor` do cabeçalho
  das negociações (A06 e B08, pelo `LINHA_DA_NEGOCIACAO`; nenhuma lista mostra o valor da negociação)
  passa a ser `coalesce(vgv, u.valor)`: depois do contrato, o valor da venda, não o preço de hoje. O
  mesmo vale para o cartão da unidade do detalhe do cliente (B16/A04, `detalheDoCliente`, pela
  negociação que conta) e para o `valor` do `GET /negociacao` do app (`ObterMinhaNegociacao`) — review
  da #188. As listas de interesses seguem com o preço da unidade: interesse não é venda.
- **Unidade de valor 0.** O `valor` de `POST /unidades` e `PUT /unidades/:id` passa a exigir mais que
  zero (`valorDaUnidadeAceito`, em `estoque/objects`), e a A10 recusa o mesmo (`valorDigitado`; um teste
  do site confere contra a função da API). **Sem `CHECK` no banco por ora (Claude)**: pode haver
  unidade de valor 0 em produção; o `CHECK (valor > 0)` em `unidade` fica para depois de conferir e
  corrigir os dados (a consulta está na linha da 0057 em `docs/migrations-pendentes.md`).

### Site

- **G05**: painel "Comissão" com a linha "Comissão sobre o VGV" (%, com vírgula). Vazio = sem
  percentual. A validação é `percentualDigitado` (`lib/hub/formatar.ts`), a mesma regra da API: um
  teste compara as duas importando `percentualNormalizado` da API. O Salvar só manda o campo se a
  leitura o trouxe (API de antes: sem painel e sem o campo). No 409, o campo diz o que a pessoa tentou
  e o que ficou salvo, como os prazos.
- **A06**: painel "Venda" abaixo da unidade, com VGV, "Contrato assinado em" e "Comissão" ("R$ 18.425 ·
  5,5% do VGV" ou "Sem percentual definido na assinatura"). Só com `venda` na leitura.
- **A10**: o aviso do valor da unidade presa a uma negociação diz o que a mudança alcança
  (`avisoDoValorDaUnidade`). Em negociação, o contrato ainda não foi assinado e vai levar o valor salvo;
  reservada (o contrato reserva) ou vendida (a entrega vende), a venda mantém o VGV da assinatura e
  mudar muda só o preço atual. O campo da comissão da G05 lê o ponto como casa decimal ("2.5" é 2,5%).
- **G05 depois do 409** (review da #188): o campo que a pessoa não mexeu passa a ser o que o outro
  gravou (`formularioDepoisDoConflito`); só o que ela mexeu fica como digitou, marcado. Vale para a
  comissão e para os prazos, que tinham o mesmo defeito: o Salvar de novo devolvia o valor velho.
- **Formatação**: `percentual("5.50")` → "5,5%", só texto; o dinheiro segue no `dinheiro()` que já
  existia. O site não calcula nada.
- **O pen não desenha nada disto.** As stories medidas (`G05` → `RbIGx`, `ContratoAssinado` →
  `xU4S6`) seguem sem os painéis novos; os painéis têm stories próprias sem `fidelity` (`G05Comissao`,
  `G05ComissaoInvalida`, `ComVenda`). Quando o pen ganhar os painéis, as stories medidas passam a
  tê-los.

## Quem vê o quê (Claude)

- O percentual: só quem configura a G05 (o Gerente), como os prazos.
- A venda com a comissão: o Gerente, na A06. **O corretor e o correspondente não** — a B08 e a C02
  não mudam (o cabeçalho da B08 passa a mostrar o VGV no lugar do preço de hoje, o que é o mesmo número
  até alguém mexer na unidade). Quem vê o quê da comissão do corretor fica para quando houver divisão
  (abaixo).
- O evento do contrato: o Gerente o lê inteiro (A12 e o histórico da A06/A04). O histórico da
  negociação e do cliente que o corretor lê (B08, B16) sai sem `comissao` e `comissaoPercentual`, e a
  linha diz só "VGV R$ …" (review da #188). Nenhuma outra leitura de `evento_auditoria.dados` chega a
  quem não é Gerente com esses campos: as do correspondente leem só `etapa`, a cópia do titular não lê
  `dados`, e a A12 é só do Gerente.
- O `FINANCEIRO` não lê a A06; a tela da nota (69) lê a comissão pela negociação (abaixo).

## Migration `0057_vgv_e_comissao`

- `negociacao`: `contrato_assinado_em timestamptz`, `vgv numeric(12, 2)`, `comissao_percentual
  numeric(5, 2)`, `comissao numeric(12, 2)`, todas anuláveis; `CHECK`s `negociacao_venda_inteira`
  (data e VGV juntos; percentual e comissão juntos, e só com VGV), `negociacao_venda_positiva` (VGV >
  0, percentual em (0, 100], comissão ≥ 0) e `negociacao_venda_depois_do_contrato` (só em
  `CONTRATO_ASSINADO`, `IMOVEL_ENTREGUE` ou `CANCELADA`); índice
  `negociacao_contrato_assinado_em_idx` (a "venda do mês" da 73).
- `regra_operacional.comissao_percentual numeric(5, 2)`, anulável, `CHECK` em (0, 100].
- **Os contratos de antes (Claude)**: o `UPDATE` do fim dá venda à negociação em contrato, entregue
  ou cancelada **que tem** o evento `avancar_etapa` para `CONTRATO_ASSINADO`: a data é a do primeiro
  evento e o VGV é o valor da unidade **hoje** (o de antes não foi guardado), sem comissão (não havia
  percentual). Sem o evento, fica sem venda: uma data inventada contaria a venda no mês errado. Com a
  unidade valendo 0 (o cadastro aceitava), também fica sem venda: o `CHECK` do VGV positivo abortaria a
  migration em produção (review da #188). A consulta que conta esses casos antes de aplicar está em
  `docs/migrations-pendentes.md`.
- **O relógio da data (para a 73).** O contrato novo grava `contratoAssinadoEm` pelo relógio da API
  (`new Date()` no `AvancarEtapa`); o de antes, pelo `em` do evento de auditoria, que é o relógio do
  banco. Os dois são UTC, mas podem diferir de segundos: o corte do mês da 73 não pode supor que o
  evento `avancar_etapa` e a `contrato_assinado_em` do contrato novo tenham o mesmo instante.
- Idempotente (`IF NOT EXISTS`, `CHECK`s em blocos `DO`, `UPDATE` só onde `vgv is null`). Gerada com o
  drizzle e renomeada para o número reservado; `when` 1790747000000; o snapshot encadeia na 0053 (o
  orquestrador reencadeia no merge com a 0054–0056).
- Contagem em `drizzle.__drizzle_migrations` depois do lote: **58**. Registrada em
  `docs/migrations-pendentes.md`.

## Transição

- **API do lote sem a 0057**: toda leitura de negociação faz `select` da linha inteira, então B08,
  A06, carteira e financiamento dão 500. A 0057 vai **antes** da API subir; é compatível com a API de
  hoje (colunas anuláveis que ela não grava) e pode ir já, à mão.
- **Contratos assinados no meio (review da #188).** Entre a 0057 e a troca da API no Render, a API de
  antes segue assinando contrato sem gravar a venda. O `UPDATE` do fim da 0057 só preenche `vgv is
  null`, então roda **de novo, à mão, depois do deploy**: dá a venda (data do evento, VGV = valor da
  unidade) a esses e não mexe nos outros. Depois da troca, o `AvancarEtapa` é o único que grava
  contrato, sempre com a venda. O procedimento e a conferência estão na linha da 0057 em
  `docs/migrations-pendentes.md`; o `migracaoVenda.test.ts` cobre a segunda rodada. Um gatilho no
  banco seria demais para uma janela de minutos.
- **Site novo com a API de antes**: sem `venda` a A06 não mostra o painel; sem `comissaoPercentual` a
  G05 não mostra o painel nem manda o campo (e2e cobre). Nada espera o Render.
- **API nova com o site de antes**: o `PUT` da G05 sem o campo deixa o percentual como está.

## Para as tasks seguintes (desenho, não código)

- **69 · Telas do financeiro (em paralelo).** O valor da nota pode vir preenchido com a comissão, mas a
  entidade `Financeiro` não a amarra (task 68). Para a tela da nota ler a comissão sem abrir a A06
  (o `FINANCEIRO` não lê a A06), o `ObterFinanceiro` ganha, numa linha, `comissao` lida de
  `negociacao.comissao` (a gravada, sem refazer a conta). Não fiz aqui para não mexer no módulo que a
  69 está mudando; quem mesclar por último acrescenta. A validação de valor do `Financeiro` pode passar
  a usar `dinheiroNormalizado`.
- **73 · Metas e desempenho.** "Venda do mês" é `negociacao.contrato_assinado_em` no mês (índice
  pronto), pelo `corretor_id` da negociação (a 73 passou a contar pelo `vendedor_id` da migration 0062, o corretor gravado
  na assinatura: a venda de quem sai fica com ele, decisão do Pablo de 30/09); "VGV do mês" é `sum(vgv)` das mesmas linhas; a comissão, se
  o painel quiser, `sum(comissao)` (a gravada). Decidir lá se a cancelada depois do contrato conta (ela
  guarda a venda) — **(Claude)** sugestão: não conta, com o filtro `etapa <> 'CANCELADA'`. O mês é o
  civil de João Pessoa (-03:00), como o `mesCivil` do hub.
- **Divisão da comissão (corretor, correspondente, DW).** A supertask não diz; aqui a comissão é uma
  só, a da venda. Quando o Gabriel disser a divisão, o caminho simples é mais percentuais na G05 (ou
  por corretor, "até alguém pedir") e mais colunas congeladas na negociação, calculadas pelo mesmo
  `comissaoDe`.

## Fica de fora

- A divisão da comissão entre corretor, correspondente e DW; percentual por corretor.
- A comissão na B08 do corretor e na C02 do correspondente.
- Corrigir o VGV de um contrato já assinado (ação nova com motivo, se o Gabriel pedir).
- O painel de metas (73) e o preenchimento da nota (69).

## Decisões para conferir

1. **(Claude)** O percentual é **da venda**, um só (a comissão que a DW recebe sobre o VGV), sem
   divisão entre corretor, correspondente e DW: a supertask não fala de divisão.
2. **(Claude)** Sem percentual padrão: a G05 nasce vazia, e o contrato assinado sem percentual fica sem
   comissão (e continua sem depois que o Gerente definir). Inventar um número (5%?) seria pior.
3. **(Claude)** O percentual também congela na assinatura, não só o VGV (mudar a G05 depois não mexe
   nos contratos assinados), como o prazo de acesso do corretor.
4. **(Claude)** Só o Gerente vê a comissão (A06 e A12); corretor e correspondente não. O evento
   `avancar_etapa` do contrato guarda a comissão, e o histórico da negociação e do cliente (B08, B16)
   que o corretor lê sai sem `comissao` e `comissaoPercentual` (`historicoPara`, review da #188); o VGV
   fica, como no cabeçalho da B08.
5. **(Claude)** Contratos de antes: VGV = valor da unidade hoje, data do evento; sem evento ou com a
   unidade valendo 0, sem venda.
6. **(Claude)** Arredondamento: ao centavo, meio centavo para cima, só no fim da conta.
7. **(Claude)** O valor do cabeçalho das negociações vira o VGV depois do contrato.
8. **(Claude)** Unidade nova ou editada exige valor > 0 (API e A10); o `CHECK` no banco espera a
   conferência dos dados de produção.
9. **LGPD — confirmado pelo Pablo em 30/09.** A cópia dos dados do titular não inclui a venda: nem o
   VGV, nem a data do contrato, nem a comissão, nem quem vendeu (`vendedor_id`, da task 73, migration
   0062). A venda é dado comercial da DW, não do titular. A leitura da cópia
   (`DrizzleLeiturasDaCopia`) escolhe as colunas da negociação uma a uma e não devolve
   `evento_auditoria.dados` (só usa o `leadDaCapturaId` do `vincular_lead` para achar os eventos do
   lead fundido); `LeiturasDaCopia.test.ts` ("a venda da negociação … não entra na cópia") prova as
   chaves da seção de negociações e que nenhum dos valores aparece. O registro de ações continua
   trazendo o evento do contrato (a ação, quem fez e quando), como traz todo ato sobre os dados do
   titular: é a trilha do tratamento, não a venda.

## Pronto quando

- `Dinheiro.test.ts` (formato, limites, arredondamento), `Negociacao.test.ts` (assinatura, recusas,
  entrega e cancelamento guardam, `restore`), `RegraOperacional.test.ts` (percentual, sem mudança,
  apagar, limites) passam;
- `NegociacaoRepository.test.ts` (Drizzle igual ao Mock, os `CHECK`s), `rotinas.constraints.test.ts`
  (o `CHECK` da regra), `migracaoVenda.test.ts` (o `UPDATE` da 0057: com e sem evento, cancelada antes
  e depois, reexecução), `AbrirProcessoCaixa.corrida.test.ts` (o contrato congela VGV e comissão e o
  evento os traz; mudar unidade e percentual depois não mexe), `RegrasOperacionais.test.ts` (PUT com,
  sem e nulo) e `DetalheDaNegociacao.test.ts` (a venda e o valor do cabeçalho);
- no site, `formatar.test.ts` (percentual, e a mesma regra da API), `Negociacao.test.tsx`,
  `leituraDaAuditoria.test.ts`, e o e2e mockado `vgv-e-comissao.spec.ts`;
- a bateria da API fica nas 27 falhas conhecidas; `tsc` e testes do site passam.
