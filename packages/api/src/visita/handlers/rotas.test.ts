import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { rotasInternas } from '@visita/handlers'
import { INSTANCE_REGISTRY } from '@visita/registry'
import { container } from 'tsyringe-neo'

/**
 * Registra no container raiz, e não num filho do `TestBed`: o `createRouter` resolve de
 * `container`, o raiz importado do tsyringe, então registro em container filho não alcança
 * rota nenhuma e todo teste responderia 500 por dependência não resolvida.
 */
describe('rotas da visita', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.mock)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	it('sem sessão, listar visitas responde 401 e não 500', async () => {
		expect((await app.request('/visitas')).status).toBe(401)
	})

	/**
	 * Sem token não há sessão, então a resposta é 401. O que este teste garante é que a rota
	 * existe, está registrada com o método certo e monta o usecase — rota ausente
	 * responderia 404 com `ROTA_NAO_ENCONTRADA`, e dependência não resolvida, 500.
	 */
	it('as cinco rotas existem e montam seus usecases', async () => {
		const id = randomUUID()
		const json = { 'content-type': 'application/json' }

		const respostas = await Promise.all([
			app.request('/visitas', {
				method: 'POST',
				headers: json,
				body: JSON.stringify({ interesseId: id, inicioEm: new Date().toISOString(), local: 'Estande' }),
			}),
			app.request(`/visitas/${id}`, {
				method: 'PATCH',
				headers: json,
				body: JSON.stringify({ inicioEm: new Date().toISOString() }),
			}),
			app.request(`/visitas/${id}/cancelar`, {
				method: 'POST',
				headers: json,
				body: JSON.stringify({ motivo: 'cliente desmarcou' }),
			}),
			app.request(`/visitas/${id}/desfecho`, {
				method: 'POST',
				headers: json,
				body: JSON.stringify({ compareceu: true }),
			}),
		])

		for (const resposta of respostas) {
			expect(resposta.status).toBe(401)
		}
	})
})
