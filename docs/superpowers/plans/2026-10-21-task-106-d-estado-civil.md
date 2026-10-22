# Task 106, PR D — o cliente declara o estado civil pelo app

**Spec:** `docs/superpowers/specs/2026-10-21-task-106-ajustes-do-pablo-design.md`, frente D (C-D1 a C-D11, D-4) e a matriz
"declarar o estado civil". Subtask [106.3](https://app.clickup.com/t/86e3uewfk). Branch `feat/task-106-d-estado-civil`
a partir de `docs/task-106-spec`, como as outras; **antes de a D2 tocar o `dw-aprova-e-hub.pen`, merge da ponta de
`feat/task-106-b-app`** (nunca rebase), e a cada mudança posterior no pen da B, a D roda de novo o script dela sobre o pen
final da B. Worktree `../dw-aprova-106-d`; schema `dw_aprova_106_d`; e2e do app com a trava do 5437. A PR D vai para a
`main` depois da B.

## Restrições

- Sem migration (a coluna e o enum existem desde a 0046).
- Sem `TelaId` nem `EstadoJornada` novos (D-4).
- API e app na mesma PR, pelo sinal de presença `'estadoCivil' in jornada`.
- Import de token de DI com o `biome-ignore` do `CLAUDE.md`. Testes da API pela bateria, de dentro de `packages/api`.

## Task D1 · Rota do app e jornada com o estado civil (API)

**Agente:** ts-implementador (API) · **Modelo:** sonnet (padrão).
**Portão:** `cd packages/api && bun x tsc -p tsconfig.json --noEmit` · biome nos tocados · bateria `cliente jornada
documento shared/auditoria`.
**Files:** `packages/api/src/cliente/usecases/DeclararMeuEstadoCivil.ts` (novo, + teste), `cliente/handlers/external.ts`,
`cliente/registry.ts`, `jornada/usecases/ObterJornada.ts` (+ teste), o teste de rota no padrão das rotas do app
(`LeiturasDoApp.http.test.ts` ou o de `InformarRenda`), `shared/auditoria/acoes.ts` (só se o `declarar_estado_civil` precisar
aceitar autor cliente), a leitura da A12 (`leituraDaAuditoria`) e o teste dela.
**Interfaces:** `PUT /cliente/estado-civil` `{ estadoCivil: EstadoCivil }` → `{ estadoCivil }`, com `portaDoApp`; 409
`ESTADO_CIVIL_JA_DECLARADO` (D-10); `GET /jornada` + `estadoCivil: EstadoCivil | null`.
**Critérios:** C-D1 a C-D5, C-D10, C-D11; D-10 com teste de cada estado da jornada (aceita nos três da renda e com o
nulo; 409 fora deles com valor declarado) e o `de === para` sem gravar nem auditar.
**Sítios:** `grep -rn "estadoCivil" packages/api/src --include=*.ts -l` para conferir que nenhum leitor que decide pela
régua lê sem trava (C-D4).

## Task D2 · 05B e 20.1 no app

**Agente:** ts-implementador (tela) · **Modelo:** sonnet (padrão).
**Portão:** `cd packages/app && bun test src` · tsc · biome · `bun fidelity --group app-preaprovacao` e
`--group app-compra` saem 0.
**Files:** `packages/app/src/api/tipos.ts` (`Jornada.estadoCivil?`), `src/api/rotasDaApi.ts` (`declararEstadoCivil`),
`src/lib/estadoCivil.ts` (novo: opções e rótulos, + o teste que compara com o enum da API),
`src/telas/TipoDeRenda.tsx` (+ story; a escolha do estado civil no topo e as opções de renda `aria-disabled` até ela,
D-11), `src/rotas/preaprovacao.tsx` (o toque na renda manda PUT → renda, pela mesma trava), `src/rotas/montadas.test.tsx`
(`:1111,1141,1163`, que tocam a renda direto — C-D7b), `src/telas/MeusDocumentos.tsx`
(+ story), `src/rotas/compra.tsx` (lê a jornada e relê depois de declarar), testes das telas e das rotas,
`design/dw-aprova-e-hub.pen` (`t72xN7`, `t31Doc`), `ferramentas/pen/106-d-estado-civil.*`, `design/telas-app/t72xN7.png`,
`design/telas-app/t31Doc.png` (e `oIOwy.png` se o nó mudar).
**Interfaces:** consome D1 (pode andar em paralelo: o contrato está fixo aqui).
**Critérios:** C-D6 a C-D9, C-D7b e a matriz da spec linha a linha (inclusive o 409 com o texto da matriz).

## Task D3 · e2e do app

**Agente:** ts-testador-e2e · **Modelo:** sonnet (padrão).
**Portão:** o e2e do app (`packages/app/e2e`, com a trava) verde.
**Files:** `packages/app/e2e/preaprovacao.spec.ts` (`:30` toca a renda direto; estender: o cliente escolhe "Casado" na
05B e chega à 20.1 com a certidão de casamento pedida); o caso da 20.1 com o estado civil nulo.
**Critérios:** o aceite do ClickUp (C-D10) pela tela.

## Ordem

D1 começa já (só API). D2 espera o commit do pen da B1/B2 e o merge da B → D1 e D2 → D3.
