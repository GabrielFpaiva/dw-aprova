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
		['índice comum em tabela existente', 'CREATE INDEX "ix" ON "a" ("b");'],
		['UPDATE com WHERE', 'UPDATE "a" SET "b" = \'x\' WHERE "b" IS NULL;'],
		['REVOKE', 'REVOKE UPDATE ON TABLE "a" FROM authenticated;'],
		['apagar índice', 'DROP INDEX "ix";'],
		['apagar constraint', 'ALTER TABLE "a" DROP CONSTRAINT "c";'],
		['afrouxar obrigatoriedade', 'ALTER TABLE "a" ALTER COLUMN "b" DROP NOT NULL;'],
		[
			'bloco DO sem comando destrutivo',
			'DO $$ BEGIN IF EXISTS (SELECT 1) THEN CREATE INDEX IF NOT EXISTS ix ON a (b); END IF; END $$;',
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

describe('classifyMigration: não deixa passar o que se esconde', () => {
	it.each([
		// C1: bloco DO escreve o mesmo perigo por dentro
		['DO com mudança de tipo', 'DO $$ BEGIN ALTER TABLE a ALTER COLUMN b TYPE integer; END $$;', /tipo/],
		['DO com SET NOT NULL', 'DO $$ BEGIN ALTER TABLE a ALTER COLUMN b SET NOT NULL; END $$;', /obrigatória/],
		['DO com RENAME', 'DO $$ BEGIN ALTER TABLE a RENAME COLUMN b TO c; END $$;', /renomeia/],
		['DO com UPDATE sem WHERE', 'DO $$ BEGIN UPDATE a SET b = 1; END $$;', /UPDATE sem WHERE/],
		['DO com DROP FUNCTION', 'DO $$ BEGIN DROP FUNCTION f(); END $$;', /apaga objeto/],
		['DO com DROP TRIGGER', 'DO $$ BEGIN DROP TRIGGER t ON a; END $$;', /apaga objeto/],
		['DO com cron', "DO $$ BEGIN PERFORM cron.schedule('x', '* * * * *', 'select 1'); END $$;", /pg_cron/],
		[
			'DO com SQL dinâmico que apaga',
			"DO $$ BEGIN EXECUTE 'ALTER TABLE a DROP COLUMN b'; END $$;",
			/apaga objeto/,
		],
		[
			'DO com format() que apaga',
			"DO $$ BEGIN EXECUTE format('DROP TABLE %I', 'a'); END $$;",
			/apaga objeto/,
		],
		[
			'DO que redefine função por dentro',
			"DO $$ BEGIN EXECUTE 'CREATE OR REPLACE FUNCTION f() RETURNS int AS $f$ SELECT 1 $f$ LANGUAGE sql'; END $$;",
			/redefine/,
		],
		// C2: COLUMN é opcional no Postgres
		['DROP sem a palavra COLUMN', 'ALTER TABLE "a" DROP "b";', /apaga objeto/],
		['DROP IF EXISTS sem COLUMN', 'ALTER TABLE "a" DROP IF EXISTS "b";', /apaga objeto/],
		['ALTER sem COLUMN mudando o tipo', 'ALTER TABLE "a" ALTER "b" TYPE integer;', /tipo/],
		['ALTER sem COLUMN com SET DATA TYPE', 'ALTER TABLE "a" ALTER "b" SET DATA TYPE integer;', /tipo/],
		// I7: afrouxar segurança
		['desligar RLS', 'ALTER TABLE "a" DISABLE ROW LEVEL SECURITY;', /segurança/],
		['alterar policy', 'ALTER POLICY "p" ON "a" USING (true);', /segurança/],
		['criar policy', 'CREATE POLICY "p" ON "a" TO anon USING (true);', /segurança/],
		['GRANT para anon', 'GRANT ALL ON TABLE "a" TO anon;', /segurança/],
		['GRANT para authenticated', 'GRANT SELECT ON TABLE "a" TO authenticated;', /segurança/],
		['mover de schema', 'ALTER TABLE "a" SET SCHEMA "outro";', /schema/],
		['redefinir view', 'CREATE OR REPLACE VIEW "v" AS SELECT 1;', /redefine/],
		[
			'redefinir trigger',
			'CREATE OR REPLACE TRIGGER "t" BEFORE INSERT ON "a" EXECUTE FUNCTION f();',
			/redefine/,
		],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('o que afrouxa sem esconder nada continua passando', () => {
		auto('ALTER TABLE "a" DROP CONSTRAINT IF EXISTS "c";')
		auto('ALTER TABLE "a" ALTER COLUMN "b" DROP NOT NULL;')
		auto('ALTER TABLE "a" ENABLE ROW LEVEL SECURITY;')
		auto('DROP INDEX IF EXISTS "ix";')
		auto('GRANT SELECT ON TABLE "a" TO service_role;')
		auto('DO $$ BEGIN ALTER TABLE a DROP CONSTRAINT IF EXISTS c; END $$;')
	})
})

describe('classifyMigration: achados do Codex na PR #210', () => {
	it.each([
		// WHERE que não é do UPDATE
		[
			'UPDATE com WHERE só dentro de uma CTE',
			"WITH ids AS (SELECT id FROM users WHERE active) UPDATE users SET role = 'x';",
			/UPDATE sem WHERE/,
		],
		[
			'UPDATE com WHERE só dentro de subconsulta do SET',
			'UPDATE a SET b = (SELECT c FROM t WHERE t.id = 1);',
			/UPDATE sem WHERE/,
		],
		// CREATE que muda o comportamento na hora
		[
			'CREATE TRIGGER',
			'CREATE TRIGGER "t" BEFORE INSERT ON "a" FOR EACH ROW EXECUTE FUNCTION f();',
			/trigger/,
		],
		[
			'CREATE CONSTRAINT TRIGGER',
			'CREATE CONSTRAINT TRIGGER "t" AFTER INSERT ON "a" EXECUTE FUNCTION f();',
			/trigger/,
		],
		['CREATE RULE', 'CREATE RULE "r" AS ON INSERT TO "a" DO INSTEAD NOTHING;', /rule|regra/i],
		['CREATE EVENT TRIGGER', 'CREATE EVENT TRIGGER "e" ON ddl_command_end EXECUTE FUNCTION f();', /trigger/],
		['CREATE ROLE', 'CREATE ROLE "novo" LOGIN;', /não reconhecido/],
		['CREATE PUBLICATION', 'CREATE PUBLICATION "p" FOR ALL TABLES;', /não reconhecido/],
		// aspas duplas escondendo o resto do comando
		[
			'traço duplo dentro de identificador entre aspas',
			'ALTER TABLE "a--b" DROP COLUMN "secret";',
			/apaga objeto/,
		],
		[
			'ponto e vírgula dentro de identificador entre aspas',
			'ALTER TABLE "a;b" DROP COLUMN "secret";',
			/apaga objeto/,
		],
		[
			'abre-comentário dentro de identificador entre aspas',
			'ALTER TABLE "a/*b" DROP COLUMN "c"; ALTER TABLE x ADD COLUMN y text; /* */',
			/apaga objeto/,
		],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('o que continua seguro continua passando', () => {
		auto('UPDATE a SET b = 1 WHERE c IN (SELECT id FROM t WHERE ativo);')
		auto('WITH ids AS (SELECT id FROM t WHERE ativo) UPDATE a SET b = 1 FROM ids WHERE a.id = ids.id;')
		auto('UPDATE a SET b = 1 WHERE c = 2;')
		auto('CREATE TABLE "a" ("id" int);')
		auto('CREATE INDEX "ix" ON "a" ("b");')
		auto("CREATE TYPE \"estado\" AS ENUM ('A', 'B');")
		auto('CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;')
		auto('CREATE VIEW "v" AS SELECT 1;')
		auto('CREATE EXTENSION IF NOT EXISTS pgcrypto;')
		auto('CREATE SEQUENCE "s";')
	})

	it('aspas duplas com aspas escapadas dentro não confundem o separador', () => {
		expect(splitStatements('ALTER TABLE "a""b;c" ADD COLUMN "d" text; SELECT 1;')).toEqual([
			'ALTER TABLE "a""b;c" ADD COLUMN "d" text',
			'SELECT 1',
		])
	})
})

describe('classifyMigration: achados do Codex, segunda rodada', () => {
	it.each([
		['UPDATE com alias e AS', "UPDATE users AS u SET role = 'x';", /UPDATE sem WHERE/],
		['UPDATE com alias sem AS', "UPDATE users u SET role = 'x';", /UPDATE sem WHERE/],
		['UPDATE ONLY', "UPDATE ONLY users SET role = 'x';", /UPDATE sem WHERE/],
		[
			'UPDATE ONLY com alias e schema',
			'UPDATE ONLY "public"."users" AS u SET role = \'x\';',
			/UPDATE sem WHERE/,
		],
		['UPDATE que o verificador não consegue ler', 'UPDATE (SELECT 1) SET a = 1;', /não consegue ler/],
		['ALTER FUNCTION SECURITY DEFINER', 'ALTER FUNCTION f() SECURITY DEFINER;', /SECURITY DEFINER/],
		['ALTER FUNCTION OWNER', 'ALTER FUNCTION f() OWNER TO postgres;', /dono|owner/i],
		['ALTER FUNCTION com search_path', 'ALTER FUNCTION f() SET search_path = public;', /não reconhecido/],
		['ALTER TABLE OWNER', 'ALTER TABLE "a" OWNER TO "outro";', /dono|owner/i],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('UPDATE com alias e WHERE próprio, e os usos legítimos da palavra UPDATE, continuam passando', () => {
		auto("UPDATE users AS u SET role = 'x' WHERE u.id = 1;")
		auto("UPDATE ONLY users SET role = 'x' WHERE id = 1;")
		auto("UPDATE users u SET role = 'x' WHERE u.id = 1;")
		auto('INSERT INTO a (id, b) VALUES (1, 2) ON CONFLICT (id) DO UPDATE SET b = 2;')
		auto('GRANT UPDATE ON TABLE "a" TO service_role;')
		auto('REVOKE UPDATE, DELETE ON TABLE "a" FROM authenticated;')
	})
})

describe('classifyMigration: regra nova escolhida pelo Gabriel (B): constraint em tabela que já existia espera o ok', () => {
	it.each([
		['CHECK', 'ALTER TABLE "a" ADD CONSTRAINT "a_b_check" CHECK (b > 0);', /regra nova/],
		[
			'chave estrangeira',
			'ALTER TABLE "a" ADD CONSTRAINT "fk" FOREIGN KEY ("b") REFERENCES "t" ("id");',
			/regra nova/,
		],
		['UNIQUE', 'ALTER TABLE "a" ADD CONSTRAINT "u" UNIQUE ("b");', /regra nova/],
		['PRIMARY KEY', 'ALTER TABLE "a" ADD CONSTRAINT "pk" PRIMARY KEY ("b");', /regra nova/],
		['sem a palavra CONSTRAINT (UNIQUE)', 'ALTER TABLE "a" ADD UNIQUE ("b");', /regra nova/],
		['sem a palavra CONSTRAINT (CHECK)', 'ALTER TABLE "a" ADD CHECK (b > 0);', /regra nova/],
		[
			'NOT VALID também conta (vale para as escritas novas)',
			'ALTER TABLE "a" ADD CONSTRAINT "c" CHECK (b > 0) NOT VALID;',
			/regra nova/,
		],
		['com schema e ONLY', 'ALTER TABLE ONLY "public"."a" ADD CONSTRAINT "c" CHECK (b > 0);', /regra nova/],
		[
			'junto com uma coluna nova',
			'ALTER TABLE "a" ADD COLUMN "x" text, ADD CONSTRAINT "c" CHECK (b > 0);',
			/regra nova/,
		],
		['índice único', 'CREATE UNIQUE INDEX "ix" ON "a" ("b");', /regra nova/],
		[
			'índice único com schema e IF NOT EXISTS',
			'CREATE UNIQUE INDEX IF NOT EXISTS "ix" ON "public"."a" ("b") WHERE b > 0;',
			/regra nova/,
		],
		[
			'dentro de bloco DO',
			'DO $$ BEGIN ALTER TABLE a ADD CONSTRAINT c FOREIGN KEY (b) REFERENCES t(id); END IF; END $$;',
			/regra nova/,
		],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('na mesma migration que cria a tabela, tudo isso continua passando sozinho', () => {
		auto(
			'CREATE TABLE "novo" ("id" uuid PRIMARY KEY, "b" int);--> statement-breakpoint\n' +
				'ALTER TABLE "novo" ADD CONSTRAINT "novo_fk" FOREIGN KEY ("b") REFERENCES "t" ("id");--> statement-breakpoint\n' +
				'ALTER TABLE "public"."novo" ADD CONSTRAINT "novo_check" CHECK (b > 0);--> statement-breakpoint\n' +
				'CREATE UNIQUE INDEX "novo_ix" ON "novo" ("b");',
		)
	})

	it('bloco DO idempotente que mexe só em tabela criada na mesma migration continua passando', () => {
		auto(
			'CREATE TABLE "novo" ("id" uuid PRIMARY KEY, "b" int);--> statement-breakpoint\n' +
				"DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'novo_check') THEN " +
				'ALTER TABLE "novo" ADD CONSTRAINT "novo_check" CHECK ("b" > 0); END IF; END $$;',
		)
	})

	it('bloco DO que mexe numa tabela que NÃO nasceu na migration continua retido, mesmo que ela crie outra', () => {
		hold(
			'CREATE TABLE "novo" ("id" uuid);--> statement-breakpoint\n' +
				'DO $$ BEGIN ALTER TABLE "velha" ADD CONSTRAINT "c" CHECK ("b" > 0); END $$;',
			/regra nova/,
		)
	})

	it('bloco DO que mistura tabela nova e velha fica retido', () => {
		hold(
			'CREATE TABLE "novo" ("id" uuid);--> statement-breakpoint\n' +
				'DO $$ BEGIN ALTER TABLE "novo" ADD CONSTRAINT "c1" CHECK ("id" IS NOT NULL); ALTER TABLE "velha" ADD CONSTRAINT "c2" CHECK ("b" > 0); END $$;',
			/regra nova/,
		)
	})

	it('o que não impõe regra continua passando em tabela existente', () => {
		auto('ALTER TABLE "a" ADD COLUMN "x" text;')
		auto('CREATE INDEX "ix" ON "a" ("b");')
		auto('ALTER TABLE "a" DROP CONSTRAINT IF EXISTS "c";')
		auto('ALTER TABLE "a" ENABLE ROW LEVEL SECURITY;')
	})

	it('só vale a tabela criada na MESMA migration: a mesma regra em tabela de outra continua retida', () => {
		hold(
			'CREATE TABLE "novo" ("id" uuid);--> statement-breakpoint\nALTER TABLE "velha" ADD CONSTRAINT "c" CHECK (b > 0);',
			/regra nova/,
		)
	})
})

describe('classifyMigration: achados do Codex, terceira rodada', () => {
	it.each([
		[
			'CREATE TABLE IF NOT EXISTS não prova que a tabela é nova',
			'CREATE TABLE IF NOT EXISTS "u" ("id" int);--> statement-breakpoint\nALTER TABLE "u" ADD CONSTRAINT "c" CHECK ("id" > 0);',
			/regra nova/,
		],
		[
			'UNIQUE inline numa coluna nova de tabela existente',
			'ALTER TABLE "u" ADD COLUMN "tenant" text DEFAULT \'default\' UNIQUE;',
			/regra nova/,
		],
		['CHECK inline em ADD COLUMN', 'ALTER TABLE "u" ADD COLUMN "x" int CHECK ("x" > 0);', /regra nova/],
		[
			'REFERENCES inline em ADD COLUMN',
			'ALTER TABLE "u" ADD COLUMN "x" int REFERENCES "t" ("id");',
			/regra nova/,
		],
		['PRIMARY KEY inline em ADD COLUMN', 'ALTER TABLE "u" ADD COLUMN "x" int PRIMARY KEY;', /regra nova/],
		['DISABLE TRIGGER', 'ALTER TABLE "evento" DISABLE TRIGGER ALL;', /trigger/i],
		['ENABLE TRIGGER', 'ALTER TABLE "evento" ENABLE TRIGGER "t";', /trigger/i],
		['ENABLE ALWAYS TRIGGER', 'ALTER TABLE "evento" ENABLE ALWAYS TRIGGER "t";', /trigger/i],
		['ação de ALTER TABLE desconhecida (CLUSTER)', 'ALTER TABLE "a" CLUSTER ON "ix";', /não reconhece/],
		[
			'ação de ALTER TABLE desconhecida (SET storage)',
			'ALTER TABLE "a" SET (fillfactor = 50);',
			/não reconhece/,
		],
		[
			'uma ação conhecida e uma desconhecida no mesmo ALTER',
			'ALTER TABLE "a" ADD COLUMN "x" text, DISABLE TRIGGER ALL;',
			/não reconhece/,
		],
		[
			'UPDATE sem WHERE escondido dentro de CTE com escrita',
			"WITH changed AS (UPDATE users SET role = 'x' RETURNING id) UPDATE audit SET touched = true WHERE id IN (SELECT id FROM changed);",
			/UPDATE sem WHERE/,
		],
		[
			'CREATE FUNCTION com SECURITY DEFINER',
			'CREATE FUNCTION public.admin_read() RETURNS int LANGUAGE sql SECURITY DEFINER AS $$ SELECT 1 $$;',
			/SECURITY DEFINER/,
		],
	])('%s', (_nome, sql, motivo) => hold(sql, motivo))

	it('as ações de ALTER TABLE conhecidas continuam passando, e aspas não enganam', () => {
		auto('ALTER TABLE "a" ADD COLUMN "x" text, ADD COLUMN "y" int DEFAULT 0;')
		auto('ALTER TABLE "a" ADD COLUMN IF NOT EXISTS "x" text NOT NULL DEFAULT \'a\';')
		auto('ALTER TABLE "a" DROP CONSTRAINT "c";')
		auto('ALTER TABLE "a" ENABLE ROW LEVEL SECURITY;')
		auto('ALTER TABLE "a" ALTER COLUMN "b" DROP NOT NULL;')
		auto('ALTER TABLE "a" ALTER COLUMN "b" SET DEFAULT 1;')
		auto('ALTER TABLE "a" ADD COLUMN "unique_x" text;')
		auto('ALTER TABLE "a" ADD COLUMN "check_x" text, ADD COLUMN "references" text;')
	})

	it('UPDATE em CTE com WHERE em cada UPDATE continua passando', () => {
		auto(
			"WITH changed AS (UPDATE users SET role = 'x' WHERE id = 1 RETURNING id) UPDATE audit SET touched = true WHERE id IN (SELECT id FROM changed);",
		)
	})

	it('CREATE FUNCTION comum continua passando', () => {
		auto('CREATE FUNCTION f() RETURNS int AS $$ SELECT 1 $$ LANGUAGE sql;')
	})
})

describe('histórico: o veredito das migrations até a 0063 está travado', () => {
	const PASTA = join(import.meta.dir, '../../src/shared/db/drizzle/migrations')
	const ULTIMA_TRAVADA = 63
	const RETIDAS = [
		'0003_tie_usuario_to_auth_users',
		'0007_outstanding_spirit',
		'0010_red_puff_adder',
		'0014_worried_stingray',
		'0017_careless_shriek',
		'0019_slim_sentry',
		'0020_tricky_skaar',
		'0021_cron_lembretes_de_visita',
		'0023_many_roulette',
		'0024_prazo_de_acesso_colunas',
		'0026_prazo_de_acesso_check',
		'0028_evento_pedido_titular_append_only',
		'0030_cron_reconsulta_de_credito',
		'0031_limite_de_arquivo',
		'0032_conducao_direta',
		'0034_copia_dos_dados',
		'0035_simulacao_pdf',
		'0037_papel_no_auth',
		'0038_carteira_de_corretor_ativo',
		'0039_conformidade',
		'0040_renda_do_cliente',
		'0041_renda_sai_da_jornada',
		'0042_contracheque_fora_do_indice_unico',
		'0043_simulacao_sem_proponentes',
		'0045_origem_e_observacao_do_lead',
		'0050_lead_porta_de_entrada',
		'0051_dados_do_corretor_no_convite',
		'0052_analise_de_credito',
		'0054_triagem_do_lead',
		'0055_envio_de_lead',
		'0057_vgv_e_comissao',
		'0058_follow_up_mensal',
		'0060_pedido_do_lead_da_captura',
		'0061_metas_de_venda',
		'0062_vendedor_da_venda',
		'0063_marcos_da_assinatura',
	]

	it('26 passam sozinhas e exatamente 36 ficam retidas', () => {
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

describe('a 0074 dos termos (task 29, frente 3)', () => {
	it('só acrescenta colunas anuláveis: o release aplica sozinho', () => {
		const sql = readFileSync(
			join(import.meta.dir, '../../src/shared/db/drizzle/migrations/0074_termos_aceitos.sql'),
			'utf8',
		)
		expect(classifyMigration(sql)).toEqual({ verdict: 'auto', reasons: [] })
	})
})

describe('a 0077 da pré-análise (task 106.5, E-2)', () => {
	it('cria a tabela com FK, índice único e RLS na mesma migration: o release aplica sozinho', () => {
		const sql = readFileSync(
			join(import.meta.dir, '../../src/shared/db/drizzle/migrations/0077_pre_analise.sql'),
			'utf8',
		)
		expect(sql).toMatch(/CREATE UNIQUE INDEX "[a-z_]+" ON "pre_analise"/)
		expect(sql).toContain('ALTER TABLE "pre_analise" ENABLE ROW LEVEL SECURITY')
		expect(classifyMigration(sql)).toEqual({ verdict: 'auto', reasons: [] })
	})
})
