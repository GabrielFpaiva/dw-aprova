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
		expect(chamadas.at(-1)?.url).toBe('https://api.render.com/v1/services/srv-1/deploys')
		expect(chamadas.at(-1)?.init.method).toBe('POST')
		expect(JSON.parse(chamadas.at(-1)?.init.body as string)).toEqual({
			commitId: 'abc',
			clearCache: 'do_not_clear',
		})
		expect(headers(chamadas.at(-1)!)['content-type']).toBe('application/json')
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

describe('RenderClient: deploy aceito na fila (202 sem corpo)', () => {
	function sequencia(respostasDoPost: { status: number; body?: unknown }[], conhecidos: unknown[] = []) {
		// A primeira chamada de createDeploy é a lista de deploys que já existiam, antes do pedido.
		const respostas = [{ status: 200, body: conhecidos }, ...respostasDoPost]
		const chamadas: { url: string; method: string }[] = []
		let i = 0
		const fetchFn = (async (url: string, init: RequestInit) => {
			chamadas.push({ url, method: String(init.method) })
			const r = respostas[Math.min(i++, respostas.length - 1)] as { status: number; body?: unknown }
			const texto = r.body === undefined ? '' : JSON.stringify(r.body)
			return {
				ok: r.status < 400,
				status: r.status,
				json: async () => JSON.parse(texto),
				text: async () => texto,
			}
		}) as unknown as typeof fetch
		return { chamadas, render: new RenderClient({ apiKey: 'KEY', serviceId: 'srv-1', fetchFn, retryMs: 0 }) }
	}

	it('202 sem corpo: acha na lista o deploy do commit e passa a acompanhá-lo', async () => {
		const { chamadas, render } = sequencia([
			{ status: 202 },
			{
				status: 200,
				body: [{ deploy: { id: 'dep-q', status: 'queued', commit: { id: 'abc' } }, cursor: 'c' }],
			},
		])
		expect(await render.createDeploy('abc')).toBe('dep-q')
		expect(chamadas[2]?.url).toBe('https://api.render.com/v1/services/srv-1/deploys?limit=10')
	})

	it('escolhe o deploy do commit pedido, não o de outro commit', async () => {
		const { render } = sequencia([
			{ status: 202 },
			{
				status: 200,
				body: [
					{ deploy: { id: 'dep-outro', commit: { id: 'zzz' } }, cursor: 'c1' },
					{ deploy: { id: 'dep-certo', commit: { id: 'abc' } }, cursor: 'c2' },
				],
			},
		])
		expect(await render.createDeploy('abc')).toBe('dep-certo')
	})

	it('tenta de novo enquanto o deploy da fila não aparece na lista', async () => {
		const { chamadas, render } = sequencia([
			{ status: 202 },
			{ status: 200, body: [] },
			{ status: 200, body: [{ deploy: { id: 'dep-q', commit: { id: 'abc' } }, cursor: 'c' }] },
		])
		expect(await render.createDeploy('abc')).toBe('dep-q')
		expect(chamadas).toHaveLength(4)
	})

	it('lista em formato inesperado conta como "não achei"', async () => {
		const { render } = sequencia([{ status: 202 }, { status: 200, body: {} }])
		const erro = await erroDe(render.createDeploy('abcdef1234'))
		expect(erro.message).toContain('na fila')
	})

	it('erro passageiro ao consultar a lista (429, 5xx) é tentado de novo, não abandona o deploy aceito', async () => {
		const { chamadas, render } = sequencia([
			{ status: 202 },
			{ status: 503, body: { message: 'indisponível' } },
			{ status: 429, body: { message: 'devagar' } },
			{ status: 200, body: [{ deploy: { id: 'dep-q', commit: { id: 'abc' } }, cursor: 'c' }] },
		])
		expect(await render.createDeploy('abc')).toBe('dep-q')
		expect(chamadas).toHaveLength(5)
	})

	it('se a lista só dá erro, a falha diz que o deploy ficou na fila e traz o último erro', async () => {
		const { render } = sequencia([{ status: 202 }, { status: 503, body: { message: 'indisponível' } }])
		const erro = await erroDe(render.createDeploy('abcdef1234'))
		expect(erro.message).toContain('na fila')
		expect(erro.message).toContain('render 503')
	})

	it('repetir o mesmo commit: ignora o deploy antigo que já existia antes do pedido', async () => {
		const antigo = {
			deploy: { id: 'dep-velho', status: 'build_failed', commit: { id: 'abc' } },
			cursor: 'c0',
		}
		const novo = { deploy: { id: 'dep-novo', status: 'queued', commit: { id: 'abc' } }, cursor: 'c1' }
		const { render } = sequencia(
			[{ status: 202 }, { status: 200, body: [antigo] }, { status: 200, body: [novo, antigo] }],
			[antigo],
		)
		expect(await render.createDeploy('abc')).toBe('dep-novo')
	})

	it('se a lista dos deploys existentes falha ANTES do pedido, não pede deploy nenhum', async () => {
		const chamadas: string[] = []
		const fetchFn = (async (url: string, init: RequestInit) => {
			chamadas.push(`${init.method} ${url}`)
			return { ok: false, status: 503, json: async () => ({}), text: async () => '{}' }
		}) as unknown as typeof fetch
		const render = new RenderClient({ apiKey: 'KEY', serviceId: 'srv-1', fetchFn, retryMs: 0 })
		await erroDe(render.createDeploy('abc'))
		expect(chamadas.some(c => c.startsWith('POST'))).toBe(false)
	})

	it('se o deploy nunca aparece, falha dizendo que ficou na fila (não finge que não houve pedido)', async () => {
		const { render } = sequencia([{ status: 202 }, { status: 200, body: [] }])
		const erro = await erroDe(render.createDeploy('abcdef1234'))
		expect(erro.message).toContain('na fila')
		expect(erro.message).toContain('abcdef1')
	})
})
