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

	/** Review da task 30: com duas abas abertas, o SDK entrega a mensagem às duas, e cada uma mostraria o aviso. */
	it('o aviso em primeiro plano leva uma tag por visita e tipo, para duas abas não duplicarem', async () => {
		let aoMensagem: Parameters<MessagingWeb['onMessage']>[0] = () => {}
		const mostradas: { titulo: string; opcoes: NotificationOptions }[] = []
		const registration = {
			showNotification: async (titulo: string, opcoes: NotificationOptions) =>
				void mostradas.push({ titulo, opcoes }),
		} as unknown as ServiceWorkerRegistration
		const plugin = criarPluginWeb({
			messaging: async () => ({
				getToken: async () => 't',
				onMessage: f => {
					aoMensagem = f
				},
			}),
			vapidKey: 'v',
			registrarSw: async () => registration,
			notificacao: { permissao: () => 'granted', pedir: async () => 'granted' },
		})

		await plugin.registrar()
		aoMensagem({
			notification: { title: 'Visita marcada', body: 'B' },
			data: { visitaId: 'v1', tipo: 'CONFIRMACAO' },
		})

		expect(mostradas).toHaveLength(1)
		expect(mostradas[0]?.titulo).toBe('Visita marcada')
		expect(mostradas[0]?.opcoes.tag).toBe('v1-CONFIRMACAO')
	})

	/** Task 112: o sino do Explorar. */
	it('o aviso em primeiro plano também vai para o sino, e a notificação mostrada guarda os dados da visita', async () => {
		let aoMensagem: Parameters<MessagingWeb['onMessage']>[0] = () => {}
		const mostradas: NotificationOptions[] = []
		const registration = {
			showNotification: async (_: string, opcoes: NotificationOptions) => void mostradas.push(opcoes),
		} as unknown as ServiceWorkerRegistration
		const plugin = criarPluginWeb({
			messaging: async () => ({
				getToken: async () => 't',
				onMessage: f => {
					aoMensagem = f
				},
			}),
			vapidKey: 'v',
			registrarSw: async () => registration,
			notificacao: { permissao: () => 'granted', pedir: async () => 'granted' },
		})
		const recebidos: unknown[] = []
		plugin.aoReceber(n => recebidos.push(n))

		await plugin.registrar()
		const dados = { visitaId: 'v1', tipo: 'CONFIRMACAO' }
		aoMensagem({ notification: { title: 'Visita marcada', body: 'B' }, data: dados })

		expect(recebidos).toEqual([{ titulo: 'Visita marcada', corpo: 'B', dados }])
		expect(mostradas[0]?.data).toEqual({ link: '/minha-compra', dados })
	})

	it('a bandeja: as notificações ainda abertas, a mostrada pelo app e a do Firebase em segundo plano', async () => {
		const dados = { visitaId: 'v1', tipo: 'LEMBRETE_24H' }
		const registration = {
			getNotifications: async () => [
				{ title: 'Visita marcada', body: 'B', data: { link: '/minha-compra', dados }, timestamp: 1000 },
				{ title: 'Sua visita é amanhã', body: 'C', data: { FCM_MSG: { data: dados } } },
				{ title: 'Outra', body: '', data: null },
			],
		} as unknown as ServiceWorkerRegistration
		const plugin = criarPluginWeb({
			messaging: async () => ({ getToken: async () => 't', onMessage: () => {} }),
			vapidKey: 'v',
			registrarSw: async () => registration,
			notificacao: { permissao: () => 'granted', pedir: async () => 'granted' },
		})
		// antes de registrar, não há service worker de onde ler
		expect(await plugin.entregues()).toEqual([])

		await plugin.registrar()

		expect(await plugin.entregues()).toEqual([
			{ titulo: 'Visita marcada', corpo: 'B', dados, chegouEm: 1000 },
			{ titulo: 'Sua visita é amanhã', corpo: 'C', dados, chegouEm: undefined },
			{ titulo: 'Outra', corpo: '', dados: undefined, chegouEm: undefined },
		])
	})

	/** Codex na #340: no fim da sessão, a bandeja do navegador também se limpa (os avisos eram de quem saiu). */
	it('limpar a bandeja fecha as notificações ainda abertas do service worker', async () => {
		const fechadas: string[] = []
		const aberta = (title: string) => ({
			title,
			body: '',
			data: null,
			close: () => void fechadas.push(title),
		})
		const registration = {
			getNotifications: async () => [aberta('A'), aberta('B')],
		} as unknown as ServiceWorkerRegistration
		const plugin = criarPluginWeb({
			messaging: async () => ({ getToken: async () => 't', onMessage: () => {} }),
			vapidKey: 'v',
			registrarSw: async () => registration,
			notificacao: { permissao: () => 'granted', pedir: async () => 'granted' },
		})
		// antes de registrar, nada a limpar (e não lança)
		await plugin.limparEntregues()
		await plugin.registrar()
		await plugin.limparEntregues()
		expect(fechadas).toEqual(['A', 'B'])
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
