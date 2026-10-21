/// <reference lib="webworker" />
import { initializeApp } from 'firebase/app'
import { getMessaging } from 'firebase/messaging/sw'

/**
 * O service worker do aviso de visita na web (task 30). Gerado num build à parte (`vite.sw.config.ts`) como
 * `/firebase-messaging-sw.js`, em IIFE e com o Firebase dentro: a CSP do app (`script-src 'self'`) não deixa o
 * service worker carregar script de fora, e o arquivo de `public/` não recebe as `VITE_*`.
 *
 * Em segundo plano, o SDK mostra a notificação a partir do `notification` da mensagem. O toque é tratado aqui, e
 * registrado **antes** de o Firebase iniciar, para o ouvinte do SDK não abrir outra aba: com o app aberto, foca a
 * janela e avisa (`notificacao-tocada`, que o `pluginWeb` ouve e leva à Minha compra); fechado, abre a Minha compra.
 */
declare const self: ServiceWorkerGlobalScope

const DESTINO_DO_TOQUE = '/minha-compra'

self.addEventListener('notificationclick', evento => {
	evento.stopImmediatePropagation()
	evento.notification.close()
	evento.waitUntil(
		self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(janelas => {
			const janela = janelas[0]
			if (!janela) return self.clients.openWindow(DESTINO_DO_TOQUE).then(() => undefined)
			janela.postMessage({ tipo: 'notificacao-tocada' })
			return janela.focus().then(() => undefined)
		}),
	)
})

getMessaging(
	initializeApp({
		apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string,
		projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string,
		messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
		appId: import.meta.env.VITE_FIREBASE_APP_ID as string,
	}),
)
