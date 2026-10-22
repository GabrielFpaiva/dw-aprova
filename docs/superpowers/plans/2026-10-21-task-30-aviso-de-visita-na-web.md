# Aviso de visita na web — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** os cinco avisos de visita chegam ao cliente que usa o app na web: por push do navegador quando ele aceitou, e por e-mail (com chave) quando nenhum aparelho recebeu.

**Architecture:** a API ganha prazo e link no envio do push (`EnvioDePush.validoAte`, `link`) e um fallback por e-mail no `EnviarLembreteDeVisita`, atrás de `LEMBRETE_POR_EMAIL=true`. O app ganha um segundo `PluginDePush` (web, SDK `firebase/messaging`) escolhido pelo contexto, registra o aparelho com a plataforma certa, e um service worker gerado num build à parte (IIFE) com a config embutida.

**Tech Stack:** Bun, Hono, tsyringe-neo, Drizzle (API); Vite 7, React, Capacitor 8, `firebase` JS SDK (app); FCM HTTP v1; Resend.

**Spec:** `docs/superpowers/specs/2026-10-21-task-30-aviso-de-visita-na-web-design.md`

## Global Constraints

- Testes da API só com `bun test` de dentro de `packages/api`, com o Postgres da 5437 e a trava `mkdir /tmp/dw-aprova-5437.lock`. Nunca `bun run test` da raiz.
- Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.
- `biome check --write` só nos arquivos mexidos.
- Commits em inglês, sem nenhuma linha de atribuição a IA (sem `Co-Authored-By`, sem `Claude-Session`); a PR sem o rodapé "Generated with Claude Code".
- Sem migration (o enum `plataforma_dispositivo` já tem `WEB`).
- Chave do e-mail: `process.env.LEMBRETE_POR_EMAIL === 'true'`, lida a cada execução (padrão do `appDoClienteAberto`). Ausente ou outro valor: desligado.
- Chave de idempotência do e-mail: `` `lembrete-${lembreteId}` ``.
- Texto que fala com o cliente não usa "interesse", "etapa" nem "unidade".
- O e-mail não tem botão nem link.
- Push web só liga com `VITE_PUSH=true` e com suporte do navegador (`serviceWorker`, `PushManager`, `Notification`).
- Config do Firebase web por env: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY`. Valores do projeto `dwaprova`: apiKey `AIzaSyADkkJfBy2mZE37uKtE4YqPklCxZjQr4YI`, projectId `dwaprova`, messagingSenderId `534235251590`, appId `1:534235251590:web:d09cee42dd820b36f52207`, VAPID `BCghJ5-M5pqkTyby9YELwv18NAQp1fGnXxLJCWc5mR__usL2AYiQkb4asdJlrBwEFdAAq9MDU8QaIgwMDmrxaoU` (públicos; vão para a Vercel e para o `.env.example` do app).
- O link do push web na API: `` `${process.env.APP_URL ?? 'https://dw-aprova-app.vercel.app'}/minha-compra` ``.

## Review Focus

1. **Falha temporária de push com e-mail ligado:** nenhum e-mail na rodada; a linha volta para a fila. Senão o push volta na rodada seguinte e o cliente recebe os dois. (Task 2, teste próprio.)
2. **Repetição da rotina depois de o e-mail sair e o `concluir` falhar:** a segunda rodada manda com a mesma chave `lembrete-<id>`. (Task 2, o teste confere a chave.)
3. **`motivo` do cancelamento com HTML** (`<b>` ou `&`): sai escapado no e-mail. (Task 2.)
4. **Navegador sem suporte ou permissão negada na web:** o app não pergunta, não quebra, não chama a API. (Task 3, testes do `pushLigado` e do plugin web.)
5. **"Sair" na web:** remove o token desta execução, como no Android; um token que chega depois do "Sair" não registra. (Já coberto pelo `push.test.ts`; a Task 3 roda esse arquivo inteiro com o plugin web.)

---

### Task 1: Prazo e link no push (API)

**Files:**
- Modify: `packages/api/src/shared/push/PushProvider.ts` (interface `EnvioDePush`)
- Modify: `packages/api/src/shared/push/FcmPushProvider.ts:120-128` (corpo da mensagem)
- Create: `packages/api/src/shared/push/FcmPushProvider.test.ts`

**Interfaces:**
- Produces: `EnvioDePush.validoAte?: Date` e `EnvioDePush.link?: string`. A Task 2 passa `validoAte = inicioEm` e `link = <APP_URL>/minha-compra`.

- [ ] **Step 1: Teste que falha.** `FcmPushProvider.test.ts`, sem banco: gera um par RSA com `crypto.subtle.generateKey` (`RSASSA-PKCS1-v1_5`, SHA-256), exporta o PKCS8 como PEM, põe em `process.env.FCM_SERVICE_ACCOUNT` (`project_id: 'teste'`, `client_email: 'sa@teste'`), troca `globalThis.fetch` por um falso que responde `{ access_token: 'x', expires_in: 3600 }` para `oauth2.googleapis.com/token` e `200 {}` para o FCM, guardando os corpos. Restaura `fetch` e a env no `afterEach`.
  - `it('leva o prazo e o link quando vêm no envio')`: `enviar({ token: 't', titulo: 'A', corpo: 'B', validoAte: new Date(Date.now() + 3600_000), link: 'https://app/minha-compra' })`; o corpo do FCM tem `message.android.ttl` casando `/^\d+s$/` com valor entre 3590 e 3600, `message.webpush.headers.TTL` com o mesmo número em string, e `message.webpush.fcm_options.link === 'https://app/minha-compra'`.
  - `it('sem prazo nem link, a mensagem fica como hoje')`: sem `android` nem `webpush` na mensagem.
  - `it('prazo já vencido vira TTL zero')`: `validoAte` no passado → `android.ttl === '0s'` e `webpush.headers.TTL === '0'`.
- [ ] **Step 2:** `cd packages/api && bun test src/shared/push/FcmPushProvider.test.ts`. Esperado: FAIL nos dois primeiros (sem `android`/`webpush`).
- [ ] **Step 3:** No `FcmPushProvider.enviar`, `segundos = Math.max(0, Math.floor((validoAte - Date.now()) / 1000))`, e, só quando houver: `android: { ttl: \`${segundos}s\` }`, `webpush: { headers: { TTL: String(segundos) }, fcm_options: { link } }` (cada parte só se o campo vier). Docstring dos campos em `EnvioDePush`: o prazo existe porque o FCM guarda a mensagem por até 4 semanas, e "sua visita é daqui a pouco" depois da visita informa errado.
- [ ] **Step 4:** mesmo comando. Esperado: PASS.
- [ ] **Step 5:** `git commit -m "feat(api): push carries a deadline and a web link"`

### Task 2: Fallback por e-mail no aviso de visita (API)

**Files:**
- Modify: `packages/api/src/rotina/usecases/EnviarLembreteDeVisita.ts`
- Modify: `packages/api/src/shared/notificacao/email.ts` (nova função, reusa `escaparHtml`)
- Modify: `packages/api/src/shared/email/MockEmailProvider.ts` (gancho de falha)
- Modify: `packages/api/src/rotina/usecases/LembretesDeVisita.test.ts`
- Modify: `packages/api/.env.example` (ou o arquivo de envs documentado da API) com `LEMBRETE_POR_EMAIL` e `APP_URL`

**Interfaces:**
- Consumes: `EnvioDePush.validoAte`, `EnvioDePush.link` (Task 1); `ClienteRepository.findById(id, tx?)` e o `email` do `Cliente`; `EmailProvider.enviar(EnvioDeEmail)`.
- Produces: `emailDoLembrete(para: string, aviso: { titulo: string; corpo: string }, lembreteId: string): EnvioDeEmail`; `lembretePorEmailLigado(ambiente = process.env): boolean`; `MockEmailProvider.falham: Set<string>` (destinatários que lançam `BaseError('FALHA_NO_ENVIO')`); a saída do usecase ganha `email: 'ENVIADO' | 'SEM_EMAIL' | 'EMAIL_INVALIDO' | 'NAO_PRECISOU' | 'DESLIGADO'`, e a auditoria leva o mesmo campo.

Regra (nesta ordem, depois do laço de push):
1. Atrasado → `email: 'NAO_PRECISOU'`, fecha como hoje.
2. `entregues === 0 && falhasTemporarias > 0` → devolve para a fila e lança, como hoje. Nenhum e-mail.
3. `entregues > 0` → `'NAO_PRECISOU'`.
4. Chave desligada → `'DESLIGADO'`.
5. Cliente sem e-mail → `'SEM_EMAIL'`.
6. `emailProvider.enviar(emailDoLembrete(...))`: ok → `'ENVIADO'`; `BaseError` com código `DESTINATARIO_INVALIDO` → `'EMAIL_INVALIDO'`; qualquer outro erro → `devolverParaFila` e lança.

O e-mail sai fora da transação, como o push.

- [ ] **Step 1: Testes que falham**, no `LembretesDeVisita.test.ts`. O bed resolve `EmailProvider` como `MockEmailProvider` (`SHARED_REGISTRY` em `integration`; confirmar). O `beforeEach` limpa `email.enviados` e `email.falham`, e apaga `process.env.LEMBRETE_POR_EMAIL`. Se o `semearCliente` não grava e-mail, um `db.update(cliente).set({ email: 'cliente@teste.com' })` no `beforeEach`.
  - `it('sem a chave, cliente sem aparelho não recebe e-mail')`: `filaCom('LEMBRETE_24H', 1)`; `email.enviados` vazio; linha `ENVIADO`; auditoria com `email: 'DESLIGADO'`.
  - `it('com a chave, cliente sem aparelho recebe o aviso por e-mail')`: chave `'true'`; um envio, `para: 'cliente@teste.com'`, `assunto: 'Sua visita é amanhã'`, `idempotencia: \`lembrete-${lembreteId}\``, `html` contém `Fale com seu corretor` e **não** contém `href`; linha `ENVIADO`; auditoria `email: 'ENVIADO'`.
  - `it('com a chave, aparelho que recebeu dispensa o e-mail')`: aparelho `token-a` registrado; `email.enviados` vazio; `'NAO_PRECISOU'`.
  - `it('com a chave, todos os aparelhos mortos levam ao e-mail')`: `push.mortos.add('token-a')`; um e-mail; dispositivo apagado.
  - `it('com a chave, falha temporária de push não manda e-mail e devolve para a fila')`: `push.falham.add('token-a')`; `email.enviados` vazio; linha `PENDENTE`.
  - `it('com a chave, falha do e-mail devolve para a fila')`: `email.falham.add('cliente@teste.com')`; linha `PENDENTE`.
  - `it('com a chave, e-mail inválido fecha sem voltar para a fila')`: e-mail do cliente `'nao-e-email'`; linha `ENVIADO`; auditoria `'EMAIL_INVALIDO'`.
  - `it('com a chave, cliente sem e-mail fecha sem destino')`: `email: null`; linha `ENVIADO`; `'SEM_EMAIL'`.
  - `it('com a chave, aviso atrasado não sai por e-mail')`: `filaCom('LEMBRETE_2H', 7)`; nada enviado.
  - `it('o motivo do cancelamento sai escapado no e-mail')`: `filaCom('AVISO_CANCELAMENTO', 0, { estado: 'CANCELADA', motivo: 'Chuva <forte> & vento.' })` com a chave; `html` contém `Chuva &lt;forte&gt; &amp; vento.`
  - `it('o push leva o prazo do início da visita e o link da Minha compra')`: aparelho registrado; `push.enviados[0].validoAte` igual ao `inicioEm` da visita; `link` termina em `/minha-compra`.
- [ ] **Step 2:** com a trava, `cd packages/api && bun test src/rotina/usecases/LembretesDeVisita.test.ts`. Esperado: os novos falham; os antigos seguem verdes.
- [ ] **Step 3:** `MockEmailProvider.falham`, `emailDoLembrete` (assunto = título; HTML: `<p><strong>título</strong></p><p>corpo</p><p>Qualquer dúvida, fale com seu corretor.</p>`, tudo escapado; quando o corpo do cancelamento já diz "Fale com seu corretor para remarcar.", não repetir a linha), `lembretePorEmailLigado`, e a regra acima no usecase com `EmailProvider` e `ClienteRepository` no construtor (com o `biome-ignore`). Atualizar o docstring do usecase: o parágrafo "Cliente sem aparelho fecha como enviado" passa a citar o e-mail.
- [ ] **Step 4:** mesmo comando, e depois `bun test src/rotina src/dispositivo src/visita`. Esperado: PASS.
- [ ] **Step 5:** `bun run lint` e `bun x tsc --noEmit -p packages/api` limpos. `git commit -m "feat(api): visit notice falls back to email behind LEMBRETE_POR_EMAIL"`

### Task 3: App escolhe o plugin web e registra com a plataforma certa

**Files:**
- Modify: `packages/app/src/push/push.ts` (`pushLigado`, `PluginDePush.plataforma`)
- Modify: `packages/app/src/push/pluginNativo.ts` (`plataforma: 'ANDROID'`)
- Create: `packages/app/src/push/pluginWeb.ts`
- Modify: `packages/app/src/api/rotasDaApi.ts:72` (`registrarDispositivo(token, plataforma)`)
- Modify: `packages/app/src/contexto.ts` (escolha do plugin)
- Modify: `packages/app/src/push/push.test.ts`; Create: `packages/app/src/push/pluginWeb.test.ts`
- Modify: `packages/app/package.json` (dependência `firebase`, versão exata já publicada há mais de duas semanas)

**Interfaces:**
- Produces: `type Plataforma = 'ANDROID' | 'IOS' | 'WEB'`; `PluginDePush.plataforma: Plataforma`; `pushLigado(env: { VITE_PUSH?: string }, ambiente: { nativo: boolean; webSuporta: boolean }): boolean` (liga com a flag e `nativo || webSuporta`); `suporteWeb(g = globalThis): boolean`; `criarPluginWeb(d: { messaging: () => Promise<MessagingWeb>; vapidKey: string; registrarSw: () => Promise<ServiceWorkerRegistration>; notificacao: { permissao(): NotificationPermission; pedir(): Promise<NotificationPermission> } }): PluginDePush`, onde `MessagingWeb = { getToken(o: { vapidKey: string; serviceWorkerRegistration: ServiceWorkerRegistration }): Promise<string>; onMessage(f: (m: { notification?: { title?: string; body?: string } }) => void): void }`; `pluginWeb: PluginDePush` (a instância real, com `firebase/messaging` por import dinâmico e `navigator.serviceWorker.register('/firebase-messaging-sw.js')`).
- `Dependencias.api.registrarDispositivo(token: string, plataforma: Plataforma)`. O `Push` passa `p.plataforma`.

- [ ] **Step 1: Testes que falham.**
  - `push.test.ts`: `pushLigado({ VITE_PUSH: 'true' }, { nativo: false, webSuporta: true })` é `true`; com `webSuporta: false` e `nativo: false`, `false`; sem a flag, `false` mesmo nativo. E: o `Push` com um plugin falso `plataforma: 'WEB'` chama `registrarDispositivo('tok', 'WEB')`.
  - `pluginWeb.test.ts`: `permissao()` mapeia `'granted'`→`'concedida'`, `'denied'`→`'negada'`, `'default'`→`'perguntar'`; `pedirPermissao()` é `true` só com `'granted'`; `registrar()` chama `getToken` com a `vapidKey` e a registration, e o token chega ao `aoReceberToken`; `getToken` lançando faz `registrar()` rejeitar (o `Push` já engole); `suporteWeb({})` é `false`.
- [ ] **Step 2:** `cd packages/app && bun test src/push`. Esperado: FAIL.
- [ ] **Step 3:** implementar. `aoTocar` no web: ouvir `navigator.serviceWorker` `message` com `{ tipo: 'notificacao-tocada' }` (o SW da Task 4 manda) e chamar `f`. Em primeiro plano, `onMessage` mostra a notificação com `registration.showNotification(title, { body, data: { link: '/minha-compra' } })`. No `contexto.ts`: `const nativo = Capacitor.isNativePlatform()`; `plugin: () => nativo ? import('./push/pluginNativo').then(m => m.pluginNativo) : import('./push/pluginWeb').then(m => m.pluginWeb)`.
- [ ] **Step 4:** `bun test src` dentro de `packages/app`. Esperado: PASS.
- [ ] **Step 5:** `git commit -m "feat(app): web push plugin and the device platform on registration"`

### Task 4: Service worker, build e CSP

**Files:**
- Create: `packages/app/src/push/sw.ts`
- Create: `packages/app/vite.sw.config.ts`
- Modify: `packages/app/package.json` (`"build": "vite build && vite build -c vite.sw.config.ts"`)
- Modify: `packages/app/vercel.json` (CSP)
- Create/Modify: `packages/app/.env.example` (as cinco `VITE_FIREBASE_*` e `VITE_PUSH`)
- Modify: `packages/app/README.md` ("Push de visita": web, Vercel, VAPID)

**Interfaces:**
- Consumes: as `VITE_FIREBASE_*`.
- Produces: `dist/firebase-messaging-sw.js` (IIFE, sem `import`), que no `notificationclick` foca uma janela do app (ou abre `/minha-compra`) e manda `{ tipo: 'notificacao-tocada' }` para ela.

- [ ] **Step 1:** `sw.ts`: registra o `notificationclick` **antes** de iniciar o Firebase, com `event.stopImmediatePropagation()`, `event.notification.close()`, e `clients.matchAll({ type: 'window' })` → foca a primeira e `postMessage`, senão `clients.openWindow('/minha-compra')`. Depois `initializeApp(config)` e `getMessaging()` de `firebase/messaging/sw` (o SDK mostra a notificação em segundo plano a partir do `notification` do payload).
- [ ] **Step 2:** `vite.sw.config.ts`: `build.lib` com `entry: 'src/push/sw.ts'`, `formats: ['iife']`, `name: 'swDoAviso'`, `fileName: () => 'firebase-messaging-sw.js'`, `outDir: 'dist'`, `emptyOutDir: false`.
- [ ] **Step 3:** `VITE_FIREBASE_*` com os valores do projeto `dwaprova` (Global Constraints), e `bun run build`. Esperado: `dist/firebase-messaging-sw.js` existe, `grep -c "^import" dist/firebase-messaging-sw.js` dá 0, e `grep -c dwaprova` dá pelo menos 1.
- [ ] **Step 4:** CSP: `connect-src` ganha `https://fcmregistrations.googleapis.com https://firebaseinstallations.googleapis.com https://fcm.googleapis.com`; entra `worker-src 'self'`.
- [ ] **Step 5:** conferência manual com `bun x vite preview` no Chrome (localhost conta como contexto seguro): entrar, mandar interesse, "Quero", permitir. O token aparece em `POST /dispositivos` com `plataforma: 'WEB'` (aba Network).
- [ ] **Step 6:** `git commit -m "feat(app): firebase messaging service worker built apart, CSP opened for FCM"`

### Task 5: Fechamento

- [ ] `bun test` da API inteira com a trava (de dentro de `packages/api`), `bun test` do app, `bun run lint`, `tsc` dos dois pacotes. Sem falha nova (régua da `main`: os 8 e2e conhecidos).
- [ ] `/revisar-pr` sobre o diff contra a `main`; corrigir o que proceder num `fix: address the review of #N`.
- [ ] `docs/BACKLOG.md`: linha da 30 com a parte web e a 107 (iOS) no backlog do app.
- [ ] PR. Sem migration, então o merge não espera produção. Depois do merge, com o Gabriel: `VITE_PUSH=true` e as `VITE_FIREBASE_*` na Vercel; `LEMBRETE_POR_EMAIL=true` no Render quando ele quiser.
