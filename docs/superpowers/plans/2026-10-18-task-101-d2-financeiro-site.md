# Task 101, PR D2 — a aba "Financeiro" na Equipe (site)

> **Execução:** skill pessoal `orquestrar-task`; commit com o marcador `(101-D2 task N)`.

**Goal:** a D03/A11 ganha a aba "Financeiro" entre "Gerentes" e "Desativados", que lista os Financeiros ativos e os
convites pendentes de Financeiro (a leitura vem da PR D1, #278). **A aba só aparece quando a API a conhece**
(`'FINANCEIRO' in contagem`): com a API de antes, que responde 400 a `?aba=FINANCEIRO`, ela não aparece e nada é
pedido — esta PR pode entrar antes ou depois da #278.

**Spec:** `docs/superpowers/specs/2026-10-18-task-101-pendencias-da-auditoria-design.md` (divisão D1/D2; subtask
[101.7](https://app.clickup.com/t/86e3rjha9)). Branch `feat/task-101-d2-financeiro-site` a partir da `main`; worktree
`C:/Users/detup/Desktop/dw-aprova-101-d2`. Só site.

**Desenho (no pen, aprovado pelo Pablo):** aba "Financeiro  0" em `JK41B` (A11) e `Hznv4` (D03), depois da quarta aba;
alvos em `design/telas/JK41B.png` e `design/telas/Hznv4.png`.

## Global Constraints

- O site tolera a API de antes: aba visível só com `'FINANCEIRO' in contagem`; `?aba=FINANCEIRO` na URL sem a aba
  visível vira "Todos" (como hoje).
- O seletor "Filtrar por perfil" sai de `ABAS`: ganha "Financeiro" junto com a aba, com a mesma condição.
- O número da aba conta só os ativos; a lista inclui os convites pendentes. O texto de vazio da aba Financeiro
  considera os dois (sem Financeiro ativo nem convite: "Nenhum Financeiro na equipe." — ou o texto de vazio que as
  outras abas usam, na mesma forma).
- e2e com porta própria (cópia temporária do config, porta 3180). Git: sem stash/checkout.

## Task 1: A aba "Financeiro" na D03/A11

**Agente:** dw-implementador-tela
**Files:** `packages/site/components/hub/gerente/Equipe.tsx` (+ teste), `components/hub/gerente/conectadas/EquipeConectada.tsx`
(`ABAS_DA_EQUIPE`, `EquipeLida.contagem` com `FINANCEIRO` opcional), `components/hub/gerente/Equipe.stories.tsx` e
`Equipe.a11.stories.tsx` (contagem com `FINANCEIRO: 0`, para casar com o pen), os mocks que fixam `contagem` nos e2e
(`e2e/feedback-de-clique.spec.ts`, `navegacao-do-hub.spec.ts`, `redistribuir-pela-linha.spec.ts`, `trocar-papel.spec.ts`,
`desativar-da-equipe.spec.ts` — este tem uma chave `CONVITES` que não existe: tire), e um e2e novo
`e2e/aba-financeiro.spec.ts`.
**Critérios:** com `FINANCEIRO` na contagem, a aba aparece entre Gerentes e Desativados, clicar pede
`/hub/admin/equipe?aba=FINANCEIRO` e mostra a lista; sem a chave (API de antes), a aba e a opção do seletor não
aparecem e nenhum pedido leva `aba=FINANCEIRO`, nem com `?aba=FINANCEIRO` na URL; régua `bun fidelity --pen JK41B` e
`--pen Hznv4` aprovando.
**Testes primeiro:** unitário do `Equipe` (aba com e sem a chave); e2e dos dois caminhos.

## Portões

Site: tsc, biome nos arquivos, `bun test lib/auth lib/hub`, `components`, `app` (separados), e2e (os mexidos e o novo, 1
worker, porta própria), régua `bun fidelity --group admin` e `--group gerente` (a orquestradora roda). Revisão.
