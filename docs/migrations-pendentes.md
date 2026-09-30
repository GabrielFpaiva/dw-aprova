# Migrations pendentes para produção — supertask da reunião de 29/09 (noite)

Decisão do Gabriel (30/09): as migrations das tasks 55–74 **não** vão para produção uma a uma. As PRs
com migration entram na branch `integracao/supertask-gerente`, e não na `main`: o Render sobe a API a
cada merge na `main`, e a API que lê coluna nova sem a coluna derruba as telas. No fim do lote:

1. aplicar à mão, pelo pooler do Supabase e com o ok do Gabriel, **na ordem da tabela** (o jeito
   simples: `bun x drizzle-kit migrate --config=drizzle.config.ts` de dentro de `packages/api`, com a
   URL do pooler, no checkout da `integracao/supertask-gerente`: aplica e registra no journal);
2. antes do `migrate`, conferir que `select max(created_at) from drizzle.__drizzle_migrations` é
   1790710947280 (a `when` da 0045; 1790709671328 se a 0045 ainda não foi): qualquer valor maior quer dizer que
   alguém rodou nesse banco a migration de uma branch de task, e o `migrate` pularia as de antes sem
   erro — parar e falar com o Gabriel;
3. conferir `select count(*) from drizzle.__drizzle_migrations` contra a coluna "contagem depois";
4. mesclar `integracao/supertask-gerente` na `main` numa PR só.

As tasks **sem** migration (55, 56, 58, 66…) vão direto para a `main`. A integração traz a `main`
quando precisar.

**Quem mescla uma PR com migration na integração acrescenta a linha dela aqui, no mesmo merge.**

| Migration | Task / PR | O que faz | Contagem depois | Situação |
|---|---|---|---|---|
| `0045_origem_e_observacao_do_lead` | 18 / #169 (já na `main`) | `lead.origem`, `lead.observacao` | 46 | ⚠️ **conferir já**: a #169 está no ar; se a contagem em produção der 45, as telas de leads estão quebradas e a 0045 vai agora, fora do lote |
| `0046_estado_civil_do_cliente` | 57 / #174 (mesclada na integração) | tipo `estado_civil` e `cliente.estado_civil` anulável | 47 | pendente (fim do lote) |
| `0047_bucket_das_fotos_do_empreendimento` | 74 | cria o bucket **público** `empreendimentos` em `storage.buckets` (PNG e JPEG, limite da G05); sem mudança de tabela. Depois de aplicar, conferir `select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'empreendimentos'`. A API do lote depende dele: sem o bucket, o envio de foto do Hub falha e o Salvar do limite na G05 dá 503 `BUCKET_DE_FOTOS_NAO_ENCONTRADO`. **Pode ir antes do merge do lote na `main`**: não depende de código nenhum (a API de hoje não o lê) e é idempotente (`ON CONFLICT DO UPDATE`); basta rodar o SQL do arquivo à mão pelo pooler, com o ok do Gabriel. O `migrate` do fim do lote o roda de novo sem efeito (só realinha o limite ao da G05 daquele momento) e é aí que ele entra no journal | 48 | pendente (pode ir já, à mão; ver a coluna ao lado) |
| `0048_dono_vira_gerente` | 59 / #180 | `DONO` vira `GERENTE` em `usuario.papel`, `convite.papel` e `auth.users.raw_app_meta_data.papel` (só dados) | 49 | pendente (fim do lote) — ⚠️ aplicar e mesclar a integração **em seguida** (ver abaixo) |
| `0049_anotacao_da_negociacao` | 67 / #179 | tabela `anotacao_da_negociacao` (etapas personalizadas), com FK para `negociacao` e `usuario`, índice `(negociacao_id, em)` e dois `CHECK`s. A API do lote lê a tabela na B08, na A06 e na C02: sem ela, as três dão 500 | 50 | pendente (fim do lote, **antes** de a API do lote subir). Vai na ordem, com o `migrate`: o `CREATE TABLE` não é idempotente, então aplicá-la à mão fora da ordem faria o `migrate` do fim do lote falhar nela |
| `0050_lead_porta_de_entrada` | 60 | `lead`: `campanha`, `anuncio`, `link`, `corretor_origem_id` (FK `usuario`, índice), `nome` e `telefone` (o lead da captura); `cliente_id` passa a anulável; `CHECK lead_tem_contato` e índice único parcial `lead_captura_telefone_unq`. Toda linha antiga cumpre; sem dado para converter. A API do lote lê e grava as colunas novas em toda leitura e todo cadastro de lead: sem ela, B02, A02, os cadastros do Hub **e a primeira tela do app** (`IdentificarCliente` grava o lead do CPF novo) dão 500. **Pode ir antes do merge do lote na `main`**: é compatível com a API de hoje (colunas anuláveis; a API de hoje sempre grava `cliente_id`, então cumpre o `CHECK`; a A02 de hoje faz `inner join` no cliente e não enxerga o lead sem cliente). Não depende da 0046–0049. O SQL é idempotente (`IF NOT EXISTS`): basta rodar o arquivo à mão pelo pooler, com o ok do Gabriel, e o `migrate` do fim do lote o roda de novo sem efeito e é aí que ele entra no journal (como a 0047) | 51 | pendente — ⚠️ **antes** de a API do lote subir, nunca depois (a ordem inversa derruba o app); pode ir já, à mão |
| `0051_dados_do_corretor_no_convite` | 64 | `creci`, `whatsapp` e `cpf` anuláveis em `convite` e `usuario`, com `CHECK`s (os três juntos, só dígitos, e no convite só de corretor). A API do lote lê e grava as colunas em todo acesso aos dois pelos repositórios: sem elas, a equipe, o convite, a carteira e o rodízio dão 500 | 52 | pendente (fim do lote, na ordem, **antes** de a API do lote subir). Os `ADD CONSTRAINT` não são idempotentes: não aplicar à mão fora da ordem |
| `0052_analise_de_credito` | 65 | etapas `ANALISE_CREDITO` e `CREDITO_NAO_APROVADO` (o tipo `etapa_processo_caixa` é recriado, como na 0039), tipo `resultado_analise_credito` e as colunas `processo_caixa.credito_resultado`, `credito_condicao`, `credito_em`, `credito_por` (FK `usuario`), com o índice do processo vivo e o `CHECK` do encerramento refeitos e dois `CHECK`s do crédito. A API do lote lê e grava as colunas (C02, B08, A06, o processo inteiro): sem elas, o financiamento dá 500 | 53 | pendente (fim do lote, **antes** de a API do lote subir). Vai na ordem, com o `migrate`: recriar o tipo não é idempotente |
| `0053_financeiro` | 68 | tipos `etapa_financeiro` e `forma_de_pagamento`, tabela `financeiro` (um por negociação, FK para `negociacao` e `processo_caixa`, quatro `CHECK`s) e o `INSERT` que abre o registro, aguardando a prefeitura, de toda negociação não cancelada com processo já `CONFORME` (idempotente, `ON CONFLICT DO NOTHING`). A API do lote grava nela no `RegistrarRetorno` de conformidade e a lê em `GET /negociacoes/:id/financeiro`: sem ela, registrar conformidade dá 500 | 54 | pendente (fim do lote, **antes** de a API do lote subir; na ordem, com o `migrate`: o `CREATE TYPE`/`CREATE TABLE` não é idempotente) |
| `0054_triagem_do_lead` | 62 | `lead`: `triagem` (lista de `TriagemDoLead`), `triagem_descricao`, `triada_por` (FK `usuario`), `triada_em`, `triagem_delegada_a` (FK `usuario`, índice) e `triagem_delegada_em`; quatro `CHECK`s (lista, descrição no `OUTRO`, rastro de quem triou, delegação com data). Toda linha antiga cumpre (colunas nulas); sem dado para converter. A API do lote lê e devolve as colunas em toda leitura e gravação de lead: sem ela, A02, as ações da B02, os cadastros do Hub **e a primeira tela do app** dão 500. **Pode ir antes do merge do lote na `main`**: compatível com a API de hoje (colunas que ela não lê). Depende da 0050 (mesma tabela), não da 0051–0053. SQL idempotente (`IF NOT EXISTS`, constraints num `DO`): basta rodar o arquivo à mão pelo pooler, com o ok do Gabriel, e o `migrate` do fim do lote o roda de novo sem efeito | 55 | pendente — ⚠️ **antes** de a API do lote subir, nunca depois; pode ir já, à mão, depois da 0050 |
| `0055_envio_de_lead` | 63 | tabela `envio_de_lead` (o envio do lead ao corretor com aceite em 5 min: FKs para `lead` e `usuario`, coluna de identidade `ordem`, dois índices, dois `CHECK`s), `lead.responsavel_id` (FK `usuario`, `CHECK lead_responsavel_so_na_captura`, trigger `exigir_responsavel_ativo`) e o valor `LEAD_ENVIADO` em `tipo_notificacao`. Nada a converter. A API do lote lê a tabela e a coluna na A02 e na B02: sem ela, as duas dão 500. Depende da 0050 (`lead.cliente_id` anulável). Idempotente (`IF NOT EXISTS`, constraints em `DO`) | 56 | pendente (fim do lote, **antes** de a API do lote subir) Banco de desenvolvimento que rodou a 0055 da branch da task 63 (antes do merge com a integração): o `drizzle-kit migrate` pula a 0051–0054 e a própria 0055 (só aplica `when` maior que o último aplicado), e a contagem fica em 52 em vez de 56; recriar do template (conferir `count(*)` contra o `_journal.json`). Produção nunca rodou a 0055 e não é afetada |
| `0057_vgv_e_comissao` | 70 | `negociacao`: `contrato_assinado_em`, `vgv`, `comissao_percentual`, `comissao` (anuláveis, três `CHECK`s e o índice `negociacao_contrato_assinado_em_idx`); `regra_operacional.comissao_percentual` (anulável, `CHECK` de 0,01 a 100). No fim, o `UPDATE` que dá a venda aos contratos de antes: data do evento `avancar_etapa` para `CONTRATO_ASSINADO` e VGV = valor da unidade hoje, sem comissão; sem evento, ou com a unidade valendo 0, fica sem venda (o `CHECK` do VGV positivo abortaria a migration). Antes de aplicar, conferir quantos contratos ficam sem venda por valor zerado: `select count(*) from negociacao n join unidade u on u.id=n.unidade_id where n.etapa in ('CONTRATO_ASSINADO','IMOVEL_ENTREGUE','CANCELADA') and u.valor <= 0` (se passar de 0, o Gerente corrige o valor da unidade e o `UPDATE` do fim da 0057 roda de novo à mão, só esses ganham a venda). A API do lote lê e grava as colunas em toda leitura de negociação (`select` da linha inteira): sem ela, B08, A06, carteira e financiamento dão 500. **Pode ir antes do merge do lote**: compatível com a API de hoje (colunas anuláveis, que ela não grava). SQL idempotente (`IF NOT EXISTS`, `CHECK`s em blocos `DO`, `UPDATE` só onde `vgv is null`): rodar à mão pelo pooler, com o ok do Gabriel, e o `migrate` do fim do lote o roda de novo sem efeito. **Depois do deploy da API do lote no Render, rodar de novo à mão o `UPDATE` do fim da 0057** (do `UPDATE "negociacao"` ao fim do arquivo, sem mudar nada): entre a 0057 e a troca da API, a API de antes assina contrato sem VGV, e só essa segunda rodada dá a venda a eles (só preenche `vgv is null`; os que já têm não mudam). Conferir depois: `select count(*) from negociacao n where n.etapa in ('CONTRATO_ASSINADO','IMOVEL_ENTREGUE','CANCELADA') and n.vgv is null and exists (select 1 from evento_auditoria e where e.entidade_id = n.id and e.acao = 'avancar_etapa' and e.dados ->> 'para' = 'CONTRATO_ASSINADO')` volta 0, salvo unidade de valor 0 | 57 (não há 0056) | pendente — ⚠️ **antes** de a API do lote subir; pode ir já, à mão; e o `UPDATE` do fim, de novo, **depois** do deploy Banco de desenvolvimento que rodou a 0057 da branch da task 70 antes do merge com a integração: o `migrate` pula a 0054 e a 0055 sem erro (a contagem fica em 55 em vez de 57, e a A02/B02/C01 dão 500); recriar do template e conferir `count(*)` = 57. |
| `0058_follow_up_mensal` | 71 | tipos `motivo_follow_up`, `estado_follow_up` e `encerramento_follow_up`, o valor `FOLLOW_UP` em `tipo_notificacao` (`ADD VALUE IF NOT EXISTS`, não usado na migration) e a tabela `follow_up` (FK para `cliente`, `negociacao` e `processo_caixa`, índice único parcial de um ativo por cliente, índice do próximo contato e três `CHECK`s). Nenhuma linha nasce nela: o follow-up nasce do crédito recusado ou condicionado e do cancelamento pela parcela, com a API nova. A API do lote grava nela na análise de crédito e no cancelamento, e a lê na B01 do corretor, na lista `/follow-ups`, na rotina das 8 h e na cópia do titular: sem ela, registrar a análise de crédito recusada, a B01 do corretor e a rotina diária dão 500. **Pode ir antes do merge do lote na `main`**: a API de hoje não a lê, e o SQL é idempotente (`IF NOT EXISTS`, tipos e constraints num `DO`) — rodar o arquivo à mão pelo pooler, com o ok do Gabriel; o `migrate` do fim do lote a roda de novo sem efeito. Não depende da 0055–0057 | 58 (não há 0056) | pendente — **antes** de a API do lote subir; pode ir já, à mão. Banco de desenvolvimento que rodou a 0058 da branch da task 71 antes do merge com a integração: o `migrate` pula a 0055 e a 0057 sem erro (a contagem fica em 56 em vez de 58, sem `envio_de_lead` nem `negociacao.vgv`, e a A02/B02 e toda leitura de negociação dão 500); recriar do template e conferir `count(*)` = 58. Produção não é afetada |

**A 0048 e o deploy.** A migration vai com o lote, e o lote vai antes do merge na `main`
(`drizzle-kit migrate` aplica em sequência: não dá para deixar a 0048 para depois das seguintes).

- **API de antes com a 0048 aplicada**: ela só conhece `DONO`, então lê o `GERENTE` do banco como
  papel nenhum e deixa **o Gerente** fora do Hub até o Render subir a API do lote (corretor e
  correspondente seguem). Por isso: aplicar o lote e mesclar na mesma sentada.
- **API nova com o banco de antes** (se a ordem se inverter): ela lê `DONO` como `GERENTE` no token,
  no perfil, na equipe, no convite, nos avisos aos Gerentes e na A11 (`papelVigente`,
  `GERENTE_NO_BANCO`) — transição de um deploy.
- **Site novo com a API de antes**: as leituras do Gerente vão por `/hub/dono/*` e o filtro da A12
  manda `DONO` neste deploy, então a Vercel na frente não quebra as telas. O que **não** tem apelido:
  convidar alguém como Gerente e trocar o papel de alguém para Gerente mandam `GERENTE`, que a API de
  antes recusa com 400. Ficam indisponíveis do publish da Vercel até o Render subir (minutos); o
  simples é mesclar e esperar o Render antes de convidar ou trocar papel.

Spec da task 59, "Transição de tokens e rotas".

Fora do drizzle, também no fim:

- `select cron.unschedule('dw-reconsulta-de-credito');` — o job da reconsulta de crédito, que a task
  58 deixou sem efeito (a rotina não consulta mais nada). Opcional; o job segue inofensivo.

## Depois do lote (com a API nova no ar no Render)

PRs de site que mandam campo novo para a API ficam **fora** da integração e entram na `main` só
depois de a API do lote estar no ar: o Vercel pode publicar antes do Render, e a API de antes
descartaria o campo calada (review do Codex na #174).

- #175 · task 57 · a A14 pede o estado civil e o cabeçalho do cliente o mostra. Rebasear na `main`
  depois do lote e mesclar.
- Task 64 · branch `feat/convite-com-creci-no-hub` · a D03 pede CRECI, WhatsApp e CPF no convite de
  corretor. Mesclar **logo** depois do Render: com a API do lote e o site de antes, convidar corretor
  falha com 422 (mensagem genérica na D03).

