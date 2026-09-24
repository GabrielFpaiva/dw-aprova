# SDD ledger — plan: docs/superpowers/plans/2026-09-24-hub-sem-admin-fase-2a.md

Worktree: .worktrees/fase-2a, branch feat/hub-sem-admin-fase-2a, base 1b08f2e (feat/a14 0f1dafc + plan commit). Spec: docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md

## Pre-flight scan

| Pair / task | Shared file or interface | Finding |
|---|---|---|
| T1→T3..T7 | `Papel` enum (T1 removes ADMIN_*) | Every later module's tests reference Papel.ADMIN_GERAL; bun runs without typecheck, so those tests fail until their task converts them. Expected; tsc only goes green at T7. |
| T1→T2..T6 | tests/support/semear.ts ADMIN_ID seeded as DONO | T2 migration test relies on ADMIN_ID existing in auth.users (semearContasDeAcesso) — verified semear.ts:104. OK. |
| T2 self | test SQL vs schema | convite columns (nome, token_hash char64, criado_por) verified against schema/equipe.ts; criarSolicitacao/criarNegociacao signatures verified in tests/support/hub.ts. RAISE texts contain "ADMIN_IMOVEIS" and "solicitação" matching the regexes. OK. |
| T3 self | AcessoAoDocumento motivo 'ADMIN'→'DONO' | `porque` union is in-memory only (not in any schema). Site AuditoriaConectada has no 'ADMIN' literal (grep empty) — T3's site edit may be a no-op. OK. |
| T3↔T5/T6 | scopes consumed by reads/writes | T3 produces DONO=TODOS/TODAS/SIM('DONO'); T4–T6 consume. Consistent. |
| T4 self | Step 2 says recusa tests pass before impl | Recusa tests are regression pins; the failing proof is the Dono read tests. Ruling below. |
| T4↔T7 | CadastrarCliente drops corretorId; site sends corretorId only when quem=ADMIN_GERAL | T7 fixes page to CORRETOR-only, so site never sends it. Consistent. |
| T5 self | DetalheDoCliente test (from #75) | Base includes bb06bf4, test file has `admin` const to rename. OK. |
| T6↔T4 | documento module touched by both (T4 anexo usecases, T6 revisão usecases) | Disjoint files. OK. |
| T7 self | final grep expects only verifyToken + 0035 + kept labels | site `QuemCadastra = 'ADMIN_GERAL' | 'CORRETOR'` and NovoCliente admin variant (from #75) will show in grep. Ruling below. |

Ruling: T4 recusa tests that pass before implementation are kept as regression pins; the Dono-read tests are the red step — spec "ver não é agir" needs both — cost if wrong: none, only a test that never went red.
Ruling: T7 keeps site `QuemCadastra` 'ADMIN_GERAL' literal and the admin A14 view component (dead after the page becomes CORRETOR-only); they are removed in 2E with the admin screens, and listed in the PR as kept — cost if wrong: dead code until 2E.

## Progress
Task 1: dispatched (base 1b08f2e, implementer haiku)
Task 1: implemented 2ad9b57 (DONE); review dispatched (sonnet)
Task 1: review 1 — Needs fixes (Critical: enum not pruned; Minor: stale semear docstring). Fix round 1 sent (FIX_BASE 2ad9b57)
Task 1: fix round 1/5 (2 addressed, 0 open; commits 2ad9b57..c84c9fd)
Task 1: complete (commits 1b08f2e..c84c9fd, review clean)
Task 2: dispatched (base c84c9fd, implementer sonnet)
Task 2: implemented a149275 (DONE; test-only coalesce for NULL raw_app_meta_data)
Task 2: review 1 — Approved with Important (no test for no-auth-schema, Review Focus 5) + Minor (comment on expired ADMIN_GERAL invites). Fix round 1 sent (FIX_BASE a149275)
Task 2: fix round 1/5 (1 addressed, 1 open — no-auth test only it.skip: postgres not owner of auth; commits a149275..b0309f5)
Task 2: fix round 2 sent — throwaway database without auth (FIX_BASE b0309f5)
Task 2: fix round 2/5 (1 addressed, 0 open; commits b0309f5..5419e4f)
Task 2: minor (deferred): throwaway-DB test builds its URL from process.env.DATABASE_URL; safe because tests/setup.ts refuses non-local URLs, but could hardcode 127.0.0.1:5437
Task 2: complete (commits c84c9fd..5419e4f, review clean)
Task 3: dispatched (base 5419e4f, implementer sonnet)
Task 3: implemented ba25f45 (DONE). Carry-over: ListarDocumentosDoCliente output zod still enumerates 'ADMIN' for porque → must accept 'DONO' (Task 5); tests/support/financiamento.ts uses Papel.ADMIN_GERAL (Task 4)
Task 3: complete (commits 5419e4f..ba25f45, review clean)
Ruling: ListarDocumentosDoCliente.MotivoDeAcessoSchema (line 72-89, parallel zod enum with 'ADMIN') is fixed in Task 5 (the file is in T5's list) by accepting 'DONO' (keep 'ADMIN' out, porque is not persisted), with a test that the Dono lists a client's documents — until T5 lands, a Dono listing documents would 500 on outputSchema.parse — cost if wrong: one broken read between T3 and T5 on an unreleased branch
Ruling: tests/support/financiamento.ts 'admin' fixture (Papel.ADMIN_GERAL) is converted in Task 4 (financiamento is in T4) — to the Dono for reads, corretor for writes — cost if wrong: financiamento tests red until converted
Task 4: dispatched (base ba25f45, implementer sonnet)
Task 4: implemented ba25f45..70e325e (DONE_WITH_CONCERNS: removed CadastrarCliente responsavel.ativo check; touched financiamento http test+fixture; cliente/handlers admin test left for T5)
Task 4: review 1 — Needs fixes (Important: Cliente.http.test.ts:115 still ADMIN_GERAL on POST /clientes). Fix round 1 sent (FIX_BASE 70e325e)
Task 4: minor (deferred): Visita/Interesse "Dono de qualquer carteira" tests assert only Array.isArray — toHaveLength would prove reach
Task 4: minor (deferred): ListarPendencias.ts `papel === CORRETOR ? id : undefined` now dead branch; undefined = everyone's items, silent widening if a role is added to papeis — pass ctx.usuario!.id always
Task 4: minor (deferred): IniciarNegociacao comment long; `?? usuario.id` fallback practically dead
Task 4: fix round 1/5 (1 addressed, 0 open; commits 70e325e..c138d61)
Task 4: complete (commits ba25f45..c138d61, review clean)
Task 5: dispatched (base c138d61, implementer sonnet; carries MotivoDeAcessoSchema ruling + cliente read tests)
Task 5: implemented 469654b (implementer stopped by controller before writing task-5-report.md; tree clean). NEXT: review-package c138d61..469654b, dispatch Task 5 reviewer WITHOUT report (tell it the report is missing; it must derive claims from the diff and run the focused tests itself: bun test src/{hub,cliente,negociacao,documento,financiamento} from packages/api). Check the MotivoDeAcessoSchema ruling and the converted cliente read tests are in the diff.
PAUSED 2026-09-24 (user out of usage). Resume: read this ledger, then continue at Task 5 review → Tasks 6, 7 → final review (opus) → finishing-a-development-branch.
RESUMED 2026-09-24 in a cloud session (branch backup/hub-sem-admin-fase-2a-progress, pushed from the worktree). Local stack: supabase start without gotrue (image pull blocked) — auth API 503, so SupabaseContasDeAcesso + ConviteFimAFim (8 tests) cannot run here; CI covers them.
Task 5: review (controller, from the diff; report missing) — production changes match the Mapa, MotivoDeAcessoSchema accepts 'DONO', DetalheDoCliente/EquipeComCarga converted. Important: 7 hub "só o corretor lê" tests + NegociacaoUsecases/FinanciamentoUsecases refusal tests still acted as Papel.ADMIN_GERAL (undefined since T1) — vacuous. Fixed in 795ea57.
Task 5: complete (commits c138d61..795ea57)
Task 6: implemented (controller). Tests red first (CancelarNegociacao via comoDono=Papel.DONO, Revisao/Leituras Dono refused, ListarEquipe ADMIN_IMOVEIS inactive row, solicitacao, notificacao, Handler), then green. Decisoes.corrida: DevolverDocumento concurrent actor is now the correspondent. All remaining test files converted Papel.ADMIN_GERAL → DONO (api tsc clean). Full api suite: 1810 pass, 8 fail (auth-only, env).
Task 7: implemented 592301b (controller). lib/papeis.test.ts red then green; site tsc clean; site bun test lib 76 pass; e2e sair/sem-permissao mocks now DONO. Final grep leaves: verifyToken tolerance, 0035, PedidoDoTitularConectada ADMIN_GERAL label (history stores the role of the time), cadastroDeCliente QuemCadastra (ruling: removed in 2E).
Task 7: fidelity --group corretor = 18/22 failing here, identical with the site changes stashed → environment (container Chromium 1194 symlinked as 1228, fonts); not a regression. Re-run locally.
NEXT: final review of 1b08f2e..HEAD → finishing-a-development-branch (PR into integracao/fase-2 per plan "Entrega").
