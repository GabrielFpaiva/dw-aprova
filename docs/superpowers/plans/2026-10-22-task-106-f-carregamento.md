# Plano · frente F · 106.10 carregamento da landing

Spec: `docs/superpowers/specs/2026-10-22-task-106-10-carregamento-design.md`. Worktree `../dw-aprova-106-f`, branch
`perf/task-106-f-carregamento` (base `main` `af569888`). Porta 3220. Sem banco. Pré-voo: `bun install` na worktree e
`git worktree add ../dw-aprova-106-f-base af569888` (detached) com `bun install`, para o "antes" do C-F7.

Três tasks. F1 e F2 vão em paralelo (arquivos disjuntos; a constante de hosts é da F2 e a F1 não a usa); F3 depois.

## F1 · O hero e as capas otimizados, e o aquecimento do mesmo `srcSet`

- **Agente:** `ts-implementador` + overlay `implementador-tela`.
- **Modelo:** opus — abertura de cinema (escala, recorte, véu), troca de rota sem piscar provada por e2e, e estado
  assíncrono do aquecimento.
- **Files:**
  - `packages/site/lib/capas.ts`, `lib/capas.test.ts`
  - `packages/site/components/hero/Barra.tsx` (o efeito devolve o cancelamento)
  - `packages/site/components/landing/Hero.tsx`, `Hero.test.tsx`
  - `packages/site/components/landing/Capa.tsx`
  - `packages/site/components/como-funciona/Storytelling.tsx` (capa `:28` e passos `:155`)
  - `packages/site/components/colaboradores/CapaColaboradores.tsx`, `components/duvidas/Duvidas.tsx`
  - `packages/site/app/(marketing)/contato/page.tsx`
  - CSS: `app/globals.css:478-486` (`.story-hero-media`), `styles/landing.css:1080-1086` (`.lp-capa .story-hero-media`,
    `.lp-passo-foto`) — a `img` preenche o `div`, que guarda escala, recorte, `filter` e ken-burns
  - `packages/site/e2e/landing.spec.ts` (`:503-521` casa a URL otimizada e vira a prova do C-F3 em 390 DPR 3 e 1440 DPR
    1; `:613-614` espera as capas que viraram `img`; um caso do hero; o caso do C-F10 para hero e capa)
  - comentários que descrevem o aquecimento, com texto novo (aquece o mesmo `srcSet`, depois do `load`, fora de conexão
    lenta): `lib/capas.ts:9-14`, `Capa.tsx:18-19`, `Hero.tsx:62-63`, `Barra.tsx:34`
- **Interfaces:** produz a função da capa (rota → `{ src, srcSet, sizes }` pelo `getImageProps`), usada pela capa e pelo
  aquecimento.
- **Critérios:** C-F1, C-F2 `[lógica]` (+ os testes de estado assíncrono), C-F3, C-F5, C-F9, C-F10 (hero e capas).
- **Portão:** `cd packages/site && bun test lib/capas.test.ts components/landing && bun x tsc --noEmit && bun x biome
  check --diagnostic-level=error <tocados>`; e2e `e2e/landing.spec.ts` na 3220 (config temporária, `--workers=1`).

## F2 · Os cards, a constante de hosts e a configuração

- **Agente:** `ts-implementador` + overlay `implementador-tela`.
- **Modelo:** sonnet — padrão do papel; regra de domínio pequena e config.
- **Files:**
  - módulo novo da constante de hosts (ex.: `packages/site/lib/imagensLiberadas.ts`, importável pelo `next.config.ts`
    sem puxar `lib/vitrine.ts`) + teste
  - `packages/site/lib/vitrine.ts`, `lib/vitrine.test.ts` (`fotoOtimizavel`)
  - `packages/site/components/landing/CardImovel.tsx`, `CardImovel.test.tsx` (`sizes` pela largura do card; `onError`
    → crua)
  - `app/globals.css:289-294` (`.imovel-foto-img`)
  - `packages/site/next.config.ts` + teste novo do config (`headers`, `remotePatterns` derivado da constante,
    `minimumCacheTTL`)
  - `packages/site/components/landing/Home.stories.tsx` (só se o card mudar de prop)
- **Antes de escrever o `CardImovel.test.tsx`:** confira se `next/image` com `src` remoto fora de `production` lança
  "hostname not configured" no teste; se lançar, o teste injeta o config.
- **Critérios:** C-F4 `[lógica]`, C-F6, C-F10 (card).
- **Portão:** `cd packages/site && bun test lib/vitrine.test.ts lib/imagensLiberadas.test.ts components/landing && bun x
  tsc --noEmit && bun x biome check --diagnostic-level=error <tocados>`.

## F3 · Medida antes e depois, régua e e2e

- **Agente:** `ts-verificador` + overlay `verificador`.
- **Modelo:** haiku — mecânico: o mesmo script em dois builds, números copiados.
- **Files:** nenhum do repo (o script de 22/10 no scratchpad; `../dw-aprova-106-f-base` para o "antes").
- **Critérios:** C-F7 (com as regras da medida: cache de imagens aquecido uma vez, três frias, janela até o `load`,
  `effectiveType` registrado), C-F8, C-F9 (e2e completo da landing).
- **Portão:** a tabela antes/depois com os números da saída do script; os códigos de saída da régua e do e2e.

## Ordem e commits

F1 e F2 em paralelo; um commit por task depois do `MATCH`, F2 antes de F1 se a F1 importar algo dela (não deve); F3
depois do último. Revisão: duas passadas na branch inteira (§2, §3, §5, §8, §10); `ts-logico` nos critérios `[lógica]`
(C-F2, C-F4) junto com os portões finais.
