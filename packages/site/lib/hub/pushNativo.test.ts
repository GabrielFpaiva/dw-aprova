import { describe, expect, it } from 'bun:test'
import { caminhoDoToque, iniciarPushDoHub, pushDaCasca, removerPushDoHub } from './pushNativo'

function plugin(receive: string) {
	const ouvintes: Record<string, (d: never) => void> = {}
	const chamadas: string[] = []
	return {
		ouvintes,
		chamadas,
		p: {
			checkPermissions: async () => ({ receive }),
			requestPermissions: async () => {
				chamadas.push('pedir')
				return { receive: 'granted' }
			},
			register: async () => void chamadas.push('registrar'),
			addListener: (e: string, f: (d: never) => void) => {
				ouvintes[e] = f
			},
		},
	}
}
const janela = (p: ReturnType<typeof plugin>['p'], plataforma = 'ios') => ({
	Capacitor: {
		isNativePlatform: () => true,
		getPlatform: () => plataforma,
		Plugins: { PushNotifications: p },
	},
})

describe('hub · push dentro do app iOS', () => {
	it('fora do app não faz nada', async () => {
		expect(pushDaCasca({})).toBeNull()
		await iniciarPushDoHub(
			{},
			async () => {},
			() => {},
		)
	})

	it('pergunta a permissão, registra e manda o token com a plataforma IOS', async () => {
		const { p, ouvintes, chamadas } = plugin('prompt')
		const enviados: unknown[] = []
		await iniciarPushDoHub(
			janela(p),
			async (t, pl) => void enviados.push([t, pl]),
			() => {},
		)
		expect(chamadas).toEqual(['pedir', 'registrar'])
		ouvintes.registration?.({ value: 'tok' } as never)
		expect(enviados).toEqual([['tok', 'IOS']])
	})

	it('permissão negada não registra nem pergunta de novo', async () => {
		const { p, chamadas } = plugin('denied')
		await iniciarPushDoHub(
			janela(p),
			async () => {},
			() => {},
		)
		expect(chamadas).toEqual([])
	})

	it('o toque abre só tela do Hub', async () => {
		const { p, ouvintes } = plugin('granted')
		const abertos: string[] = []
		await iniciarPushDoHub(
			janela(p),
			async () => {},
			c => abertos.push(c),
		)
		const tocar = (caminho: unknown) =>
			ouvintes.pushNotificationActionPerformed?.({ notification: { data: { caminho } } } as never)
		tocar('/dwhub/leads/1')
		tocar('https://mal.com')
		tocar('//mal.com')
		expect(abertos).toEqual(['/dwhub/leads/1'])
		expect(caminhoDoToque(null)).toBeNull()
	})

	it('sair sem token guardado não chama nada e não lança', async () => {
		await removerPushDoHub()
	})
})
