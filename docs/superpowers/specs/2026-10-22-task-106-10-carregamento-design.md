# Task 106.10 · carregamento da landing — spec

Supertask 106 ("Ajustes do Pablo de 21/10"), subtask **106.10** (ClickUp `86e3uewg3`): *"App e site lentos. Medir
primeiro (API no Render, carregamento das páginas, leituras) e atacar o que mais pesa."* O Pablo confirmou em 22/10
que a lentidão é também de carregamento das páginas. Frente **F**, branch `perf/task-106-f-carregamento`, a partir da
`main` (`af569888`, Next 16.3.4). A spec da supertask é `2026-10-21-task-106-ajustes-do-pablo-design.md` (D-8: medir
primeiro).

## As cinco linhas

1. **Papéis:** visitante da landing (sem login). Corretor, correspondente, Gerente e cliente do app não mudam.
2. **Telas:** landing `/` (L01/L02, grupo de régua `landing`; o hero saiu da régua em 07/10, `Home.stories.tsx:27`),
   `/como-funciona`, `/colaboradores`, `/duvidas` (capas L03–L05), `/contato`, e a campanha `/seu-apartamento` (só
   o OG e a figura do corpo, que já é otimizada). Hub e app ficam de fora (abaixo).
3. **Módulos:** `packages/site` — `components/landing/` (Hero, Capa, CardImovel), `components/como-funciona/
   Storytelling.tsx`, `components/colaboradores/CapaColaboradores.tsx`, `components/duvidas/Duvidas.tsx`,
   `app/(marketing)/contato/page.tsx`, `components/hero/Barra.tsx`, `lib/capas.ts`, `lib/vitrine.ts`, `next.config.ts`,
   o CSS das capas e do card. Nenhuma máquina de estados.
4. **Fora do lugar óbvio:** a cota de otimização de imagens da Vercel (plano Hobby); o aquecimento das capas, feito de
   propósito para a troca de rota não piscar (29/09) e provado por `e2e/landing.spec.ts:503-521`; o Storybook, cujo
   loader de imagem serve a foto crua (`vite-plugin-storybook-nextjs`, `image-default-loader.js`).
5. **Repos e contratos:** um repo. Contrato: a URL da foto da vitrine, que vem da API (`GET /vitrine/empreendimentos`) e
   hoje é aceita com qualquer domínio `https` (`lib/vitrine.ts:39-46`); o host real é o Storage do Supabase
   (`SupabaseFotoStorage.ts:71`: `${SUPABASE_URL}/storage/v1/object/public/<bucket>/…`). Nada muda na API.

## O que a medição diz (22/10, produção, só páginas públicas)

Script Playwright com Chrome, 390×844, CPU 4× e rede de 1,6 Mbps / 150 ms (celular) e sem limite (desktop); três cargas
frias e duas quentes; medianas (relatório do verificador de 22/10):

| Página | Celular frio LCP | Desktop frio LCP | Transferido (frio) |
|---|---|---|---|
| Landing `/` | **9 556 ms** | 444 ms | 2 087 KB |
| Login do Hub | 2 192 ms | 424 ms | 353 KB |
| App `/abertura` | 2 484 ms | 504 ms | 281 KB |

Na landing quente, o desktop ainda baixa 1 169 KB. Os dez maiores recursos da carga fria no celular são seis fotos
`/empreendimentos/*.jpg` (160–475 KB, até 9,1 s cada) e três chunks de JS (34–73 KB). A API não é chamada na abertura de
nenhuma das três páginas. `GET /vitrine/empreendimentos`: 1,72 s na primeira chamada, 0,65 s depois — pesa só na
regeneração do ISR, não na visita.

**Conclusão:** o que mais pesa é a landing no celular, e é imagem. Login e app ficam abaixo de 2,5 s e não entram.

## Por que as fotos pesam (inventário, `origin/main` `af569888`)

| Foto | KB | Onde | Como entra hoje |
|---|---|---|---|
| `capa-piscina-e-blocos.jpg` | 373 | `lib/home.ts:34` → `Hero.tsx:54-62` | `next/image` `fill`, `preload`, `fetchPriority="high"`, **`unoptimized`** (a mesma URL que a barra aquece) — o LCP da home |
| `colaboradores-redario.jpg` | 463 | `CapaColaboradores.tsx:15` (Capa) | `background-image` cru; **aquecida crua na home** |
| `como-funciona-abertura.jpg` | 304 | `Storytelling.tsx:28` (Capa) | idem |
| `duvidas-piscina-e-espreguicadeiras.jpg` | 272 | `Duvidas.tsx:20` (Capa) | idem |
| `capa-pergolado-e-fachada.jpg` | 391 | `contato/page.tsx:34` | `background-image` cru (o `/contato` não está na barra nem é aquecido) |
| `imovel-*.jpg` (3) e fotos da vitrine | 33–189 | `CardImovel.tsx:16` | `background-image` cru |
| `passo-*.jpg` (3) | 64–189 | `Storytelling.tsx:155` | `background-image` cru, baixa na troca de passo (nada as aquece) |

Já otimizadas, sem mudança: `PorQue.tsx`, `QuemAtende.tsx`, `Storytelling.tsx:49` (`RevelaImagem` → `next/image`), a
figura da campanha. CSS das fotos de fundo: `app/globals.css:289-294` (`.imovel-foto-img`), `:478-486`
(`.story-hero-media`, com `filter` e `story-ken-burns`), `styles/landing.css:1080-1086` (`.lp-capa .story-hero-media`,
`.lp-passo-foto`). `next.config.ts` não tem `images` nem `headers`; não há teste de config no site.

O aquecimento (`lib/capas.ts:59-67`, chamado por `Barra.tsx:41` em toda rota) roda em `requestIdleCallback` e baixa
~1 MB de fotos cruas das outras rotas na mesma janela do LCP da home no celular. Ele marca a URL como aquecida
(`:62`) antes de baixar.

**Fora desta frente, com o motivo:** `public/hero/*` e duas fotos sem referência (5,9 MB) não custam carregamento —
limpeza; `ESPERA_DA_API_MS` só pesa no ISR; app (138 KB de JS, 2,5 s) e login (2,2 s) abaixo do que importa; Hub logado
não medido; região do Render e pool do Drizzle (D-8, Gabriel).

## Decisões

| # | Decisão | Decidido por |
|---|---|---|
| F-1 | **Toda foto de fundo vira `next/image` `fill`** com `object-fit: cover` **dentro do `div` que já existe** (o molde é o `Hero.tsx:53-66`: o `div` guarda `scale`, recorte e `filter`; a `img` só preenche). Nada de `image-set` com o `srcSet` de `fill` (descritores `w` em `image-set` são CSS inválido — a doc do Next 16 só mostra o caso de largura fixa) nem variável CSS por largura (o servidor não sabe a largura; piscaria na hidratação). A capa interna e o hero, acima da dobra, levam `preload` e `fetchPriority="high"`. Cada `next/image` leva `sizes` explícito pelo sítio. **Revista em 22/10 pela revisão:** hero e capas pela largura em que a foto `cover` é **desenhada** — `tamanhosDaFoto(foto, caixa)` em `lib/capas.ts`: altura da caixa × proporção da foto (tabela `DIMENSOES_DAS_FOTOS`), com o teto de 700 px da `.lp-capa` abaixo de 820 px, vezes a maior ampliação na tela (1,15 do `mv-zoom`; 1,10 do ken burns no `/contato`), e `100vw` onde a caixa é mais larga que a foto; uma fonte por foto, usada pela capa desenhada e pelo aquecimento (C-F3). Motivo: numa caixa retrato a foto é desenhada mais larga que a tela (633 px no hero e 993 px no `/duvidas` num celular de 390 px), e o `100vw` a deixava mais borrada que a crua da `main`. Os passos do `/como-funciona` também pela largura desenhada (a partir de 820 px a caixa tem 400 px de altura: `601px` até 1116 px). Card de imóvel pela largura da coluna. `images.deviceSizes` termina em 1920 (nenhuma foto da landing passa de 1440 px; 2048/3840 devolviam o mesmo arquivo e só contavam na cota, F-5). A exceção é o hero no celular (F-8). | orquestradora, com a pré-revisão; revista pela orquestradora com a revisão |
| F-2 | **O aquecimento continua** (decisão de 29/09), mas aquece **o mesmo `srcSet`/`sizes` que a capa vai usar**, saídos da mesma chamada de `getImageProps` (nunca uma URL `/_next/image?…` montada à mão: no Storybook o loader é outro), com `new Image()` recebendo `srcset` e `sizes` — quem escolhe o candidato é o navegador, como na capa. Só depois do `load` da página; sem aquecer com `saveData` ou `effectiveType` 2g/3g/slow-2g; **sem `navigator.connection` (Safari, Firefox), aquece**. | orquestradora · `CONTESTÁVEL PELO P.O.` |
| F-3 | **Fotos da vitrine:** os hosts liberados ao otimizador são **uma constante só** (módulo pequeno que o `next.config.ts` importa), derivada de `NEXT_PUBLIC_SUPABASE_URL`, com caminho `/storage/v1/object/public/empreendimentos/**`. `remotePatterns` e `fotoOtimizavel(url)` leem dela. Sem a variável no build, a lista fica vazia e as fotos da vitrine saem cruas, sem erro. Foto de outro domínio sai crua. | orquestradora, com a pré-revisão |
| F-4 | **Cache:** `Cache-Control: public, max-age=86400, stale-while-revalidate=604800` nas `/empreendimentos/*` cruas (servem o otimizador, o OG da campanha e o fallback da F-6), e `images.minimumCacheTTL = 86400`. | orquestradora |
| F-5 | **Cota da Vercel:** a conta de transformações (arquivos × candidatos do `srcSet` × expiração diária) vai na PR com o limite Hobby lido no painel pelo Gabriel; `deviceSizes`/`imageSizes` reduzidos se a conta pedir. O sintoma de cota estourada é a F-6. | orquestradora · pendência do Gabriel (painel) |
| F-6 | **Otimizador fora do ar ou cota estourada:** o `onError` de cada `next/image` desta frente troca para a foto crua (`unoptimized`), uma vez. | orquestradora, com a pré-revisão |
| F-7 | **Passos do `/como-funciona`:** otimizados, e continuam baixando na troca de passo, como hoje (nada os aquecia). | orquestradora |
| F-8 | **Hero no celular: o LCP manda, a nitidez espera o P.O.** A foto do topo (`capa-piscina-e-blocos.jpg`, 1440×1920) ganha um teto dentro do ramo `hero` de `tamanhosDaFoto` (`TETO_DO_HERO_NO_CELULAR`): abaixo de 820 px, o candidato pedido é o **828 w** (102 KB) nas densidades 2, 2,625 e 3 (`276px` a ≥ 2,7 dppx, `315px` a ≥ 2,4 dppx, `414px` abaixo), não a foto inteira (279 KB); `capaDaRota('/')` e `TAMANHOS_DO_HERO` saem da mesma chamada. Medido em 22/10 pelo C-F7: 828 w → LCP mediano 2,6 s e 518 KB (3 cargas, `lcp-home2.log`); foto inteira → 3,9 s e 691 KB (5 cargas, `lcp-home5.log`); 1200 w → 3,4 s (build anterior, proxy). Nitidez no celular, em px de foto por px CSS da foto desenhada (844 × 1440/1920 × 1,15 = 728 px): 1,14 com o teto, 1,65 a 1200 w, 1,98 na `main` e na foto inteira. A foto fica sob o véu (`.lp-hero-veu`) e o zoom de 1,15. As capas internas ficam na densidade da crua. Voltar à foto inteira é tirar o teto e remedir. | `ts-consultor` (interino) · **`CONTESTÁVEL PELO P.O.`**: pendência `106-landing-meta-celular` com os dois números; se o Gabriel preferir a foto nítida, o teto sai e o C-F7 registra 3,9 s como escolha dele |

## Critérios

- **C-F1** · `Hero.tsx`: a foto do hero sai **sem `unoptimized`** (`src`/`srcSet` pelo `/_next/image`), com `sizes`,
  `preload` e `fetchPriority="high"`. Teste em `Hero.test.tsx` (vermelho hoje: `src` cru). O visual do hero, fora da
  régua, se prova no e2e (C-F9).
- **C-F2** · `lib/capas.ts` + `Barra.tsx`: `[lógica]` — entrada `capasParaAquecer`/`aquecerCapas`: (rota, conexão,
  saveData, readyState) → lista de `{ srcSet, sizes }`. Testes (vermelho hoje: aquece a URL crua sempre): `saveData` →
  nada; `effectiveType` lento → nada; `connection` ausente → aquece; `readyState` `'complete'` (navegação pelo cliente)
  → agenda direto; antes do `load` → espera o `load`. **Estado assíncrono (§3):** marca como aquecida só quando o
  carregamento dispara; o efeito do `Barra` devolve o cancelamento (troca de rota antes do `load` não marca nada);
  teste com o `load` que nunca chega seguido de outro `aquecerCapas`.
- **C-F3** · As três capas da barra (`/como-funciona`, `/colaboradores`, `/duvidas`) usam o mesmo `srcSet`/`sizes` que o
  C-F2 aquece (teste de igualdade das duas saídas da mesma função). O `/contato` só fica otimizado (não é aquecido); o
  `filter`/ken-burns do `.story-hero-media` continuam no `div`. · lista §5: escala, recorte (`useCapaAoRolar`) e
  véu iguais.
- **C-F4** · `CardImovel.tsx`: foto otimizada quando local ou do host liberado; crua quando de outro host, sem erro.
  `[lógica]` — entrada `fotoOtimizavel(url)`: local, host do Supabase do build, outro projeto Supabase, outro domínio,
  aspas e espaço (`lib/vitrine.test.ts:59-63`), variável ausente.
- **C-F5** · `Storytelling.tsx:155`: os passos otimizados (F-7).
- **C-F6** · `next.config.ts`: `headers()` (F-4), `images.remotePatterns` derivado da constante da F-3, `minimumCacheTTL`.
  Teste novo que importa o config e afirma as três chaves e que `remotePatterns` vem da constante.
- **C-F7** · **Medida:** `next build && next start` na porta 3220, o mesmo script de 22/10 (celular 390×844, CPU 4×,
  1,6 Mbps / 150 ms). O `.next/cache/images` é aquecido uma vez antes (a primeira carga é reportada à parte); três
  cargas frias; janela até o `load`; o `effectiveType` que o Chrome reporta fica registrado. Metas: home com **LCP
  mediano ≤ 2 500 ms** e **≤ 900 KB até o `load`**; nenhuma `/empreendimentos/*.jpg` crua da origem do site entre os
  recursos da home; as três rotas internas com LCP não pior que na `main`. O "antes" roda num checkout limpo da
  `af569888` (worktree própria, `../dw-aprova-106-f-base`), nunca na worktree da frente. A medida em produção depois do
  merge fica como pendência na PR (branch não tem prévia). **Resultado (22/10):** a meta de 2 500 ms não foi atingida —
  com o teto da F-8 a home fica em ~2,6 s (meta estourada em ~0,1 s, aceita como interina pela F-8, pendência ao P.O.);
  com a foto do topo inteira, 3,9 s. O número final, medido no HEAD da PR, vai na PR.
- **C-F8** · Régua `landing` e as capas L03–L05 sem reprovação nova (as 7 capas da home que já reprovam na `main` seguem
  listadas em `falhas-conhecidas.md`).
- **C-F9** · e2e `e2e/landing.spec.ts`: o teste `:503-521` ("a foto de capa das outras rotas já está baixada antes do
  clique") passa a casar a URL otimizada e **é a prova do C-F3** — em 390×844 DPR 3 e em 1440 DPR 1: abrir
  `/colaboradores`, esperar o `load`, ir a Dúvidas, e o recurso da capa vem do cache (`transferSize === 0` ou nenhum
  pedido novo a `/_next/image`); vermelho se aquecer o candidato errado. O `:613-614` (decode por seção) segue verde e
  passa a esperar as capas que viraram `img`. Um caso do hero (contraste e barra transparente sobre a foto).
- **C-F10** · F-6: `page.route('**/_next/image**', 500)` → o hero, uma capa e um card pedem o `.jpg` cru e a `img` fica
  `complete`.

**Matriz** (não há ação nova; o que muda é carga e rede):

| Momento | Comportamento |
|---|---|
| rede lenta ou economia de dados | não aquece; a troca de rota mostra a foto chegando (como antes de 29/09) — C-F2 |
| troca de largura (rotação, resize) depois do aquecimento | aceito: a capa baixa o candidato novo na hora, até a próxima troca de rota |
| otimizador fora do ar / cota | foto crua — C-F10 |
| vitrine com foto de host não liberado ou variável ausente no build | foto crua, sem erro — C-F4 |

## Divisão e recursos

Uma PR (`perf/task-106-f-carregamento`, base `main`), independente das #319–#322 (conferido por `merge-tree` antes da
PR). Pré-voo: `bun install` na worktree. Recursos: porta **3220**; `../dw-aprova-106-f-base` (checkout da `af569888`)
para o "antes"; sem banco. Sem migration, sem flag, sem variável nova (lê `NEXT_PUBLIC_SUPABASE_URL`, que o build já tem).

## Registro da pré-revisão (22/10, `ts-revisor` modo plano)

AJUSTAR → corrigido aqui: F-1 sem `image-set` (A), o e2e `:503-521` no plano e como prova (B), fallback do otimizador
(C, F-6, C-F10), constante única de hosts (D, F-3), passos sem promessa (E, F-7), host restrito e conta da cota (F, F-3,
F-5), aquecer `srcSet`/`sizes` (G), estado assíncrono do aquecimento (H), Safari sem `connection` (I), troca de largura
(J), `/contato` fora da igualdade (K), hero fora da régua (L), medida local (M), base em worktree própria e pré-voo (N),
teste de config novo (O).
