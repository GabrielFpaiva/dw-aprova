import type { Pool } from 'pg'

export interface Versao {
	commit: string | null
	migrations: number
}

export type LerVersao = () => Promise<Versao>

/**
 * O que está rodando e se o banco acompanhou. O release usa isso para conferir o deploy: o commit tem que ser
 * o que ele pediu, e a contagem tem que bater com o journal. O Render preenche `RENDER_GIT_COMMIT`.
 */
export async function lerVersao(
	pool: Pick<Pool, 'query'>,
	commit: string | undefined = process.env.RENDER_GIT_COMMIT,
): Promise<Versao> {
	const { rows } = await pool.query<{ count: number }>(
		'select count(*)::int as count from drizzle.__drizzle_migrations',
	)
	return { commit: commit ?? null, migrations: rows[0]?.count ?? 0 }
}
