import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { rotasExternas } from '@titular/handlers'
import { INSTANCE_REGISTRY } from '@titular/registry'
import { container } from 'tsyringe-neo'

describe('rotas do titular no app', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, [...CLIENTE_REGISTRY.mock, ...INSTANCE_REGISTRY.mock])
		app = createApp([rotasExternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	it.each(['POST', 'GET'])(
		'%s /titular/eliminacao sem token de cliente responde 401, e não 500',
		async method => {
			const resposta = await app.request('/titular/eliminacao', {
				method,
				headers: { 'content-type': 'application/json' },
				...(method === 'POST' ? { body: '{}' } : {}),
			})
			expect(resposta.status).toBe(401)
		},
	)
})
