import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { rotasInternas } from '@meta/handlers'
import { INSTANCE_REGISTRY } from '@meta/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas da meta de vendas', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, EQUIPE_REGISTRY.integration)
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	/** 401 prova que a rota existe e monta o usecase: ausente seria 404, dependência faltando 500. */
	it('PUT /metas/:corretorId/:mes existe e exige sessão do Hub', async () => {
		const resposta = await app.request('/metas/9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f/2026-10', {
			method: 'PUT',
		})
		expect(resposta.status).toBe(401)
	})
})
