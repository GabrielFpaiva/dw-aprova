# Plano · task 119 · entrega A (119.1 topo no iPhone, 119.2 carrossel)

Spec: `docs/superpowers/specs/2026-10-27-task-119-ajustes-do-gabriel-design.md` (C-A1 a C-A7, D-6, D-7).
Frente `dw-aprova-119-a`, branch `fix/task-119-a-abertura`, de `docs/task-119-spec`. App e2e com
`APP_E2E_PORTA_BASE=3320`. Sem banco. Três tasks.

Portão comum do app (da worktree): `cd packages/app && bun x tsc --noEmit` e `bun x biome check --diagnostic-level=error
<caminhos tocados>`.

## A1 · Metas do iOS e folga da logo

- **Agente:** ts-implementador + overlay tela. **Modelo:** sonnet (padrão do papel).
- **Depende de:** nada.
- **Files:** `packages/app/index.html`; `packages/app/src/indexHtml.test.ts` (novo); `packages/app/src/telas/Abertura.tsx`
  (só o bloco da logo, `:77-83`); se o pen precisar: `design/dw-aprova-e-hub.pen`, `design/telas-app/vHulV.png`,
  `qBToN.png` e o script `<pasta do método>/projetos/dw-aprova/ferramentas/pen/pen-119-a-abertura.txt`.
- **Interfaces:** nenhuma.
- **Critérios:** C-A1 (teste que lê o `index.html` e acha as duas metas; vermelho antes de pô-las), C-A2 (a folga vem do
  nó `vHulV`: ler com `bun fidelity:pen node vHulV --depth 3`; valor de token da escala, nunca `pt-[..]`), C-A3 (achar em
  `node_modules/@capacitor/android` onde o `--safe-area-inset-top` é posto e escrever arquivo:linha no relatório; nada
  muda nele).
- **Portão:** `cd packages/app && bun test src/indexHtml.test.ts src/telas/Abertura.test.tsx` e a régua
  `PENCIL_MCP_BIN=… bun fidelity --group app-entrada` (código 0).
- **Passos:** 1. teste vermelho do `index.html`; 2. as duas metas; 3. ler `vHulV`; 4. folga na Abertura (e, se o pen não
  a tiver, o script do pen pela `penx.sh`, export pela CLI, deriva medida fora da caixa — lista §8); 5. régua; 6. C-A3.

## A2 · Carrossel em 3 s, com toque e arrasto

- **Agente:** ts-implementador + overlay tela. **Modelo:** sonnet (padrão; a regra é pequena e tem `ts-logico` ao lado).
- **Depende de:** A1 (`Abertura.tsx`).
- **Files:** `packages/app/src/lib/carrossel.ts`, `src/lib/carrossel.test.ts`, `src/telas/Abertura.tsx`,
  `src/telas/Abertura.test.tsx`, `src/telas/Abertura.stories.tsx` (comentário `:25`).
- **Interfaces:** produz `EventoDoCarrossel` com `TOCAR` e `ARRASTAR { para }` (o `SEGURAR/SOLTAR por 'dedo'` fica, D-16),
  `gestoDoPonteiro(inicio: {x,y}, fim: {x,y}): 'toque' | 'proxima' | 'anterior' | null`.
- **Critérios:** C-A4 `[lógica]`, C-A5 `[lógica]`, C-A6 (hook com relógio falso: gesto às 2,9 s não deixa trocar às
  3,0 s; troca às 5,9 s), e a parte de unidade do C-A7.
- **Portão:** `cd packages/app && bun test src/lib/carrossel.test.ts src/telas/Abertura.test.tsx`.
- **Passos:** 1. testes vermelhos de `proximoEstado` (TOCAR, ARRASTAR, volta nas pontas, intervalo 3000) e de
  `gestoDoPonteiro` (9 px = toque, 41 px horizontal = arrasto, 41 px com |dy| maior = nada); 2. a regra; 3. o relógio
  recomeça por gesto (um contador de gestos no estado, dependência do efeito do `setTimeout`); 4. `Abertura.tsx`: o
  `pointerdown` guarda o ponto e segura (dedo), o `pointerup` solta e decide pelo `gestoDoPonteiro`, `pointercancel` e
  `pointerleave` só soltam; `touch-action: pan-y` na section (classe do Tailwind `touch-pan-y`); o pontinho para a
  propagação; o foco de teclado continua segurando; o `aria-live` fica `polite` depois de um gesto; 5. comentário da story.

## A3 · e2e da Abertura

- **Agente:** ts-testador-e2e + overlay. **Modelo:** sonnet (padrão).
- **Depende de:** A2.
- **Files:** `packages/app/e2e/abertura.spec.ts`.
- **Critérios:** C-A7 (e2e com toque emulado — contexto com `hasTouch` e `Input.dispatchTouchEvent` pelo CDP, nunca
  `page.mouse`: troca a cada 3 s, toque passa, arrasto para a esquerda passa e para a direita volta, os
  pontinhos acompanham, o relógio não troca com o dedo na tela, foco de teclado segura, movimento reduzido não anda sozinho e o gesto anda), C-A2 (com
  `--safe-area-inset-top: 47px` posto no `documentElement`, o topo da logo fica abaixo de 47 px mais a folga).
- **Portão:** `cd packages/app && APP_E2E_PORTA_BASE=3320 PLAYWRIGHT_CHANNEL=chrome bun e2e/rodar.ts e2e/abertura.spec.ts`.

O iPhone real (D-6) é do Gabriel, depois do merge: vai no corpo da PR.
