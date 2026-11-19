import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasInternas } from '@dispositivo/handlers'
import { INSTANCE_REGISTRY } from '@dispositivo/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

/** Container raiz, como em `equipe/handlers/rotas.test.ts`: o `createRouter` resolve dele. */
describe('rotas do aparelho da equipe', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.mock)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	it.each(['/dispositivos-da-equipe', '/dispositivos-da-equipe/remocao'])(
		'%s sem sessão responde 401, e não 500',
		async caminho => {
			const resposta = await app.request(caminho, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ token: 'x', plataforma: 'ANDROID' }),
			})
			expect(resposta.status).toBe(401)
		},
	)
})
