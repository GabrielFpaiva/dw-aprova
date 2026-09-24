# Task 3 Report — Os quatro escopos

## Implemented

- `EscopoDeClientes.escopoDe`: `case Papel.ADMIN_GERAL` → `case Papel.DONO` (same `{ tipo: 'TODOS' }` return). Removed the `case Papel.ADMIN_IMOVEIS:` line and its "o de imóveis cuida do estoque" comment; the `CLIENTE` case and comment stay.
- `EscopoDeNegociacoes.escopoDeNegociacoes`: same swap, `{ tipo: 'TODAS' }`. Removed `ADMIN_IMOVEIS`; comment trimmed to "O cliente usa o app, e lê a dele por outra rota."
- `AcessoAoDocumento`:
  - `MotivoDeAcesso['porque']` union: `'ADMIN'` → `'DONO'`.
  - `alcanca`: `case Papel.ADMIN_GERAL: return SIM('ADMIN')` and the whole `ADMIN_IMOVEIS` block replaced with exactly the brief's snippet:
    ```ts
    /** O Dono vê todos os clientes, só leitura (decisão 11); o download dele segue auditado. */
    case Papel.DONO:
        return SIM('DONO')
    ```
- `carregarProcesso.ts:26` (inside `carregarProcessoDoCliente`): `u.papel === Papel.ADMIN_GERAL ||` → `u.papel === Papel.DONO ||`.
- Both switches remain exhaustive (`default: return papelDesconhecido(usuario.papel)`), now enumerating exactly `DONO | CORRETOR | CORRESPONDENTE | CLIENTE`.

## Consumer grep and AuditoriaConectada.tsx

`grep -rn "'ADMIN'" packages/api/src packages/site` found, besides the file being edited:
- `packages/api/src/documento/usecases/ListarDocumentosDoCliente.ts:76` — a separate `z.enum([...])` (`MotivoDeAcessoSchema`), not type-linked to `AcessoAoDocumento`'s union. Out of my file list and explicitly Task 4–6 territory (a usecase still acting as admin); left untouched.
- `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx` — read in full. It has no `'ADMIN'` literal anywhere (the file maps `acao` strings to titles/icons; `papel` is passed through as a raw string with no label lookup). Nothing to change, so it is **not** in this commit, as instructed when it has nothing to change.

## Tests — TDD Evidence

**RED** (`bun test src/cliente/objects src/negociacao/objects src/documento/objects` from `packages/api`, before implementation, after editing only the three test files to use `Papel.DONO` and drop the `ADMIN_IMOVEIS` cases):

```
error: papel sem escopo definido: DONO
  at EscopoDeClientes.ts:46:55 (EscopoDeClientes.test.ts:17:10)
(fail) escopoDe > o Dono vê todos os clientes (decisão 11) [2.70ms]

error: papel sem regra de acesso a documento: DONO
  at AcessoAoDocumento.ts:141:67 (AcessoAoDocumento.test.ts:38:13)
(fail) AcessoAoDocumento > o Dono alcança qualquer documento, e o motivo diz que foi ele [0.15ms]

error: papel sem escopo de negociações: DONO
  at EscopoDeNegociacoes.ts:40:68 (EscopoDeNegociacoes.test.ts:9:10)
(fail) escopoDeNegociacoes > o Dono vê todas as negociações [0.11ms]

45 pass / 3 fail, 60 expect() calls, 48 tests across 7 files.
```

**GREEN** (same command, after implementation + `biome check --write` on touched files only):

```
bun test v1.3.14
48 pass
0 fail
63 expect() calls
Ran 48 tests across 7 files. [203.00ms]
```

**Broader run** (`bun test src/cliente/objects src/negociacao/objects src/documento/objects src/financiamento`):

```
258 pass
1 fail
490 expect() calls
Ran 259 tests across 12 files.
```

The one failure — `financiamento · HTTP e permissões > a query não amplia a fila do correspondente; outro dono não lê o detalhe` (`Financiamento.http.test.ts:120`, expects 200, got 404) — is pre-existing and out of scope: `tests/support/financiamento.ts:30` still builds `admin = { usuario: { ..., papel: Papel.ADMIN_GERAL } }`, and `Papel.ADMIN_GERAL` no longer exists in the enum (removed in an earlier task). That test support file and the usecase that consumes it are the "usecase tests that still act as the admin" the brief assigns to Tasks 4–6; not modified here.

`bunx biome check --write` on the 7 touched files: "Checked 7 files in 50ms. No fixes applied."

Final grep for leftovers (`ADMIN_GERAL|ADMIN_IMOVEIS|'ADMIN'`) across all 7 touched files: no matches.

## Files changed (commit `ba25f45`)

- `packages/api/src/cliente/objects/EscopoDeClientes.ts`
- `packages/api/src/cliente/objects/EscopoDeClientes.test.ts`
- `packages/api/src/negociacao/objects/EscopoDeNegociacoes.ts`
- `packages/api/src/negociacao/objects/EscopoDeNegociacoes.test.ts`
- `packages/api/src/documento/objects/AcessoAoDocumento.ts`
- `packages/api/src/documento/objects/AcessoAoDocumento.test.ts`
- `packages/api/src/financiamento/usecases/carregarProcesso.ts`

Commit message: `feat(api): the Dono gets the admin's full reach in the four scopes` (English, no `Co-Authored-By`).

## Self-review

- Matched the brief's exact snippet for the `AcessoAoDocumento` `DONO` case (comment + `SIM('DONO')`) rather than paraphrasing.
- Kept the exhaustive-switch pattern with `papelDesconhecido(usuario.papel)` in `default` in all three files — did not add a `default:`-catches-DONO fallback.
- Did not touch `ListarDocumentosDoCliente.ts` despite its `'ADMIN'` literal — it's a separate zod schema, not sourced from `AcessoAoDocumento`'s type, so my rename doesn't break its compile; its behavioral mismatch (a Dono's access reason `'DONO'` won't validate against that schema's enum yet) is real but is explicitly a Task 4–6 usecase concern, not this task's file list.
- Verified `AuditoriaConectada.tsx` by reading the whole file, not just grepping — confirmed no `ADMIN` label logic exists there, so leaving it out of the commit is correct per the brief's own escape hatch.
- Did not run `biome check --write` or `tsc` broadly — only on the 7 touched files, per project CLAUDE.md guidance about the DI-import-type footgun.
- Ran tests only from `packages/api`, never repo root.

## Concerns

- None blocking. The one out-of-scope failing test flagged above is exactly the kind the brief predicted; no action taken on it.
