import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { diaNoNegocio, somarDias } from '@followup/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { documentoPersonalizado, followUp, jornada } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarDocumento,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarNegociacao,
	criarProcesso,
	criarUnidade,
	criarVisita,
	diasAtras,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ZodError } from 'zod'
import { VisaoGeralCorretor } from './VisaoGeralCorretor'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

describe('hub · B01 visão geral do corretor', () => {
	let bed: TestBed
	let unidadeId: string
	const ler = (ctx = corretor, input = {}) =>
		bed.resolve<VisaoGeralCorretor>(VisaoGeralCorretor).execute(input, ctx)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const emp = await criarEmpreendimento({ nome: 'Reserva do Vale' })
		unidadeId = (await criarUnidade(emp.id, { bloco: 'T2', numero: '704' })).id
	})

	afterAll(() => bed.destroy())

	it('só o corretor lê', async () => {
		for (const ctx of [
			gerente,
			{ usuario: { id: CORRESPONDENTE_ID, email: 'c@dw.com', papel: Papel.CORRESPONDENTE } },
		]) {
			const { error } = await tryCatchAsync(() => ler(ctx))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('conta os clientes da carteira, e os que entraram nos últimos 30 dias', async () => {
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana', createdAt: diasAtras(2) })
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia', createdAt: diasAtras(90) })
		await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })

		const { clientes } = await ler()

		expect(clientes.total).toBe(2)
		expect(clientes.novosNoPeriodo).toBe(1)
	})

	/** Task 20: o seletor de período da B01 ("Últimos 30 dias") troca a janela dos novos. */
	it('o período escolhido troca a janela dos que entraram, não o total', async () => {
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana', createdAt: diasAtras(2) })
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Cida', createdAt: diasAtras(20) })
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia', createdAt: diasAtras(80) })

		expect((await ler(corretor, { dias: '7' })).clientes).toEqual({ total: 3, novosNoPeriodo: 1 })
		expect((await ler(corretor, { dias: '30' })).clientes).toEqual({ total: 3, novosNoPeriodo: 2 })
		expect((await ler(corretor, { dias: '90' })).clientes).toEqual({ total: 3, novosNoPeriodo: 3 })
		const { error } = await tryCatchAsync(() => ler(corretor, { dias: '15' }))
		expect(error).toBeInstanceOf(ZodError)
	})

	it('conta as negociações ativas e as que esperam a Caixa', async () => {
		const ana = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana' })
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia' })
		const comCaixa = await criarNegociacao({ clienteId: ana.id, unidadeId, corretorId: CORRETOR_ID })
		await criarProcesso({ negociacaoId: comCaixa.id, etapa: 'EM_ANALISE', abertoPor: CORRESPONDENTE_ID })
		await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (
				await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id, { numero: '302' })
			).id,
			corretorId: CORRETOR_ID,
		})
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		await criarNegociacao({
			clienteId: deOutro.id,
			unidadeId: (await criarUnidade((await criarEmpreendimento({ nome: 'Outro' })).id, { numero: '901' }))
				.id,
			corretorId: OUTRO_CORRETOR,
		})

		const { negociacoes } = await ler()

		expect(negociacoes.ativas).toBe(2)
		expect(negociacoes.aguardandoCaixa).toBe(1)
	})

	it('a fila junta interesse novo, documento devolvido e visita de amanhã, só da carteira', async () => {
		const ana = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos' })
		await criarInteresse({ clienteId: ana.id, unidadeId, corretorId: CORRETOR_ID, estado: 'RECEBIDO' })
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia Souza' })
		const negociacao = await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (
				await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id, { numero: '302' })
			).id,
			corretorId: CORRETOR_ID,
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'comprovante ilegível',
		})
		const interesseDaVisita = await criarInteresse({
			clienteId: bia.id,
			unidadeId,
			corretorId: CORRETOR_ID,
			estado: 'VISITA_AGENDADA',
		})
		await criarVisita({
			interesseId: interesseDaVisita.id,
			clienteId: bia.id,
			unidadeId,
			corretorId: CORRETOR_ID,
			inicioEm: new Date(Date.now() + 20 * 60 * 60 * 1000),
		})
		const deOutro = await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		await criarInteresse({ clienteId: deOutro.id, unidadeId, corretorId: OUTRO_CORRETOR, estado: 'RECEBIDO' })

		const { fila, precisaDeVoce } = await ler()

		expect(fila.map(i => i.tipo).sort()).toEqual(['DOCUMENTO_DEVOLVIDO', 'INTERESSE_NOVO', 'VISITA_AMANHA'])
		expect(fila.every(i => i.cliente !== 'De outro')).toBe(true)
		expect(precisaDeVoce.total).toBe(3)
	})

	/** Anexo B, item 4: o alerta dizia "Documento devolvido" sem dizer qual. */
	it('o documento devolvido diz qual documento e o motivo', async () => {
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia Rocha' })
		const negociacao = await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id)).id,
			corretorId: CORRETOR_ID,
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'comprovante ilegível',
		})

		const { fila } = await ler()

		expect(fila.find(i => i.tipo === 'DOCUMENTO_DEVOLVIDO')?.detalhe).toBe(
			'Comprovante de residência · comprovante ilegível',
		)
	})

	/**
	 * Task 89: o pedido de documento personalizado é tarefa do corretor até alguém anexar; o personalizado
	 * devolvido volta pela correção, com o nome que alguém deu a ele.
	 */
	it('o documento pedido entra na fila até ser anexado, e o devolvido diz o nome dele', async () => {
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia Rocha' })
		const negociacao = await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id)).id,
			corretorId: CORRETOR_ID,
		})
		const vaga = (nome: string) => ({
			id: randomUUID(),
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			nome,
			descricao: 'assinada pelo RH',
			criadoPor: CORRESPONDENTE_ID,
		})
		const pedida = vaga('Declaração do empregador')
		const anexada = vaga('Certidão de casamento')
		const devolvida = vaga('Comprovante de pensão')
		await db.insert(documentoPersonalizado).values([pedida, anexada, devolvida])
		const doc = (v: typeof pedida, situacao: 'AGUARDANDO_REVISAO' | 'DEVOLVIDO') =>
			criarDocumento({
				clienteId: bia.id,
				negociacaoId: negociacao.id,
				tipo: 'PERSONALIZADO',
				situacao,
				personalizadoId: v.id,
				nomePersonalizado: v.nome,
				descricaoPersonalizada: v.descricao,
				...(situacao === 'DEVOLVIDO' ? { motivoDevolucao: 'sem assinatura' } : {}),
			})
		await doc(anexada, 'AGUARDANDO_REVISAO')
		await doc(devolvida, 'DEVOLVIDO')

		const { fila } = await ler()

		expect(fila.filter(i => i.tipo === 'DOCUMENTO_PEDIDO').map(i => [i.detalhe, i.href])).toEqual([
			[
				'Documento pedido · Declaração do empregador · assinada pelo RH',
				`/dwhub/clientes/${bia.id}/documentos`,
			],
		])
		expect(fila.filter(i => i.tipo === 'DOCUMENTO_DEVOLVIDO').map(i => i.detalhe)).toEqual([
			'Comprovante de pensão · sem assinatura',
		])
	})

	/** Teste de 28/09: o cliente recém-criado sumia da visão geral, porque nada ainda esperava ação. */
	it('cliente novo da carteira, sem interesse nem negociação, entra na fila e leva ao cliente', async () => {
		const novo = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Cauet Nunes' })
		const comInteresse = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Com interesse' })
		await criarInteresse({
			clienteId: comInteresse.id,
			unidadeId,
			corretorId: CORRETOR_ID,
			estado: 'CONTATO_REALIZADO',
		})
		await criarCliente({ corretorId: OUTRO_CORRETOR, nome: 'De outro' })
		// Lead em atendimento com a jornada bloqueada: a B02 o libera, não é "cliente novo".
		for (const estado of ['CONTATO_REALIZADO', 'EM_AVALIACAO'] as const) {
			const comLead = await criarCliente({ corretorId: CORRETOR_ID, nome: `Lead ${estado}` })
			await criarLead({ clienteId: comLead.id, estado })
			await db
				.insert(jornada)
				.values({ id: randomUUID(), clienteId: comLead.id, estado: 'BLOQUEADO_CORRETOR' })
		}

		const { fila } = await ler()

		const novos = fila.filter(i => i.tipo === 'CLIENTE_NOVO')
		expect(novos.map(i => i.cliente)).toEqual(['Cauet Nunes'])
		expect(novos[0]?.href).toBe(`/dwhub/clientes/${novo.id}`)
	})

	/**
	 * Review da #183. Desde a task 60 todo cliente nasce com um lead `NOVO`, e o lead vivo não segura mais a
	 * negociação: as duas coisas coexistem. A fila contava com a exclusão mútua.
	 */
	describe('o lead de entrada (task 60)', () => {
		it('o cliente com negociação viva não fica na fila como lead sem contato, nem conta no vencendo', async () => {
			const comprando = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Já comprando' })
			await criarLead({
				clienteId: comprando.id,
				estado: 'NOVO',
				createdAt: diasAtras(10),
				telefone: '83999990000',
			})
			await criarNegociacao({ clienteId: comprando.id, unidadeId, corretorId: CORRETOR_ID })

			const { fila, precisaDeVoce } = await ler()

			expect(fila.filter(i => i.cliente === 'Já comprando')).toEqual([])
			expect(precisaDeVoce).toEqual({ total: 0, vencendoHoje: 0 })
		})

		it('o cliente cadastrado no Hub (ou vindo do app) com lead NOVO é o cliente novo, e não "desde a captura"', async () => {
			for (const origem of ['HUB', 'APP'] as const) {
				const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: `Do ${origem}`, origem })
				await criarLead({ clienteId: cliente.id, estado: 'NOVO', corretorOrigemId: CORRETOR_ID })
			}

			const { fila } = await ler()

			expect(fila.map(i => [i.cliente, i.tipo, i.detalhe]).sort()).toEqual([
				['Do APP', 'CLIENTE_NOVO', 'Cliente novo · registre o interesse ou abra a negociação'],
				['Do HUB', 'CLIENTE_NOVO', 'Cliente novo · registre o interesse ou abra a negociação'],
			])
		})

		it('o lead que veio da captura, já com cliente na carteira, é o lead sem contato desde a captura', async () => {
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Da captura' })
			await criarLead({
				clienteId: cliente.id,
				estado: 'CONTATO_PENDENTE',
				nome: 'Da captura',
				telefone: '83999990001',
				link: 'https://dwimoveisjp.com.br/quero?utm_source=instagram',
			})

			const { fila } = await ler()

			expect(fila.map(i => [i.tipo, i.detalhe, i.href])).toEqual([
				['LEAD_SEM_CONTATO', 'Lead sem contato desde a captura', '/dwhub/leads'],
			])
		})

		/**
		 * Re-review da #183. Sem jornada o lead em atendimento não tem "Liberar" na B02, e o `EM_AVALIACAO` nem
		 * "Registrar": fora da fila do dia também, o corretor perdia o cliente na B01 e na B02.
		 */
		it('o lead em atendimento sem jornada é o cliente novo, que leva ao cliente', async () => {
			const clientes = []
			for (const estado of ['CONTATO_REALIZADO', 'EM_AVALIACAO'] as const) {
				const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: `Hub ${estado}`, origem: 'HUB' })
				await criarLead({ clienteId: cliente.id, estado, corretorOrigemId: CORRETOR_ID })
				clientes.push(cliente)
			}

			const { fila, precisaDeVoce } = await ler()

			expect(fila.map(i => [i.cliente, i.tipo, i.href]).sort()).toEqual([
				['Hub CONTATO_REALIZADO', 'CLIENTE_NOVO', `/dwhub/clientes/${clientes[0]?.id}`],
				['Hub EM_AVALIACAO', 'CLIENTE_NOVO', `/dwhub/clientes/${clientes[1]?.id}`],
			])
			expect(precisaDeVoce.total).toBe(2)
		})

		it('cada cliente aparece uma vez só, e o que já negocia em nenhum dos dois', async () => {
			const daCaptura = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Da captura' })
			await criarLead({ clienteId: daCaptura.id, estado: 'NOVO', telefone: '83999990002' })
			const bloqueados = []
			for (const estado of ['NOVO', 'EM_AVALIACAO'] as const) {
				const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: `Bloqueado ${estado}` })
				await criarLead({ clienteId: cliente.id, estado })
				await db
					.insert(jornada)
					.values({ id: randomUUID(), clienteId: cliente.id, estado: 'BLOQUEADO_CORRETOR' })
				bloqueados.push(cliente)
			}
			const semJornada = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem jornada' })
			await criarLead({ clienteId: semJornada.id, estado: 'EM_AVALIACAO' })
			const emp = await criarEmpreendimento({ nome: 'Jardim do Sol' })
			for (const [numero, estado] of [
				['101', 'NOVO'],
				['102', 'EM_AVALIACAO'],
			] as const) {
				const comprando = await criarCliente({ corretorId: CORRETOR_ID, nome: `Comprando ${estado}` })
				await criarLead({ clienteId: comprando.id, estado, telefone: `83999990${numero}` })
				const unidade = await criarUnidade(emp.id, { bloco: 'A', numero })
				await criarNegociacao({ clienteId: comprando.id, unidadeId: unidade.id, corretorId: CORRETOR_ID })
			}

			const { fila } = await ler()
			const nomes = fila.map(i => i.cliente)

			expect(new Set(nomes).size).toBe(nomes.length)
			expect(
				fila
					.filter(i => i.tipo === 'LEAD_SEM_CONTATO' || i.tipo === 'CLIENTE_NOVO')
					.map(i => [i.cliente, i.tipo])
					.sort(),
			).toEqual([
				['Bloqueado NOVO', 'LEAD_SEM_CONTATO'],
				['Da captura', 'LEAD_SEM_CONTATO'],
				['Sem jornada', 'CLIENTE_NOVO'],
			])
		})

		it('o lead da jornada bloqueada (antes da task 58) leva à fila de leads, onde se libera', async () => {
			const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bloqueado' })
			await criarLead({ clienteId: cliente.id, estado: 'NOVO' })
			await db
				.insert(jornada)
				.values({ id: randomUUID(), clienteId: cliente.id, estado: 'BLOQUEADO_CORRETOR' })

			const { fila } = await ler()

			expect(fila.map(i => [i.tipo, i.detalhe, i.href])).toEqual([
				['LEAD_SEM_CONTATO', 'Lead sem contato · bloqueado na simulação', '/dwhub/leads'],
			])
		})
	})

	it('a fila mostra seis itens, o mais antigo primeiro, e o total conta todos', async () => {
		for (let i = 0; i < 8; i++) {
			const c = await criarCliente({ corretorId: CORRETOR_ID, nome: `Cliente ${i}` })
			await criarInteresse({
				clienteId: c.id,
				unidadeId,
				corretorId: CORRETOR_ID,
				estado: 'RECEBIDO',
				createdAt: diasAtras(i),
			})
		}

		const { fila, precisaDeVoce } = await ler()

		expect(fila).toHaveLength(6)
		expect(fila[0]?.cliente).toBe('Cliente 7')
		expect(precisaDeVoce.total).toBe(8)
	})

	it('a correção reanexada sai da fila', async () => {
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia Souza' })
		const negociacao = await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (
				await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id, { numero: '303' })
			).id,
			corretorId: CORRETOR_ID,
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'comprovante ilegível',
			createdAt: diasAtras(2),
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'AGUARDANDO_REVISAO',
			tentativa: 2,
		})

		const { fila } = await ler()

		expect(fila.map(i => i.tipo)).not.toContain('DOCUMENTO_DEVOLVIDO')
	})

	/**
	 * O onboarding pede quatro contracheques do mesmo tipo: os três que vieram depois do devolvido
	 * não são reenvio dele (pareamento um a um, só documento com negociação fecha).
	 */
	it('quatro contracheques do onboarding com o primeiro devolvido: a correção fica na fila', async () => {
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia Souza' })
		await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (
				await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id, { numero: '304' })
			).id,
			corretorId: CORRETOR_ID,
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: null,
			origem: 'APP',
			tipo: 'CONTRACHEQUE',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'contracheque ilegível',
			createdAt: diasAtras(2),
		})
		for (let i = 0; i < 3; i++) {
			await criarDocumento({
				clienteId: bia.id,
				negociacaoId: null,
				origem: 'APP',
				tipo: 'CONTRACHEQUE',
				situacao: 'AGUARDANDO_REVISAO',
				tentativa: i + 2,
				// da mesma leva, enviados antes da devolução: o envio do app depois dela é que a fecha (task 29, frente 4)
				createdAt: diasAtras(3),
			})
		}

		const { fila } = await ler()

		expect(fila.map(i => i.tipo)).toContain('DOCUMENTO_DEVOLVIDO')
	})

	/** Task 71: o follow-up mensal que venceu vira item da fila do dia, do corretor da decisão 4. */
	describe('o follow-up do dia', () => {
		const hoje = diaNoNegocio(new Date())
		const semearFollowUp = async (clienteCorretor: string, proximo: string) => {
			const c = await criarCliente({
				corretorId: clienteCorretor,
				nome: 'Jéssica Oliveira',
				createdAt: diasAtras(60),
			})
			const n = await criarNegociacao({
				clienteId: c.id,
				unidadeId,
				corretorId: clienteCorretor,
				etapa: 'CANCELADA',
				encerradaEm: diasAtras(40),
				motivoEncerramento: 'parcela',
				createdAt: diasAtras(50),
			})
			await db.insert(followUp).values({
				id: randomUUID(),
				clienteId: c.id,
				negociacaoId: n.id,
				motivo: 'DESISTENCIA_PELA_PARCELA',
				estado: 'ATIVO',
				proximoContatoEm: proximo,
				criadoEm: diasAtras(40),
			})
			return c
		}

		it('no dia, entra na fila e leva à lista; antes do dia, o cliente não é "cliente novo"', async () => {
			const noDia = await semearFollowUp(CORRETOR_ID, hoje)
			await semearFollowUp(CORRETOR_ID, somarDias(hoje, 3))

			const { fila, precisaDeVoce } = await ler()

			expect(fila.map(i => [i.tipo, i.clienteId, i.detalhe, i.href])).toEqual([
				[
					'FOLLOW_UP',
					noDia.id,
					'Follow-up · desistiu pela parcela · fale com o cliente',
					'/dwhub/follow-ups',
				],
			])
			expect(precisaDeVoce.total).toBe(1)
		})

		it('é do corretor de origem, fora da carteira dele; o responsável não o vê', async () => {
			const c = await semearFollowUp(CORRETOR_ID, hoje)
			await criarLead({ clienteId: c.id, corretorOrigemId: OUTRO_CORRETOR })

			expect((await ler()).fila.filter(i => i.tipo === 'FOLLOW_UP')).toHaveLength(0)
			const doOutro = await ler({ usuario: { ...corretor.usuario, id: OUTRO_CORRETOR } })
			expect(doOutro.fila.map(i => [i.tipo, i.clienteId])).toEqual([['FOLLOW_UP', c.id]])
		})

		/** Task 118, passo 3 (C-5): a gerente no modo corretor tem a própria fila do dia, com o follow-up dela. */
		it('a gerente no modo corretor vê na fila o follow-up do cliente dela', async () => {
			const c = await semearFollowUp(ADMIN_ID, hoje)
			const noModo = { usuario: { ...gerente.usuario, papel: Papel.CORRETOR, papelReal: Papel.GERENTE } }

			expect((await ler(noModo)).fila.map(i => [i.tipo, i.clienteId])).toEqual([['FOLLOW_UP', c.id]])
			expect((await ler()).fila.filter(i => i.tipo === 'FOLLOW_UP')).toHaveLength(0)
		})

		it('o cliente que voltou a negociar sai da fila do follow-up', async () => {
			const c = await semearFollowUp(CORRETOR_ID, hoje)
			await criarNegociacao({ clienteId: c.id, unidadeId, corretorId: CORRETOR_ID })

			expect((await ler()).fila.filter(i => i.tipo === 'FOLLOW_UP')).toHaveLength(0)
		})
	})
})
