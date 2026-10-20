/**
 * A origem do site onde o Hub mora (`HUB_URL`), sem barra no fim e sem `/dwhub`: quem monta o link põe o
 * caminho, que já começa em `/dwhub` (`linkDoConvite`, `linkNoHub`). Task 102.1: um `HUB_URL` com `/dwhub` no
 * fim deixava todo link em `/dwhub/dwhub/…`, 404 sem erro nenhum na API. Sem a variável, o site local.
 */
export function origemDoHub(hubUrl: string | undefined = process.env.HUB_URL): string {
	const valor = hubUrl?.trim()
	if (!valor) return 'http://localhost:3000'
	// o `/dwhub` sai só do caminho: num host de um rótulo só (`http://dwhub`) a regex no texto inteiro comia o host
	// (review da #298)
	try {
		const url = new URL(valor)
		const caminho = url.pathname
			.replace(/\/+$/, '')
			.replace(/\/dwhub$/i, '')
			.replace(/\/+$/, '')
		return `${url.origin}${caminho}`
	} catch {
		return valor
			.replace(/\/+$/, '')
			.replace(/\/dwhub$/i, '')
			.replace(/\/+$/, '')
	}
}
