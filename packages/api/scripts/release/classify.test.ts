import { describe, expect, it } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { classifyMigration, splitStatements } from './classify'

const auto = (sql: string) => expect(classifyMigration(sql).verdict).toBe('auto')

function hold(sql: string, reason?: RegExp) {
	const resultado = classifyMigration(sql)
	expect(resultado.verdict).toBe('hold')
	if (reason) expect(resultado.reasons.join('\n')).toMatch(reason)
}

describe('splitStatements', () => {
	it('separa por breakpoint do drizzle e por ponto e vírgula', () => {
		const sql =
			'CREATE TABLE "a" ("id" int);--> statement-breakpoint\nCREATE TABLE "b" ("id" int);\nSELECT 1;'
		expect(splitStatements(sql)).toEqual([
			'CREATE TABLE "a" ("id" int)',
			'CREATE TABLE "b" ("id" int)',
			'SELECT 1',
		])
	})

	it('tira comentários de linha e de bloco', () => {
		expect(splitStatements('-- um comentário\nSELECT 1; /* outro; com ponto e vírgula */ SELECT 2;')).toEqual(
			['SELECT 1', 'SELECT 2'],
		)
	})

	it('não parte ponto e vírgula nem lê traço duplo dentro de texto entre aspas', () => {
		expect(splitStatements("INSERT INTO t VALUES ('a;b -- c', 'it''s');")).toEqual([
			"INSERT INTO t VALUES ('a;b -- c', 'it''s')",
		])
	})

	it('não parte blocos entre dólares', () => {
		const sql =
			"DO $$ BEGIN IF true THEN SELECT 1; END IF; END $$;\nSELECT cron.schedule('x', '* * * * *', $job$ SELECT 1; $job$);"
		expect(splitStatements(sql)).toHaveLength(2)
	})
})

describe('classifyMigration: passa sozinha', () => {
	it.each([
		['criar tabela', 'CREATE TABLE "a" ("id" uuid PRIMARY KEY);'],
		['coluna anulável', 'ALTER TABLE "a" ADD COLUMN "b" text;'],
		['coluna obrigatória com valor padrão', 'ALTER TABLE "a" ADD COLUMN "b" text NOT NULL DEFAULT \'x\';'],
		['valor novo de enum', 'ALTER TYPE "estado" ADD VALUE \'NOVO\';'],
		['CHECK em tabela existente', 'ALTER TABLE "a" ADD CONSTRAINT "a_b_check" CHECK (b > 0);'],
		['índice único', 'CREATE UNIQUE INDEX "ix" ON "a" ("b");'],
		['UPDATE com WHERE', 'UPDATE "a" SET "b" = \'x\' WHERE "b" IS NULL;'],
		['REVOKE', 'REVOKE UPDATE ON TABLE "a" FROM authenticated;'],
		['apagar índice', 'DROP INDEX "ix";'],
		['apagar constraint', 'ALTER TABLE "a" DROP CONSTRAINT "c";'],
		['afrouxar obrigatoriedade', 'ALTER TABLE "a" ALTER COLUMN "b" DROP NOT NULL;'],
		[
			'bloco DO sem comando destrutivo',
			'DO $$ BEGIN IF EXISTS (SELECT 1) THEN ALTER TABLE a ADD CONSTRAINT c FOREIGN KEY (b) REFERENCES t(id); END IF; END $$;',
		],
	])('%s', (_nome, sql) => auto(sql))
})

describe('classifyMigration: espera o clique', () => {
	it.each([
		['DROP TABLE', 'DROP TABLE "a" CASCADE;', /apaga objeto/],
		['DROP COLUMN', 'ALTER TABLE "a" DROP COLUMN "b";', /apaga objeto/],
		['DROP TYPE', 'DROP TYPE "estado";', /apaga objeto/],
		['mudar tipo (SET DATA TYPE)', 'ALTER TABLE "a" ALTER COLUMN "b" SET DATA TYPE integer;', /tipo/],
		[
			'mudar tipo (TYPE ... USING)',
			'ALTER TABLE "a" ALTER COLUMN "b" TYPE integer USING b::integer;',
			/tipo/,
		],
		['SET NOT NULL', 'ALTER TABLE "a" ALTER COLUMN "b" SET NOT NULL;', /obrigatória/],
		['coluna obrigatória sem padrão', 'ALTER TABLE "a" ADD COLUMN "b" text NOT NULL;', /sem valor padrão/],
		['remover valor padrão', 'ALTER TABLE "a" ALTER COLUMN "b" DROP DEFAULT;', /valor padrão/],
		['RENAME', 'ALTER TABLE "a" RENAME COLUMN "b" TO "c";', /renomeia/],
		['DELETE', 'DELETE FROM "a";', /apaga dados/],
		['TRUNCATE', 'TRUNCATE "a";', /apaga dados/],
		['UPDATE sem WHERE', 'UPDATE "a" SET "b" = 1;', /UPDATE sem WHERE/],
		[
			'redefinir função',
			'CREATE OR REPLACE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;',
			/redefine função/,
		],
		['agendar cron', "SELECT cron.schedule('x', '* * * * *', $job$ SELECT 1 $job$);", /pg_cron/],
		['bloco DO com DROP TABLE dentro', 'DO $$ BEGIN DROP TABLE "a"; END $$;', /bloco DO/],
		['comando desconhecido (falha fechada)', 'VACUUM "a";', /não reconhecido/],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('marcador `-- release: hold` força a espera, mesmo com SQL inofensivo', () => {
		hold('-- release: hold\nCREATE TABLE "a" ("id" int);', /marcador/)
	})

	it('uma migration com um comando seguro e um perigoso fica retida, listando só o perigoso', () => {
		const resultado = classifyMigration(
			'CREATE TABLE "a" ("id" int);--> statement-breakpoint\nDROP TABLE "b";',
		)
		expect(resultado.verdict).toBe('hold')
		expect(resultado.reasons).toHaveLength(1)
	})
})

describe('histórico: o veredito das migrations até a 0063 está travado', () => {
	const PASTA = join(import.meta.dir, '../../src/shared/db/drizzle/migrations')
	const ULTIMA_TRAVADA = 63
	const RETIDAS = [
		'0017_careless_shriek',
		'0021_cron_lembretes_de_visita',
		'0030_cron_reconsulta_de_credito',
		'0037_papel_no_auth',
		'0038_carteira_de_corretor_ativo',
		'0039_conformidade',
		'0041_renda_sai_da_jornada',
		'0043_simulacao_sem_proponentes',
		'0052_analise_de_credito',
		'0055_envio_de_lead',
	]

	it('52 passam sozinhas e exatamente 10 ficam retidas', () => {
		const tags = readdirSync(PASTA)
			.filter(arquivo => /^\d{4}_.*\.sql$/.test(arquivo))
			.map(arquivo => arquivo.replace(/\.sql$/, ''))
			.filter(tag => Number(tag.slice(0, 4)) <= ULTIMA_TRAVADA)
			.sort()
		expect(tags).toHaveLength(62)

		const retidas = tags.filter(
			tag => classifyMigration(readFileSync(join(PASTA, `${tag}.sql`), 'utf8')).verdict === 'hold',
		)
		expect(retidas).toEqual(RETIDAS)
	})
})
