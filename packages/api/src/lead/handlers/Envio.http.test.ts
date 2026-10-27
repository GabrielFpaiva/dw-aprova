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
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarLeadDaCaptura,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	truncar,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dwimoveisjp.com.br', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = {
	id: CORRETOR_ID,
	email: 'corretor@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
const outro: AuthenticatedUser = {
	id: OUTRO_CORRETOR,
	email: 'outro@dwimoveisjp.com.br',
	papel: Papel.CORRETOR,
}
const correspondente: AuthenticatedUser = {
	id: CORRESPONDENTE_ID,
	email: 'correspondente@dwimoveisjp.com.br',
	papel: Papel.CORRESPONDENTE,
}

/** As rotas do envio do lead (task 63) com o Router e os usecases reais, sobre o Postgres local. */
describe('lead · envio ao corretor (rotas)', () => {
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

	it('o Gerente envia (201), o corretor aceita (200) e o segundo aceite é 409', async () => {
		const lead = await criarLeadDaCaptura()
		const enviado = await post(gerente, `/leads/${lead.id}/envios`, { corretorId: CORRETOR_ID })
		expect(enviado.status).toBe(201)
		const envioId = enviado.body.envioId as string

		expect(await post(outro, `/leads/envios/${envioId}/aceite`)).toEqual({
			status: 404,
			body: { error: 'ENVIO_NAO_ENCONTRADO' },
		})
		expect((await post(corretor, `/leads/envios/${envioId}/aceite`)).status).toBe(200)
		expect(await post(corretor, `/leads/envios/${envioId}/recusa`)).toEqual({
			status: 409,
			body: { error: 'ENVIO_JA_RESPONDIDO' },
		})
		expect(await post(gerente, `/leads/${lead.id}/envios`, { corretorId: CORRETOR_ID })).toEqual({
			status: 409,
			body: { error: 'JA_E_O_RESPONSAVEL' },
		})
	})

	it('mapeia as recusas do envio', async () => {
		const lead = await criarLeadDaCaptura()
		expect(await post(gerente, `/leads/${lead.id}/envios`, { corretorId: CORRESPONDENTE_ID })).toEqual({
			status: 422,
			body: { error: 'CORRETOR_INVALIDO' },
		})
		expect(
			await post(gerente, '/leads/0e7c9b1a-2d3f-4a5b-8c6d-7e8f9a0b1c2d/envios', { corretorId: CORRETOR_ID }),
		).toEqual({ status: 404, body: { error: 'LEAD_NAO_ENCONTRADO' } })

		expect((await post(gerente, `/leads/${lead.id}/envios`, { corretorId: CORRETOR_ID })).status).toBe(201)
		expect(await post(gerente, `/leads/${lead.id}/envios`, { corretorId: OUTRO_CORRETOR })).toEqual({
			status: 409,
			body: { error: 'ENVIO_EM_ANDAMENTO' },
		})
	})

	/** Task 118, D-2: a gerente se envia o lead e ele é dela na hora; a outra gerente continua recusada. */
	/** Pendência `118-envio-a-outra-gerente`: a outra gerente ativa recebe como um corretor e aceita no modo corretor. */
	it('a gerente a si mesma e a outra gerente ativa são 201 com a resposta de sempre', async () => {
		const lead = await criarLeadDaCaptura()
		const proprio = await post(gerente, `/leads/${lead.id}/envios`, { corretorId: ADMIN_ID })
		expect(proprio.status).toBe(201)
		expect(Object.keys(proprio.body).sort()).toEqual(['envioId', 'expiraEm'])

		const outroLead = await criarLeadDaCaptura()
		await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))
		const aOutra = await post(gerente, `/leads/${outroLead.id}/envios`, { corretorId: OUTRO_CORRETOR })
		expect(aOutra.status).toBe(201)
		expect(Object.keys(aOutra.body).sort()).toEqual(['envioId', 'expiraEm'])
	})

	/**
	 * Review da #192: o responsável esperado é opcional (o site de antes não o manda) e distingue "ausente" de
	 * `null` ("sem corretor"). Presente e diferente do de agora, é 409 `RESPONSAVEL_MUDOU`, sem gravar.
	 */
	it('o responsável esperado: ausente não confere, null é "sem corretor", diferente é 409', async () => {
		const ausente = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })
		expect((await post(gerente, `/leads/${ausente.id}/envios`, { corretorId: CORRETOR_ID })).status).toBe(201)

		const doOutro = await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })
		expect(
			await post(gerente, `/leads/${doOutro.id}/envios`, {
				corretorId: CORRETOR_ID,
				responsavelEsperadoId: null,
			}),
		).toEqual({ status: 409, body: { error: 'RESPONSAVEL_MUDOU' } })
		expect(
			await post(gerente, `/leads/${doOutro.id}/envios`, {
				corretorId: CORRETOR_ID,
				responsavelEsperadoId: CORRETOR_ID,
			}),
		).toEqual({ status: 409, body: { error: 'RESPONSAVEL_MUDOU' } })
		expect(
			(
				await post(gerente, `/leads/${doOutro.id}/envios`, {
					corretorId: CORRETOR_ID,
					responsavelEsperadoId: OUTRO_CORRETOR,
				})
			).status,
		).toBe(201)

		const semCorretor = await criarLeadDaCaptura()
		expect(
			(
				await post(gerente, `/leads/${semCorretor.id}/envios`, {
					corretorId: CORRETOR_ID,
					responsavelEsperadoId: null,
				})
			).status,
		).toBe(201)
	})

	it('papéis: só o Gerente envia; só o corretor aceita e recusa', async () => {
		const lead = await criarLeadDaCaptura()
		for (const quem of [corretor, correspondente]) {
			expect((await post(quem, `/leads/${lead.id}/envios`, { corretorId: CORRETOR_ID })).status).toBe(403)
		}
		const { body } = await post(gerente, `/leads/${lead.id}/envios`, { corretorId: CORRETOR_ID })
		for (const quem of [gerente, correspondente]) {
			expect((await post(quem, `/leads/envios/${body.envioId}/aceite`)).status).toBe(403)
			expect((await post(quem, `/leads/envios/${body.envioId}/recusa`)).status).toBe(403)
		}
		expect((await post(corretor, `/leads/envios/${body.envioId}/recusa`)).status).toBe(200)
	})
})
