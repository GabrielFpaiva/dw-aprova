# Percurso da reunião (E2E contra a API de verdade)

`percurso-da-reuniao.spec.ts` faz os 15 passos da seção 1 da spec
`docs/superpowers/specs/2026-09-29-supertask-reuniao-corretor-correspondente.md`: um corretor e um
correspondente levam um cliente do cadastro à entrega do imóvel, pelas telas, contra a API local.

Além dos 15, o passo **8b** (task 65): a análise de crédito virou etapa do processo entre os
documentos e a simulação, e a C02 só oferece "Cadastrar nova simulação" depois de o crédito ser
aprovado. O correspondente registra "Aprovado · 30% do imóvel" pelo "Registrar análise de crédito"
logo depois de aprovar os documentos (passo 8), e o passo 9 segue como antes. Entrou como 8b, e não
renumerando, para os passos seguirem os da tabela da spec.

E os passos **10.3** e **10.4** (task 105): a segunda leva do cliente, solteiro e de renda formal, é a
certidão de nascimento e o FGTS, e o envio ao banco espera as duas levas aprovadas. O corretor anexa as
duas na B09 (10.3), e o correspondente aprova na C03 (10.4) antes do envio do passo 11. O percurso das
correções faz o mesmo dentro do bloco "8b–12" (`anexarNaB09` e `aprovarNaC03`, em `percurso/comum.ts`).

## As correções (task 50)

`percurso-com-correcoes.spec.ts` roda na mesma config e na mesma semente, com outro cliente (outro CPF).
Ele refaz o caminho com as duas voltas que o percurso da reunião não tem:

- **8a** · o correspondente devolve o documento de identidade com um motivo (C03), o corretor vê o
  motivo na B09 e reanexa, e o aviso diz que o correspondente foi avisado. Na C02, o novo toma a vaga do
  devolvido (#140), e os quatro são aprovados.
- **12a** · inconformidade com "A correção é do corretor" (C05). A C02 e a C05 travam a conformidade até
  o corretor marcar "Corrigido" na B08. Depois, o correspondente usa "Reenviar para análise" na C02 e o
  passo 13 segue como antes.

Os dois specs rodam juntos em cerca de 1,3 min. Se a C02 e a C05 ignorarem a correção pendente, o 12a
falha.

## Como rodar

Postgres local na 5437, com um banco **local** já migrado. De dentro de `packages/site`:

```sh
PERCURSO_DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/<banco local>' \
  flock /tmp/claude-0/e2e.lock env NODE_USE_ENV_PROXY=1 \
  bun x playwright test -c playwright.percurso.config.ts
```

Sem `PERCURSO_DATABASE_URL`, usa o banco `postgres` local (o mesmo que a bateria da API trunca).
Na 5437 de hoje, o Postgres é o do Supabase local. Lá, `usuario.id` tem FK para `auth.users` (migration
0003), e a semente cria antes as contas do outro lado (`semearContaDeAcesso`). Um banco à parte no mesmo
servidor não serve, porque a migration do `pg_cron` só cria a extensão no banco `postgres`. A semente
trunca o banco: rode com o mutex da 5437, como a bateria da API.

A config (`playwright.percurso.config.ts`) sobe três coisas e derruba as três no fim:

| Porta | O quê |
|---|---|
| 3200 | `next dev` do site, com `NEXT_PUBLIC_API_URL` na 3201 e `NEXT_PUBLIC_SUPABASE_URL` na 3202 |
| 3201 | a API de `src/index.ts` (registry `real`), por `packages/api/scripts/api-percurso.ts` |
| 3202 | o Supabase de mentira (`packages/api/scripts/percurso/supabase-local.ts`), no mesmo processo da API |

Antes da API, `packages/api/scripts/seed-percurso.ts` **apaga** as tabelas da bateria da API e semeia
o ponto de partida: o corretor, o correspondente (o único disponível) e o gerente de
`scripts/percurso/contas.ts`, e um empreendimento publicado com a unidade A · 101. Por isso só roda
com `DATABASE_URL` em `localhost`/`127.0.0.1` (inclusive o `?host=` da query, que o `pg` usa) — o
`.env` da raiz aponta para o remoto e nenhum dos dois scripts o lê. Se ele chegar pelo ambiente (o
`nx` o injeta), os segredos e destinos externos da API do percurso são sobrescritos por
`scripts/percurso/ambiente.ts`: o Supabase de mentira nunca assina com o `AUTH_JWT_SECRET` herdado.

Para usar o mesmo ambiente na mão (ensaiar a reunião), de dentro de `packages/api`:

```sh
export DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/<banco local>'
bun scripts/seed-percurso.ts && bun scripts/api-percurso.ts
```

e o site com as mesmas `NEXT_PUBLIC_*` da config. Senha das três contas: `Percurso#2026`.

## O que é de verdade e o que é simulado

Não há Supabase nesta máquina (nem Auth nem Storage), e o percurso não usa `page.route` nenhum.

- **Tudo o que é da API é o código de produção:** Drizzle no Postgres local, `verifyToken`
  conferindo o JWT com `AUTH_JWT_SECRET` (HS256), `SupabaseDocumentoStorage`, o leitor do PDF da
  simulação, o carimbador. A única troca é o `EmailProvider`, que vira o `MockEmailProvider` depois
  do boot, para nenhuma notificação sair para a internet.
- **Auth:** o Supabase de mentira atende `POST /auth/v1/token?grant_type=password` do
  `@supabase/supabase-js` do navegador. Entra quem está ativo na tabela `usuario`, com a senha única;
  o `access_token` sai assinado com o mesmo `AUTH_JWT_SECRET` que a API confere, com `sub`, `email`
  e `app_metadata.papel`, como o Supabase de verdade emite.
- **Storage:** as rotas que o `SupabaseDocumentoStorage` e o navegador usam (URL assinada de envio e
  de leitura, `PUT` do arquivo, `info`, download, remoção), com os arquivos na memória do processo.
- **PDFs:** `fixtures/documento.pdf` (uma página, sem dado pessoal) e `fixtures/simulacao.pdf`, o
  PDF sintético do simulador de `packages/api/tests/support/pdfDaSimulacao.ts` (os mesmos rótulos
  e posições do de verdade, valores inventados). Para regerar o segundo, de `packages/api`:
  `bun -e "import {gerarPdfDaSimulacao} from '@test/support/pdfDaSimulacao'; await Bun.write('../site/e2e/fixtures/simulacao.pdf', await gerarPdfDaSimulacao())"`.
