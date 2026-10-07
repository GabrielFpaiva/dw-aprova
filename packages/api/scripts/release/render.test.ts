import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { RenderClient } from './render'

interface Chamada {
	url: string
	init: RequestInit
}

function cliente(resposta: { status?: number; body: unknown }) {
	const chamadas: Chamada[] = []
	const fetchFn = (async (url: string, init: RequestInit) => {
		chamadas.push({ url, init })
		const status = resposta.status ?? 200
		return {
			ok: status < 400,
			status,
			json: async () => resposta.body,
			text: async () => JSON.stringify(resposta.body),
		}
	}) as unknown as typeof fetch
	return { chamadas, render: new RenderClient({ apiKey: 'KEY', serviceId: 'srv-1', fetchFn }) }
}

const headers = (c: Chamada) => c.init.headers as Record<string, string>

describe('RenderClient', () => {
	it('liveDeployId pede só o deploy no ar e devolve o id', async () => {
		const { chamadas, render } = cliente({ body: [{ deploy: { id: 'dep-1', status: 'live' }, cursor: 'c' }] })
		expect(await render.liveDeployId()).toBe('dep-1')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys?limit=1&status=live')
		expect(chamadas[0]?.init.method).toBe('GET')
		expect(headers(chamadas[0]!).authorization).toBe('Bearer KEY')
	})

	it('liveDeployId devolve null quando não há deploy no ar', async () => {
		expect(await cliente({ body: [] }).render.liveDeployId()).toBeNull()
	})

	it('createDeploy manda o commit exato, sem limpar cache, e devolve o id', async () => {
		const { chamadas, render } = cliente({ status: 201, body: { id: 'dep-2', status: 'created' } })
		expect(await render.createDeploy('abc')).toBe('dep-2')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys')
		expect(chamadas[0]?.init.method).toBe('POST')
		expect(JSON.parse(chamadas[0]?.init.body as string)).toEqual({
			commitId: 'abc',
			clearCache: 'do_not_clear',
		})
		expect(headers(chamadas[0]!)['content-type']).toBe('application/json')
	})

	it('createDeploy falha se o Render não devolver o id (deploy enfileirado)', async () => {
		const erro = await erroDe(cliente({ status: 202, body: {} }).render.createDeploy('abc'))
		expect(erro.message).toContain('id do deploy')
	})

	it('deployStatus lê o status do deploy', async () => {
		const { chamadas, render } = cliente({ body: { id: 'dep-2', status: 'update_in_progress' } })
		expect(await render.deployStatus('dep-2')).toBe('update_in_progress')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys/dep-2')
	})

	it('rollback pede a volta ao deploy anterior e devolve o id do novo deploy', async () => {
		const { chamadas, render } = cliente({ status: 201, body: { id: 'dep-3' } })
		expect(await render.rollback('dep-1')).toBe('dep-3')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/rollback')
		expect(JSON.parse(chamadas[0]?.init.body as string)).toEqual({ deployId: 'dep-1' })
	})

	it('cancelDeploy pede o cancelamento do deploy certo', async () => {
		const { chamadas, render } = cliente({ body: { id: 'dep-2', status: 'canceled' } })
		await render.cancelDeploy('dep-2')
		expect(chamadas[0]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys/dep-2/cancel')
		expect(chamadas[0]?.init.method).toBe('POST')
	})

	it('erro da API vira exceção com status e trecho da resposta, sem vazar a chave', async () => {
		const { render } = cliente({ status: 401, body: { message: 'unauthorized' } })
		const erro = await erroDe(render.liveDeployId())
		expect(erro.message).toMatch(/render 401 em GET/)
		expect(erro.message).not.toContain('KEY')
	})
})
