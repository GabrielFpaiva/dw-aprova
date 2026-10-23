import { describe, expect, it } from 'bun:test'
import {
	compararAvisos,
	criarCaixaDeAvisos,
	deveBalancar,
	idDoAviso,
	juntarNaCaixa,
	LIMITE_DE_AVISOS,
	type NotificacaoDoPush,
	naoLidos,
	numeroDoSino,
	quandoChegou,
	rotuloDoSino,
} from './avisos'

/** Um `localStorage` de mentira; `quebrado` faz toda leitura e escrita lançar (aba anônima, cota cheia). */
function armazenamento(inicial: Record<string, string> = {}, quebrado = false) {
	const dados = new Map(Object.entries(inicial))
	return {
		dados,
		getItem: (k: string) => {
			if (quebrado) throw new Error('bloqueado')
			return dados.get(k) ?? null
		},
		setItem: (k: string, v: string) => {
			if (quebrado) throw new Error('bloqueado')
			dados.set(k, v)
		},
		removeItem: (k: string) => {
			if (quebrado) throw new Error('bloqueado')
			dados.delete(k)
		},
	}
}

const amanha = {
	titulo: 'Sua visita é amanhã',
	corpo: 'Amanhã, 23/10 às 10h. Até lá!',
	dados: { visitaId: 'v1', tipo: 'LEMBRETE_24H' },
}
const marcada = {
	titulo: 'Visita marcada',
	corpo: 'Sua visita ficou para 23/10 às 10h.',
	dados: { visitaId: 'v1', tipo: 'CONFIRMACAO' },
}

describe('a caixa de avisos do sino (task 112)', () => {
	it('começa vazia e guarda o aviso que chega, como não lido e o mais novo primeiro', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		expect(caixa.avisos()).toEqual([])
		caixa.receber([{ ...marcada, chegouEm: 1000 }])
		caixa.receber([{ ...amanha, chegouEm: 2000 }])
		expect(caixa.avisos().map(a => [a.titulo, a.lido, a.chegouEm])).toEqual([
			['Sua visita é amanhã', false, 2000],
			['Visita marcada', false, 1000],
		])
		expect(naoLidos(caixa.avisos())).toBe(2)
	})

	it('o mesmo aviso, lido da bandeja depois de chegar com o app aberto, não conta duas vezes', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber([{ ...amanha, chegouEm: 2000 }])
		caixa.receber([{ ...amanha }, { ...marcada }])
		expect(caixa.avisos().map(a => a.titulo)).toEqual(['Visita marcada', 'Sua visita é amanhã'])
		// o da bandeja não diz quando chegou: o que já estava guarda a hora
		expect(caixa.avisos()[1]?.chegouEm).toBe(2000)
		expect(caixa.avisos()[0]?.chegouEm).toBeNull()
	})

	it('o aviso já lido que volta da bandeja continua lido', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber([amanha])
		caixa.marcarTodosComoLidos()
		caixa.receber([amanha])
		expect(naoLidos(caixa.avisos())).toBe(0)
	})

	it('guarda o tipo do push (o `tipo` do `data`, para o ícone); sem ele, nulo', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber([amanha, { titulo: 'Sem dados', corpo: 'x' }])
		expect(caixa.avisos().map(a => a.tipo)).toEqual(['LEMBRETE_24H', null])
	})

	it('o aviso guardado sem tipo (de antes do ícone) é lido com tipo nulo', () => {
		const guardado = [{ id: 'a', titulo: 'T', corpo: 'C', chegouEm: null, lido: false }]
		const caixa = criarCaixaDeAvisos(armazenamento({ 'dw.avisos': JSON.stringify(guardado) }))
		expect(caixa.avisos()).toEqual([{ ...guardado[0], tipo: null, achadoEm: 0 }] as never)
	})

	it('aviso sem título nem texto não entra', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber([{}, { titulo: '  ', corpo: '' }])
		expect(caixa.avisos()).toEqual([])
	})

	it(`guarda só os ${LIMITE_DE_AVISOS} mais novos`, () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		for (let i = 0; i < LIMITE_DE_AVISOS + 5; i++) caixa.receber([{ titulo: `Aviso ${i}`, chegouEm: i }])
		expect(caixa.avisos()).toHaveLength(LIMITE_DE_AVISOS)
		expect(caixa.avisos()[0]?.titulo).toBe(`Aviso ${LIMITE_DE_AVISOS + 4}`)
	})

	it('marcar como lidos zera o contador e avisa quem assina; a lista é outra só quando muda', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		let avisado = 0
		const parar = caixa.assinar(() => avisado++)
		caixa.receber([amanha])
		const antes = caixa.avisos()
		expect(caixa.avisos()).toBe(antes)
		caixa.marcarTodosComoLidos()
		expect(naoLidos(caixa.avisos())).toBe(0)
		expect(caixa.avisos()).not.toBe(antes)
		// nada novo para marcar: nem lista nova nem aviso
		const depois = caixa.avisos()
		caixa.marcarTodosComoLidos()
		expect(caixa.avisos()).toBe(depois)
		expect(avisado).toBe(2)
		parar()
		caixa.receber([marcada])
		expect(avisado).toBe(2)
	})

	it('fica no aparelho: a caixa de outra abertura do app lê os mesmos avisos', () => {
		const guardado = armazenamento()
		criarCaixaDeAvisos(guardado).receber([{ ...amanha, chegouEm: 2000 }])
		const outra = criarCaixaDeAvisos(guardado)
		expect(outra.avisos().map(a => [a.titulo, a.lido, a.chegouEm])).toEqual([
			['Sua visita é amanhã', false, 2000],
		])
	})

	it('o "Sair" esvazia a caixa e o que está guardado', () => {
		const guardado = armazenamento()
		const caixa = criarCaixaDeAvisos(guardado)
		caixa.receber([amanha])
		caixa.esvaziar()
		expect(caixa.avisos()).toEqual([])
		expect(criarCaixaDeAvisos(guardado).avisos()).toEqual([])
	})

	it('o armazenamento bloqueado só tira a memória entre aberturas: a caixa funciona', () => {
		const caixa = criarCaixaDeAvisos(armazenamento({}, true))
		caixa.receber([amanha])
		expect(naoLidos(caixa.avisos())).toBe(1)
		caixa.esvaziar()
		expect(caixa.avisos()).toEqual([])
	})

	it('a escrita que falha (cota cheia) não faz a caixa ler o guardado velho como se fosse de outra aba', () => {
		const caixa = criarCaixaDeAvisos(armazenamento({}, true))
		caixa.receber([amanha])
		caixa.marcarTodosComoLidos()
		expect(caixa.avisos().map(a => a.lido)).toEqual([true])
		caixa.receber([marcada])
		expect(caixa.avisos()).toHaveLength(2)
	})

	it('o que está guardado e não é uma lista de avisos é ignorado', () => {
		for (const lixo of ['{', '"texto"', '{"a":1}', '[{"id":1}]', '[null]']) {
			const caixa = criarCaixaDeAvisos(armazenamento({ 'dw.avisos': lixo }))
			expect(caixa.avisos()).toEqual([])
		}
	})
})

/** Codex na #340: o limite de 20 não pode fazer a caixa esquecer o que já passou por ela. */
describe('a caixa lembra o que já passou por ela', () => {
	/** 21 avisos da bandeja, do mais velho (`Aviso 0`, às 1000) para o mais novo (`Aviso 20`): a ordem do navegador. */
	const vinteEUm = Array.from({ length: 21 }, (_, i) => ({
		titulo: `Aviso ${i}`,
		corpo: 'x',
		chegouEm: 1000 + i,
	}))
	const titulos = (caixa: ReturnType<typeof criarCaixaDeAvisos>) => caixa.avisos().map(a => a.titulo)

	it('21 avisos na bandeja e duas releituras: o que saiu da lista não volta como novo', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber(vinteEUm)
		expect(caixa.avisos()).toHaveLength(LIMITE_DE_AVISOS)
		caixa.marcarTodosComoLidos()
		caixa.receber(vinteEUm)
		caixa.receber(vinteEUm)
		expect(naoLidos(caixa.avisos())).toBe(0)
	})

	/** Codex na #340 (segunda revisão): o corte em 20 ficava com os 20 mais velhos, e o mais novo era marcado como visto. */
	it('21 avisos em ordem cronológica: fica o mais novo, e ele continua nas releituras', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber(vinteEUm)
		expect(titulos(caixa)[0]).toBe('Aviso 20')
		expect(titulos(caixa)).not.toContain('Aviso 0')
		caixa.receber(vinteEUm)
		caixa.receber(vinteEUm)
		expect(titulos(caixa)[0]).toBe('Aviso 20')
		expect(titulos(caixa)).toHaveLength(LIMITE_DE_AVISOS)
		expect(titulos(caixa)).not.toContain('Aviso 0')
	})

	it('na ordem inversa (o mais novo primeiro), o resultado é o mesmo', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber([...vinteEUm].reverse())
		expect(titulos(caixa)[0]).toBe('Aviso 20')
		expect(titulos(caixa)).not.toContain('Aviso 0')
	})

	/**
	 * O lote sem hora (a bandeja do Android: a ordem do `getActiveNotifications` não é documentada): todos ganham a hora em
	 * que foram achados, gravada no aviso; empatados, o desempate é o id. A caixa fica com 20 e as releituras não a mudam.
	 */
	it('lote sem hora: a caixa fica com 20, e as releituras não a mudam', () => {
		const semHora = vinteEUm.map(({ chegouEm: _, ...n }) => n)
		let relogio = 5000
		const caixa = criarCaixaDeAvisos(armazenamento(), () => relogio)
		caixa.receber(semHora)
		expect(caixa.avisos()).toHaveLength(LIMITE_DE_AVISOS)
		expect(caixa.avisos().every(a => a.achadoEm === 5000 && a.chegouEm === null)).toBe(true)
		const depois = caixa.avisos()
		relogio = 9000
		caixa.receber(semHora)
		caixa.receber([...semHora].reverse())
		expect(caixa.avisos()).toBe(depois)
	})

	/** Terceira revisão do Codex na #340: o lote velho da bandeja chega depois de um aviso novo em primeiro plano. */
	it('o aviso novo que já está na caixa não é cortado por um lote mais velho da bandeja', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber([{ titulo: 'Novo', corpo: 'x', chegouEm: 9000 }])
		caixa.receber(vinteEUm.slice(0, 20))
		expect(titulos(caixa)[0]).toBe('Novo')
		expect(caixa.avisos()).toHaveLength(LIMITE_DE_AVISOS)
		expect(titulos(caixa)).not.toContain('Aviso 0')
		caixa.receber(vinteEUm)
		expect(titulos(caixa)[0]).toBe('Novo')
	})

	it('o aviso sem hora guarda a hora em que foi achado, e não muda de lugar depois', () => {
		let relogio = 2000
		const caixa = criarCaixaDeAvisos(armazenamento(), () => relogio)
		caixa.receber([{ titulo: 'Sem hora', corpo: 'x' }])
		relogio = 3000
		caixa.receber([{ titulo: 'Depois', corpo: 'x', chegouEm: 2500 }])
		caixa.receber([{ titulo: 'Sem hora', corpo: 'x' }])
		expect(titulos(caixa)).toEqual(['Depois', 'Sem hora'])
		expect(caixa.avisos()[1]?.achadoEm).toBe(2000)
	})

	/** Duas abas do app no navegador escrevem na mesma caixa: uma não apaga o que a outra guardou. */
	it('duas abas na mesma caixa: cada uma lê o guardado antes de escrever', () => {
		const guardado = armazenamento()
		const aba1 = criarCaixaDeAvisos(guardado)
		const aba2 = criarCaixaDeAvisos(guardado)
		aba1.receber([{ titulo: 'Da aba 1', corpo: 'x', chegouEm: 1000 }])
		aba2.receber([{ titulo: 'Da aba 2', corpo: 'x', chegouEm: 2000 }])
		expect(aba2.avisos().map(a => a.titulo)).toEqual(['Da aba 2', 'Da aba 1'])
		aba1.marcarTodosComoLidos()
		aba2.receber([{ titulo: 'Da aba 1', corpo: 'x', chegouEm: 1000 }])
		expect(naoLidos(aba2.avisos())).toBe(0)
		expect(
			criarCaixaDeAvisos(guardado)
				.avisos()
				.map(a => a.titulo),
		).toEqual(['Da aba 2', 'Da aba 1'])
	})

	it('a outra aba que escreve atualiza o sino desta, sem esperar a próxima escrita', () => {
		const guardado = armazenamento()
		let avisarDeFora = () => {}
		const aba1 = criarCaixaDeAvisos(guardado, Date.now, f => {
			avisarDeFora = f
			return () => {}
		})
		const aba2 = criarCaixaDeAvisos(guardado)
		let avisada = 0
		aba1.assinar(() => avisada++)
		aba2.receber([{ titulo: 'Da aba 2', corpo: 'x', chegouEm: 2000 }])
		avisarDeFora()
		expect(aba1.avisos().map(a => a.titulo)).toEqual(['Da aba 2'])
		expect(avisada).toBe(1)
		// o aviso de fora sem mudança no guardado não re-renderiza
		avisarDeFora()
		expect(avisada).toBe(1)
	})

	it('a aba que volta a assinar lê o que outra aba guardou enquanto ela não ouvia', () => {
		const guardado = armazenamento()
		const aba1 = criarCaixaDeAvisos(guardado, Date.now, () => () => {})
		const aba2 = criarCaixaDeAvisos(guardado)
		aba1.receber([{ titulo: 'Aviso', corpo: 'x', chegouEm: 1000 }])
		aba1.assinar(() => {})()
		aba2.marcarTodosComoLidos()
		expect(naoLidos(aba1.avisos())).toBe(1)
		let avisada = 0
		aba1.assinar(() => avisada++)
		expect(naoLidos(aba1.avisos())).toBe(0)
		expect(avisada).toBe(1)
	})

	it('esvaziada no "Sair", não traz de volta o aviso de quem saiu', () => {
		const guardado = armazenamento()
		const caixa = criarCaixaDeAvisos(guardado)
		caixa.receber([amanha])
		caixa.esvaziar()
		caixa.receber([amanha])
		expect(caixa.avisos()).toEqual([])
		// nem noutra abertura do app
		criarCaixaDeAvisos(guardado).receber([amanha])
		expect(criarCaixaDeAvisos(guardado).avisos()).toEqual([])
	})

	it('o descartado (a bandeja de outra sessão) não entra depois', () => {
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.descartar([amanha])
		caixa.receber([amanha, marcada])
		expect(caixa.avisos().map(a => a.titulo)).toEqual(['Visita marcada'])
	})

	it('o que fica guardado da memória não tem o texto do aviso', () => {
		const guardado = armazenamento()
		const caixa = criarCaixaDeAvisos(guardado)
		caixa.receber([amanha])
		caixa.esvaziar()
		expect([...guardado.dados.values()].join(' ')).not.toContain('visita')
	})

	it('a bandeja de outra sessão fica marcada no aparelho até a próxima ler', () => {
		const guardado = armazenamento()
		expect(criarCaixaDeAvisos(guardado).bandejaDeOutraSessao()).toBe(false)
		criarCaixaDeAvisos(guardado).marcarBandejaDeOutraSessao(true)
		expect(criarCaixaDeAvisos(guardado).bandejaDeOutraSessao()).toBe(true)
		criarCaixaDeAvisos(guardado).marcarBandejaDeOutraSessao(false)
		expect(criarCaixaDeAvisos(guardado).bandejaDeOutraSessao()).toBe(false)
	})
})

/** Um gerador com semente fixa (mulberry32): a mesma sequência a cada rodada. */
function sorteio(semente: number) {
	let a = semente
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

/**
 * A regra da caixa contra sequências sorteadas: avisos com e sem hora, em primeiro plano e em lotes da bandeja (em ordem
 * qualquer), intercalados, com releituras. O modelo é a regra escrita: a caixa é sempre os 20 mais novos entre os que já
 * chegaram, pela hora de entrega ou, sem ela, pela hora em que foram achados.
 */
describe('a regra da caixa, em sequências sorteadas', () => {
	for (const semente of [1, 2, 3, 7, 11, 42, 99, 123, 2026, 31337]) {
		it(`semente ${semente}`, () => {
			const sortear = sorteio(semente)
			let relogio = 10_000
			const caixa = criarCaixaDeAvisos(armazenamento(), () => relogio)
			const bandeja: NotificacaoDoPush[] = []
			const chave = new Map<string, number>()
			const sairam = new Set<string>()
			const comHora = new Set<string>()
			let n = 0
			const embaralhado = () => [...bandeja].sort(() => sortear() - 0.5)
			for (let passo = 0; passo < 80; passo++) {
				relogio += 1 + Math.floor(sortear() * 3)
				const antes = caixa.avisos()
				const sorteado = sortear()
				let chegando: NotificacaoDoPush[]
				if (sorteado < 0.35 && n < 150) {
					// em primeiro plano, com a hora do recebimento; às vezes fica também na bandeja (a do navegador)
					const aviso = { titulo: `Aviso ${n++}`, corpo: 'x', chegouEm: relogio }
					if (sortear() < 0.5) bandeja.push({ ...aviso })
					chegando = [aviso]
				} else if (sorteado < 0.7 && n < 150) {
					// avisos que chegaram à bandeja com o app fechado, com hora (navegador) ou sem (Android), e a leitura dela
					const quantos = 1 + Math.floor(sortear() * 5)
					for (let i = 0; i < quantos; i++) {
						const titulo = `Aviso ${n++}`
						bandeja.push(
							sortear() < 0.5
								? { titulo, corpo: 'x', chegouEm: relogio - Math.floor(sortear() * 60) }
								: { titulo, corpo: 'x' },
						)
					}
					chegando = embaralhado()
				} else {
					// releitura sem nada novo
					caixa.receber(embaralhado())
					expect(caixa.avisos()).toBe(antes)
					continue
				}
				caixa.receber(chegando)
				for (const c of chegando) {
					const id = idDoAviso(c)
					if (!chave.has(id)) chave.set(id, c.chegouEm ?? relogio)
					if (c.chegouEm !== undefined) comHora.add(id)
				}
				const esperado = [...chave.entries()]
					.map(([id, achadoEm]) => ({ id, achadoEm }))
					.sort((x, y) => (x.achadoEm !== y.achadoEm ? y.achadoEm - x.achadoEm : x.id < y.id ? -1 : 1))
					.slice(0, LIMITE_DE_AVISOS)
					.map(a => a.id)
				const agora = caixa.avisos().map(a => a.id)
				// a caixa é sempre os 20 mais novos entre os que já chegaram
				expect(agora).toEqual(esperado)
				// nenhum aviso mais novo que o mais velho da caixa fica de fora
				const maisVelho = caixa.avisos().at(-1)
				if (maisVelho)
					for (const [id, achadoEm] of chave)
						if (!agora.includes(id)) expect(achadoEm <= maisVelho.achadoEm).toBe(true)
				// o que tem hora e saiu da caixa não volta
				for (const a of antes) if (!agora.includes(a.id) && comHora.has(a.id)) sairam.add(a.id)
				for (const id of sairam) expect(agora).not.toContain(id)
			}
		})
	}
})

describe('juntarNaCaixa, a regra pura', () => {
	const aviso = (titulo: string, achadoEm: number) => ({
		id: idDoAviso({ titulo, corpo: 'x' }),
		titulo,
		corpo: 'x',
		tipo: null,
		chegouEm: achadoEm,
		achadoEm,
		lido: false,
	})

	it('ordena o que estava e o que chegou juntos, e corta em 20', () => {
		const atual = Array.from({ length: 20 }, (_, i) => aviso(`Velho ${i}`, 100 + i)).sort(compararAvisos)
		const { caixa, vistos } = juntarNaCaixa(
			atual,
			[{ titulo: 'Novo', corpo: 'x', chegouEm: 50 }],
			() => false,
			999,
		)
		// o que chegou é mais velho que os 20: fica de fora e vai para os vistos, para não voltar
		expect(caixa).toBe(atual)
		expect(vistos).toEqual([idDoAviso({ titulo: 'Novo', corpo: 'x' })])
	})

	it('sem nada novo, a caixa é a mesma (a mesma referência)', () => {
		const atual = [aviso('A', 1)]
		expect(juntarNaCaixa(atual, [{ titulo: 'A', corpo: 'x', chegouEm: 1 }], () => false, 5).caixa).toBe(atual)
	})
})

describe('o id do aviso', () => {
	it('junta a visita, o tipo e o texto: a mesma visita pode mudar de horário duas vezes', () => {
		const primeira = { titulo: 'Sua visita mudou de horário', corpo: 'Agora é 23/10 às 10h.' }
		const segunda = { titulo: 'Sua visita mudou de horário', corpo: 'Agora é 23/10 às 15h.' }
		const dados = { visitaId: 'v1', tipo: 'AVISO_ALTERACAO' }
		expect(idDoAviso({ ...primeira, dados })).not.toBe(idDoAviso({ ...segunda, dados }))
		expect(idDoAviso({ ...primeira, dados })).toBe(idDoAviso({ ...primeira, dados }))
	})
})

describe('o sino', () => {
	it('o nome do botão diz quantas há', () => {
		expect(rotuloDoSino(0)).toBe('Notificações')
		expect(rotuloDoSino(1)).toBe('1 notificação nova')
		expect(rotuloDoSino(3)).toBe('3 notificações novas')
	})

	it('o número no sino vai até 9; daí, "9+"', () => {
		expect(numeroDoSino(1)).toBe('1')
		expect(numeroDoSino(9)).toBe('9')
		expect(numeroDoSino(12)).toBe('9+')
	})

	it('balança só quando o número de novas sobe', () => {
		expect(deveBalancar(0, 1)).toBe(true)
		expect(deveBalancar(2, 3)).toBe(true)
		expect(deveBalancar(3, 3)).toBe(false)
		expect(deveBalancar(3, 0)).toBe(false)
	})
})

describe('quando o aviso chegou', () => {
	const agora = new Date(2026, 9, 22, 12, 0).getTime()
	const ha = (min: number) => agora - min * 60_000

	it('agora, minutos e horas', () => {
		expect(quandoChegou(ha(0.5), agora)).toBe('agora')
		expect(quandoChegou(ha(1), agora)).toBe('há 1 min')
		expect(quandoChegou(ha(59), agora)).toBe('há 59 min')
		expect(quandoChegou(ha(60), agora)).toBe('há 1 hora')
		expect(quandoChegou(ha(150), agora)).toBe('há 2 horas')
		expect(quandoChegou(ha(23 * 60 + 59), agora)).toBe('há 23 horas')
	})

	it('ontem, e antes disso o dia', () => {
		expect(quandoChegou(new Date(2026, 9, 21, 9, 0).getTime(), agora)).toBe('ontem')
		expect(quandoChegou(new Date(2026, 9, 20, 18, 0).getTime(), agora)).toBe('20/10')
		expect(quandoChegou(new Date(2026, 2, 5, 18, 0).getTime(), agora)).toBe('05/03')
	})

	it('sem a hora (o aviso lido da bandeja do Android), nada', () => {
		expect(quandoChegou(null, agora)).toBeNull()
	})
})
