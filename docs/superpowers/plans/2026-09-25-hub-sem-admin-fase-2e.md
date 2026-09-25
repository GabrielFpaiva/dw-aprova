# Hub sem admin · Fase 2E — saem as telas e as leituras órfãs do admin · Implementation Plan

**Goal:** tirar do código o que só o admin usava e que o Dono não herdou. Depois da 2D, o Dono entra
pela D01 e navega por `Visão geral · Clientes · Equipe · Imóveis`; as telas do admin que sobraram
ficaram sem entrada, e as leituras delas sem quem as chame.

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md` — "Leitura do Hub" (o que sai,
o que fica só com o correspondente) e "Telas › Saem".

**Base:** `integracao/fase-2` depois da 2D (#81). Entrega por PR na `integracao/fase-2`.

**Fora da 2E:** o pen. As telas do admin continuam desenhadas no `design/dw-hub.pen`; tirá-las é da
fase 3 (limpeza), junto com a pasta `components/hub/admin/` → `hub/dono/`.

## O que sai

| Tela | Site | API |
|---|---|---|
| A01 · Visão geral do admin | `admin/VisaoGeral`, `VisaoGeralConectada` | `VisaoGeralAdmin`, `GET /hub/admin/visao-geral` |
| A02 · Leads para recuperar | `admin/LeadsParaRecuperar`, `LeadsConectada` | `FilaDeLeads`, `GET /hub/admin/leads` |
| A05 · Negociações | `admin/Negociacoes`, `NegociacoesConectada`, a rota `/dwhub/negociacoes` | `ListaDeNegociacoes`, `GET /hub/admin/negociacoes` |
| A08 · Processo Caixa do admin | `admin/ProcessoCaixa`, `ProcessoConectada` | `DetalheDoProcesso`, `GET /hub/admin/financiamentos/:id` |
| A06 · o painel "Solicitação aberta" | o painel e o "Avançar etapa" da `Negociacao`, que fica só a D06 | — |
| A14 · o seletor de corretor | `quem`, `corretores`, `corretorId`, `QuemCadastra` | — (a API já recusa o Dono) |

E as entradas desses nós no grupo `admin` do `fidelity.config.json` (A01, A02, A05, A06, A08, A14 a
A14.6).

## Decisões desta fase

1. **A A07 fica, só do correspondente.** `FilaDeProcessos` passa a `[CORRESPONDENTE]` e sempre recorta
   nos processos dele (`correspondenteId` obrigatório no repositório). `/dwhub/financiamentos` e
   `/dwhub/financiamentos/:id` passam a exigir `CORRESPONDENTE`.
2. **`DetalheDaNegociacao.solicitacao` fica.** Parece órfão (a D06 passa `null`), mas é a mesma leitura
   que a B08 do corretor usa para recusar troca e cancelamento com pedido antigo pendente (fase 1). Sai
   junto com essa guarda, na fase 3. Pelo mesmo motivo ficam `TROCA_SOLICITADA` e `AGUARDANDO_TROCA`
   nas leituras.
3. **Os estados da A14 viram stories da B14, sem régua.** O pen só desenhou A14.1 a A14.6 na versão do
   admin; na do corretor existem só B14 e B15. Os outros estados continuam no Storybook, sem
   `parameters.fidelity`, até o pen redesenhá-los.
4. **Os casos-limite da fila de leads passam para a B02.** `tests/casos-limite-do-wireframe.test.ts`
   testava a régua "quem tem negociação viva sai da fila" na A02; a B02 (`LeadsDoCorretor`) usa a
   mesma régua. O indicador `recuperadosNoMes`, que só a A02 tinha, sai com ela.

## Verificação

- API: `bun test` em `packages/api` (as 8 de Auth dependem do GoTrue local).
- Site: `tsc`, `bun test lib`, e2e.
- Fidelidade: `dono` e `corretor` com os mesmos números antes e depois (a mudança não mexe em pixel das
  telas que ficam).
