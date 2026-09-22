import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { rotasInternas } from '@notificacao/handlers'
import { INSTANCE_REGISTRY } from '@notificacao/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

/** Ver `equipe/handlers/rotas.test.ts`: o router resolve do container raiz. */
describe('rotas de notificação', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.integration)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	/** 401 prova que a rota existe e monta o usecase: ausente seria 404, dependência faltando 500. */
	it('toda rota existe e exige sessão do Hub', async () => {
		const rotas: [string, string][] = [
			['GET', '/notificacoes'],
			['POST', '/notificacoes/lidas'],
			['GET', '/notificacoes/preferencias'],
			['PUT', '/notificacoes/preferencias'],
			['PATCH', `/notificacoes/${randomUUID()}/lida`],
		]

		for (const [method, caminho] of rotas) {
			const resposta = await app.request(caminho, { method })
			expect({ method, caminho, status: resposta.status }).toEqual({ method, caminho, status: 401 })
		}
	})
})
