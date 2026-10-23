import type { NotificacaoDoPush } from '../lib/avisos'
import type { PluginDePush } from './push'

/** O que o plugin usa do `firebase/messaging`, para o teste trocar por um falso. */
export interface MessagingWeb {
	getToken(o: { vapidKey: string; serviceWorkerRegistration: ServiceWorkerRegistration }): Promise<string>
	onMessage(
		f: (m: { notification?: { title?: string; body?: string }; data?: Record<string, string> }) => void,
	): void
}

type Dependencias = {
	messaging: () => Promise<MessagingWeb>
	vapidKey: string
	registrarSw: () => Promise<ServiceWorkerRegistration>
	notificacao: { permissao(): NotificationPermission; pedir(): Promise<NotificationPermission> }
}

/** Para onde o toque leva, igual ao Android (`main.tsx`). */
const DESTINO_DO_TOQUE = '/minha-compra'

const ehTexto = (d: unknown): d is Record<string, string> =>
	d !== null && typeof d === 'object' && Object.values(d).every(v => typeof v === 'string')

/**
 * Os dados da visita numa notificação ainda aberta (task 112): a que o app mostrou em primeiro plano os guarda em
 * `dados`; a que o Firebase mostrou em segundo plano, no `FCM_MSG` que o SDK põe no `data`. Sem eles, o sino conta o
 * aviso pelo título e pelo texto.
 */
function dadosDaNotificacao(data: unknown): Record<string, string> | undefined {
	if (data === null || typeof data !== 'object') return undefined
	const d = data as { dados?: unknown; FCM_MSG?: { data?: unknown } }
	if (ehTexto(d.dados)) return d.dados
	if (ehTexto(d.FCM_MSG?.data)) return d.FCM_MSG.data
	return undefined
}

/**
 * O push no navegador (task 30). Sem service worker, `PushManager` ou `Notification`, não há push: no iPhone, o
 * Safari só tem `PushManager` com o app adicionado à tela de início.
 */
export function suporteWeb(
	g: Record<string, unknown> = globalThis as unknown as Record<string, unknown>,
): boolean {
	const navegador = g.navigator as Record<string, unknown> | undefined
	return Boolean(navegador?.serviceWorker && g.PushManager && g.Notification)
}

/**
 * O `PluginDePush` da web, por cima do Firebase Messaging. O token sai do `getToken` com a chave VAPID e o
 * service worker do aviso (`sw.ts`, gerado no build como `/firebase-messaging-sw.js`). Em segundo plano, quem
 * mostra a notificação é o service worker; com o app aberto, o Firebase não mostra sozinho, e o `onMessage`
 * mostra pelo mesmo service worker. O toque chega pelo `postMessage` que o service worker manda à janela.
 */
export function criarPluginWeb(d: Dependencias): PluginDePush {
	let aoToken: (token: string) => void = () => {}
	let aoAviso: (n: NotificacaoDoPush) => void = () => {}
	/** O service worker do aviso, de onde a bandeja é lida; só depois do primeiro `registrar`. */
	let registro: ServiceWorkerRegistration | null = null
	/** O `registrar` roda a cada sessão; o ouvinte do primeiro plano entra uma vez só, senão a notificação duplica. */
	let ouvindo = false

	return {
		plataforma: 'WEB',
		async permissao() {
			const atual = d.notificacao.permissao()
			return atual === 'granted' ? 'concedida' : atual === 'denied' ? 'negada' : 'perguntar'
		},
		async pedirPermissao() {
			return (await d.notificacao.pedir()) === 'granted'
		},
		async registrar() {
			const registration = await d.registrarSw()
			registro = registration
			const messaging = await d.messaging()
			if (!ouvindo) {
				ouvindo = true
				messaging.onMessage(m => {
					/**
					 * A tag junta o mesmo aviso: com duas abas abertas, o SDK entrega a mensagem às duas, e sem ela o
					 * cliente veria o aviso duas vezes.
					 */
					const tag = m.data?.visitaId ? `${m.data.visitaId}-${m.data.tipo ?? ''}` : 'aviso-de-visita'
					void registration.showNotification(m.notification?.title ?? 'DW Imóveis', {
						body: m.notification?.body,
						tag,
						data: { link: DESTINO_DO_TOQUE, dados: m.data },
					})
					aoAviso({ titulo: m.notification?.title, corpo: m.notification?.body, dados: m.data })
				})
			}
			aoToken(await messaging.getToken({ vapidKey: d.vapidKey, serviceWorkerRegistration: registration }))
		},
		aoReceberToken(f) {
			aoToken = f
		},
		aoTocar(f) {
			navigator.serviceWorker?.addEventListener('message', e => {
				if ((e.data as { tipo?: string } | null)?.tipo === 'notificacao-tocada') f()
			})
		},
		aoReceber(f) {
			aoAviso = f
		},
		async limparEntregues() {
			if (!registro) return
			for (const n of await registro.getNotifications()) n.close()
		},
		async entregues() {
			if (!registro) return []
			return (await registro.getNotifications()).map(n => ({
				titulo: n.title,
				corpo: n.body,
				dados: dadosDaNotificacao(n.data),
				// o `timestamp` não está em todo navegador (nem nos tipos do DOM)
				chegouEm: (n as { timestamp?: number }).timestamp,
			}))
		},
	}
}

const env = import.meta.env

/** A instância real. Carregada só com o push ligado e fora do nativo (import dinâmico no `contexto.ts`). */
export const pluginWeb: PluginDePush = criarPluginWeb({
	vapidKey: env.VITE_FIREBASE_VAPID_KEY as string,
	registrarSw: () => navigator.serviceWorker.register('/firebase-messaging-sw.js'),
	notificacao: {
		permissao: () => Notification.permission,
		pedir: () => Notification.requestPermission(),
	},
	messaging: async () => {
		const [{ initializeApp }, { getMessaging, getToken, onMessage }] = await Promise.all([
			import('firebase/app'),
			import('firebase/messaging'),
		])
		const app = initializeApp({
			apiKey: env.VITE_FIREBASE_API_KEY as string,
			projectId: env.VITE_FIREBASE_PROJECT_ID as string,
			messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string,
			appId: env.VITE_FIREBASE_APP_ID as string,
		})
		const messaging = getMessaging(app)
		return {
			getToken: o => getToken(messaging, o),
			onMessage: f => void onMessage(messaging, f),
		}
	},
})
