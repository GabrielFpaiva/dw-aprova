# Task 4 Report — Escrita de operação perde o admin

## Status: DONE (fix applied after review)

## Implemented per file (per Mapa [T4] rows)

### interesse
- `interesse/usecases/EncerrarInteresse.ts` — `papeis` → `[CORRETOR]`.
- `interesse/usecases/AvancarInteresse.ts` — `papeis` → `[CORRETOR]`.
- `interesse/usecases/ListarInteresses.ts` — `papeis` → `[CORRETOR, DONO]`; docstring updated ("o Dono vê tudo").

### visita
- `AgendarVisita.ts`, `ReagendarVisita.ts`, `CancelarVisita.ts`, `RegistrarDesfecho.ts` — `papeis` → `[CORRETOR]`.
- `ListarVisitas.ts` — `papeis` → `[CORRETOR, DONO]`.

### lead
- `AbrirLead.ts`, `EncerrarSemPossibilidade.ts`, `LiberarContinuacao.ts`, `RegistrarContato.ts` — `papeis` → `[CORRETOR]`.
- `ListarLeads.ts` — `papeis` → `[DONO, CORRETOR, CORRESPONDENTE]`.

### cliente
- `CadastrarCliente.ts` — `papeis` → `[CORRETOR]`; `corretorId` removed from `CadastrarClienteInputSchema`; `corretorResponsavel(ctx)` now just `return ctx.usuario!.id` (both docstring and the two touch points — the call site and the method — updated); removed the `usuarios: UsuarioRepository` dependency and the `responsavel.ativo/papel` lookup that threw `CORRETOR_INVALIDO`, since that was the only remaining throw site for that error after `corretorResponsavel` stopped taking a `pedido`; `CORRETOR_DE_OUTRA_CARTEIRA` (only ever thrown when `pedido !== quem.id`) is gone with it. Both codes removed from `cliente/errors/index.ts` (`ApplicationErrors`) and from the `erros` map in `cliente/handlers/internal.ts` (`POST /clientes`) — grep confirmed nothing else referenced them.

### negociacao
- `IniciarNegociacao.ts` — `papeis` → `[CORRETOR]`; comment at the old ADMIN_GERAL-divergence line rewritten to say the caller is always the interesse's own corretor.
- `AvancarEtapa.ts` — top-level `papeis` → `[CORRETOR]` (the separate `QUEM_AVANCA_PELO_FINANCIAMENTO` internal list used by `peloFinanciamento` was already `[CORRETOR, CORRESPONDENTE]` — untouched, out of this row).

### documento
- `IniciarAnexo.ts`, `ConfirmarAnexo.ts` — `papeis` → `[CORRETOR]`.

### financiamento
- `ListarPendencias.ts` — `papeis` → `[CORRETOR]` (Dono does **not** gain this read — Mapa keeps it `[CORRETOR]` only, unlike the other Listar* usecases).

## Test files

- `interesse/usecases/InteresseUsecases.test.ts` — `admin`(ADMIN_GERAL) fixture replaced by `dono` (`Papel.DONO`, `ADMIN_ID`); "o administrador geral alcança qualquer interesse" → "o Dono não avança interesse" (refusal); added "o Dono lista os interesses de qualquer carteira" (read, per molde).
- `visita/usecases/VisitaUsecases.test.ts` — same pattern: "o admin geral agenda..." → "o Dono não agenda visita"; added "o Dono lista as visitas de qualquer carteira" (exact molde from the brief).
- `lead/usecases/AbrirLead.test.ts` — all `como(Papel.ADMIN_GERAL)` write calls → `como(Papel.CORRETOR)` (the client is always seeded in `CORRETOR_ID`'s wallet, so this is a same-carteira write, not a scope change); added "o Dono não abre lead" (the exact molde from the brief, using `erroDe`).
- `lead/usecases/ListarLeads.test.ts` — "o administrador geral vê a fila inteira" / limit / pagination tests → actor swapped to `dono` (kept as reads, since ListarLeads keeps DONO); deleted "o administrador de imóveis é barrado" — `Papel.ADMIN_IMOVEIS` no longer exists in the enum (T1), so there is no way to construct that actor anymore; nothing in the Mapa asks for a replacement.
- `lead/usecases/LiberarContinuacao.test.ts`, `RegistrarContato.test.ts`, `EncerrarSemPossibilidade.test.ts` — no ADMIN_GERAL usage found; untouched (source `papeis` line still updated).
- `cliente/usecases/CadastrarCliente.test.ts` — big rewrite: `pedido()` no longer sends `corretorId`; `admin` fixture replaced by `dono`; every write assertion that used `admin` swapped to `corretor` (all fall in `CORRETOR_ID`'s own wallet, since `pedido()` never targeted another wallet); deleted the three "escolhe corretor" cases (`precisa ser um corretor ativo`, `o corretor não cadastra na carteira de outro`, `o administrador precisa escolher o corretor`) since `CORRETOR_INVALIDO`/`CORRETOR_DE_OUTRA_CARTEIRA` no longer exist and the field they tested is gone; added "o cliente sempre nasce na carteira de quem cadastra" (uses `outroCorretor` to prove it generalizes) and "o Dono não cadastra cliente" (refusal, per molde). Also fixed the "sem bureau configurado" describe's `admin`+`CORRETOR_INVALIDO` case the same way. Dropped the now-unused `usuario` schema import.
- `negociacao/usecases/NegociacaoUsecases.test.ts` — "a rota comercial não leva ao financiamento, nem pelo corretor nem pelo administrador" → dropped the admin leg, renamed; added "o Dono não avança etapa" (refusal, top-level `AvancarEtapa.execute`). Left the *separate* regression pin "pelo financiamento, o administrador geral não avança mais" alone — it exercises `peloFinanciamento`'s own `QUEM_AVANCA_PELO_FINANCIAMENTO` check, which was already `[CORRETOR, CORRESPONDENTE]` before this task and is untouched by it; it was already green.
- `negociacao/usecases/IniciarNegociacao.test.ts` — "o admin inicia negociação da fila de outro corretor..." → "o Dono não inicia negociação" (refusal, per molde: IniciarNegociacao was explicitly named in the brief).
- `documento/usecases/Anexo.test.ts` — added "o Dono não inicia anexo" (refusal, per molde: IniciarAnexo was explicitly named). No pre-existing ADMIN_GERAL usage in this file to convert.

## Adjacent fixes required by the ruling in the brief

- `packages/api/tests/support/financiamento.ts` — `admin` (`Papel.ADMIN_GERAL`, id `CORRETOR_ID`) replaced by `dono` (`Papel.DONO`, `ADMIN_ID`), per the controller ruling. Grepped every consumer of `@test/support/financiamento` (7 files); only `financiamento/handlers/Financiamento.http.test.ts` actually imports the `admin` symbol — updated there (see below). The other 6 files import different symbols from the same module and are untouched.
- `financiamento/handlers/Financiamento.http.test.ts` (not in the Mapa's T4 file list, but breaks/needs updating as a direct consequence of my usecase changes):
  - `permitidos.ListarPendencias` in the "todos os usecases internos exigem os papéis literais da spec" role-matrix test updated from `[CORRETOR, ADMIN_GERAL]` to `[CORRETOR]` — this test was **passing** at baseline only because both sides evaluated the removed `Papel.ADMIN_GERAL` to `undefined` and compared equal; leaving it unedited would have turned a green test red.
  - `admin` import renamed to `dono` throughout the file (3 usages). Two of them exercise T5 usecases (`ObterProcesso` in "a query não amplia...", already red at baseline and still red — not my job) and are mechanical renames only. The third ("rota de pendências... admin lê mas não resolve") tests `ListarPendencias`, which **is** T4: since the Mapa keeps this usecase `[CORRETOR]` only (Dono does not gain this read, unlike the other Listar* usecases), I rewrote the test to "o Dono não lê nem resolve" — both the pendências listing and the resolução PATCH now expect 403 for the Dono actor. This was a real regression I'd have introduced otherwise (previously green by accident, same undefined-equals-undefined coincidence as above).

## TDD Evidence

**RED** (baseline, before any Task 4 change — captured first):
```
$ bun test src/interesse src/visita src/lead src/cliente src/negociacao src/documento src/financiamento
 704 pass
 31 fail
```
31 failures included every T4-scope write/read usecase that referenced the now-nonexistent `Papel.ADMIN_GERAL` (evaluates to `undefined` at runtime), e.g.:
```
(fail) interesse · usecases > o administrador geral alcança qualquer interesse
(fail) visita · usecases > o admin geral agenda em interesse de qualquer corretor
(fail) AbrirLead > abre o lead em NOVO para quem foi bloqueado   [...9 AbrirLead tests]
(fail) IniciarNegociacao > o admin inicia negociação da fila de outro corretor...
```
Per the brief's Step 2 note: the *recusa* tests (e.g. an eventual "o Dono não abre lead") already passed even before the change, because DONO wasn't in any `papeis` list yet — the real RED proof is the **read** tests. I verified this directly and explicitly for all three Dono-read additions by temporarily reverting just the `papeis` line back to `[..., Papel.ADMIN_GERAL]` and re-running:
```
$ bun test src/interesse src/visita src/lead -t "Dono"
(fail) interesse · usecases > o Dono lista os interesses de qualquer carteira
    BaseError: NAO_AUTORIZADO { papel: "DONO", usecase: "listar_interesses" }
(fail) visita · usecases > o Dono lista as visitas de qualquer carteira
    BaseError: NAO_AUTORIZADO { papel: "DONO", usecase: "listar_visitas" }
(fail) ListarLeads > o Dono vê a fila inteira
    BaseError: NAO_AUTORIZADO { papel: "DONO", usecase: "listar_leads" }
 3 pass / 3 fail
```
Then restored (`git checkout --`) the three files to the committed implementation and reran the same filter:
```
$ bun test src/interesse src/visita src/lead -t "Dono"
 6 pass / 0 fail
```

**GREEN** (full T4 scope, after implementation, current committed state):
```
$ bun test src/interesse src/visita src/lead src/cliente src/negociacao src/documento src/financiamento
 725 pass
 11 fail
Ran 736 tests across 63 files.
```
All 11 remaining failures are out of scope for this task (verified individually):
```
(fail) financiamento · HTTP e permissões > a query não amplia a fila do correspondente; outro dono não lê o detalhe   [T5: ObterProcesso]
(fail) cliente · POST /clientes com CPF já cadastrado (A14.1) > o administrador alcança todos: 409 com o id          [out of T4 file scope: cliente/handlers, not cliente/usecases; tests alcanca/escopoDe via admin, pre-existing red]
(fail) ObterCliente > o administrador geral alcança qualquer um                                                       [T5]
(fail) ObterCliente > id que não existe dá o mesmo erro                                                               [T5]
(fail) ListarClientes > o administrador geral vê todos                                                                [T5]
(fail) ListarClientes > aplica o limite padrão quando ninguém pede página                                             [T5]
(fail) ListarClientes > respeita o limite pedido e devolve a página junto                                             [T5]
(fail) ListarClientes > aceita limite e offset como texto, que é como chegam na query                                 [T5]
(fail) ListarClientes > o administrador de imóveis é barrado antes de chegar ao domínio                               [T5]
(fail) ListarEventos — a auditoria da C07 > lista abertura e download, com a finalidade declarada visível             [T5]
(fail) decisões concorrentes · Postgres > aprovar e devolver não sobrescrevem a decisão vencedora                     [T6: AprovarDocumento/DevolverDocumento]
```
Same 11 were present (with the same root cause) in the 31-failure baseline — none are new regressions.

`bunx biome check --write` was run only on the exact list of touched files (not directory-wide), per the project's known DI-import trap. It reformatted 2 files (line wrapping only); reran the suite afterward, still 725/11.

## Files changed (7 commits, one per module + fixture)

- `packages/api/src/interesse/usecases/{EncerrarInteresse,AvancarInteresse,ListarInteresses,InteresseUsecases.test}.ts`
- `packages/api/src/visita/usecases/{AgendarVisita,ReagendarVisita,CancelarVisita,RegistrarDesfecho,ListarVisitas,VisitaUsecases.test}.ts`
- `packages/api/src/lead/usecases/{AbrirLead,EncerrarSemPossibilidade,LiberarContinuacao,RegistrarContato,ListarLeads,AbrirLead.test,ListarLeads.test}.ts`
- `packages/api/src/cliente/usecases/{CadastrarCliente,CadastrarCliente.test}.ts`, `packages/api/src/cliente/errors/index.ts`, `packages/api/src/cliente/handlers/internal.ts`
- `packages/api/src/negociacao/usecases/{IniciarNegociacao,AvancarEtapa,NegociacaoUsecases.test,IniciarNegociacao.test}.ts`
- `packages/api/src/documento/usecases/{IniciarAnexo,ConfirmarAnexo,Anexo.test}.ts`
- `packages/api/src/financiamento/usecases/ListarPendencias.ts`, `packages/api/src/financiamento/handlers/Financiamento.http.test.ts`, `packages/api/tests/support/financiamento.ts`

Commits (newest first, all on `feat/hub-sem-admin-fase-2a`, no `Co-Authored-By`):
```
70e325e feat(financiamento): listar pendencias is the broker's only; retire the admin test fixture
81446e0 feat(documento): anexo usecases are the broker's only
6769216 feat(negociacao): iniciar/avancar are the broker's only
7a7d690 feat(cliente): cadastro is the broker's own wallet; drop corretorId and its errors
8c50c0e feat(lead): write usecases are the broker's; the Dono reads the queue
a4b1631 feat(visita): write usecases are the broker's; the Dono reads the agenda
289ed3c feat(interesse): write usecases are the broker's; the Dono reads the queue
```

## Self-review

- Every `[T4]` row in the Mapa was applied exactly as specified (`papeis`, the `CadastrarCliente` snippet verbatim, the `IniciarNegociacao.ts:92` comment).
- Confirmed `escopoDe`/`escopoDeNegociacoes`/`alcanca` already give DONO full reach (Task 3, already in `main` before this task) — I did not touch any of those object files.
- Confirmed via grep that `CORRETOR_INVALIDO`/`CORRETOR_DE_OUTRA_CARTEIRA` had no consumers outside `CadastrarCliente.ts` + its own error/handler files before deleting them.
- Confirmed via grep that only one file (`Financiamento.http.test.ts`) imports the `admin` symbol from the shared financiamento test fixture, before renaming the export.
- Did not touch `documento/usecases/{AprovarDocumento,DevolverDocumento,ListarParaRevisao}.ts` (T6), any of the six T5 read usecases, `equipe`/`solicitacao`/etc. (T6), or the site (T7), even where their test files sit next to files I did touch (e.g. `documento/usecases/ListarEventos.test.ts`, `cliente/usecases/ObterCliente.test.ts`).
- Ran `biome check --write` scoped to only the files I touched, per the project's CLAUDE.md warning about directory-wide runs corrupting DI imports; kept every `// biome-ignore lint/style/useImportType` untouched.
- Full T4-scope suite: 725 pass / 11 fail, all 11 pre-existing and out of scope (T5/T6/out-of-file-scope), same root cause as in the 31-fail baseline.

## Concerns / judgment calls worth flagging

1. **`CadastrarCliente`'s `responsavel.ativo`/`papel` DB check was removed entirely**, not just the `corretorId`-driven throw. The brief's "Produces" line says `CORRETOR_INVALIDO` stops being thrown by the cadastro, full stop — I read that as license to drop the whole lookup (it was the *only* other throw site for that code, and its only remaining reason to exist — validating a self-referential `corretorId` that can no longer come from the request — is now moot since `corretorId` is always `ctx.usuario.id`). One real behavior change: a corretor whose account was deactivated in the DB but who still holds a live session can now cadastrar (previously blocked with `CORRETOR_INVALIDO`). If that's unwanted, it's a one-line reinstatement (`findById(ctx.usuario!.id)` + `ativo` check) — flagging it rather than silently deciding either way matters more here.
2. **`Financiamento.http.test.ts` is not in the Mapa's T4 file list** (Mapa only names `financiamento/usecases/ListarPendencias.ts`), but I touched it because leaving it alone would have turned two currently-passing assertions red (the role-matrix `permitidos.ListarPendencias` entry, and the "admin lê pendências" HTTP test) purely as a side effect of my usecase change. Scoped the edit to exactly the `ListarPendencias` surface; left the `ObterProcesso`/`ListarProcessos` entries and the "a query não amplia..." test's remaining Dono-read assertion alone for T5.
3. **`cliente/handlers/Cliente.http.test.ts`** (also not in the T4 file list — it's `cliente/handlers`, not `cliente/usecases`) still has a failing "administrador alcança todos" test using `Papel.ADMIN_GERAL` and a `corretorId` request field. It was already red in the 31-fail baseline for the same reason, and my changes to `CadastrarCliente`'s input schema don't add any *new* failure there (the field is now just silently stripped). Left untouched — whoever owns T5's pass over `cliente/handlers` will need to convert or delete it, since it's exercising the same "admin/dono picks any corretor" capability that no longer exists in the usecase, symmetric to what I did in `CadastrarCliente.test.ts`.
4. **`FinanciamentoUsecases.test.ts:263`** ("a entrada da sinalização é só do corretor, e o administrador geral não abre mais") and **`NegociacaoUsecases.test.ts`**'s "pelo financiamento, o administrador geral não avança mais" both construct an `ADMIN_GERAL` actor and assert `NAO_AUTORIZADO` — left untouched as regression pins per the brief's explicit instruction, since neither `AbrirProcessoCaixa` nor `peloFinanciamento`'s internal role list was ever in T4's papeis-change list.

## Fix Report (post-review)

**Reviewer finding:** `packages/api/src/cliente/handlers/Cliente.http.test.ts:26,115-120` still called `POST /clientes` (`CadastrarCliente`, a T4 usecase) with a `Papel.ADMIN_GERAL` actor and a `corretorId` body field. No later task owns this file, so it was mine to fix — I had flagged it as a concern in the original report but left it untouched; the coordinator asked for it to actually be converted.

**Reviewer also confirmed concern #1 from the original report is moot:** `Authentication.ts` turns an inactive user anonymous on every request, so the `responsavel.ativo`/`papel` DB check I removed from `CadastrarCliente.ts` was already redundant — a deactivated corretor can't reach the usecase with a live session in the first place. Kept it removed, no further change needed there.

### Changes — `packages/api/src/cliente/handlers/Cliente.http.test.ts`

- `admin: AuthenticatedUser` fixture (`Papel.ADMIN_GERAL`) replaced with `dono: AuthenticatedUser` (`Papel.DONO`, `ADMIN_ID`), matching the pattern used everywhere else in this task.
- `clientes: ClienteRepository` hoisted from a `beforeAll`-local `const` to a `describe`-level `let` so a later test can read back what `POST /clientes` created (needed for the new stray-`corretorId` case).
- `it('o administrador alcança todos: 409 com o id', ...)` → `it('o Dono não cadastra: 403', ...)`: calls `cadastrar(dono)` (no `corretorId` — the field doesn't exist in the schema anymore) and expects `{ status: 403, body: { error: 'NAO_AUTORIZADO' } }`. `CadastrarCliente.papeis` is `[CORRETOR]` only, so the Dono is rejected by `Handler.autorizar` before the body is even parsed.
- Added `it('corretorId estranho no corpo de um corretor é ignorado: o cliente nasce na carteira de quem cadastra', ...)`: a `corretor` actor posts a fresh CPF (`'15350946056'`, to avoid colliding with the CPF already seeded in `beforeAll`) with a `corretorId: OUTRO_CORRETOR` in the body, asserts `201`, then reads the created client back via `clientes.findById` and asserts `corretorId?.value === CORRETOR_ID` — i.e. the stray field is silently stripped by the schema (no `corretorId` key declared) and the client always lands in the caller's own wallet, never the one requested in the body.

**Read-only tests in this file that belong to ObterCliente/ListarClientes (T5):** none. The whole file is a single `describe('cliente · POST /clientes com CPF já cadastrado (A14.1)', ...)` block; all three (now four) tests exercise `POST /clientes` only. There is no `GET /clientes` or `GET /clientes/:id` coverage here for T5 to inherit.

### Command / output

```
$ bun test src/cliente
 93 pass
 7 fail
Ran 100 tests across 8 files.
```
All 7 remaining failures are pre-existing T5 scope, unaffected by this fix — verified by name:
```
(fail) ObterCliente > o administrador geral alcança qualquer um
(fail) ObterCliente > id que não existe dá o mesmo erro
(fail) ListarClientes > o administrador geral vê todos
(fail) ListarClientes > aplica o limite padrão quando ninguém pede página
(fail) ListarClientes > respeita o limite pedido e devolve a página junto
(fail) ListarClientes > aceita limite e offset como texto, que é como chegam na query
(fail) ListarClientes > o administrador de imóveis é barrado antes de chegar ao domínio
```
`Cliente.http.test.ts` isolated:
```
$ bun test src/cliente/handlers/Cliente.http.test.ts
 4 pass
 0 fail
```
`bunx biome check --write src/cliente/handlers/Cliente.http.test.ts` → no fixes needed.

### Commit

```
c138d61 fix(cliente): convert the last admin-cadastro HTTP test to Dono refusal
```
(English, no `Co-Authored-By`, on `feat/hub-sem-admin-fase-2a`.)
