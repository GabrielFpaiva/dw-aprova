import { describe, expect, it } from 'bun:test'
import { type PluginDePush, Push, pushLigado } from './push'

function montar(
	o: {
		ligado?: boolean
		permissao?: 'concedida' | 'negada' | 'perguntar'
		perguntado?: boolean
		falha?: boolean
		plataforma?: 'ANDROID' | 'WEB'
	} = {},
) {
	const chamadas: string[] = []
	let aoToken: (t: string) => void = () => {}
	let aoToque: () => void = () => {}
	let registros = 0
	const plugin: PluginDePush = {
		plataforma: o.plataforma ?? 'ANDROID',
		permissao: async () => {
			if (o.falha) throw new Error('sem firebase')
			return o.permissao ?? 'concedida'
		},
		pedirPermissao: async () => (o.permissao ?? 'concedida') !== 'negada',
		registrar: async () => {
			chamadas.push('registrar')
			aoToken(`tk${++registros}`)
		},
		aoReceberToken: f => {
			aoToken = f
		},
		aoTocar: f => {
			aoToque = f
		},
	}
	let perguntado = o.perguntado ?? false
	const push = new Push({
		ligado: o.ligado ?? true,
		plugin: async () => {
			chamadas.push('plugin')
			return plugin
		},
		api: {
			registrarDispositivo: async (t, plataforma) =>
				void chamadas.push(plataforma === 'ANDROID' ? `registrar ${t}` : `registrar ${t} ${plataforma}`),
			removerDispositivo: async t => void chamadas.push(`remover ${t}`),
		},
		lembrete: {
			perguntado: () => perguntado,
			marcar: () => {
				perguntado = true
			},
		},
	})
	return {
		push,
		chamadas,
		tocar: () => aoToque(),
		perguntado: () => perguntado,
		tokenTardio: (t: string) => aoToken(t),
	}
}

describe('Push', () => {
	it('desligado (sem a flag ou na web): nada do plugin roda', async () => {
		const { push, chamadas } = montar({ ligado: false })
		await push.iniciar()
		expect(await push.deveOferecer()).toBe(false)
		await push.aceitar()
		await push.remover()
		expect(chamadas).toEqual([])
	})

	it('com a permissão já dada, registra o aparelho uma vez por sessão', async () => {
		const { push, chamadas } = montar()
		await push.iniciar()
		await push.iniciar()
		expect(chamadas.filter(c => c.startsWith('registrar tk'))).toEqual(['registrar tk1'])
	})

	it('sem permissão, não pergunta sozinho', async () => {
		const { push, chamadas } = montar({ permissao: 'perguntar' })
		await push.iniciar()
		expect(chamadas).not.toContain('registrar')
	})

	it('oferece uma vez: "Quero" pede a permissão e registra; "Agora não" não pergunta de novo', async () => {
		const a = montar({ permissao: 'perguntar' })
		expect(await a.push.deveOferecer()).toBe(true)
		await a.push.aceitar()
		expect(a.chamadas).toContain('registrar tk1')
		expect(await a.push.deveOferecer()).toBe(false)
		const b = montar({ permissao: 'perguntar' })
		b.push.recusar()
		expect(await b.push.deveOferecer()).toBe(false)
	})

	it('o "Sair" remove o aparelho desta execução', async () => {
		const { push, chamadas } = montar()
		await push.iniciar()
		await push.remover()
		expect(chamadas).toContain('remover tk1')
	})

	/** I6 da revisão do plano: o "Sair" navega sem recarregar, e quem entra de novo na mesma execução volta a ter aviso. */
	it('sair e entrar de novo na mesma execução registra o aparelho de novo', async () => {
		const { push, chamadas } = montar()
		await push.iniciar()
		await push.remover()
		await push.iniciar()
		expect(chamadas.filter(c => c.startsWith('registrar tk') || c.startsWith('remover'))).toEqual([
			'registrar tk1',
			'remover tk1',
			'registrar tk2',
		])
	})

	it('o toque na notificação chama quem a rota definiu', async () => {
		const { push, tocar } = montar()
		let abriu = false
		push.aoTocarNaNotificacao = () => {
			abriu = true
		}
		await push.iniciar()
		tocar()
		expect(abriu).toBe(true)
	})

	it('o plugin que falha (sem Firebase) não derruba nada (Review Focus 5)', async () => {
		const { push } = montar({ falha: true })
		await push.iniciar()
		expect(await push.deveOferecer()).toBe(false)
		await push.aceitar()
		await push.remover()
	})

	it('o carregamento do plugin que falha também não derruba nada', async () => {
		const push = new Push({
			ligado: true,
			plugin: () => Promise.reject(new Error('sem o módulo nativo')),
			api: { registrarDispositivo: async () => undefined, removerDispositivo: async () => undefined },
			lembrete: { perguntado: () => false, marcar: () => undefined },
		})
		await push.iniciar()
		expect(await push.deveOferecer()).toBe(false)
	})

	it('a flag de build e um lugar que recebe push (nativo ou navegador com suporte): sem um deles, desligado', () => {
		const nativo = { nativo: true, webSuporta: false }
		const web = { nativo: false, webSuporta: true }
		const nenhum = { nativo: false, webSuporta: false }
		expect(pushLigado({ VITE_PUSH: 'true' }, nativo)).toBe(true)
		expect(pushLigado({ VITE_PUSH: 'true' }, web)).toBe(true)
		expect(pushLigado({ VITE_PUSH: 'true' }, nenhum)).toBe(false)
		expect(pushLigado({}, nativo)).toBe(false)
		expect(pushLigado({ VITE_PUSH: '1' }, web)).toBe(false)
		expect(pushLigado({ VITE_PUSH: 'false' }, nativo)).toBe(false)
	})

	it('registra o aparelho com a plataforma do plugin', async () => {
		const { push, chamadas } = montar({ plataforma: 'WEB' })
		await push.iniciar()
		expect(chamadas).toContain('registrar tk1 WEB')
	})

	/**
	 * Review da #304: o token do Android chega depois do `register()`. O que chega depois do "Sair" não pode registrar o
	 * aparelho no cliente que saiu (num aparelho dividido, o aviso de visita iria para outra pessoa).
	 */
	it('o token que chega depois do "Sair" não registra o aparelho', async () => {
		const { push, chamadas, tokenTardio } = montar()
		await push.iniciar()
		await push.remover()
		chamadas.length = 0
		tokenTardio('tk-tardio')
		await Promise.resolve()
		expect(chamadas).toEqual([])
		// quem entra de novo registra de novo
		await push.iniciar()
		expect(chamadas).toContain('registrar tk2')
	})
})
