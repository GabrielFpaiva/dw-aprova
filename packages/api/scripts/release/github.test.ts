import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { githubMainTip } from './github'

function fetchCom(resposta: { status: number; body: unknown }) {
	const chamadas: { url: string; init: RequestInit }[] = []
	const fetchFn = (async (url: string, init: RequestInit) => {
		chamadas.push({ url, init })
		return {
			ok: resposta.status < 400,
			status: resposta.status,
			json: async () => resposta.body,
		}
	}) as unknown as typeof fetch
	return { chamadas, fetchFn }
}

describe('githubMainTip', () => {
	it('lê o sha da ponta da main pela API, com o token no cabeçalho', async () => {
		const { chamadas, fetchFn } = fetchCom({ status: 200, body: { commit: { sha: 'abc123' } } })
		expect(await githubMainTip('dono/repo', 'TOKEN', fetchFn)).toBe('abc123')
		expect(chamadas[0]?.url).toBe('https://api.github.com/repos/dono/repo/branches/main')
		expect((chamadas[0]?.init.headers as Record<string, string>).authorization).toBe('Bearer TOKEN')
	})

	it('erro da API vira exceção sem vazar o token', async () => {
		const { fetchFn } = fetchCom({ status: 403, body: {} })
		const erro = await erroDe(githubMainTip('dono/repo', 'TOKEN', fetchFn))
		expect(erro.message).toContain('403')
		expect(erro.message).not.toContain('TOKEN')
	})

	it('resposta sem sha é erro, não "não é a ponta"', async () => {
		const { fetchFn } = fetchCom({ status: 200, body: {} })
		const erro = await erroDe(githubMainTip('dono/repo', 'TOKEN', fetchFn))
		expect(erro.message).toContain('sha')
	})
})
