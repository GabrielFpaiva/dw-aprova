import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Relogio } from '@hub/objects'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarEvento,
	criarNegociacao,
	criarSolicitacao,
	criarUnidade,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import type { InjectionToken } from 'tsyringe-neo'
import { VisaoGeralAdmin } from './VisaoGeralAdmin'

/** Hub sem admin: o Dono vê, não opera (decisão 11). */
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('hub · A01 visão geral do administrador', () => {
	let bed: TestBed
	const ler = (ctx = dono) => bed.resolve<VisaoGeralAdmin>(VisaoGeralAdmin).execute({}, ctx)
	// Relogio é classe abstrata: o tsyringe aceita como token, o tipo do `register` não.
	const fixarAgora = (agora: Date) =>
		bed.container.register(Relogio as unknown as InjectionToken<Relogio>, {
			useValue: { agora: () => agora },
		})

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		fixarAgora(new Date())
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('só o Dono lê', async () => {
		expect(await erroDe(ler(corretor))).toMatchObject({ code: 'NAO_AUTORIZADO' })
	})

	it('conta as negociações vivas e as iniciadas na semana; encerrada não entra', async () => {
		const emp = await criarEmpreendimento({ nome: 'Vista Norte' })
		for (const [criada, etapa] of [
			[diasAtras(2), 'INICIADA'],
			[diasAtras(20), 'FINANCIAMENTO_EM_ANDAMENTO'],
			[diasAtras(1), 'CANCELADA'],
		] as const) {
			const c = await criarCliente()
			const u = await criarUnidade(emp.id)
			await criarNegociacao({
				clienteId: c.id,
				unidadeId: u.id,
				corretorId: CORRETOR_ID,
				etapa,
				createdAt: criada,
			})
		}

		const tela = await ler()

		expect(tela.negociacoesAtivas).toEqual({ total: 2, iniciadasNaSemana: 1 })
	})

	it('venda do mês é contrato assinado no mês, pela trilha de auditoria; o detalhe é o mês anterior', async () => {
		fixarAgora(new Date('2026-09-21T15:00:00-03:00'))
		await criarEvento({
			acao: 'avancar_etapa',
			dados: { de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO' },
			em: new Date('2026-09-03T10:00:00-03:00'),
		})
		await criarEvento({
			acao: 'avancar_etapa',
			dados: { de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO' },
			em: new Date('2026-09-20T10:00:00-03:00'),
		})
		await criarEvento({
			acao: 'avancar_etapa',
			dados: { de: 'INICIADA', para: 'FINANCIAMENTO_EM_ANDAMENTO' },
			em: new Date('2026-09-20T11:00:00-03:00'),
		})
		await criarEvento({
			acao: 'avancar_etapa',
			dados: { de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO' },
			em: new Date('2026-08-31T23:30:00-03:00'),
		})

		const tela = await ler()

		expect(tela.vendas).toEqual({ noMes: 2, noMesAnterior: 1 })
	})

	it('o mês é o civil de Fortaleza: 1º às 00:30 local ainda é o mês novo, mesmo sendo 03:30 UTC', async () => {
		fixarAgora(new Date('2026-09-21T15:00:00-03:00'))
		await criarEvento({
			acao: 'avancar_etapa',
			dados: { para: 'CONTRATO_ASSINADO' },
			em: new Date('2026-09-01T00:30:00-03:00'),
		})
		await criarEvento({
			acao: 'avancar_etapa',
			dados: { para: 'CONTRATO_ASSINADO' },
			em: new Date('2026-08-31T23:59:00-03:00'),
		})

		const tela = await ler()

		expect(tela.vendas).toEqual({ noMes: 1, noMesAnterior: 1 })
	})

	it('as decisões pendentes vêm prontas: tipo, cliente, de onde para onde, motivo, quem pediu, desde quando — a mais antiga primeiro', async () => {
		const emp = await criarEmpreendimento({ nome: 'Vista Norte' })
		const atual = await criarUnidade(emp.id, { bloco: 'T1', numero: '302' })
		const nova = await criarUnidade(emp.id, { bloco: 'T1', numero: '610' })
		const outra = await criarUnidade(emp.id, { bloco: 'T2', numero: '411' })
		const carlos = await criarCliente({ nome: 'Carlos Henrique Lima' })
		const priscila = await criarCliente({ nome: 'Priscila Andrade' })
		const n1 = await criarNegociacao({ clienteId: carlos.id, unidadeId: atual.id, corretorId: CORRETOR_ID })
		const n2 = await criarNegociacao({ clienteId: priscila.id, unidadeId: outra.id, corretorId: CORRETOR_ID })
		await criarSolicitacao({
			negociacaoId: n1.id,
			solicitanteId: CORRETOR_ID,
			tipo: 'TROCA_DE_UNIDADE',
			unidadeNovaId: nova.id,
			motivo: 'andar mais alto',
			createdAt: diasAtras(0.1),
		})
		await criarSolicitacao({
			negociacaoId: n2.id,
			solicitanteId: CORRETOR_ID,
			tipo: 'CANCELAMENTO',
			motivo: 'perdeu a renda',
			createdAt: diasAtras(1),
		})
		await criarSolicitacao({
			negociacaoId: n2.id,
			solicitanteId: CORRETOR_ID,
			tipo: 'CANCELAMENTO',
			estado: 'RECUSADA',
			createdAt: diasAtras(3),
		})

		const { decisoes } = await ler()

		expect(decisoes).toHaveLength(2)
		expect(decisoes[0]).toMatchObject({
			tipo: 'CANCELAMENTO',
			cliente: 'Priscila Andrade',
			unidadeAtual: 'Vista Norte · T2 · 411',
			unidadeNova: null,
			motivo: 'perdeu a renda',
			solicitante: 'Corretor de Teste',
		})
		expect(decisoes[1]).toMatchObject({
			tipo: 'TROCA_DE_UNIDADE',
			cliente: 'Carlos Henrique Lima',
			unidadeAtual: 'Vista Norte · T1 · 302',
			unidadeNova: 'Vista Norte · T1 · 610',
		})
		expect(decisoes[0]?.criadaEm).toBeInstanceOf(Date)
	})

	it('liberação de acesso não é decisão do painel: a fila é só troca e cancelamento', async () => {
		const emp = await criarEmpreendimento()
		const c = await criarCliente()
		const u = await criarUnidade(emp.id)
		const n = await criarNegociacao({ clienteId: c.id, unidadeId: u.id, corretorId: CORRETOR_ID })
		await criarSolicitacao({ negociacaoId: n.id, solicitanteId: CORRETOR_ID, tipo: 'LIBERACAO_DE_ACESSO' })

		expect((await ler()).decisoes).toHaveLength(0)
	})
})
