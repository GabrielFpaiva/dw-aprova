### Task 2: A migration `0035_dono`

**Files:**
- Create (gerado): `packages/api/src/shared/db/drizzle/migrations/0035_dono.sql` + entrada no `meta/_journal.json`
- Test: `packages/api/src/equipe/migracaoDono.test.ts`

**Interfaces:**
- Consumes: `Papel.DONO` (Task 1).
- Produces: banco sem `ADMIN_GERAL` em `usuario`/`convite` pendente; `auth.users.raw_app_meta_data.papel` = `DONO` onde era `ADMIN_GERAL`.

- [ ] **Step 1: Generate the empty custom migration**

Run (de `packages/api`): `bun x drizzle-kit generate --custom --name=dono --config=drizzle.config.ts`
Expected: cria `0035_dono.sql` vazio e a entrada no journal. Não precisa de banco.

- [ ] **Step 2: Write the failing test**

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { db } from '@shared/db/drizzle'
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
	TABELAS,
	TestBed,
} from '@test/support'
import { sql } from 'drizzle-orm'

/** O corpo da 0035, rodado de novo por cima do banco de teste (que já a aplicou vazio de admins). */
const MIGRATION = readFileSync(
	join(import.meta.dir, '../shared/db/drizzle/migrations/0035_dono.sql'),
	'utf8',
)
const migrar = () => db.execute(sql.raw(MIGRATION.replaceAll('--> statement-breakpoint', '')))
async function umaNegociacao() {
	const c = await criarCliente({ corretorId: CORRETOR_ID })
	const u = await criarUnidade((await criarEmpreendimento()).id)
	return criarNegociacao({ clienteId: c.id, unidadeId: u.id, corretorId: CORRETOR_ID })
}
const papelDe = async (id: string) =>
	(await db.execute<{ papel: string }>(sql`select papel from usuario where id = ${id}`)).rows[0]?.papel

describe('migration 0035 · ADMIN_GERAL vira DONO', () => {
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
		const [c] = (await db.execute<{ papel: string }>(sql`select papel from convite where email = 'novo@dw.com'`)).rows
		expect(c?.papel).toBe('DONO')
	})

	it('o papel no Auth acompanha, quando existe o schema auth', async () => {
		await db.execute(sql`update usuario set papel = 'ADMIN_GERAL' where id = ${ADMIN_ID}`)
		await db.execute(sql`
			update auth.users set raw_app_meta_data = raw_app_meta_data || '{"papel":"ADMIN_GERAL"}'::jsonb
			where id = ${ADMIN_ID}`)
		await migrar()
		const [u] = (
			await db.execute<{ papel: string }>(sql`select raw_app_meta_data->>'papel' as papel from auth.users where id = ${ADMIN_ID}`)
		).rows
		expect(u?.papel).toBe('DONO')
	})

	it('rodar de novo não muda nada', async () => {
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
		await migrar()
		expect(await papelDe(ADMIN_ID)).toBe('DONO')
	})
})
```

As recusas usam `tryCatchAsync` em vez de `expect(...).rejects`: o bun 1.3.4 trava no `rejects` (PR #62).

- [ ] **Step 3: Run to verify it fails**

Run: `bun test src/equipe/migracaoDono.test.ts`
Expected: FAIL — o arquivo da migration está vazio, nada muda.

- [ ] **Step 4: Write the migration**

`0035_dono.sql`:

```sql
-- Hub sem admin, fase 2 (spec 2026-09-23-hub-sem-admin-design.md, "Migração de dados").
-- ADMIN_GERAL vira DONO em usuario, convite e no app_metadata do Auth, na mesma transação.
-- ADMIN_IMOVEIS não vira Dono: o Dono vê todos os clientes, e nem todo mundo com esse papel tem o
-- cargo. A migração recusa se sobrar algum ativo ou convite pendente — o admin decide pessoa a
-- pessoa antes. Também recusa com troca ou cancelamento pendente: o corretor faz isso direto desde
-- a fase 1, e aprovar uma antiga por SQL deixaria unidade presa.
-- acesso_negado e evento_auditoria guardam o papel da época e não se tocam.
DO $$
BEGIN
	IF EXISTS (SELECT 1 FROM usuario WHERE papel = 'ADMIN_IMOVEIS' AND ativo) THEN
		RAISE EXCEPTION 'Ainda há usuário ativo ADMIN_IMOVEIS: edite para DONO ou desative antes da fase 2';
	END IF;
	IF EXISTS (SELECT 1 FROM convite WHERE papel = 'ADMIN_IMOVEIS' AND aceito_em IS NULL AND expira_em > now()) THEN
		RAISE EXCEPTION 'Ainda há convite pendente ADMIN_IMOVEIS: revogue ou reconvide com outro papel';
	END IF;
	IF EXISTS (
		SELECT 1 FROM solicitacao
		WHERE estado = 'PENDENTE' AND tipo IN ('TROCA_DE_UNIDADE', 'CANCELAMENTO')
	) THEN
		RAISE EXCEPTION 'Ainda há solicitação de troca ou cancelamento pendente: decida antes da fase 2';
	END IF;

	UPDATE usuario SET papel = 'DONO' WHERE papel = 'ADMIN_GERAL';
	UPDATE convite SET papel = 'DONO' WHERE papel = 'ADMIN_GERAL' AND aceito_em IS NULL;

	-- Onde há Supabase Auth (a 0003 faz o mesmo teste). O banco decide o papel da requisição; o
	-- claim só precisa ser conhecido, e o verifyToken ainda tolera ADMIN_GERAL até a sessão renovar.
	IF EXISTS (
		SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users'
	) THEN
		UPDATE auth.users
		SET raw_app_meta_data = jsonb_set(raw_app_meta_data, '{papel}', '"DONO"')
		WHERE raw_app_meta_data->>'papel' = 'ADMIN_GERAL';
	END IF;
END
$$;
```

- [ ] **Step 5: Apply locally and run the test**

Run: `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts && bun test src/equipe/migracaoDono.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/shared/db/drizzle/migrations packages/api/src/equipe/migracaoDono.test.ts
git commit -m "feat(db): migrate ADMIN_GERAL to DONO in users, invites and Auth, refusing leftover ADMIN_IMOVEIS and pending requests"
```

---

