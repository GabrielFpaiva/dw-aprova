# Migrations pendentes para produção — supertask da reunião de 29/09 (noite)

Decisão do Gabriel (30/09): as migrations das tasks 55–74 **não** vão para produção uma a uma. As PRs
com migration entram na branch `integracao/supertask-gerente`, e não na `main`: o Render sobe a API a
cada merge na `main`, e a API que lê coluna nova sem a coluna derruba as telas. No fim do lote:

1. aplicar à mão, pelo pooler do Supabase e com o ok do Gabriel, **na ordem da tabela** (o jeito
   simples: `bun x drizzle-kit migrate --config=drizzle.config.ts` de dentro de `packages/api`, com a
   URL do pooler, no checkout da `integracao/supertask-gerente`: aplica e registra no journal);
2. conferir `select count(*) from drizzle.__drizzle_migrations` contra a coluna "contagem depois";
3. mesclar `integracao/supertask-gerente` na `main` numa PR só.

As tasks **sem** migration (55, 56, 58, 66…) vão direto para a `main`. A integração traz a `main`
quando precisar.

**Quem mescla uma PR com migration na integração acrescenta a linha dela aqui, no mesmo merge.**

| Migration | Task / PR | O que faz | Contagem depois | Situação |
|---|---|---|---|---|
| `0045_origem_e_observacao_do_lead` | 18 / #169 (já na `main`) | `lead.origem`, `lead.observacao` | 46 | ⚠️ **conferir já**: a #169 está no ar; se a contagem em produção der 45, as telas de leads estão quebradas e a 0045 vai agora, fora do lote |
| `0046_estado_civil_do_cliente` | 57 / #174 (mesclada na integração) | tipo `estado_civil` e `cliente.estado_civil` anulável | 47 | pendente (fim do lote) |
| `0047_bucket_das_fotos_do_empreendimento` | 74 | cria o bucket **público** `empreendimentos` em `storage.buckets` (PNG e JPEG, limite da G05); sem mudança de tabela. Depois de aplicar, conferir `select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'empreendimentos'`. A API do lote depende dele: sem o bucket, o envio de foto do Hub falha e o Salvar do limite na G05 dá 503 `BUCKET_DE_FOTOS_NAO_ENCONTRADO`. **Pode ir antes do merge do lote na `main`**: não depende de código nenhum (a API de hoje não o lê) e é idempotente (`ON CONFLICT DO UPDATE`); basta rodar o SQL do arquivo à mão pelo pooler, com o ok do Gabriel. O `migrate` do fim do lote o roda de novo sem efeito (só realinha o limite ao da G05 daquele momento) e é aí que ele entra no journal | 48 | pendente (pode ir já, à mão; ver a coluna ao lado) |

Fora do drizzle, também no fim:

- `select cron.unschedule('dw-reconsulta-de-credito');` — o job da reconsulta de crédito, que a task
  58 deixou sem efeito (a rotina não consulta mais nada). Opcional; o job segue inofensivo.

## Depois do lote (com a API nova no ar no Render)

PRs de site que mandam campo novo para a API ficam **fora** da integração e entram na `main` só
depois de a API do lote estar no ar: o Vercel pode publicar antes do Render, e a API de antes
descartaria o campo calada (review do Codex na #174).

- #175 · task 57 · a A14 pede o estado civil e o cabeçalho do cliente o mostra. Rebasear na `main`
  depois do lote e mesclar.

