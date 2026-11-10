import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { PreAnalise } from '@pre-analise/entities'
import { INSTANCE_REGISTRY } from '@pre-analise/registry'
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

const gerente: AuthenticatedUser = { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE }
const corretor: AuthenticatedUser = { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR }
const correspondente: AuthenticatedUser = {
	id: CORRESPONDENTE_ID,
	email: 'correspondente@dw.com',
	papel: Papel.CORRESPONDENTE,
}

/** C-E19 pela rota: `PUT /pre-analises/:id/correspondente`, com o `Router` de verdade e o código de cada recusa. */
describe('pre-analise · PUT /pre-analises/:id/correspondente', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let usuarioAtual: AuthenticatedUser | undefined
	let preAnalises: PreAnaliseRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
			// o `Router` resolve o usecase no container raiz, como nos outros testes de rota
			testContainer: container,
		})
		preAnalises = bed.resolve(PreAnaliseRepository)
		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			if (usuarioAtual) c.set('usuario', usuarioAtual)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		usuarioAtual = gerente
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	async function semear(correspondenteId: string | null = null, encerrada = false) {
		const pa = PreAnalise.abrir({ clienteId: (await criarCliente()).id, correspondenteId, agora: new Date() })
		if (encerrada) pa.encerrar(new Date())
		await preAnalises.save(pa)
		return pa
	}

	const atribuir = async (id: string, correspondenteId = CORRESPONDENTE_ID) => {
		const resposta = await app.request(`/pre-analises/${id}/correspondente`, {
			method: 'PUT',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ correspondenteId }),
		})
		return { status: resposta.status, corpo: (await resposta.json()) as Record<string, unknown> }
	}

	it('200 com o correspondente', async () => {
		const pa = await semear()
		const { status, corpo } = await atribuir(pa.id.value)
		expect(status).toBe(200)
		expect(corpo).toMatchObject({
			correspondenteId: CORRESPONDENTE_ID,
			correspondente: 'Correspondente de Teste',
		})
	})

	it('404 PRE_ANALISE_NAO_ENCONTRADA', async () => {
		const { status, corpo } = await atribuir(crypto.randomUUID())
		expect(status).toBe(404)
		expect(JSON.stringify(corpo)).toContain('PRE_ANALISE_NAO_ENCONTRADA')
	})

	it('409 nas três recusas de estado e de destino', async () => {
		const atribuida = await semear(CORRESPONDENTE_ID)
		const encerrada = await semear(null, true)
		const orfa = await semear()

		const ja = await atribuir(atribuida.id.value)
		const fim = await atribuir(encerrada.id.value)
		const invalido = await atribuir(orfa.id.value, CORRETOR_ID)

		expect([ja.status, fim.status, invalido.status]).toEqual([409, 409, 409])
		expect(JSON.stringify(ja.corpo)).toContain('PRE_ANALISE_JA_ATRIBUIDA')
		expect(JSON.stringify(fim.corpo)).toContain('PRE_ANALISE_ENCERRADA')
		expect(JSON.stringify(invalido.corpo)).toContain('CORRESPONDENTE_INVALIDO')
	})

	it('403 para o corretor e o correspondente', async () => {
		const pa = await semear()
		usuarioAtual = corretor
		expect((await atribuir(pa.id.value)).status).toBe(403)
		usuarioAtual = correspondente
		expect((await atribuir(pa.id.value)).status).toBe(403)
		expect((await preAnalises.findDoCliente(pa.clienteId.value))?.correspondenteId).toBeNull()
	})
})
