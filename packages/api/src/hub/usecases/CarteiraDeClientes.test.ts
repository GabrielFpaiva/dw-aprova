import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	criarEmpreendimento,
	criarInteresse,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import type { InjectionToken } from 'tsyringe-neo'
import { ZodError } from 'zod'
import { CarteiraDeClientes } from './CarteiraDeClientes'

/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

describe('hub · A03 carteira de clientes', () => {
	let bed: TestBed
	const ler = (input: object = {}, ctx: typeof gerente = gerente) =>
		bed.resolve<CarteiraDeClientes>(CarteiraDeClientes).execute(input, ctx)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => new Date() },
		})
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** Um cliente em cada ponto do caminho, do nada ao contrato. */
	async function semearCaminho() {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const cli = (nome: string) => criarCliente({ nome, corretorId: CORRETOR_ID })
		const uni = (numero: string) => criarUnidade(emp.id, { bloco: 'T2', numero })

		await cli('Sem nada')
		const recebido = await cli('Interesse recebido')
		await criarInteresse({ clienteId: recebido.id, unidadeId: (await uni('101')).id, estado: 'RECEBIDO' })
		const visita = await cli('Visita agendada')
		await criarInteresse({
			clienteId: visita.id,
			unidadeId: (await uni('102')).id,
			estado: 'VISITA_AGENDADA',
		})
		const escolheu = await cli('Escolheu')
		await criarInteresse({
			clienteId: escolheu.id,
			unidadeId: (await uni('103')).id,
			estado: 'UNIDADE_ESCOLHIDA',
		})
		const iniciada = await cli('Negociação iniciada')
		await criarNegociacao({
			clienteId: iniciada.id,
			unidadeId: (await uni('104')).id,
			corretorId: CORRETOR_ID,
			correspondenteId: CORRESPONDENTE_ID,
		})
		const financ = await cli('Financiamento')
		const nf = await criarNegociacao({
			clienteId: financ.id,
			unidadeId: (await uni('704')).id,
			corretorId: CORRETOR_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		await criarProcesso({ negociacaoId: nf.id, abertoPor: CORRESPONDENTE_ID, etapa: 'EM_ANALISE' })
		const pend = await cli('Pendência')
		const np = await criarNegociacao({
			clienteId: pend.id,
			unidadeId: (await uni('105')).id,
			corretorId: CORRETOR_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})
		await criarProcesso({ negociacaoId: np.id, abertoPor: CORRESPONDENTE_ID, etapa: 'INCONFORME' })
		const contrato = await cli('Contrato')
		await criarNegociacao({
			clienteId: contrato.id,
			unidadeId: (await uni('106')).id,
			corretorId: CORRETOR_ID,
			etapa: 'CONTRATO_ASSINADO',
		})
		const cancelou = await cli('Cancelou')
		await criarNegociacao({
			clienteId: cancelou.id,
			unidadeId: (await uni('107')).id,
			corretorId: CORRETOR_ID,
			etapa: 'CANCELADA',
		})
	}

	it('a etapa comercial é o passo mais avançado de cada cliente, reduzida aqui e não no front', async () => {
		await semearCaminho()

		const { clientes } = await ler()
		const etapa = Object.fromEntries(clientes.map(c => [c.nome, c.etapa]))

		expect(etapa).toEqual({
			'Sem nada': 'SEM_NEGOCIACAO',
			'Interesse recebido': 'INTERESSE_RECEBIDO',
			'Visita agendada': 'VISITA_AGENDADA',
			Escolheu: 'UNIDADE_ESCOLHIDA',
			'Negociação iniciada': 'NEGOCIACAO_INICIADA',
			Financiamento: 'FINANCIAMENTO',
			Pendência: 'INCONFORME',
			Contrato: 'CONTRATO_ASSINADO',
			Cancelou: 'SEM_NEGOCIACAO',
		})
	})

	/**
	 * Task 41: o entregue saía "Contrato assinado", e a B16 dizia "Imóvel entregue" no card e "Contrato
	 * assinado" no selo do cabeçalho. A aba continua a de contrato: todo entregue assinou.
	 */
	it('o imóvel entregue tem etapa própria, na aba de contrato assinado', async () => {
		await semearCaminho()
		const emp = await criarEmpreendimento({ nome: 'Parque das Flores' })
		const entregue = await criarCliente({ nome: 'Entregue', corretorId: CORRETOR_ID })
		await criarNegociacao({
			clienteId: entregue.id,
			unidadeId: (await criarUnidade(emp.id, { bloco: 'A', numero: '1' })).id,
			corretorId: CORRETOR_ID,
			etapa: 'IMOVEL_ENTREGUE',
		})

		const tela = await ler({ aba: 'CONTRATO_ASSINADO' })

		expect(tela.contagem.CONTRATO_ASSINADO).toBe(2)
		expect(Object.fromEntries(tela.clientes.map(c => [c.nome, c.etapa]))).toEqual({
			Contrato: 'CONTRATO_ASSINADO',
			Entregue: 'IMOVEL_ENTREGUE',
		})
	})

	it('as abas repartem a carteira sem sobra nem duplicata, e filtram a lista', async () => {
		await semearCaminho()

		const tela = await ler({ aba: 'FINANCIAMENTO' })

		expect(tela.contagem).toEqual({
			TODOS: 9,
			EM_NEGOCIACAO: 1,
			FINANCIAMENTO: 2,
			CONTRATO_ASSINADO: 1,
			SEM_NEGOCIACAO: 5,
		})
		expect(tela.clientes.map(c => c.nome).sort()).toEqual(['Financiamento', 'Pendência'])
	})

	it('a linha traz CPF mascarado, unidade por extenso, corretor e correspondente pelo nome', async () => {
		await semearCaminho()

		const { clientes } = await ler({ aba: 'EM_NEGOCIACAO' })

		expect(clientes[0]).toMatchObject({
			nome: 'Negociação iniciada',
			unidade: 'Reserva do Vale · T2 · 104',
			corretor: 'Corretor de Teste',
			correspondente: 'Correspondente de Teste',
		})
		expect(clientes[0]?.cpf).toMatch(/^•••\.\d{3}\.•••-••$/)
		expect(clientes[0]?.atualizadoEm).toBeInstanceOf(Date)
	})

	/** Task 92 (reunião de 08/10): o WhatsApp do cliente à vista na A03, para o contato rápido. */
	it('a linha traz o WhatsApp do cliente, ou nulo', async () => {
		await criarCliente({ nome: 'Com telefone', corretorId: CORRETOR_ID, telefone: '83999124477' })
		await criarCliente({ nome: 'Sem telefone', corretorId: CORRETOR_ID })

		const { clientes } = await ler()

		expect(
			clientes.map(c => [c.nome, c.whatsapp]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
		).toEqual([
			['Com telefone', '83999124477'],
			['Sem telefone', null],
		])
	})

	it('sem negociação, a unidade vem do interesse; sem nada, é nula', async () => {
		await semearCaminho()

		const { clientes } = await ler({ aba: 'SEM_NEGOCIACAO' })
		const unidade = Object.fromEntries(clientes.map(c => [c.nome, c.unidade]))

		expect(unidade['Interesse recebido']).toBe('Reserva do Vale · T2 · 101')
		expect(unidade['Sem nada']).toBeNull()
	})

	it('para o correspondente, só os clientes cuja negociação é dele, e a contagem sobre o recorte', async () => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const outro = await criarCorrespondente({ nome: 'Fernanda Melo' })
		const negociando = async (nome: string, correspondenteId: string | null, numero: string) => {
			const c = await criarCliente({ nome, corretorId: CORRETOR_ID })
			const u = await criarUnidade(emp.id, { bloco: 'T2', numero })
			const n = await criarNegociacao({
				clienteId: c.id,
				unidadeId: u.id,
				corretorId: CORRETOR_ID,
				correspondenteId,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			})
			await criarProcesso({ negociacaoId: n.id, abertoPor: CORRETOR_ID, etapa: 'EM_ANALISE' })
		}
		await negociando('Meu', CORRESPONDENTE_ID, '701')
		await negociando('Dela', outro.id, '702')
		await negociando('Sem dono', null, '703')
		await criarCliente({ nome: 'Sem negociação', corretorId: CORRETOR_ID })

		const dele = await ler({}, correspondente)
		const todos = await ler()

		expect(dele.clientes.map(c => c.nome)).toEqual(['Meu'])
		expect(dele.contagem).toEqual({
			TODOS: 1,
			EM_NEGOCIACAO: 0,
			FINANCIAMENTO: 1,
			CONTRATO_ASSINADO: 0,
			SEM_NEGOCIACAO: 0,
		})
		expect(todos.contagem.TODOS).toBe(4)
	}, 60_000)

	/** A linha leva o correspondente ao processo (C02): a A04 é do Gerente, não dele. */
	it('a linha traz o processo em aberto do cliente; sem processo, nulo', async () => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const comProcesso = await criarCliente({ nome: 'Com processo', corretorId: CORRETOR_ID })
		const semProcesso = await criarCliente({ nome: 'Sem processo', corretorId: CORRETOR_ID })
		const negociar = async (clienteId: string, numero: string) =>
			criarNegociacao({
				clienteId,
				unidadeId: (await criarUnidade(emp.id, { bloco: 'T2', numero })).id,
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			})
		const n = await negociar(comProcesso.id, '701')
		await negociar(semProcesso.id, '702')
		const processo = await criarProcesso({ negociacaoId: n.id, abertoPor: CORRETOR_ID, etapa: 'EM_ANALISE' })

		const { clientes } = await ler({}, correspondente)

		expect(clientes.find(c => c.nome === 'Com processo')?.processoId).toBe(processo.id)
		expect(clientes.find(c => c.nome === 'Sem processo')?.processoId).toBeNull()
	}, 60_000)

	/**
	 * Task 72: a etiqueta do crédito (task 65). O cliente em financiamento cujo processo espera a análise de
	 * crédito, ou cujo crédito não foi aprovado, dizia só "Financiamento"; a linha passa a dizer qual dos
	 * dois, e o Gerente filtra por eles — a fila de quem espera a análise dele.
	 */
	describe('o crédito na carteira (task 72)', () => {
		/** Um cliente em financiamento com os processos na ordem dada (o último é o mais novo). */
		async function emFinanciamento(nome: string, etapas: string[], numero: string) {
			const emp = await criarEmpreendimento({ nome: `Emp ${numero}` })
			const c = await criarCliente({ nome, corretorId: CORRETOR_ID })
			const n = await criarNegociacao({
				clienteId: c.id,
				unidadeId: (await criarUnidade(emp.id, { bloco: 'T1', numero })).id,
				corretorId: CORRETOR_ID,
				correspondenteId: CORRESPONDENTE_ID,
				etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			})
			let criadoEm = new Date(Date.now() - 10 * 60_000)
			for (const etapa of etapas) {
				criadoEm = new Date(criadoEm.getTime() + 60_000)
				const encerrado = ['CREDITO_NAO_APROVADO', 'CANCELADO', 'CONFORME'].includes(etapa)
				await criarProcesso({
					negociacaoId: n.id,
					abertoPor: CORRESPONDENTE_ID,
					etapa: etapa as 'DOCUMENTOS_RECEBIDOS',
					criadoEm,
					encerradoEm: encerrado ? criadoEm : null,
				})
			}
			return c
		}

		async function semearCredito() {
			await emFinanciamento('Esperando análise', ['DOCUMENTOS_RECEBIDOS'], '1')
			await emFinanciamento('Recusado', ['CREDITO_NAO_APROVADO'], '2')
			await emFinanciamento('Aprovado', ['ANALISE_CREDITO'], '3')
			await emFinanciamento('Na Caixa', ['EM_ANALISE'], '4')
			// o crédito recusado e um processo novo: vale o novo, que espera a análise de novo
			await emFinanciamento('Recomeçou', ['CREDITO_NAO_APROVADO', 'DOCUMENTOS_RECEBIDOS'], '5')
			// recusado, recomeçou e o novo foi cancelado: volta a valer o recusado, como na A05
			await emFinanciamento('Recusado e cancelou o novo', ['CREDITO_NAO_APROVADO', 'CANCELADO'], '6')
			await criarCliente({ nome: 'Sem negociação', corretorId: CORRETOR_ID })
		}

		it('a linha em financiamento diz o crédito: esperando a análise ou não aprovado; o resto, nulo', async () => {
			await semearCredito()

			const { clientes } = await ler()
			const linha = Object.fromEntries(clientes.map(c => [c.nome, [c.etapa, c.credito]]))

			expect(linha).toEqual({
				'Esperando análise': ['FINANCIAMENTO', 'AGUARDANDO_ANALISE'],
				Recusado: ['FINANCIAMENTO', 'NAO_APROVADO'],
				Aprovado: ['FINANCIAMENTO', null],
				'Na Caixa': ['FINANCIAMENTO', null],
				Recomeçou: ['FINANCIAMENTO', 'AGUARDANDO_ANALISE'],
				'Recusado e cancelou o novo': ['FINANCIAMENTO', 'NAO_APROVADO'],
				'Sem negociação': ['SEM_NEGOCIACAO', null],
			})
		}, 60_000)

		it('o filtro do crédito recorta a lista e a contagem das abas', async () => {
			await semearCredito()

			const esperando = await ler({ credito: 'AGUARDANDO_ANALISE' })
			expect(esperando.clientes.map(c => c.nome).sort()).toEqual(['Esperando análise', 'Recomeçou'])
			expect(esperando.contagem).toEqual({
				TODOS: 2,
				EM_NEGOCIACAO: 0,
				FINANCIAMENTO: 2,
				CONTRATO_ASSINADO: 0,
				SEM_NEGOCIACAO: 0,
			})

			const recusados = await ler({ credito: 'NAO_APROVADO' }, correspondente)
			expect(recusados.clientes.map(c => c.nome).sort()).toEqual(['Recusado', 'Recusado e cancelou o novo'])
			expect(recusados.contagem.TODOS).toBe(2)
		}, 60_000)

		/**
		 * Review da #192: o processo que conta desempata pelo id. Dois que contam criados no mesmo instante
		 * ficavam a critério do Postgres, e a carteira e a A05 (`NEGOCIACOES`) podiam escolher cada uma o seu.
		 * Os dois clientes têm os processos gravados em ordens opostas: sem o desempate, um deles erra.
		 */
		it('dois processos que contam no mesmo instante: vale o de maior id, na ordem que for gravado', async () => {
			const MENOR = '00000000-0000-4000-8000-000000000001'
			const MAIOR = 'ffffffff-ffff-4fff-bfff-fffffffffff1'
			const criadoEm = new Date(Date.now() - 60_000)
			async function empatado(nome: string, numero: string, processos: [string, string][]) {
				const emp = await criarEmpreendimento({ nome: `Emp ${numero}` })
				const c = await criarCliente({ nome, corretorId: CORRETOR_ID })
				const n = await criarNegociacao({
					clienteId: c.id,
					unidadeId: (await criarUnidade(emp.id, { bloco: 'T1', numero })).id,
					corretorId: CORRETOR_ID,
					correspondenteId: CORRESPONDENTE_ID,
					etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
				})
				for (const [id, etapa] of processos)
					await criarProcesso({
						id,
						negociacaoId: n.id,
						abertoPor: CORRESPONDENTE_ID,
						etapa: etapa as 'DOCUMENTOS_RECEBIDOS',
						criadoEm,
						encerradoEm: etapa === 'CREDITO_NAO_APROVADO' ? criadoEm : null,
					})
			}
			// o de maior id gravado antes, e depois
			await empatado('Maior primeiro', '1', [
				[MAIOR, 'CREDITO_NAO_APROVADO'],
				[MENOR, 'DOCUMENTOS_RECEBIDOS'],
			])
			await empatado('Maior depois', '2', [
				[`${MENOR.slice(0, -1)}2`, 'CREDITO_NAO_APROVADO'],
				[`${MAIOR.slice(0, -1)}2`, 'DOCUMENTOS_RECEBIDOS'],
			])

			const { clientes } = await ler()
			const credito = Object.fromEntries(clientes.map(c => [c.nome, c.credito]))
			expect(credito).toEqual({ 'Maior primeiro': 'NAO_APROVADO', 'Maior depois': 'AGUARDANDO_ANALISE' })
		}, 60_000)

		it('um valor de crédito que esta API não conhece é ignorado, e não recusado', async () => {
			await semearCredito()

			const tela = await ler({ credito: 'CREDITO_DO_FUTURO' })
			expect(tela.contagem.TODOS).toBe(7)
			expect(tela.recorte).toEqual({ credito: null })
			expect((await ler({ credito: 'NAO_APROVADO' })).recorte).toEqual({ credito: 'NAO_APROVADO' })
		}, 60_000)
	})

	/** Task 20: o seletor "Todos os corretores" e a busca da A03 voltam, no servidor. */
	describe('o filtro de corretor e a busca', () => {
		async function doisCorretores() {
			const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
			await criarCliente({ nome: 'Thiago Souza', cpf: '52998224725', corretorId: CORRETOR_ID })
			await criarCliente({ nome: 'Ana Lima', corretorId: CORRETOR_ID })
			const doOutro = await criarCliente({ nome: 'Thiago Mendes', corretorId: OUTRO_CORRETOR })
			await criarNegociacao({
				clienteId: doOutro.id,
				unidadeId: (await criarUnidade(emp.id, { bloco: 'T1', numero: '11' })).id,
				corretorId: OUTRO_CORRETOR,
				correspondenteId: CORRESPONDENTE_ID,
			})
		}

		it('o corretor recorta lista e contagem; as opções são os corretores da carteira', async () => {
			await doisCorretores()

			const tudo = await ler()
			expect(tudo.corretores).toEqual([
				{ id: CORRETOR_ID, nome: 'Corretor de Teste' },
				{ id: OUTRO_CORRETOR, nome: 'Outro Corretor' },
			])
			const doOutro = await ler({ corretorId: OUTRO_CORRETOR })
			expect(doOutro.clientes.map(c => c.nome)).toEqual(['Thiago Mendes'])
			expect(doOutro.contagem.TODOS).toBe(1)
			expect(doOutro.contagem.EM_NEGOCIACAO).toBe(1)
			expect(doOutro.corretores).toHaveLength(2)
		})

		it('a busca acha pelo nome e pelos dígitos do CPF, e não mexe na contagem', async () => {
			await doisCorretores()

			const thiagos = await ler({ busca: 'thiago' })
			expect(thiagos.clientes.map(c => c.nome).sort()).toEqual(['Thiago Mendes', 'Thiago Souza'])
			expect(thiagos.contagem.TODOS).toBe(3)
			expect((await ler({ busca: '529.982' })).clientes.map(c => c.nome)).toEqual(['Thiago Souza'])
			expect((await ler({ busca: 'thiago', corretorId: CORRETOR_ID })).clientes.map(c => c.nome)).toEqual([
				'Thiago Souza',
			])
			expect((await ler({ busca: '%' })).clientes).toHaveLength(0)
		})

		it('o correspondente vê só os corretores do recorte dele', async () => {
			await doisCorretores()

			const dele = await ler({}, correspondente)
			expect(dele.corretores).toEqual([{ id: OUTRO_CORRETOR, nome: 'Outro Corretor' }])
		})

		it('corretor que não é uuid é recusado', async () => {
			const erro = await ler({ corretorId: 'ana' }).catch((e: unknown) => e)
			expect(erro).toBeInstanceOf(ZodError)
		})
	})

	/** Task 93 (reunião de 08/10): sem unidade, o cliente continua na lista, com o empreendimento e a preferência. */
	it('o cliente sem unidade aparece com o empreendimento e a preferência de andar', async () => {
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		const comInteresse = await criarCliente({ nome: 'Só interesse', corretorId: CORRETOR_ID })
		await criarInteresse({
			clienteId: comInteresse.id,
			unidadeId: null,
			empreendimentoId: emp.id,
			preferenciaAndar: 'TERREO',
			estado: 'RECEBIDO',
		})
		const negociando = await criarCliente({ nome: 'Negociando', corretorId: CORRETOR_ID })
		await criarNegociacao({
			clienteId: negociando.id,
			unidadeId: null,
			empreendimentoId: emp.id,
			preferenciaAndar: 'INTERMEDIARIO',
			corretorId: CORRETOR_ID,
		})

		const { clientes } = await ler()

		expect(clientes.find(c => c.nome === 'Só interesse')?.unidade).toBe('Reserva do Vale · Térreo')
		expect(clientes.find(c => c.nome === 'Negociando')?.unidade).toBe('Reserva do Vale · Andar intermediário')
	})
})
