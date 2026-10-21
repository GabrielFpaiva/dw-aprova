import { PushNotifications } from '@capacitor/push-notifications'
import type { PluginDePush } from './push'

/** O plugin do Capacitor atrás da interface do app. Carregado só com o push ligado (import dinâmico no contexto). */
export const pluginNativo: PluginDePush = {
	/** Só Android por ora: o iOS espera a conta Apple (task 107). */
	plataforma: 'ANDROID',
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
}
