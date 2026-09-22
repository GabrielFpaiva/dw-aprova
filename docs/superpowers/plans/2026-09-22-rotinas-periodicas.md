# Rotinas periódicas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `pg_cron` chama a API uma vez por dia (processo parado, cliente sem contato, resumo) e a cada 15 minutos (reenvio de e-mail), com um aviso por parada.

**Architecture:** um contexto de execução `sistema` no `Handler`, posto só por um middleware de token. A detecção roda um usecase `sistema` por item, que audita um sinal; a regra de notificação da parte 2 transforma o sinal em aviso. Resumo e reenvio são métodos do `DespachoDeNotificacoes`. Migration `0017` com a tabela de prazos, a coluna de tentativas, o índice único dos sinais, as extensões e os dois jobs.

**Tech Stack:** Bun, Hono, Drizzle, Postgres local (Supabase CLI, 5437) com `pg_cron`, `pg_net` e Vault; tsyringe-neo; zod 4.

**Spec:** `docs/superpowers/specs/2026-09-22-rotinas-periodicas-design.md`

## Global Constraints

- As mesmas da parte 2 (`docs/superpowers/plans/2026-09-21-notificacoes.md`): domínio em português, commit em inglês sem `Co-Authored-By`, `biome-ignore` nos imports de DI, teste antes, schema só por migration do Drizzle, testes de dentro de `packages/api` com `env -u DATABASE_URL -u SUPABASE_URL` e `--timeout 30000` (banco local lento).
- Relógio injetável (`Relogio` de `@hub/objects`) em toda detecção: nada de `new Date()` em regra de prazo.
- Datas de texto no fuso `America/Fortaleza`.
- Nada de dado de cliente em e-mail.

---

### Task 1: Contexto de sistema

**Files:** `shared/http/HonoEnv.ts`, `shared/http/Router.ts` (passa `sistema`), `shared/types/ExecutionContext.ts`, `shared/types/Handler.ts` (`readonly sistema = false`; `autorizar`), `shared/auditoria/gravar.ts` (`autorDe`); teste `shared/types/Handler.sistema.test.ts`.

- [ ] Testes: usecase `sistema` sem `ctx.sistema` → `NAO_AUTENTICADO`; com sessão de usuário e sem `ctx.sistema` → `NAO_AUTENTICADO`; com `ctx.sistema` executa e o evento sai `SISTEMA` mesmo com `clienteId` no evento; usecase comum com `ctx.sistema` e sem usuário → `NAO_AUTENTICADO` (sistema não é passe livre).
- [ ] Falhar → implementar → passar → commit `feat(rotinas): add the system execution context`.

### Task 2: Migration 0017

**Files:** `shared/db/drizzle/schema/regraOperacional.ts` (+ export), `notificacao.ts` (`emailTentativas`), `auditoria.ts` (índice único dos sinais), migration gerada + SQL manual das extensões e jobs; teste `schema/rotinas.constraints.test.ts`.

- [ ] Testes: segundo sinal com o mesmo `(acao, entidade_id, desde)` é recusado (`evento_sinal_unico`); outro `desde` passa; outra ação com o mesmo `desde` passa; `regra_operacional` recusa `id <> 1`; `cron.job` tem `dw-rotina-diaria` (`0 11 * * *`) e `dw-reenvio-de-emails` (`*/15 * * * *`).
- [ ] Job: `select net.http_post(url := s.url || '/rotinas/diaria', headers := jsonb_build_object('content-type','application/json','x-rotinas-token', s.token), body := '{}'::jsonb, timeout_milliseconds := 60000) from (select (select decrypted_secret from vault.decrypted_secrets where name = 'rotinas_url') as url, (select decrypted_secret from vault.decrypted_secrets where name = 'rotinas_token') as token) s where s.url is not null and s.token is not null`.
- [ ] Gerar, anexar o SQL, aplicar no local, passar → commit `feat(rotinas): schedule the routines with pg_cron`.

### Task 3: Despacho — tentativas, resumo e reenvio

**Files:** `shared/notificacao/despacho.ts`, `shared/notificacao/email.ts` (`emailDoResumo`); testes em `shared/notificacao/rotinas.test.ts`.

**Produces:** `DespachoDeNotificacoes.enviarResumoDiario(): Promise<number>` (destinatários atendidos), `DespachoDeNotificacoes.reenviar(agora: Date): Promise<number>`; `despachar` incrementa `email_tentativas`.

- [ ] Testes: despacho incrementa tentativas; resumo — um e-mail por destinatário ativo com os títulos (máx. 20 + "e mais N"), linhas `ENVIADO`, falha mantém `AGUARDANDO_RESUMO`, inativo pulado, segunda rodada envia 0; reenvio — `PENDENTE` de 6 min sim, de 1 min não; `FALHOU` com 1 tentativa há 20 min sim, com 3 não, há 5 min não; inativo pulado.
- [ ] Falhar → implementar → passar → commit `feat(rotinas): send the daily digest and retry failed e-mails`.

### Task 4: Detecção e sinais

**Files:** `shared/auditoria/acoes.ts` (duas ações), `shared/notificacao/regras.ts` (+ textos de etapa e datas), módulo `src/rotina/` (`repositories/RegrasOperacionais*`, `repositories/Candidatos*`, `usecases/SinalizarProcessoParado`, `SinalizarClienteSemContato`, `RodarRotinaDiaria`, `RodarReenvio`, `errors`, `registry.ts`), `cobertura.test.ts`; testes `src/rotina/usecases/Rotinas.test.ts`.

- [ ] Testes (relógio fixo): processo dentro do prazo não avisa; fora avisa o correspondente com "Processo parado há N dias" e `{cliente} · {etapa} desde {dd/mm}`; encerrado não; sinal `SISTEMA` não conta como movimento; prazo lido de `regra_operacional`; cliente sem contato — funil vivo e último evento `USUARIO` antigo avisa o corretor; funil morto não; evento recente de usuário não; **rodar duas vezes gera um aviso só**; movimento novo + nova parada gera outro; `JA_SINALIZADO` conta como pulado; `RodarRotinaDiaria` devolve as contagens e manda o resumo depois da detecção.
- [ ] Falhar → implementar → passar → commit `feat(rotinas): detect stalled processes and clients without contact`.

### Task 5: Rotas, token e configuração

**Files:** `src/rotina/handlers/{internal,index}.ts` + middleware `exigirTokenDeRotina`, `src/index.ts`, `render.yaml`, `.env.example`, `docs/ambientes-supabase.md`; teste `src/rotina/handlers/rotas.test.ts`.

- [ ] Testes: sem token 401; token errado 401; token de outro tamanho 401; sem `ROTINAS_TOKEN` 503; token certo 200 com as contagens; sessão de usuário sem token 401.
- [ ] Falhar → implementar → passar → commit `feat(rotinas): expose the routine endpoints behind a token`.

### Task 6: Validação

- [ ] `tsc`, `biome check --diagnostic-level=error packages`, suíte completa. Spec atualizada com o que mudou.
- [ ] Push e PR **só quando o usuário pedir**: a autorização desta task foi para implementar.
