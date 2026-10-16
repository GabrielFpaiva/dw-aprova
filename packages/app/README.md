# App do cliente (`packages/app`)

O app da DW Imóveis JP para o cliente: entrar pelo CPF com o código do e-mail, passar pela análise e ver os imóveis
(task 29, frente 3; spec em `docs/superpowers/specs/2026-10-16-task-29-app-do-cliente-design.md`). Vite, React 19,
TanStack Router e Query, Tailwind 4 e Capacitor (Android).

## Rodar

```bash
cp .env.example .env.local      # VITE_API_URL e VITE_SITE_URL
bun run dev                     # http://localhost:3300
```

A API local sobe na 3333 (`bun run dev` da raiz, ou `bun src/index.ts` de dentro de `packages/api`). Com
`APP_DO_CLIENTE_ABERTO=false` as rotas do app respondem 404 `ROTA_NAO_ENCONTRADA`, e o CORS tem de aceitar
`http://localhost:3300` (`CORS_ORIGINS`).

## Testes

```bash
bun test src            # lógica pura: sessão, cliente da API, erros, mapa de telas, guarda
bun x tsc --noEmit
bun x vite build
```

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
