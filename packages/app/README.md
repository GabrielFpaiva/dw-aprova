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

- **Web:** projeto próprio na Vercel, raiz `packages/app`, publicado em `https://dw-aprova-app.vercel.app`. Só a
  `main` publica (`vercel.json`). Envs: `VITE_API_URL` (a API do Render) e `VITE_SITE_URL`. O `vercel.json` traz a
  CSP: só scripts do próprio domínio e `connect-src` só para a API, porque o refresh token mora no `localStorage`.
- **Android:** na Play Store pelo AAB assinado ("AAB da Play Store", abaixo); o APK de teste segue para teste à mão.

## Push de visita (Android e web)

O aviso de visita (task 31) vai no Android e, desde a task 30, também no navegador. Entra **desligado**: sem a flag de
build `VITE_PUSH=true`, nada do push roda. O Firebase é o projeto `dwaprova` (21/10). O iPhone pela App Store espera a
conta Apple (task 107); no iPhone pela web, o push só funciona com o app adicionado à tela de início.

Quem não recebe push recebe o aviso por e-mail, se a API tiver `LEMBRETE_POR_EMAIL=true` (ver o `.env.example` da raiz).

### Android

1. Crie o projeto no Firebase e baixe o `google-services.json` do app Android `br.com.dwimoveisjp.app`. O arquivo vai
   em `packages/app/android/app/` e **não entra no git** (está no `.gitignore` do app).
2. Na API (Render), `FCM_SERVICE_ACCOUNT` com o JSON da conta de serviço do mesmo projeto. Sem ele, a API não manda
   aviso nenhum (`PushNaoConfigurado`).
3. Gere o APK com a flag (o resto igual ao "APK de teste", abaixo):

   ```bash
   VITE_PUSH=true VITE_API_URL=https://dw-aprova-z2lo.onrender.com VITE_SITE_URL=https://www.dwimoveisjp.com.br bun x vite build
   bun x cap sync android
   (cd android && ./gradlew assembleDebug)
   ```

   **Sem o `google-services.json`, nunca ligue a flag:** o registro do aparelho derruba o app.
4. A permissão `POST_NOTIFICATIONS` está declarada em `android/app/src/main/AndroidManifest.xml` (o Android 13+ a pede
   na hora). Depois do build, ela aparece no manifesto final
   (`android/app/build/intermediates/merged_manifests/debug/AndroidManifest.xml`).
5. Como testar: entrar, mandar interesse num imóvel e tocar em "Quero" no "Quer aviso das suas visitas?". No Hub,
   marcar uma visita para o cliente: o aviso chega. Tocar nele abre a Minha compra. Depois, "Sair" no Perfil e marcar
   outra visita: não chega, porque o "Sair" tira o aparelho da API.

**Para desligar o push depois de ligado**, não basta gerar o APK sem a flag: o aparelho que já registrou segue com o
token no FCM e em `/dispositivos`, e a API manda para ele. Além da flag, apague os registros de `/dispositivos` (ou tire
o `FCM_SERVICE_ACCOUNT` da API).

### Web

1. Na Vercel (projeto `dw-aprova-app`), as envs do `.env.example` deste pacote: `VITE_PUSH=true` e as cinco
   `VITE_FIREBASE_*` (do app Web do Firebase e da chave Web Push, em Cloud Messaging). Não são segredo.
2. O `bun run build` gera também o `dist/firebase-messaging-sw.js` (`vite.sw.config.ts`), com a config embutida e o
   Firebase dentro, porque a CSP não deixa script de fora. A CSP do `vercel.json` libera as chamadas do Firebase
   (`fcmregistrations`, `firebaseinstallations`, `fcm.googleapis.com`) e o `worker-src 'self'`.
3. Como testar: no Chrome (computador ou Android), entrar, mandar interesse e tocar em "Quero"; o navegador pede a
   permissão. Na aba Network, o `POST /dispositivos` sai com `plataforma: "WEB"`. Marcar uma visita no Hub: o aviso
   chega, e o toque abre a Minha compra. Para ver localmente, `bun run build` com as envs e `bun x vite preview`
   (o `localhost` conta como contexto seguro).

O app pergunta do aviso uma vez só, depois do interesse enviado. A resposta fica guardada no aparelho, e "Agora não"
não pergunta de novo. Para desligar depois, use a permissão do sistema ou o "Sair".

## APK de teste

Nada disto roda na máquina sem o Android SDK. O `android/` commitado é o projeto que o `bun x cap add android`
gerou; o `bun x cap sync android` só copia o `dist/` e reescreve os arquivos gerados (`capacitor.settings.gradle`,
`capacitor.build.gradle`, `assets/`), sem precisar do SDK, e não deixa diferença no git.

### 1. Uma vez: Android Studio e o SDK

1. Instale o [Android Studio](https://developer.android.com/studio). Na primeira abertura, o assistente baixa o
   Android SDK (Platform, Build-Tools, Platform-Tools) em `~/Library/Android/sdk`.
2. No terminal (no `~/.zshrc`, para valer sempre):

   ```bash
   export ANDROID_HOME="$HOME/Library/Android/sdk"
   export PATH="$PATH:$ANDROID_HOME/platform-tools"
   # o Gradle do Capacitor 8 pede o JDK 21, que vem dentro do Android Studio:
   export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
   ```

3. Confira: `adb version` responde, e `"$JAVA_HOME/bin/java" -version` diz 21.

### 2. Gerar o APK

De dentro de `packages/app`, com a API de **produção** (o APK conversa com ela de verdade):

```bash
VITE_API_URL=https://dw-aprova-z2lo.onrender.com VITE_SITE_URL=https://www.dwimoveisjp.com.br bun x vite build
bun x cap sync android
(cd android && ./gradlew assembleDebug)
```

O APK sai em `android/app/build/outputs/apk/debug/app-debug.apk` (fica fora do git). É um build de debug,
assinado com a chave de debug do Android Studio: serve para teste, não para a loja.

### 3. Instalar num Android

- **Pelo cabo:** ative "Opções do desenvolvedor" e "Depuração USB" no aparelho, conecte e rode
  `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
- **Sem cabo:** mande o `.apk` para o aparelho (Drive, WhatsApp, e-mail), abra o arquivo e permita "instalar apps
  desta fonte" quando o Android pedir.

### 4. O que conferir

- A origem do app no Android é `https://localhost`: ela precisa estar no `CORS_ORIGINS` da API no Render, junto do
  domínio da Vercel. Sem isso, todo pedido falha como "Sem conexão".
- Com `APP_DO_CLIENTE_ABERTO=false` na API de produção, a abertura carrega e o CPF responde "O aplicativo ainda não
  está disponível. Volte em breve." (o 404 `ROTA_NAO_ENCONTRADA`). Isso é o esperado até o Gabriel abrir o app.
- O refresh token fica no Keystore do aparelho (`@aparajita/capacitor-secure-storage`): desinstalar o app apaga a
  sessão.
- Mudou dependência do app (`bun install`)? Rode o `bun x cap sync android` de novo: o `capacitor.settings.gradle`
  aponta para a pasta do plugin dentro do `node_modules` e é regenerado por ele.
- **A câmera da identidade (task 29, frente 4; spec de 17/11).** O app pede a câmera para a identidade no celular (a
  permissão `CAMERA` no manifesto; o WebView do Capacitor a pede na hora): a câmera de trás pelo seletor de arquivo na
  foto do documento, e a da frente pelo `getUserMedia` na selfie. Com a identidade ligada na API, conferir no aparelho
  a 04B à 04D e a 04G na hora. O passo a passo de ligar em produção está em `docs/identidade-no-celular.md`.

## AAB da Play Store

O app sai na Play pelo Play App Signing: o Google guarda a chave que assina o app, e nós só a **chave de envio**
(`upload`). Ela fica fora do repo, em `~/.android-keys/dw-aprova-upload.jks`, e a senha em
`android/keystore.properties` (fora do git; cópia em `~/.android-keys/dw-aprova-upload.properties`):

```properties
storeFile=/Users/<você>/.android-keys/dw-aprova-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

Sem esse arquivo, o `build.gradle` gera o release sem assinatura e o debug segue igual. Perdeu a chave de envio? O
dono da conta pede outra no Play Console (Integridade do app → Assinatura), sem perder o app.

O SDK também pode vir só pela linha de comando, sem o Android Studio: `brew install --cask android-commandlinetools`,
`sdkmanager "platforms;android-36" "build-tools;36.0.0" "platform-tools"` e `sdk.dir=` dele no
`android/local.properties`. O JDK 21 do sistema basta.

Antes de cada envio, suba o `versionCode` em `android/app/build.gradle` (a Play recusa número repetido). De dentro
de `packages/app`:

```bash
VITE_PUSH=true VITE_API_URL=https://dw-aprova-z2lo.onrender.com VITE_SITE_URL=https://www.dwimoveisjp.com.br bun x vite build
bun x cap sync android
(cd android && ./gradlew bundleRelease)
```

O AAB sai em `android/app/build/outputs/bundle/release/app-release.aab`.

### Envio à Play pela linha de comando

Da raiz: `bun run play:enviar app` sobe esse AAB para o teste interno (`alpha` ou `beta` no segundo argumento para o
teste fechado ou aberto). Produção não: promover é no Play Console. Ver `scripts/play/README.md`.
