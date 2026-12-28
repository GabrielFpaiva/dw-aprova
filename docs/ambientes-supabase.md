# Ambientes Supabase

**Atualizado:** 2026-09-24 (rotinas ligadas em produção; API no Render)
**Spec:** `superpowers/specs/2026-09-03-supabase-banco-e-storage-design.md`

## Os ambientes que existem hoje

| Ambiente | Onde | Como se conecta |
|---|---|---|
| Local | Supabase CLI na própria máquina | `bun run stack:up`, valores no `.env.example` |
| Produção | projeto `dw-aprova`, ref `bdvpuehruuycahqejnps`, região `sa-east-1` | variáveis de ambiente do deploy |

**Não existe homologação.** Há um projeto só, então "por ambiente" hoje significa local e
produção. Enquanto for assim, a única barreira entre um teste e o dado real é quem está
digitando — ver as pendências no fim.

O repositório está linkado ao projeto de produção (`supabase link`), o que grava o ref em
`supabase/.temp/`, fora do git.

## O que já está configurado em produção

- Projeto na região de São Paulo, como a spec exige para dado pessoal com CPF e documento
- Bucket `documentos` **privado**, aceitando PDF, JPEG, PNG e HEIC. O limite de tamanho é o
  da `G05` (migration `0031`): em 24/09 estava em 10 MiB
- Bucket `copias-titular` **privado**, 50 MiB, para a cópia dos dados do titular (LGPD)
- Bucket `empreendimentos` **público**, só PNG e JPEG, com o limite da `G05`: as fotos do
  empreendimento (task 74). Criado pela migration `0047`, que se aplica à mão como toda migration
  de produção. Nunca listado: não se cria policy de `select` em `storage.objects` para ele
- TOTP habilitado para inscrição e verificação
- Confirmação de e-mail exigida no cadastro
- **Cadastro público desligado.** O Hub só tem perfil interno, que entra por convite, então
  não havia motivo para qualquer pessoa poder criar conta no Auth do projeto. O convite
  continua funcionando: ele passa pela API administrativa, que não depende do cadastro aberto
- JWKS respondendo em `https://bdvpuehruuycahqejnps.supabase.co/auth/v1/.well-known/jwks.json`,
  com chaves **ES256** — é assimétrico, então a API verifica sessão sem guardar segredo de
  assinatura nenhum

O caminho de arquivo foi exercido contra produção: URL de envio assinada aceita o upload, a
URL de leitura devolve o conteúdo, a mesma URL sem o token e a rota pública do bucket são
recusadas, e o objeto de verificação foi removido depois.

## Variáveis por ambiente

O `.env.example` traz os valores **locais**, que são iguais em toda máquina e não são
segredo. Produção não entra no repositório: cada valor abaixo vai nos secrets da plataforma
de deploy.

| Variável | Local | Produção |
|---|---|---|
| `DATABASE_URL` | `postgres://postgres:postgres@127.0.0.1:5437/postgres` | session pooler com a CA verificada (ver "API no Render") |
| `SUPABASE_URL` | `http://127.0.0.1:54321` | `https://bdvpuehruuycahqejnps.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | chave local do CLI | service role do projeto — **só no servidor** |
| `SUPABASE_BUCKET_DOCUMENTOS` | `documentos` | `documentos` |
| `SUPABASE_BUCKET_COPIAS` | `copias-titular` | `copias-titular` (o código usa esse nome se a variável faltar) |
| `SUPABASE_BUCKET_EMPREENDIMENTOS` | `empreendimentos` | `empreendimentos` (o código usa esse nome se a variável faltar; a migration `0047` cria com esse nome) |
| `AUTH_JWKS_URL` | vazio | `https://bdvpuehruuycahqejnps.supabase.co/auth/v1/.well-known/jwks.json` |
| `AUTH_JWT_SECRET` | segredo que o `supabase start` imprime | não usar; a JWKS tem precedência |
| `CORS_ORIGINS` | `http://localhost:3000` | domínio do site e do Hub |
| `ROTINAS_TOKEN` | qualquer valor longo, igual ao `rotinas_token` do Vault local | `openssl rand -hex 32`, igual ao `rotinas_token` do Vault |
| `APP_URL` | vazio (vale o padrão `https://dw-aprova-app.vercel.app`) | opcional: sobrescreve o endereço do botão "Abrir o app" dos e-mails ao cliente |

A service role passa por cima da RLS. Ela nunca vai para o app, para o site, nem para
qualquer código que rode no navegador.

## Rotinas periódicas (`pg_cron`)

A migration 0017 liga `pg_cron` e `pg_net`, e estas migrations agendam os jobs (spec
`2026-09-22-rotinas-periodicas-design.md`):

| Job | Quando | Chama | Migration |
|---|---|---|---|
| `dw-rotina-diaria` | `0 11 * * *` (8 h em João Pessoa) | `POST <rotinas_url>/rotinas/diaria` | `0017` |
| `dw-reenvio-de-emails` | `*/15 * * * *` | `POST <rotinas_url>/rotinas/reenvio` | `0017` |
| `dw-lembretes-de-visita` | `*/10 * * * *` | `POST <rotinas_url>/rotinas/lembretes` | `0021` |
| `dw-reconsulta-de-credito` | `*/30 * * * *` | `POST <rotinas_url>/rotinas/reconsulta-de-credito` | `0030` |
| `dw-distribuicao-de-leads` | `* * * * *`, só com a distribuição ligada | `POST <rotinas_url>/rotinas/distribuicao` | `0087` |
| `dw-leitura-da-meta` | `5 * * * *` | `POST <rotinas_url>/rotinas/leitura-da-meta` | `0090` |

A rotina diária também sinaliza processo parado e cliente sem contato, recolhe documento
`ENVIANDO` abandonado, expira a cópia dos dados do titular e manda o resumo das 8 h.

A URL e o token saem do **Vault** na hora de rodar, e não da migration: variam por ambiente, e
segredo não entra no repositório. **Sem os dois segredos o job roda e não chama nada.** Para
ligar, uma vez por ambiente, no SQL do projeto:

```sql
select vault.create_secret('https://<url da API>', 'rotinas_url');
select vault.create_secret('<o mesmo valor do ROTINAS_TOKEN da API>', 'rotinas_token');
```

Em produção dá para rodar o SQL sem a senha do banco, pelo CLI já linkado, com o token lido de
um arquivo para não passar pelo terminal:

```bash
T=$(mktemp) && (umask 077; printf "select vault.create_secret('%s','rotinas_url');\nselect vault.create_secret('%s','rotinas_token');\n" \
  'https://<url da API>' "$(tr -d '\n' < <arquivo com o token>)" > "$T") \
  && supabase db query --linked -f "$T" >/dev/null 2>&1; echo "exit=$?"; rm -f "$T"
```

No **local**, quem chama é o Postgres de dentro do Docker, então a URL é
`http://host.docker.internal:3333` — `localhost` seria o próprio container. A API local precisa
estar rodando com o mesmo `ROTINAS_TOKEN`.

Para trocar um valor: `select vault.update_secret(id, '<novo>') from vault.secrets where name =
'rotinas_token';`. As execuções ficam em `cron.job_run_details`, e as respostas da API em
`net._http_response`.

**Como ler o resultado:**

| O que aparece | Significa |
|---|---|
| `cron.job_run_details` com `0 rows` | faltam os segredos no Vault: o job rodou e não chamou nada |
| `cron.job_run_details` com `1 row` | o job chamou a API; a resposta está em `net._http_response` |
| resposta `503 ROTINAS_DESLIGADAS` | a API está sem `ROTINAS_TOKEN` |
| resposta `401 NAO_AUTENTICADO` | o token do Vault é diferente do `ROTINAS_TOKEN` da API |
| resposta `500 ERRO_INESPERADO` | erro dentro da rotina; ver "API no Render" |

**O `pg_cron` no remoto não precisa do painel.** O `postgres` não é superusuário, mas o Supabase
libera `CREATE EXTENSION` para `pg_cron` e `pg_net` (`supautils.privileged_extensions`). A `0017`
foi aplicada pelo deploy e criou as duas extensões em produção.

**Estado em produção (24/09):** os quatro jobs ativos e os dois segredos no Vault. Das 21:10
às 21:30 UTC, lembretes, reenvio e reconsulta de crédito rodaram sozinhos seis vezes, todas
respondidas com 200. A rotina diária roda às 11:00 UTC.

## API no Render

O serviço é o `dw-aprova-z2lo`, em `https://dw-aprova-z2lo.onrender.com`. Hoje o Render
**não aplica** migration no deploy e **publica a `main` sozinho** a cada merge: em 19/10 o commit novo estava no ar e a
`0074` não estava no banco (`/version` com 72 migrations). Por isso a migration da PR entra em produção antes do merge,
pelo `scripts/release/manual.ts` (o release sem Render, com o classificador, os prazos de lock e a conferência pelo
`created_at` e pelo hash): `docs/release-pipeline.md`, "Migração à mão enquanto o Actions está parado" (incidente de
19/10, no `BACKLOG.md`). O que este documento diz mais
adiante de migration "aplicada pelo deploy" (a `0017`, as de 24/09) é histórico e não foi reconferido.

O `DATABASE_URL` usa o **session pooler** com a CA verificada, pelos dois motivos da seção
"Migrar produção" abaixo. A conexão direta é só IPv6, e o Render não tem saída IPv6:

```
postgresql://postgres.bdvpuehruuycahqejnps:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=/etc/secrets/supabase-ca.crt
```

A CA fica num **Secret File** do Render chamado `supabase-ca.crt` (Environment → Secret Files),
que o Render monta em `/etc/secrets/`. **Sem esse arquivo, toda rota que lê o banco responde 500
e o `/health` continua 200**, porque o `/health` não toca o banco. Foi o que aconteceu em 24/09.

As chaves de produção (senha do banco, secret key do Supabase, `CLIENTE_TOKEN_SECRET` e chave do
Resend) foram trocadas em 24/09.

## Migrar produção

O schema é das migrations do Drizzle. **`supabase db push` não serve** — ele aplica
`supabase/migrations`, que fica vazio de propósito.

Duas coisas atrapalham antes de o comando funcionar, e as duas custam tempo para descobrir:

**A conexão direta não serve.** `db.<ref>.supabase.co` resolve só para IPv6, e de rede IPv4
o erro é `Network is unreachable`, que parece projeto fora do ar. Use o **session pooler**,
na porta 5432 — não a 6543, que é o pooler de transação e não é para migration:

```
aws-0-sa-east-1.pooler.supabase.com:5432   usuário postgres.<ref>
```

**O certificado do pooler precisa da CA da Supabase.** Sem ela o `pg` recusa com
`SELF_SIGNED_CERT_IN_CHAIN`, no meio de um `CREATE SCHEMA` — o erro não fala de TLS. Baixe
uma vez e aponte para ela:

```bash
curl -sL -o /tmp/supabase-ca.crt \
  https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
```

A alternativa preguiçosa é `sslmode=no-verify`, que desliga a verificação. Não use: esta
conexão carrega CPF e documento, e sem verificar o certificado não há como saber com quem
se está falando.

Com as duas resolvidas, a migration de uma PR vai pelo `scripts/release/manual.ts` (ver `docs/release-pipeline.md`),
que usa esta mesma URL em `RELEASE_DATABASE_URL`. O `drizzle-kit migrate` direto abaixo não tem prazo de lock nem
classificador: fica para o que o Gabriel decidir à mão.

```bash
cd packages/api
DATABASE_URL='postgresql://postgres.<ref>:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt' \
  bun x drizzle-kit migrate --config=drizzle.config.ts
```

A senha é a do banco, definida na criação do projeto. Ela **não fica neste repositório**:
está no painel, em Settings → Database, onde também dá para redefinir, e em produção mora no
cofre de secrets da plataforma de deploy. Credencial commitada não sai mais do histórico do
git, e esta abre o banco que guarda CPF, documento com foto e imagem facial.

Na máquina de quem já rodou isso ela fica em `.env.production.local`, na raiz do
repositório, que o `.gitignore` cobre pelo padrão `.env.*.local`. Com esse arquivo no lugar:

```bash
cd packages/api
set -a && . ../../.env.production.local && set +a
bun x drizzle-kit migrate --config=drizzle.config.ts
```

Em 24/09 produção tinha **35 migrations** (`0000` a `0034`), aplicadas pelo deploy do Render.
Antes disso ficou parada na `0016` por alguns dias, sem ninguém perceber.

Estado em 04/09, conferido no banco de produção na época:

| O que | Situação |
|---|---|
| Tabelas em `public` | `jornada`, `usuario` — nada além |
| `usuario_id_auth_users_fk` | existe, referencia `auth.users(id)`, `ON DELETE CASCADE` |
| RLS | ligada em `jornada` e `usuario`, **zero policies** |
| Grants para `anon` e `authenticated` | nenhum |
| Migrations registradas | 4 |

Nada de criar ou alterar tabela pelo Studio, nem em produção nem no local: o schema é o que
está em `packages/api/src/shared/db/drizzle/migrations`.

O bucket é a exceção conhecida a essa regra. Bucket vive no schema `storage`, que é do
Supabase e o Drizzle não gerencia — no local ele é declarado em `supabase/config.toml`, e em
produção foi criado uma vez pela API do projeto. Se algum dia aparecer um segundo bucket,
ele precisa ser criado nos dois lugares. O `empreendimentos` (task 74) já nasce assim: declarado no
`config.toml` e criado em produção pela migration `0047`, guardada por `to_regclass('storage.buckets')`
como a `0011`.

## Pendências

**Plano gratuito, sem backup.** A organização está no plano `free` e o projeto **não tem
backup nenhum** (`backups: []`, PITR desligado). O levantamento de infraestrutura pede
"backup diário verificado" — restaurar precisa ser testado, não presumido. Guardar CPF,
documento com foto e imagem facial de terceiro sem backup é risco que não se resolve com
código. Precisa do plano Pro.

**MFA pode não valer no plano gratuito.** O TOTP está ligado na configuração, mas o próprio
Supabase documenta MFA como recurso do plano Pro. Antes de desenhar as telas 01, 02 e 04 em
cima disso, vale confirmar que o segundo fator é de fato exigido no plano atual.

**Sem ambiente de homologação.** Um projeto só significa que qualquer teste que precise de
serviço remoto acontece em cima do dado de produção.

**`site_url` ainda é `http://localhost:3000`, e por enquanto está certo assim.** Nem o Hub
nem o site estão publicados, então não existe domínio para apontar. É o endereço para onde
convite e recuperação de senha mandam a pessoa: **enquanto não for trocado, nenhum dos dois
funciona fora da máquina de quem clicar**. Trocar é o primeiro passo do dia em que o Hub
subir, junto com `CORS_ORIGINS`.

**E-mail transacional.** O envio padrão do Supabase é limitado e não serve para produção. É
a task `Infra · E-mail transacional e deploy`.

**Observações de 24/09, para o time decidir:**

- **Os 500 das rotas não aparecem no log.** `packages/api/src/shared/http/Router.ts` (linhas
  145–151) transforma o erro inesperado em 500 sem registrar nada. Só o `onError` do
  `App.ts` loga, e as rotas não passam por ele. Então o log do Render não mostra por que uma rota
  falhou, e em 24/09 foi preciso reproduzir o erro fora para achar a causa.
- **O `render.yaml` não é o que está no ar.** Ele declara o serviço `dw-aprova-api`; o serviço
  real é o `dw-aprova-z2lo`, criado à mão, e as variáveis do arquivo não se aplicam a ele. Hoje
  não quebra nada, mas quem ler o arquivo acha que é a configuração real.
- **`RESEND_FROM_EMAIL` está com `onboarding@resend.dev`**, o remetente de teste do Resend, que
  pelo que se sabe só entrega para o dono da conta. Usar um remetente próprio exige verificar
  um domínio no Resend.
- **Faltam no Render `SERASA_*`, `FCM_SERVICE_ACCOUNT` e `HUB_URL`.** A reconsulta de crédito e
  o push rodam, mas sem essas variáveis não fazem o trabalho de verdade.

**RLS é rede de proteção, não autorização.** As duas tabelas estão com RLS ligada e nenhuma
policy, o que fecha o schema `public` para as roles `anon` e `authenticated` — a chave
publicável vai no front. Quem autoriza continua sendo o usecase, pelo `papeis` no `Handler`.
Se algum dia alguém adicionar policy para "resolver permissão", passam a existir duas fontes
da verdade que ninguém testa juntas.
