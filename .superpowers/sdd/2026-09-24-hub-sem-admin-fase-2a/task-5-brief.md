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

