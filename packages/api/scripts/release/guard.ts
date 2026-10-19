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
	// O `pg` lê a URL com o `pg-connection-string`, que deixa `?host=` e `?hostaddr=` valerem sobre o host da
	// autoridade: `new URL(url).hostname` diria "remoto" e a conexão iria para outro lugar.
	const query = new URL(url).searchParams
	if (query.has('host') || query.has('hostaddr')) {
		throw new Error(
			'RELEASE_DATABASE_URL não pode ter host= nem hostaddr= na query: o driver o usa no lugar do host da URL',
		)
	}
	if (isLocalDatabase(url)) {
		throw new Error('RELEASE_DATABASE_URL aponta para um banco local: o release só roda contra produção')
	}
	return url
}

const CA_DA_SUPABASE = 'https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt'

/**
 * A migração à mão (`manual.ts`) só conecta conferindo quem responde: o banco guarda CPF e documento
 * (`docs/ambientes-supabase.md`, "Migrar produção"). `sslmode=verify-full` com o `sslrootcert` da CA da Supabase confere
 * a cadeia e o nome do pooler; no `pg` 8.23 isso vale com ou sem `uselibpqcompat=true`, que só muda o sentido de
 * `require` e `verify-ca` (e esses dois não passam aqui). Parâmetro repetido também não: o `pg-connection-string` fica
 * com o último, e quem lê com `searchParams.get` vê o primeiro.
 */
export function assertVerifiedTls(url: string, fileExists: (path: string) => boolean): string {
	const parsed = new URL(url)
	const sslmode = parsed.searchParams.getAll('sslmode')
	if (sslmode.length !== 1 || sslmode[0] !== 'verify-full') {
		throw new Error(
			'RELEASE_DATABASE_URL precisa de sslmode=verify-full (uma vez só): sem conferir o certificado não há como saber com quem se fala',
		)
	}
	const rootcert = parsed.searchParams.getAll('sslrootcert')
	if (rootcert.length !== 1 || !rootcert[0] || !fileExists(rootcert[0])) {
		throw new Error(
			`RELEASE_DATABASE_URL precisa de sslrootcert= apontando para a CA da Supabase, num arquivo que exista (baixe com: curl -sL -o /tmp/supabase-ca.crt ${CA_DA_SUPABASE})`,
		)
	}
	if (parsed.port === '6543') {
		throw new Error(
			'RELEASE_DATABASE_URL está no pooler de transação (6543): migration vai pelo pooler de sessão, na porta 5432',
		)
	}
	return url
}
