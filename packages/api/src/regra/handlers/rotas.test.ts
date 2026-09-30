import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasInternas } from '@regra/handlers'
import { QUEM_CONFIGURA } from '@regra/papeis'
import { INSTANCE_REGISTRY } from '@regra/registry'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { createApp } from '@shared/http/App'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { criarAutenticacao } from '@shared/http/middlewares/Authentication'
import { createRouter } from '@shared/http/Router'
import { LimiteDoBucket } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { registerAll } from '@shared/types/Registry'
import { ADMIN_ID, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { Hono } from 'hono'
import { container, type InjectionToken } from 'tsyringe-neo'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas de regras operacionais', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	/** 401 prova que a rota existe e monta o usecase: ausente seria 404, dependência faltando 500. */
	it('as duas rotas existem e exigem sessão do Hub', async () => {
		for (const method of ['GET', 'PUT']) {
			const resposta = await app.request('/regras-operacionais', { method })
			expect({ method, status: resposta.status }).toEqual({ method, status: 401 })
		}
	})
})

/**
 * Task 74, review da #178: o Salvar do limite falha com o código do bucket que falta (o de
 * documentos ou o público das fotos). Sem o código no `erros` da rota, a resposta era um 500
 * `ERRO_INESPERADO`, e a G05 não tinha como dizer o que houve.
 */
describe('PUT /regras-operacionais com o bucket faltando', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let falha = 'BUCKET_DE_FOTOS_NAO_ENCONTRADO'

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
			testContainer: container,
		})
		container.register(LimiteDoBucket as unknown as InjectionToken<LimiteDoBucket>, {
			useValue: {
				aplicar: async () => {
					throw new BaseError(falha, { bucket: 'x' })
				},
			},
		})
		app = new Hono<HonoEnv>()
		app.use(
			'*',
			criarAutenticacao({
				verificar: async token => {
					if (token !== 'hub-gerente') throw new BaseError('NAO_AUTENTICADO')
					return { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_CONFIGURA[0] }
				},
				buscarPerfil: async () => ({ papel: QUEM_CONFIGURA[0], ativo: true }),
			}),
		)
		rotasInternas(createRouter(app))
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	for (const codigo of ['BUCKET_DE_FOTOS_NAO_ENCONTRADO', 'BUCKET_DE_DOCUMENTOS_NAO_ENCONTRADO']) {
		it(`${codigo}: 503 com o código, e a regra não muda`, async () => {
			falha = codigo
			const resposta = await app.request('/regras-operacionais', {
				method: 'PUT',
				headers: { authorization: 'Bearer hub-gerente', 'content-type': 'application/json' },
				body: JSON.stringify({
					leadSemContatoDias: 2,
					processoParadoDias: 10,
					clienteSemContatoDias: 7,
					acessoAposFimDias: 30,
					limiteDeArquivoMb: 15,
					atualizadaEm: null,
				}),
			})
			expect(resposta.status).toBe(503)
			expect(((await resposta.json()) as { error: string }).error).toBe(codigo)
			expect(await db.select().from(regraOperacional)).toHaveLength(0)
		})
	}
})
