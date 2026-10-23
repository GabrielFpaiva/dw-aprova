import { Pool } from 'pg'

export interface ScratchDatabase {
	url: string
	drop(): Promise<void>
}

/** Banco descartável no Postgres LOCAL (o `DATABASE_URL` do ambiente de teste, já travado em host local). */
export async function createScratchDatabase(): Promise<ScratchDatabase> {
	const base = process.env.DATABASE_URL
	if (!base) throw new Error('DATABASE_URL (do Postgres local) não está definida')

	const admin = new Pool({ connectionString: base, max: 1 })
	const name = `release_rehearsal_${Date.now()}_${Math.floor(Math.random() * 1_000_000)}`
	await admin.query(`CREATE DATABASE ${name}`)

	const url = new URL(base)
	url.pathname = `/${name}`
	// o search_path da frente (schema próprio) não existe no banco descartável
	url.searchParams.delete('options')
	return {
		url: url.toString(),
		drop: async () => {
			await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
			await admin.end()
		},
	}
}
