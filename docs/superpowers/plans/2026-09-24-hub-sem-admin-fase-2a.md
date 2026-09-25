# Hub sem admin · Fase 2A — o papel Dono · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `DONO` substitui `ADMIN_GERAL` e `ADMIN_IMOVEIS` na API e no site: o enum, a varredura de `papeis` de todos os usecases, os quatro escopos, a migration de usuários/convites/Auth e a tolerância do token antigo.

**Architecture:** O papel sai do enum `Papel`, e o `tsc` aponta cada uso — a varredura é feita de uma vez, módulo a módulo, com a regra da spec: escrita de operação sobre cliente perde o admin e fica com o corretor; leitura e tarefa da casa trocam `ADMIN_GERAL` por `DONO`. Quem decide o papel da requisição é o banco (`buscarPerfilNoBanco`, `Authentication.ts:52-55`), então a migration `0035` (usuário, convite e `auth.users` na mesma transação) basta, e o `verifyToken` só precisa continuar aceitando `ADMIN_GERAL` como papel *conhecido* num token emitido antes do deploy.

**Tech Stack:** Bun, TypeScript, Hono, Drizzle (Postgres/Supabase), tsyringe-neo, Next 16 (site), `bun:test`.

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md` (seções "Papéis", "O que muda no domínio", "Migração de dados", "Fases" item 2).

## Onde esta fase entra

- **Base:** `main` depois do merge da PR #75 (A14 + B16). A #75 deixa `DetalheDoCliente` com `[ADMIN_GERAL, CORRETOR]` e `/dwhub/clientes/[id]` e `/dwhub/clientes/novo` com `['ADMIN_GERAL', 'CORRETOR']`; este plano parte desses valores.
- **Entrega:** como a fase 1, as PRs 2A–2E entram numa branch de integração (`integracao/fase-2`) e chegam à `main` numa PR só. A 2A sozinha deixa telas de admin com botões que a API passa a recusar (A02, A06, A14 com seletor); elas saem na 2E e as do Dono entram na 2D. Não fazer deploy da 2A isolada.
- **Fora da 2A:** `TransferirCarteira` e desativar com destino (2B); distribuição do cliente do app e os avisos novos (2C); telas e navbar do Dono (2D); remoção de telas e leituras órfãs (2E). A 2A troca o que o `tsc` obriga e o que a spec põe no papel, sem tela nova.

## Global Constraints

- Papéis depois: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `DONO`. `PAPEIS_INTERNOS` = `CORRETOR, CORRESPONDENTE, DONO`.
- "Ver não é agir": o Dono tem alcance total nos escopos (o que o `ADMIN_GERAL` tem hoje), e o que o impede de operar é a lista `papeis` de cada escrita, que não o inclui.
- O Dono escreve só: equipe, redistribuição de processos, G05, auditoria (leitura), pedidos do titular, estoque, aprovar/recusar solicitação (liberação de acesso), cancelar negociação em `CONTRATO_ASSINADO` (`CancelarNegociacao`, regra já existente).
- Revisão de documento (`AprovarDocumento`, `DevolverDocumento`, `ListarParaRevisao`) é só `[CORRESPONDENTE]`.
- `ADMIN_IMOVEIS` **não** vira Dono. A migration falha se houver usuário ativo ou convite pendente (`aceito_em is null and expira_em > now()`) com esse papel.
- A migration falha se houver solicitação `PENDENTE` de `TROCA_DE_UNIDADE` ou `CANCELAMENTO`.
- `acesso_negado` e `evento_auditoria` são append-only e guardam o papel da época: não se tocam.
- O enum `TipoSolicitacao` mantém os três valores.
- Testes da API rodam de dentro de `packages/api` (`bun test`), nunca da raiz — o `.env` da raiz aponta para o Supabase remoto (ver `CLAUDE.md`). Migration local: `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts`.
- Import de token de DI mantém o `// biome-ignore lint/style/useImportType`. `biome check --write` só nos caminhos tocados.
- Commits em inglês, sem trailer `Co-Authored-By`.

## Review Focus

1. **Admin logado antes do deploy** — token com `app_metadata.papel = 'ADMIN_GERAL'` precisa continuar autenticando; o papel efetivo vem do banco, já `DONO`. Teste na Task 1.
2. **Token com `ADMIN_IMOVEIS`** — recusado como papel desconhecido (401), nunca promovido. Teste na Task 1.
3. **Linha antiga com papel que sumiu** — usuário inativo ou convite expirado com `ADMIN_IMOVEIS` não pode derrubar a lista da equipe nem o login de ninguém. Teste na Task 2 (migration deixa a linha) e na Task 6 (`ListarEquipe` com essa linha).
4. **Dono tenta operar** — escrita de cliente (ex.: `AbrirLead`, `CadastrarCliente`, `IniciarNegociacao`) responde `NAO_AUTORIZADO`; o cancelamento em `CONTRATO_ASSINADO` continua passando. Testes nas Tasks 4 e 6.
5. **Migration rodada duas vezes / sem schema `auth`** — idempotente, e não quebra num Postgres sem `auth.users`. Teste na Task 2.

---

## Mapa da varredura

Cada linha da API com `ADMIN_GERAL`/`ADMIN_IMOVEIS` hoje (fora de teste), e o destino. A Task dona está entre colchetes.

| Arquivo | Hoje | Depois |
|---|---|---|
| `shared/auth/Papel.ts` | enum + `PAPEIS_INTERNOS` com os dois admins | `DONO`; sem admins [T1] |
| `cliente/objects/EscopoDeClientes.ts:20,32` | `ADMIN_GERAL` → TODOS; `ADMIN_IMOVEIS` → NENHUM | `DONO` → TODOS; caso `ADMIN_IMOVEIS` sai [T3] |
| `negociacao/objects/EscopoDeNegociacoes.ts:20,27` | idem | `DONO` → TODAS [T3] |
| `documento/objects/AcessoAoDocumento.ts:78,82` | `SIM('ADMIN')`; imóveis `NAO` | `DONO` → `SIM('DONO')` [T3] |
| `financiamento/usecases/carregarProcesso.ts:26` | `ADMIN_GERAL` alcança | `DONO` alcança [T3] |
| `interesse/usecases/{Encerrar,Avancar,Listar}Interesse(s).ts` | `[CORRETOR, ADMIN_GERAL]` | Encerrar/Avancar `[CORRETOR]`; Listar `[CORRETOR, DONO]` [T4] |
| `visita/usecases/{Reagendar,RegistrarDesfecho,Cancelar,Agendar}*.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `visita/usecases/ListarVisitas.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR, DONO]` [T4] |
| `lead/usecases/{LiberarContinuacao,RegistrarContato,EncerrarSemPossibilidade,AbrirLead}.ts` | `[ADMIN_GERAL, CORRETOR]` | `[CORRETOR]` [T4] |
| `lead/usecases/ListarLeads.ts` | `[ADMIN_GERAL, CORRETOR, CORRESPONDENTE]` | `[DONO, CORRETOR, CORRESPONDENTE]` [T4] |
| `cliente/usecases/CadastrarCliente.ts:84` | `[ADMIN_GERAL, CORRETOR]` | `[CORRETOR]`; `corretorId` sai do input [T4] |
| `cliente/usecases/{ObterCliente,ListarClientes}.ts` | admin + corretor + correspondente | `DONO` no lugar [T5] |
| `negociacao/usecases/{IniciarNegociacao,AvancarEtapa}.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `negociacao/usecases/{ListarNegociacoes,ObterNegociacao}.ts` | `[CORRETOR, CORRESPONDENTE, ADMIN_GERAL]` | `DONO` no lugar [T5] |
| `documento/usecases/{ConfirmarAnexo,IniciarAnexo}.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `documento/usecases/{AprovarDocumento,DevolverDocumento}.ts` | `[CORRESPONDENTE, ADMIN_GERAL]` | `[CORRESPONDENTE]` [T6] |
| `documento/usecases/ListarParaRevisao.ts:36,50` | `[CORRESPONDENTE, ADMIN_GERAL]`, admin sem recorte | `[CORRESPONDENTE]`, recorte sempre [T6] |
| `documento/usecases/{ListarDocumentosDoCliente,ObterDocumento,BaixarDocumento}.ts` | admin + corretor + correspondente | `DONO` no lugar [T5] |
| `documento/usecases/ListarEventos.ts:50` | `[ADMIN_GERAL]` | `[DONO]` [T5] |
| `financiamento/usecases/ListarPendencias.ts` | `[CORRETOR, ADMIN_GERAL]` | `[CORRETOR]` [T4] |
| `financiamento/usecases/{ObterProcesso,ListarProcessos}.ts` | `[CORRESPONDENTE, ADMIN_GERAL]` | `[CORRESPONDENTE, DONO]` [T5] |
| `solicitacao/usecases/{Aprovar,Recusar}Solicitacao.ts` | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `solicitacao/usecases/ListarSolicitacoes.ts:42,57` | `[CORRETOR, ADMIN_GERAL]`, admin vê todas | `[CORRETOR, DONO]`, Dono vê todas [T6] |
| `conducao/papeis.ts` `PAPEL_DO_DONO` | `ADMIN_GERAL` | `DONO` [T6] |
| `regra/papeis.ts` `QUEM_CONFIGURA` | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `titular/papeis.ts` `QUEM_ATENDE_O_TITULAR` | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `estoque/usecases/index.ts:70` `admin` | `[ADMIN_GERAL, ADMIN_IMOVEIS]` | `[DONO]` (renomear a constante para `dono`) [T6] |
| `equipe/usecases/*` (`Convidar`, `Listar`, `Desativar`, `EditarPermissoes`, `RedistribuirProcessos`) | `[ADMIN_GERAL]` | `[DONO]` [T6] |
| `equipe/usecases/DefinirDisponibilidade.ts:38,49` | `[CORRESPONDENTE, ADMIN_GERAL]`; admin edita qualquer um | `[CORRESPONDENTE, DONO]`; Dono edita qualquer um [T6] |
| `equipe/errors/index.ts:26`, `handlers/internal.ts:53,56`, `DesativarUsuario.ts:41-45`, `EditarPermissoes.ts:51` | `ULTIMO_ADMIN_GERAL` | `ULTIMO_DONO` [T6] |
| `equipe/repositories/{Drizzle,Mock}UsuarioRepository.ts` `travarAdminsGeraisAtivos` | filtra `ADMIN_GERAL` | `travarDonosAtivos`, filtra `DONO` [T6] |
| `shared/notificacao/regras.ts:67,430` | admins ativos | donos ativos (`administradoresAtivos` → `donosAtivos`) [T6] |
| `hub/usecases/*` leituras do admin (`VisaoGeralAdmin`, `FilaDeLeads`, `CarteiraDeClientes`, `ClientePorCpf`, `DetalheDoCliente`, `ListaDeNegociacoes`, `DetalheDaNegociacao`, `FilaDeProcessos`, `DetalheDoProcesso`, `EquipeComCarga`, `TrilhaDeAuditoria`) | `ADMIN_GERAL` | `DONO` no lugar — as que a spec tira saem na 2E, não aqui [T5] |
| `hub/usecases/{EstoquePorEmpreendimento,UnidadesDoEmpreendimento}.ts` | `[ADMIN_GERAL, ADMIN_IMOVEIS, CORRETOR]` | `[DONO, CORRETOR]` [T5] |
| `hub/repositories/DrizzleLeiturasDoHub.ts:1062,1073,1097` (SQL cru) | `'ADMIN_GERAL', 'ADMIN_IMOVEIS'` | `'DONO'` [T5] |
| comentários (`MeuPerfil.ts:27`, `ListarEventos.ts:38`, `IniciarNegociacao.ts:92`, `titular/papeis.ts:6`, `EstoquePorEmpreendimento.ts:39`) | citam o admin | citam o Dono [na Task do arquivo] |

---

### Task 1: O enum e a tolerância do token

**Files:**
- Modify: `packages/api/src/shared/auth/Papel.ts`
- Modify: `packages/api/src/shared/auth/verifyToken.ts:75-79`
- Modify: `packages/api/tests/support/semear.ts` (o usuário `ADMIN_ID` nasce `DONO`)
- Test: `packages/api/src/shared/auth/verifyToken.test.ts`

**Interfaces:**
- Produces: `Papel.DONO = 'DONO'`; `PAPEIS_INTERNOS = [CORRETOR, CORRESPONDENTE, DONO]`; `verifyToken` devolve `papel: Papel.DONO` para token com `ADMIN_GERAL`.

- [ ] **Step 1: Write the failing tests** — no fim do `describe('verifyToken')`:

```ts
	/** Hub sem admin, fase 2: token emitido antes da migration ainda diz ADMIN_GERAL. */
	it('aceita o ADMIN_GERAL de um token antigo como Dono', async () => {
		const token = await assinar({ sub: ID, email: 'dono@dw.com', app_metadata: { papel: 'ADMIN_GERAL' } })
		expect((await verifyToken(token)).papel).toBe(Papel.DONO)
	})

	it('recusa ADMIN_IMOVEIS, que não vira Dono', async () => {
		const token = await assinar({ sub: ID, email: 'x@dw.com', app_metadata: { papel: 'ADMIN_IMOVEIS' } })
		const { error } = await tryCatchAsync(() => verifyToken(token))
		expect(codigo(error)).toBe('NAO_AUTENTICADO')
	})

	it('aceita DONO', async () => {
		const token = await assinar({ sub: ID, email: 'dono@dw.com', app_metadata: { papel: 'DONO' } })
		expect((await verifyToken(token)).papel).toBe(Papel.DONO)
	})
```

- [ ] **Step 2: Run to verify they fail**

Run (de `packages/api`): `bun test src/shared/auth/verifyToken.test.ts`
Expected: FAIL — `Papel.DONO` é `undefined`.

- [ ] **Step 3: Implement**

`Papel.ts`:

```ts
export enum Papel {
	CLIENTE = 'CLIENTE',
	CORRETOR = 'CORRETOR',
	CORRESPONDENTE = 'CORRESPONDENTE',
	/** Cuida da casa e vê todos os clientes, só leitura (spec hub-sem-admin, decisões 10 e 11). */
	DONO = 'DONO',
}

/** Perfis que operam o Hub. O cliente só usa o app. */
export const PAPEIS_INTERNOS = [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.DONO] as const
```

`verifyToken.ts`, no lugar das linhas 75-77:

```ts
	const metadata = payload.app_metadata
	const bruto = payload.papel ?? (isRecord(metadata) ? metadata.papel : undefined)
	/**
	 * Tolerância da fase 2 (spec hub-sem-admin, "Migração de dados"): o token emitido antes da
	 * migration `0035` ainda diz `ADMIN_GERAL` até a sessão renovar. O papel que vale é o do banco
	 * (`Authentication.ts`); aqui só não pode ser recusado como desconhecido. Sai numa PR posterior.
	 * `ADMIN_IMOVEIS` não entra: a migration não deixa nenhum ativo.
	 */
	const papel = bruto === 'ADMIN_GERAL' ? Papel.DONO : bruto
	if (!isPapel(papel)) throw naoAutenticado('token sem papel conhecido')
```

Importar `Papel` junto de `isPapel`. Em `tests/support/semear.ts`, trocar `papel: Papel.ADMIN_GERAL` do usuário `ADMIN_ID` por `papel: Papel.DONO` (e o nome/e-mail do seed, se disserem "admin", ficam — só o papel importa).

- [ ] **Step 4: Run to verify they pass**

Run: `bun test src/shared/auth/verifyToken.test.ts`
Expected: PASS. (O `tsc` do pacote fica vermelho até a Task 7 — esperado.)

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/shared/auth packages/api/tests/support/semear.ts
git commit -m "feat(auth): DONO replaces ADMIN_GERAL and ADMIN_IMOVEIS; old ADMIN_GERAL tokens still authenticate"
```

---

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

### Task 3: Os quatro escopos

**Files:**
- Modify: `packages/api/src/cliente/objects/EscopoDeClientes.ts:19-33`
- Modify: `packages/api/src/negociacao/objects/EscopoDeNegociacoes.ts:19-28`
- Modify: `packages/api/src/documento/objects/AcessoAoDocumento.ts:77-83` (e o tipo do motivo, onde `'ADMIN'` está declarado)
- Modify: `packages/api/src/financiamento/usecases/carregarProcesso.ts:26`
- Test: os `.test.ts` ao lado de cada um (`EscopoDeClientes.test.ts`, `EscopoDeNegociacoes.test.ts`, `AcessoAoDocumento.test.ts`; se algum não existir, criar)

**Interfaces:**
- Consumes: `Papel.DONO`.
- Produces: `escopoDe({papel: DONO})` → `{ tipo: 'TODOS' }`; `escopoDeNegociacoes` → `{ tipo: 'TODAS' }`; `alcanca` → `SIM('DONO')`; `carregarProcesso` aceita o Dono.

- [ ] **Step 1: Write the failing tests** (um por arquivo; nos testes existentes, trocar todo `Papel.ADMIN_GERAL` por `Papel.DONO` e apagar os casos de `ADMIN_IMOVEIS`)

```ts
it('o Dono vê todos os clientes (decisão 11)', () => {
	expect(escopoDe({ id: 'd', email: 'd@dw.com', papel: Papel.DONO })).toEqual({ tipo: 'TODOS' })
})
```

```ts
it('o Dono vê todas as negociações', () => {
	expect(escopoDeNegociacoes({ id: 'd', email: 'd@dw.com', papel: Papel.DONO })).toEqual({ tipo: 'TODAS' })
})
```

```ts
it('o Dono alcança qualquer documento, e o motivo diz que foi ele', () => {
	expect(alcanca({ id: 'd', email: 'd@dw.com', papel: Papel.DONO }, contexto)).toEqual(SIM('DONO'))
})
```

(`contexto` e `SIM` como já usados no arquivo de teste do `AcessoAoDocumento`.)

- [ ] **Step 2: Run to verify they fail**

Run: `bun test src/cliente/objects src/negociacao/objects src/documento/objects`
Expected: FAIL — `papelDesconhecido` para `DONO`.

- [ ] **Step 3: Implement**

Nos dois escopos, o caso `ADMIN_GERAL` vira `DONO` com o mesmo retorno, e o `case Papel.ADMIN_IMOVEIS:` sai (o comentário "o de imóveis cuida do estoque" sai junto; o do `CLIENTE` fica). Em `AcessoAoDocumento`:

```ts
		/** O Dono vê todos os clientes, só leitura (decisão 11); o download dele segue auditado. */
		case Papel.DONO:
			return SIM('DONO')
```

e o bloco `ADMIN_IMOVEIS` sai. Trocar `'ADMIN'` por `'DONO'` na união do motivo. Buscar consumidores do motivo: `grep -rn "'ADMIN'" packages/api/src packages/site` — o rótulo da auditoria no site (`AuditoriaConectada.tsx`) ganha `DONO: 'Dono'` mantendo `ADMIN` (eventos antigos ainda o têm). Em `carregarProcesso.ts:26`: `u.papel === Papel.DONO ||`.

- [ ] **Step 4: Run to verify they pass**

Run: `bun test src/cliente/objects src/negociacao/objects src/documento/objects src/financiamento`
Expected: PASS nos arquivos de escopo. Testes de usecase que ainda usam o ator admin podem falhar — são das Tasks 4–6.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/cliente/objects packages/api/src/negociacao/objects packages/api/src/documento/objects packages/api/src/financiamento/usecases/carregarProcesso.ts packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git commit -m "feat(api): the Dono gets the admin's full reach in the four scopes"
```

---

### Task 4: Escrita de operação perde o admin

**Files (papeis, conforme o Mapa):**
- `interesse/usecases/{EncerrarInteresse,AvancarInteresse,ListarInteresses}.ts`
- `visita/usecases/{ReagendarVisita,RegistrarDesfecho,CancelarVisita,AgendarVisita,ListarVisitas}.ts`
- `lead/usecases/{LiberarContinuacao,RegistrarContato,EncerrarSemPossibilidade,AbrirLead,ListarLeads}.ts`
- `cliente/usecases/CadastrarCliente.ts`
- `negociacao/usecases/{IniciarNegociacao,AvancarEtapa}.ts`
- `documento/usecases/{ConfirmarAnexo,IniciarAnexo}.ts`
- `financiamento/usecases/ListarPendencias.ts`
- Tests: os `.test.ts` desses módulos

**Interfaces:**
- Consumes: `Papel.DONO`, os escopos da Task 3.
- Produces: `CadastrarClienteInputSchema` sem `corretorId`; o erro `CORRETOR_INVALIDO` deixa de ser lançado pelo cadastro.

- [ ] **Step 1: Write the failing tests** — um por módulo, no arquivo de teste principal do módulo, no molde:

```ts
/** Hub sem admin: o Dono vê, não opera (decisão 11). */
it('o Dono não abre lead', async () => {
	const c = await criarCliente({ corretorId: CORRETOR_ID })
	expect(await erroDe(bed.resolve<AbrirLead>(AbrirLead).execute({ clienteId: c.id }, dono))).toMatchObject({
		code: 'NAO_AUTORIZADO',
	})
})
```

com `const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }`. Fazer o equivalente para `CadastrarCliente` (input do pen), `IniciarNegociacao`, `AgendarVisita`, `AvancarInteresse` e `IniciarAnexo` — um teste por módulo basta, porque a regra é a lista `papeis`, igual em todos. E nas leituras que ficam com o Dono, um teste de leitura:

```ts
it('o Dono lista as visitas de qualquer carteira', async () => {
	const lidas = await bed.resolve<ListarVisitas>(ListarVisitas).execute({}, dono)
	expect(Array.isArray(lidas.visitas)).toBe(true)
})
```

(ajustar o formato de saída ao `OutputSchema` de cada leitura).

**Os testes existentes que usam o admin como ator de escrita** (`grep -rln "ADMIN_GERAL" src/{interesse,visita,lead,cliente,negociacao,documento,financiamento} --include=*.test.ts`): trocar o ator para o corretor da carteira (`CORRETOR_ID` com `Papel.CORRETOR`). Onde o teste existia para provar "o admin alcança cliente de outro corretor", ele vira o teste de recusa do Dono acima. No `CadastrarCliente.test.ts`, apagar os casos de "admin escolhe corretor" e "admin sem corretor → `CORRETOR_INVALIDO`".

- [ ] **Step 2: Run to verify they fail**

Run: `bun test src/interesse src/visita src/lead src/cliente src/negociacao src/documento src/financiamento`
Expected: os testes novos de recusa FALHAM (o Dono ainda não está em lista nenhuma e cai em `NAO_AUTORIZADO`?) — **atenção:** como `DONO` não está em nenhuma lista ainda, a recusa já passa. O teste que prova a Task é o de leitura do Dono, que FALHA com `NAO_AUTORIZADO`. Confirmar que os testes de leitura falham antes de seguir.

- [ ] **Step 3: Implement** — aplicar a coluna "Depois" do Mapa em cada arquivo. No `CadastrarCliente.ts`:

```ts
	override readonly papeis = [Papel.CORRETOR] as const
```

tirar `corretorId` do `CadastrarClienteInputSchema` e trocar `corretorResponsavel` por:

```ts
	/** A14 é só do corretor (spec hub-sem-admin): o cliente nasce na carteira de quem cadastra. */
	private corretorResponsavel(ctx: ExecutionContext): string {
		return ctx.usuario!.id
	}
```

ajustando as duas chamadas. `CORRETOR_DE_OUTRA_CARTEIRA` e `CORRETOR_INVALIDO` saem do mapa de erros do handler de `POST /clientes` se só o cadastro os usava (`grep -rn "CORRETOR_INVALIDO\|CORRETOR_DE_OUTRA_CARTEIRA" packages/api/src`). Atualizar o comentário de `IniciarNegociacao.ts:92` ("para o Dono os dois divergem" deixa de valer: só o corretor inicia — o comentário passa a dizer que quem chama é o dono do interesse).

- [ ] **Step 4: Run to verify they pass**

Run: `bun test src/interesse src/visita src/lead src/cliente src/negociacao src/documento src/financiamento`
Expected: PASS, salvo testes de revisão de documento (Task 6).

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/{interesse,visita,lead,cliente,negociacao,documento,financiamento}
git commit -m "feat(api): client operations are the broker's; the Dono reads, never operates"
```

---

### Task 5: Leituras trocam o admin pelo Dono

**Files (papeis, conforme o Mapa):**
- `cliente/usecases/{ObterCliente,ListarClientes}.ts`
- `negociacao/usecases/{ListarNegociacoes,ObterNegociacao}.ts`
- `documento/usecases/{ListarDocumentosDoCliente,ObterDocumento,BaixarDocumento,ListarEventos}.ts`
- `financiamento/usecases/{ObterProcesso,ListarProcessos}.ts`
- `hub/usecases/*` (lista no Mapa) e `hub/repositories/DrizzleLeiturasDoHub.ts:1062,1073,1097`
- Tests: `.test.ts` ao lado

**Interfaces:**
- Consumes: escopos da Task 3.
- Produces: toda leitura que o admin fazia, o Dono faz; `EquipeComCarga` com a aba `ADMINISTRADORES` contando `papel = 'DONO'` (o id da aba fica — a 2D decide o rótulo).

- [ ] **Step 1: Write the failing test** — no `DetalheDoCliente.test.ts` (após a #75), trocar `admin` por:

```ts
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }
```

e usar `dono` em `ler`. No `EquipeComCarga` (teste da A11):

```ts
it('a aba de administradores conta os donos ativos', async () => {
	const tela = await bed.resolve<EquipeComCarga>(EquipeComCarga).execute({}, dono)
	expect(tela.contagem.ADMINISTRADORES).toBe(1)
})
```

Nos demais testes de leitura da lista, `Papel.ADMIN_GERAL` → `Papel.DONO` (é troca de nome: o comportamento esperado é o mesmo).

- [ ] **Step 2: Run to verify it fails**

Run: `bun test src/hub src/cliente src/negociacao src/documento src/financiamento`
Expected: FAIL com `NAO_AUTORIZADO` nas leituras.

- [ ] **Step 3: Implement** — coluna "Depois" do Mapa. No SQL cru de `DrizzleLeiturasDoHub.ts`:

```ts
				count(*) filter (where ativo and papel = 'DONO')::int as "ADMINISTRADORES",
```

```ts
	ADMINISTRADORES: sql`ativo and papel = 'DONO'`,
```

e na linha 1097 o terceiro ramo do ternário passa a `'DONO'`.

- [ ] **Step 4: Run to verify it passes**

Run: `bun test src/hub src/cliente src/negociacao src/documento src/financiamento`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/{hub,cliente,negociacao,documento,financiamento}
git commit -m "feat(api): every admin read is the Dono's"
```

---

### Task 6: As tarefas da casa e a revisão de documento

**Files (conforme o Mapa):**
- `equipe/**` (usecases, errors, handlers, repositories), `estoque/usecases/index.ts`, `regra/papeis.ts`, `titular/papeis.ts`, `conducao/papeis.ts`
- `solicitacao/usecases/{AprovarSolicitacao,RecusarSolicitacao,ListarSolicitacoes}.ts`
- `documento/usecases/{AprovarDocumento,DevolverDocumento,ListarParaRevisao}.ts`
- `shared/notificacao/regras.ts:60-68,425-433`
- Tests: `.test.ts` ao lado

**Interfaces:**
- Produces: erro `ULTIMO_DONO` (409) no lugar de `ULTIMO_ADMIN_GERAL`; `UsuarioRepository.travarDonosAtivos(tx)`; `garantirQueNaoEOUltimoDono(...)`; `donosAtivos(tx)` em `regras.ts`.

- [ ] **Step 1: Write the failing tests**

`DesativarUsuario.test.ts` (renomear o caso existente do último admin):

```ts
it('não desativa o último Dono', async () => {
	expect(await erroDe(desativar(ADMIN_ID, dono))).toMatchObject({ code: 'ULTIMO_DONO' })
})
```

`ListarParaRevisao.test.ts`:

```ts
/** Revisão de documento é do correspondente (spec, "Documento"). */
it('o Dono não revisa documento', async () => {
	expect(await erroDe(bed.resolve<ListarParaRevisao>(ListarParaRevisao).execute({}, dono))).toMatchObject({
		code: 'NAO_AUTORIZADO',
	})
})
```

`CancelarNegociacao.test.ts` (Review Focus 4): o caso que hoje usa `PAPEL_DO_DONO` como ator em `CONTRATO_ASSINADO` passa a montar o ator com `Papel.DONO` e continua esperando sucesso.

`ListarEquipe.test.ts` (Review Focus 3):

```ts
it('uma conta antiga ADMIN_IMOVEIS, inativa, não derruba a lista', async () => {
	await db.execute(sql`update usuario set papel = 'ADMIN_IMOVEIS', ativo = false where id = ${OUTRO_CORRETOR}`)
	const lida = await bed.resolve<ListarEquipe>(ListarEquipe).execute({}, dono)
	expect(lida.equipe.some(m => m.id === OUTRO_CORRETOR)).toBe(false)
})
```

Nos demais testes de `equipe`, `estoque`, `regra`, `titular`, `solicitacao`, `conducao` e `notificacao`: `Papel.ADMIN_GERAL` → `Papel.DONO`; `ADMIN_IMOVEIS` como ator do estoque → `DONO`; casos que provavam "o de imóveis não vê X" saem.

- [ ] **Step 2: Run to verify they fail**

Run: `bun test src/equipe src/estoque src/regra src/titular src/solicitacao src/conducao src/documento src/shared/notificacao`
Expected: FAIL.

- [ ] **Step 3: Implement** — coluna "Depois" do Mapa, mais:

`ListarParaRevisao.ts` — sem o ramo do admin, o recorte é sempre o do correspondente:

```ts
		const recorte = {
			negociacaoIds: await this.negociacoes.findIdsDoCorrespondente(usuario.id, ctx.tx),
			clienteIdsDoOnboarding: await this.negociacoes.findClienteIdsComNegociacaoAtiva(
				{ tipo: 'DO_CORRESPONDENTE', correspondenteId: usuario.id },
				ctx.tx,
			),
		}
```

(conferir se o repositório aceita `recorte` obrigatório; se o tipo for `recorte?: …`, deixar como está e só passar sempre.)

`DesativarUsuario.ts`:

```ts
export async function garantirQueNaoEOUltimoDono(
	usuarios: UsuarioRepository,
	alvo: Usuario,
	transaction: Transaction,
): Promise<void> {
	if (alvo.papel !== Papel.DONO || !alvo.ativo) return

	const ativos = await usuarios.travarDonosAtivos(transaction)
	if (ativos.length <= 1) {
		throw new BaseError<ApplicationErrors>('ULTIMO_DONO')
	}
}
```

`EditarPermissoes.ts:50-53`: `if (input.papel !== Papel.DONO) await garantirQueNaoEOUltimoDono(...)`, comentário "Rebaixar o último Dono deixa a casa sem Dono". Renomear `travarAdminsGeraisAtivos` no token abstrato, no Drizzle (`eq(usuarioTable.papel, Papel.DONO)`) e no Mock. `errors/index.ts` e `handlers/internal.ts:53,56`: `ULTIMO_DONO`. No site, `grep -rn "ULTIMO_ADMIN_GERAL" packages/site` e trocar a mensagem por "É o último Dono. Promova outra pessoa antes."

`regras.ts`: renomear `administradoresAtivos` → `donosAtivos` com `eq(usuario.papel, Papel.DONO)`, nas duas consultas; comentários "administradores gerais" → "donos".

`estoque/usecases/index.ts:70`: `const dono = [Papel.DONO] as const` e trocar os usos de `admin` no arquivo.

- [ ] **Step 4: Run to verify they pass**

Run: `bun test src/equipe src/estoque src/regra src/titular src/solicitacao src/conducao src/documento src/shared/notificacao`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src packages/site
git commit -m "feat(api): team, stock, rules, data subject requests and approvals are the Dono's; document review is the correspondent's"
```

---

### Task 7: O site fala Dono, e a varredura fecha

**Files:**
- Modify: `packages/site/lib/hub/perfil.ts:9`, `lib/papeis.ts`, `app/dwhub/sem-permissao/mapaPapeis.ts`, `app/dwhub/sem-permissao/page.tsx:22,28` (comentários), `lib/hub/papeis.ts`, `components/hub/admin/rotulosDoPedido.ts:64`, `components/hub/admin/conectadas/PedidoDoTitularConectada.tsx:309`, `app/dwhub/(protegido)/page.tsx:16`
- Modify: todo `ExigePapel` com admin (lista abaixo)
- Test: `packages/site/lib/papeis.test.ts` (criar)

**Interfaces:**
- Produces: `Perfil['papel']` = `'CORRETOR' | 'CORRESPONDENTE' | 'DONO'`; `papelLegivel('DONO') === 'Dono'`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'bun:test'
import { PAPEL_LEGIVEL as DA_SIDEBAR, papelLegivel } from './papeis'
import { PAPEL_LEGIVEL as DO_SEM_PERMISSAO } from '../app/dwhub/sem-permissao/mapaPapeis'

describe('papéis na tela', () => {
	it('o Dono tem nome, e os administradores não existem mais', () => {
		expect(papelLegivel('DONO')).toBe('Dono')
		expect(Object.keys(DA_SIDEBAR).sort()).toEqual(['CORRESPONDENTE', 'CORRETOR', 'DONO'])
	})

	/** As duas cópias são congeladas de propósito (ver o comentário delas); têm de continuar iguais. */
	it('as duas cópias dizem o mesmo', () => {
		expect(DO_SEM_PERMISSAO).toEqual(DA_SIDEBAR)
	})
})
```

- [ ] **Step 2: Run to verify it fails**

Run (de `packages/site`): `bun test lib/papeis.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Nos dois `PAPEL_LEGIVEL`:

```ts
export const PAPEL_LEGIVEL: Record<string, string> = {
	CORRETOR: 'Corretor',
	CORRESPONDENTE: 'Correspondente',
	DONO: 'Dono',
}
```

(o comentário "Mesmos 4 papéis" vira "Mesmos 3".) `perfil.ts`: `papel: 'CORRETOR' | 'CORRESPONDENTE' | 'DONO'`. `(protegido)/page.tsx:16`: `perfil?.papel === 'DONO'`. `lib/hub/papeis.ts`: `['DONO']` e o comentário sem "na fase 2". `rotulosDoPedido.ts:64`: `export const QUEM_ATENDE_O_TITULAR: 'DONO'[] = ['DONO']`. `PedidoDoTitularConectada.tsx:309`: chave `DONO: 'Dono'` (manter `ADMIN_GERAL: 'administração'` se o mapa rotula eventos antigos; conferir o uso antes).

`ExigePapel` — a regra: leitura/casa `ADMIN_GERAL` → `DONO`; `ADMIN_IMOVEIS` sai; A14 só corretor:

| Página | Depois |
|---|---|
| `alertas/page.tsx` | `['CORRETOR', 'CORRESPONDENTE', 'DONO']` |
| `auditoria/page.tsx`, `equipe/page.tsx` | `['DONO']` |
| `clientes/page.tsx` | `['DONO', 'CORRESPONDENTE', 'CORRETOR']` |
| `clientes/[id]/page.tsx` | `['DONO', 'CORRETOR']` |
| `clientes/novo/page.tsx` | `['CORRETOR']` (e `quem="CORRETOR"` fixo em `NovoClienteConectada`) |
| `financiamentos/page.tsx`, `financiamentos/[id]/page.tsx` | `['DONO', 'CORRESPONDENTE']` (sai na 2E) |
| `imoveis/page.tsx` | `['DONO', 'CORRETOR']` |
| `imoveis/[empreendimentoId]/page.tsx` | `['DONO']` |
| `leads/page.tsx` | `['DONO', 'CORRETOR']` (a A02 do admin sai na 2E) |
| `negociacoes/page.tsx` | `['DONO']` (sai na 2E) |
| `negociacoes/[id]/page.tsx` | `['DONO', 'CORRETOR']` |

Nos ramos `perfil.papel === 'ADMIN_…'` dentro dessas páginas (`grep -rn "ADMIN_" packages/site/app packages/site/components packages/site/lib`), trocar por `'DONO'`.

- [ ] **Step 4: Run the whole verification**

De `packages/site`: `bun test lib && bunx tsc --noEmit -p .`
De `packages/api`: `bunx tsc --noEmit -p . && bun test`
Da raiz: `grep -rn "ADMIN_GERAL\|ADMIN_IMOVEIS" packages/api/src packages/site/app packages/site/components packages/site/lib | grep -v "\.test\.ts"`
Expected: testes e `tsc` verdes; o grep só acha a tolerância do `verifyToken.ts`, a migration `0035`, e rótulos de evento antigo que você decidiu manter (listar cada um na PR). `bun fidelity --group corretor` e `--group admin` verdes (telas não mudaram; o grupo admin continua medindo as telas que a 2E apaga).

- [ ] **Step 5: Commit**

```bash
git add packages/site
git commit -m "feat(site): the Hub speaks Dono; the A14 is the broker's only"
```

---

## Depois da PR (fora do código)

- Antes do deploy da integração da fase 2: alguém com acesso ao Supabase remoto roda, **só leitura**, `select papel, ativo, count(*) from usuario group by 1,2`, `select papel, count(*) from convite where aceito_em is null and expira_em > now() group by 1` e `select tipo, count(*) from solicitacao where estado = 'PENDENTE' group by 1`, e resolve o que a migration recusa.
- PR posterior tira a tolerância do `verifyToken` (uma semana depois do deploy basta: a sessão do Supabase renova o token em uma hora).
