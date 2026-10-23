# Reset de produção antes da operação real

**Escrito em:** 2026-10-23, a partir de `main` em `2f3d44b8`. **Quem roda:** o Gabriel, ou alguém com o ok dele.
Operação destrutiva em produção é decisão dele (CLAUDE.md), e o banco **não tem backup** (plano gratuito do Supabase,
`backups: []`, PITR desligado, conferido em 23/10).

## O que havia em produção em 23/10 (só contagens)

- Dados de teste: 15 clientes, 9 leads, 7 interesses, 7 negociações, 6 processos da Caixa, 27 documentos (31 arquivos
  no bucket `documentos`, 1 no `downloads`), 14 sessões do app, 41 notificações, 290 eventos de auditoria.
- Equipe (`usuario`): 8 contas (3 corretores, 2 gerentes, 3 correspondentes, 1 inativo).
- `auth.users`: 179 contas, **171 sem linha em `usuario`** (sobras de testes).
- Estoque: 5 empreendimentos, 15 unidades. **Reais ou de teste: a confirmar com a DW.**
- 4 jobs do `pg_cron` (não são tocados) e 75 migrations (idem).

## Decisões antes de rodar

1. **Quem fica com conta.** O padrão do script mantém os gerentes ativos, que são quem convida o resto. Para outra lista,
   `MANTER_EMAILS=a@dw.com,b@dw.com`. Quem sai cria a conta de novo pelo convite (A11 · Equipe).
2. **Os imóveis ficam?** Padrão: ficam, e toda unidade volta a `DISPONIVEL`. `MANTER_IMOVEIS=false` apaga o estoque.
3. **Backup antes, mesmo sendo dado de teste:** é o único jeito de voltar atrás. E vale considerar o plano Pro antes do
   primeiro cliente real (`docs/ambientes-supabase.md`, "Plano gratuito, sem backup").

## Passo a passo

Tudo de dentro de `packages/api`, com a CLI do Supabase logada (`supabase login`) e a CA baixada:

```bash
curl -sL -o /tmp/supabase-ca.crt https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt
export RESET_DATABASE_URL='postgresql://postgres.bdvpuehruuycahqejnps:<senha>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt'
```

1. **Backup, fora do repositório** (tem CPF e documento; nunca no GitHub):
   ```bash
   mkdir -p ~/backups-dw && chmod 700 ~/backups-dw
   supabase db dump --linked --project-ref bdvpuehruuycahqejnps -f ~/backups-dw/2026-10-23-schema.sql
   supabase db dump --linked --project-ref bdvpuehruuycahqejnps --data-only --use-copy -f ~/backups-dw/2026-10-23-dados.sql
   supabase storage ls --linked --project-ref bdvpuehruuycahqejnps -r ss:///documentos > ~/backups-dw/2026-10-23-storage.txt
   ```
   Os arquivos do storage em si: `supabase storage cp -r --linked ss:///documentos ~/backups-dw/documentos`.
2. **Ensaio** (padrão): mostra o plano, as contas que ficam e saem (e-mail mascarado) e não altera nada.
   ```bash
   bun scripts/reset-producao/reset-producao.ts
   ```
3. **Reset do banco**, numa transação só; qualquer erro desfaz tudo:
   ```bash
   DRY_RUN=false CONFIRMO_RESET=bdvpuehruuycahqejnps bun scripts/reset-producao/reset-producao.ts
   ```
4. **Storage** (o script não toca):
   ```bash
   supabase storage rm -r --linked --project-ref bdvpuehruuycahqejnps ss:///documentos
   supabase storage rm -r --linked --project-ref bdvpuehruuycahqejnps ss:///downloads
   ```
5. **Conferir:** `supabase db query --linked --project-ref bdvpuehruuycahqejnps "select relname, n_live_tup from
   pg_stat_user_tables where schemaname='public' and n_live_tup > 0 order by 1"` deve listar só `usuario` (as contas
   mantidas), `empreendimento` e `unidade` (se mantidos). E `GET /version` da API segue com 75 migrations.
6. **Equipe de volta:** o gerente convida cada corretor, correspondente e gerente em A11 · Equipe. Antes do primeiro
   cliente real, decidir o 2FA (task 101.8).

## O que o script faz e não faz

- Faz: `TRUNCATE` de toda tabela do `public` menos `usuario`, `regra_operacional` e os imóveis (por opção), **sem
  `CASCADE`** (tabela mantida que apontasse para uma apagada faria o Postgres recusar, em vez de levar junto);
  unidades de volta a `DISPONIVEL`; `DELETE` em `auth.users` de quem não fica (cascata para `usuario`); confere que
  sobrou exatamente o número de contas esperado antes do `commit`.
- Não faz: storage, `pg_cron`, migrations, `drizzle.__drizzle_migrations`, Auth de app (os clientes do app não usam
  `auth.users`: as sessões deles são tabela do `public` e vão no `TRUNCATE`).
- Só aceita `RESET_DATABASE_URL` com `sslmode=verify-full` e a CA, no pooler de sessão (5432), nunca banco local, e só
  apaga com `DRY_RUN=false CONFIRMO_RESET=<ref>`. Nunca lê `DATABASE_URL` nem o `.env` da raiz.
