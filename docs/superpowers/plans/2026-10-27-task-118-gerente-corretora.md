# Plano · task 118 · Gerente que também vende: ela pode ser a corretora

Spec: `docs/superpowers/specs/2026-10-27-task-118-gerente-corretora-design.md`. Uma PR (D-1), branch
`feat/task-118-a-gerente-corretora`, worktree `C:/Users/detup/Desktop/Trabalho/dw-aprova-118-a`. Banco: Postgres local
5440, database `pablo`. Schema da frente `dw_aprova_118_a` (`packages/api/.env.test.local`); executores de API em
paralelo, um schema cada: `dw_aprova_118_a_<n>` em `packages/api/.env.test.118-<n>.local` (já criados e migrados; depois
da T1, cada executor migra o seu com `bun --env-file=<seu env> scripts/migrar-no-schema.ts`, de `packages/api`). Porta do
e2e: 3180.

Tasks: **8** — T1 a T8. Levas (pelo `Depende de:`): **1** = T1, T6, T7 · **2** = T2 (`_1`), T3 (`_2`), T4 (`_3`),
depois do commit da T1; T5 (`_4`) logo depois do commit da T3 (dividem `DrizzleLeiturasDoHub.ts`, trechos diferentes) ·
**3** = T8, depois dos commits da T6 e da T7 (sem vermelho próprio: o e2e nasce sobre as telas prontas, e o vermelho
de C-12 e C-13 é o dos testes de unidade da T6 e da T7). O `AceitarLead.corrida.test.ts` (consome o `AceitarLead` que a
T2 refatora e o `IniciarNegociacao` que a T4 edita) roda no verificador sobre os commits da T2 e da T4, em nenhum portão
de executor. Todo portão da API roda o `tsc` do pacote inteiro: na leva 2, erro de tipo fora dos `Files:` da task é da
vizinha em edição, não da task (o conferente é avisado no despacho; não é `AMBIENTE`).

Todo usecase tocado mantém o `// biome-ignore lint/style/useImportType` dos imports de token de DI (`CLAUDE.md`). Teste
assíncrono com `erroDe` (`tests/support/erro.ts`).

---

### T1 · Migration 0078 e o catálogo da auditoria

**Agente:** ts-implementador (API) · **Modelo:** sonnet: SQL curto sobre duas funções que existem, campos opcionais num
catálogo, com teste de banco.
**Depende de:** nada.
**Files:**
- novo `packages/api/src/shared/db/drizzle/migrations/0078_carteira_de_gerente.sql`, gerado vazio por
  `bun x drizzle-kit generate --custom --name=carteira_de_gerente --config=drizzle.config.ts` (de `packages/api`; o
  generate escreve o journal, `idx 78`, e o `meta/0078_snapshot.json`; nunca à mão) e preenchido com o `CREATE OR REPLACE
  FUNCTION` das duas, com o corpo da 0038 e da 0055 e `papel IN ('CORRETOR','GERENTE')`; os triggers não mudam;
- novo `packages/api/src/shared/db/drizzle/schema/carteiraDeGerente.constraints.test.ts` (TestBed `integration`, como
  `AceitarLead.corrida.test.ts:259-275`);
- `packages/api/src/lead/usecases/AceitarLead.corrida.test.ts:298-310` (o caso "não é corretor" passa a usar um
  CORRESPONDENTE; o da gerente ativa vira aceito no teste novo);
- `packages/api/src/shared/auditoria/acoes.ts:191-196` (`enviar_lead`: `aceitoNaHora: z.literal(true).optional()`,
  `deId: z.string().nullable().optional()`) e `:238-245` (`registrar_interesse_do_corretor`, `iniciar_negociacao`:
  `clienteAssumido: z.literal(true).optional()`), com o teste do catálogo, se houver (`grep -rn DADOS_POR_ACAO src --include=*.test.ts`);
- `docs/migrations-pendentes.md` (a 0078: hold, função; banco antes da API; o sintoma da ordem errada; a consulta pós-deploy
  e o conserto da spec § Produção, C-2).
**Interfaces:** produz o banco que aceita `usuario.papel = 'GERENTE' AND ativo` em `cliente|negociacao|interesse|visita.corretor_id`
e `lead.responsavel_id`, e o catálogo com os campos opcionais. T2, T3, T4 e T5 consomem.
**Critérios:**
- C-1 · teste novo: para cada tabela (`cliente`, `negociacao`, `interesse`, `visita`) e para `lead.responsavel_id`, GERENTE
  ativo grava; GERENTE inativo e CORRESPONDENTE recebem 23514. Vermelho: rodar antes de aplicar a 0078 (gerente ativa → 23514).
- C-2 · `when` estritamente crescente no journal (`scripts/release` passa) e a linha em `docs/migrations-pendentes.md`
  com a consulta pós-deploy (negociações e interesses com `corretor_id` de GERENTE e cliente sem corretor) e o conserto.
- C-2b · um evento `enviar_lead` com `aceitoNaHora` e `deId`, e `iniciar_negociacao` com `clienteAssumido`, passam no
  `.strict()` do catálogo; um campo desconhecido continua recusado. Vermelho: o catálogo de hoje recusa.
**Portão:** `cd packages/api && bun --env-file=.env.test.local scripts/migrar-no-schema.ts && bun --env-file=.env.test.local test src/shared/db/drizzle/schema/carteiraDeGerente.constraints.test.ts src/lead/usecases/AceitarLead.corrida.test.ts src/equipe/usecases/DesativarUsuario.corrida.test.ts <teste do catálogo> scripts/release && bun x tsc -p tsconfig.json --noEmit`

### T2 · Enviar o lead a si mesma: o lead é dela na hora

**Agente:** ts-implementador (API) · **Modelo:** opus: junta o envio e o aceite numa transação, com a ordem de travas do
aceite (#151, #189) e testes de corrida que fixam essa ordem.
**Depende de:** T1 (o banco aceita a gerente; o catálogo aceita `aceitoNaHora`).
**Files:**
- `packages/api/src/lead/entities/EnvioDoLead.ts` e `lead/entities/EnvioDoLead.test.ts`: `EnvioDoLead.assumir({ leadId,
  gerenteId, agora })`, já aceito (`aceitaEm = agora`, `expiraEm = agora + prazo`, para o CHECK `prazo`);
- `packages/api/src/lead/usecases/EnviarLead.ts`; os efeitos do aceite saem do `AceitarLead.ts` para uma função do agregado
  (`lead/usecases/assumirOLead.ts`: `assumirOLead(lead, clienteId, novoResponsavelId, carteira, leads, tx) → { deId }`),
  usada pelos dois; `packages/api/src/lead/usecases/AceitarLead.ts`;
- testes: `lead/usecases/EnvioDoLead.test.ts` (usecase), `lead/repositories/EnvioDoLeadRepository.test.ts` (o `insert` do
  envio já aceito), `lead/handlers/Envio.http.test.ts`, novo `lead/usecases/EnviarLead.corrida.test.ts` (os casos de C-5;
  o `AceitarLead.corrida.test.ts` não é editado pela T2: ele importa o `IniciarNegociacao` que a T4 edita ao mesmo tempo,
  e roda no verificador sobre os commits da T2 e da T4).
**Interfaces:** `POST /leads/:id/envios` aceita `corretorId` = o id da gerente que chama; resposta igual. Auditoria
`enviar_lead` com `dados: { envioId, corretorId, corretorNome, expiraEm, aceitoNaHora: true, deId }` no caso próprio
(sem `aceitoNaHora` e `deId` no envio a corretor). T6 consome `aceitoNaHora`.
**Critérios:**
- C-3 · gerente → si mesma: 200; gerente → outra gerente ativa: `CORRETOR_INVALIDO` (422). Vermelho: hoje os dois 422.
- C-4 · caso próprio com cliente: `cliente.corretor_id`, as negociações ativas, os interesses vivos e as visitas agendadas
  passam a ela, e o envio está `ACEITO`; lead da captura: `lead.responsavel_id` = ela; `JA_E_O_RESPONSAVEL`,
  `RESPONSAVEL_MUDOU`, `ENVIO_EM_ANDAMENTO` e `LEAD_FORA_DA_FILA` como no envio a corretor.
- C-5 · ordem das travas do caso próprio: usuário (`FOR SHARE`) → cliente (`travarSemChave`) → lead (`FOR UPDATE`) →
  envio; `clienteId` lido sem trava e reconferido com o lead travado; responsável, fila e último envio lidos depois das
  travas. Dois casos em `EnviarLead.corrida.test.ts`, com integração: envio próprio × "Agendar visita" do corretor
  antigo, e envio próprio × `IniciarNegociacao` do corretor antigo esperando o cliente (espelho de `:165`), sem deadlock e
  com o resultado de negócio de cada ordem.
- C-6 (API) · o evento é gravado (integração) com `aceitoNaHora: true` e `deId`; nenhum aviso `LEAD_ENVIADO` é criado no
  caso próprio (o autor sai).
**Portão:** `cd packages/api && bun --env-file=.env.test.118-1.local test src/lead/entities/EnvioDoLead.test.ts src/lead/usecases/EnvioDoLead.test.ts src/lead/repositories/EnvioDoLeadRepository.test.ts src/lead/handlers/Envio.http.test.ts src/lead/usecases/EnviarLead.corrida.test.ts && bun x tsc -p tsconfig.json --noEmit`

### T3 · A gerente na leitura da triagem; vínculo com responsável gerente

**Agente:** ts-implementador (API) · **Modelo:** sonnet: um campo de leitura, uma consulta e uma condição, com teste.
**Depende de:** T1 (o teste grava a gerente como responsável).
**Files:**
- `packages/api/src/hub/repositories/DrizzleLeiturasDoGerente.ts:244-260` (`corretores` com o GERENTE responsável na
  fila; a consulta da própria gerente), a assinatura em `packages/api/src/hub/repositories/LeiturasDoHub.ts:1524,1596`
  (o id de quem pede, pelo filtro ou por parâmetro novo) e o repasse em `DrizzleLeiturasDoHub.ts:338` (só o repasse:
  a T5 edita outro trecho do mesmo arquivo; a T3 vai primeiro nesse arquivo, e a T5 faz o seu trecho depois do commit da T3
  — ver levas);
- `packages/api/src/hub/usecases/LeadsDoGerente.ts:59,103` (schema: `voce: z.object({ id, nome, email }).nullable()`; o
  usecase passa `ctx.usuario.id`) e `LeadsDoGerente.test.ts`;
- `packages/api/src/lead/usecases/VincularLeadAoCliente.ts:119-123` e `VincularLeadAoCliente.test.ts`.
**Interfaces:** `GET /hub/gerente/leads` ganha `voce: { id, nome, email } | null` (a gerente que pede, ativa);
`paraEnviar` não muda; `corretores: { id, nome }[]` inclui GERENTE responsável de lead na fila. T6 consome.
**Critérios:**
- C-7 · `LeadsDoGerente.test.ts`: com duas gerentes e dois corretores, a gerente A recebe `voce` = ela e `paraEnviar` = os
  dois corretores, sem a B; a gerente responsável de um lead da fila aparece em `corretores`. Vermelho: a leitura de hoje.
- C-8 · `VincularLeadAoCliente.test.ts`: lead da captura com responsável GERENTE ativo vincula, e o cliente fica com ela;
  GERENTE inativo → `RESPONSAVEL_MUDOU`. Vermelho: hoje `RESPONSAVEL_MUDOU` para a ativa.
**Portão:** `cd packages/api && bun --env-file=.env.test.118-2.local test src/hub/usecases/LeadsDoGerente.test.ts src/lead/usecases/VincularLeadAoCliente.test.ts && bun x tsc -p tsconfig.json --noEmit`

### T4 · Cliente sem corretor passa a ser da gerente que inicia negociação ou registra interesse

**Agente:** ts-implementador (API) · **Modelo:** opus: muda o dono do cliente dentro de duas transações com corrida medida
(`IniciarNegociacao.corrida.test.ts`, task 104; o deadlock da #133) e com o aceite de lead ao lado.
**Depende de:** T1 (banco e `clienteAssumido` no catálogo).
**Files:**
- `packages/api/src/negociacao/usecases/IniciarNegociacao.ts:72-78,122,140-175`, em dois pontos (advisor, 27/10):
  (a) com ator GERENTE, `clientes.travarSemChave` do cliente e a releitura dele **antes** da `Negociacao.criar` (`:140-146`):
  é essa releitura que dá o `corretorId` da negociação (o do cliente; nulo → ela). Nunca `travar`/`FOR UPDATE`: o "Agendar
  visita" pede KEY SHARE no cliente (`AceitarLead.ts:40-43`). A trava segura o `AceitarLead(X)`, que também pede
  `travarSemChave`, então o valor não muda até o commit; o executor confere que a trava do cliente, sem tocar interesse, não
  entra no círculo da unidade (`:72-78`, #133) — o teste de C-9b é a prova;
  (b) só o `atribuirCorretorSeVazio` (`cliente/repositories/DrizzleClienteRepository.ts:198`, que toca interesses e visitas,
  o motivo do #133) fica depois do `negociacoes.save` (`:156`) e antes do `findByIdTravado` (`:168`), para não ser
  sobrescrito pelo `converter()`/`save` da entidade em memória;
- `packages/api/src/interesse/usecases/RegistrarInteresseDoCorretor.ts:68,87-115`: com ator GERENTE, `travarSemChave` do
  cliente no topo, releitura, `atribuirCorretorSeVazio`, e o corretor do interesse é o do cliente relido; vale também no
  caminho do interesse vivo reaproveitado (`:87-104`);
- auditoria das duas ações com `clienteAssumido: true` quando o cliente passou a ser dela;
- testes de integração (os `Mock*` não têm trigger nem movem interesses): `negociacao/usecases/IniciarNegociacao.corrida.test.ts`
  (variante GERENTE de `:89`: duas gerentes, dois clientes sem corretor, mesma unidade) ou arquivo novo
  `negociacao/usecases/IniciarNegociacao.gerente.test.ts`; `interesse/usecases/RegistrarInteresseDoCorretor.gerente.test.ts`
  (novo, com a corrida contra o `AceitarLead`); `IniciarNegociacao.test.ts`, `AbrirNegociacaoDireta.test.ts`,
  `interesse/usecases/InteresseUsecases.test.ts` continuam verdes.
**Interfaces:** nenhuma rota muda; efeito de dado e o `clienteAssumido` da auditoria (T6 lê).
**Critérios:**
- C-9 · integração: ator GERENTE, cliente sem corretor → negociação (e `AbrirNegociacaoDireta`) e interesse (novo ou vivo
  reaproveitado) com `corretor_id` = ela, cliente com `corretor_id` = ela e os interesses vivos e visitas agendadas de
  corretor nulo com ela; o evento traz `clienteAssumido`. Cliente com corretor: o do cliente, e o cliente não muda. Vermelho:
  com a 0078 aplicada, o cliente continua sem corretor.
- C-9b · corridas: `AceitarLead(X) × RegistrarInteresseDoCorretor(G)` no mesmo cliente sem corretor termina com cliente e
  interesse do mesmo dono; `IniciarNegociacao` de duas gerentes, dois clientes sem corretor, mesma unidade: um vence, o outro
  `UNIDADE_JA_EM_NEGOCIACAO`, sem 40P01.
**Portão:** `cd packages/api && bun --env-file=.env.test.118-3.local test src/negociacao/usecases/IniciarNegociacao.test.ts src/negociacao/usecases/AbrirNegociacaoDireta.test.ts src/negociacao/usecases/IniciarNegociacao.corrida.test.ts <os testes novos> src/interesse/usecases/InteresseUsecases.test.ts <TravaDaPreAprovacao.test.ts> tests/casos-limite-do-wireframe.test.ts && bun x tsc -p tsconfig.json --noEmit` (o caminho do `TravaDaPreAprovacao.test.ts` pelo `grafo affected IniciarNegociacao --depth 1`).

### T5 · As saídas de quem carrega carteira valem para a gerente

**Agente:** ts-implementador (API) · **Modelo:** sonnet: estende travas que existem ao segundo papel, com a mesma régua
(`tamanho`) e os testes de administração da equipe como molde.
**Depende de:** T1 (o teste dá carteira à gerente); T3, só pelo arquivo `DrizzleLeiturasDoHub.ts` (a T5 edita
`:1084-1208` depois do commit da T3, que edita `:338`).
**Files:**
- `packages/api/src/equipe/usecases/TransferirCarteira.ts:60-68`, `DesativarUsuario.ts:181-197`, `EditarPermissoes.ts:83-89`
  (uma função `carregaCarteira(papel)` no agregado `equipe`, usada pelos três);
- `packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts:1084-1092,1180-1208` (carga e ações da linha da GERENTE: o
  `tamanhosPorCorretor` passa a receber também os gerentes ativos);
- testes: `equipe/usecases/TransferirCarteira.test.ts`, `AdministracaoDaEquipe.test.ts`, `hub/usecases/Equipe.test.ts:264-297`.
**Interfaces:** `GET /hub/admin/equipe`: linha de GERENTE ativa com carteira (`tamanho` > 0): `carga` = nº de clientes
(pode ser 0) e `acoes = ['REDISTRIBUIR','PERMISSOES','DESATIVAR']`; sem carteira: `carga` nula e as ações de hoje.
`POST /equipe/:id/carteira` aceita origem GERENTE. T7 consome.
**Critérios:**
- C-10 · `TransferirCarteira`: origem GERENTE passa a carteira a corretor ativo; destino GERENTE → `DESTINO_INVALIDO`.
  `DesativarUsuario`: gerente com carteira sem destino → `CARTEIRA_SEM_DESTINO` e nada muda; com destino, a carteira vai e a
  conta fica inativa. `EditarPermissoes`: gerente com carteira → `CARTEIRA_NAO_VAZIA` para qualquer papel (D-7). Vermelho
  (com a 0078 no schema): a gerente com carteira é desativada e a carteira fica numa conta inativa.
- C-11 · `Equipe.test.ts`: a gerente com um cliente tem `carga` 1 e as três ações; a com só um lead da captura tem `carga`
  0 e as três ações; a sem carteira, `carga` nula e `PERMISSOES, DESATIVAR`.
**Portão:** `cd packages/api && bun --env-file=.env.test.118-4.local test src/equipe/usecases/TransferirCarteira.test.ts src/equipe/usecases/AdministracaoDaEquipe.test.ts src/equipe/usecases/DesativarUsuario.corrida.test.ts src/equipe/usecases/EntradaBooleana.test.ts src/equipe/gerenteGravadoComoDono.test.ts src/equipe/papelNoAuth.test.ts src/hub/usecases/Equipe.test.ts src/hub/usecases/DesempenhoDosCorretores.test.ts src/pre-analise/objects/reavaliarPreAnalise.corrida.test.ts && bun x tsc -p tsconfig.json --noEmit` (caminhos conferidos pelo executor com `ls`; o que não existir sai do portão com o motivo no relatório).

### T6 · A02: a gerente se escolhe no "Enviar lead"; a A12 lê os casos novos

**Agente:** ts-implementador (tela) · **Modelo:** sonnet: texto e uma opção num diálogo que existe, nos dois envios, e
três linhas de leitura da auditoria.
**Depende de:** nada de código (a interface de T1, T2, T3 e T4 está escrita acima; testes e story com dado fixo).
**Files:**
- `packages/site/lib/hub/envioDoLead.ts:113-139,186-187` (+ `envioDoLead.test.ts`): a opção da própria vem de `voce`
  (`{ ...voce, voce: true }` em primeiro); `avisoDoEnvio` do caso próprio;
- `packages/site/components/hub/gerente/DialogoDeEnvio.tsx:48-93` (rótulo "Você (Nome)", rodapé do caso próprio);
- `packages/site/components/hub/gerente/conectadas/LeadsConectada.tsx:89,125,473-540,744-793` (tipo `voce` opcional na
  leitura — a API de antes não manda; aviso; `semOpcoes` sem contar a própria);
- `packages/site/lib/hub/leituraDaAuditoria.ts:139,570` (+ `leituraDaAuditoria.test.ts`): `enviar_lead` com
  `aceitoNaHora` → "Lead assumido pelo Gerente", sem "para X"; `iniciar_negociacao` e `registrar_interesse_do_corretor`
  com `clienteAssumido` → o detalhe "o cliente passou a ser de quem registrou";
- `packages/site/components/hub/gerente/Leads.test.tsx`, `Leads.stories.tsx` (fixture com `voce`; story "Envio a si mesma").
**Critérios:**
- C-12 · `envioDoLead.test.ts` e `Leads.test.tsx`: "Você (Nome)" é a 1ª opção quando a leitura traz `voce`; escolhida, o
  rodapé diz "O lead passa a ser seu na hora." (lote: "Os leads passam a ser seus na hora."); o aviso diz "O lead agora é
  seu." / "Os N leads agora são seus."; sem `voce`, tudo igual a hoje. Vermelho: o texto dos 5 minutos com a própria escolhida.
- C-6 (tela) · `leituraDaAuditoria.test.ts`: os três eventos com os campos novos leem o texto novo; sem eles, como hoje.
**Portão:** `cd packages/site && bun test ./lib/hub/envioDoLead.test.ts ./lib/hub/leituraDaAuditoria.test.ts ./components/hub/gerente/Leads.test.tsx && bun x tsc --noEmit && bun x biome check --diagnostic-level=error <arquivos tocados>`; a régua do grupo `gerente` roda na orquestradora depois do commit.

### T7 · D03: desativar, trocar papel e passar a carteira de uma gerente

**Agente:** ts-implementador (tela) · **Modelo:** sonnet: três funções de `lib/hub/gerente.ts` e os testes delas.
**Depende de:** nada de código (interface de T5 acima).
**Files:**
- `packages/site/lib/hub/gerente.ts:53-77,130-140` (+ `gerente.test.ts`): `exigeDestino` e `quemSegueATrocaDePapel` valem
  para GERENTE com carga > 0; `destinosDaCarteira` de quem carrega carteira (CORRETOR ou GERENTE) = corretores ativos sem o
  próprio;
- `packages/site/components/hub/gerente/Equipe.stories.tsx` (uma gerente com carteira).
- Não muda: `EquipeConectada.tsx` (o `redistribuir()`, `:287-331`, já manda ao `POST /equipe/:id/carteira` todo papel que
  não é correspondente, `:295`; a T8 prova pela tela).
**Critérios:**
- C-13 · `gerente.test.ts`: gerente com carga > 0 exige destino; os destinos dela são os corretores ativos; a troca de
  papel bloqueia com "X tem N clientes na carteira."; gerente com `carga` 0 ou nula, como hoje (a recusa da API cobre a
  carteira só de leads: `pedeDestino` com `CARTEIRA_SEM_DESTINO`, texto de `CARTEIRA_NAO_VAZIA` de `gerente.ts:161`, os dois
  com teste). Vermelho: hoje `exigeDestino` falso e destinos = gerentes.
**Portão:** `cd packages/site && bun test ./lib/hub/gerente.test.ts ./components/hub/gerente/Equipe.test.tsx ./components/hub/gerente/PassarCarga.test.tsx ./components/hub/gerente/TrocarPapel.test.tsx && bun x tsc --noEmit && bun x biome check --diagnostic-level=error <arquivos tocados>`

### T8 · e2e: a gerente fica com o lead; a carteira da gerente sai pela D03

**Agente:** ts-testador-e2e · **Modelo:** sonnet: dois casos novos em specs que existem, com a API simulada.
**Depende de:** T6 e T7 (o e2e corre sobre as telas commitadas; sem vermelho próprio, ver o cabeçalho).
**Files:** `packages/site/e2e/envio-do-lead.spec.ts` (caso novo; fixture com `voce`) e
`packages/site/e2e/redistribuir-pela-linha.spec.ts` (caso novo: linha de gerente com carteira).
**Critérios:**
- C-14 · a gerente abre "Enviar lead", escolhe "Você (Nome)", envia; a linha passa a mostrá-la no corretor, sem
  "Aguardando"; o aviso diz "O lead agora é seu."; na D03, "Redistribuir" da gerente com carteira lista só corretores e
  chama `POST /equipe/:id/carteira`.
**Portão:** `cd packages/site && PLAYWRIGHT_CHANNEL=chrome bun x playwright test -c <cópia do config na porta 3180> e2e/envio-do-lead.spec.ts e2e/redistribuir-pela-linha.spec.ts --workers=1`
