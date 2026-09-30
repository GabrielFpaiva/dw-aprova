import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { AnotacaoRepository, MockAnotacaoRepository } from '@anotacao/repositories'
import { AnotarEtapa } from '@anotacao/usecases'
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { truncar } from '@test/support'
import { comoCorrespondente, comoCorretor, comoGerente, montarCenario } from '@test/support/conducao'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

// Handler e Router reais; os repositórios são Mock e a identidade já autenticada vem do teste.
describe('anotacao · HTTP', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>
	let app: Hono<HonoEnv>
	let usuario: AuthenticatedUser

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		container.registerInstance(NegociacaoRepository as any, c.negociacoes)
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		container.registerInstance(AnotacaoRepository as any, new MockAnotacaoRepository())
		container.register(AnotarEtapa, AnotarEtapa)
		app = new Hono<HonoEnv>()
		usuario = comoCorretor.usuario as AuthenticatedUser
		app.use('*', async (ctx, next) => {
			ctx.set('usuario', usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	afterEach(() => {
		container.clearInstances()
	})

	const anotar = async (texto: string, id = c.negociacaoId) => {
		const resposta = await app.request(`/negociacoes/${id}/anotacoes`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ texto }),
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	it('201 para o corretor e para o correspondente da negociação', async () => {
		expect((await anotar('Cliente vai ao cartório')).status).toBe(201)
		usuario = comoCorrespondente.usuario as AuthenticatedUser
		expect((await anotar('Banco pediu certidão')).status).toBe(201)
	})

	it('404 fora do alcance, 403 para o Gerente, e a entrada fora da regra não passa', async () => {
		expect((await anotar('Texto', crypto.randomUUID())).body).toEqual({ error: 'NEGOCIACAO_NAO_ENCONTRADA' })
		expect((await anotar('a')).status).toBeGreaterThanOrEqual(400)
		expect((await anotar('a'.repeat(141))).status).toBeGreaterThanOrEqual(400)
		usuario = comoGerente.usuario as AuthenticatedUser
		expect((await anotar('Pelo Gerente')).status).toBe(403)
	})

	it('409 NEGOCIACAO_ENCERRADA na negociação cancelada', async () => {
		const n = await c.negociacoes.findById(c.negociacaoId)
		n?.cancelar('desistiu', 30)
		if (n) await c.negociacoes.save(n)

		expect(await anotar('Depois do fim')).toEqual({ status: 409, body: { error: 'NEGOCIACAO_ENCERRADA' } })
	})
})
