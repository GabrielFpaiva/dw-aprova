const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

export function isLocalDatabase(url: string): boolean {
	return LOCAL_HOSTS.has(new URL(url).hostname)
}

/**
 * O release roda contra produção e só contra produção. Não lê `DATABASE_URL` nem o `.env` da raiz (que aponta
 * para o remoto e já truncou o banco em 21/09): quem decide o alvo é o segredo explícito.
 */
export function assertProductionDatabase(url: string | undefined): string {
	if (!url) {
		throw new Error(
			'RELEASE_DATABASE_URL não está definida (o release nunca lê DATABASE_URL nem o .env da raiz)',
		)
	}
	if (isLocalDatabase(url)) {
		throw new Error('RELEASE_DATABASE_URL aponta para um banco local: o release só roda contra produção')
	}
	return url
}
