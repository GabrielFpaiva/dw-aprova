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
| `0047_dono_vira_gerente` | 59 / PR a abrir | `DONO` vira `GERENTE` em `usuario.papel`, `convite.papel` e `auth.users.raw_app_meta_data.papel` (só dados) | 48 | pendente (fim do lote) — ⚠️ aplicar e mesclar a integração **em seguida** (ver abaixo) |

**A 0047 e o deploy, em seguida.** A API de antes só conhece `DONO`: da 0047 aplicada até o Render
subir a API do lote, ela lê `GERENTE` no banco e deixa **o Gerente** fora do Hub (corretor e
correspondente seguem). A API nova lê `DONO` como `GERENTE` (`papelVigente`), no banco e no token,
então aguenta qualquer ordem. Aplicar depois do deploy não dá: o `drizzle-kit migrate` aplica em
sequência, e as migrations do lote depois da 0047 têm de estar antes da API. Então: aplicar o lote e
mesclar a integração na `main` na mesma sentada. Spec da task 59, "Transição".

Fora do drizzle, também no fim:

- `select cron.unschedule('dw-reconsulta-de-credito');` — o job da reconsulta de crédito, que a task
  58 deixou sem efeito (a rotina não consulta mais nada). Opcional; o job segue inofensivo.

## Depois do lote (com a API nova no ar no Render)

PRs de site que mandam campo novo para a API ficam **fora** da integração e entram na `main` só
depois de a API do lote estar no ar: o Vercel pode publicar antes do Render, e a API de antes
descartaria o campo calada (review do Codex na #174).

- #175 · task 57 · a A14 pede o estado civil e o cabeçalho do cliente o mostra. Rebasear na `main`
  depois do lote e mesclar.

