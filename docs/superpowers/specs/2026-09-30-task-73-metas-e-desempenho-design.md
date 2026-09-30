# Task 73 · API + Hub · Metas e desempenho dos corretores

Da supertask da reunião de 29/09 (noite), frente H, decisão 12
(`2026-09-29-supertask-reuniao-gerente-design.md`): "Quantidade de vendas por mês por corretor,
definida pelo Gerente. 'Venda' é negociação com contrato assinado no mês. O painel mostra meta,
realizado e VGV." Depende da task 70, que grava a venda na negociação na assinatura do contrato.
Migrations `0061_metas_de_venda` (a meta) e `0062_vendedor_da_venda` (o vendedor).

**Decisão do Pablo (30/09): a venda de quem sai fica com ele, não vai para ninguém.** A negociação
grava o vendedor quando o contrato é assinado (`negociacao.vendedor_id`) e o painel conta por ele; a
transferência de carteira e a desativação do corretor não o mudam. Veio depois de a task estar na
`main` com a 0061 (que pode já ter rodado em produção): por isso a coluna vem numa migration própria,
a 0062, na PR #197, e a 0061 não mudou.

Marcado **(Claude)** é decisão tomada sem o Gabriel; está também em "Decisões para conferir".

## O que muda

### API

- **Módulo novo `meta`** (`packages/api/src/meta`), no molde da `anotacao`:
  - `objects/Mes.ts`: o mês civil `AAAA-MM` de Fortaleza (-03:00 o ano inteiro, como o `mesCivil` do
    Hub): `de`, `doInstante`, `intervalo()` (`[meia-noite do dia 1º, a do mês seguinte)`),
    `anterior`, `seguinte`, `antesDe`.
  - `entities/MetaDeVenda.ts`: corretor, mês, quantidade (inteiro de 1 a 999, `QUANTIDADE_DA_META`),
    quem definiu e quando. `definir`, `alterar` (devolve o antes e o depois) e `conferirRemocao`
    recusam o mês que já acabou (`META_DE_MES_ENCERRADO`); `alterar` com a mesma quantidade é
    `META_SEM_MUDANCA`, como o Salvar sem mudança da G05. `restore` aceita mês encerrado (é leitura).
  - `repositories/`: `MetaDeVendaRepository` (token), `Mock*` e `Drizzle*`, com o mesmo teste nos dois.
    `inserir` usa `on conflict do nothing` e devolve `false` quando outro Gerente criou a mesma meta
    no meio: o usecase responde `META_ALTERADA_POR_OUTRO`.
  - `usecases/DefinirMeta.ts`: `PUT /metas/:corretorId/:mes` com `{ quantidade: número | null }`.
    Só o Gerente. Nulo tira a meta. O corretor é lido com `findByIdCompartilhado` (a desativação em
    voo termina antes; ordem de trava da lista do review, "FK conta como trava") e a meta com
    `FOR UPDATE`. Quem não é corretor: 404 `CORRETOR_NAO_ENCONTRADO`; desativado recebendo meta: 409
    `CORRETOR_INATIVO` (tirar pode). Audita `definir_meta` na entidade `usuario` (o corretor) com
    `{ corretorId, mes, de, para }`.
- **O vendedor congelado no contrato** (`negociacao`): `Venda` ganha `vendedorId`, que o
  `assinarContrato` da 70 grava com o `corretorId` da negociação naquele instante — quem quer que
  registre o contrato. Nada o muda depois: a entidade não tem método para isso, e a transferência de
  carteira (`CarteiraDoCorretor.transferir` e `transferirCliente`, também pelo `DesativarUsuario` com
  destino) só faz `update` de `corretor_id`. O `restore` aceita a venda sem vendedor (o contrato que
  a API de antes assinou até o backfill rodar de novo, abaixo) e a negociação transferida, com
  `corretorId` diferente do `vendedorId`.
- **A leitura no Hub.** `GET /hub/gerente/desempenho?mes=AAAA-MM` (`DesempenhoDosCorretores`, só o
  Gerente; sem `mes`, o corrente de Fortaleza pelo `Relogio`). Por corretor: `meta`, `vendas`, `vgv`,
  `comissao`, `vendasSemComissao`; e os totais. "Venda" é a negociação com `contrato_assinado_em` no
  intervalo do mês (o índice da 70), pelo **`vendedor_id`** (e não pelo `corretor_id`, que é o dono
  de hoje), **sem a `CANCELADA`** (guarda a venda, mas desfez o negócio) e com a `IMOVEL_ENTREGUE`. VGV e comissão são `sum` do que o contrato
  gravou, em `numeric` no banco e devolvidos em texto com duas casas: nada de refazer a conta. A
  venda sem percentual na assinatura soma zero na comissão e conta em `vendasSemComissao`. Aparecem
  os corretores ativos e quem mais tiver venda ou meta no mês (o desativado continua no mês em que
  vendeu, mesmo com a carteira já com outro). O contrato ainda sem vendedor não conta para ninguém,
  nem no total (o total é a soma das linhas). Ordem: vendas, depois nome. Rota nova só em
  `/hub/gerente` (a API de antes não tem nem essa nem o apelido `/hub/dono`).

### Site

- **Tela nova `/dwhub/desempenho`** ("Metas e desempenho"), pelo menu do avatar do Gerente (item
  `DESEMPENHO`, depois do Financeiro, pelo mesmo motivo: a navbar do Gerente é a do pen). O mês mora
  na URL (`?mes=`); o seletor vai do mês seguinte a onze meses antes. Três indicadores (vendas com a
  meta da equipe, VGV, comissão com "N sem percentual") e a tabela: corretor (selo "Desativado"),
  "3 de 4 · 75%" (selo verde com a meta batida) ou "2 · sem meta", VGV, comissão e "Definir meta".
- **Diálogo "Meta de …"** (`DialogoDeMeta`): o número, vazio tira a meta ("Tirar a meta"); o Salvar
  só liga quando muda, o campo fica `readOnly` salvando, a recusa aparece no diálogo
  (`mensagemDoErroDaMeta`) e o 409/422 relê a tela (também o corretor desativado ou fora da equipe
  no meio, review da #193). O mês que já acabou não oferece a ação. O desativado com meta num mês
  aberto (definida antes da saída) oferece só "Tirar a meta", com o diálogo aberto vazio: senão a meta
  dele seguia somando na da equipe sem saída na tela (review da #193).
- `lib/hub/desempenho.ts`: tipos, `QUANTIDADE_DA_META` (um teste lê a entidade da API),
  `mesDoInstante`, `rotuloDoMes`, `mesesDoSeletor`, `mesAberto`, `metaDigitada`, `progressoDaMeta`.
- A12 e históricos: `definir_meta` se lê "Meta de vendas definida · meta de outubro de 2026: 4 → 6
  vendas".
- **O pen não desenha nada disto**: a story `Hub/Gerente/Metas e desempenho` não tem `fidelity`. A
  story medida do menu do avatar (`MenuDoPerfil`, Vnnm7) tira o item novo, como já tirava o
  Financeiro.

## Quem vê o quê

- Só o Gerente lê o painel e define metas (a comissão é dele desde a 70, e o corretor não lê o
  desempenho dos colegas). Nada muda nas leituras do corretor e do correspondente.
- O evento `definir_meta` fica na entidade `usuario`, que só a A12 (Gerente) lê.
- O `vendedor_id` só é lido pelo painel. A cópia dos dados do titular (LGPD) não o inclui, como não
  inclui o VGV, a data do contrato e a comissão: decisão do Pablo de 30/09, registrada na spec da 70
  (decisão 9) e provada em `LeiturasDaCopia.test.ts`.

## Migration `0061_metas_de_venda`

- Tabela `meta_de_venda`: `id`, `corretor_id` (FK `usuario`), `mes char(7)`, `quantidade integer`,
  `definida_por` (FK `usuario`), `definida_em`; índice único `(corretor_id, mes)`; `CHECK`s
  `meta_de_venda_mes` (`AAAA-MM` válido) e `meta_de_venda_quantidade` (1 a 999). RLS ligado, sem
  política (como as outras).
- Tabela nova, nada a converter. Idempotente (`IF NOT EXISTS`, FKs em blocos `DO`). Gerada com o
  drizzle e renomeada para o número reservado; `when` 1790747400000; o snapshot `0061` encadeia na
  0060.
- Contagem em `drizzle.__drizzle_migrations` depois dela: **60** (0000–0061 sem a 0056 e a 0059).
  Linha em `docs/migrations-pendentes.md`.

## Migration `0062_vendedor_da_venda`

A 0061 já está na `main` e pode já ter rodado em produção: não se edita. O vendedor vem numa
migration nova (PR #197).

- `negociacao.vendedor_id` (uuid, anulável, FK `usuario`) e o `CHECK negociacao_vendedor_so_com_contrato`
  (`vendedor_id is null or contrato_assinado_em is not null`). Sem índice: nada busca por ele sozinho;
  o painel filtra pelo índice de `contrato_assinado_em` e agrupa.
- **Backfill do vendedor**, no fim da migration, para todo contrato com venda (`contrato_assinado_em`
  preenchido pela 0057 ou pela API da 70) e sem vendedor. A fonte, em ordem:
  1. O último evento de auditoria **da negociação** cujo autor era corretor (`autor_papel = 'CORRETOR'`,
     autor que existe em `usuario`) até o instante do contrato. Desde a fase 1D quem registra o
     contrato é o corretor dono da negociação (`RegistrarContratoAssinado` só aceita o corretor, e o
     escopo `DO_CORRETOR` não deixa outro), e a data da venda da 0057 é a do evento `avancar_etapa`
     do contrato: esse evento é o último, e o autor dele é exatamente quem vendeu. No contrato que a
     API da 70 assinou, `contrato_assinado_em` é o relógio da API dentro da transação, e o `em` do
     evento é o `now()` do começo dela: o evento fica antes, e entra (com relógios desencontrados
     entre a API e o banco, vale o ato anterior do mesmo corretor, ou o `corretor_id`, que é ele
     enquanto a carteira não mudou). Antes da 1D o administrador
     registrava; aí vale o último corretor que agiu na negociação (a criação, a documentação), que
     era o dono naquele instante.
  2. Sem nenhum corretor na trilha até o contrato, o `corretor_id` de hoje (o que a leitura contava
     até aqui).
  O evento de auditoria **não guarda** o corretor da negociação nos dados, e a transferência de
  carteira audita só origem e destino, sem os ids das negociações: não dá para refazer a cadeia de
  transferências com segurança. Por isso não se tenta; o caso que escapa (contrato registrado pelo
  administrador antes da 1D com uma transferência entre o último ato do corretor e o contrato) é raro
  e fica com quem agiu por último.
- `autor_papel` é texto e o `autor_tipo` (enum antigo) é comparado como texto: nenhum valor de enum
  novo é usado na migration.
- Idempotente (`ADD COLUMN IF NOT EXISTS`, FK e `CHECK` em blocos `DO` que conferem o nome **e a
  tabela** (`conrelid`), o backfill só onde `vendedor_id is null`). Gerada com `drizzle-kit generate`
  (`when` 1790796633478, maior que o da 0061; o snapshot `0062` encadeia no da 0061) e completada à
  mão com o `DO` e o backfill.
- **Rodar de novo o backfill depois do deploy.** Entre a 0062 e a troca da API, a API de antes assina
  contrato sem vendedor; e a segunda rodada do `UPDATE` da 0057 (se ainda não foi) dá a venda a
  contratos que nascem sem vendedor. Depois de cada uma, roda-se de novo o `UPDATE` do fim da 0062
  (do `UPDATE "negociacao"` ao fim do arquivo), que só preenche `vendedor_id is null`. Está em
  `docs/migrations-pendentes.md`.
- Contagem em `drizzle.__drizzle_migrations` depois dela: **61** (0000–0062 sem a 0056 e a 0059).

## Transição

- A API desta PR sem a 0062: toda leitura e gravação de negociação dá 500 (o repositório faz
  `select` da linha inteira, agora com `vendedor_id`), além do painel. **A 0062 vai antes de a API
  subir.** Pode ir já: a API de hoje não conhece a coluna (anulável, que ela não grava, e o `CHECK`
  aceita o nulo).
- Entre a 0062 e a troca da API, a API de antes assina contrato sem vendedor; o backfill da 0062,
  rodado de novo depois do deploy, os preenche (procedimento acima). Até lá o painel não os conta
  para ninguém.
- A API do lote sem a 0061: só o painel e o `PUT /metas` dão 500; o resto não lê a tabela.
- Site novo com a API de antes: o item do menu leva a uma tela que responde com o erro da leitura
  (a rota não existe). Vai no lote, junto com a API.

## Fica para depois

- O corretor ver a própria meta e o realizado na B01 (sem a comissão, que é do Gerente).
- Meta em VGV (R$) além da quantidade; meta da equipe definida à parte da soma das individuais.
- Gráfico de evolução mês a mês.

## Decisões para conferir

1. **(Claude)** A cancelada depois do contrato não conta (sugestão da spec da 70); a entregue conta.
2. **(Claude)** Só o mês corrente e os seguintes aceitam meta; o que acabou não muda
   (`META_DE_MES_ENCERRADO`), para a avaliação de quem fechou o mês não ser reescrita.
3. **Pablo, 30/09.** A venda conta para quem vendeu: o `vendedor_id` gravado na assinatura do contrato,
   que a transferência de carteira e a desativação não mudam. O corretor que sai continua com as
   vendas dele, no mês em que vendeu; quem recebe a carteira não as herda. **(Claude)** O backfill
   dos contratos de antes usa o último corretor que agiu na negociação até o contrato (na prática, o
   autor do registro do contrato) e, sem nenhum, o `corretor_id` de hoje. A regra antiga (a venda
   pelo `corretor_id` de hoje, que a transferência de carteira levava para quem recebia) era a
   decisão 3 **(Claude)** e o item "congelar o vendedor" do "Fica para depois"; a 0062 e a PR #197 a
   trocam.
4. **(Claude)** Meta de 1 a 999 vendas; tirar a meta apaga a linha (sem meta 0).
5. **(Claude)** Desativado não recebe meta nova, mas aparece no mês em que vendeu ou tinha meta.
6. **(Claude)** O painel mora em `/dwhub/desempenho`, pelo menu do avatar, sem nó no pen.

## Pronto quando

- API: `Negociacao.test.ts` (o vendedor na assinatura e no `restore`), `NegociacaoRepository.test.ts`
  (o vendedor fica depois da troca de corretor), `migracaoVendedor.test.ts` (o backfill da 0062 e a
  migration inteira rodada de novo),
  `DrizzleCarteiraDoCorretor.test.ts` (a transferência não mexe no vendedor), `LeiturasDaCopia.test.ts`
  (a venda fora da cópia), `Mes.test.ts`, `MetaDeVenda.test.ts`, `MetaDeVendaRepository.test.ts` (Drizzle igual ao Mock e
  os `CHECK`s), `DefinirMeta.test.ts`, `meta/handlers/rotas.test.ts`, `DesempenhoDosCorretores.test.ts`
  (somas, corte de Fortaleza, cancelada e entregue, desativado, vendedor contra corretor de hoje, a
  saída pelo `DesativarUsuario` com destino, contrato sem vendedor, ordem, papel) e a rota em
  `hub/handlers/rotas.test.ts`; a bateria nas 27 falhas conhecidas.
- Site: `lib/hub/desempenho.test.ts`, `Desempenho.test.tsx`, `leituraDaAuditoria.test.ts`,
  `menuDoPerfil.test.ts`, e o e2e mockado `metas-e-desempenho.spec.ts`; `tsc` limpo.
