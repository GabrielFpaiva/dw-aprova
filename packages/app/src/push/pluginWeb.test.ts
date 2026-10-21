import { describe, expect, it } from 'bun:test'
import { criarPluginWeb, type MessagingWeb, suporteWeb } from './pluginWeb'

function montar(
	o: { permissao?: NotificationPermission; resposta?: NotificationPermission; falhaToken?: boolean } = {},
) {
	const pedidosDeToken: { vapidKey: string; serviceWorkerRegistration: unknown }[] = []
	const registration = { nome: 'sw' } as unknown as ServiceWorkerRegistration
	const messaging: MessagingWeb = {
		getToken: async opcoes => {
			pedidosDeToken.push(opcoes)
			if (o.falhaToken) throw new Error('messaging/token-subscribe-failed')
			return 'token-web'
		},
		onMessage: () => {},
	}
	const plugin = criarPluginWeb({
		messaging: async () => messaging,
		vapidKey: 'chave-vapid',
		registrarSw: async () => registration,
		notificacao: {
			permissao: () => o.permissao ?? 'default',
			pedir: async () => o.resposta ?? 'granted',
		},
	})
	return { plugin, pedidosDeToken, registration }
}

describe('pluginWeb', () => {
	it('é da plataforma WEB', () => {
		expect(montar().plugin.plataforma).toBe('WEB')
	})

	it('traduz a permissão do navegador', async () => {
		expect(await montar({ permissao: 'granted' }).plugin.permissao()).toBe('concedida')
		expect(await montar({ permissao: 'denied' }).plugin.permissao()).toBe('negada')
		expect(await montar({ permissao: 'default' }).plugin.permissao()).toBe('perguntar')
	})

	it('pedir a permissão só vale com o sim do navegador', async () => {
		expect(await montar({ resposta: 'granted' }).plugin.pedirPermissao()).toBe(true)
		expect(await montar({ resposta: 'denied' }).plugin.pedirPermissao()).toBe(false)
		expect(await montar({ resposta: 'default' }).plugin.pedirPermissao()).toBe(false)
	})

	it('registrar pede o token com a chave VAPID e o service worker, e entrega o token', async () => {
		const { plugin, pedidosDeToken, registration } = montar()
		const recebidos: string[] = []
		plugin.aoReceberToken(t => recebidos.push(t))

		await plugin.registrar()

		expect(pedidosDeToken).toEqual([{ vapidKey: 'chave-vapid', serviceWorkerRegistration: registration }])
		expect(recebidos).toEqual(['token-web'])
	})

	it('o token que falha faz o registrar rejeitar (o Push engole)', async () => {
		const { plugin } = montar({ falhaToken: true })
		await expect(plugin.registrar()).rejects.toThrow()
	})

	it('navegador sem service worker, PushManager ou Notification não suporta', () => {
		expect(suporteWeb({})).toBe(false)
		expect(suporteWeb({ navigator: {}, PushManager: {}, Notification: {} })).toBe(false)
		expect(suporteWeb({ navigator: { serviceWorker: {} }, PushManager: {}, Notification: {} })).toBe(true)
	})
})
