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
| `AUTH_JWKS_URL` | vazio | `https://bdvpuehruuycahqejnps.supabase.co/auth/v1/.well-known/jwks.json` |
| `AUTH_JWT_SECRET` | segredo que o `supabase start` imprime | não usar; a JWKS tem precedência |
| `CORS_ORIGINS` | `http://localhost:3000` | domínio do site e do Hub |

A service role passa por cima da RLS. Ela nunca vai para o app, para o site, nem para
qualquer código que rode no navegador.

## Migrar produção

O schema é das migrations do Drizzle. **`supabase db push` não serve** — ele aplica
`supabase/migrations`, que fica vazio de propósito.

```bash
DATABASE_URL='<string de conexão de produção>' bun x nx run api:migrate:dev
```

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

**`site_url` ainda é `http://localhost:3000`.** É o endereço para onde o convite e a
recuperação de senha mandam a pessoa. Enquanto ficar assim, esses e-mails apontam para a
máquina de quem clicar.

**Senha do banco.** Ninguém aplicou as migrations em produção ainda, porque isso precisa da
senha definida na criação do projeto. Ela pode ser redefinida no painel, em Settings →
Database.

**E-mail transacional.** O envio padrão do Supabase é limitado e não serve para produção. É
a task `Infra · E-mail transacional e deploy`.
