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
