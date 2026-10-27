# Task 118 · Gerente que também vende: ela pode ser a corretora

Tarefa: [118 · API + Hub · Gerente que também vende (ser a própria corretora)](https://app.clickup.com/t/86e3vgfjt)
(Cauet, pedida pelo painel por gabriel em 27/10). Plano: `docs/superpowers/plans/2026-10-27-task-118-gerente-corretora.md`.
Frente `dw-aprova-118-a`, branch `feat/task-118-a-gerente-corretora`, de `origin/main` `8ea67afb` (#348).

## Cinco linhas

1. **Papéis:** GERENTE (passa a poder carregar carteira: ser `corretor_id` e `lead.responsavel_id`); CORRETOR (nada muda
   para ele: a carteira dele continua indo só a corretor); quem recebe aviso de lead (ninguém novo).
2. **Telas:** A02 do Gerente (`/dwhub/leads`, diálogo "Enviar lead", envio em lote), D03 Equipe (`/dwhub/equipe`:
   desativar, trocar papel, passar a carteira de uma gerente), A12 auditoria (linha do envio). Grupo da régua `gerente`.
   Nenhuma tela nova; o D05 (cliente) **não** ganha botão (D-3).
3. **Módulos:** `lead` (`EnviarLead`, `EnvioDoLead`, `AceitarLead`, `VincularLeadAoCliente`), `hub` (`LeadsDoGerente`,
   `EquipeComCarga`), `equipe` (`DesativarUsuario`, `EditarPermissoes`, `TransferirCarteira`), `negociacao`
   (`IniciarNegociacao`), `interesse` (`RegistrarInteresseDoCorretor`); migration nova 0078 sobre os triggers da 0038 e da 0055.
4. **Fora do lugar óbvio:** a migration é `hold` (função de trigger): o `manual.ts` nunca aplica `hold` (para e sai 1); o ensaio
   (`DRY_RUN=true`, `CLAUDE.md`) confirma a 0078 como a única pendente, o Gabriel a aplica à mão em produção antes do
   merge (como a 0063, com o registro no journal do banco) e roda o `manual.ts` de novo (saída 0); auditoria (o `enviar_lead` ganha o caso "ficou com o lead"); aviso
   `LEAD_ENVIADO` (não sai no caso próprio, porque o `derivar` tira o autor: é o que se quer); as travas de saída da equipe.
5. **Repos e contratos:** um repo. Contratos API → site que mudam: `GET /hub/gerente/leads` (campo novo `voce: { id, nome,
   email } | null`, a própria gerente, fora do `paraEnviar`; `corretores[]` ganha a gerente que é responsável na fila) e
   `GET /hub/admin/equipe` (a linha da gerente com carteira ganha `carga` e `REDISTRIBUIR`). Sinal de presença: o campo
   `voce` (site novo com API velha não oferece "Você"; site velho com API nova não vê a gerente, porque ela não está no
   `paraEnviar` — pré-revisão, item 13); a `carga` não nula da gerente (site novo com API velha mostra a gerente como hoje).

## O pedido

O cartão traz três passos. Esta frente faz os passos 1 e 2 (D-1):

- **1. Ela pode ser a corretora:** a 0038 (`exigir_corretor_ativo`: `cliente`, `negociacao`, `interesse`, `visita`) e a
  0055 (`exigir_responsavel_ativo`: `lead.responsavel_id`) passam a aceitar GERENTE ativo além de CORRETOR; a conta
  inativa continua recusada. O "Enviar para corretor" aceita a gerente. A lista do envio e o filtro da triagem a incluem.
- **2. Ela se escolhe na triagem:** escolhendo a si mesma, o lead é dela. E o buraco da #343 fecha: a gerente que inicia
  negociação ou registra interesse de cliente sem corretor recebia 500 do banco; agora o cliente passa a ser dela.
- **3. As telas de corretora para ela:** espera o P.O. (D-1, pendência `118-telas-da-gerente-corretora`).

## Decisões

- **D-1 · Escopo: passos 1 e 2, uma PR; o passo 3 espera o P.O.** O cartão deixa a forma do passo 3 ("modo corretora" com
  as telas B ou ações de corretor nas telas D) para o Gabriel e o Cauet, e diz "várias PRs, depende da decisão". A 104 já
  confirmou "o Gerente opera como corretor" (pendência `104-gerente-opera-como-corretor`, Pablo, 23/10); a forma das
  telas é escopo, não modo de fazer (L-116). Decidido por: advisor. Pendência ao P.O.: `118-telas-da-gerente-corretora`
  (recomendada a opção "modo corretora", porque reaproveita as telas que existem). **CONTESTÁVEL PELO P.O.**
- **D-2 · Ela envia o lead só a si mesma, e o lead é dela na hora.** O cartão diz "a lista inclui os gerentes"; mas o
  envio a outra pessoa espera um aceite em 5 minutos (`AceitarLead`, só `CORRETOR`, tela B02), e a gerente não tem tela de
  aceite (é o passo 3). Enviar a outra gerente criaria um envio que ninguém aceita. Então: destino válido = corretor
  ativo, ou a própria gerente que envia; no caso próprio, o envio nasce aceito e os efeitos do aceite (o cliente com o
  vivo dele, ou o responsável do lead da captura) acontecem na mesma transação. Outra gerente como destino continua
  `CORRETOR_INVALIDO`. Decidido por: advisor. Pendência: `118-envio-a-outra-gerente`. **CONTESTÁVEL PELO P.O.**
- **D-3 · O D05 não ganha "Registrar interesse" nem "Iniciar negociação".** O cartão diz que o D05 "já serve" para isso
  pela #343; o inventário mostra que não: os dois botões são só do corretor (`ClienteConectada.tsx:457`, `:742`). Pôr os
  botões no D05 já é escolher a forma do passo 3 (ações nas telas D). Fica para a resposta de D-1. Decidido por: advisor.
- **D-4 · Gerente que inicia negociação ou registra interesse de cliente sem corretor fica com o cliente.** Hoje
  `IniciarNegociacao.ts:145` e `RegistrarInteresseDoCorretor.ts:110` gravam o id dela na negociação/no interesse com
  `cliente.corretor_id` nulo; o banco recusa (500). O cartão diz "em nome do corretor do cliente, que passa a ser ela".
  Então, no mesmo caso (ator GERENTE, cliente sem corretor), `cliente.corretor_id` passa a ser ela, na mesma transação.
  Cliente com corretor: como a #343 (o registro vai em nome do corretor do cliente). Decidido por: orquestradora (texto do
  cartão). A decisão de "sem corretor" sai do cliente relido **depois da trava dele**, pelo `atribuirCorretorSeVazio`
  (`DrizzleClienteRepository.ts:198`, compare-and-set, leva junto os interesses vivos e as visitas agendadas com corretor
  nulo); quem perdeu a corrida (um corretor aceitou o lead no meio) grava em nome do corretor que ganhou. O caminho do
  interesse vivo reaproveitado (`RegistrarInteresseDoCorretor.ts:87-104`) também atribui. Se um envio a corretor está
  aguardando no lead do cliente e ele aceita depois: se a gerente só registrou interesse, **o aceite vence** e leva o
  cliente com o interesse novo (o envio foi da própria gerência minutos antes); se ela iniciou negociação, o aceite dá
  `LEAD_FORA_DA_FILA` (a negociação viva tira o lead da fila, como hoje) e o cliente fica com ela. Só o ator GERENTE muda:
  o corretor não alcança cliente sem corretor, e para ele nada muda. As recusas e a ordem delas são as de hoje em todos os
  usecases tocados; esta spec não cria precedência nova. Decidido por: orquestradora (pré-revisão, itens 2, 3, 11, 20;
  ambiguidades 1, 2–6 e 8 do `ts-logico`, 27/10).
- **D-7 · Gerente com carteira não troca de papel, para nenhum papel** (nem para CORRETOR), como o corretor com carteira
  hoje não troca para nenhum (nem para GERENTE). Motivo: a D03 bloqueia a troca antes da escolha do papel
  (`quemSegueATrocaDePapel` não recebe o papel escolhido), e a regra única "passe a carteira antes" é a que a tela já diz.
  Decidido por: orquestradora (pré-revisão, item 9).
- **D-5 · Carteira é de quem é CORRETOR ou GERENTE; as travas de saída valem para os dois** (lista §2, task 69, "toda saída
  de um papel confere o trabalho que ele carrega"). A gerente com carteira só é desativada passando-a (destino: corretor
  ativo, como hoje), não troca de papel com carteira (como o corretor hoje: para qualquer papel), e a carteira dela pode
  ser passada (`POST /equipe/:id/carteira`). O destino continua só corretor ativo: passar carteira a outra gerente a
  deixaria sem tela para atendê-la (D-2). Decidido por: advisor.
- **D-6 · Sem desenho novo no pen.** O que muda nas telas é texto e uma opção a mais num diálogo que existe, e a ação
  "Redistribuir" numa linha da D03 que já existe para o corretor; os nós da A02 e da D03 não mudam de estrutura. A régua do
  grupo `gerente` continua com código 0. Decidido por: orquestradora.

## Inventário

### Banco

- `0038_carteira_de_corretor_ativo.sql:12-26` — `exigir_corretor_ativo()`: `usuario WHERE id = NEW.corretor_id AND ativo
  AND papel = 'CORRETOR' FOR SHARE`, senão `RAISE 'carteira em nome de corretor inativo ou que não é corretor'`,
  `check_violation` (23514). `:28-43`: triggers `<tabela>_corretor_ativo_ins|upd` em `cliente`, `negociacao`, `interesse`,
  `visita`.
- `0055_envio_de_lead.sql:57-71` — `exigir_responsavel_ativo()`, mesma condição, `'lead em nome de corretor inativo…'`;
  `:73-79` triggers do `lead`. Nenhuma migration posterior redefine as duas.
- Último do journal: `idx 77`, `0077_pre_analise`, `when 1792674873623`.
- Outros `CORRETOR` no banco, que **não** mudam: `0049` CHECK `anotacao_da_negociacao_papel` (anotação é do passo 3);
  `0051` CHECK do convite (CRECI só de corretor); `0062` (só o preenchimento retroativo do vendedor por `autor_papel`).
  Correção da revisão (passada aberta): a regra viva do vendedor é `Negociacao.ts:323` (`vendedorId = corretorId`), então
  a venda da gerente **conta** no desempenho, e conta certo; o que estava errado era o painel oferecer "Definir meta" na
  linha dela (`DefinirMeta` só aceita corretor) — corrigido: a linha da gerente não oferece meta.
- O erro do trigger não tem tradução: vira 500 `ERRO_INESPERADO` (`App.ts:51-54`; `UniqueViolation.ts` só 23505).

### API

- `lead/usecases/EnviarLead.ts:68-70` — destino `CORRETOR` ativo, senão `CORRETOR_INVALIDO` (422,
  `lead/handlers/internal.ts:69`). Travas: destino `FOR SHARE`, depois o lead `FOR UPDATE`. `:108-118` auditoria
  `enviar_lead` (`envioId`, `corretorId`, `corretorNome`, `expiraEm`).
- `lead/usecases/AceitarLead.ts:68-109` — `papeis [CORRETOR]`; trava o cliente (`travarSemChave`) antes do lead e do envio;
  `envio.aceitar`; `garantirNaFilaDoGerente`; com cliente, `carteira.transferirCliente` (o cliente, negociações,
  interesses e visitas); sem cliente, `lead.receberResponsavel` + `gravarResponsavel`; auditoria `aceitar_lead`
  (`envioId`, `deId`). Sem aviso (`aceitar_lead` não está em `REGRAS_POR_ACAO`).
- `lead/entities/EnvioDoLead.ts:42-63` — `enviar` nasce aguardando; `aceitar(agora)` (`:98-101`). Tabela `envio_de_lead`:
  CHECKs `uma_resposta` e `prazo` (`expira_em > enviada_em`).
- `lead/usecases/VincularLeadAoCliente.ts:119-123` — responsável do lead da captura precisa ser CORRETOR ativo, senão
  `RESPONSAVEL_MUDOU`.
- `hub/repositories/DrizzleLeiturasDoGerente.ts:244-253` (`corretores`: CORRETOR ativo ou responsável na fila) e `:256-260`
  (`paraEnviar`: CORRETOR ativo), servidos por `hub/usecases/LeadsDoGerente.ts:59`, `:103` (`papeis [GERENTE]`).
- `negociacao/usecases/IniciarNegociacao.ts:145` — `corretorId: lido.corretorId?.value ?? usuario.id` (lido = interesse).
  `AbrirNegociacaoDireta.ts:151,159` salva o interesse e delega a ela.
- `interesse/usecases/RegistrarInteresseDoCorretor.ts:110` — `corretorId: cliente.corretorId?.value ?? ctx.usuario.id`.
- `equipe/usecases/TransferirCarteira.ts:60-62` (`ORIGEM_INVALIDA` se origem ≠ CORRETOR), `:66-68` (`DESTINO_INVALIDO`
  se destino ≠ CORRETOR ativo, ou = origem).
- `equipe/usecases/DesativarUsuario.ts:186` (`levarACarteira` pula quem não é CORRETOR), `:188` (`CARTEIRA_SEM_DESTINO`).
- `equipe/usecases/EditarPermissoes.ts:83-89` (`CARTEIRA_NAO_VAZIA` só para CORRETOR).
- `equipe/repositories/DrizzleCarteiraDoCorretor.ts:26-77` (`tamanhosPorCorretor`: clientes, negociações ativas,
  interesses vivos, visitas agendadas, leads da captura), `:114-149` (`transferir`), `:151-178` (`transferirCliente`).
- `hub/repositories/DrizzleLeiturasDoHub.ts:1084-1092` (`carga`: CORRETOR = clientes; GERENTE sem ramo → null),
  `:1180-1186` (`tamanhosPorCorretor` só dos corretores ativos; `temOQuePassar`), `:1204-1208` (`acoes`: gerente sempre
  `PERMISSOES, DESATIVAR`).
- Aviso: `shared/notificacao/regras.ts:877-891` (`leadEnviado` → `[corretorId]`, `LEAD_ENVIADO`), `derivar.ts:25-37`
  (tira o autor sem `incluiAutor`). No caso próprio, ninguém recebe: correto, porque ela mesma escolheu.
- Leituras que **não** mudam, e por quê:
  - `followup/repositories/regras.ts:17-22` — dono do follow-up é o corretor ativo; com a gerente em `corretor_id`, o
    follow-up cai em "do Gerente", visível a todas as gerentes (não só a ela; correção da revisão). Fica assim até o
    passo 3: é o mesmo caminho do cliente sem corretor de hoje.
  - `jornada/usecases/ObterPreAprovacao.ts` — corrigido na revisão: com o cliente de uma gerente, a pré-aprovação segue
    pedindo "Atribuir corretor" (quem confere documento continua sendo o corretor; a gerente conferir é do passo 3).
  - `meta/usecases/DefinirMeta.ts:62-67` — meta só de corretor (passo 3).
  - `shared/notificacao/regras.ts:87-96` (`responsavelOuGerentes`) — a gerente em `corretor_id` recebe os avisos do
    responsável; com o `derivar` tirando o autor, a ação dela mesma não a avisa, como acontece com o corretor hoje.
  - `cliente/usecases/CadastrarCliente.ts:117`, `lead/usecases/CadastrarLeadPeloHub.ts:97` — gerente continua cadastrando
    sem corretor; ela se escolhe depois na triagem.
  - Escopo de leitura (`EscopoDeClientes`, `EscopoDeNegociacoes`): o GERENTE já vê tudo.

### Site

- `components/hub/gerente/DialogoDeEnvio.tsx:14-18` (`opcoes {id,nome,email}`, `semOpcoes`), `:48` ("Enviar lead"),
  `:57` ("Buscar corretor"), `:64-69` (`<legend>Corretor</legend>`), `:93` ("O corretor recebe um aviso e tem 5 minutos
  para aceitar.").
- `components/hub/gerente/conectadas/LeadsConectada.tsx:89,125` (tipos `corretores`, `paraEnviar`), `:482` (envio único),
  `:538` (lote), `:744-793` (as duas montagens do diálogo, `semOpcoes`).
- `lib/hub/envioDoLead.ts:113-119` (`CorretorParaEnviar`), `:128-139` (`corretoresQueCasam`), `:164`
  (`CORRETOR_INVALIDO`), `:186-187` (`avisoDoEnvio`: "Lead enviado a X. Ele tem 5 minutos para aceitar.").
- `lib/hub/leituraDaAuditoria.ts:139` ("Lead enviado a um corretor"), `:570` ("para X").
- `lib/hub/gerente.ts:60-69` (`destinosDaCarteira`: mesmo papel do alvo), `:75-77` (`exigeDestino`: CORRETOR ou
  CORRESPONDENTE com carga), `:130-140` (`quemSegueATrocaDePapel`: bloqueia o corretor com carga).
- `components/hub/gerente/conectadas/EquipeConectada.tsx:205-236` (ações), `:513`, `:550` (destinos), `:566` (bloqueio da
  troca); `DesativarCorretor.tsx:34`, `PassarCarga.tsx:30` ("Só corretores ativos aparecem aqui." — segue verdade, D-5).
- Testes e stories que fixam: `lib/hub/envioDoLead.test.ts`, `components/hub/gerente/Leads.test.tsx:229-301`,
  `Leads.stories.tsx:27-34`, `lib/hub/gerente.test.ts:77-161,315-327`, `Equipe.stories.tsx`, `lib/hub/leituraDaAuditoria.test.ts`;
  e2e `envio-do-lead.spec.ts:50`, `redistribuir-pela-linha.spec.ts`, `trocar-papel.spec.ts`.

### Testes da API que fixam o que muda

- `lead/usecases/AceitarLead.corrida.test.ts:298-310` — "o banco recusa responsável … que não é corretor ativo" usa
  `ADMIN_ID` (gerente) e espera 23514: fica falso com a 0078 e passa a usar um correspondente (o caso da gerente ativa
  vira aceito).
- `lead/usecases/EnvioDoLead.test.ts:200-204`, `lead/handlers/Envio.http.test.ts:113` — `CORRETOR_INVALIDO`.
- `equipe/usecases/TransferirCarteira.test.ts:115` ("origem precisa ser corretor"), `AdministracaoDaEquipe.test.ts:438-500`,
  `hub/usecases/Equipe.test.ts:264-266` (ações da gerente).
- `equipe/usecases/DesativarUsuario.corrida.test.ts:104` (inativo recusado; continua).

## Critérios

Checklist aplicada (lista `revisar-pr`), matriz e regras `[lógica]`:

- **C-1** `[lógica]` · migration 0078: `exigir_corretor_ativo()` e `exigir_responsavel_ativo()` aceitam `papel in
  ('CORRETOR','GERENTE') and ativo`; GERENTE inativo, CORRESPONDENTE e FINANCEIRO continuam 23514; mensagem "… inativo ou
  que não pode ter carteira". Os triggers não mudam. Função de entrada: o SQL da 0078. · lista §11 (`when` crescente,
  #181).
- **C-2** · journal com `when` > `1792674873623`; `docs/migrations-pendentes.md` ganha a 0078 (hold, por quê, a ordem: banco
  antes da API; o sintoma da ordem errada; a consulta pós-deploy das negociações e interesses com `corretor_id` de gerente e
  cliente sem corretor, gravados pela API velha entre a migration e o deploy, e o conserto) · lista §11 (#188).
- **C-2b** · catálogo da auditoria (`shared/auditoria/acoes.ts`): `enviar_lead` aceita `aceitoNaHora: true` e `deId`
  opcionais; `iniciar_negociacao` e `registrar_interesse_do_corretor` aceitam `clienteAssumido: true` opcional (o
  `gravar.ts:106` confere com `.strict()`: campo fora do catálogo é 500) · lista §7 (#316).
- **C-3** `[lógica]` · `EnviarLead`: destino válido = CORRETOR ativo, ou GERENTE ativo **igual ao ator**; outro GERENTE →
  `CORRETOR_INVALIDO`. Função: `EnviarLead.handle`.
- **C-4** `[lógica]` · `EnviarLead` no caso próprio: o envio é gravado já aceito (`aceita_em = enviada_em`); com cliente, o
  cliente e o vivo dele (negociações, interesses, visitas agendadas) passam a ela (`transferirCliente`); sem cliente
  (captura), `lead.responsavel_id` = ela; `JA_E_O_RESPONSAVEL`, `RESPONSAVEL_MUDOU`, `ENVIO_EM_ANDAMENTO` e a fila do
  Gerente valem como no envio a corretor. A resposta é a mesma (`envioId`, `expiraEm`). Função: `EnviarLead.handle`.
- **C-5** · travas do caso próprio na ordem do repositório (usuário → cliente → lead → envio), como o `AceitarLead`:
  o cliente com `travarSemChave` antes do lead; o `clienteId` lido sem trava é reconferido com o lead travado
  (`LEAD_FORA_DA_FILA`), e o responsável, a fila e o último envio são lidos depois das travas · lista §1 (#151/#189).
- **C-6** · auditoria do caso próprio: um evento `enviar_lead` com `aceitoNaHora: true` e `deId`, gravado de verdade
  (integração); a A12 escreve "Lead assumido pelo Gerente" (sem "para X"); `iniciar_negociacao` e
  `registrar_interesse_do_corretor` com `clienteAssumido` acrescentam "o cliente passou a ser de quem registrou" · lista §7.
- **C-7** · `GET /hub/gerente/leads`: campo novo `voce: { id, nome, email } | null` com a gerente que pede (ativa); o
  `paraEnviar` não muda (só corretores ativos); os outros gerentes não entram; `corretores` inclui o GERENTE que é
  responsável de lead na fila · lista §2 (#157), §7 contrato (pré-revisão, item 13).
- **C-8** · `VincularLeadAoCliente`: responsável GERENTE ativo vale como o corretor ativo (o cliente nasce/fica com ela).
- **C-9** `[lógica]` · `IniciarNegociacao` e `RegistrarInteresseDoCorretor` (inclusive o interesse vivo reaproveitado),
  ator GERENTE e cliente sem corretor depois da trava: o registro grava `corretor_id` = ela, e o cliente (com os interesses
  vivos e as visitas agendadas de corretor nulo) passa a ser dela na mesma transação (D-4); cliente com corretor, ou que
  ganhou corretor no meio: o registro vai com o corretor do cliente relido, e o cliente não muda. Teste de integração
  confere registro, cliente, interesses e visitas no banco, não "não foi recusado" · lista §10 (#348), §1 (#189).
  Funções: `IniciarNegociacao.handle`, `RegistrarInteresseDoCorretor.handle`.
- **C-9b** · corridas da gerente: `AceitarLead(X) × RegistrarInteresseDoCorretor(G)` no mesmo cliente sem corretor termina
  com cliente e interesse de X ou de G, nunca misturados; `IniciarNegociacao` de duas gerentes, dois clientes sem corretor,
  mesma unidade: um vence, o outro `UNIDADE_JA_EM_NEGOCIACAO` ou `UNIDADE_INDISPONIVEL` (os dois árbitros de hoje, o índice
  único e o compare-and-set da unidade; qual dispara depende do escalonamento, como no `IniciarNegociacao.corrida.test.ts:120`),
  sem deadlock (40P01) · lista §1 (#133). Decidido por: orquestradora (conferência da T4).
- **C-10** `[lógica]` · carteira de GERENTE nas saídas: `TransferirCarteira` aceita origem CORRETOR ou GERENTE (destino:
  só CORRETOR ativo ≠ origem); `DesativarUsuario` com GERENTE com carteira > 0 exige destino (`CARTEIRA_SEM_DESTINO`) e a
  passa; `EditarPermissoes` com GERENTE com carteira > 0 recusa a troca para qualquer papel (`CARTEIRA_NAO_VAZIA`), como o
  corretor (D-7). Regra de entrada: `carregaCarteira(papel) = papel ∈ {CORRETOR, GERENTE}`; a carteira é o `tamanho`
  (clientes, negociações, interesses, visitas, leads da captura) · lista §2 (task 69). Funções: `transferirCarteira`,
  `DesativarUsuario.levarACarteira`, `EditarPermissoes.handle`.
- **C-11** · `GET /hub/admin/equipe`: a linha da GERENTE ativa com carteira (`tamanho` > 0) ganha `carga` = clientes (pode
  ser 0, se a carteira é só de leads da captura) e `acoes` = `REDISTRIBUIR, PERMISSOES, DESATIVAR`; sem carteira, `carga`
  nula e as ações de hoje (a D03 não passa a mostrar "0 clientes" em toda gerente — pré-revisão, item 12).
- **C-12** · A02, diálogo de envio (único e lote): a própria gerente aparece como "Você (Nome)" em primeiro; escolhida, o
  texto do rodapé diz "O lead passa a ser seu na hora." (lote: "Os leads passam a ser seus na hora.") em vez dos 5
  minutos; o aviso de sucesso diz "O lead agora é seu." / "Os N leads agora são seus."; sem corretor ativo na equipe, o
  diálogo mostra só "Você (Nome)" e não o `semOpcoes` (ela tem para quem enviar: a si mesma); o `semOpcoes` aparece só
  quando nem ela é opção (o lead já é dela e não há corretor) · lista §4 (texto que mente no caso novo). O "Você" sai do
  campo `voce` (objeto ou nulo), não de uma marca no `paraEnviar`.
- **C-13** · D03: linha de GERENTE com carga > 0: "Desativar" abre o diálogo com destino (`exigeDestino`), "Redistribuir"
  abre o "Passar a carteira" com destinos = corretores ativos (`destinosDaCarteira` de quem carrega carteira = corretores),
  "Trocar papel" bloqueia com "X tem N clientes na carteira. …" (`quemSegueATrocaDePapel`). Gerente com `carga` 0 e
  carteira só de leads: "Redistribuir" aparece (pela ação da API), "Desativar" cai no `pedeDestino` pela recusa
  `CARTEIRA_SEM_DESTINO`, a troca recebe `CARTEIRA_NAO_VAZIA` com o texto de `gerente.ts:161` — como o corretor hoje · lista
  §2 (#264).
- **C-14** · e2e com API simulada: a gerente se escolhe no "Enviar lead" e a linha passa a mostrá-la como corretora, sem
  "Aguardando"; na D03, o "Redistribuir" da linha de uma gerente com carteira chama `POST /equipe/:id/carteira` · lista §11
  (texto antigo em `e2e/`).
- Nota (pré-revisão, item 21): o filtro "Envio aceito" da A02 passa a incluir os leads que a gerente assumiu — é verdade
  (o envio nasce aceito) e fica assim.

### Matriz de estados

| Ação | Momento | Comportamento | C-n |
|---|---|---|---|
| Enviar lead a si mesma (A02) | ao abrir | a lista vem da leitura; "Você" só se a API mandou o campo `voce` (objeto, não nulo) | C-7, C-12 |
| | durante o envio | igual a hoje (`useAcao`, primário `carregando`, diálogo `bloqueado`) | igual |
| | sucesso | relê a A02; a linha mostra a gerente como responsável, sem selo de envio; aviso C-12; foco como hoje | C-4, C-12 |
| | recusa | `JA_E_O_RESPONSAVEL`, `RESPONSAVEL_MUDOU` fecham e relêem (linha velha); `CORRETOR_INVALIDO` relê e fica (como hoje) | igual |
| | falha depois de gravar | 500 pós-commit não convida a repetir: a releitura tira a própria das opções e o primário fica desligado com a escolha que sumiu; um 2º envio a ela dá "Este lead já é seu." (revisão rolante da T6) | C-12 |
| | sessão e rede | como hoje | igual |
| Lote para si mesma | sucesso parcial | um POST por lead, como hoje; o aviso conta os que passaram | C-12 |
| Desativar gerente com carteira (D03) | ao abrir | diálogo com destino (corretores ativos) | C-13 |
| | recusa | `CARTEIRA_SEM_DESTINO` (tela velha) troca para o diálogo de destino, como o corretor | C-10, C-13 |
| Trocar papel de gerente com carteira | ao abrir | botão desligado com o texto da carteira | C-13 |
| Passar a carteira da gerente | sucesso / `CARTEIRA_VAZIA` | como o corretor hoje | C-10, C-13 |
| Iniciar negociação / registrar interesse (API, sem tela) | sucesso | registro e cliente com ela | C-9 |
| | cliente ganhou corretor no meio | grava com o corretor que ganhou; cliente não muda | C-9, C-9b |
| | envio a corretor aguardando | grava e assume; o aceite depois leva o cliente (D-4) | C-9 |
| | duas gerentes, mesma unidade | um vence, o outro `UNIDADE_JA_EM_NEGOCIACAO`, sem deadlock | C-9b |
| Desativar / trocar papel de gerente com `carga` 0 e leads | recusa | `CARTEIRA_SEM_DESTINO` → diálogo de destino; `CARTEIRA_NAO_VAZIA` → texto | C-13 |

## Produção

- Migration 0078 `hold` (função): o `manual.ts` não aplica `hold`: **antes do merge**, o ensaio (`DRY_RUN=true`, `CLAUDE.md`) deve listar a 0078 como a única
  pendente, o Gabriel a aplica à mão numa transação (como a 0063, com o registro em `drizzle.__drizzle_migrations`) e roda
  o `manual.ts` de novo: mesclar só com saída 0. Ordem
  errada: API nova com o banco velho → gerente se escolhendo na triagem, ou iniciando negociação de cliente sem corretor,
  recebe 500 `ERRO_INESPERADO` (o mesmo de hoje). Banco novo com API velha (a janela entre a migration e o deploy): o
  buraco da #343 passa a gravar negociação ou interesse com `corretor_id` da gerente e o cliente sem corretor; depois do
  deploy, a consulta de `docs/migrations-pendentes.md` acha essas linhas e o conserto dá o cliente à gerente (C-2).
- Sem flag nova.

## Pré-revisão do plano

`ts-revisor` em modo plano, 27/10 (70 chamadas): 4 P1, 10 P2, 7 menores, todos tratados nesta spec e no plano:
P1 1 → C-2b (catálogo da auditoria, na T1); P1 2 e 3 → D-4 e C-9/C-9b (trava do cliente, `atribuirCorretorSeVazio`,
posição na `IniciarNegociacao`); P1 4 → portões por arquivo; P2 5 → C-5; 6 → C-2 e § Produção; 7 → C-2b e C-6
(`clienteAssumido`); 8 → C-9 por integração; 9 → D-7; 10 → C-13 e matriz; 11 → D-4; 12 → C-11; 13 → contrato `voce` fora
do `paraEnviar`; 14 → C-14 (e2e da D03); menores 15–20 → `Files:`, portões, matriz e D-4; 21 → nota no C-14.
Consumidores conferidos por grafo (15 símbolos) e por grep (rotas e DI).
