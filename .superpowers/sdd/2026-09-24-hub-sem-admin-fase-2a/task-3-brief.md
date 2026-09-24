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

