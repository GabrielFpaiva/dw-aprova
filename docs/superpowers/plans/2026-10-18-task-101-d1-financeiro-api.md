# Task 101, PR D1 — a leitura da Equipe ganha a aba "Financeiro" (API)

> **Execução:** skill pessoal `orquestrar-task`; commit com o marcador `(101-D1 task 1)`.

**Goal:** `GET /hub/admin/equipe` aceita `aba=FINANCEIRO`, conta os ativos do papel e lista só eles e os convites
pendentes de Financeiro. O site (aba na D03/A11, com o desenho no pen) vem na PR D2, **depois** que esta estiver no ar:
mandar `?aba=FINANCEIRO` para a API de antes daria 400.

**Spec:** `docs/superpowers/specs/2026-10-18-task-101-pendencias-da-auditoria-design.md` (divisão D1/D2; subtask
[101.7](https://app.clickup.com/t/86e3rjha9)). Branch `feat/task-101-d1-financeiro-api` a partir da `main` (com o
cherry-pick `27c9f001`); worktree `C:/Users/detup/Desktop/dw-aprova-101-d1`; schema `dw_aprova_101_d1`.

## Task 1: A aba "Financeiro" na leitura da Equipe

**Agente:** dw-implementador-api
**Files:** `packages/api/src/hub/repositories/LeiturasDoHub.ts` (`ABAS_DA_EQUIPE`), `packages/api/src/hub/usecases/EquipeComCarga.ts`
(contagem no schema de saída), `packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts` (filtro, contagem, retorno
e o papel do convite), `packages/api/src/hub/usecases/Equipe.test.ts` (ou o teste da leitura da Equipe que existir);
o `Mock*` da leitura se ele montar a contagem.
**Interfaces (Produces):** `ABAS_DA_EQUIPE` com `'FINANCEIRO'` (entre `ADMINISTRADORES` e `DESATIVADOS`); a contagem
de saída com a chave `FINANCEIRO`.
**O que fazer (101.7):**
- `FINANCEIRO` em `ABAS_DA_EQUIPE`.
- No filtro da lista: `ativo and papel = 'FINANCEIRO'`.
- Na contagem: `count(*) filter (where ativo and papel = 'FINANCEIRO')`, e a chave no schema de saída e no retorno.
- No papel do convite pendente por aba (hoje um ternário que manda todo papel que não é corretor nem correspondente
  para `GERENTE`): **um mapa explícito de aba para papel** — senão a aba nova cairia em `GERENTE`. Confira a condição
  vizinha que decide quando a lista de convites entra (a que compara `aba` com cada nome de aba) e inclua a aba nova
  nela.
- Confira se o papel `FINANCEIRO` existe no enum do banco e em `packages/api/src/shared/auth/Papel.ts` (a subtask diz
  que é convidável).
**Critérios:** a aba conta e lista só os Financeiros ativos; os convites pendentes de Financeiro aparecem na aba
Financeiro e não em Gerentes; os de Gerente não aparecem em Financeiro; `?aba=FINANCEIRO` é aceito (antes, 400).
**Testes primeiro:** contagem e lista com um Financeiro ativo e um convite de Financeiro; o convite de Gerente fora da
aba; o de Financeiro fora da aba de Gerentes. Vermelho → verde.
**Portões:** bateria de `src/hub src/equipe` (de `packages/api`, com o schema próprio), `bun x tsc -p tsconfig.json
--noEmit`, biome só nos arquivos tocados (imports de token de DI com o `biome-ignore`).
