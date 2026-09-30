import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { jornada } from '@shared/db/drizzle/schema'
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
		// Lead ainda em atendimento (não só o novo): já está na B02, não é "cliente novo".
		for (const estado of ['CONTATO_REALIZADO', 'EM_AVALIACAO'] as const) {
			const comLead = await criarCliente({ corretorId: CORRETOR_ID, nome: `Lead ${estado}` })
			await criarLead({ clienteId: comLead.id, estado })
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
			})
		}

		const { fila } = await ler()

		expect(fila.map(i => i.tipo)).toContain('DOCUMENTO_DEVOLVIDO')
	})
})
