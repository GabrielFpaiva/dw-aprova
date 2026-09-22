# Rotinas periódicas — `pg_cron` agenda, a API executa

> Desenhado em 2026-09-22. Task:
> [API · Rotinas periódicas (pg_cron)](https://app.clickup.com/t/86e3b2ykg), parte 3 de 3 da
> antiga "Auditoria, notificações e rotinas periódicas". Depende da parte 2
> (`2026-09-21-notificacoes-design.md`, PR #40), já na `main`.
> Contexto: `docs/dw-hub-infra-backlog.md` (seção 5), tela `G05 · Regras operacionais` em
> `design/dw-hub.pen`.

## O problema

Dois dos sete alertas da `G04` — processo parado e cliente sem contato — não nascem de uma ação:
nascem do tempo passando sem ação. E a parte 2 deixou duas pontas para cá: o resumo diário das
notificações `AGUARDANDO_RESUMO` e o reenvio dos e-mails `PENDENTE` e `FALHOU`.

## Escopo

| Rotina | Nesta task | Por quê |
|---|---|---|
| Processo parado há X dias | **sim** | X = 10 no pen (`G05`) |
| Cliente sem contato há X dias | **sim** | X = 7 no pen (`G05`) |
| Resumo por e-mail às 8 h | **sim** | a parte 2 já grava `AGUARDANDO_RESUMO` |
| Reenvio de e-mail `PENDENTE` / `FALHOU` | **sim** | prometido na spec da parte 2 |
| Aviso de visita 24 h e 2 h antes | **não** | a fila `visita_lembrete` existe, mas quem recebe é o **cliente**, e o serviço de push não foi escolhido (backlog de infra, seção 6) |
| Expiração de acesso a documento | **não** | a spec do documento a dispensou: o prazo é calculado na leitura, não há o que expirar. Avisar *antes* de expirar não é um dos sete alertas da `G04` |

A "decisão pendente" da task — os valores de X — está respondida pelo desenho aprovado: a `G05`
mostra **processo parado na Caixa: 10 dias** ("sem retorno registrado desde o último evento") e
**cliente sem contato: 7 dias** ("sem registro de contato do corretor"), editáveis pelo
administrador geral.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde ficam os prazos | tabela **`regra_operacional`**, lida pela rotina; sem linha, valem os padrões do pen | a `G05` torna os prazos editáveis; a rotina já lê do lugar certo e a task da tela só adiciona rota e escrita |
| Quem agenda | **`pg_cron`** no Supabase, chamando a API por **`pg_net`** | o que o backlog de infra combinou; a regra continua em TypeScript e testada |
| Como o banco chama a API | `POST /rotinas/<nome>` com o cabeçalho `x-rotinas-token`, conferido em tempo constante contra `ROTINAS_TOKEN` | a rota não tem sessão; o segredo é o que a protege |
| Onde ficam URL e segredo no banco | **Vault** do Supabase (`rotinas_url`, `rotinas_token`), preenchido uma vez por ambiente | valor por ambiente não cabe em migration, e segredo não entra no repositório |
| Como a detecção vira aviso | um **usecase por detecção**, que audita um evento; a regra da parte 2 transforma o evento em notificação | o mesmo caminho das outras cinco: nada de segundo mecanismo de notificação |
| Quantas vezes avisar | **uma vez por parada** (por episódio) | rodar duas vezes no mesmo dia não duplica (critério da task), e o processo parado há 30 dias não gera 20 avisos iguais |

Descartados:

- **Cron Job do Render** rodando a rotina direto: sem endpoint e sem segredo no banco, mas muda o
  que o time combinou. Registrado como alternativa se o `pg_cron` der trabalho em produção.
- **Prazos como constante no código**: a task da `G05` teria de trocar a rotina depois.
- **Avisar todo dia enquanto estiver parado**: 20 notificações iguais para o mesmo processo
  ensinam a pessoa a ignorar a central.

## Quem executa: o contexto de sistema

As rotinas não têm usuário nem cliente. Hoje o `Handler` só conhece "autenticado" e `publico`, e
`publico` com `clienteId` no evento vira autor `CLIENTE` — errado para uma rotina.

- `ExecutionContext` ganha `sistema?: true`, posto **só** pelo middleware do token de rotinas.
- `Handler` ganha `readonly sistema: boolean = false`. Usecase `sistema` exige `ctx.sistema` (sem
  ele, `NAO_AUTENTICADO`) e não aceita sessão de usuário no lugar — rotina não é botão.
- `autorDe` (auditoria) devolve `SISTEMA` quando `ctx.sistema`, antes de olhar o resto.

## A detecção

### Processo parado

Processo com etapa não encerrada cujo **último movimento** — o mais recente entre `criado_em`,
`atualizado_em` e os eventos de auditoria com `entidade = 'processo_caixa'` de autor que não é
`SISTEMA` — é mais antigo que o prazo. `desde` é esse último movimento. O `atualizado_em` cobre o
processo que andou antes de a auditoria existir (20/09), que não tem evento.

- Destinatário: o **correspondente** da negociação (quem movimenta a Caixa); inativo ou ausente,
  os administradores gerais — a mesma regra da parte 2.
- Texto (`G02`): **"Processo parado há N dias"** / `{cliente} · {etapa} desde {dd/mm}`, com a etapa
  por extenso ("em análise na Caixa").

### Cliente sem contato

Cliente com corretor e **funil vivo** — interesse ativo (`RECEBIDO`, `CONTATO_REALIZADO`,
`VISITA_AGENDADA`, `UNIDADE_ESCOLHIDA`) ou negociação fora de `ETAPAS_ENCERRADAS` — cujo **último
registro da equipe** é mais antigo que o prazo: o mais recente entre a criação do cliente e os
eventos de auditoria com esse `cliente_id` e `autor_tipo = 'USUARIO'`. É o mesmo lugar de onde a
leitura do Hub já tira o "contato realizado".

- Destinatário: o **corretor** do cliente; inativo, os administradores gerais.
- Texto: **"Cliente sem contato há N dias"** / `{cliente} · último registro em {dd/mm}`.

### Uma vez por parada

Cada detecção roda um usecase `sistema` que audita `sinalizar_processo_parado` ou
`sinalizar_cliente_sem_contato`, com `dados = { desde, dias }`. A notificação sai desse evento pela
regra da parte 2 (`REGRAS_POR_ACAO`).

- A consulta de candidatos já exclui quem tem sinal com o mesmo `desde`.
- **Quem garante é o banco:** índice único parcial em `evento_auditoria (acao, entidade_id,
  (dados ->> 'desde'))` para as duas ações. Duas execuções simultâneas: a segunda perde no índice,
  o usecase traduz para `JA_SINALIZADO` e a rotina conta como pulado.
- Houve movimento depois do sinal → `desde` muda → se parar de novo, novo aviso.
- O evento `SISTEMA` não conta como movimento: senão o próprio sinal zeraria o relógio.

## Resumo e reenvio

Os dois são entrega de e-mail, como o despacho da parte 2, e ficam em `DespachoDeNotificacoes`.
Não são auditados, pelo mesmo motivo do despacho: mudam o estado de entrega, não o do negócio.

> **Revisado durante a implementação.** As rotinas não injetam o despacho: chamam
> `enviarResumoDiario()` e `reenviarEmails()`, que o obtêm pela mesma fábrica preguiçosa da parte 2.
> O teste de ponta a ponta (o `pg_cron` chamando a API local pelo `pg_net`, com os segredos no Vault)
> mostrou que, injetado, o despacho sem `RESEND_API_KEY` fazia a rotina diária inteira falhar ao ser
> montada — inclusive a detecção, que não depende de e-mail. Agora a detecção roda e o resumo fica
> para a próxima rodada.

- **Resumo diário:** para cada destinatário com notificações `AGUARDANDO_RESUMO`, um e-mail
  "DW Aprova · Resumo do dia" com a contagem e os **títulos** (sem dado de cliente, como na parte
  2), no máximo 20 e "e mais N". Enviado → as linhas viram `ENVIADO`. Falhou → continuam `AGUARDANDO_RESUMO` e entram no
  resumo do dia seguinte. Rodar duas vezes não reenvia: a segunda não acha nada.
- **Reenvio:** `PENDENTE` com mais de 5 minutos (o despacho morreu no meio) e `FALHOU` com menos de
  3 tentativas e última tentativa há mais de 15 minutos. `notificacao` ganha `email_tentativas`, e
  o despacho da parte 2 passa a incrementá-la — sem isso o limite de 3 nunca seria alcançado.
- Continua valendo o aviso da parte 2: envio que estourou o limite de tempo pode ter chegado, e o
  reenvio o duplica.
- **Usuário desativado não recebe** resumo nem reenvio. As linhas dele ficam como estão.

## As rotas e o agendamento

| Rota | Faz | `pg_cron` |
|---|---|---|
| `POST /rotinas/diaria` | processos parados, clientes sem contato e, depois, o resumo (para já incluir o que acabou de ser detectado) | `0 11 * * *` — 8 h em João Pessoa (UTC−3, sem horário de verão) |
| `POST /rotinas/reenvio` | reenvio de e-mails | `*/15 * * * *` |

Resposta: as contagens (`{ processosParados, clientesSemContato, pulados, resumos }`), para o log
do `pg_net`. Sem `ROTINAS_TOKEN` configurado, a rota recusa tudo (503) em vez de ficar aberta. O
token é comparado em tempo constante, e tamanho diferente é recusado antes da comparação.

- **O `pg_net` desiste em 5 s por padrão.** A chamada passa `timeout_milliseconds := 60000`. Se ele
  desistir antes, a API termina o trabalho mesmo assim — quem desistiu foi quem chamou.
- **Sem os segredos no Vault, o job não chama nada:** a chamada só acontece quando `rotinas_url` e
  `rotinas_token` existem. Sem essa guarda, cada ambiente não configurado registraria um erro a cada
  15 minutos.
- **Execução perdida** (API fora do ar às 8 h) não se recupera no mesmo dia: as paradas continuam lá
  e são detectadas no dia seguinte, e o resumo acumula as linhas para o próximo.
- Datas e "há N dias" no fuso de João Pessoa (`America/Fortaleza`).

**Migration** (`0017`): as extensões `pg_cron` e `pg_net`, a tabela `regra_operacional`, a coluna
`email_tentativas`, o índice único dos sinais, e os dois `cron.schedule` — que leem URL e token do
Vault na hora de rodar. Sem os segredos no Vault, o job roda e não chama nada.

**Por ambiente, uma vez** (documentado em `docs/ambientes-supabase.md`; `ROTINAS_TOKEN` entra no
`render.yaml` como `sync: false` e no `.env.example`):
`select vault.create_secret('<url da API>', 'rotinas_url')` e o mesmo para `rotinas_token`, com o
valor igual ao `ROTINAS_TOKEN` da API. No local, a URL é `http://host.docker.internal:3333`, porque
quem chama é o Postgres de dentro do Docker.

## A tabela `regra_operacional`

Uma linha só (`id = 1`, com `CHECK`), colunas tipadas: `processo_parado_dias` (10) e
`cliente_sem_contato_dias` (7), mais `atualizada_em`. Sem linha, o repositório devolve os padrões
do pen. Só as duas regras que alguém lê hoje: as outras da `G05` (lead sem contato, prazo de
exigência, acesso após o fim, tamanho de arquivo) entram quando alguém as ler.

## Testes

1. **Detecção** (`processo parado`, `cliente sem contato`), com relógio fixo: dentro do prazo não
   avisa; fora avisa o destinatário certo com o texto do `G02`; encerrado/funil morto não avisa;
   evento `SISTEMA` não conta como movimento; prazo lido de `regra_operacional`.
2. **Idempotência** *(critério da task)*: rodar a rotina duas vezes no mesmo dia gera um aviso só;
   novo movimento e nova parada geram outro; o índice único recusa o segundo sinal com o mesmo
   `desde`.
3. **Resumo:** um e-mail por destinatário, só títulos; linhas viram `ENVIADO`; falha mantém
   `AGUARDANDO_RESUMO`; segunda rodada não envia nada.
4. **Reenvio:** pega `PENDENTE` velho e `FALHOU` elegível; respeita o limite de tentativas e o
   intervalo; não pega `PENDENTE` recente.
5. **Contexto de sistema:** usecase `sistema` recusa sessão de usuário e aceita `ctx.sistema`;
   evento sai com autor `SISTEMA`.
6. **Rotas:** sem token 401, token errado 401, sem `ROTINAS_TOKEN` 503, token certo executa.
7. **Migration:** o job existe em `cron.job` com o horário certo.

## Fora desta task

- **Lembretes de visita** — quando o push do app for escolhido. A fila `visita_lembrete` está
  pronta; o consumidor lê `PENDENTE` com `enviarEm` vencido.
- **Tela e rota de edição da `G05`** — a tabela já existe; falta a escrita, auditada.
- **Lead sem contato (2 dias) e prazo de exigência (5 dias)** — estão na `G05`, mas não são alertas
  da `G04`. O lead parado já aparece na fila de recuperação, calculado na leitura.

## Observações para o time decidir

- **Verificar antes do merge que a migration consegue criar `pg_cron` no Supabase remoto.** No local
  o papel `postgres` cria as duas extensões e agenda o job (testado numa transação desfeita). Se no
  remoto não puder, o `preDeployCommand` falha e o deploy trava — aí a extensão precisa ser ligada no
  painel antes, o que foge da regra de "nada pelo Studio" e é decisão do time.
- **A primeira execução pode gerar uma leva de avisos** sobre dados que existiam antes, com todos os
  processos e clientes parados de uma vez.
- **O correspondente recebe "processo parado"**, e não o corretor. Quem movimenta a Caixa é ele;
  se o corretor também deve saber, é acrescentar um destinatário na regra.
- **Qualquer ação da equipe conta como contato.** Um correspondente que registra simulação "zera" o
  cliente sem contato do corretor. Restringir ao corretor do cliente é trocar o filtro de autor.
- **Uma vez por parada** é escolha de produto: se o time preferir lembrar a cada N dias, é mudar a
  chave de idempotência.
