# Vídeo de lançamento e "Libere seu acesso ao app" — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A home da landing abre um vídeo de lançamento mudo na primeira visita e libera o APK e a versão web do app a quem deixar nome e WhatsApp.

**Architecture:** Três peças independentes na home (`packages/site`): `AcessoAoApp` (botão + formulário reaproveitado + links liberados), `VideoDeLancamento` (abre sozinho uma vez) e o app web com um aviso de instalação (`packages/app`). O vídeo é produzido fora do repo em Remotion; o repo só recebe URLs por env.

**Tech Stack:** Next 16 (site), Vite/React (app), Remotion + ffmpeg + ElevenLabs (vídeo), Playwright (e2e).

**Spec:** `docs/superpowers/specs/2026-10-23-video-lancamento-e-acesso-ao-app-design.md`

## Global Constraints

- Executar numa worktree criada da `main` (a pasta atual está em `feat/task-115-assistente-detalhe`); sessões paralelas trocam a branch.
- Reaproveitar `components/captura/FormularioDeCaptura.tsx` e `enviarCaptura` (`lib/captura.ts`). Nenhum formulário nem endpoint novo.
- **O enum de origem é fechado e igual ao da API** (`ORIGENS_DA_API`, com teste que confere). Não criar origem nova: o lead da home usa `origem: 'SITE'` e `campanha: 'home-acesso-app'`. Isto corrige a spec, que previa origem nova.
- Sem JavaScript o formulário não envia (regra existente).
- Todo acesso a `localStorage` em `try/catch`; a página renderiza sem ele.
- Vídeo: autoplay mudo `playsInline`, legenda `.vtt`, não abre com `prefers-reduced-motion`, `preload="none"` fora do modal, só abre na primeira visita.
- Texto ao usuário em português; código de infraestrutura em inglês; commits em inglês, **sem** `Co-Authored-By` e sem rodapé "Generated with Claude Code".
- Chave da ElevenLabs só em `.env` gitignored da pasta do vídeo. Nunca no repo.
- Antes de abrir a PR: `/revisar-pr`. Merge só por "Create a merge commit" do Gabriel.
- Gerar APK novo e subir arquivos para hospedagem é ação do Gabriel; o plano só usa as URLs que ele passar.

## Review Focus

- Pessoa já liberada volta à home: vê os links direto, sem formulário (flag no `localStorage`).
- `localStorage` bloqueado (aba anônima): vídeo abre a cada visita no pior caso, mas nada quebra; formulário ainda funciona.
- Envio do lead falha (`rede`, `limite`, `recusado`, `falha`): links **não** liberam; mensagem do `MENSAGEM_DO_RESULTADO` aparece.
- iPhone: não existe `beforeinstallprompt`; o passo a passo "Compartilhar > Adicionar à tela de início" aparece.
- Celular 360px: diálogo, vídeo e botões cabem sem rolagem horizontal; o vídeo vertical não estoura a altura.

---

### Task 1: Lógica do acesso (lib pura)

**Files:**
- Create: `packages/site/lib/acessoAoApp.ts`
- Test: `packages/site/lib/acessoAoApp.test.ts`

**Interfaces:**
- Produces:
  - `CAMPANHA_DO_ACESSO = 'home-acesso-app'`
  - `lerLiberado(armazem?: Pick<Storage, 'getItem'>): boolean`
  - `gravarLiberado(armazem?: Pick<Storage, 'setItem'>): void`
  - `linksDoAcesso(env?: { apk?: string; web?: string }): { apk?: string; web: string }` — `web` padrão `https://dw-aprova-app.vercel.app/?instalar=1`; `apk` só existe com `NEXT_PUBLIC_APK_URL` preenchida.
  - `ehIphone(userAgent: string): boolean`

- [ ] **Step 1: Write failing tests** em `acessoAoApp.test.ts`: `lerLiberado` devolve `false` quando `getItem` lança; `true` depois de `gravarLiberado`; `gravarLiberado` não lança com armazém que lança; `linksDoAcesso({})` não traz `apk` e traz `web` com `?instalar=1`; `ehIphone` é `true` para UA de iPhone e iPad, `false` para Android.
- [ ] **Step 2: Run** `bun test packages/site/lib/acessoAoApp.test.ts` (ou o runner que o `lib/captura.test.ts` usa). Expected: FAIL, módulo não existe.
- [ ] **Step 3: Implement** as quatro funções; chave do storage `dw-acesso-liberado`.
- [ ] **Step 4: Run** de novo. Expected: PASS.
- [ ] **Step 5: Commit** `feat(site): add app access state helpers`

### Task 2: Formulário aceita a campanha da home

**Files:**
- Modify: `packages/site/components/captura/FormularioDeCaptura.tsx` (props e montagem do corpo)
- Test: o teste existente do formulário (ao lado do componente) ou `e2e/captura.spec.ts`

**Interfaces:**
- Consumes: `corpoDaCaptura`, `origemDaCaptura` (`lib/captura.ts`), `CAMPANHA_DO_ACESSO`.
- Produces: prop `campanhaDoLead?: string` em `FormularioDeCaptura`. Quando a URL não traz `utm_campaign`, o corpo enviado leva `campanha = campanhaDoLead`; com `utm_campaign` na URL, a da URL prevalece. `aoReceber` já existe e é o gancho para liberar.

- [ ] **Step 1: Write failing test:** com `campanhaDoLead="home-acesso-app"` e URL sem UTM, o `POST /leads/captura` leva `campanha: "home-acesso-app"` e `origem: "SITE"`; com `?utm_campaign=x`, leva `x`. Sem a prop, nada muda para `/contato`.
- [ ] **Step 2: Run** o teste. Expected: FAIL.
- [ ] **Step 3: Implement** a prop; a mescla acontece onde o corpo é montado, sem mexer em `lib/captura.ts`.
- [ ] **Step 4: Run** o teste e `bun test` do site. Expected: PASS, incluindo o teste que confere `ORIGENS_DA_API`.
- [ ] **Step 5: Commit** `feat(site): let the capture form tag a campaign`

### Task 3: Componente `AcessoAoApp` na home

**Files:**
- Create: `packages/site/components/landing/AcessoAoApp.tsx` (cliente), `AcessoAoApp.test.tsx`
- Modify: `packages/site/app/(marketing)/page.tsx` (entre `Hero` e `PorQue`), `components/landing/Hero.tsx` (botão "Libere seu acesso ao app" que rola/abre o componente)

**Interfaces:**
- Consumes: `lerLiberado`, `gravarLiberado`, `linksDoAcesso`, `ehIphone`, `FormularioDeCaptura({ aoReceber, campanhaDoLead })`.
- Produces: `AcessoAoApp()` sem props; seção com id `acesso-ao-app`. Estado: `bloqueado` (mostra formulário com título "Libere seu acesso ao app") e `liberado` (mostra botão **Baixar para Android** só se houver `apk`, botão **Usar versão web** e, se `ehIphone`, os três passos de instalar). `aoReceber` chama `gravarLiberado()` e passa para `liberado`.

- [ ] **Step 1: Write failing tests** (Testing Library, como `Fecho.test.tsx`): bloqueado não mostra nenhum link para o APK nem para o app; depois do envio com sucesso mostra os links; `lerLiberado` verdadeiro na montagem pula o formulário; falha de envio mantém bloqueado; iPhone mostra os passos, Android não.
- [ ] **Step 2: Run** `bun test` do arquivo. Expected: FAIL.
- [ ] **Step 3: Implement** o componente, layout mobile-first (coluna no celular, duas colunas a partir de `md`: texto e formulário de um lado, celular com a arte do app do outro); logo vem do componente de marca que a `Barra` já usa.
- [ ] **Step 4: Run** os testes. Expected: PASS.
- [ ] **Step 5: Commit** `feat(site): add app access section to the home`

### Task 4: Aviso de instalar no app web

**Files:**
- Create: `packages/app/src/ui/InstalarNoCelular.tsx` e teste ao lado
- Modify: `packages/app/src/main.tsx` ou a raiz de rotas, onde o aviso monta

**Interfaces:**
- Produces: `InstalarNoCelular()`. Só aparece com `?instalar=1` na URL e fora do modo `standalone`. Android: guarda o evento `beforeinstallprompt` e o botão "Instalar" chama `prompt()`. iPhone: passos de "Adicionar à tela de início". Dispensar grava flag em `localStorage` (em `try/catch`).

- [ ] **Step 1: Write failing tests:** sem `?instalar=1` não renderiza; em `standalone` não renderiza; com o evento disponível o botão chama `prompt()` uma vez; no UA de iPhone mostra os passos.
- [ ] **Step 2: Run** o teste do pacote app. Expected: FAIL.
- [ ] **Step 3: Implement** o componente com os tokens do app (nada de valor arbitrário).
- [ ] **Step 4: Run** testes e `bun run lint` do pacote. Expected: PASS.
- [ ] **Step 5: Commit** `feat(app): offer install on the phone from the landing link`

### Task 5: Vídeo que abre na primeira visita

**Files:**
- Create: `packages/site/components/landing/VideoDeLancamento.tsx`, `VideoDeLancamento.test.tsx`
- Modify: `packages/site/app/(marketing)/page.tsx` (monta o componente), `packages/site/vercel.json` ou `next.config.ts` (CSP `media-src` do host do vídeo, se houver CSP no site)

**Interfaces:**
- Consumes: env `NEXT_PUBLIC_VIDEO_URL` (16:9), `NEXT_PUBLIC_VIDEO_VERTICAL_URL` (9:16), `NEXT_PUBLIC_VIDEO_LEGENDA_URL` (`.vtt`).
- Produces: `VideoDeLancamento()`. Sem a env, não renderiza nada. Abre `<dialog>` modal na primeira visita (flag `dw-video-visto`), sem abrir com `prefers-reduced-motion`; botões fechar, ligar som (troca para a faixa com narração, se existir) e "Assistir de novo" no `Hero`. Fecha com Esc e grava a flag ao fechar ou terminar.

- [ ] **Step 1: Write failing tests:** sem env não renderiza; primeira visita abre e grava a flag ao fechar; segunda visita não abre; `matchMedia('(prefers-reduced-motion: reduce)')` verdadeiro não abre; `localStorage` que lança não quebra.
- [ ] **Step 2: Run** os testes. Expected: FAIL.
- [ ] **Step 3: Implement** com `<video muted autoPlay playsInline>`; vertical em telas estreitas via `<source media>`; altura limitada a `100dvh`.
- [ ] **Step 4: Run** os testes. Expected: PASS.
- [ ] **Step 5: Commit** `feat(site): open the launch video on the first visit`

### Task 6: Produção do vídeo (fora do repo)

**Files:**
- Create (em `~/Desktop/job/tools/dw-aprova-video/`, projeto Remotion próprio, `.env` e `out/` gitignored): `package.json`, `src/Root.tsx`, uma composição por cena (`Abertura`, `PrimeiroAcesso`, `Cadastro`, `Explorar`, `Assistente`, `MinhaCompra`, `Perfil`, `Fecho`), `roteiro.md`, `scripts/narracao.ts`, `scripts/juntar.sh`

**Interfaces:**
- Produces: `out/lancamento-16x9.mp4`, `out/lancamento-9x16.mp4`, `out/lancamento.vtt`, `out/narracao.mp3`. Cada cena recebe `{ duracaoEmFrames: number }` e a duração vem do áudio da cena.

- [ ] **Step 1: Roteiro.** Escrever `roteiro.md` (uma fala curta por cena, tom acolhedor, ~60s). **Parar e pedir aprovação do Gabriel antes de gastar voz.**
- [ ] **Step 2: Dois teasers de 5s** (direções de animação diferentes, mesma tela e logo) renderizados em `out/teaser-a.mp4` e `out/teaser-b.mp4`. **Parar e deixar o Gabriel escolher.**
- [ ] **Step 3: Narração.** `scripts/narracao.ts` chama a API da ElevenLabs com `ELEVENLABS_API_KEY` do `.env` e voz `TOXnXBKJSHqTwwqoWW0D`, uma chamada por cena, grava `out/cena-N.mp3` e a duração de cada uma. Conferir ouvindo que o português saiu natural.
- [ ] **Step 4: Cenas.** Montar as 8 composições com as telas de `exports/*.png` (ou capturas do Storybook do app) em moldura de celular, logo `assets/brand/dw-aprova-logo.png` (ou o arquivo que o Gabriel passar), cores da marca. Renderizar um frame de cada com `npx remotion still` e olhar.
- [ ] **Step 5: Juntar.** `scripts/juntar.sh` usa `ffmpeg` para unir áudio e vídeo, gerar a versão 9:16 e comprimir (alvo ≤ 6 MB cada, H.264, `+faststart`), e gera o `.vtt` a partir do roteiro e das durações.
- [ ] **Step 6: Verificar:** `ffprobe` mostra duração de 55–65s, áudio presente, 2 proporções; assistir ao 16:9 inteiro e o 9:16.

### Task 7: Ligar tudo e conferir

**Files:**
- Modify: `packages/site/.env.example` (as 4 envs novas, sem valores), `packages/site/e2e/` novo `acesso-ao-app.spec.ts`, `docs/BACKLOG.md` se o projeto registrar ali

**Interfaces:**
- Consumes: URLs finais do vídeo e do APK, passadas pelo Gabriel.

- [ ] **Step 1: Write e2e** (`playwright.celular.config.ts`, 390px, e o config padrão): primeira visita abre o vídeo, fechar não reabre ao recarregar; formulário preenchido com `POST /leads/captura` interceptado (201) libera os links; falha (500) não libera; sem rolagem horizontal em 360, 390, 768 e 1280.
- [ ] **Step 2: Run** `bun x nx run site:e2e` só no arquivo novo, de dentro do pacote. Expected: PASS.
- [ ] **Step 3: Medir** o peso da home e o Lighthouse mobile antes/depois (o vídeo não pode estar no caminho crítico). Registrar os números na PR.
- [ ] **Step 4: Conferência manual** em iPhone e Android reais (instalar pelo link da web, abrir o APK).
- [ ] **Step 5: `/revisar-pr`**, corrigir o que procede, abrir a PR sem atribuição ao Claude.

## Autorrevisão

- Cobertura da spec: vídeo na 1ª visita (T5), formulário e lead (T2, T3), APK e web liberados (T3), instalar no celular (T3, T4), responsivo (T3, T7), logo (T3, T6), produção do vídeo, voz e legenda (T6), teste e2e e peso (T7). Sem lacuna.
- Correção em relação à spec: origem nova descartada (enum fechado da API), campanha `home-acesso-app` no lugar. O "instalar no celular" mora no app web, não na landing, porque `beforeinstallprompt` só dispara na origem do próprio app.
- Em aberto, decide o Gabriel: onde hospedar vídeo e APK (padrão sugerido: release do GitHub ou bucket do Supabase) e qual é a logo (padrão: `assets/brand/dw-aprova-logo.png`).
