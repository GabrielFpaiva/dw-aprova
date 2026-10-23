import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { db, pool } from '@shared/db/drizzle'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarNegociacao,
	criarSolicitacao,
	criarUnidade,
	semearEquipeCompleta,
	soCom,
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'
import { Client } from 'pg'

const auth = await soCom('schema auth', import.meta.path)

/**
 * `CREATE DATABASE` e `DROP DATABASE` forçam um checkpoint: com a bateria inteira rodando, passam dos
 * 5 s padrão do `bun test` sem nada de errado com a migração.
 */
const CRIA_BANCO = 60_000

/**
 * O corpo da 0036, rodado de novo por cima do banco de teste (que já a aplicou vazio de admins). A
 * semente de hoje já nasce `GERENTE` (0048): cada caso que espera `DONO` parte de um `ADMIN_GERAL`.
 */
const MIGRATION = readFileSync(join(import.meta.dir, '../shared/db/drizzle/migrations/0036_dono.sql'), 'utf8')
const migrar = () => db.execute(sql.raw(MIGRATION.replaceAll('--> statement-breakpoint', '')))
async function umaNegociacao() {
	const c = await criarCliente({ corretorId: CORRETOR_ID })
	const u = await criarUnidade((await criarEmpreendimento()).id)
	return criarNegociacao({ clienteId: c.id, unidadeId: u.id, corretorId: CORRETOR_ID })
}
const papelDe = async (id: string) =>
	(await db.execute<{ papel: string }>(sql`select papel from usuario where id = ${id}`)).rows[0]?.papel

describe('migration 0036 · ADMIN_GERAL vira DONO', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('usuário ADMIN_GERAL, ativo ou não, vira DONO', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_GERAL' where id = ${ADMIN_ID}`)
		await migrar()
		expect(await papelDe(ADMIN_ID)).toBe('DONO')
	})

	it('convite pendente ADMIN_GERAL vira DONO', async () => {
		await db.execute(sql`
			insert into convite (id, nome, email, papel, token_hash, expira_em, criado_por)
			values (gen_random_uuid(), 'Nova', 'novo@dw.com', 'ADMIN_GERAL', repeat('a', 64), now() + interval '1 day', ${ADMIN_ID})`)
		await migrar()
		const [c] = (
			await db.execute<{ papel: string }>(sql`select papel from convite where email = 'novo@dw.com'`)
		).rows
		expect(c?.papel).toBe('DONO')
	})

	auth.it('o papel no Auth acompanha, quando existe o schema auth', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_GERAL' where id = ${ADMIN_ID}`)
		await db.execute(sql`
			update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"papel":"ADMIN_GERAL"}'::jsonb
			where id = ${ADMIN_ID}`)
		await migrar()
		const [u] = (
			await db.execute<{ papel: string }>(
				sql`select raw_app_meta_data->>'papel' as papel from auth.users where id = ${ADMIN_ID}`,
			)
		).rows
		expect(u?.papel).toBe('DONO')
	})

	/**
	 * O claim do token precisa ser um papel conhecido, e `EditarPermissoes` só troca o papel em
	 * `usuario`. Quem foi `ADMIN_IMOVEIS` e o admin promoveu ou rebaixou antes da fase 2 ainda
	 * carrega `ADMIN_IMOVEIS` no Auth: sem acompanhar o banco, o `verifyToken` o recusaria para sempre.
	 */
	auth.it('no Auth, o claim de admin antigo passa a ser o papel do banco', async () => {
		const claim = (id: string) =>
			db.execute(sql`
				update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"papel":"ADMIN_IMOVEIS"}'::jsonb
				where id = ${id}`)
		await db.execute(sql`update usuario set papel = 'ADMIN_GERAL' where id = ${ADMIN_ID}`)
		await claim(ADMIN_ID)
		await claim(CORRETOR_ID)

		await migrar()

		const papelNoAuth = async (id: string) =>
			(
				await db.execute<{ papel: string }>(
					sql`select raw_app_meta_data->>'papel' as papel from auth.users where id = ${id}`,
				)
			).rows[0]?.papel
		expect(await papelNoAuth(ADMIN_ID)).toBe('DONO')
		expect(await papelNoAuth(CORRETOR_ID)).toBe('CORRETOR')
	})

	/**
	 * Review Focus 5: a migração não pode quebrar num Postgres sem `auth`. Renomear o schema
	 * `auth` do banco de teste não dá — a role `postgres` não é dona dele (é `supabase_admin`),
	 * então `ALTER SCHEMA auth RENAME` falha com `must be owner of schema auth`. Em vez disso,
	 * cria-se um banco descartável do zero no mesmo servidor local (127.0.0.1:5437): sem `auth`
	 * porque nunca rodou o `supabase start` nele, só as três tabelas mínimas que a 0036 toca.
	 * `DROP DATABASE` sempre roda no `finally`, mesmo se a asserção falhar.
	 */
	it(
		'sem o schema auth, a migração não quebra',
		async () => {
			const nomeBanco = `dono_sem_auth_${randomUUID().replaceAll('-', '').slice(0, 16)}`
			const admin = await pool.connect()
			let cliente: Client | undefined
			try {
				await admin.query(`CREATE DATABASE ${nomeBanco}`)

				const url = new URL(
					process.env.DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/postgres',
				)
				url.pathname = `/${nomeBanco}`
				// o search_path da frente (schema próprio) não existe no banco descartável
				url.searchParams.delete('options')
				cliente = new Client({ connectionString: url.toString() })
				await cliente.connect()

				await cliente.query(
					'create table usuario (id uuid primary key, papel varchar(24) not null, ativo boolean not null default true)',
				)
				await cliente.query(
					'create table convite (papel varchar(24) not null, aceito_em timestamptz, expira_em timestamptz)',
				)
				await cliente.query('create table solicitacao (tipo text not null, estado text not null)')
				await cliente.query("insert into usuario (id, papel) values ($1, 'ADMIN_GERAL')", [ADMIN_ID])

				await cliente.query(MIGRATION.replaceAll('--> statement-breakpoint', ''))

				const { rows } = await cliente.query<{ papel: string }>('select papel from usuario where id = $1', [
					ADMIN_ID,
				])
				expect(rows[0]?.papel).toBe('DONO')
			} finally {
				await cliente?.end()
				await admin.query(`DROP DATABASE IF EXISTS ${nomeBanco}`)
				admin.release()
			}
		},
		CRIA_BANCO,
	)

	it('rodar de novo não muda nada', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_GERAL' where id = ${ADMIN_ID}`)
		await migrar()
		await migrar()
		expect(await papelDe(ADMIN_ID)).toBe('DONO')
	})

	it('recusa com usuário ativo ADMIN_IMOVEIS', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_IMOVEIS' where id = ${CORRETOR_ID}`)
		expect(String((await tryCatchAsync(migrar)).error)).toMatch(/ADMIN_IMOVEIS/)
	})

	/** Review Focus 3: a linha antiga fica como está — ela é história, e não entra em lugar nenhum. */
	it('usuário inativo ADMIN_IMOVEIS não trava e fica como está', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_IMOVEIS', ativo = false where id = ${CORRETOR_ID}`)
		await migrar()
		expect(await papelDe(CORRETOR_ID)).toBe('ADMIN_IMOVEIS')
	})

	it('recusa com convite pendente ADMIN_IMOVEIS', async () => {
		await db.execute(sql`
			insert into convite (id, nome, email, papel, token_hash, expira_em, criado_por)
			values (gen_random_uuid(), 'Estoque', 'estoque@dw.com', 'ADMIN_IMOVEIS', repeat('b', 64), now() + interval '1 day', ${ADMIN_ID})`)
		expect(String((await tryCatchAsync(migrar)).error)).toMatch(/ADMIN_IMOVEIS/)
	})

	it('recusa com troca ou cancelamento pendente', async () => {
		const n = await umaNegociacao()
		await criarSolicitacao({ negociacaoId: n.id, solicitanteId: CORRETOR_ID, tipo: 'TROCA_DE_UNIDADE' })
		expect(String((await tryCatchAsync(migrar)).error)).toMatch(/solicitação/)
	})

	it('liberação de acesso pendente não trava', async () => {
		const n = await umaNegociacao()
		await criarSolicitacao({ negociacaoId: n.id, solicitanteId: CORRETOR_ID, tipo: 'LIBERACAO_DE_ACESSO' })
		await db.execute(sql`update usuario set papel = 'ADMIN_GERAL' where id = ${ADMIN_ID}`)
		await migrar()
		expect(await papelDe(ADMIN_ID)).toBe('DONO')
	})
})
