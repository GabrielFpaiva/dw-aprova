import { describe, expect, it } from 'bun:test'
import {
	type BuscaGlobalLida,
	caminhoDaBusca,
	criarBuscaSemCorrida,
	deveBuscar,
	type EstadoDaBusca,
	gruposDaBusca,
	moverDestaque,
} from './buscaGlobal'

const CLIENTE = '11111111-1111-4111-8111-111111111111'
const NEGOCIACAO = '22222222-2222-4222-8222-222222222222'
const PROCESSO = '33333333-3333-4333-8333-333333333333'

const RESULTADO: BuscaGlobalLida = {
	clientes: {
		itens: [
			{
				id: CLIENTE,
				nome: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				corretor: 'Marina Souza',
			},
		],
		temMais: false,
	},
	negociacoes: {
		itens: [
			{
				id: NEGOCIACAO,
				clienteId: CLIENTE,
				cliente: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				corretor: 'Marina Souza',
			},
		],
		temMais: true,
	},
	processos: {
		itens: [
			{
				id: PROCESSO,
				negociacaoId: NEGOCIACAO,
				cliente: 'Ana Paula Santos',
				cpf: '•••.482.•••-••',
				unidade: 'Reserva do Vale · T2 · 704',
				etapa: 'EM_ANALISE',
			},
		],
		temMais: false,
	},
}

describe('hub · busca global · o termo', () => {
	it('busca a partir de dois caracteres, sem contar os espaços das pontas', () => {
		expect(deveBuscar(' a ')).toBe(false)
		expect(deveBuscar('an')).toBe(true)
	})

	it('o caminho leva o termo aparado e escapado', () =>
		expect(caminhoDaBusca(' ana & cia ')).toBe('/hub/busca?q=ana+%26+cia'))
})

describe('hub · busca global · grupos e destinos por papel', () => {
	it('o corretor vê Clientes e Negociações, cada um na tela dele', () => {
		const grupos = gruposDaBusca('CORRETOR', RESULTADO)
		expect(grupos.map(g => g.titulo)).toEqual(['Clientes', 'Negociações'])
		expect(grupos.flatMap(g => g.itens.map(i => i.href))).toEqual([
			`/dwhub/clientes/${CLIENTE}`,
			`/dwhub/negociacoes/${NEGOCIACAO}`,
		])
	})

	it('o correspondente vê só Processos, que abrem a C02', () => {
		const grupos = gruposDaBusca('CORRESPONDENTE', RESULTADO)
		expect(grupos.map(g => g.titulo)).toEqual(['Processos'])
		expect(grupos[0]?.itens[0]?.href).toBe(`/dwhub/financiamentos/${PROCESSO}`)
	})

	it('o Dono vê os três, e o processo abre na negociação: a C02 é só do correspondente', () => {
		const grupos = gruposDaBusca('DONO', RESULTADO)
		expect(grupos.map(g => g.titulo)).toEqual(['Clientes', 'Negociações', 'Processos'])
		expect(grupos[2]?.itens[0]?.href).toBe(`/dwhub/negociacoes/${NEGOCIACAO}`)
	})

	it('grupo sem resultado não aparece', () => {
		const vazio = { itens: [], temMais: false }
		const grupos = gruposDaBusca('DONO', { ...RESULTADO, clientes: vazio, processos: vazio })
		expect(grupos.map(g => g.titulo)).toEqual(['Negociações'])
	})

	it('a linha diz o CPF mascarado, a unidade e a etapa pelo rótulo da tela, nunca o enum cru', () => {
		const [clientes, negociacoes, processos] = gruposDaBusca('DONO', RESULTADO)
		expect(clientes?.itens[0]).toMatchObject({
			titulo: 'Ana Paula Santos',
			detalhe: 'CPF •••.482.•••-•• · Reserva do Vale · T2 · 704 · Marina Souza',
		})
		expect(negociacoes?.itens[0]).toMatchObject({ titulo: 'Ana Paula Santos', etapa: 'Financiamento' })
		expect(processos?.itens[0]).toMatchObject({ etapa: 'Em análise' })
	})

	it('o corretor não lê o próprio nome em cada linha', () => {
		const [clientes] = gruposDaBusca('CORRETOR', RESULTADO)
		expect(clientes?.itens[0]?.detalhe).toBe('CPF •••.482.•••-•• · Reserva do Vale · T2 · 704')
	})

	it('o grupo cortado diz que há mais', () => {
		const grupos = gruposDaBusca('CORRETOR', RESULTADO)
		expect(grupos.map(g => g.temMais)).toEqual([false, true])
	})

	it('cada opção tem uma chave única na lista inteira', () => {
		const chaves = gruposDaBusca('DONO', RESULTADO).flatMap(g => g.itens.map(i => i.chave))
		expect(new Set(chaves).size).toBe(chaves.length)
	})
})

describe('hub · busca global · o destaque das setas', () => {
	it('desce do nada para a primeira, e da última volta à primeira', () => {
		expect(moverDestaque(-1, 3, 'ArrowDown')).toBe(0)
		expect(moverDestaque(2, 3, 'ArrowDown')).toBe(0)
	})
	it('sobe do nada para a última, e da primeira vai à última', () => {
		expect(moverDestaque(-1, 3, 'ArrowUp')).toBe(2)
		expect(moverDestaque(0, 3, 'ArrowUp')).toBe(2)
	})
	it('Home e End vão às pontas; sem opções não há destaque', () => {
		expect(moverDestaque(1, 3, 'Home')).toBe(0)
		expect(moverDestaque(1, 3, 'End')).toBe(2)
		expect(moverDestaque(0, 0, 'ArrowDown')).toBe(-1)
	})
})

/** Um relógio de mentira: `passar(ms)` roda o que venceu, na ordem. */
function relogio() {
	let agora = 0
	let proximoId = 1
	const tarefas = new Map<number, { em: number; fn: () => void }>()
	return {
		agendar: (fn: () => void, ms: number) => {
			const id = proximoId++
			tarefas.set(id, { em: agora + ms, fn })
			return id
		},
		desagendar: (id: number) => void tarefas.delete(id),
		passar(ms: number) {
			agora += ms
			for (const [id, t] of [...tarefas].sort((a, b) => a[1].em - b[1].em)) {
				if (t.em <= agora) {
					tarefas.delete(id)
					t.fn()
				}
			}
		},
	}
}

/** Uma API que responde quando o teste manda, e anota o que foi pedido e o que foi cancelado. */
function apiControlada() {
	const pedidos: { termo: string; sinal: AbortSignal; responder: (r: string) => void; falhar: () => void }[] =
		[]
	return {
		pedidos,
		buscar: (termo: string, sinal: AbortSignal) =>
			new Promise<string>((responder, falhar) => {
				pedidos.push({ termo, sinal, responder, falhar: () => falhar(new Error('rede')) })
			}),
	}
}

const tique = () => new Promise(r => setTimeout(r, 0))

describe('hub · busca global · debounce e corrida', () => {
	const montar = () => {
		const r = relogio()
		const api = apiControlada()
		const estados: EstadoDaBusca<string>[] = []
		const busca = criarBuscaSemCorrida<string>(api.buscar, e => estados.push(e), {
			espera: 250,
			agendar: r.agendar,
			desagendar: r.desagendar,
		})
		return { r, api, estados, busca, ultimo: () => estados.at(-1) }
	}

	it('espera a pessoa parar de digitar: uma ida à API por pausa', () => {
		const { r, api, busca } = montar()
		busca.digitar('an')
		r.passar(100)
		busca.digitar('ana')
		r.passar(249)
		expect(api.pedidos).toHaveLength(0)
		r.passar(1)
		expect(api.pedidos.map(p => p.termo)).toEqual(['ana'])
	})

	it('já diz que está buscando enquanto espera, e não mostra o resultado de outro termo', () => {
		const { busca, ultimo } = montar()
		busca.digitar('ana')
		expect(ultimo()).toEqual({ estado: 'buscando', termo: 'ana' })
	})

	it('a resposta velha não sobrescreve a nova, e a busca velha é cancelada', async () => {
		const { r, api, busca, ultimo } = montar()
		busca.digitar('ana')
		r.passar(250)
		busca.digitar('ana paula')
		r.passar(250)
		const [velha, nova] = api.pedidos
		expect(velha?.sinal.aborted).toBe(true)
		nova?.responder('da nova')
		velha?.responder('da velha')
		await tique()
		expect(ultimo()).toEqual({ estado: 'pronto', termo: 'ana paula', resultado: 'da nova' })
	})

	it('apagar até ficar curto também invalida a busca em voo', async () => {
		const { r, api, busca, ultimo } = montar()
		busca.digitar('ana')
		r.passar(250)
		busca.digitar('a')
		api.pedidos[0]?.responder('atrasada')
		await tique()
		expect(api.pedidos[0]?.sinal.aborted).toBe(true)
		expect(ultimo()).toEqual({ estado: 'ocioso' })
	})

	it('redigitar o mesmo termo busca de novo', () => {
		const { r, api, busca } = montar()
		busca.digitar('ana')
		r.passar(250)
		busca.digitar('ana')
		r.passar(250)
		expect(api.pedidos.map(p => p.termo)).toEqual(['ana', 'ana'])
	})

	it('a falha vira erro, e o repetir busca o mesmo termo na hora', async () => {
		const { api, busca, r, ultimo } = montar()
		busca.digitar('ana')
		r.passar(250)
		api.pedidos[0]?.falhar()
		await tique()
		expect(ultimo()).toEqual({ estado: 'erro', termo: 'ana' })
		busca.repetir()
		expect(api.pedidos.map(p => p.termo)).toEqual(['ana', 'ana'])
	})

	it('a falha de uma busca cancelada não vira erro', async () => {
		const { api, busca, r, ultimo } = montar()
		busca.digitar('ana')
		r.passar(250)
		busca.digitar('bia')
		api.pedidos[0]?.falhar()
		await tique()
		expect(ultimo()).toEqual({ estado: 'buscando', termo: 'bia' })
	})

	it('encerrar cancela a espera e a busca em voo', () => {
		const { api, busca, r } = montar()
		busca.digitar('ana')
		r.passar(250)
		busca.digitar('bia')
		busca.encerrar()
		r.passar(1000)
		expect(api.pedidos.map(p => p.termo)).toEqual(['ana'])
		expect(api.pedidos[0]?.sinal.aborted).toBe(true)
	})
})
