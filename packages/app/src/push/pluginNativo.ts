import { Capacitor } from '@capacitor/core'
import { type PushNotificationSchema, PushNotifications } from '@capacitor/push-notifications'
import type { NotificacaoDoPush } from '../lib/avisos'
import type { PluginDePush } from './push'

/** A notificação do Capacitor como o sino a lê (task 112). O `data` é o do FCM: a visita e o tipo do aviso. */
const doNativo = (n: PushNotificationSchema): NotificacaoDoPush => ({
	titulo: n.title,
	corpo: n.body,
	dados: n.data,
})

/** O plugin do Capacitor atrás da interface do app. Carregado só com o push ligado (import dinâmico no contexto). */
export const pluginNativo: PluginDePush = {
	/** O que o `POST /dispositivos` grava: o iPhone se registra como IOS (task 107), o resto do nativo como Android. */
	plataforma: Capacitor.getPlatform() === 'ios' ? 'IOS' : 'ANDROID',
	async permissao() {
		const { receive } = await PushNotifications.checkPermissions()
		return receive === 'granted' ? 'concedida' : receive === 'denied' ? 'negada' : 'perguntar'
	},
	async pedirPermissao() {
		return (await PushNotifications.requestPermissions()).receive === 'granted'
	},
	registrar: () => PushNotifications.register(),
	aoReceberToken(f) {
		void PushNotifications.addListener('registration', t => f(t.value))
	},
	aoTocar(f) {
		void PushNotifications.addListener('pushNotificationActionPerformed', () => f())
	},
	aoReceber(f) {
		void PushNotifications.addListener('pushNotificationReceived', n => f(doNativo(n)))
	},
	/** O Android não diz quando a da bandeja chegou: no sino ela fica sem hora. */
	async entregues() {
		return (await PushNotifications.getDeliveredNotifications()).notifications.map(doNativo)
	},
	async limparEntregues() {
		await PushNotifications.removeAllDeliveredNotifications()
	},
}
