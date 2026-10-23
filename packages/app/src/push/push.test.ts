import { describe, expect, it } from 'bun:test'
import { criarCaixaDeAvisos, type NotificacaoDoPush, naoLidos } from '../lib/avisos'
import { type PluginDePush, Push, pushLigado } from './push'

function montar(
	o: {
		ligado?: boolean
		permissao?: 'concedida' | 'negada' | 'perguntar'
		perguntado?: boolean
		falha?: boolean
		plataforma?: 'ANDROID' | 'WEB'
		/** O que está na bandeja do sistema; `'falha'` faz a leitura lançar. */
		bandeja?: NotificacaoDoPush[] | 'falha'
		/** A limpeza da bandeja no "Sair" que falha (o plugin sem a permissão, o navegador que recusa). */
		limpezaFalha?: boolean
		/** A leitura da bandeja que demora: cada `entregues()` espera o teste entregar o lote (`entregarBandeja`). */
		bandejaLenta?: boolean
	} = {},
) {
	const chamadas: string[] = []
	let aoToken: (t: string) => void = () => {}
	let aoToque: () => void = () => {}
	let aoAviso: (n: NotificacaoDoPush) => void = () => {}
	let registros = 0
	const naCaixa: NotificacaoDoPush[] = []
	let esvaziada = 0
	// a bandeja muda durante o teste: o aviso que chega com o app fechado, a limpeza do "Sair"
	const bandeja: NotificacaoDoPush[] | 'falha' = o.bandeja === 'falha' ? 'falha' : [...(o.bandeja ?? [])]
	// a caixa de verdade, sem armazenamento; `naCaixa` guarda o que o Push entregou a ela
	const caixa = criarCaixaDeAvisos(null)
	const leiturasPendentes: ((lote: NotificacaoDoPush[]) => void)[] = []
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
		aoReceber: f => {
			aoAviso = f
		},
		entregues: async () => {
			chamadas.push('bandeja')
			if (bandeja === 'falha') throw new Error('sem a bandeja')
			if (o.bandejaLenta) return new Promise<NotificacaoDoPush[]>(r => void leiturasPendentes.push(r))
			return [...bandeja]
		},
		limparEntregues: async () => {
			chamadas.push('limpar bandeja')
			if (o.limpezaFalha || bandeja === 'falha') throw new Error('não limpou')
			bandeja.length = 0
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
		caixa: {
			...caixa,
			receber: ns => {
				naCaixa.push(...ns)
				caixa.receber(ns)
			},
			esvaziar: () => {
				esvaziada++
				caixa.esvaziar()
			},
		},
		agora: () => 5000,
	})
	return {
		push,
		chamadas,
		tocar: () => aoToque(),
		perguntado: () => perguntado,
		tokenTardio: (t: string) => aoToken(t),
		chegar: (n: NotificacaoDoPush) => aoAviso(n),
		naCaixa,
		esvaziada: () => esvaziada,
		caixa,
		/** Entrega o lote à leitura da bandeja em voo (a mais antiga, ou a da posição dada). */
		entregarBandeja: async (lote: NotificacaoDoPush[], posicao = 0) => {
			leiturasPendentes.splice(posicao, 1)[0]?.(lote)
			await new Promise(r => setTimeout(r, 0))
		},
		leiturasPendentes: () => leiturasPendentes.length,
		/** Um aviso que o sistema põe na bandeja com o app fechado. */
		naBandeja: (n: NotificacaoDoPush) => {
			if (bandeja !== 'falha') bandeja.push(n)
		},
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
			caixa: criarCaixaDeAvisos(null),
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

/** Task 112: o sino do Explorar conta os avisos que este aparelho recebeu. */
describe('Push, os avisos para o sino', () => {
	const amanha = { titulo: 'Sua visita é amanhã', corpo: 'Amanhã, 23/10 às 10h.' }

	it('o aviso que chega com o app aberto entra na caixa, com a hora em que chegou', async () => {
		const { push, chegar, naCaixa } = montar()
		await push.iniciar()
		chegar(amanha)
		expect(naCaixa).toEqual([{ ...amanha, chegouEm: 5000 }])
	})

	it('ao começar a sessão, o que ficou na bandeja do sistema (o app estava fechado) entra na caixa', async () => {
		const { push, naCaixa } = montar({ bandeja: [amanha] })
		await push.iniciar()
		expect(naCaixa).toEqual([amanha])
	})

	it('o app que volta ao primeiro plano lê a bandeja de novo', async () => {
		const { push, chamadas } = montar({ bandeja: [amanha] })
		await push.iniciar()
		await push.lerBandeja()
		expect(chamadas.filter(c => c === 'bandeja')).toHaveLength(2)
	})

	it('sem sessão, nada entra: nem o que chega nem a bandeja', async () => {
		const { push, chegar, naCaixa, chamadas } = montar({ bandeja: [amanha] })
		await push.iniciar()
		await push.remover()
		naCaixa.length = 0
		chamadas.length = 0
		chegar(amanha)
		await push.lerBandeja()
		expect(naCaixa).toEqual([])
		expect(chamadas).not.toContain('bandeja')
	})

	it('o "Sair" esvazia a caixa, mesmo com o push desligado', async () => {
		const ligado = montar()
		await ligado.push.iniciar()
		await ligado.push.remover()
		expect(ligado.esvaziada()).toBe(1)
		const desligado = montar({ ligado: false })
		await desligado.push.remover()
		expect(desligado.esvaziada()).toBe(1)
	})

	it('a bandeja que não se lê não derruba nada (aviso é enfeite)', async () => {
		const { push, naCaixa } = montar({ bandeja: 'falha' })
		await push.iniciar()
		await push.lerBandeja()
		expect(naCaixa).toEqual([])
	})

	it('desligado, a bandeja não é lida', async () => {
		const { push, chamadas } = montar({ ligado: false, bandeja: [amanha] })
		await push.iniciar()
		await push.lerBandeja()
		expect(chamadas).toEqual([])
	})
})

/** Terceira revisão do Codex na #340: leituras da bandeja que demoram. */
describe('Push, a bandeja lida em paralelo com o resto', () => {
	const vinteVelhos = Array.from({ length: 20 }, (_, i) => ({
		titulo: `Velho ${i}`,
		corpo: 'x',
		chegouEm: 1000 + i,
	}))

	it('a bandeja demora, o aviso em primeiro plano chega no meio, e a bandeja termina: o novo fica', async () => {
		const t = montar({ bandejaLenta: true })
		const comecou = t.push.iniciar()
		await new Promise(r => setTimeout(r, 0))
		expect(t.leiturasPendentes()).toBe(1)
		t.chegar({ titulo: 'Novo', corpo: 'x' })
		await t.entregarBandeja(vinteVelhos)
		await comecou
		expect(t.caixa.avisos()[0]?.titulo).toBe('Novo')
		expect(t.caixa.avisos()).toHaveLength(20)
	})

	it('a leitura da sessão que acabou, em voo durante o "Sair", não entra na sessão seguinte', async () => {
		const daAna = { titulo: 'Sua visita é amanhã', corpo: 'Amanhã, 23/10, 10:00.', chegouEm: 3000 }
		const t = montar({ bandejaLenta: true })
		const comecou = t.push.iniciar()
		await new Promise(r => setTimeout(r, 0))
		// a leitura da sessão de A está em voo; A sai (o `encerrar` também lê a bandeja) e B entra
		const saiu = t.push.remover()
		await new Promise(r => setTimeout(r, 0))
		const entrou = t.push.iniciar()
		await new Promise(r => setTimeout(r, 0))
		expect(t.leiturasPendentes()).toBe(3)
		// terminam a do "Sair" e a de B; a de A termina por último, já na sessão de B
		await t.entregarBandeja([], 1)
		await t.entregarBandeja([], 1)
		await saiu
		await entrou
		await t.entregarBandeja([daAna], 0)
		await comecou
		expect(t.caixa.avisos()).toEqual([])
	})
})

/** Review do Codex na #340: o aparelho dividido, a sessão que cai e a bandeja maior que a caixa. */
describe('Push, os avisos de quem saiu', () => {
	const daAna = {
		titulo: 'Sua visita é amanhã',
		corpo: 'Amanhã, 23/10, 10:00.',
		dados: { visitaId: 'va', tipo: 'LEMBRETE_24H' },
	}
	const doBruno = {
		titulo: 'Visita marcada',
		corpo: 'Sua visita ficou para 24/10, 15:00.',
		dados: { visitaId: 'vb', tipo: 'CONFIRMACAO' },
	}

	it('A deixa um aviso na bandeja e sai; B entra no mesmo aparelho e não o vê', async () => {
		const t = montar({ bandeja: [daAna] })
		await t.push.iniciar()
		expect(naoLidos(t.caixa.avisos())).toBe(1)
		await t.push.remover()
		expect(t.chamadas).toContain('limpar bandeja')
		await t.push.iniciar()
		expect(t.caixa.avisos()).toEqual([])
	})

	it('A sai, a limpeza da bandeja falha e o aviso dela fica lá: B entra e não o vê', async () => {
		const t = montar({ bandeja: [daAna], limpezaFalha: true })
		await t.push.iniciar()
		await t.push.remover()
		await t.push.iniciar()
		await t.push.lerBandeja()
		expect(t.caixa.avisos()).toEqual([])
		// o de B, que chega depois, entra
		t.naBandeja(doBruno)
		await t.push.lerBandeja()
		expect(t.caixa.avisos().map(a => a.titulo)).toEqual(['Visita marcada'])
	})

	it('o aviso de A que chega à bandeja depois que ela saiu (sem passar pela caixa) não aparece para B', async () => {
		const t = montar({ limpezaFalha: true })
		await t.push.iniciar()
		await t.push.remover()
		t.naBandeja(daAna)
		await t.push.iniciar()
		expect(t.caixa.avisos()).toEqual([])
	})

	it('a sessão que cai desliga a entrada de avisos até a próxima sessão, como o "Sair"', async () => {
		const t = montar()
		await t.push.iniciar()
		t.chegar(daAna)
		await t.push.encerrar()
		expect(t.caixa.avisos()).toEqual([])
		t.chamadas.length = 0
		t.chegar(daAna)
		t.naBandeja(daAna)
		await t.push.lerBandeja()
		expect(t.caixa.avisos()).toEqual([])
		expect(t.chamadas).not.toContain('bandeja')
		// a próxima sessão volta a receber
		await t.push.iniciar()
		t.chegar(doBruno)
		expect(t.caixa.avisos().map(a => a.titulo)).toEqual(['Visita marcada'])
	})

	it('21 avisos na bandeja e duas releituras: o que passou do limite não volta como novo', async () => {
		const bandeja = Array.from({ length: 21 }, (_, i) => ({
			titulo: `Aviso ${i}`,
			corpo: 'x',
			chegouEm: 1000 + i,
		}))
		const t = montar({ bandeja })
		await t.push.iniciar()
		t.caixa.marcarTodosComoLidos()
		await t.push.lerBandeja()
		await t.push.lerBandeja()
		expect(naoLidos(t.caixa.avisos())).toBe(0)
		// e o mais novo é o que ficou (segunda revisão do Codex na #340)
		expect(t.caixa.avisos()[0]?.titulo).toBe('Aviso 20')
	})
})
