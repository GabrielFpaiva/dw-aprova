# Task 93 — Sem unidade: o cliente escolhe só a preferência de andar

Reunião de 08/10/2026. ClickUp `86e3n5zh0`.

## A decisão

- O cliente **não escolhe unidade**. Escolhe a **preferência de andar**: térreo, andar intermediário ou
  último andar (`TERREO`, `INTERMEDIARIO`, `ULTIMO`).
- **Ninguém cadastra unidade**, e a unidade **nunca entra** no sistema, nem na assinatura.
- O **valor vem do empreendimento** (o valor do prédio): simulação, VGV e comissão.

## O que existe hoje (mapa)

A unidade é o eixo do funil comercial:

| Onde | Como usa a unidade |
|---|---|
| `estoque` | `unidade` (bloco, número, andar, planta, valor, estado) e `unidade_historico`. Estados `DISPONIVEL → EM_NEGOCIACAO → RESERVADA → VENDIDA`, mais `BLOQUEADA`. CRUD do Gerente (A08/A09/A10). |
| `interesse` | `interesse.unidade_id` obrigatório; índice "um interesse vivo por cliente e unidade"; `RegistrarInteresse` (app) e `RegistrarInteresseDoCorretor` exigem a unidade `DISPONIVEL` e publicada. Estado `UNIDADE_ESCOLHIDA`. |
| `negociacao` | `negociacao.unidade_id` obrigatório; índice "uma negociação viva por unidade". `IniciarNegociacao` tira a unidade do estoque (`EM_NEGOCIACAO`), `AvancarEtapa` reserva/vende e congela o **VGV = valor da unidade** na assinatura, `CancelarNegociacao` devolve. `AbrirNegociacaoDireta` (B16) escolhe a unidade. |
| `visita` | `visita.unidade_id` obrigatório, copiado do interesse. |
| `conducao` / `solicitacao` | `TrocarUnidade` e a solicitação `TROCA_DE_UNIDADE` (pré-bloqueio da unidade nova). |
| `hub` (leituras) | ~35 `join unidade` para chegar ao empreendimento e mostrar "Bloco A · 101": carteira, filas, estoque (A08/A09/A10/B10), busca global, abas, financeiro, cópia do titular. |
| site | ~60 arquivos e 26 e2e: B10 (estoque do corretor e escolha da unidade), A08/A09/A10 (cadastro de unidade), diálogos de nova negociação, cabeçalhos "empreendimento · unidade". |

## O modelo novo

- `preferencia_andar` (enum `TERREO`, `INTERMEDIARIO`, `ULTIMO`).
- `empreendimento.valor` (numeric, anulável): o valor do prédio. O Gerente informa no cadastro do
  empreendimento. Sem ele, a venda não assina (o VGV não teria de onde vir).
- `interesse` e `negociacao` ganham `empreendimento_id` (obrigatório; o de antes é preenchido pela
  unidade na migration) e `preferencia_andar` (anulável: o de antes não tem). `unidade_id` passa a
  aceitar nulo. `visita` ganha `empreendimento_id` e `unidade_id` passa a aceitar nulo.
- Índice novo: um interesse vivo por cliente e **empreendimento**, só nos registros sem unidade (os de
  antes podem ter dois interesses vivos em unidades do mesmo prédio, e o índice não pode recusá-los).
- Sem unidade, não há estoque por unidade: a negociação não bloqueia, não reserva e não vende nada.
  Vários clientes negociam o mesmo empreendimento ao mesmo tempo. O "uma negociação viva por cliente"
  continua.
- **VGV na assinatura** = valor do empreendimento (negociação sem unidade) ou valor da unidade
  (negociação de antes, que ainda tem a unidade).
- `TrocarUnidade` e a solicitação de troca só valem para a negociação de antes; a nova recusa
  (`NEGOCIACAO_SEM_UNIDADE`).

**Segurança de dados.** Nada é apagado: as tabelas `unidade` e `unidade_historico`, as colunas
`unidade_id` e os índices de unidade ficam. A migration só acrescenta e afrouxa `NOT NULL`. A
negociação de antes continua mostrando a unidade que tinha, só leitura. A remoção física fica para uma
task futura, com o ok do Gabriel.

## Compatibilidade

A Vercel publica antes do Render, e as duas PRs não sobem juntas:

- A API aceita os dois pedidos: `unidadeId` (o site de antes) ou `empreendimentoId` +
  `preferenciaAndar` (o novo). Com `unidadeId`, o empreendimento vem da unidade e o fluxo de antes segue.
- As leituras mantêm os campos de unidade (anuláveis) e acrescentam `empreendimento`,
  `preferenciaAndar` e `valorDoEmpreendimento`. O site de antes, lendo uma negociação nova (sem
  unidade), cai no fallback do campo vazio.

## Plano

**PR 1 — API (esta).**
1. Migration aditiva (enum, colunas, backfill de `empreendimento_id`, `unidade_id` anulável, índice novo).
2. Entidades `Interesse`, `Negociacao`, `Visita`: `empreendimentoId`, `preferenciaAndar`, `unidadeId`
   opcional. `Empreendimento.valor`.
3. Usecases: `RegistrarInteresse`/`RegistrarInteresseDoCorretor` com empreendimento + preferência;
   `IniciarNegociacao`, `AvancarEtapa`, `CancelarNegociacao` sem mexer em unidade quando não há;
   VGV do empreendimento; `AbrirNegociacaoDireta` com empreendimento + preferência; `TrocarUnidade` e
   troca de unidade recusam negociação sem unidade; `AgendarVisita` copia o empreendimento.
4. Leituras do Hub: o empreendimento pelo `empreendimento_id` da negociação/interesse, a unidade por
   `left join`, e a preferência na resposta.

**PR 2 — telas.** B10 e os diálogos de nova negociação/interesse escolhem empreendimento + preferência;
A08/A09/A10 perdem o cadastro de unidade e o empreendimento ganha o campo de valor; os cabeçalhos
mostram "empreendimento · térreo" no lugar de "bloco · número"; stories e e2e.
