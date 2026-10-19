import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { db } from '@shared/db/drizzle'
import { criarCliente, TABELAS, TestBed } from '@test/support'
import { sql } from 'drizzle-orm'

const PASTA = join(import.meta.dir, '../shared/db/drizzle/migrations')
const ler = (arquivo: string) => readFileSync(join(PASTA, arquivo), 'utf8').split('--> statement-breakpoint')

/** Só a cópia da 0040 (o último comando): o tipo e as colunas já existem no banco de teste. */
const COPIA = ler('0040_renda_do_cliente.sql').at(-1) as string
const DROP = ler('0041_renda_sai_da_jornada.sql').join('')

const rendaDe = async (id: string) =>
	(await db.execute<{ renda_tipo: string | null }>(sql`select renda_tipo from cliente where id = ${id}`))
		.rows[0]?.renda_tipo

describe('migrations 0040 e 0041 · a renda sai da jornada para o cliente', () => {
	let bed: TestBed
	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		// O banco de teste já rodou a 0041: a coluna antiga volta só para este cenário.
		await db.execute(sql`alter table jornada add column if not exists tipo_renda varchar(16)`)
	})
	afterAll(async () => {
		await db.execute(sql`alter table jornada drop column if exists tipo_renda`)
		await bed.destroy()
	})

	it('CLT vira FORMAL, AUTONOMO vira INFORMAL, valor estranho e nulo ficam sem renda, e a coluna sai', async () => {
		const casos = ['CLT', 'AUTONOMO', 'PIX', null]
		const ids: string[] = []
		for (const tipo of casos) {
			const c = await criarCliente({})
			ids.push(c.id)
			await db.execute(
				sql`insert into jornada (id, cliente_id, estado, tipo_renda) values (${randomUUID()}, ${c.id}, 'DOCUMENTOS_PENDENTES', ${tipo})`,
			)
		}

		await db.execute(sql.raw(COPIA))
		await db.execute(sql.raw(DROP))

		expect(await Promise.all(ids.map(rendaDe))).toEqual(['FORMAL', 'INFORMAL', null, null])
		const coluna = await db.execute(
			sql`select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'jornada' and column_name = 'tipo_renda'`,
		)
		expect(coluna.rows).toHaveLength(0)
	})

	it('não sobrescreve a renda que o cliente já tem', async () => {
		const c = await criarCliente({})
		await db.execute(sql`update cliente set renda_tipo = 'FORMAL_E_INFORMAL' where id = ${c.id}`)
		await db.execute(
			sql`insert into jornada (id, cliente_id, estado, tipo_renda) values (${randomUUID()}, ${c.id}, 'DOCUMENTOS_PENDENTES', 'CLT')`,
		)

		await db.execute(sql.raw(COPIA))

		expect(await rendaDe(c.id)).toBe('FORMAL_E_INFORMAL')
	})
})
