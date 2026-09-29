/**
 * A mesma trava de `tests/setup.ts`: o percurso apaga e semeia dados, e o `.env` da raiz aponta
 * para o banco remoto. Aqui não há exceção nenhuma — só host local.
 *
 * Confere todo host que o `pg` pode usar, não só o da autoridade da URL: o `pg-connection-string`
 * deixa `?host=` (e `?hostaddr=`) da query valerem sobre ele, e URL sem host cai no `PGHOST`.
 */
const HOSTS_LOCAIS = ['localhost', '127.0.0.1', '::1']

function semColchetes(host: string): string {
	return host.replace(/^\[(.*)\]$/, '$1')
}

export function exigirBancoLocal(url: string | undefined = process.env.DATABASE_URL): string {
	if (!url) {
		throw new Error(
			"Defina DATABASE_URL com o banco LOCAL (ex.: 'postgres://postgres:postgres@127.0.0.1:5437/dw_a1').",
		)
	}
	const lida = new URL(url)
	const hosts = [
		lida.hostname,
		...lida.searchParams.getAll('host'),
		...lida.searchParams.getAll('hostaddr'),
	].map(semColchetes)
	const remoto = hosts.find(host => !HOSTS_LOCAIS.includes(host))
	if (remoto !== undefined) {
		throw new Error(
			`DATABASE_URL aponta para ${remoto || '(sem host)'}, que não é local. O percurso só roda em banco local.`,
		)
	}
	return url
}
