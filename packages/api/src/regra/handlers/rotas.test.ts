import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasInternas } from '@regra/handlers'
import { INSTANCE_REGISTRY } from '@regra/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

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
