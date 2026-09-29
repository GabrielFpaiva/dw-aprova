# 32 · API · Índice de `evento_auditoria` por `(entidade, entidade_id, em)` — design

> Vem da decisão 5 de `2026-09-29-decisoes-da-supertask.md` (o SQL e as notas de aplicação estão
> lá) e do review da #131, que tirou uma segunda leitura da trilha da C02 porque cada leitura varria
> a tabela. Linha 32 do `docs/BACKLOG.md`.
>
> **Estado:** proposta, não implementada. **Dono sugerido:** Gabriel (a migration vai à mão em
> produção, e a supertask reservou migration a ele).

## Como é hoje

`evento_auditoria` (`packages/api/src/shared/db/drizzle/schema/auditoria.ts:26-54`) tem três
índices:

- `evento_auditoria_cliente_idx` em `(cliente_id, em)` (`:43`);
- `evento_auditoria_em_idx` em `(em)` (`:44`);
- o único parcial `evento_sinal_unico` em `(acao, entidade_id, dados->>'desde')`, só para as duas
  ações `sinalizar_*` (`:50-52`).

Nenhum começa por `entidade`. As leituras que filtram por entidade, conferidas na `main`:

| Leitura | Onde | Forma | Com o índice novo |
|---|---|---|---|
| Trilha do processo da C02 (`etapasDoProcesso`) | `hub/repositories/DrizzleLeiturasDoCorrespondente.ts:76-80` | `entidade = 'processo_caixa' and entidade_id = $1 order by em desc, id desc` | atende inteiro (varredura para trás no índice) |
| Tempo médio de análise da C06, subconsulta `saida` | `DrizzleLeiturasDoCorrespondente.ts:547-551` | `min(em) where entidade = … and entidade_id = ch.entidade_id and em > …` | atende inteiro (a decisão 5 mediu `Index Only Scan`) |
| Chegada à análise da C06, `chegada` | `DrizzleLeiturasDoCorrespondente.ts:538-545` | `entidade = 'processo_caixa' and dados->>'etapa' = 'EM_ANALISE'`, com join | só o prefixo `entidade` |
| Concluídos no mês (C06 e A07/C01) | `DrizzleLeiturasDoCorrespondente.ts:509-515`; `DrizzleLeiturasDoHub.ts:610-615` | `entidade = 'processo_caixa' and dados->>'etapa' = … and em` no mês, `entidade_id in (…)` | prefixo `entidade`, e `entidade_id in` do correspondente |
| Processos parados (rotina) | `rotina/repositories/Candidatos.ts:73-76` | `left join … on e.entidade = 'processo_caixa' and e.entidade_id = p.id` | atende inteiro, um acesso por processo vivo |
| Histórico da negociação (aba da B08/A04) | `hub/repositories/DrizzleLeiturasDasAbas.ts:133-146` | `cliente_id = … and entidade_id in (…)` | já vai pelo `cliente_idx`; o novo não muda |

O custo está registrado no próprio código: "`evento_auditoria` não tem índice por entidade, e cada
leitura a mais varre a tabela" (`DrizzleLeiturasDoCorrespondente.ts:65-66`). A decisão 5 conferiu no
banco local: o `EXPLAIN` de `etapasDoProcesso` dá `Seq Scan on evento_auditoria`; com o índice
criado numa transação desfeita, vira `Index Scan Backward using evento_auditoria_entidade_idx`.

A última migration é a `0043_simulacao_sem_proponentes.sql`
(`packages/api/src/shared/db/drizzle/migrations/`). Produção tem até a `0043` aplicada (supertask,
seção 1).

A decisão 5 cita "C02, C06 e A06". C02 e C06 estão na tabela acima. **Na A06 não achei leitura por
entidade:** as consultas da auditoria no detalhe do cliente/negociação do Dono vão por `cliente_id`
(`DrizzleLeiturasDoHub.ts:355-380`). Não confirmado de onde veio o "A06"; o índice não a atrapalha.

## O que muda

**Só banco.** Nenhum código de leitura muda: as consultas já têm a forma que o índice atende.

1. No schema, no array de índices de `eventoAuditoria` (`auditoria.ts:42-53`):

   ```ts
   /** A trilha de uma entidade (C02, C06, rotina de parados, task 19): sem ele, cada leitura varre a tabela. */
   index('evento_auditoria_entidade_idx').on(table.entidade, table.entidadeId, table.em),
   ```

2. `bun x drizzle-kit generate` dentro de `packages/api` gera a `0044_<nome>.sql`, o snapshot e a
   linha do `_journal.json`. Conferir que o SQL gerado é só isto e trocar por `IF NOT EXISTS` à mão
   se o gerador não puser:

   ```sql
   CREATE INDEX IF NOT EXISTS "evento_auditoria_entidade_idx"
     ON "evento_auditoria" USING btree ("entidade", "entidade_id", "em");
   ```

3. O comentário de `DrizzleLeiturasDoCorrespondente.ts:65-66` deixa de ser verdade: passa a dizer
   que a trilha é lida uma vez por economia de ida ao banco, não por falta de índice.

**Aplicação** (notas da decisão 5, e o que a supertask pediu):

- Local: `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit
  migrate --config=drizzle.config.ts`, de dentro de `packages/api`. O banco local é um só para todos
  os worktrees.
- Produção: o `render.yaml:16-17` roda `drizzle-kit migrate` no `preDeployCommand`, e o `CLAUDE.md`
  diz que não há por que migrar o remoto da máquina. A supertask (seção 2) pediu o contrário para as
  migrations dela: "vai à mão no banco de produção pelo pooler, depois do deploy da API que não
  depende dela". Para esta migration os dois caminhos dão certo, porque a API não depende dela. A
  proposta está na pergunta 1.
- O `drizzle-kit migrate` roda dentro de transação, então **não aceita `CONCURRENTLY`**. Hoje a tabela
  é pequena e o lock de escrita do `CREATE INDEX` dura pouco. Se ela crescer antes de a migration
  sair: aplicar à mão no pooler com `CREATE INDEX CONCURRENTLY IF NOT EXISTS …` e deixar a `0044`
  com `IF NOT EXISTS`, para o `preDeployCommand` passar sem erro.
- O trigger append-only (`evento_auditoria_append_only`) barra `UPDATE`/`DELETE`, não `CREATE INDEX`.

## Fora do escopo

- Índice por `acao`: a consulta dos avisos de desistência da A01 filtra por
  `acao = 'avisar_desistencia'` (`DrizzleLeiturasDoDono.ts:41-50`) e continua varrendo. Entra com a
  task 35, se o "Manter venda" for feito, ou quando o `EXPLAIN` mostrar custo.
- Índice de expressão em `dados->>'etapa'` para os "concluídos no mês": com o prefixo `entidade` e o
  filtro de mês o custo já cai; medir antes de acrescentar.
- A leitura da aba Histórico da C02 (task 19): é quem mais ganha, mas é outra task.

## Perguntas em aberto

1. **Aplicar em produção pelo `preDeployCommand` ou à mão pelo pooler?** Proposta: deixar o
   `preDeployCommand` aplicar (é o caminho do `CLAUDE.md` e do `render.yaml`), porque a migration só
   cria índice com `IF NOT EXISTS` e a API não depende dela. Antes do merge, conferir o tamanho da
   tabela em produção (`select count(*) from evento_auditoria`); acima de ~1 milhão de linhas, criar
   antes à mão com `CONCURRENTLY`.
2. **Nome da migration.** Proposta: `0044_indice_da_trilha_por_entidade`.

## Pronto quando

- `auditoria.ts` tem o índice e a `0044` só cria ele, com `IF NOT EXISTS`.
- Local: `EXPLAIN` da consulta de `etapasDoProcesso` (com um id qualquer) mostra `Index Scan … using
  evento_auditoria_entidade_idx`, e a subconsulta `saida` da C06, `Index Only Scan`. O resultado vai na
  descrição da PR.
- `bun test` de dentro de `packages/api` passa sem mudança (nenhum teste novo é necessário: nada de
  comportamento muda). Opcional: um teste de integração que lê `pg_indexes` e confere que
  `evento_auditoria_entidade_idx` existe, no molde dos testes de schema que já existam (não conferi
  se há um).
- Em produção, depois do deploy: `select indexname from pg_indexes where tablename =
  'evento_auditoria'` lista o índice.

## Tamanho e dependências

Pequena. Não depende de nada. A task 19 (aba Histórico da C02) deve entrar depois dela.
