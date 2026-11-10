import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarLead,
	criarLeadDaCaptura,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
import { INSTANCE_REGISTRY as TITULAR_REGISTRY } from '@titular/registry'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}

const CPF = '52998224725'

/** A rota do vínculo do lead da captura ao cliente (task 75), com o Router e os usecases reais. */
describe('lead · vínculo ao cliente (rota)', () => {
	let app: Hono<HonoEnv>
	let usuarioAtual: AuthenticatedUser | undefined

	beforeAll(() => {
		for (const registry of [
			CLIENTE_REGISTRY,
			EQUIPE_REGISTRY,
			JORNADA_REGISTRY,
			LEAD_REGISTRY,
			CREDITO_REGISTRY,
			NEGOCIACAO_REGISTRY,
			TITULAR_REGISTRY,
		])
			registerAll(container, registry.integration)
		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			if (usuarioAtual) c.set('usuario', usuarioAtual)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		container.clearInstances()
		await truncar(TABELAS)
	})

	const post = async (quem: AuthenticatedUser, caminho: string, corpo: unknown = {}) => {
		usuarioAtual = quem
		const resposta = await app.request(caminho, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(corpo),
		})
		return { status: resposta.status, body: (await resposta.json()) as Record<string, unknown> }
	}

	it('o Gerente vincula pelo CPF (200); o segundo vínculo do mesmo lead é 409', async () => {
		const lead = await criarLeadDaCaptura()

		const vinculado = await post(gerente, `/leads/${lead.id}/vinculo`, { cpf: '529.982.247-25' })
		expect(vinculado.status).toBe(200)
		expect(vinculado.body).toMatchObject({ leadId: lead.id, clienteNovo: true, fundido: false })

		expect(await post(gerente, `/leads/${lead.id}/vinculo`, { cpf: CPF })).toEqual({
			status: 409,
			body: { error: 'LEAD_JA_VINCULADO' },
		})
	})

	it('mapeia as recusas: 400 sem CPF nem cliente, 404 e 409', async () => {
		const lead = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })
		expect((await post(gerente, `/leads/${lead.id}/vinculo`, {})).status).toBe(400)
		expect((await post(gerente, `/leads/${lead.id}/vinculo`, { cpf: '11111111111' })).status).toBe(400)
		const deOutroCorretor = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })
		expect(await post(corretor, `/leads/${deOutroCorretor.id}/vinculo`, { cpf: CPF })).toEqual({
			status: 404,
			body: { error: 'LEAD_NAO_ENCONTRADO' },
		})
		expect(
			await post(gerente, `/leads/${lead.id}/vinculo`, { clienteId: '0e7c9b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d' }),
		).toEqual({ status: 404, body: { error: 'CLIENTE_NAO_ENCONTRADO' } })
		expect(await post(gerente, '/leads/0e7c9b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d/vinculo', { cpf: CPF })).toEqual({
			status: 404,
			body: { error: 'LEAD_NAO_ENCONTRADO' },
		})

		const deOutro = await criarCliente({ cpf: CPF, corretorId: OUTRO_CORRETOR })
		expect(await post(gerente, `/leads/${lead.id}/vinculo`, { clienteId: deOutro.id })).toEqual({
			status: 409,
			body: { error: 'CLIENTE_DE_OUTRO_CORRETOR' },
		})
		expect(await post(corretor, `/leads/${lead.id}/vinculo`, { cpf: CPF })).toEqual({
			status: 409,
			body: { error: 'CLIENTE_FORA_DA_CARTEIRA' },
		})

		await criarLead({ clienteId: deOutro.id })
		const encerrado = await criarLeadDaCaptura({ estado: 'SEM_POSSIBILIDADE' })
		expect(await post(gerente, `/leads/${encerrado.id}/vinculo`, { cpf: CPF })).toEqual({
			status: 409,
			body: { error: 'LEAD_FORA_DA_FILA' },
		})
	})

	it('com envio aguardando é 409 ENVIO_EM_ANDAMENTO', async () => {
		const lead = await criarLeadDaCaptura()
		expect((await post(gerente, `/leads/${lead.id}/envios`, { corretorId: CORRETOR_ID })).status).toBe(201)
		expect(await post(gerente, `/leads/${lead.id}/vinculo`, { cpf: CPF })).toEqual({
			status: 409,
			body: { error: 'ENVIO_EM_ANDAMENTO' },
		})
	})
})
