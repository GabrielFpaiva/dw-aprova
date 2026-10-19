# App do cliente (`packages/app`)

O app da DW Imóveis JP para o cliente: entrar pelo CPF com o código do e-mail, passar pela análise e ver os imóveis
(task 29, frente 3; spec em `docs/superpowers/specs/2026-10-16-task-29-app-do-cliente-design.md`). Vite, React 19,
TanStack Router e Query, Tailwind 4 e Capacitor (Android).

## Rodar

```bash
cp .env.example .env.local      # VITE_API_URL e VITE_SITE_URL
bun run dev                     # http://localhost:3300
```

A API sobe **de dentro de `packages/api`**, com o banco local (5437) e o e-mail de mentira:

```bash
cd packages/api
DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' PORT=3333 PORTA_SUPABASE_LOCAL=3302 \
  PORTA_DO_LEITOR_DE_CODIGO=3303 CORS_ORIGINS=http://localhost:3300 APP_DO_CLIENTE_ABERTO=true \
  bun scripts/api-percurso.ts
```

O código do e-mail não sai para a internet: leia em `http://127.0.0.1:3303/codigo?para=<e-mail>` (o último mandado
para aquele endereço). As portas fogem das do e2e do app (3310–3313 e as dos outros agentes) e da 3202 do percurso
do site.

⚠️ **Nunca `bun run dev` da raiz.** Ele passa pelo `nx`, que injeta o `.env` da raiz, e o `DATABASE_URL` de lá é o
banco **remoto** (ver o `CLAUDE.md` da raiz). O `api-percurso.ts` recusa banco que não seja local, impõe os segredos
de teste e troca o envio de e-mail por um de mentira. Sem `APP_DO_CLIENTE_ABERTO=true`, as rotas do app respondem
404 `ROTA_NAO_ENCONTRADA`.

## Testes

```bash
bun test src            # lógica pura: sessão, cliente da API, erros, mapa de telas, guarda, fluxo da entrada
bun x tsc --noEmit
bun x vite build
```

### e2e contra a API de verdade

```bash
bun x playwright install chromium     # uma vez: a 1.56.1 pede o Chromium da revisão 1194
bun run test:e2e                      # base 3310 (app), 3311 (API), 3312 (Supabase de mentira), 3313 (leitor)
APP_E2E_PORTA_BASE=3320 bun run test:e2e
```

O `test:e2e` toma a trava do 5437 (`/tmp/dw-aprova-5437.lock`) antes de semear e a solta no fim: o `seed-app.ts`
trunca as tabelas do banco `postgres` local, o mesmo da bateria da API. Os dados (um CPF e um e-mail por teste) estão
em `packages/api/scripts/app-e2e/dados.ts`.

## Storybook e régua de fidelidade

Cada tela tem story com dado fixo e `parameters.fidelity = { pen }`. A régua do app tem o próprio
`fidelity.config.json` (pen `design/dw-aprova-e-hub.pen`, alvos em `design/telas-app`): rodada de dentro desta
pasta, ela mede o app; da raiz, mede o Hub.

```bash
bun run storybook                          # http://localhost:6007
bun run fidelity:pen list                  # as telas do pen do app
bun run fidelity --group app-entrada       # e app-explorar
```

## Deploy

- **Web:** projeto próprio na Vercel, raiz `packages/app`, só a `main` publica (`vercel.json`). Envs:
  `VITE_API_URL` (a API do Render) e `VITE_SITE_URL`. O `vercel.json` traz a CSP: só scripts do próprio domínio e
  `connect-src` só para a API, porque o refresh token mora no `localStorage`.
- **Android (APK de teste):** `bun x vite build && bun x cap sync android && (cd android && ./gradlew assembleDebug)`,
  com o Android SDK instalado. O APK sai em `android/app/build/outputs/apk/debug/app-debug.apk`. A origem do app no
  Android é `https://localhost`, que entra no `CORS_ORIGINS` da API.
