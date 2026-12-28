import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { rotasInternas } from '@trafego/handlers'
import { INSTANCE_REGISTRY } from '@trafego/registry'
import { container } from 'tsyringe-neo'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas do tráfego', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	/** 401 prova que a rota existe e monta o usecase: ausente seria 404, dependência faltando 500. */
	it('GET /hub/gerente/trafego existe e exige sessão do Hub', async () => {
		const resposta = await app.request('/hub/gerente/trafego', {
			method: 'GET',
		})
		expect(resposta.status).toBe(401)
	})
})
