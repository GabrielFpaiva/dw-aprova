# Pipeline de release

Depois que o CI da `main` fica verde, o workflow **Release** (`.github/workflows/release.yml`) aplica as migrations
seguras em produção, faz o deploy do commit exato no Render, confere o que ficou no ar e volta a API atrás se algo
falhar. Desenho e decisões em `docs/superpowers/specs/2026-10-07-pipeline-de-release-design.md`.

## O que ele faz, nesta ordem

0. Confere que o CI do commit exato terminou verde (vale também para o clique manual) e que ele ainda é a ponta da `main`. Se o CI não está verde, **recusa**. Se já existe um commit mais novo, **pula** (sem aplicar nada): o release do
   mais novo cuida de tudo. Isso evita que dois merges seguidos façam a produção voltar para o commit mais velho.
1. Lê em produção (só leitura) a última migration registrada e compara com o `_journal.json`.
2. Classifica cada migration pendente: `auto` (só adiciona) ou `hold` (pode apagar ou mudar algo que a API velha usa).
3. Alguma `hold`? **Para**, sem aplicar e sem deploy, e escreve no resumo qual e por quê.
4. Todas `auto`? Aplica (esperando no máximo 10 s por um lock de tabela: se a tabela estiver ocupada, a migration
   desiste, nada é aplicado e não há deploy; é só rodar de novo; e no máximo 2 minutos por comando e 5 minutos para a transação inteira (o drizzle aplica todas as pendentes de uma vez e o lock de cada comando fica até o fim), para um `CREATE INDEX` demorado não segurar o lock enfileirando as escritas da API), confere a contagem e pede o deploy do commit ao Render.
5. Espera o deploy ficar `live` (até 10 min) e confere `GET /version`: o commit tem que ser o pedido e as migrations
   têm que bater com o journal. Falhou? Pede o rollback ao deploy que estava no ar. Se o Render responder "na fila" (202) sem id, acha na lista o deploy do commit que **não existia antes do pedido** e o acompanha do mesmo jeito. Se uma migration retida e liberada já tinha sido aplicada, o resumo avisa **com urgência** que a API anterior pode não funcionar com o banco atual. Se o deploy estourou o tempo, cancela
   o deploy preso antes do rollback, para ele não terminar depois e deixar a produção no commit errado.

## O que o verificador segura

Além do que apaga ou muda tipo, ele segura `CHECK`, `UNIQUE`, chave estrangeira, chave primária e índice único **em tabela que já existia** (valem assim que a migration confirma e a API velha pode ter escrita recusada; só passam sozinhos na migration que cria a tabela), e segura `CREATE TRIGGER` e `CREATE RULE` (valem na hora e podem recusar escritas da API velha) e todo `CREATE` que não esteja numa lista curta de objetos inertes (tabela, índice, tipo, sequência, schema, view, função, extensão). Segura também o que **afrouxa segurança** (`DISABLE ROW LEVEL SECURITY`, `ALTER/CREATE POLICY`,
`GRANT … TO anon|authenticated|public`), `SET SCHEMA`, `CREATE OR REPLACE` de função, view, trigger e procedure, e olha
**dentro de blocos `DO`**, inclusive o SQL escrito em `EXECUTE '…'`. Mudança de dono (`OWNER TO`), qualquer `ALTER FUNCTION` e `CREATE FUNCTION ... SECURITY DEFINER` também esperam. No `ALTER TABLE` só passam as ações conhecidas (adicionar coluna, adicionar ou apagar constraint, `ENABLE ROW LEVEL SECURITY`, `DROP NOT NULL`, `SET DEFAULT`): `DISABLE`/`ENABLE TRIGGER`, `CLUSTER`, `SET (...)` e o resto esperam o ok, e constraint escrita na própria coluna (`ADD COLUMN ... UNIQUE`) conta como constraint. `CREATE TABLE IF NOT EXISTS` não prova que a tabela é nova. Comando que ele não reconhece espera o ok.

## Aviso de migration editada

O resumo lista as migrations cujo arquivo `.sql` já não é o que o banco de produção aplicou (o drizzle grava o sha256 de cada uma). Só avisa e não bloqueia: o histórico tem migrations editadas depois de criadas (0010, 0024, 0035, 0050, 0055, 0057), então bloquear travaria o primeiro ensaio. Editar uma migration já aplicada é proibido: o banco continua com o SQL antigo.

## Liberar uma migration retida

**Actions → Release → Run workflow** (só o dono do repositório consegue disparar, sempre na branch `main`: de outra branch o workflow não roda, porque o job usa os segredos de produção), e em `approve_hold` digite o **código** que o resumo do release parado mostra, com nome e hash do SQL (ex.:
`0064_renda_sai_do_cliente@a1b2c3d4`). O hash vem do SQL de todas as pendentes: se alguém mudar o SQL depois da sua revisão, o
código muda e o ok antigo deixa de valer. Só o nome da migration, sem o hash, não libera. Para forçar a espera de uma migration que o verificador deixaria passar (ela reescreve
dados com sentido novo, por exemplo), escreva `-- release: hold` em qualquer linha do arquivo `.sql`.

## Ensaio: `dry_run`

**Run workflow** com `dry_run` ligado só mostra o plano (pendentes e veredito de cada uma), sem aplicar nem fazer deploy.
Se acusar **divergência**, produção e repositório não contam a mesma história (por exemplo, migration aplicada à mão sem
registro em `drizzle.__drizzle_migrations`): nada roda até alguém alinhar o registro, com o ok do Gabriel.

## Migração à mão enquanto o Actions está parado

Desde 09/10 o Actions está parado por cobrança, e o Render publica a `main` sozinho (auto-deploy ligado, decisão do
Gabriel em 19/10), sem rodar migration. A API nova sobe assim que a PR entra, então **a migration da PR vai para
produção antes do merge**, pelo `scripts/release/manual.ts`: o release acima até o passo 4, sem Render e sem GitHub.
Quem roda é o Gabriel, ou alguém com o ok dele.

1. Baixe a CA da Supabase (uma vez): `curl -sL -o /tmp/supabase-ca.crt https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt`.
2. No checkout da branch da PR, **atualizada com a `main`**, de dentro de `packages/api`, o ensaio:

   ```bash
   RELEASE_DATABASE_URL='postgresql://postgres.<ref>:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt' \
     EXPECT_MIGRATION=<tag da migration da PR> DRY_RUN=true bun scripts/release/manual.ts
   ```

   Ele mostra as pendentes e o veredito de cada uma, sem tocar no banco, e sai 1 com "pendente: rode sem DRY_RUN"
   enquanto a migration da PR não estiver em produção: o ensaio nunca libera o merge. `DRY_RUN` só aceita `true` ou
   `false`: outro valor (`1`, `TRUE`) é recusado.
3. O mesmo comando sem `DRY_RUN` aplica. Só segue se **todas** as pendentes forem `auto`, ou com o código da retida
   (abaixo), com os mesmos prazos do release (10 s esperando lock, 2 minutos por comando, 5 minutos para a transação
   inteira). Depois de aplicar, confere cada uma pelo `created_at` e pelo hash do SQL lido antes.
4. **Só mescle com a saída 0 e a linha "`<tag>` (created_at N) está aplicada em produção, com o mesmo SQL do journal".**
   Com `EXPECT_MIGRATION`, a saída 0 só sai assim, em qualquer modo (sem ela, o `DRY_RUN` sai 0: é só o plano).
   O número de migrations no `/version` não basta: uma migration de outra PR já aplicada deixa a contagem igual sem a
   desta. Depois do merge, o Render publica sozinho; confira o `/version` (commit novo, migrations = o journal).

O script **para sem aplicar nada** (saída 1) quando:
- alguma pendente é `hold`, inclusive `CHECK`, `UNIQUE`, chave estrangeira, trigger, policy e o resto de "O que o
  verificador segura", e `APPROVE_HOLD` não traz o código destas pendentes. A retida espera o Gabriel, e com uma retida
  na fila nenhuma vai (o drizzle aplica todas as pendentes de uma vez);
- produção tem migration que o journal da branch não tem (de outra PR, ou aplicada à mão). Atualize a branch com a
  `main`;
- produção e journal divergem: migration que pela data já deveria estar aplicada e não está, contagem que não bate,
  banco sem registro.

Ele também sai 1, **mas as pendentes que podiam ir já foram aplicadas**, quando a migration da PR está em produção com
outro SQL (a PR mudou a migration depois de aplicada) ou o nome em `EXPECT_MIGRATION` não está no journal. O ensaio
mostra os dois casos antes. E se a conferência de depois do `apply` não bate (contagem, `created_at` ou hash do SQL
conferido antes), a saída avisa que o banco pode já ter mudado: não mescle nem rode de novo, fale com o Gabriel.

**Migration retida (`hold`).** O ensaio e a parada mostram o código das pendentes, o mesmo do `approve_hold` do release
(ex.: `0064_renda_sai_do_cliente@a1b2c3d4`):

1. Confira se a **API que está no ar** funciona com o banco depois da migration: ela continua atendendo até alguém
   mesclar e o Render terminar o deploy. Se não funciona (um `DROP COLUMN` de coluna que ela lê), não aplique por aqui:
   primeiro sai a PR que para de usar a coluna, depois a que a apaga.
2. Mande ao Gabriel o código, o SQL das pendentes, o motivo da retenção e o resultado do item 1. **O código só se usa com
   o ok dele para aquele código**: ver o código na tela não é ter o ok.
3. Com o ok, rode o comando sem `DRY_RUN` e com `APPROVE_HOLD='<código>'`. Ele aplica **todas** as pendentes, não só a retida.
4. O código vem do nome e do SQL de todas as pendentes. Se o script parar e mostrar outro, o SQL ou a fila mudou depois
   do ok: volte ao item 1 com o código novo. Só o nome, sem o hash, não libera.

O código só libera o `hold`. As outras paradas valem com ele, o `DRY_RUN` com ele não aplica nada, e a saída
0 continua dependendo do `EXPECT_MIGRATION`.

Ele só aceita `RELEASE_DATABASE_URL` (nunca `DATABASE_URL`, nem o `.env` da raiz), recusa banco local, o pooler de
transação (6543) e URL sem `sslmode=verify-full` com um `sslrootcert` que exista. No `pg` 8.23, `verify-full` confere a
cadeia e o nome com ou sem `uselibpqcompat=true`, que só muda o sentido de `require` e `verify-ca`.

**Saída deste modo:** antes de religar o Actions ou de criar a `RELEASE_ENABLED`, desligue o auto-deploy do Render
(passo 3 de "Configuração"). Senão o primeiro merge depois disso sobe a API antes de o release aplicar a migration, que
é o incidente da 0074 de novo.

## Configuração (uma vez)

Segredos do repositório: `PROD_DATABASE_URL` (pooler do Supabase em modo sessão, porta 5432), `RENDER_API_KEY`,
`RENDER_SERVICE_ID` (`srv-...`). Variáveis do repositório: `API_BASE_URL` (URL pública da API) e `RELEASE_ENABLED`.

Ordem de ligar:
1. Criar os segredos e a variável `API_BASE_URL`.
2. Depois do merge desta PR, rodar o workflow com `dry_run` ligado. Corrigir qualquer divergência.
3. No painel do Render, **Settings → Build & Deploy → Auto-Deploy: No**. (Em 19/10 isto ainda não tinha sido feito no
   `dw-aprova-z2lo`: ele publica a `main` sozinho, e foi assim que a `0074` ficou sem migration. Ver o incidente no `BACKLOG.md`.)
4. Criar a variável `RELEASE_ENABLED=true`. Até aqui o disparo automático fica desligado.
5. Rodar o workflow sem `dry_run` uma vez, com você acompanhando, para o primeiro deploy comandado.

## Voltar atrás à mão

Painel do Render → serviço `dw-aprova-api` → **Events** → o deploy anterior → **Rollback**. Migration não tem rollback:
o que passa sozinho só adiciona, então a API anterior continua funcionando com o banco novo.

## Fora do escopo

Backup de dados (um dump subiria dado de cliente para o GitHub; confira o backup do plano do Supabase à parte),
rollback de migration e deploy do site (Vercel segue como está).
