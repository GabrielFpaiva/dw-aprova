# Ambientes Supabase

**Atualizado:** 2026-09-04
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
- Bucket `documentos` **privado**, limite de 50 MiB, aceitando PDF, JPEG, PNG e HEIC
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
| `DATABASE_URL` | `postgres://postgres:postgres@127.0.0.1:5437/postgres` | string de conexão do projeto, com a senha do banco |
| `SUPABASE_URL` | `http://127.0.0.1:54321` | `https://bdvpuehruuycahqejnps.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | chave local do CLI | service role do projeto — **só no servidor** |
| `SUPABASE_BUCKET_DOCUMENTOS` | `documentos` | `documentos` |
| `SUPABASE_BUCKET_COPIAS` | `copias-titular` | `copias-titular` (privado; criar no painel, como o de documentos) |
| `AUTH_JWKS_URL` | vazio | `https://bdvpuehruuycahqejnps.supabase.co/auth/v1/.well-known/jwks.json` |
| `AUTH_JWT_SECRET` | segredo que o `supabase start` imprime | não usar; a JWKS tem precedência |
| `CORS_ORIGINS` | `http://localhost:3000` | domínio do site e do Hub |
| `ROTINAS_TOKEN` | qualquer valor longo, se quiser rodar as rotinas | `openssl rand -hex 32`, igual ao `rotinas_token` do Vault |

A service role passa por cima da RLS. Ela nunca vai para o app, para o site, nem para
qualquer código que rode no navegador.

## Rotinas periódicas (`pg_cron`)

A migration 0017 liga `pg_cron` e `pg_net` e agenda dois jobs (spec
`2026-09-22-rotinas-periodicas-design.md`):

| Job | Quando | Chama |
|---|---|---|
| `dw-rotina-diaria` | `0 11 * * *` (8 h em João Pessoa) | `POST <rotinas_url>/rotinas/diaria` |
| `dw-reenvio-de-emails` | `*/15 * * * *` | `POST <rotinas_url>/rotinas/reenvio` |

A URL e o token saem do **Vault** na hora de rodar, e não da migration: variam por ambiente, e
segredo não entra no repositório. **Sem os dois segredos o job roda e não chama nada.** Para
ligar, uma vez por ambiente, no SQL do projeto:

```sql
select vault.create_secret('https://<url da API>', 'rotinas_url');
select vault.create_secret('<o mesmo valor do ROTINAS_TOKEN da API>', 'rotinas_token');
```

No **local**, quem chama é o Postgres de dentro do Docker, então a URL é
`http://host.docker.internal:3333` — `localhost` seria o próprio container.

Para trocar um valor: `select vault.update_secret(id, '<novo>') from vault.secrets where name =
'rotinas_token';`. As execuções ficam em `cron.job_run_details`, e as respostas da API em
`net._http_response`.

**Antes do primeiro deploy com a 0017:** confirmar que o papel do `preDeployCommand` consegue criar
`pg_cron` no projeto remoto. No local o `postgres` cria. Se no remoto não puder, a migration falha e
o deploy trava — aí a extensão precisa ser ligada no painel antes.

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

Com as duas resolvidas:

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

Estado depois da última execução, conferido no banco de produção:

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
ele precisa ser criado nos dois lugares.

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

**RLS é rede de proteção, não autorização.** As duas tabelas estão com RLS ligada e nenhuma
policy, o que fecha o schema `public` para as roles `anon` e `authenticated` — a chave
publicável vai no front. Quem autoriza continua sendo o usecase, pelo `papeis` no `Handler`.
Se algum dia alguém adicionar policy para "resolver permissão", passam a existir duas fontes
da verdade que ninguém testa juntas.
