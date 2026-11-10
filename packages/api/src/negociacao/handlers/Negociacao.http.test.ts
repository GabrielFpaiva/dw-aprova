import 'reflect-metadata'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { Unidade } from '@estoque/entities'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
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

/**
 * Review do Codex na #151: `CREDITO_NAO_LIBERADO` não estava no mapa do `POST /negociacoes`, e a B07
 * velha (ou quem chama direto) com o crédito pendente recebia 500. Router e usecase
 * reais, repositórios Mock.
 */
describe('negociacao · POST /negociacoes com o crédito não liberado', () => {
	let app: Hono<HonoEnv>
	let interesseId: string

	// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
	const resolver = <T>(token: unknown) => container.resolve(token as any) as T

	beforeAll(async () => {
		for (const registry of [
			INSTANCE_REGISTRY,
			CLIENTE_REGISTRY,
			EQUIPE_REGISTRY,
			ESTOQUE_REGISTRY,
			INTERESSE_REGISTRY,
			JORNADA_REGISTRY,
			LEAD_REGISTRY,
		])
			registerAll(container, registry.mock)

		const cliente = Cliente.create({ cpf: '52998224725', corretorId: corretor.usuario.id, origem: 'HUB' })
		await resolver<ClienteRepository>(ClienteRepository).save(cliente)
		const unidade = Unidade.criar({
			empreendimentoId: crypto.randomUUID(),
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await resolver<UnidadeRepository>(UnidadeRepository).save(unidade)
		const interesse = Interesse.criar({
			clienteId: cliente.id.value,
			unidadeId: unidade.id.value,
			corretorId: corretor.usuario.id,
		})
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()
		await resolver<InteresseRepository>(InteresseRepository).save(interesse)
		interesseId = interesse.id.value
		// a jornada bloqueada pelo bureau (de antes da task 58); o lead vivo não trava mais (task 60)
		const jornada = Jornada.create({ clienteId: cliente.id.value })
		jornada.serasaBloqueou()
		await resolver<JornadaRepository>(JornadaRepository).save(jornada)

		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			c.set('usuario', corretor.usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	afterAll(() => {
		container.clearInstances()
	})

	it('responde 409 com o código, não 500', async () => {
		const resposta = await app.request('/negociacoes', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ interesseId }),
		})

		expect({ status: resposta.status, body: await resposta.json() }).toEqual({
			status: 409,
			body: { error: 'CREDITO_NAO_LIBERADO' },
		})
	})
})
