/**
 * Os hosts que a trava de `tests/setup.ts` aceita. Fora de `setup.ts` só para o teste poder
 * importá-la sem disparar a trava.
 */
export const HOSTS_LOCAIS = ['localhost', '127.0.0.1', '::1', 'host.docker.internal']

const semColchetes = (host: string) => host.replace(/^\[(.*)\]$/, '$1')

/**
 * O primeiro host da URL que não é local, ou `undefined` se todos são. Confere todo host que o `pg`
 * pode usar, não só o da autoridade: o `pg-connection-string` deixa `?host=` e `?hostaddr=` da query
 * valerem sobre ela, e a URL sem host cai no `PGHOST` (volta `''`). IPv6 vem entre colchetes da `URL`.
 * A mesma conferência de `scripts/percurso/bancoLocal.ts`.
 */
export function hostNaoLocal(valor: string): string | undefined {
	const lida = new URL(valor)
	return [lida.hostname, ...lida.searchParams.getAll('host'), ...lida.searchParams.getAll('hostaddr')]
		.map(semColchetes)
		.find(host => !HOSTS_LOCAIS.includes(host))
}
