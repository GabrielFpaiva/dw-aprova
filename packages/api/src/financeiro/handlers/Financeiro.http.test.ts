import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { Financeiro } from '@financeiro/entities'
import { FinanceiroRepository, MockFinanceiroRepository } from '@financeiro/repositories'
import {
	EncerrarFinanceiro,
	ObterFinanceiro,
	RegistrarNotaEmitida,
	RegistrarPagamento,
	RegistrarPagamentoDaPrefeitura,
} from '@financeiro/usecases'
import { NegociacaoRepository } from '@negociacao/repositories'
import { type AuthenticatedUser, Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { truncar } from '@test/support'
import { comoCorretor, comoGerente, montarCenario } from '@test/support/conducao'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

// Handler e Router reais; os repositórios são Mock e a identidade já autenticada vem do teste.
describe('financeiro · HTTP', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>
	let app: Hono<HonoEnv>
	let usuario: AuthenticatedUser

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
		const financeiros = new MockFinanceiroRepository()
		await financeiros.salvar(
			Financeiro.abrir({ negociacaoId: c.negociacaoId, processoId: crypto.randomUUID() }),
		)
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		container.registerInstance(NegociacaoRepository as any, c.negociacoes)
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		container.registerInstance(FinanceiroRepository as any, financeiros)
		container.register(ObterFinanceiro, ObterFinanceiro)
		container.register(RegistrarPagamentoDaPrefeitura, RegistrarPagamentoDaPrefeitura)
		container.register(RegistrarNotaEmitida, RegistrarNotaEmitida)
		container.register(RegistrarPagamento, RegistrarPagamento)
		container.register(EncerrarFinanceiro, EncerrarFinanceiro)
		app = new Hono<HonoEnv>()
		usuario = comoGerente.usuario as AuthenticatedUser
		app.use('*', async (ctx, next) => {
			ctx.set('usuario', usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	afterEach(() => {
		container.clearInstances()
	})

	const pedir = async (caminho: string, corpo?: object, id = c.negociacaoId) => {
		const resposta = await app.request(`/negociacoes/${id}/financeiro${caminho}`, {
			method: corpo ? 'POST' : 'GET',
			headers: { 'Content-Type': 'application/json' },
			...(corpo ? { body: JSON.stringify(corpo) } : {}),
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	it('o caminho inteiro, pelas rotas', async () => {
		expect((await pedir('')).body).toMatchObject({ etapa: 'AGUARDANDO_PREFEITURA' })
		expect((await pedir('/prefeitura', { pagoEm: '2026-09-20' })).body).toMatchObject({
			etapa: 'PREFEITURA_PAGOU',
		})
		expect(
			(await pedir('/nota', { numero: '457', emitidaEm: '2026-09-25', valor: '4500' })).body,
		).toMatchObject({ etapa: 'NOTA_EMITIDA', nota: { numero: '457', valor: '4500.00' } })
		expect(
			(await pedir('/pagamento', { pagoEm: '2026-09-28', valor: '4500', forma: 'PIX' })).body,
		).toMatchObject({ etapa: 'PAGAMENTO_EFETUADO' })
		expect((await pedir('/encerramento', {})).body).toMatchObject({ etapa: 'ENCERRADO' })
	})

	it('404, 409, 400 e 403 como a tela espera', async () => {
		expect(await pedir('', undefined, crypto.randomUUID())).toEqual({
			status: 404,
			body: { error: 'FINANCEIRO_NAO_ENCONTRADO' },
		})
		expect(await pedir('/encerramento', {})).toEqual({
			status: 409,
			body: { error: 'TRANSICAO_DE_FINANCEIRO_INVALIDA' },
		})
		expect((await pedir('/prefeitura', { pagoEm: '2999-01-01' })).status).toBe(400)
		expect((await pedir('/prefeitura', { pagoEm: 'ontem' })).status).toBe(400)

		usuario = comoCorretor.usuario as AuthenticatedUser
		expect((await pedir('')).status).toBe(200)
		expect((await pedir('/prefeitura', { pagoEm: '2026-09-20' })).status).toBe(403)

		usuario = { id: crypto.randomUUID(), email: 'f@dw.com', papel: Papel.FINANCEIRO }
		expect((await pedir('/prefeitura', { pagoEm: '2026-09-20' })).status).toBe(200)
	})

	it('409 NEGOCIACAO_ENCERRADA na negociação cancelada', async () => {
		const n = await c.negociacoes.findById(c.negociacaoId)
		n?.cancelar('desistiu', 30)
		if (n) await c.negociacoes.save(n)

		expect(await pedir('/prefeitura', { pagoEm: '2026-09-20' })).toEqual({
			status: 409,
			body: { error: 'NEGOCIACAO_ENCERRADA' },
		})
	})
})
