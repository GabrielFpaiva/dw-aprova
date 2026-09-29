/**
 * A mesma trava de `tests/setup.ts`: o percurso apaga e semeia dados, e o `.env` da raiz aponta
 * para o banco remoto. Aqui não há exceção nenhuma — só host local.
 */
const HOSTS_LOCAIS = ['localhost', '127.0.0.1', '::1']

export function exigirBancoLocal(): string {
	const url = process.env.DATABASE_URL
	if (!url) {
		throw new Error(
			"Defina DATABASE_URL com o banco LOCAL (ex.: 'postgres://postgres:postgres@127.0.0.1:5437/dw_a1').",
		)
	}
	const host = new URL(url).hostname
	if (!HOSTS_LOCAIS.includes(host)) {
		throw new Error(`DATABASE_URL aponta para ${host}, que não é local. O percurso só roda em banco local.`)
	}
	return url
}
