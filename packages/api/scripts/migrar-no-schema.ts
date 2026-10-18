#!/usr/bin/env bun
// Aplica as migrations do Drizzle dentro de UM schema, num Postgres compartilhado entre projetos.
//
//   DATABASE_URL=postgres://…/pablo?options=-c%20search_path%3Ddw_aprova bun scripts/migrar-no-schema.ts
//
// Por que não `drizzle-kit migrate`: as migrations qualificam tipo, FK e função com `"public".`
// (71 vezes), e o drizzle-kit grava o controle em `drizzle.__drizzle_migrations`. No banco
// compartilhado `public` e `drizzle` são de outros projetos — rodar o kit ali escreveria neles.
// Aqui cada `"public".` vira o schema do `search_path`, e o controle mora dentro do schema.

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Client } from 'pg'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL não está definida')
const schema = decodeURIComponent(url).match(/search_path=([a-z_][a-z0-9_]*)/)?.[1]
if (!schema || schema === 'public') {
	throw new Error('A URL precisa de options=-c search_path=<schema do projeto>, e não pode ser public')
}

const pasta = join(import.meta.dir, '../src/shared/db/drizzle/migrations')
const jornal = JSON.parse(readFileSync(join(pasta, 'meta/_journal.json'), 'utf8')) as {
	entries: { tag: string }[]
}

const cliente = new Client({ connectionString: url })
await cliente.connect()
await cliente.query(`CREATE SCHEMA IF NOT EXISTS "${schema}"`)
await cliente.query(
	`CREATE TABLE IF NOT EXISTS "${schema}"."__migracoes" (tag text PRIMARY KEY, hash text NOT NULL, em timestamptz NOT NULL DEFAULT now())`,
)
const feitas = new Set(
	(await cliente.query<{ tag: string }>(`SELECT tag FROM "${schema}"."__migracoes"`)).rows.map(r => r.tag),
)

// Os REVOKE contra anon/authenticated/service_role são defesa em profundidade para a Data API do
// Supabase. Fora dele essas roles não existem, e criá-las mexeria no servidor inteiro (role é
// global ao cluster, não ao database) — então a linha sai, e só ela.
const REVOKE_DAS_ROLES_DO_SUPABASE = /^REVOKE [^;]* FROM (?:authenticated|anon|service_role)\b[^;]*;/gm
const temRolesDoSupabase =
	(await cliente.query(`SELECT 1 FROM pg_roles WHERE rolname = 'authenticated'`)).rowCount === 1

// O agendamento das rotinas (migration 0017) é do Supabase: `pg_cron` e `pg_net` não existem num
// Postgres comum, e instalar extensão mexeria no servidor inteiro. Sem elas, os comandos que as
// criam ou usam saem — e só eles; tabela, coluna e índice da mesma migration continuam. A rotina
// em si é testada chamando o usecase, não pelo agendador.
const COMANDO_DO_AGENDADOR = /CREATE EXTENSION[^;]*\b(?:pg_cron|pg_net)\b|\bcron\.schedule\(/
const temAgendador =
	(await cliente.query(`SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron'`)).rowCount === 1

for (const { tag } of jornal.entries) {
	if (feitas.has(tag)) continue
	const original = readFileSync(join(pasta, `${tag}.sql`), 'utf8')
	let sql = original.replaceAll('"public".', `"${schema}".`)
	// As migrations 0050–0068 testam a existência por nome (pg_type/pg_constraint) e acham o objeto
	// de outro schema do mesmo database. Restringe ao schema do search_path; em produção (um schema
	// só) não muda nada.
	sql = sql
		.replaceAll(
			'FROM pg_type WHERE typname = ',
			`FROM pg_type WHERE typnamespace = '"${schema}"'::regnamespace AND typname = `,
		)
		.replaceAll(
			'FROM pg_constraint WHERE conname = ',
			`FROM pg_constraint WHERE connamespace = '"${schema}"'::regnamespace AND conname = `,
		)
	if (!temRolesDoSupabase)
		sql = sql.replace(REVOKE_DAS_ROLES_DO_SUPABASE, '-- (sem roles do Supabase neste servidor)')
	await cliente.query('BEGIN')
	try {
		for (const comando of sql.split('--> statement-breakpoint')) {
			if (!comando.trim()) continue
			if (!temAgendador && COMANDO_DO_AGENDADOR.test(comando)) continue
			await cliente.query(comando)
		}
		await cliente.query(`INSERT INTO "${schema}"."__migracoes" (tag, hash) VALUES ($1, $2)`, [
			tag,
			createHash('sha256').update(original).digest('hex'),
		])
		await cliente.query('COMMIT')
		console.log(`aplicada ${tag}`)
	} catch (erro) {
		await cliente.query('ROLLBACK')
		console.error(`falhou em ${tag}`)
		throw erro
	}
}
await cliente.end()
console.log(`schema "${schema}" em dia`)
