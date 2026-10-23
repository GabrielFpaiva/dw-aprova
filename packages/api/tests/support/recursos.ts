/**
 * `soCom(recurso, import.meta.path)`: o `describe`/`it` de um teste que precisa de `schema auth`,
 * `pg_cron` ou do Supabase local. Com o recurso, roda normal. Sem ele, fora do CI, pula e diz qual
 * recurso falta no título e num aviso por arquivo. Sem ele, no CI, falha.
 *
 * Task 104: testes que dependem desses recursos quebravam a `main` e custavam 8 a 25 min por PR. O
 * pulo nunca vale no CI, que é o único ambiente com os três recursos: lá, a falta é defeito do
 * ambiente e tem de aparecer vermelha, nunca verde por omissão.
 */
import { describe as bunDescribe, it as bunIt } from 'bun:test'

export type Recurso = 'schema auth' | 'pg_cron' | 'Supabase local'

type Base = { describe: typeof bunDescribe; it: typeof bunIt }

const jaAvisados = new Set<string>()
const sondas = new Map<Recurso, Promise<boolean>>()

async function existeRelacao(relacao: string): Promise<boolean> {
	const { db } = await import('@shared/db/drizzle')
	const { sql } = await import('drizzle-orm')
	const { rows } = await db.execute<{ existe: boolean }>(
		sql`select to_regclass(${relacao}) is not null as existe`,
	)
	return Boolean(rows[0]?.existe)
}

async function sondar(recurso: Recurso): Promise<boolean> {
	if (recurso === 'schema auth') return existeRelacao('auth.users')
	if (recurso === 'pg_cron') return existeRelacao('cron.job')
	try {
		await fetch(process.env.SUPABASE_URL as string, { signal: AbortSignal.timeout(2000) })
		return true
	} catch {
		return false
	}
}

export function temRecurso(recurso: Recurso): Promise<boolean> {
	let sonda = sondas.get(recurso)
	if (!sonda) {
		sonda = sondar(recurso)
		sondas.set(recurso, sonda)
	}
	return sonda
}

export function escolher(
	faltando: Recurso | undefined,
	caminho: string,
	ci: string | undefined,
	base: Base = { describe: bunDescribe, it: bunIt },
	avisar: (linha: string) => void = console.warn,
): Base {
	if (!faltando) return base
	if (ci) throw new Error(`O CI precisa de ${faltando} (${caminho}): o teste não pode ser pulado aqui.`)

	const pular = <F extends (titulo: string, ...resto: never[]) => unknown>(skip: F) =>
		((titulo: string, ...resto: never[]) => {
			if (!jaAvisados.has(caminho)) {
				jaAvisados.add(caminho)
				avisar(`PULADO (falta ${faltando}): ${caminho}`)
			}
			return skip(`${titulo} · pulado (falta ${faltando})`, ...resto)
		}) as unknown as F

	return {
		describe: pular(base.describe.skip as never) as unknown as typeof bunDescribe,
		it: pular(base.it.skip as never) as unknown as typeof bunIt,
	}
}

export async function soCom(recursos: Recurso | Recurso[], caminho: string): Promise<Base> {
	let faltando: Recurso | undefined
	for (const recurso of Array.isArray(recursos) ? recursos : [recursos]) {
		if (!(await temRecurso(recurso))) {
			faltando = recurso
			break
		}
	}
	return escolher(faltando, caminho, process.env.CI)
}
