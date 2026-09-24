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

