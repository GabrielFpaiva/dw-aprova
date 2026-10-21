# Task 30 · Aviso de visita na web (push do navegador + e-mail) — design

Data: 21/10/2026. Base: `main` em `ff80448e` (#316).

## Por que

A task 30 liga o push de visita no Android: o Firebase existe (projeto `dwaprova`), o `FCM_SERVICE_ACCOUNT` está no
Render e o APK com `VITE_PUSH=true` foi gerado. Mas a maior parte dos clientes vai usar o app pelo navegador
(`https://dw-aprova-app.vercel.app`), e lá nenhum aviso chega: o `pushLigado` (`packages/app/src/push/push.ts`) só
liga em plataforma nativa. O Gabriel quer que o aviso chegue **de alguma forma** também para quem usa a web.

O iPhone pela App Store fica para depois da publicação (sem conta Apple Developer por ora).

## Decidido pelo Gabriel (21/10)

1. **Web: push do navegador + e-mail.** Sem SMS e sem WhatsApp.
2. **O e-mail só vai quando o cliente não recebeu push.** Não vai junto do push.
3. **iOS nativo fica para depois** de a conta Apple existir. Nada de `cap add ios` agora. Virou a task
   [107](https://app.clickup.com/t/86e3uggvg).
4. **O e-mail vale para todo cliente com e-mail, mas só liga com a chave `LEMBRETE_POR_EMAIL=true`** na API. Sem ela,
   nada muda em relação a hoje. Ele liga no Render quando decidir (o primeiro deploy não dispara e-mail para a fila).
5. **O e-mail não tem botão nem link.** Só diz o aviso, o dia e a hora, e manda falar com o corretor. Enquanto o app
   estiver fechado (`APP_DO_CLIENTE_ABERTO=false`), um link daria numa tela que não abre.

## Objetivo

Os cinco avisos de visita que já existem (`CONFIRMACAO`, `LEMBRETE_24H`, `LEMBRETE_2H`, `AVISO_ALTERACAO`,
`AVISO_CANCELAMENTO`, em `rotina/usecases/EnviarLembreteDeVisita.ts`) chegam ao cliente que usa o app na web:

- por push do navegador, se ele aceitou;
- por e-mail, se nenhum aparelho dele recebeu.

## Fora do escopo

- iOS nativo (APNs, `.p8`, `GoogleService-Info.plist`, Xcode).
- SMS e WhatsApp.
- Outros avisos além dos de visita (decisão administrativa, documentos etc.).
- Preferência do cliente para desligar o e-mail. O aviso é transacional, de visita que ele marcou. Ele desliga o
  push pela permissão do navegador ou pelo "Sair", como no Android.
- Varredura de aparelho por idade (`visto_em`), igual à task 30 original.

## Antiobjetivos (falhou mesmo se "funcionar")

- O cliente recebe o mesmo aviso duas vezes (push e e-mail, ou dois e-mails na repetição da rotina).
- O aviso de um cliente chega a outro que entrou depois no mesmo navegador. A regra do token único por sistema
  (`schema/dispositivo.ts`) e o "Sair" que remove o aparelho continuam valendo na web.
- O app quebra na web quando o Firebase falha, o navegador não suporta push ou a permissão é negada. Aviso é enfeite:
  toda falha é engolida, como no `Push` de hoje.
- Aviso atrasado sai por e-mail. Passadas `MAXIMO_DE_ATRASO_HORAS` (6 h), fecha sem nada, como hoje.
- O app pergunta do aviso mais de uma vez, ou fora do momento de hoje (depois do interesse enviado).

## Como fica

### API (`packages/api`)

**Registro:** nada muda. `POST /dispositivos` já aceita `plataforma: 'WEB'` e o enum do banco já tem `WEB`. O
`FcmPushProvider` manda para token web pela mesma HTTP v1 (o token web do FCM é um token de registro como o do
Android). O payload precisa levar `notification` (título e corpo) e, para a web, `webpush.fcm_options.link`
apontando para a Minha compra do app, que é para onde o toque leva no Android. Só quem usa o app recebe push web,
então esse link não cai em tela fechada. O push web leva TTL (escolha minha): o FCM guarda mensagem por até 4
semanas, e um "sua visita é daqui a pouco" não pode chegar depois da visita. O TTL vai até o início da visita.

**Fallback por e-mail, no `EnviarLembreteDeVisita`:**

- Só com `LEMBRETE_POR_EMAIL=true`. Sem a chave, o comportamento é exatamente o de hoje.
- Depois do laço de push, se `entregues === 0` e não houve falha temporária de push (ou seja: o cliente não tinha
  aparelho, ou todos os tokens estavam mortos), e o aviso não está atrasado, manda e-mail.
- Se `entregues === 0` **e** houve falha temporária de push, a regra de hoje vale: devolve para a fila e lança erro.
  O e-mail não sai nessa rodada, para não dar push + e-mail quando o push volta na rodada seguinte.
- Destino: `cliente.email`. Cliente sem e-mail (o cadastrado no Hub sem e-mail) fecha como hoje, sem destino.
- Texto: o mesmo `titulo` como assunto e o `corpo` no HTML, mais uma linha "Qualquer dúvida, fale com seu
  corretor." Sem botão e sem link (decisão 5). O texto que vem do usuário (o `motivo` do cancelamento) é escapado
  no HTML.
- Idempotência: `idempotencia: 'lembrete-' + lembreteId`, para a repetição da rotina não mandar dois e-mails.
- Falha temporária do e-mail: devolve para a fila e lança, como a falha temporária de push. Com a chave de
  idempotência, a rodada seguinte não duplica.
- Endereço recusado de vez (`DESTINATARIO_INVALIDO`): fecha como enviado, com `email: 'EMAIL_INVALIDO'` na
  auditoria, sem voltar para a fila (escolha minha: ele nunca passaria, e só encheria o log até as 6 h).
- A auditoria passa a registrar também `email: 'ENVIADO' | 'SEM_EMAIL' | 'EMAIL_INVALIDO' | 'NAO_PRECISOU' |
  'DESLIGADO'`.

O usecase ganha `EmailProvider` e o repositório de cliente (ou uma leitura do e-mail) nas dependências.

### App (`packages/app`)

**Push na web:**

- `pushLigado` passa a ligar também na web, com a flag `VITE_PUSH=true` e com o navegador suportando push
  (`'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window`).
- Um segundo `PluginDePush` para a web, ao lado do `pluginNativo.ts`, usando o SDK web do Firebase
  (`firebase/messaging`): `permissao` lê `Notification.permission`, `pedirPermissao` chama
  `Notification.requestPermission()`, `registrar` chama `getToken` com a chave VAPID e o service worker, e
  `aoReceberToken` entrega esse token. O `Push` segue igual: a pré-pergunta "Quer aviso das suas visitas?" depois do
  interesse, uma vez só (`dw.push.perguntado`).
- O registro manda a plataforma certa: `registrarDispositivo(token, plataforma)` com `'WEB'` na web e `'ANDROID'` no
  nativo. Hoje está fixo em `'ANDROID'` (`api/rotasDaApi.ts:72`).
- Service worker `public/firebase-messaging-sw.js`: mostra a notificação em segundo plano e, ao tocar, abre ou foca
  a Minha compra. Com o app aberto em primeiro plano, `onMessage` mostra a notificação também (no navegador, o
  Firebase não mostra sozinho em primeiro plano).
- Configuração do Firebase web (apiKey, projectId, messagingSenderId, appId) e a chave VAPID vêm de envs `VITE_*`
  na Vercel. Não são segredo, mas ficam fora do código para trocar de projeto sem commit. O arquivo em `public/` não
  recebe `VITE_*` nem passa pelo bundle: o service worker é gerado no build (entrada própria do Vite ou passo de
  build) com a config embutida e o SDK do Firebase empacotado, porque a CSP (`script-src 'self'`) não deixa
  carregar script de fora.
- CSP do `vercel.json`: liberar o que o SDK chama (`connect-src` para `https://fcmregistrations.googleapis.com`,
  `https://firebaseinstallations.googleapis.com` e `https://fcm.googleapis.com`; `worker-src 'self'`).
- iPhone pela web: o push só funciona com o app adicionado à tela de início (iOS 16.4+). O manifesto já tem
  `display: standalone`. Fora da tela de início, o suporte dá falso, o app não pergunta, e o e-mail cobre.

### Configuração (Gabriel)

- No Firebase `dwaprova`: adicionar um app **Web** e copiar o `firebaseConfig`; em Cloud Messaging, gerar o par de
  chaves **Web Push (VAPID)**.
- Na Vercel (projeto `dw-aprova-app`): `VITE_PUSH=true`, `VITE_FIREBASE_*` e `VITE_FIREBASE_VAPID_KEY`.
- No Render: `LEMBRETE_POR_EMAIL=true` quando quiser ligar o e-mail.

## Testes

- API, TDD, contra o 5437 com a trava, de dentro de `packages/api`: sem a chave, nada de e-mail em caso nenhum;
  com a chave, cliente sem aparelho recebe e-mail; com aparelho
  entregue, não recebe; todos os tokens mortos, recebe; falha temporária de push, não recebe e volta para a fila;
  falha temporária do e-mail volta para a fila; endereço inválido fecha sem voltar; o `motivo` sai escapado; atrasado não recebe nada; sem e-mail fecha sem destino; a chave de idempotência
  é `lembrete-<id>`.
- App: o `pushLigado` na web (flag e suporte), a plataforma enviada no registro, e o plugin web com o Firebase
  falso (permissão negada, `getToken` falhando: nada quebra).
- Manual: no Chrome do computador e do Android, aceitar o aviso, marcar visita no Hub, o push chega e o toque abre a
  Minha compra. Com o aviso negado, o e-mail chega.

## Para quem implementar decidir

- A forma do HTML do e-mail (seguir o do convite, se houver modelo).
- Se o plugin web carrega o SDK do Firebase só quando liga (import dinâmico), para não pesar o bundle de quem não usa.
