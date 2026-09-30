# Task 73 · API + Hub · Metas e desempenho dos corretores

Da supertask da reunião de 29/09 (noite), frente H, decisão 12
(`2026-09-29-supertask-reuniao-gerente-design.md`): "Quantidade de vendas por mês por corretor,
definida pelo Gerente. 'Venda' é negociação com contrato assinado no mês. O painel mostra meta,
realizado e VGV." Depende da task 70, que grava a venda na negociação na assinatura do contrato.
Migration `0061_metas_de_venda`.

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
- **A leitura no Hub.** `GET /hub/gerente/desempenho?mes=AAAA-MM` (`DesempenhoDosCorretores`, só o
  Gerente; sem `mes`, o corrente de Fortaleza pelo `Relogio`). Por corretor: `meta`, `vendas`, `vgv`,
  `comissao`, `vendasSemComissao`; e os totais. "Venda" é a negociação com `contrato_assinado_em` no
  intervalo do mês (o índice da 70), pelo `corretor_id` da negociação, **sem a `CANCELADA`** (guarda a
  venda, mas desfez o negócio) e com a `IMOVEL_ENTREGUE`. VGV e comissão são `sum` do que o contrato
  gravou, em `numeric` no banco e devolvidos em texto com duas casas: nada de refazer a conta. A
  venda sem percentual na assinatura soma zero na comissão e conta em `vendasSemComissao`. Aparecem
  os corretores ativos e quem mais tiver venda ou meta no mês (o desativado continua no mês em que
  vendeu). Ordem: vendas, depois nome. Rota nova só em `/hub/gerente` (a API de antes não tem nem
  essa nem o apelido `/hub/dono`).

### Site

- **Tela nova `/dwhub/desempenho`** ("Metas e desempenho"), pelo menu do avatar do Gerente (item
  `DESEMPENHO`, depois do Financeiro, pelo mesmo motivo: a navbar do Gerente é a do pen). O mês mora
  na URL (`?mes=`); o seletor vai do mês seguinte a onze meses antes. Três indicadores (vendas com a
  meta da equipe, VGV, comissão com "N sem percentual") e a tabela: corretor (selo "Desativado"),
  "3 de 4 · 75%" (selo verde com a meta batida) ou "2 · sem meta", VGV, comissão e "Definir meta".
- **Diálogo "Meta de …"** (`DialogoDeMeta`): o número, vazio tira a meta ("Tirar a meta"); o Salvar
  só liga quando muda, o campo fica `readOnly` salvando, a recusa aparece no diálogo
  (`mensagemDoErroDaMeta`) e o 409/422 relê a tela. O mês que já acabou não oferece a ação.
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

## Migration `0061_metas_de_venda`

- Tabela `meta_de_venda`: `id`, `corretor_id` (FK `usuario`), `mes char(7)`, `quantidade integer`,
  `definida_por` (FK `usuario`), `definida_em`; índice único `(corretor_id, mes)`; `CHECK`s
  `meta_de_venda_mes` (`AAAA-MM` válido) e `meta_de_venda_quantidade` (1 a 999). RLS ligado, sem
  política (como as outras).
- Tabela nova, nada a converter. Idempotente (`IF NOT EXISTS`, FKs em blocos `DO`). Gerada com o
  drizzle e renomeada para o número reservado; `when` 1790747400000; o snapshot `0061` encadeia na
  0057 (o orquestrador reencadeia com a 0058–0060 no merge).
- Contagem em `drizzle.__drizzle_migrations` depois do lote: **61** (0000–0061 sem a 0056; no banco da task, sem a 0058–0060, 58). Linha em
  `docs/migrations-pendentes.md`.

## Transição

- A API do lote sem a 0061: só o painel e o `PUT /metas` dão 500; o resto não lê a tabela. Pode ir
  antes da API (a API de hoje não a conhece).
- Site novo com a API de antes: o item do menu leva a uma tela que responde com o erro da leitura
  (a rota não existe). Vai no lote, junto com a API.

## Fica para depois

- **O corretor da venda congelado na assinatura.** A leitura usa `negociacao.corretor_id`, e o
  `TransferirCarteira` move as negociações não encerradas, inclusive em `CONTRATO_ASSINADO`: quando um
  corretor sai com contratos assinados e ainda não entregues, as vendas dele (também as de meses
  passados) passam para quem recebeu a carteira. O caminho é uma coluna `vendedor_id` gravada pelo
  `assinarContrato` da 70 (e um backfill pelo evento do contrato). Não fiz para não mexer na entidade
  `Negociacao` que a 70 acabou de mudar.
- O corretor ver a própria meta e o realizado na B01 (sem a comissão, que é do Gerente).
- Meta em VGV (R$) além da quantidade; meta da equipe definida à parte da soma das individuais.
- Gráfico de evolução mês a mês.

## Decisões para conferir

1. **(Claude)** A cancelada depois do contrato não conta (sugestão da spec da 70); a entregue conta.
2. **(Claude)** Só o mês corrente e os seguintes aceitam meta; o que acabou não muda
   (`META_DE_MES_ENCERRADO`), para a avaliação de quem fechou o mês não ser reescrita.
3. **(Claude)** A venda conta para o `corretor_id` da negociação hoje (ver "fica para depois").
4. **(Claude)** Meta de 1 a 999 vendas; tirar a meta apaga a linha (sem meta 0).
5. **(Claude)** Desativado não recebe meta nova, mas aparece no mês em que vendeu ou tinha meta.
6. **(Claude)** O painel mora em `/dwhub/desempenho`, pelo menu do avatar, sem nó no pen.

## Pronto quando

- API: `Mes.test.ts`, `MetaDeVenda.test.ts`, `MetaDeVendaRepository.test.ts` (Drizzle igual ao Mock e
  os `CHECK`s), `DefinirMeta.test.ts`, `meta/handlers/rotas.test.ts`, `DesempenhoDosCorretores.test.ts`
  (somas, corte de Fortaleza, cancelada e entregue, desativado, ordem, papel) e a rota em
  `hub/handlers/rotas.test.ts`; a bateria nas 27 falhas conhecidas.
- Site: `lib/hub/desempenho.test.ts`, `Desempenho.test.tsx`, `leituraDaAuditoria.test.ts`,
  `menuDoPerfil.test.ts`, e o e2e mockado `metas-e-desempenho.spec.ts`; `tsc` limpo.
