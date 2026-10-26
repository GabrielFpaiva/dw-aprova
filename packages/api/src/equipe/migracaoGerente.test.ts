import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { db, pool } from '@shared/db/drizzle'
import { ADMIN_ID, CORRETOR_ID, criarEvento, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'

/** Ver `migracaoDono.test.ts`: `CREATE DATABASE` e `DROP DATABASE` passam dos 5 s com a bateria rodando. */
const CRIA_BANCO = 60_000

/** O corpo da 0048, rodado de novo por cima do banco de teste (que já a aplicou sem nenhum `DONO`). */
const MIGRATION = readFileSync(
	join(import.meta.dir, '../shared/db/drizzle/migrations/0048_dono_vira_gerente.sql'),
	'utf8',
).replaceAll('--> statement-breakpoint', '')
const migrar = () => db.execute(sql.raw(MIGRATION))

const papelDe = async (id: string) =>
	(await db.execute<{ papel: string }>(sql`select papel from usuario where id = ${id}`)).rows[0]?.papel

async function convitePendente(email: string, papel: string, aceito = false) {
	await db.execute(sql`
		insert into convite (id, nome, email, papel, token_hash, expira_em, criado_por, aceito_em)
		values (gen_random_uuid(), 'Nova', ${email}, ${papel}, ${randomUUID().replaceAll('-', '').padEnd(64, 'a')},
			now() + interval '1 day', ${ADMIN_ID}, ${aceito ? sql`now()` : sql`null`})`)
}
const papelDoConvite = async (email: string) =>
	(await db.execute<{ papel: string }>(sql`select papel from convite where email = ${email}`)).rows[0]?.papel

/**
 * Um banco descartável no mesmo servidor local, com só as tabelas que a 0048 toca. `comAuth` cria um
 * `auth.users` mínimo: o banco da bateria não tem o schema `auth` do Supabase (o `supabase start` não
 * roda aqui), então é assim que o ramo do Auth é exercitado. `DROP DATABASE` roda sempre no `finally`.
 */
async function numBancoDescartavel(comAuth: boolean, corpo: (c: Client) => Promise<void>) {
	const nomeBanco = `gerente_${comAuth ? 'com' : 'sem'}_auth_${randomUUID().replaceAll('-', '').slice(0, 16)}`
	const admin = await pool.connect()
	let cliente: Client | undefined
	try {
		await admin.query(`CREATE DATABASE ${nomeBanco}`)
		const url = new URL(process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/postgres')
		url.pathname = `/${nomeBanco}`
		// o search_path da frente (schema próprio) não existe no banco descartável
		url.searchParams.delete('options')
		cliente = new Client({ connectionString: url.toString() })
		await cliente.connect()
		await cliente.query('create table usuario (id uuid primary key, papel varchar(24) not null)')
		await cliente.query('create table convite (papel varchar(24) not null)')
		if (comAuth) {
			await cliente.query('create schema auth')
			await cliente.query(
				"create table auth.users (id uuid primary key, raw_app_meta_data jsonb default '{}')",
			)
		}
		await corpo(cliente)
	} finally {
		await cliente?.end()
		await admin.query(`DROP DATABASE IF EXISTS ${nomeBanco}`)
		admin.release()
	}
}

describe('migration 0048 · DONO vira GERENTE', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('usuário DONO, ativo ou não, vira GERENTE; os outros papéis ficam', async () => {
		await db.execute(sql`update usuario set papel = 'DONO' where id = ${ADMIN_ID}`)
		await db.execute(sql`update usuario set papel = 'DONO', ativo = false where id = ${CORRETOR_ID}`)
		const outros = await db.execute<{ id: string; papel: string }>(
			sql`select id, papel from usuario where id not in (${ADMIN_ID}, ${CORRETOR_ID}) order by id`,
		)

		await migrar()

		expect(await papelDe(ADMIN_ID)).toBe('GERENTE')
		expect(await papelDe(CORRETOR_ID)).toBe('GERENTE')
		const depois = await db.execute<{ id: string; papel: string }>(
			sql`select id, papel from usuario where id not in (${ADMIN_ID}, ${CORRETOR_ID}) order by id`,
		)
		expect(depois.rows).toEqual(outros.rows)
	})

	it('convite DONO vira GERENTE, pendente ou já aceito; os outros ficam', async () => {
		await convitePendente('pendente@dw.com', 'DONO')
		await convitePendente('aceito@dw.com', 'DONO', true)
		await convitePendente('corretor@novo.com', 'CORRETOR')

		await migrar()

		expect(await papelDoConvite('pendente@dw.com')).toBe('GERENTE')
		expect(await papelDoConvite('aceito@dw.com')).toBe('GERENTE')
		expect(await papelDoConvite('corretor@novo.com')).toBe('CORRETOR')
	})

	/** A trilha guarda o papel da época: a A12 lê o `DONO` antigo como Gerente (`PAPEIS_DO_FILTRO`). */
	it('não toca o papel que a auditoria guardou', async () => {
		await criarEvento({
			acao: 'convidar_usuario',
			autorTipo: 'USUARIO',
			autorId: ADMIN_ID,
			autorPapel: 'DONO',
		})

		await migrar()

		const { rows } = await db.execute<{ autor_papel: string }>(sql`select autor_papel from evento_auditoria`)
		expect(rows.map(r => r.autor_papel)).toEqual(['DONO'])
	})

	it('rodar de novo não muda nada', async () => {
		await db.execute(sql`update usuario set papel = 'DONO' where id = ${ADMIN_ID}`)
		await migrar()
		await migrar()
		expect(await papelDe(ADMIN_ID)).toBe('GERENTE')
	})

	it(
		'no Auth, o claim DONO vira GERENTE, com ou sem linha em usuario; os outros ficam',
		async () => {
			await numBancoDescartavel(true, async c => {
				const [comLinha, semLinha, corretor] = [randomUUID(), randomUUID(), randomUUID()]
				await c.query("insert into usuario (id, papel) values ($1, 'DONO'), ($2, 'CORRETOR')", [
					comLinha,
					corretor,
				])
				await c.query(
					`insert into auth.users (id, raw_app_meta_data) values
						($1, '{"papel":"DONO","provider":"email"}'), ($2, '{"papel":"DONO"}'), ($3, '{"papel":"CORRETOR"}')`,
					[comLinha, semLinha, corretor],
				)

				await c.query(MIGRATION)

				const { rows } = await c.query<{ id: string; meta: Record<string, string> }>(
					'select id, raw_app_meta_data as meta from auth.users',
				)
				const meta = (id: string) => rows.find(r => r.id === id)?.meta
				expect(meta(comLinha)).toEqual({ papel: 'GERENTE', provider: 'email' })
				expect(meta(semLinha)).toEqual({ papel: 'GERENTE' })
				expect(meta(corretor)).toEqual({ papel: 'CORRETOR' })
			})
		},
		CRIA_BANCO,
	)

	it(
		'sem o schema auth, a migração não quebra',
		async () => {
			await numBancoDescartavel(false, async c => {
				await c.query("insert into usuario (id, papel) values ($1, 'DONO')", [ADMIN_ID])
				await c.query("insert into convite (papel) values ('DONO')")

				await c.query(MIGRATION)

				expect((await c.query('select papel from usuario')).rows).toEqual([{ papel: 'GERENTE' }])
				expect((await c.query('select papel from convite')).rows).toEqual([{ papel: 'GERENTE' }])
			})
		},
		CRIA_BANCO,
	)
})
