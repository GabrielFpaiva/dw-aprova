# Pipeline de release — migration automática, deploy comandado e volta atrás

Data: 2026-10-07 · Branch: `feat/release-pipeline`

## Problema

O CI valida bem (build do Docker, Supabase local, Biome, `tsc`, migrations, testes, e2e), mas **a entrega é solta**:

- Migration em produção é à mão, pelo pooler do Supabase. O `render.yaml` declara `preDeployCommand`, e ele não roda: em 28/09 a API nova estava no ar com o banco parado na 0034. Em 24/09 o banco de produção estava na 0016 com a API na 0034.
- O Render e o Vercel deployam sozinhos no commit, sem checagem depois do CI e sem volta se o deploy sair quebrado.
- Não há como saber qual versão da API está no ar nem se o banco acompanhou.
- O repo é privado em conta gratuita do GitHub: **sem proteção de branch e sem aprovação obrigatória em ambiente**. A trava de aprovação precisa de outro mecanismo.

## Objetivo

Depois que o CI da `main` fica verde, um release **aplica as migrations seguras sozinho, faz o deploy do commit exato no Render, confere o que ficou no ar e volta a API atrás se algo falhar**. Migration que não é segura espera o clique do Gabriel.

Critérios de sucesso:
- Nenhuma migration nova de produção depende de comando manual no caso comum.
- A API nova nunca sobe antes do banco.
- Migration destrutiva nunca roda sem o clique explícito do Gabriel, digitando o nome dela.
- Um deploy que passa na saúde do Render mas está na versão errada ou com o banco desatualizado volta sozinho.
- O ensaio completo roda no CI sem tocar em produção.

## Fora do escopo

- Backup de dados. Um dump subiria dado de cliente (LGPD) para o GitHub. O backup é responsabilidade do plano do Supabase, a conferir à parte.
- Rollback de migration. Só a API volta. Migration retida e liberada à mão não tem garantia de volta.
- Deploy do site (Vercel segue como está).
- Preview por PR, observabilidade e IaC (fases seguintes do portfólio).

## Decisões

1. **O GitHub Actions comanda o release** (abordagem A). Alternativas descartadas: consertar o `preDeploy` do Render (sem proteção de branch no plano gratuito não há como barrar migration destrutiva) e migrar na subida da API (sem trava, falha mal no meio do deploy).
2. **Aprovação:** automática se a migration for segura; senão, botão manual (`workflow_dispatch`) com confirmação digitada.
3. **Só migration que adiciona é segura**, porque entre a migration e o deploy a **API velha conversa com o banco novo**.

## Arquitetura

```
CI (main) verde ──► release.yml (workflow_run)
                      │  concurrency: release (sem cancelar)
                      ▼
     1. descobrir pendentes  (journal do repo × drizzle.__drizzle_migrations em prod, só leitura)
                      ▼
     2. classificar cada pendente  ── alguma "hold"? ──► PARA, sem deploy, resumo no GitHub
                      │ todas "auto"                       (liberar: Run workflow + digitar o nome)
                      ▼
     3. aplicar (drizzle migrate) e conferir contagem == journal
                      ▼
     4. anotar o deploy no ar → pedir deploy do commit → esperar `live` (10 min)
                      ▼
     5. conferir GET /version (commit esperado, migrations == journal) + GET /health
                      │ falhou? ──► rollback ao deploy anotado, release marcado como falho
```

Código em `packages/api/scripts/release/` (Bun). Fica na API, e não em `scripts/` na raiz, porque `pg` e `drizzle-orm` só resolvem a partir de `packages/api` e o alvo `test` da API já cobre essa pasta no CI. Cada unidade com um propósito:

| Arquivo | Faz | Depende de |
|---|---|---|
| `classify.ts` | `classifyMigration(sql) → { verdict: 'auto' \| 'hold', reasons }` | nada (puro) |
| `pending.ts` | `pendingMigrations(journal, ultimaAplicada)`; detecta divergência | nada (puro) |
| `render.ts` | cliente do Render: `liveDeploy`, `createDeploy`, `getDeploy`, `rollback` | `fetch` |
| `database.ts` | lê a última migration aplicada e a contagem; aplica as pendentes | `postgres`/drizzle |
| `release.ts` | orquestra os 5 passos; recebe `database` e `render` por injeção | os de cima |
| `cli.ts` | lê o ambiente, chama `release`, escreve o resumo; flags `--dry-run`, `--approve-hold <nome>` | tudo |

Na API: `GET /version` devolve `{ commit, migrations }`. `commit` vem de `RENDER_GIT_COMMIT`; `migrations` é a contagem em `drizzle.__drizzle_migrations`. O `/health` não muda: o Render o usa para decidir se a instância está saudável e ele não deve depender do banco.

### Verificador de migrations

Entrada: o SQL da migration. Os comentários são lidos antes de removidos para achar o marcador. Os comandos se separam por `--> statement-breakpoint` e por `;`, **sem partir blocos `$$ … $$`**.

- **`auto`:** `CREATE` de objeto inerte (tabela, índice, tipo, sequência, schema, view, função, extensão), `ADD COLUMN` anulável ou com `DEFAULT`, `ALTER TYPE … ADD VALUE`, `ADD CONSTRAINT` e `CREATE UNIQUE INDEX` **só em tabela criada na mesma migration**, `UPDATE` com `WHERE` do próprio `UPDATE` (um `WHERE` só dentro de CTE ou subconsulta não vale), `INSERT`, `GRANT`, `REVOKE`, `COMMENT`, `DROP INDEX`, `DROP CONSTRAINT`, e `DO $$` sem comando destrutivo dentro.
- **`hold`:** `DROP TABLE/COLUMN/TYPE/SCHEMA/FUNCTION/TRIGGER/POLICY`, `ALTER COLUMN … TYPE`, `SET NOT NULL`, `ADD COLUMN … NOT NULL` sem `DEFAULT`, `RENAME`, `DELETE`, `TRUNCATE`, `UPDATE` sem `WHERE`, `ADD CONSTRAINT` (`CHECK`, `UNIQUE`, chave estrangeira, chave primária) e `CREATE UNIQUE INDEX` em tabela que já existia (valem assim que a migration confirma, e a API velha pode ter escrita recusada até o deploy terminar ou se ele falhar), `CREATE TRIGGER`, `CREATE RULE`, qualquer outro `CREATE` fora da lista de objetos inertes, `CREATE OR REPLACE` de função, view, trigger ou procedure, `cron.schedule`, e o que afrouxa segurança (`DISABLE ROW LEVEL SECURITY`, `ALTER/CREATE POLICY`, `GRANT … TO anon|authenticated|public`, `SET SCHEMA`). O verificador olha também dentro de blocos `DO` e do SQL escrito em `EXECUTE '…'`, e lê identificadores entre aspas duplas como texto, não como comentário.
- **Falha fechada:** comando não reconhecido é `hold`.
- **Marcador manual:** `-- release: hold` em qualquer linha força `hold`. É a saída para migration que reescreve dados com sentido novo (como a 0039), que regra estática não enxerga.

Medido nas 62 migrations do histórico: **26 `auto`, 36 `hold`**. O desenho inicial previa 52 e 10. As diferenças vieram de duas decisões tomadas na revisão da PR #210: `CREATE TRIGGER` passa a ficar retido (0010, 0014 e 0028, os triggers `append_only` das tabelas de auditoria, que recusam `UPDATE` e `DELETE` na hora) e, por escolha do Gabriel (opção B), constraint e índice único em tabela que já existia também esperam o ok (mais 21 migrations, inclusive as que escrevem a constraint dentro de um bloco `DO` idempotente) e, na terceira rodada, `CREATE TABLE IF NOT EXISTS` deixou de provar que a tabela é nova (0058 e 0061). Dentro de um bloco `DO`, a migration só passa se todas as tabelas que o bloco altera nasceram na própria migration. Limitação: o verificador não entende o significado de um `UPDATE … WHERE` que reinterpreta dados. É um cinto de segurança, e a revisão da PR continua valendo.

### Descoberta de pendentes

O Drizzle aplica as entradas do `_journal.json` cujo `when` é maior que o `created_at` da última migration registrada. A pipeline faz a mesma conta, só com leitura em produção. Desfechos:
- nada pendente → pula para o deploy;
- pendentes todas `auto` → aplica;
- alguma `hold` → para, sem deploy, e escreve no resumo qual migration e qual comando;
- **divergência** (prod à frente do journal, ou contagem que não bate com as migrations aplicadas) → para e avisa, sem adivinhar.

### Liberar uma migration retida

`Run workflow` com `approve_hold` igual ao **nome da última migration pendente** (`0064_…`). O nome digitado impede que o clique valha para uma migration que o Gabriel não viu. Com ele, o release aplica as retidas e segue.

### Deploy e volta atrás

API do Render: `GET /services/{id}/deploys` (deploy no ar), `POST /services/{id}/deploys` com `commitId`, `GET /services/{id}/deploys/{deployId}` até `live` (falhas: `build_failed`, `update_failed`, `pre_deploy_failed`, `canceled`), `POST /services/{id}/rollback` com `deployId`.

- Falha do próprio deploy: o Render mantém a versão antiga no ar; a pipeline só registra, sem rollback.
- `live` mas `/version` com commit diferente do esperado, ou `migrations` diferente do journal, ou `/health` fora: rollback ao deploy anotado e release falho.
- O auto-deploy do Render fica desligado (painel e `render.yaml`). O `preDeployCommand` sai do `render.yaml`, que hoje declara o que não roda.

## Segredos e configurações (só o Gabriel cria)

- Segredo do repo `PROD_DATABASE_URL`: pooler do Supabase em modo sessão (`:5432`). Nunca lido do `.env`.
- Segredos `RENDER_API_KEY` e `RENDER_SERVICE_ID`; variável `API_BASE_URL`.
- Desligar o auto-deploy do serviço no painel do Render.

## Trava herdada do projeto

`scripts/release/` **nunca lê o `.env` da raiz** (aponta para o remoto e já truncou o banco em 21/09). Só usa a variável explícita do segredo e recusa host local em modo de produção.

## Testes

- `classify`: um teste por regra, mais regressão que trava o veredito das 62 migrations do histórico.
- `pending`: nada pendente, uma pendente, várias, prod à frente do repo, contagem divergente.
- `release` com banco e Render falsos: sucesso, retida, divergência, deploy que falha, versão errada com rollback, tempo esgotado, `--dry-run` sem efeito.
- `/version`: teste da API.
- Workflow: `actionlint` no CI. Os testes de `packages/api/scripts/release` rodam com a suíte da API (`api:test`), que já os cobre no CI.

## Ensaio, sem tocar em produção

1. **`--dry-run`:** descoberta e classificação contra produção, só leitura, plano impresso, nada muda. É a primeira execução no banco real.
2. **Ensaio no CI:** Postgres local com as migrations até a anterior à última, e um servidor de mentira imitando os endpoints do Render. Exercita o caminho feliz, uma retida e um deploy com rollback.
3. **Primeiro release real:** só com o Gabriel acompanhando.

## Ordem de construção

1. `classify` (com a regressão do histórico) · 2. `pending` · 3. `/version` · 4. `render` e `release` com falsos · 5. `database`, `cli`, `release.yml` e `--dry-run` · 6. ensaio no CI · 7. limpar o `render.yaml`, escrever o runbook com o antes e depois e **atualizar o `CLAUDE.md`**: o parágrafo "o Render NÃO roda o `preDeployCommand`, toda migration vai à mão" passa a descrever o release e o botão de migration retida.

## Riscos

- O verificador tem falso negativo em `UPDATE` que muda o sentido dos dados: mitigado pelo marcador e pela revisão da PR.
- A API do Render pode mudar status ou campos: o cliente é isolado em `render.ts` e coberto por teste.
- Release interrompido entre a migration e o deploy deixa o banco na frente da API: seguro, porque o que passa sozinho só adiciona, e a divergência é detectada no próximo release.
- Dois releases em paralelo: o grupo de concorrência os serializa.
- `workflow_run` executa o workflow da branch padrão, então mudar o `release.yml` só vale depois do merge: o primeiro teste real é pós-merge, com `--dry-run`.
