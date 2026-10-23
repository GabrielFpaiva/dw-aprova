import { describe, expect, it } from 'bun:test'
import {
	criarCaixaDeAvisos,
	deveBalancar,
	idDoAviso,
	LIMITE_DE_AVISOS,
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
		expect(caixa.avisos()).toEqual([{ ...guardado[0], tipo: null }] as never)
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
	 * O lote sem hora (a bandeja do Android: a ordem do `getActiveNotifications` não é documentada): nenhum se perde. O que
	 * ficou de fora não é marcado como visto e entra na leitura seguinte, uma vez só; depois a caixa para de mudar.
	 */
	it('lote sem hora: o que ficou de fora do corte entra depois, uma vez só', () => {
		const semHora = vinteEUm.map(({ chegouEm: _, ...n }) => n)
		const caixa = criarCaixaDeAvisos(armazenamento())
		caixa.receber(semHora)
		const fora = semHora.map(n => n.titulo).filter(t => !titulos(caixa).includes(t))
		expect(fora).toHaveLength(1)
		caixa.marcarTodosComoLidos()
		caixa.receber(semHora)
		expect(titulos(caixa)[0]).toBe(fora[0])
		expect(naoLidos(caixa.avisos())).toBe(1)
		const depois = caixa.avisos()
		caixa.receber(semHora)
		caixa.receber(semHora)
		expect(caixa.avisos()).toBe(depois)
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
