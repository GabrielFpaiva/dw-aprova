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
