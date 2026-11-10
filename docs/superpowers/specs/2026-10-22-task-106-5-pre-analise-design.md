# Task 106.5 · pré-análise do correspondente — spec

Supertask 106, subtask **106.5** (ClickUp `86e3uewft`), literal: *"Quando o cliente manda pelo app todos os documentos,
o processo aparece para o correspondente na hora, sem o corretor enviar. O cliente não abre negociação; serve para o
correspondente adiantar a análise de crédito. Decisão do Gabriel (21/10): aparece assim que o cliente manda tudo, sem
esperar a conferência do corretor."* Esclarecimento do Pablo (22/10): **é para o correspondente já analisar os
documentos.** Frente **E**, branch `feat/task-106-e-pre-analise`, base `main` `af569888`. Spec da supertask:
`2026-10-21-task-106-ajustes-do-pablo-design.md` (a D-9 e a seção "Frente E" ficam revistas aqui).

## As cinco linhas

1. **Papéis:** CORRESPONDENTE (ganha alcance de leitura e de decisão aos documentos do onboarding do cliente em
   pré-análise); CLIENTE do app (o envio cria a pré-análise; nada muda na tela); CORRETOR (a conferência da
   pré-aprovação continua; a sinalização reaproveita o correspondente); GERENTE (avisado quando não há correspondente).
   FINANCEIRO não encosta.
2. **Telas:** C01 (visão geral do correspondente) ganha o painel "Pré-análises"; C03 (`/dwhub/documentos/[id]`) abre o
   documento de onboarding sem processo; grupo de régua `correspondente`. App: nenhuma tela muda.
3. **Módulos e máquinas:** tabela e agregado novos `pre_analise`; `jornada` (envio, conferência e devolução do
   corretor, recusa, liberação), `documento` (alcance, confirmar do onboarding, aprovar, devolver), `conducao`
   (sinalização), `financiamento` (abrir processo), `equipe` (escolha, carga, saída), `hub` (leituras do
   correspondente), `titular` (cópia e correção), `shared/notificacao`, `shared/auditoria`. A máquina da jornada **não
   muda**.
4. **Fora do lugar óbvio:** alcance a documento é LGPD (contexto §3: o correspondente "só os processos atribuídos" —
   passa a ser "os processos e as pré-análises atribuídos"); a trilha de quem ganhou acesso; release (migration nova
   que sai `auto`); `design/dw-hub.pen` (também tocado pelas frentes A e C).
5. **Repos e contratos:** um repo. Contrato API → site: `GET /hub/correspondente/visao-geral` ganha `preAnalises` (sinal
   de presença: sem a chave, o site não mostra o painel; contexto §7). `GET /hub/correspondente/documentos/:id` já
   devolve `processoId: string | null`.

## O que a tarefa diz e o código não confirma

- "O processo aparece": o processo do correspondente é `processo_caixa`, com `negociacao_id` NOT NULL
  (`schema/financiamento.ts:74-76`), e a negociação exige corretor, interesse e empreendimento (`schema/negociacao.ts:
  92-104`). O cliente do app não tem negociação: "o processo" aqui é um conceito novo, a **pré-análise**.
- "Adiantar a análise de crédito": a análise de crédito do correspondente (`RegistrarAnaliseDeCredito`) é do
  `processo_caixa` e fica fora. O que se adianta é a **análise dos documentos** (aprovar/devolver), ação só do
  correspondente (`AprovarDocumento.ts:35`, `DevolverDocumento.ts:38`), que a pré-aprovação conta como conferência
  (`PrimeiraLevaDoApp.ts:38-40`).
- A D-9 (triagem, task 62) não serve: a triagem é do lead, manual do Gerente, e não dá alcance a documento.
- O `APROVADA` da pré-aprovação sai quando tudo foi **conferido**, e conferir não é aprovar (`avaliarPreAprovacao.ts:
  9-10,25`): se a pré-análise encerrasse ali, o caso comum (o corretor confere primeiro) tiraria os documentos do
  correspondente antes de ele analisar. Por isso a pré-análise segue os documentos, não o desfecho (E-4).

## Decisões

| # | Decisão | Decidido por |
|---|---|---|
| E-1 | **D-9 revista:** o veículo é a **pré-análise** do cliente, com um correspondente, que lhe dá alcance aos documentos do onboarding enquanto está aberta; não a triagem. | orquestradora, com o advisor |
| E-2 | **Onde guardar:** tabela nova `pre_analise` (`cliente_id` FK NOT NULL, índice único; `correspondente_id` FK anulável para `usuario`; `aberta_em`; `encerrada_em` anulável; `reaberturas`), numa migration só, `CREATE TABLE` seco, RLS ligado: sai `auto` no classificador (`scripts/release/classify.ts:228-271`). | consultor |
| E-3 | **Sem correspondente disponível:** ver a decisão do consultor sobre a órfã (linha E-3b, abaixo). O envio do cliente nunca falha por isso. | consultor · `CONTESTÁVEL PELO P.O.` |
| E-4 | **Aberta é o estado gravado, reavaliado nas escritas da lista.** A pré-análise **nasce** no primeiro envio do cliente para análise (`POST /jornada/analise`, transição para `EM_ANALISE`); `reavaliar` sem linha só a cria quando a jornada está (ou estava, antes da transição da própria ação) em `EM_ANALISE` — o chamador que muda a jornada na mesma transação passa `jornadaEstavaEmAnalise` com o estado lido antes (revisão do corretor, recusa, liberação, aprovar e devolver do correspondente); é assim que o dado velho da E-13 entra. **A confirmação do documento do onboarding e a decisão da identidade só reavaliam quando o cliente já tem linha de pré-análise**; sem linha, não chamam, e os `dados` da trilha ficam sem a chave `preAnalise` (decidido pelo `ts-consultor` em 22/10, na E2 e na E3). Cada escrita da lista "Escritas que reavaliam" grava aberta se e só se: o cliente tem documento do onboarding (sem negociação, origem app) **aguardando revisão**; **não** tem negociação ativa com correspondente; **não** tem processo aberto; e a jornada **não** está `RECUSADA`. A reavaliação ajusta `encerrada_em` (reabrir conta `reaberturas`) e roda **antes** do `auditar` da ação (as regras de aviso derivam dentro dele). Fora da lista, o estado gravado pode ficar atrás do predicado: depois de um `CancelarNegociacao`, os documentos do onboarding ficam sem correspondente até a próxima sinalização, como hoje (reavaliar ali travaria `usuario` depois de processo e negociação, invertendo a E-9). O correspondente que fica numa reabertura é o mesmo, se **ativo e disponível** (a régua da sinalização); senão, escolhe de novo. | orquestradora, pela resposta do Pablo de 22/10 |
| E-5 | **A escolha fora do `Handler`:** o sorteio e o `segueNaFila` do `EscolherCorrespondente` saem para uma função que a sinalização e o envio chamam por dentro da transação; o `Handler` fica como casca. (O `Handler` sem `publico`, chamado no contexto do cliente, lançaria `NAO_AUTENTICADO`.) | orquestradora, com a pré-revisão |
| E-6 | **Escolha e carga:** menor carga; a pré-análise aberta conta 1 na carga da escolha. As telas que mostram "processos" (disponibilidade, equipe) continuam contando processos. | orquestradora · `CONTESTÁVEL PELO P.O.` |
| E-7 | **Reaproveitar na sinalização:** `atual = negociacao.correspondenteId ?? preAnalise.correspondenteId`, mantido se ativo e disponível; a sinalização e o `AbrirProcessoCaixa.abrir` (inclusive o `POST /processos-caixa` do correspondente) reavaliam e a pré-análise encerra pelo E-4. | orquestradora, com o advisor |
| E-8 | **Decisão do correspondente decide a pré-aprovação:** aprovar e devolver documento do onboarding com a jornada em `EM_ANALISE` chamam `avaliarPreAprovacao`, com as travas do caminho do corretor e o mesmo aviso ao cliente (depois do commit, que nunca lança). A segunda decisão no mesmo documento recebe a recusa de transição que já existe. | orquestradora, com o advisor |
| E-9 | **Ordem de travas** (deadlock `pre_analise` × `usuario`): `usuario` sempre antes de `pre_analise`, e a `pre_analise` é travada por último e **reconferida**: lê sem trava, escolhe (`usuario FOR SHARE`), trava, e só grava se o correspondente não mudou nesse meio (senão deixa como está). Envio: cliente → jornada → `usuario` `FOR SHARE` (da escolha) → `pre_analise`. Desativação e permissões: `usuario` sem chave (`FOR NO KEY UPDATE`) → `pre_analise`. Sinalização: a ordem dela, lendo o `usuario` antes de tocar a pré-análise. Decisão de documento: documento → cliente sem chave → jornada → `pre_analise` (sem tocar `usuario`, salvo na reabertura com escolha, que lê o `usuario` antes da pré-análise). **Emenda de 22/10:** a `pre_analise` é travada **sempre** que existe, inclusive quando a primeira passada decide nada; a decisão que grava é a tomada sob a trava, com os fatos relidos, reaproveitando o correspondente que a primeira passada já travou com `for share` (nunca lê `usuario` depois da `pre_analise`); se a decisão sob a trava pedir alguém que a primeira passada não travou, deixa como está. Fecha as duas corridas achadas na revisão da branch (reenvio × sinalização; abertura de processo × saída do correspondente) sem trava nova nem mudança de ordem. A trava do `cliente` na reavaliação fica **recusada**: inverteria `cliente → jornada` do envio e `cliente → negociacao` da sinalização. Residual: a corrida sem linha no primeiro envio, curada pela próxima escrita. **Segunda emenda (22/10):** travar sempre abriu um ciclo indireto: a notificação gravada depois da trava da `pre_analise` (aviso ao correspondente) pede `KEY SHARE` no `usuario` pela chave estrangeira, e a saída segurava o `usuario` com `FOR UPDATE`, que bloqueia `KEY SHARE`. O `findByIdTravado` do `usuario` passa a `FOR NO KEY UPDATE`: nenhum chamador apaga o usuário nem muda coluna de chave, e quem impede atribuir a quem está saindo é o `FOR SHARE` em código e os gatilhos 0038/0055, que continuam conflitando. O `travarGerentesAtivos` (a contagem do último Gerente) também passa a `FOR NO KEY UPDATE`: com ele ainda em `FOR UPDATE`, a saída de um Gerente subia de modo na própria linha depois do `findByIdTravado`, e um aviso aos Gerentes gravado no meio fechava o ciclo (achado da 3ª rodada). A contagem continua em fila, porque `NO KEY UPDATE` × `NO KEY UPDATE` conflita. O `KEY SHARE` das chaves estrangeiras para `usuario` (aviso, trilha) fica fora desta ordem por construção. | orquestradora, com o advisor; emendas: `ts-consultor` (corridas achadas na revisão da branch, 22/10) |
| E-10 | **Avisos:** a **troca** de correspondente (atribuição ou mudança) avisa o novo (`DOCUMENTO_PARA_REVISAR`, alvo um documento aguardando, abre a C03); envio `repetida` e reavaliação sem troca não avisam; o reenvio de documento avisa o correspondente da pré-análise aberta (`documentoParaRevisar`); devolvido pelo correspondente sem negociação avisa o corretor da carteira, se houver; a pré-análise que perde o correspondente (E-11) segue a regra da órfã. | orquestradora, com a pré-revisão |
| E-11 | **Saída do correspondente:** desativado ou sem o papel, as pré-análises abertas dele ficam sem correspondente (molde `DesativarUsuario.ts:62-74`, `EditarPermissoes.ts:104`). Indisponível não tira. | consultor |
| E-12 | **Trilha (LGPD):** quem ganhou o acesso fica na auditoria: os `dados` das ações que atribuem ou trocam o correspondente da pré-análise (`enviar_para_analise`, `confirmar_documento_do_onboarding`, `liberar_pre_aprovacao_recusada`, `sinalizar_documentacao_anexada`, `desativar_usuario`, `editar_permissoes`, `definir_disponibilidade`, `aceitar_convite`, e o que mais reabrir escolhendo) levam `preAnalise: { correspondenteAntes, correspondenteDepois }`; `acoes.ts` (dados `strict`) e a A12 acompanham. A cópia do titular lista o correspondente da pré-análise; a correção pedida pelo titular avisa também ele. **Emendada em 22/10 (E4):** a troca leva `ficouOrfa: true` só quando a pré-análise nasce ou fica sem correspondente (helper `trocaNaTrilha`, `ts-consultor`); `desativar_usuario` e `editar_permissoes` levam só a lista `preAnalisesOrfas` (os clientes), sem o `preAnalise` singular (`ts-consultor`); quem **encerra** a pré-análise e tira o acesso também grava a troca (`recusar_pre_aprovacao`, `abrir_processo_caixa` pelo `POST /processos-caixa`) — perda de acesso é LGPD (orquestradora). A saída com várias órfãs gera **um** aviso aos Gerentes, com alvo no primeiro cliente (`CONTESTÁVEL PELO P.O.`, orquestradora) — **na PR 2**: a PR 1 (só a API) não avisa os Gerentes da órfã nem promete a atribuição, que chega com a tela (orquestradora com o advisor, 22/10). | orquestradora, com a pré-revisão; emendas: `ts-consultor` e orquestradora |
| E-13 | **Dado velho:** sem backfill. Quem já está em `EM_ANALISE` no deploy ganha a pré-análise na próxima escrita do E-4 que o alcançar (a conferência do corretor é uma delas); se nunca houver, segue como hoje. | orquestradora |
| E-14 | **UI mínima:** painel "Pré-análises" na C01 (cliente, há quanto tempo, documentos aguardando, link por documento para a C03). A C03 sem processo relê a visão geral antes de voltar a `/dwhub`. Desenho novo no `dw-hub.pen`, por script guardado, feito **em cima** do pen que já tem o uhLJl (C) e o CRECI (A). | orquestradora |

**E-3b (a órfã)** — o quê: **P.O. (Gabriel, pelo link, 22/10): "o Gerente escolhe à mão o correspondente"**, sobre a
decisão anterior do consultor (entrar no rodízio puxava as órfãs), que fica revogada. O como (orquestradora, com o
advisor): a a1 continua (o envio nunca falha; o aviso aos Gerentes; a nova tentativa na reentrada e na sinalização,
que a E1 já faz com `ATRIBUIR_ORFA`), e **soma-se uma ação manual do Gerente**, no molde da `DelegarTriagem` (task 62):
1. **Ação:** `PUT /pre-analises/:id/correspondente` (`AtribuirPreAnalise`, `papeis = [GERENTE]`), com o `correspondenteId`
   escolhido; o destino é correspondente **ativo** (como a triagem; disponível não é exigido, porque é escolha do
   Gerente). Ordem da E-9: lê o `usuario` do destino (`FOR SHARE`) antes de travar a `pre_analise`; reconfere que ela
   continua **aberta e órfã**; se não, 409 `PRE_ANALISE_JA_ATRIBUIDA` (ou `PRE_ANALISE_ENCERRADA`). Destino inativo ou sem
   o papel (conferido na leitura depois da trava) → 409 `CORRESPONDENTE_INVALIDO`. Os três códigos entram no `erros` da
   rota e no mapa de mensagens do site. `dados` com a troca
   (E-12); aviso ao correspondente escolhido (E-10).
2. **Onde:** na ficha do cliente vista pelo Gerente (B16 do Gerente, `components/hub/gerente/Cliente.tsx` +
   `ClienteConectada.tsx`), um painel "Pré-análise sem correspondente" com o botão "Atribuir correspondente" (diálogo com
   a lista de correspondentes ativos, no molde do diálogo de delegar a triagem em `components/hub/gerente/Leads.tsx`). O
   aviso aos Gerentes já leva a essa ficha (alvo o cliente). A leitura da B16 ganha `preAnaliseOrfa: { id, correspondentes: [{ id, nome, disponivel }] } | null`
   (só os ativos com o papel, a régua da recusa; o diálogo mostra "indisponível" ao lado do nome: os documentos esperam);
   sinal de presença: sem a chave, sem painel. Muda o repositório, a interface `LeiturasDoHub.ts` **e** o `outputSchema` do
   usecase (senão o `z.object` descarta a chave).
3. **Aviso ao Gerente:** `SOLICITACAO_ADMINISTRATIVA`, `gerentesAtivos`, alvo o cliente, só quando a órfã nasce (ou a
   reavaliação a deixa órfã; E-11). Texto: "Pré-análise de <cliente> sem correspondente: atribua na ficha do cliente." O
   `detalhe` do tipo na G04 (`packages/site/lib/hub/alertas.ts:39-42`) passa a dizer as duas coisas. O aviso inclui o
   Gerente que fez a ação (desativar, trocar o papel, liberar a recusada): é ele quem atribui, e com um Gerente só o
   filtro do autor deixava o aviso sem ninguém (revisão rolante da E8). *Decidido por: orquestradora.*
   **Sem lista das órfãs nesta entrega** (1ª rodada da revisão da PR 2): a órfã só se descobre pelo aviso e pela ficha
   do cliente. As duas PRs entram juntas (a PR 1 grava a órfã sem avisar), e depois dos deploys uma conferência em
   produção (`pre_analise` aberta sem correspondente) fecha a janela entre eles. Um quadro das órfãs na visão geral do
   Gerente (D01) foi perguntado ao P.O.: **basta o aviso e a ficha do cliente** (Gabriel, pelo painel, 23/10). *Decidido
   por: `ts-consultor`; confirmado pelo P.O.*
4. As quatro portas do rodízio (disponibilidade, convite, reativação, papel) **não** puxam órfãs (`atribuirOrfas` da E1
   fica sem chamador: sai na E4, com os testes dele e o comentário do passo 4 de `reavaliarPreAnalise`).
5. **Trilha:** a ação audita `entidade: 'pre_analise'`, que entra em `CATEGORIAS_DA_TRILHA`; a A12 descreve a ação
   (`leituraDaAuditoria.ts`).

## Inventário (o ONDE) — `af569888`, grafo e `grep`

**Alcance ao documento** (lista §2: a regra está em TS e em SQL):

| Sítio | O que decide | Nesta frente |
|---|---|---|
| `documento/objects/AcessoAoDocumento.ts:142-153` (`doCorrespondente`), `:33` | sem negociação, o correspondente da negociação ativa | **muda**: também o da pré-análise aberta; motivo `PRE_ANALISE` |
| `documento/usecases/carregarNoAlcance.ts:84-119` (`contextoDoDocumento`) | monta o contexto | **muda**: recebe o repositório da pré-análise e preenche `correspondenteDaPreAnaliseId` |
| chamadores de `carregarNoAlcance` (posicional): `AbrirArquivoDoDocumento.ts:83`, `BaixarDocumento.ts:104`, `ConfirmarAnexo.ts:59,82`, `ListarEventos.ts:67`, `ObterDocumento.ts:61`, `AprovarDocumento.ts:56`, `DevolverDocumento.ts:55`, `CancelarPedidoDeDocumento.ts:78-83`; e de `contextoDoDocumento`: `HistoricoDosDocumentos.ts:111`, `ListarDocumentosDoCliente.ts:275` | herdam | **mudam só a injeção** (o repositório novo) |
| literais do contexto: `IniciarAnexo.ts:95`, `vagaPersonalizada.ts:44`, `ConcessoesDeAcessoAoDocumento.ts:51` | campo nulo por construção | **mudam só o campo** (nulo) |
| `HistoricoDosDocumentos.ts:98`, `ListarDocumentosDoCliente.ts:242` (gate `findNoEscopo`) | escopo de cliente | **fora**: o correspondente da pré-análise não ganha a tela do cliente |
| `hub/repositories/DrizzleLeiturasDoCorrespondente.ts:664-735` (`documentoEmRevisao`, C03) | SQL do alcance e `processo_id` | **muda**: `or exists (pre_analise aberta do cliente com ele)` |
| `documento/usecases/ListarParaRevisao.ts:37-60` + repositórios (`DrizzleNegociacaoRepository.ts:119-142`, `DrizzleDocumentoRepository.ts:54-70`) | a fila `GET /documentos/revisao` | **muda**: inclui os clientes das pré-análises abertas dele |
| `cliente/objects/EscopoDeClientes.ts`, `DrizzleClienteRepository.ts:112-158` (`ATRIBUIDOS`); `EscopoDeNegociacoes`, `financeiro/objects/alcance.ts:30`, `financiamento/usecases/carregarProcesso.ts:31`, busca global, carteira A03, fila de processos | cliente/negociação/processo | **fora**: a pré-análise não é processo nem negociação |

**Escritas que reavaliam o E-4:** `jornada/usecases/EnviarParaAnalise.ts:48-72` (cria/reavalia);
`documento/usecases/ConfirmarDocumentoDoOnboarding.ts` (documento novo aguardando; só com linha de pré-análise, E-4); `jornada/usecases/
revisarNaPreAprovacao.ts:37-77` (conferir e devolver do corretor, chamado por `ConferirDocumentoDaPreAprovacao.ts:48` e
`DevolverDocumentoDaPreAprovacao.ts:50`); `AprovarDocumento`, `DevolverDocumento` (E-8); `RecusarPreAprovacao.ts` e
`LiberarPreAprovacaoRecusada.ts` (no fecho de cada um, **não** em `decidirPreAprovacao.ts`, que os dois usam);
`conducao/usecases/SinalizarDocumentacaoAnexada.ts:120-165` e `financiamento/usecases/AbrirProcessoCaixa.ts:84-134`
(E-7); `identidade/usecases/AplicarDecisaoDaIdentidade.ts:199` (cria o documento de identidade aguardando; só com RG novo e linha de pré-análise, E-4; chamado por
rotina e webhook, sem usuário — a escolha extraída aceita). `CancelarNegociacao` fica **fora** (E-4: o estado fica atrás
do predicado até a próxima sinalização, como hoje).

**Escolha, carga, saída:** `equipe/usecases/EscolherCorrespondente.ts:49-95` (E-5), `equipe/repositories/
DrizzleProcessosDoCorrespondente.ts:26-43` (E-6); fora (telas de processos): `DrizzleLeiturasDoCorrespondente.ts:
743-761`, `DrizzleLeiturasDoHub.ts:1048`. `equipe/usecases/DesativarUsuario.ts:62-74`, `EditarPermissoes.ts:104` (E-11).

**Avisos e trilha:** `shared/notificacao/regras.ts:130-185` (`negociacaoAtivaDoCliente`, `documentoParaRevisar`),
`:201-228` (`documentoDevolvido`); `shared/auditoria/acoes.ts` (`enviar_para_analise` :114, `aprovar_documento` :337,
`devolver_documento` :338, `desativar_usuario` :280, `editar_permissoes` :270, `sinalizar_documentacao_anexada`);
`packages/site/lib/hub/leituraDaAuditoria.ts` (A12; a desativação passa a citar pré-análises);
`titular/repositories/DrizzleLeiturasDaCopia.ts:185-188`, `hub/repositories/DrizzleLeiturasDoTitular.ts:267`,
`titular/usecases/CorrigirDados.ts:111-114` (E-12).

**C01 e C03:** API `GET /hub/correspondente/visao-geral` (`hub/handlers/internal.ts:71`, `VisaoGeralCorrespondente.ts:47`,
`DrizzleLeiturasDoCorrespondente.ts:287-310`); site `components/hub/correspondente/conectadas/VisaoGeralConectada.tsx:
100-167`, `components/hub/correspondente/VisaoGeral.tsx:29,154-176` (+ story), `components/hub/correspondente/
conectadas/DocumentoConectada.tsx:23,91-111`, `lib/hub/notificacoes.ts:62-67`.

**Testes que fixam:** `AcessoAoDocumento.test.ts:42,157,184`, `Revisao.test.ts:114-159`, `Decisoes.corrida.test.ts`,
`DocumentoEmRevisao.test.ts:122-203`, `SinalizarDocumentacaoAnexada.test.ts:172-367`, `EscolherCorrespondente.test.ts`,
`DrizzleProcessosDoCorrespondente.test.ts:97`, `Leituras.test.ts:201-264`, `classify.test.ts:289`, os testes de
`DesativarUsuario`/`TriarLead` (molde da corrida com `usuario`).

## Critérios

**Dados e o predicado**
- **C-E1** · Migration `0077_pre_analise.sql` gerada pelo `drizzle-kit`, `CREATE TABLE` seco, FKs e índice único
  `ON "pre_analise"`, RLS; caso em `scripts/release/classify.test.ts` prova `auto`. · lista §11.
- **C-E2** · Agregado `PreAnalise` + repositório (com trava) + `Mock*`. `[lógica]` — entrada `preAnaliseAberta(fatos)`
  (em `pre-analise/`): (há documento aguardando × negociação ativa com correspondente × processo aberto × jornada
  `RECUSADA`) → aberta/encerrada; e `reavaliar(preAnalise, fatos, escolher)` → (abrir, reabrir com o mesmo, reabrir
  escolhendo, encerrar, nada), com `reaberturas`.

**Envio e reavaliação**
- **C-E3** · `EnviarParaAnalise`: na transição para `EM_ANALISE`, cria a pré-análise (ou reavalia a existente) na mesma
  transação, escolhendo pela função extraída (E-5); sem disponível, segue a E-3b, com **200 para o cliente**; `repetida`
  não mexe. **Teste pela rota**, com token de cliente e os middlewares de verdade (lista §1, "leitura que vira
  `publico`"). Corrida: dois envios simultâneos → uma pré-análise.
- **C-E4** · Cada escrita da lista "Escritas que reavaliam" chama a reavaliação; teste por escrita (o corretor confere
  tudo antes do correspondente → **continua aberta**, os documentos ainda aguardam; o correspondente decide o último →
  encerra; recusa → encerra; liberação com documento aguardando → reabre; sinalização e `POST /processos-caixa` →
  encerram; negociação ativa com correspondente → encerrada, sem duplo alcance; **depois de `CancelarNegociacao`, segue
  encerrada** até a próxima sinalização — caso que fixa o "como hoje" da E-4).

**Alcance (LGPD) e decisão**
- **C-E5** · `AcessoAoDocumento`: o correspondente da pré-análise aberta alcança os documentos do onboarding do
  cliente (motivo `PRE_ANALISE`); outro correspondente, pré-análise encerrada, documento com negociação, outro cliente →
  `FORA_DE_ESCOPO`. `[lógica]` — entrada `alcanca`/`doCorrespondente`. · lista §1, §7.
- **C-E6** · C03 (`documentoEmRevisao`) abre para o correspondente da pré-análise (processo nulo) e dá 404 nos casos do
  C-E5; um teste roda a regra em TS e em SQL nos mesmos casos e compara. · lista §2.
- **C-E7** · `ListarParaRevisao` inclui os documentos das pré-análises abertas dele.
- **C-E8** · Aprovar/devolver do correspondente com a jornada em `EM_ANALISE` decide a pré-aprovação e manda o aviso
  ao cliente como o caminho do corretor; fora de `EM_ANALISE`, só o documento. `[lógica]` — tabela (aprovar/devolver ×
  outros aguardando conferência ou não × identidade/renda/comprovante → desfecho: nenhum se fora de `EM_ANALISE` ou com
  outro documento ainda esperando o corretor; aprovar → `APROVADA` (jornada `CONTA_LIBERADA`); devolver renda ou
  comprovante → `PENDENTE` (`DOCUMENTOS_PENDENTES`); devolver a identidade → `IDENTIDADE_DEVOLVIDA` (`PODE_CONTINUAR`, a R4
  de `avaliarPreAprovacao`) — conferido pelo `ts-logico` em 22/10, 812 casos). **Corrida** (`Decisoes.corrida.
  test.ts`): corretor devolve e correspondente aprova o mesmo documento → uma vale, a outra recebe a recusa; jornada
  coerente.
- **C-E9** · Falha depois de gravar: a decisão não se desfaz se o aviso falhar; o site trata como hoje.

**Escolha, travas, saída**
- **C-E10** · A função extraída da escolha (E-5) é a mesma na sinalização e no envio; o `Handler` segue funcionando na
  rota dele.
- **C-E11** · `SinalizarDocumentacaoAnexada` reaproveita o correspondente da pré-análise (ativo e disponível); teste ao
  lado do `:269`.
- **C-E12** · Carga (E-6): 1 negociação + 2 pré-análises contra 2 negociações → a escolha cai no segundo. `[lógica]`.
- **C-E13** · Desativar ou tirar o papel deixa as pré-análises abertas dele sem correspondente; indisponível não.
- **C-E14** · **Ordem de travas (E-9):** corrida determinista no molde `TriarLead × DesativarUsuario` (uma transação de
  fora segura o `usuario`): o envio do cliente do correspondente que está sendo desativado não cai em 500 nem em
  deadlock.

- **C-E19** · E-3b: `AtribuirPreAnalise` — o Gerente atribui a órfã a um correspondente ativo (vira o dono; aviso a ele;
  `dados` com a troca); corretor e correspondente recebem 403; destino inativo ou sem o papel → recusa; pré-análise já
  atribuída ou encerrada → 409 (corrida: duas atribuições ao mesmo tempo, uma vale); não lê `usuario` depois de travar
  `pre_analise`. B16 do Gerente: o painel só com a chave presente; diálogo no padrão do Hub (`carregando`, recusa
  terminal relê e fecha, `textoGeralDaAcao`, `focoDeRetorno` — o painel some depois de atribuir). `[lógica]` — entrada:
  `AtribuirPreAnalise`.

**Avisos e trilha**
- **C-E15** · E-10: troca avisa o novo; `repetida` e reavaliação sem troca não avisam (teste: reenvio com o mesmo
  correspondente → um aviso só, o de reenvio); reenvio avisa o da pré-análise; devolvido sem negociação avisa o
  corretor da carteira. `regras.test.ts`. · lista §3.
- **C-E16** · E-12: os `dados` das ações levam a troca; `acoes.ts` aceita (teste do schema `strict`); a A12 descreve; a
  cópia do titular lista o correspondente da pré-análise; `CorrigirDados` avisa também ele.

**C01 e C03**
- **C-E17** · `GET /hub/correspondente/visao-geral` traz `preAnalises: [{ clienteId, cliente, abertaEm, aguardando,
  documentos: [{ id, tipo, situacao }] }]` só das abertas dele; isolamento.
- **C-E18** · C01: o painel aparece só com a chave; vazio "Nenhuma pré-análise com você."; cada documento é link para
  `/dwhub/documentos/<id>`; releitura de 30 s; 390 px sem rolagem lateral; story com `parameters.fidelity = { pen }`;
  régua `correspondente` sem reprovação nova. A C03 sem processo relê a visão geral antes de voltar (o documento
  decidido não aparece "aguardando" no primeiro quadro da C01). · lista §6, §8, §9.

**Matriz — "aprovar/devolver documento da pré-análise" (C03)**

| Momento | Comportamento |
|---|---|
| ao abrir | o documento é do cliente da pré-análise aberta de quem está logado; se ela encerrou entre a C01 e a C03, 404 (C-E6) |
| durante o envio | igual a hoje (`useAcao`, primário com `carregando`) |
| sucesso | igual a hoje; relê a visão geral e volta a `/dwhub` (C-E18) |
| recusa | 409 de transição (o corretor decidiu antes): relê e mostra o texto que já existe (C-E8) |
| falha depois de gravar | igual a hoje; não convida a repetir (C-E9) |
| sessão e rede | igual a hoje |
| quando a trava solta | igual a hoje |

**Matriz — "o cliente envia tudo" (app):** a tela não muda; a única célula diferente é "falha depois de gravar": a
escolha do correspondente nunca faz o envio falhar (C-E3, C-E14).

## Divisão e recursos

Uma PR (`feat/task-106-e-pre-analise`, base `main`), sem arquivo em comum com as #319–#322 em código (medido).
`design/dw-hub.pen` também está na #320 (C) e na #322 (A): esta PR entra **depois** das duas no pen, e o script dela nasce
sobre o pen que já tem o uhLJl e o CRECI. Migration `0077` (`auto`); enquanto o Actions estiver parado, o merge espera o
`manual.ts` do Gabriel com `EXPECT_MIGRATION=0077_pre_analise`. Recursos: schema `dw_aprova_106_e` (novo, migrado com
`scripts/migrar-no-schema.ts`), porta e2e **3230**. Sem flag, sem variável nova.

## Registro da pré-revisão (22/10, `ts-revisor` modo plano)

AJUSTAR (3 P1, 8 P2) → corrigido aqui: escolha fora do `Handler` (E-5, C-E3 pela rota); a pré-análise segue os
documentos, não o desfecho (E-4, C-E4); a reabertura que duplicava o alcance (E-4, cláusula da negociação ativa); ordem
de travas (E-9, C-E14); consumidores do contexto (tabela de alcance); auditoria e trilha (E-12, C-E16); avisos (E-10,
C-E15); C03 relê antes de voltar (C-E18); titular (E-12); dado velho (E-13). A órfã: E-3b — o consultor decidiu o rodízio; o P.O. trocou pela atribuição manual do Gerente (C-E19).

Volta pontual da pré-revisão (22/10): os 3 P1 fecham; ajustes aplicados — trilha e avisos das ações que reabrem
escolhendo (confirmar do onboarding, liberação; reavaliar antes do `auditar`); reconferência depois da trava e varredura
condicional das órfãs (E-9, E-3b, C-E19); um leitor e uma função de reavaliação só (plano E1); o estado gravado depois do
`CancelarNegociacao` (E-4, C-E4); `AplicarDecisaoDaIdentidade` na lista; redação da E-3b(4) e da E-13.
