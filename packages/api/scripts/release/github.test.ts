import { describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { githubCiPassed, githubMainTip } from './github'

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
		expect((chamadas[0]?.init.headers as Record<string, string> | undefined)?.authorization).toBe(
			'Bearer TOKEN',
		)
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

describe('githubCiPassed', () => {
	const run = (conclusion: string | null, event = 'push', headSha = 'abc') => ({
		head_sha: headSha,
		event,
		conclusion,
		status: conclusion ? 'completed' : 'in_progress',
	})

	it('pergunta pelas execuções do CI daquele sha e aceita quando a mais nova é de push e deu certo', async () => {
		const { chamadas, fetchFn } = fetchCom({ status: 200, body: { workflow_runs: [run('success')] } })
		expect(await githubCiPassed('dono/repo', 'TOKEN', 'abc', fetchFn)).toBe(true)
		expect(chamadas[0]?.url).toBe(
			'https://api.github.com/repos/dono/repo/actions/workflows/ci.yml/runs?head_sha=abc&event=push&per_page=10',
		)
		expect((chamadas[0]?.init.headers as Record<string, string> | undefined)?.authorization).toBe(
			'Bearer TOKEN',
		)
	})

	it('recusa quando a execução mais nova falhou, mesmo que uma mais velha tenha passado', async () => {
		const { fetchFn } = fetchCom({ status: 200, body: { workflow_runs: [run('failure'), run('success')] } })
		expect(await githubCiPassed('dono/repo', 'TOKEN', 'abc', fetchFn)).toBe(false)
	})

	it('recusa quando o CI ainda está rodando', async () => {
		const { fetchFn } = fetchCom({ status: 200, body: { workflow_runs: [run(null)] } })
		expect(await githubCiPassed('dono/repo', 'TOKEN', 'abc', fetchFn)).toBe(false)
	})

	it('recusa quando não existe execução do CI para o sha', async () => {
		const { fetchFn } = fetchCom({ status: 200, body: { workflow_runs: [] } })
		expect(await githubCiPassed('dono/repo', 'TOKEN', 'abc', fetchFn)).toBe(false)
	})

	it('ignora execução de outro sha mesmo que a API a devolva', async () => {
		const { fetchFn } = fetchCom({ status: 200, body: { workflow_runs: [run('success', 'push', 'outro')] } })
		expect(await githubCiPassed('dono/repo', 'TOKEN', 'abc', fetchFn)).toBe(false)
	})

	it('erro da API sobe: sem saber, não libera produção', async () => {
		const { fetchFn } = fetchCom({ status: 403, body: {} })
		const erro = await erroDe(githubCiPassed('dono/repo', 'TOKEN', 'abc', fetchFn))
		expect(erro.message).toContain('403')
		expect(erro.message).not.toContain('TOKEN')
	})
})
