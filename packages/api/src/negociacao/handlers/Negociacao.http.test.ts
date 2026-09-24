import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { EtapaNegociacao } from '@negociacao/enums'
import { AvancarEtapa } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import { correspondente, corretor, prepararFinanciamento } from '@test/support/financiamento'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { INSTANCE_REGISTRY } from '../registry'
import { rotasInternas } from './index'

// Handlers e Router reais; só a identidade já autenticada vem do teste.
describe('negociacao · HTTP', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	let app: Hono<HonoEnv>
	let usuario: AuthenticatedUser
	beforeEach(async () => {
		env = await prepararFinanciamento('mock')
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		for (const entry of INSTANCE_REGISTRY.mock)
			container.registerInstance(entry.token as any, env.bed.resolve(entry.token))
		app = new Hono<HonoEnv>()
		usuario = corretor.usuario
		app.use('*', async (c, next) => {
			c.set('usuario', usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})
	afterEach(async () => {
		await env.bed.destroy()
		registerAll(container, INSTANCE_REGISTRY.mock)
		container.clearInstances()
	})
	const avancar = async () => {
		const response = await app.request(`/negociacoes/${env.n.id.value}/etapa`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({}),
		})
		return { status: response.status, body: await response.json() }
	}

	/** Decisão 14 do plano da 1D: o financiamento começa pela sinalização, não pelo passo comercial. */
	it('o passo comercial para o financiamento é 409 com código próprio; a entrega continua', async () => {
		usuario = { ...corretor.usuario, id: crypto.randomUUID() }
		expect((await avancar()).status).toBe(404)

		usuario = corretor.usuario
		expect(await avancar()).toEqual({ status: 409, body: { error: 'FINANCIAMENTO_SO_PELA_SINALIZACAO' } })

		const pelaEntradaInterna = env.bed.resolve<AvancarEtapa>(AvancarEtapa)
		await pelaEntradaInterna.peloFinanciamento(
			env.n.id.value,
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			correspondente,
		)
		await pelaEntradaInterna.peloFinanciamento(
			env.n.id.value,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)

		expect(await avancar()).toEqual({ status: 200, body: { etapa: 'IMOVEL_ENTREGUE' } })
	})
})
