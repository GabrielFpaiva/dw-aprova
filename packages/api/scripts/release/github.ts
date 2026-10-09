/** O sha da ponta da `main`, pela API do GitHub. Erro (rede, permissão, resposta estranha) sobe: sem saber, não faz deploy. */
export async function githubMainTip(
	repository: string,
	token: string,
	fetchFn: typeof fetch = fetch,
): Promise<string> {
	const res = await fetchFn(`https://api.github.com/repos/${repository}/branches/main`, {
		signal: AbortSignal.timeout(15_000),
		headers: {
			authorization: `Bearer ${token}`,
			accept: 'application/vnd.github+json',
		},
	})
	if (!res.ok) throw new Error(`github ${res.status} ao ler a ponta da main`)
	const body = (await res.json()) as { commit?: { sha?: string } }
	const sha = body.commit?.sha
	if (!sha) throw new Error('o GitHub não devolveu o sha da ponta da main')
	return sha
}

/**
 * O CI deste commit exato terminou verde? Pega a execução de `push` mais nova do `ci.yml` para o sha: se ela falhou
 * (mesmo que uma mais velha tenha passado), ainda está rodando ou não existe, a resposta é não. Erro da API sobe.
 */
export async function githubCiPassed(
	repository: string,
	token: string,
	sha: string,
	fetchFn: typeof fetch = fetch,
): Promise<boolean> {
	const res = await fetchFn(
		`https://api.github.com/repos/${repository}/actions/workflows/ci.yml/runs?head_sha=${sha}&event=push&per_page=10`,
		{
			signal: AbortSignal.timeout(15_000),
			headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' },
		},
	)
	if (!res.ok) throw new Error(`github ${res.status} ao ler o CI do commit`)
	const body = (await res.json()) as {
		workflow_runs?: { head_sha?: string; event?: string; conclusion?: string | null }[]
	}
	const latest = (body.workflow_runs ?? []).find(run => run.head_sha === sha && run.event === 'push')
	return latest?.conclusion === 'success'
}
