# DW Hub: app iOS e Android

Casca Capacitor que abre `https://www.dwimoveisjp.com.br/dwhub` (`server.url` no `capacitor.config.ts`). Não há front
aqui: o `www/` existe só porque o Capacitor exige um `webDir`. O que é nativo:

- **Push da equipe** (`@capacitor/push-notifications`). O site chama o plugin por `window.Capacitor`
  (`packages/site/lib/hub/pushNativo.ts`) e manda `plataforma: IOS` ou `ANDROID`.
- **Bloqueio** ao abrir o app e depois de 60 s em segundo plano: no iOS, Face ID ou o código do aparelho
  (`ios/App/App/SceneDelegate.swift`); no Android, biometria ou o PIN do aparelho (`MainActivity.java`). Se o aparelho
  não tem bloqueio nenhum, o app abre direto.
- **Android:** o voltar volta para a página anterior do Hub e, na primeira página, manda o app para o fundo. A lista de
  apps recentes não mostra miniatura (Android 13+).

App id `br.com.dwimoveisjp.hub` nas duas lojas. Depois de mudar o `capacitor.config.ts`, rode `bun x cap sync`.

## Arquivos que não entram no git

| Arquivo | De onde vem |
|---|---|
| `ios/App/App/GoogleService-Info.plist` | Firebase `dwaprova`, app iOS do Hub |
| `android/app/google-services.json` | Firebase `dwaprova`, app Android `br.com.dwimoveisjp.hub` |
| `android/keystore.properties` | Chave de envio da Play, com o Gabriel (`~/.android-keys/dw-hub-upload.*`) |
| `android/local.properties` | `sdk.dir=` do Android SDK da sua máquina |

Sem o `google-services.json`, o build de release para de propósito: o push precisa do Firebase.

## Android

SDK sem o Android Studio, igual ao app do cliente (`packages/app/README.md`, "AAB da Play Store"): `brew install --cask
android-commandlinetools` e `sdkmanager "platforms;android-36" "build-tools;36.0.0" "platform-tools"`.

```bash
bun x cap sync android
(cd android && ./gradlew assembleDebug)    # APK de teste: android/app/build/outputs/apk/debug/
(cd android && ./gradlew bundleRelease)    # AAB da Play:  android/app/build/outputs/bundle/release/
```

Antes de cada envio à Play, suba o `versionCode` em `android/app/build.gradle`. Depois, da raiz:
`bun run play:enviar hub` sobe o AAB para o teste interno (ver `scripts/play/README.md`).
