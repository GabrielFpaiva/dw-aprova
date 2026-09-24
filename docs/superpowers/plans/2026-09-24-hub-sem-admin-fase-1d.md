# Hub sem admin · fase 1D Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o corretor sinaliza que a documentação obrigatória está anexada, e nesse ato o correspondente é atribuído e o processo na Caixa nasce. O corretor também registra o contrato assinado, como o correspondente; o processo ele abre só pela sinalização (decisão 1). A negociação deixa de nascer com correspondente, e o passo comercial deixa de levá-la ao financiamento: só a sinalização leva.

**Architecture:**
- **A ação nova mora em `conducao/`**, o módulo-folha da 1A: `SinalizarDocumentacaoAnexada`, na rota `POST /negociacoes/:id/documentacao-anexada`.
  - Ela confere a documentação (`documento`), escolhe o correspondente (`equipe/EscolherCorrespondente`) e abre o processo por `AbrirProcessoCaixa`.
  - `conducao` importa esses módulos, e nenhum deles importa `conducao`.
- **`AbrirProcessoCaixa` ganha uma entrada interna, `naSinalizacao`**, no molde de `AvancarEtapa.peloFinanciamento`.
  - O processo é gravado primeiro. Depois a negociação é travada e, só então, recebe o correspondente.
  - Assim a ordem de travas do financiamento (processo antes da negociação) continua valendo.
  - A abertura direta passa a exigir negociação com correspondente, e processo vivo deixa de nascer sem ninguém para trabalhá-lo.
- **O passo comercial (`AvancarEtapa.handle`) para de levar `INICIADA → FINANCIAMENTO_EM_ANDAMENTO`** e responde `FINANCIAMENTO_SO_PELA_SINALIZACAO` (409). Entrar no financiamento fica só com `peloFinanciamento`, que `AbrirProcessoCaixa` chama: pela sinalização e, para quem já tem correspondente, pela abertura direta. As duas abrem processo junto.
- `AvancarEtapa.peloFinanciamento` aceita o corretor. `AbrirProcessoCaixa` e `RegistrarContratoAssinado` passam a `[CORRETOR, CORRESPONDENTE]`.
- `IniciarNegociacao` para de sortear correspondente.
- Nasce o tipo de notificação `PROCESSO_ATRIBUIDO`, com migration. O documento anexado antes da sinalização passa a esperar sem avisar ninguém.

**Tech Stack:** Bun, Hono, Drizzle (drizzle-kit para migration), tsyringe-neo, zod 4, Postgres (schema próprio no Railway via `.env.test.local`), Next 16 no site (só o rótulo da auditoria).

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md`. As partes que valem aqui:
- Decisões 6 e 9.
- "O que isto substitui", linhas 1 e 2.
- "O que muda no domínio" → Documento (último item) e Financiamento.
- "Notificações".
- Fases → 1, lista 1A–1E.
- Testes.
- "Notas de implementação" e "Impacto no trabalho em andamento" (Cauet).

Leitura cruzada, e o que prevalece quando há conflito:
- `docs/superpowers/specs/2026-09-17-financiamento-caixa-design.md`, seções 1 ("O processo nasce por um usecase próprio", 🔶), 3 ("A assinatura é do lado comercial") e 5.
- `docs/fluxo-do-correspondente-2026-09-23.md`, itens 1, 2, 3, 10, 12, 13 e 20.

**Base de código:** `origin/integracao/2026-09-24` em `ba14262` (com a 1A, PR #68). Todos os nomes deste plano foram conferidos nessa base.
- **Pré-requisito: a 1B mergeada na integração.** A Task 9 mexe em `documentoParaRevisar` na forma que a 1B deixou (`correspondenteDaNegociacaoAtiva`) e reescreve dois testes que a 1B criou em `derivar.test.ts`. Os nomes da 1B foram conferidos em `feat/hub-sem-admin-fase-1b` (`9dc72cc`). A Task 0 confere que a 1B entrou.
- A 1C (A14 com o 409 com alcance) corre em paralelo. As duas se cruzam só em `shared/auditoria/acoes.ts` e `AuditoriaConectada.tsx`. No rebase, mantenha os dois lados.

## Global Constraints

- Domínio em português, infraestrutura em inglês. Texto ao usuário em português.
- Teste antes da implementação em entidade e usecase.
- Todo import de token de DI leva, na linha de cima, `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. Sem ele, o `biome check --write` troca o import por `import type` e a injeção quebra em runtime com `TypeInfo not known for "Object"`. Nos arquivos de `financiamento/` o comentário existente é `// biome-ignore lint/style/useImportType: token de DI em runtime`; mantenha o do arquivo.
- Rode `biome check --write` **só nos arquivos que a task tocou**. Depois de cada `--write`, rode `git diff | grep "^+import type {"` e confira que nenhum token de DI apareceu. Num caminho amplo ele reescreve `documento/usecases/ListarParaRevisao.ts` e quebra a injeção.
- Migration só por `drizzle-kit generate`; nunca editar SQL gerado à mão. **O número `0033` deste plano é ilustrativo:** a integração está em `0032_conducao_direta`, e a 1C pode chegar antes. O drizzle-kit dá o próximo número livre. Onde o plano diz `0033_processo_atribuido`, leia "a migration desta fase".
- Nenhum teste usa `.rejects`/`.resolves` (há um teste-guarda, `tests/sem-expect-assincrono.test.ts`). O erro esperado sai de `erroDe()` de `@test/support/erro`. Nos arquivos que já usam `tryCatchAsync`, siga com ele.
- Os testes rodam de dentro de `packages/api`, pela bateria: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtros> --sem-esperar`. Nunca `bun test` puro, nunca `bun run test` na raiz (o `.env` da raiz aponta para o banco remoto).
- **Nenhum `Papel.ADMIN_GERAL` novo.** O papel do Dono, quando precisar, sai de `conducao/papeis.ts` (`PAPEL_DO_DONO`). Esta fase não precisa dele.
- Commits em inglês, conventional, **sem** `Co-Authored-By`. Commite ao fim de cada task, como o passo manda.

## Decisões deste plano (revisar antes de executar)

1. **O processo nasce na sinalização, automaticamente.** O correspondente não abre na mão.
   - A spec desta mudança substitui o item 1 da entrevista ("O que isto substitui", linha 1). A spec de financiamento revisada decidiu o mesmo (seção 1, 🔶).
   - O motivo da abertura manual era não encher a fila com processo que ainda não é trabalho. Com o gatilho novo, a atribuição acontece exatamente quando os documentos chegaram, e esse motivo some.
   - `AbrirProcessoCaixa` continua exposto em `POST /processos-caixa` para o correspondente. Serve para reabrir depois de um `RECUSADO` e para a negociação que ganhou correspondente antes desta fase (decisão 6).
   - **O corretor abre sempre pela sinalização** (decidido na review interna de 24/09). Na rota direta ele recebe `USE_A_SINALIZACAO` (409): a abertura direta pularia a conferência da leva e o aviso ao correspondente. `papeis` continua `[CORRETOR, CORRESPONDENTE]` para ele receber o 409 que explica, e não um 403; a recusa é no `handle`. A entrada interna `naSinalizacao` não passa pelo `handle` e segue só do corretor.
   - O item 2 da entrevista marcava o gatilho como provisório. A spec o confirmou ("O que isto substitui", linha 2: "Confirmada. Pode virar código e migration").
2. **A ação é um usecase novo em `conducao`, e abre o processo pela entrada interna `AbrirProcessoCaixa.naSinalizacao`.**
   - Em `conducao`, porque a ação precisa de `documento`, `equipe`, `financiamento` e `negociacao`, e só a folha pode importar os quatro sem ciclo.
   - Pela entrada interna, porque a atribuição precisa gravar a negociação, e a negociação é sempre a **última** trava do financiamento (`AbrirProcessoCaixa.ts`, comentário antes do `findByIdTravada`).
   - Atribuir antes do `INSERT` do processo inverteria a ordem. A inversão fecha o ciclo com uma abertura concorrente (negociação travada esperando o índice único; `INSERT` pendente esperando a negociação). Então `naSinalizacao` recebe o correspondente escolhido e o grava **depois** da trava, dentro de `AbrirProcessoCaixa`.
   - Quem escolhe continua fora de `financiamento`: `EscolherCorrespondente` é chamado por `conducao`.
   - `naSinalizacao` não passa pelo `execute`: confere o papel na mão (só `CORRETOR`), e a auditoria dela conta na execução de quem chamou, como `peloFinanciamento`.
3. **Processo vivo exige negociação com correspondente** (`NEGOCIACAO_SEM_CORRESPONDENTE`, 409).
   - Toda fila e leitura do processo parte de `negociacao.correspondente_id` (`DrizzleLeiturasDoCorrespondente.ts`, `ListarProcessos`, `ObterProcesso`). Processo sem correspondente não aparece para ninguém.
   - Com o corretor em `AbrirProcessoCaixa`, sem esta guarda, o `POST /processos-caixa` dele abriria processo pulando a sinalização e a atribuição. Desde a review interna de 24/09 o corretor nem chega aqui pela rota (`USE_A_SINALIZACAO`, decisão 1); a guarda fica como segunda linha.
   - A guarda é cobrada como a etapa: antes do `INSERT` (pela mensagem) e depois da trava (pela verdade).
4. **A documentação obrigatória, nesta fase, é `RG_CPF` e `COMPROVANTE_RESIDENCIA`** (`EXIGIDOS_NA_SINALIZACAO` em `documento/enums/TipoDocumento.ts`). Decidido em 24/09, PR #70.
   - **É provisória até a task `86e3cunh8`.** A constante diz isso no próprio JSDoc (Task 5), para ninguém a tomar por lista definitiva.
   - É a parte da primeira leva que vale para todo cliente (`2026-09-16-documento-design.md`, "`TipoDocumento`"; `reuniao-correspondente-2026-09-22.md`, item 1).
   - Os contracheques dependem do tipo de renda. O tipo só existe na `jornada` do app (`jornada.tipo_renda`), e cliente cadastrado pelo Hub não tem. Cobrá-los agora travaria o informal, que não manda documento de renda nessa leva.
   - A task [`API · Documentos em duas levas`](https://app.clickup.com/t/86e3cunh8) troca a lista por `exigidosPara(leva, tipoRenda)`. O corretor não declara o tipo de renda na sinalização.
   - **"Anexado" é `AGUARDANDO_REVISAO` ou `APROVADO`.** `ENVIANDO` ainda não chegou; `DEVOLVIDO` e `ABANDONADO` não ocupam a vaga.
   - Conta o documento da própria negociação e o do onboarding (`negociacao_id` nulo), que é do mesmo cliente. Documento de negociação anterior do cliente não conta.
   - A resposta de falta é só o código (`DOCUMENTACAO_INCOMPLETA`); `toHttpResponse` não manda `details`. O que falta a tela já mostra na B09.
5. **Entre abrir a negociação e sinalizar, a negociação guarda `correspondente_id` nulo e nada mais.** Sem migration na negociação.
   - "Sinalizada" = existe processo vivo da negociação. A data é o `criado_em` do processo, e o autor está no evento `sinalizar_documentacao_anexada`.
   - Uma coluna `documentacao_anexada_em` repetiria esse fato em duas linhas, que divergiriam no primeiro processo encerrado.
   - A B08 já recebe `financiamento` (o processo vivo) em `NegociacaoDoCorretor`, e é por ele que a 1E decide mostrar o botão. Nenhuma leitura muda.
6. **Negociação que já tem correspondente mantém o dele.** É a negociação atribuída por `IniciarNegociacao` antes desta fase, ou pelo `RedistribuirProcessos` do admin. A sinalização não sorteia de novo e grava `atribuido: false`.
   - Sem migration de dados: essas negociações seguem como estão. O correspondente continua podendo abrir o processo delas na mão, como hoje, e o corretor pode sinalizar.
   - **Correspondente atribuído que ficou inativo ou indisponível é trocado** (decidido na review interna de 24/09). A sinalização confere o atribuído contra `findCorrespondentesDisponiveis`, o mesmo filtro de `EscolherCorrespondente` (correspondente, ativo, disponível). Fora dele, escolhe de novo por `EscolherCorrespondente` e grava `atribuido: true`; sem ninguém, `SEM_CORRESPONDENTE_DISPONIVEL` (409), nada muda e ninguém é avisado (decisão 7). A troca é gravada por `naSinalizacao` depois da trava, e só se a negociação travada ainda estiver com quem a sinalização mandou substituir: uma redistribuição que commitou no meio fica. As leituras acontecem antes do `INSERT` do processo, sem trava, e a ordem das travas não muda.
7. **Sem correspondente disponível, a sinalização recusa com 409 (`SEM_CORRESPONDENTE_DISPONIVEL`), nada muda e ninguém é avisado.** Decidido em 24/09, PR #70.
   - A transação cai inteira: a negociação continua sem correspondente, nenhum processo nasce, nenhum evento é gravado. Sem evento, nenhuma regra de `shared/notificacao/regras.ts` roda.
   - **Nenhum aviso novo:** nem aos administradores, nem ao Dono, nem tipo de notificação, nem migration. Os testes provam isso (Task 7, no Mock; Task 9, no Postgres, sem nenhuma linha em `notificacao`).
   - A API responde só o código, como toda rota (`toHttpResponse` devolve `{ error }`). O texto que o corretor lê é da tela, e fica fixado aqui para a 1E usar como está: **"Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o administrador."**
   - Hoje `IniciarNegociacao` engole esse erro e deixa a negociação "na fila de decisão do administrador". Essa fila não existe em leitura nenhuma.
   - Abrir processo sem correspondente cairia na decisão 3. O corretor tenta de novo quando houver alguém disponível.
8. **`IniciarNegociacao` deixa de atribuir.** Sai `EscolherCorrespondente` do construtor, sai `correspondenteId` da saída e de `dados` de `iniciar_negociacao`.
   - O site não lê esse campo (`grep correspondenteId packages/site` vazio).
   - Eventos antigos guardam o campo e ficam como estão: a gravação valida com `.strict()` só na escrita (`shared/auditoria/gravar.ts:100`).
9. **O `ADMIN_GERAL` sai de `AbrirProcessoCaixa`, `RegistrarContratoAssinado` e `AvancarEtapa.peloFinanciamento` já nesta fase.** A decisão 8 da 1A adia a varredura para a fase 2 porque "fazer na fase 1 seria mexer duas vezes nas mesmas linhas" (spec, Fases → 1). Aqui o motivo não se aplica:
   - a 1D reescreve essas três linhas de `papeis` de qualquer jeito, para pôr o corretor;
   - a spec dá a lista literal nova, `[CORRETOR, CORRESPONDENTE]` (Financiamento);
   - o site nunca chama `POST /processos-caixa` nem `/contrato-assinado` pelo admin (`grep` em `packages/site` só acha `/etapa` e `/envio`);
   - o Dono não opera (decisão 11).

   Deixar o admin custaria uma segunda edição na fase 2 e manteria um caminho de operação que a regra-mãe tirou.
   - **Fica com o admin até a fase 2:** as leituras (`ListarProcessos`, `ObterProcesso`, `carregarProcessoDoCliente`, que viram `DONO`), o próprio `AvancarEtapa` (usecase de cliente da varredura) e os três usecases de documento (1B, decisão 7).
10. **O documento que chega antes da sinalização espera, sem avisar ninguém.**
    - Até aqui, `documentoParaRevisar` mandava aos administradores o documento sem correspondente. A 1B manteve isso "até a 1D", e a spec diz que a 1D fecha o buraco (Domínio → Documento).
    - Com a sinalização, a leva inteira chega ao correspondente num aviso só (`PROCESSO_ATRIBUIDO`).
    - Avisar o admin a cada anexo o chamaria a revisar o que a decisão 3 tirou dele.
    - Correspondente **inativo** continua passando aos administradores, como hoje.
    - O admin ainda **pode** revisar pela `ListarParaRevisao` (escopo `TODAS`) até a fase 2. Ver o ponto em aberto 4.
11. **Tipo novo de notificação `PROCESSO_ATRIBUIDO`**, "processo novo atribuído ao correspondente". É o alerta que o mapa de wireframes acrescentou em 23/09 (`dw-hub-wireframe-map.md`, seção 11) e o único interruptor que sobrevive na C06 (entrevista, item 15).
    - É valor do enum `tipo_notificacao`: é a migration desta fase.
    - Entra em `TIPOS_COM_PREFERENCIA` sozinho, pelo filtro de `shared/notificacao/enums.ts`. A G04 e a C06 ganham o interruptor na 1E.
    - O aviso abre o processo (`alvo` `processo_caixa`), onde o correspondente trabalha, como o aviso de cancelamento da 1A.
12. **As leituras e os indicadores do correspondente não mudam de código. Muda o que eles contam.**
    - A fila e a visão geral (`visaoGeralDoCorrespondente`, `DrizzleLeiturasDoCorrespondente.ts:118-138`) e a carga da C06 (`disponibilidade`, `:405-410`) partem de `processo_caixa` vivo. Como processo e atribuição passam a nascer juntos, elas mostram exatamente o que foi atribuído.
    - A carga da distribuição (`DrizzleProcessosDoCorrespondente.contarAbertosPorCorrespondente`) conta negociação ativa atribuída. Passa a contar um conjunto menor, porque negociação recém-aberta não tem mais correspondente.
    - A carteira do correspondente (`CarteiraDeClientes`, recorte por `correspondente_id`) deixa de mostrar o cliente entre abrir a negociação e sinalizar.
    - Nada disso pede mudança: a spec de financiamento, seção 5 e o aviso da seção 4, manda não mexer em `EscolherCorrespondente` nem em `DrizzleProcessosDoCorrespondente`. Esta fase só corrige o comentário de `EscolherCorrespondente`, que nomeia o chamador errado.
13. **`RegistrarContratoAssinado` muda só de papéis.**
    - Continua em `financiamento`, dependendo do processo, e exigindo o processo em `CONTRATO_EMITIDO` (`TRANSICOES`: `CONTRATO_EMITIDO → CONTRATO_ASSINADO`).
    - `CONTRATO_EMITIDO` é, hoje, o "Caixa liberou" que a decisão 9 chama de `CONFORME`.
    - Trocar a pré-condição por `CONFORME`, tirar `CONTRATO_ASSINADO` das etapas do processo e decidir se o usecase vira de `negociacao` é da task `86e3de9g5` (ver "Sobreposição com `86e3de9g5`").
14. **O passo comercial deixa de levar a negociação ao financiamento** (`FINANCIAMENTO_SO_PELA_SINALIZACAO`, 409). Decidido em 24/09, PR #70.
    - Hoje `AvancarEtapa.handle` (rota `PATCH /negociacoes/:id/etapa`) leva `INICIADA → FINANCIAMENTO_EM_ANDAMENTO` sem processo e sem correspondente. Essa negociação some de toda fila do correspondente (decisão 3) e pula a sinalização.
    - Entrar no financiamento passa a ser só pela entrada interna `AvancarEtapa.peloFinanciamento`. Quem a chama é `AbrirProcessoCaixa`: pela sinalização (`naSinalizacao`) e pela abertura direta de negociação que já tem correspondente (decisão 6). As duas abrem processo junto.
    - A guarda vale para quem chama a rota: corretor e administrador geral (o `AvancarEtapa` só perde o admin na fase 2, decisão 9). Fica depois da carga no alcance, então fora da carteira continua 404.
    - O resto do passo comercial não muda: a entrega (`CONTRATO_ASSINADO → IMOVEL_ENTREGUE`) segue pela rota, e `FINANCIAMENTO_EM_ANDAMENTO → CONTRATO_ASSINADO` segue recusado pela guarda que já existe.
    - A sinalização continua aceitando `FINANCIAMENTO_EM_ANDAMENTO` sem processo vivo (Task 7, "em financiamento sem processo"). É a negociação que o passo comercial levou até lá antes desta fase, e a que ficou sem processo depois de um `RECUSADO`.
    - No site, só a A06 do administrador chama a rota. Numa negociação em `INICIADA` o botão "Avançar etapa" passa a receber 409, sem mensagem na tela. A mudança de tela é da 1E (Task 1, Step 6; "Fora do escopo").
    - O texto que a 1E mostra: **"O financiamento começa quando o corretor sinaliza a documentação anexada."**

## Sobreposição com `86e3de9g5` (API · Conformidade e inconformidade)

A task está no Backlog (`docs/sprint-atual.md`, "O que a entrevista de 23/09 colocou no Backlog"). O ClickUp recusou a leitura (`Team not authorized`). O conteúdo abaixo sai dos documentos que a citam:
- `docs/sprint-atual.md:43`;
- `docs/fluxo-do-correspondente-2026-09-23.md`, "Board — aplicado em 23/09";
- `2026-09-17-financiamento-caixa-design.md:118, 259, 339, 391`;
- `2026-09-23-regras-operacionais-design.md:197`.

| Assunto | Fica na 1D | Fica na `86e3de9g5` |
|---|---|---|
| Quem registra o contrato | `RegistrarContratoAssinado.papeis` = `[CORRETOR, CORRESPONDENTE]`; `peloFinanciamento` aceita o corretor | — |
| Onde mora `RegistrarContratoAssinado` e se ele depende do processo | nada muda: segue em `financiamento/usecases/`, com `ProcessoCaixaRepository` | a escolha entre `negociacao` e `financiamento`, e tirar a dependência do processo (financiamento-caixa, seção 3, 🔴) |
| Pré-condição do contrato | o processo em `CONTRATO_EMITIDO`, como hoje | `CONFORME`; `CONTRATO_ASSINADO` sai de `EtapaProcesso` (entrevista, item 20) |
| `TipoRetorno`, `ETAPA_DO_RETORNO`, `SITUACAO_NO_APP`, `APROVADO`/`CONTRATO_EMITIDO`/`RECUSADO` | nada | tudo, com a migration de enum e as linhas antigas de `retorno_caixa` |
| Campo "exige ação do corretor" no `RegistrarRetorno` (financiamento-caixa, 3.2) | nada | tudo |
| Contador de concluídos da C06 (`CONTRATO_EMITIDO`) e o desvio de `RECUSADO` na linha do tempo (entrevista, item 21) | nada | tudo |
| Ordem de travas | a sinalização respeita a regra vigente (decisão 2) | se `RegistrarContratoAssinado` deixar de travar o processo, revisar o comentário de `AbrirProcessoCaixa` que cita a ordem |
| Etapa terminal de cancelamento | nada (a 1A já criou `DESISTENCIA`) | a spec de financiamento fala em `CANCELADO`; alinhar o nome com a `DESISTENCIA` que já está no banco |

Consequência para quem pegar a `86e3de9g5`: os testes que esta fase escreve para o corretor registrar o contrato (Task 3) avançam o processo por `APROVACAO` e `CONTRATO_EMITIDO`. Eles serão reescritos junto com os tipos de retorno.

## File Structure

**Criados**

| Arquivo | Responsabilidade |
|---|---|
| `packages/api/src/documento/objects/DocumentacaoAnexada.ts` | `documentacaoQueFalta` |
| `packages/api/src/documento/objects/DocumentacaoAnexada.test.ts` | o que conta como anexado |
| `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.ts` | a ação do corretor |
| `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.test.ts` | regras (Mock) |
| `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts` | duas sinalizações; sinalizar × cancelar; sem correspondente, ninguém é avisado (Postgres) |
| `packages/api/src/negociacao/handlers/Negociacao.http.test.ts` | o passo comercial para o financiamento é 409; a entrega continua |
| `packages/api/src/shared/db/drizzle/migrations/0033_processo_atribuido.sql` (+ snapshot, journal) | gerada: `PROCESSO_ATRIBUIDO` |

**Modificados**

| Arquivo | O quê |
|---|---|
| `packages/api/src/negociacao/usecases/AvancarEtapa.ts` | o passo comercial não leva ao financiamento (`FINANCIAMENTO_SO_PELA_SINALIZACAO`); `peloFinanciamento` aceita `CORRETOR` e `CORRESPONDENTE` |
| `packages/api/src/negociacao/errors/index.ts` | `FINANCIAMENTO_SO_PELA_SINALIZACAO` |
| `packages/api/src/negociacao/handlers/internal.ts` | `FINANCIAMENTO_SO_PELA_SINALIZACAO: 409` |
| `packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts` | a recusa do passo comercial; os testes que chegavam ao financiamento por ele passam por `levarAoFinanciamento`; o corretor pelo financiamento; o admin recusado |
| `packages/api/src/financiamento/usecases/RegistrarContratoAssinado.ts` | `papeis` |
| `packages/api/src/financiamento/usecases/AbrirProcessoCaixa.ts` | `papeis`, `NEGOCIACAO_SEM_CORRESPONDENTE`, `naSinalizacao` |
| `packages/api/src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts` | o contrato pelo corretor; outro corretor não registra |
| `packages/api/src/financiamento/usecases/FinanciamentoUsecases.test.ts` | a abertura pelo corretor e pela sinalização |
| `packages/api/src/financiamento/handlers/Financiamento.http.test.ts` | papéis literais; 403/404/409 da abertura |
| `packages/api/src/financiamento/handlers/internal.ts` | `NEGOCIACAO_SEM_CORRESPONDENTE: 409` |
| `packages/api/src/financiamento/errors/index.ts` | `NEGOCIACAO_SEM_CORRESPONDENTE` |
| `packages/api/src/documento/enums/TipoDocumento.ts` | `EXIGIDOS_NA_SINALIZACAO` |
| `packages/api/src/documento/objects/index.ts` | exporta `DocumentacaoAnexada` |
| `packages/api/src/negociacao/usecases/IniciarNegociacao.ts` | não atribui mais |
| `packages/api/src/negociacao/usecases/IniciarNegociacao.test.ts` | nasce sem correspondente |
| `packages/api/src/negociacao/registry.ts` | comentário (sem `EscolherCorrespondente`) |
| `packages/api/src/conducao/errors/index.ts` | três códigos |
| `packages/api/src/conducao/usecases/index.ts`, `packages/api/src/conducao/registry.ts` | o usecase novo |
| `packages/api/src/conducao/handlers/internal.ts` | a rota |
| `packages/api/src/conducao/handlers/Conducao.http.test.ts` | a rota e os erros |
| `packages/api/src/shared/auditoria/acoes.ts` | `sinalizar_documentacao_anexada`; `iniciar_negociacao` sem `correspondenteId` |
| `packages/api/src/shared/db/drizzle/schema/notificacao.ts` | `PROCESSO_ATRIBUIDO` |
| `packages/api/src/shared/notificacao/regras.ts` | `processoAtribuido`; `documentoParaRevisar` espera a sinalização |
| `packages/api/src/shared/notificacao/derivar.test.ts` | as duas regras |
| `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts` | 10 → 11 tipos com preferência |
| `packages/api/src/equipe/usecases/EscolherCorrespondente.ts` | comentários (quem chama agora) |
| `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx` | rótulo da ação nova |

---

### Task 0: Worktree, schema de teste e pré-requisito

**Files:** nenhum arquivo versionado.

- [ ] **Step 1: Criar a worktree a partir da integração**

```bash
git -C C:/Users/detup/Desktop/dw-aprova fetch -q origin
git -C C:/Users/detup/Desktop/dw-aprova worktree add C:/Users/detup/Desktop/dw-aprova-fase-1d -b feat/hub-sem-admin-fase-1d origin/integracao/2026-09-24
cd C:/Users/detup/Desktop/dw-aprova-fase-1d && bun install
```

- [ ] **Step 2: Conferir que a 1B entrou**

```bash
grep -n "correspondenteDaNegociacaoAtiva\|documentoDevolvido" C:/Users/detup/Desktop/dw-aprova-fase-1d/packages/api/src/shared/notificacao/regras.ts
```

Expected: as duas funções aparecem. Se não aparecerem, **pare**: a 1B ainda não está na integração, e a Task 9 foi escrita sobre ela.

- [ ] **Step 3: Schema próprio para esta branch**

Copie `packages/api/.env.test.local` de outra worktree para `C:/Users/detup/Desktop/dw-aprova-fase-1d/packages/api/.env.test.local` e troque **só** o `search_path` por `dw_aprova_fase_1d`. Duas baterias no mesmo schema truncam uma à outra. Depois, de dentro de `packages/api`:

```bash
bun --env-file=.env.test.local scripts/migrar-no-schema.ts < /dev/null
```

Expected: termina com `schema "dw_aprova_fase_1d" em dia`.

- [ ] **Step 4: Linha de base**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao src/financiamento src/conducao src/solicitacao src/documento/objects src/shared/notificacao src/notificacao tests/casos-limite-do-wireframe.test.ts --sem-esperar
```

Expected: tudo OK. Se algo falhar aqui, pare e reporte: não é desta branch.

---

### Task 1: O passo comercial não leva mais ao financiamento

Decisão 14. Hoje a rota comercial (`PATCH /negociacoes/:id/etapa`, `AvancarEtapa.handle`) leva `INICIADA → FINANCIAMENTO_EM_ANDAMENTO` sem processo e sem correspondente. Daqui em diante, entrar no financiamento é só pela entrada interna `peloFinanciamento`, que `AbrirProcessoCaixa` chama: pela sinalização "documentação anexada" (`naSinalizacao`, Task 4) e pela abertura direta de quem já tem correspondente. A rota comercial recusa com `FINANCIAMENTO_SO_PELA_SINALIZACAO` (409). A entrega (`CONTRATO_ASSINADO → IMOVEL_ENTREGUE`) continua sendo o passo comercial, e `FINANCIAMENTO_EM_ANDAMENTO → CONTRATO_ASSINADO` continua recusado pela guarda que já existe (`TRANSICAO_DE_NEGOCIACAO_INVALIDA`).

**Os testes que hoje chegam ao financiamento pelo passo comercial.** Conferido em `origin/integracao/2026-09-24` (`grep -rn "AvancarEtapa" src tests` e `grep -rn "negociacoes/.*etapa" src tests`):
- **Mudam (todos em `src/negociacao/usecases/NegociacaoUsecases.test.ts`, que chamam `avancar()` a partir de `INICIADA`):**
  - `'avança para o financiamento sem mexer na unidade'`;
  - `'deixa o evento de auditoria com a etapa de onde saiu e para onde foi'`;
  - `'o contrato assinado pelo financiamento reserva a unidade, e a entrega vende'`;
  - `'a entrega grava o fim do acesso do corretor com o prazo salvo na G05'`;
  - `'não avança depois de entregue'`;
  - `'a rota comercial não assina o contrato nem aceitando um campo de origem'`.

  Eles passam a chegar ao financiamento por `levarAoFinanciamento()`, a entrada interna com o correspondente da negociação. Os três testes que a Task 2 acrescenta a esse arquivo já nascem com o mesmo auxiliar.
- **Não mudam, porque não passam pelo passo comercial:**
  - `tests/support/conducao.ts` (`avancarAte`) e `src/solicitacao/usecases/SolicitacaoUsecases.test.ts` (`avancarNegociacao`) avançam direto na entidade;
  - `tests/casos-limite-do-wireframe.test.ts` semeia a etapa na tabela (`criarNegociacao({ etapa })`);
  - `src/financiamento/usecases/FinanciamentoUsecases.test.ts` e `AbrirProcessoCaixa.corrida.test.ts` chegam lá por `AbrirProcessoCaixa`, isto é, por `peloFinanciamento`;
  - os testes de `src/hub` gravam o evento `avancar_etapa` direto em `evento_auditoria`;
  - nenhum teste HTTP chama `PATCH /negociacoes/:id/etapa` hoje. Esta task cria o primeiro.

**Files:**
- Modify: `packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts`
- Create: `packages/api/src/negociacao/handlers/Negociacao.http.test.ts`
- Modify: `packages/api/src/negociacao/errors/index.ts`
- Modify: `packages/api/src/negociacao/usecases/AvancarEtapa.ts`
- Modify: `packages/api/src/negociacao/handlers/internal.ts`

- [ ] **Step 1: Os testes do usecase**

Em `packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts`, logo depois de

```ts
	const avancar = (ctx = corretor) =>
		new AvancarEtapa(negociacoes, unidades).execute({ id: negociacaoId }, ctx)
```

acrescentar:

```ts

	/**
	 * Fase 1D: o financiamento começa pela sinalização "documentação anexada", que abre o processo e
	 * chama `peloFinanciamento`. Aqui, a entrada interna direto, pelo correspondente da negociação.
	 */
	const levarAoFinanciamento = () =>
		new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			correspondente,
		)
```

Trocar o teste inteiro

```ts
	it('avança para o financiamento sem mexer na unidade', async () => {
		const { etapa } = await avancar()

		expect(etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})
```

por

```ts
	/** Decisão 14 do plano da 1D: só a sinalização "documentação anexada" leva ao financiamento. */
	it('a rota comercial não leva ao financiamento, nem pelo corretor nem pelo administrador, e nada muda', async () => {
		const admin = { usuario: { id: OUTRO_CORRETOR, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

		for (const ctx of [corretor, admin]) {
			const erro = await erroDe(avancar(ctx))
			expect(erro.code).toBe('FINANCIAMENTO_SO_PELA_SINALIZACAO')
		}

		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		expect(await eventosDe('avancar_etapa')).toHaveLength(0)
	})

	it('pelo financiamento, avança para o financiamento sem mexer na unidade', async () => {
		const { etapa } = await levarAoFinanciamento()

		expect(etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})
```

Trocar as duas primeiras linhas do teste

```ts
	it('deixa o evento de auditoria com a etapa de onde saiu e para onde foi', async () => {
		await avancar()
```

(o resto do teste fica como está) por

```ts
	it('pelo financiamento, deixa o evento de auditoria com a etapa de onde saiu e para onde foi', async () => {
		await levarAoFinanciamento()
```

Trocar o teste inteiro

```ts
	it('o contrato assinado pelo financiamento reserva a unidade, e a entrega vende', async () => {
		await avancar()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.RESERVADA)

		await avancar()
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.VENDIDA)
	})
```

por

```ts
	it('o contrato assinado pelo financiamento reserva a unidade, e a entrega vende', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.RESERVADA)

		// A entrega continua sendo o passo comercial.
		await avancar()
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.VENDIDA)
	})
```

Trocar as quatro primeiras linhas do teste

```ts
	it('a entrega grava o fim do acesso do corretor com o prazo salvo na G05', async () => {
		await db.insert(regraOperacional).values({ acessoAposFimDias: 15 })
		await avancar()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
```

(o resto do teste fica como está) por

```ts
	it('a entrega grava o fim do acesso do corretor com o prazo salvo na G05', async () => {
		await db.insert(regraOperacional).values({ acessoAposFimDias: 15 })
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
```

Trocar o teste inteiro

```ts
	it('não avança depois de entregue', async () => {
		await avancar()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		await avancar()

		const { error } = await tryCatchAsync(() => avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})
```

por

```ts
	it('não avança depois de entregue', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		await avancar()

		const { error } = await tryCatchAsync(() => avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})
```

Trocar as duas primeiras linhas do teste

```ts
	it('a rota comercial não assina o contrato nem aceitando um campo de origem', async () => {
		await avancar()
```

(o resto do teste fica como está) por

```ts
	it('a rota comercial não assina o contrato nem aceitando um campo de origem', async () => {
		await levarAoFinanciamento()
```

Depois das trocas, `grep -n "await avancar()" src/negociacao/usecases/NegociacaoUsecases.test.ts` só acha as linhas da entrega (depois de `CONTRATO_ASSINADO`) e a de `'não avança depois de entregue'`; nenhuma parte de `INICIADA`.

- [ ] **Step 2: O teste HTTP**

`packages/api/src/negociacao/handlers/Negociacao.http.test.ts`:

```ts
import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { EtapaNegociacao } from '@negociacao/enums'
import { AvancarEtapa } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import { correspondente, corretor, prepararFinanciamento } from '@test/support/financiamento'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { INSTANCE_REGISTRY } from '../registry'
import { rotasInternas } from './index'

// Handlers e Router reais; só a identidade já autenticada vem do teste.
describe('negociacao · HTTP', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	let app: Hono<HonoEnv>
	let usuario: AuthenticatedUser
	beforeEach(async () => {
		env = await prepararFinanciamento('mock')
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		for (const entry of INSTANCE_REGISTRY.mock)
			container.registerInstance(entry.token as any, env.bed.resolve(entry.token))
		app = new Hono<HonoEnv>()
		usuario = corretor.usuario
		app.use('*', async (c, next) => {
			c.set('usuario', usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})
	afterEach(async () => {
		await env.bed.destroy()
		registerAll(container, INSTANCE_REGISTRY.mock)
		container.clearInstances()
	})
	const avancar = async () => {
		const response = await app.request(`/negociacoes/${env.n.id.value}/etapa`, {
			method: 'PATCH',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({}),
		})
		return { status: response.status, body: await response.json() }
	}

	/** Decisão 14 do plano da 1D: o financiamento começa pela sinalização, não pelo passo comercial. */
	it('o passo comercial para o financiamento é 409 com código próprio; a entrega continua', async () => {
		usuario = { ...corretor.usuario, id: crypto.randomUUID() }
		expect((await avancar()).status).toBe(404)

		usuario = corretor.usuario
		expect(await avancar()).toEqual({ status: 409, body: { error: 'FINANCIAMENTO_SO_PELA_SINALIZACAO' } })

		const pelaEntradaInterna = env.bed.resolve<AvancarEtapa>(AvancarEtapa)
		await pelaEntradaInterna.peloFinanciamento(
			env.n.id.value,
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			correspondente,
		)
		await pelaEntradaInterna.peloFinanciamento(env.n.id.value, EtapaNegociacao.CONTRATO_ASSINADO, correspondente)

		expect(await avancar()).toEqual({ status: 200, body: { etapa: 'IMOVEL_ENTREGUE' } })
	})
})
```

(`prepararFinanciamento('mock')` deixa a negociação em `INICIADA`, com `OUTRO_CORRETOR` de correspondente — o `correspondente` do suporte — e a unidade `EM_NEGOCIACAO` no `MockUnidadeRepository`, que o contrato reserva e a entrega vende.)

- [ ] **Step 3: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/usecases/NegociacaoUsecases.test.ts src/negociacao/handlers --sem-esperar`
Expected: FALHOU:
- `'a rota comercial não leva ao financiamento...'` sai com "a promessa resolveu, e o teste esperava que ela rejeitasse" (o passo comercial ainda avança);
- o teste HTTP recebe `200` com `{ etapa: 'FINANCIAMENTO_EM_ANDAMENTO' }` em vez do 409.

Os testes reescritos com `levarAoFinanciamento()` já passam: o correspondente sempre pôde usar `peloFinanciamento`.

- [ ] **Step 4: O código de erro, a guarda e a rota**

Em `packages/api/src/negociacao/errors/index.ts`, acrescentar ao fim do union `ApplicationErrors` (depois de `| 'ETAPA_NAO_ADMITE_TROCA'`):

```ts
	/**
	 * Fase 1D: o passo comercial não leva `INICIADA → FINANCIAMENTO_EM_ANDAMENTO`. Quem leva é a
	 * sinalização "documentação anexada" (`conducao/usecases/SinalizarDocumentacaoAnexada`), que
	 * atribui o correspondente e abre o processo na Caixa. Sem ela, a negociação chegaria ao
	 * financiamento sem processo e sem ninguém para trabalhá-lo.
	 */
	| 'FINANCIAMENTO_SO_PELA_SINALIZACAO'
```

Em `packages/api/src/negociacao/usecases/AvancarEtapa.ts`, trocar

```ts
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, id, usuario, transaction, true)

			if (!destino && negociacao.etapa === EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO) {
```

por

```ts
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, id, usuario, transaction, true)

			/**
			 * O passo comercial não entra no financiamento (decisão 14 do plano da 1D). Entrar é a
			 * sinalização "documentação anexada", que chega por `peloFinanciamento`, com `destino`.
			 * Depois da carga no alcance de propósito: fora da carteira continua 404, e não 409.
			 */
			if (!destino && negociacao.etapa === EtapaNegociacao.INICIADA) {
				throw new BaseError<ApplicationErrors>('FINANCIAMENTO_SO_PELA_SINALIZACAO', {
					etapa: negociacao.etapa,
				})
			}
			if (!destino && negociacao.etapa === EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO) {
```

e trocar o comentário da classe

```ts
/**
 * O passo comercial da tela 31 do Hub, e o efeito dele no estoque.
 *
 * Não produz `CANCELADA`: cancelar é `CancelarNegociacao` (`conducao`), com motivo, com o prazo
 * de acesso da G05 e com o encerramento do processo na Caixa.
 */
```

por

```ts
/**
 * O passo comercial da tela 31 do Hub, e o efeito dele no estoque.
 *
 * Desde a fase 1D, o único passo comercial é a entrega (`CONTRATO_ASSINADO → IMOVEL_ENTREGUE`).
 * Entrar no financiamento é da sinalização "documentação anexada" e sair dele é do contrato
 * registrado; os dois chegam pela entrada interna `peloFinanciamento`, que só `AbrirProcessoCaixa`
 * e `RegistrarContratoAssinado` chamam.
 *
 * Não produz `CANCELADA`: cancelar é `CancelarNegociacao` (`conducao`), com motivo, com o prazo
 * de acesso da G05 e com o encerramento do processo na Caixa.
 */
```

A primeira linha do comentário continua a mesma: é a âncora da Task 2.

Em `packages/api/src/negociacao/handlers/internal.ts`, na rota `rota.patch('/negociacoes/:id/etapa', AvancarEtapa, {`, depois de `TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,`:

```ts
			FINANCIAMENTO_SO_PELA_SINALIZACAO: 409,
```

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao src/financiamento src/conducao src/solicitacao tests/casos-limite-do-wireframe.test.ts --sem-esperar
bun run tsc
```

Expected: OK. `src/financiamento`, `src/conducao`, `src/solicitacao` e os casos-limite entram na bateria para provar a lista de "não mudam" acima: nenhum deles chega ao financiamento pelo passo comercial.

- [ ] **Step 6: O site (conferência, sem código)**

```bash
grep -rn "negociacoes/\${.*}/etapa" C:/Users/detup/Desktop/dw-aprova-fase-1d/packages/site --include=*.tsx --include=*.ts
```

Expected: uma linha só, `components/hub/admin/conectadas/NegociacaoConectada.tsx`, a `avancar()` da A06 (o botão "Avançar etapa" do administrador em `components/hub/admin/Negociacao.tsx`). Conferido na base:
- Numa negociação em `INICIADA`, o botão passa a receber 409 `FINANCIAMENTO_SO_PELA_SINALIZACAO`. A `avancar()` não trata erro: o `chamarApi` lança `ErroDaApi`, a promessa rejeita sem mensagem na tela e a leitura não recarrega. Nada é gravado.
- Na B08 do corretor, o "Atualizar etapa" da navbar (`components/hub/corretor/conectadas/NegociacaoConectada.tsx`) não tem `aoClicar`: não chama a API hoje, e não muda.
- Esconder ou explicar o botão da A06 é da 1E ("Fora do escopo"). Esta task não mexe no site.

- [ ] **Step 7: Commit**

```bash
bun x biome check --write src/negociacao/usecases/AvancarEtapa.ts src/negociacao/usecases/NegociacaoUsecases.test.ts src/negociacao/errors/index.ts src/negociacao/handlers/internal.ts src/negociacao/handlers/Negociacao.http.test.ts
git add src/negociacao/usecases/AvancarEtapa.ts src/negociacao/usecases/NegociacaoUsecases.test.ts src/negociacao/errors/index.ts src/negociacao/handlers/internal.ts src/negociacao/handlers/Negociacao.http.test.ts
git commit -m "feat(negociacao): stop the commercial step from starting the financing"
```

(Conferir no diff que os dois `biome-ignore` de `AvancarEtapa.ts` continuam em cima dos imports de token.)

---

### Task 2: `AvancarEtapa.peloFinanciamento` aceita o corretor

Hoje a entrada interna recusa quem não é correspondente ou admin (o `if` de papéis em `peloFinanciamento`). Com o corretor em `AbrirProcessoCaixa` e `RegistrarContratoAssinado`, os dois dariam `NAO_AUTORIZADO` (spec, Financiamento). O admin sai junto (decisão 9). Os testes chegam ao financiamento por `levarAoFinanciamento()`, o auxiliar da Task 1.

**Files:**
- Modify: `packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts`
- Modify: `packages/api/src/negociacao/usecases/AvancarEtapa.ts`

- [ ] **Step 1: Os testes**

Em `packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts`, inserir imediatamente antes da linha `	it('não avança depois de entregue', async () => {`:

```ts
	/** Fase 1D: o corretor abre o processo e registra o contrato, então avança pelo financiamento. */
	it('pelo financiamento, o corretor da carteira leva ao contrato e reserva a unidade', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			corretor,
		)

		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.RESERVADA)
	})

	it('pelo financiamento, o corretor de outra carteira não alcança a negociação', async () => {
		await levarAoFinanciamento()

		const erro = await erroDe(
			new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
				negociacaoId,
				EtapaNegociacao.CONTRATO_ASSINADO,
				outroCorretor,
			),
		)

		expect(erro.code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	/** Decisão 9 do plano da 1D: o administrador geral não opera o financiamento. */
	it('pelo financiamento, o administrador geral não avança mais', async () => {
		await levarAoFinanciamento()
		const admin = { usuario: { id: OUTRO_CORRETOR, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

		const erro = await erroDe(
			new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
				negociacaoId,
				EtapaNegociacao.CONTRATO_ASSINADO,
				admin,
			),
		)

		expect(erro.code).toBe('NAO_AUTORIZADO')
		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})

```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/usecases/NegociacaoUsecases.test.ts --sem-esperar`
Expected: FALHOU. O primeiro teste recebe `NAO_AUTORIZADO`, o segundo também (em vez de `NEGOCIACAO_NAO_ENCONTRADA`), e o terceiro sai com "a promessa resolveu".

- [ ] **Step 3: A guarda**

Em `packages/api/src/negociacao/usecases/AvancarEtapa.ts`, trocar o bloco

```ts
	/** Entrada interna: o financiamento é a fonte do contrato; não é campo aceito no HTTP. */
	async peloFinanciamento(
		id: string,
		destino: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO | EtapaNegociacao.CONTRATO_ASSINADO,
		ctx: ExecutionContext,
	): Promise<this['output']> {
		if (!ctx.usuario) throw new BaseError('NAO_AUTENTICADO')
		if (![Papel.CORRESPONDENTE, Papel.ADMIN_GERAL].includes(ctx.usuario.papel))
			throw new BaseError('NAO_AUTORIZADO')
		return this.avancar(id, ctx, destino)
	}
```

por

```ts
	/**
	 * Entrada interna: o financiamento é a fonte do contrato; não é campo aceito no HTTP.
	 *
	 * Quem chega aqui são `AbrirProcessoCaixa` e `RegistrarContratoAssinado`, e os papéis são os
	 * deles: corretor e correspondente (decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`). O
	 * administrador geral saiu na fase 1D, junto com os dois usecases. O alcance continua sendo o de
	 * `carregarNegociacaoNoAlcance`: o corretor só avança a própria carteira.
	 */
	async peloFinanciamento(
		id: string,
		destino: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO | EtapaNegociacao.CONTRATO_ASSINADO,
		ctx: ExecutionContext,
	): Promise<this['output']> {
		if (!ctx.usuario) throw new BaseError('NAO_AUTENTICADO')
		if (!QUEM_AVANCA_PELO_FINANCIAMENTO.includes(ctx.usuario.papel)) throw new BaseError('NAO_AUTORIZADO')
		return this.avancar(id, ctx, destino)
	}
```

e acrescentar, logo antes do comentário `/**` que abre a classe (`O passo comercial da tela 31 do Hub`):

```ts
/** Os papéis de `AbrirProcessoCaixa` e `RegistrarContratoAssinado`, os dois que chamam `peloFinanciamento`. */
const QUEM_AVANCA_PELO_FINANCIAMENTO: readonly Papel[] = [Papel.CORRETOR, Papel.CORRESPONDENTE]

```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/usecases/NegociacaoUsecases.test.ts src/financiamento --sem-esperar
bun run tsc
```

Expected: `NegociacaoUsecases.test.ts` OK. Em `src/financiamento`, `AbrirProcessoCaixa.corrida.test.ts` › "assinar o contrato reserva a unidade pela regra comercial" **falha** com `NAO_AUTORIZADO`: ele usa `admin`, e a Task 3 o troca pelo corretor. O resto passa. `tsc` sem erro.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/negociacao/usecases/AvancarEtapa.ts src/negociacao/usecases/NegociacaoUsecases.test.ts
git add src/negociacao/usecases/AvancarEtapa.ts src/negociacao/usecases/NegociacaoUsecases.test.ts
git commit -m "feat(negociacao): let the broker advance the negotiation through the financing entry"
```

---

### Task 3: O corretor registra o contrato assinado

**Files:**
- Modify: `packages/api/src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts`
- Modify: `packages/api/src/financiamento/handlers/Financiamento.http.test.ts`
- Modify: `packages/api/src/financiamento/usecases/RegistrarContratoAssinado.ts`

- [ ] **Step 1: Os testes**

Em `packages/api/src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts`:

Trocar a linha

```ts
import { admin, correspondente, prepararFinanciamento, valores } from '@test/support/financiamento'
```

por

```ts
import { correspondente, corretor, prepararFinanciamento, valores } from '@test/support/financiamento'
```

Trocar

```ts
	it('assinar o contrato reserva a unidade pela regra comercial', async () => {
		const id = await analisar()
		await retorno(id, 'APROVACAO')
		await retorno(id, 'CONTRATO_EMITIDO')
		await env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, admin)
```

por

```ts
	/** Decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`: quem registra é o corretor, na carteira dele. */
	it('o corretor assina o contrato e reserva a unidade pela regra comercial', async () => {
		const id = await analisar()
		await retorno(id, 'APROVACAO')
		await retorno(id, 'CONTRATO_EMITIDO')
		await env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, corretor)
```

Inserir imediatamente antes da linha `	it('falha ao reservar reverte processo e negociação', async () => {`:

```ts
	it('o corretor de outra carteira não registra o contrato', async () => {
		const id = await analisar()
		await retorno(id, 'APROVACAO')
		await retorno(id, 'CONTRATO_EMITIDO')
		const estranho = { usuario: { ...corretor.usuario, id: crypto.randomUUID() } }

		const erro = await erroDe(
			env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, estranho),
		)

		expect(erro.message).toContain('PROCESSO_NAO_ENCONTRADO')
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONTRATO_EMITIDO)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})
```

Em `packages/api/src/financiamento/handlers/Financiamento.http.test.ts`, na tabela `permitidos`, trocar

```ts
			RegistrarContratoAssinado: [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL],
```

por

```ts
			RegistrarContratoAssinado: [Papel.CORRETOR, Papel.CORRESPONDENTE],
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts src/financiamento/handlers --sem-esperar`
Expected: FALHOU. "o corretor assina o contrato" recebe `NAO_AUTORIZADO`, e o teste de papéis literais acusa `[CORRESPONDENTE, ADMIN_GERAL]`.

- [ ] **Step 3: Os papéis**

Em `packages/api/src/financiamento/usecases/RegistrarContratoAssinado.ts`, trocar

```ts
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
```

por

```ts
	/**
	 * Corretor e correspondente (decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`); o
	 * administrador geral saiu na fase 1D. A pré-condição é a Caixa ter liberado: hoje o processo em
	 * `CONTRATO_EMITIDO`. Trocar por `CONFORME` e decidir se este usecase sai de `financiamento` é da
	 * task `86e3de9g5`.
	 */
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE] as const
```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/financiamento --sem-esperar
bun run tsc
```

Expected: OK.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/financiamento/usecases/RegistrarContratoAssinado.ts src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts src/financiamento/handlers/Financiamento.http.test.ts
git add src/financiamento/usecases/RegistrarContratoAssinado.ts src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts src/financiamento/handlers/Financiamento.http.test.ts
git commit -m "feat(financiamento): let the broker record the signed contract"
```

---

### Task 4: `AbrirProcessoCaixa` aceita o corretor e ganha a entrada da sinalização

**Files:**
- Modify: `packages/api/src/financiamento/usecases/FinanciamentoUsecases.test.ts`
- Modify: `packages/api/src/financiamento/handlers/Financiamento.http.test.ts`
- Modify: `packages/api/src/financiamento/usecases/AbrirProcessoCaixa.ts`
- Modify: `packages/api/src/financiamento/errors/index.ts`
- Modify: `packages/api/src/financiamento/handlers/internal.ts`

- [ ] **Step 1: Testes do usecase (Mock)**

Em `packages/api/src/financiamento/usecases/FinanciamentoUsecases.test.ts`, acrescentar aos imports:

```ts
import type { ExecutionContext } from '@shared/types/ExecutionContext'
```

e inserir imediatamente antes da última linha do arquivo (o `})` que fecha `describe('financiamento · usecases'`):

```ts
	describe('abrir pelo corretor e pela sinalização (fase 1D)', () => {
		const abrirComo = (negociacaoId: string, ctx: ExecutionContext) =>
			new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
				{ negociacaoId },
				ctx,
			)
		const naSinalizacao = (negociacaoId: string, correspondenteId: string, ctx: ExecutionContext) =>
			new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).naSinalizacao(
				negociacaoId,
				correspondenteId,
				ctx,
			)
		/** A negociação como `IniciarNegociacao` a deixa desde a 1D: sem correspondente. */
		const semCorrespondente = async () => {
			const semDono = Negociacao.criar({
				clienteId: id(),
				unidadeId: id(),
				interesseId: id(),
				corretorId: corretor.usuario.id,
				correspondenteId: null,
			})
			await ns.save(semDono)
			return semDono.id.value
		}

		it('o corretor da carteira abre quando a negociação já tem correspondente', async () => {
			const { id: processoId } = await abrirComo(n.id.value, corretor)

			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.DOCUMENTOS_RECEBIDOS)
			expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		})

		it('sem correspondente na negociação, a abertura direta recusa e nada nasce', async () => {
			const semDono = await semCorrespondente()

			expect((await erroDe(abrirComo(semDono, corretor))).message).toContain('NEGOCIACAO_SEM_CORRESPONDENTE')
			expect(await ps.findVivoDaNegociacao(semDono)).toBeNull()
			expect((await ns.findById(semDono))?.etapa).toBe(EtapaNegociacao.INICIADA)
		})

		it('pela sinalização, atribui o correspondente e avança a negociação', async () => {
			const semDono = await semCorrespondente()

			const { id: processoId } = await naSinalizacao(semDono, dono.usuario.id, corretor)

			const negociacao = await ns.findById(semDono)
			expect(negociacao?.correspondenteId?.value).toBe(dono.usuario.id)
			expect(negociacao?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
			expect((await ps.findVivoDaNegociacao(semDono))?.id.value).toBe(processoId)
			expect((await eventosDe('abrir_processo_caixa'))[0]).toMatchObject({ entidadeId: processoId })
		})

		it('pela sinalização, quem já tem correspondente fica com ele', async () => {
			await naSinalizacao(n.id.value, id(), corretor)

			expect((await ns.findById(n.id.value))?.correspondenteId?.value).toBe(dono.usuario.id)
		})

		it('a entrada da sinalização é só do corretor, e o administrador geral não abre mais', async () => {
			const semDono = await semCorrespondente()
			expect((await erroDe(naSinalizacao(semDono, dono.usuario.id, dono))).message).toContain('NAO_AUTORIZADO')

			const admin = { usuario: { id: id(), email: 'a@dw.com', papel: Papel.ADMIN_GERAL } }
			expect((await erroDe(abrirComo(n.id.value, admin))).message).toContain('NAO_AUTORIZADO')
		})

		it('o corretor de outra carteira não abre', async () => {
			const estranho = { usuario: { ...corretor.usuario, id: id() } }

			expect((await erroDe(abrirComo(n.id.value, estranho))).message).toContain('NEGOCIACAO_NAO_ENCONTRADA')
		})
	})
```

- [ ] **Step 2: Testes HTTP**

Em `packages/api/src/financiamento/handlers/Financiamento.http.test.ts`:

Acrescentar aos imports:

```ts
import { Negociacao } from '@negociacao/entities'
```

Trocar

```ts
		usuario = corretor.usuario
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(403)
		usuario = correspondente.usuario
		const id = await abrir()
```

por

```ts
		usuario = admin.usuario
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(403)
		usuario = { ...corretor.usuario, id: crypto.randomUUID() }
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(404)
		usuario = correspondente.usuario
		const id = await abrir()
```

Inserir imediatamente antes da linha `	it('todos os usecases internos exigem os papéis literais da spec', async () => {`:

```ts
	it('o corretor abre com correspondente na negociação; sem ele, 409', async () => {
		const semDono = Negociacao.criar({
			clienteId: crypto.randomUUID(),
			unidadeId: crypto.randomUUID(),
			interesseId: crypto.randomUUID(),
			corretorId: corretor.usuario.id,
			correspondenteId: null,
		})
		await env.ns.save(semDono)
		usuario = corretor.usuario

		expect(await chamar('/processos-caixa', { negociacaoId: semDono.id.value })).toEqual({
			status: 409,
			body: { error: 'NEGOCIACAO_SEM_CORRESPONDENTE' },
		})
		expect((await chamar('/processos-caixa', { negociacaoId: env.n.id.value })).status).toBe(201)
	})

```

Na tabela `permitidos`, trocar

```ts
			AbrirProcessoCaixa: [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL],
```

por

```ts
			AbrirProcessoCaixa: [Papel.CORRETOR, Papel.CORRESPONDENTE],
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/financiamento/usecases/FinanciamentoUsecases.test.ts src/financiamento/handlers --sem-esperar`
Expected: FALHOU:
- o corretor recebe `NAO_AUTORIZADO`;
- `naSinalizacao` "is not a function";
- a negociação sem correspondente abre, em vez de 409;
- o teste de papéis acusa a lista antiga.

- [ ] **Step 4: O código de erro**

Em `packages/api/src/financiamento/errors/index.ts`, acrescentar ao fim do union `ApplicationErrors`:

```ts
	/**
	 * Processo vivo sem correspondente não aparece em fila nenhuma: toda leitura dele parte de
	 * `negociacao.correspondente_id`. Quem atribui é a sinalização "documentação anexada" (fase 1D).
	 */
	| 'NEGOCIACAO_SEM_CORRESPONDENTE'
```

Em `packages/api/src/financiamento/handlers/internal.ts`, em `ERROS_FINANCIAMENTO`, depois de `NEGOCIACAO_ENCERRADA: 409,`:

```ts
	NEGOCIACAO_SEM_CORRESPONDENTE: 409,
```

- [ ] **Step 5: O usecase**

`packages/api/src/financiamento/usecases/AbrirProcessoCaixa.ts` passa a ser:

```ts
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { AvancarEtapa } from '@negociacao/usecases'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases/AvancarEtapa'
import { Papel } from '@shared/auth'
import type { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ProcessoCaixa } from '../entities'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { IdOutput } from './schemas'

/** Cobrada duas vezes: antes do `INSERT`, pela mensagem, e depois da trava, pela verdade. */
function exigirEtapaQueAbreProcesso(estaAtiva: boolean, etapa: EtapaNegociacao): void {
	if (!estaAtiva) throw new BaseError('NEGOCIACAO_ENCERRADA', { etapa })
	if (etapa !== EtapaNegociacao.INICIADA && etapa !== EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { etapa })
}

/**
 * Processo vivo exige quem o trabalhe. Sem correspondente na negociação, só a sinalização
 * "documentação anexada" abre, porque é ela que traz o correspondente escolhido. Cobrada como a
 * etapa: antes do `INSERT` e depois da trava.
 */
function exigirCorrespondente(atual: Id | null, escolhido: string | null): void {
	if (!atual && !escolhido) throw new BaseError('NEGOCIACAO_SEM_CORRESPONDENTE')
}

const Input = z.object({ negociacaoId: z.uuid() })
const Output = IdOutput

/**
 * O processo nasce. Corretor e correspondente abrem (decisão 9 da spec
 * `2026-09-23-hub-sem-admin-design.md`); o administrador geral saiu na fase 1D.
 *
 * O caminho comum é a sinalização do corretor (`conducao/usecases/SinalizarDocumentacaoAnexada`),
 * pela entrada `naSinalizacao`. A rota `POST /processos-caixa` fica para reabrir depois de um
 * `RECUSADO` e para a negociação que ganhou correspondente antes da fase 1D.
 */
@injectable()
export class AbrirProcessoCaixa extends Handler<typeof Input, typeof Output> {
	readonly name = 'abrir_processo_caixa'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly avancarEtapa: AvancarEtapa,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.abrir(input.negociacaoId, ctx, null)
	}

	/**
	 * Entrada interna da sinalização "documentação anexada"; não é campo aceito no HTTP, senão o
	 * corretor escolheria o próprio correspondente.
	 *
	 * Recebe o correspondente já escolhido e o grava na negociação **depois** da trava dela — a
	 * atribuição é uma escrita na negociação, e a negociação é a última trava do financiamento.
	 * Negociação que já tem correspondente fica com ele.
	 *
	 * Não passa pelo `execute`: o papel é conferido aqui, como em `AvancarEtapa.peloFinanciamento`,
	 * e a auditoria conta na execução de quem chamou, pelo `ctx` repassado.
	 */
	async naSinalizacao(
		negociacaoId: string,
		correspondenteId: string,
		ctx: ExecutionContext,
	): Promise<this['output']> {
		if (!ctx.usuario) throw new BaseError('NAO_AUTENTICADO')
		if (ctx.usuario.papel !== Papel.CORRETOR) throw new BaseError('NAO_AUTORIZADO')
		return this.abrir(negociacaoId, ctx, correspondenteId)
	}

	private async abrir(
		negociacaoId: string,
		ctx: ExecutionContext,
		correspondenteEscolhido: string | null,
	): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const contexto = { ...ctx, tx }
			const n = await carregarNegociacaoNoAlcance(this.negociacoes, negociacaoId, ctx.usuario!, tx)
			exigirEtapaQueAbreProcesso(n.estaAtiva, n.etapa)
			exigirCorrespondente(n.correspondenteId, correspondenteEscolhido)
			const p = ProcessoCaixa.criar({ negociacaoId: n.id.value, abertoPor: ctx.usuario!.id })
			await this.processos.salvar(p, tx)
			/**
			 * A leitura de cima responde o 404 e o alcance com a mensagem certa, mas é `SELECT`
			 * cru: entre ela e este ponto um cancelamento pode ter commitado, soltado a unidade e
			 * escrito `CANCELADA`. Sem a trava, o avanço abaixo regravaria
			 * `FINANCIAMENTO_EM_ANDAMENTO` por cima — negociação viva, apartamento livre.
			 *
			 * A trava vem depois do `INSERT` de propósito. `RegistrarContratoAssinado` e
			 * `CancelarNegociacao` travam o processo antes da negociação; travar na ordem inversa aqui
			 * fecharia o ciclo de deadlock. Negociação é sempre a última trava do financiamento — e é
			 * por isso que a atribuição da sinalização acontece aqui embaixo, e não antes do `INSERT`.
			 */
			const travada = await this.negociacoes.findByIdTravada(n.id.value, tx)
			if (!travada) throw new BaseError('NEGOCIACAO_NAO_ENCONTRADA')
			exigirEtapaQueAbreProcesso(travada.estaAtiva, travada.etapa)
			exigirCorrespondente(travada.correspondenteId, correspondenteEscolhido)
			if (!travada.correspondenteId && correspondenteEscolhido) {
				travada.atribuirCorrespondente(correspondenteEscolhido)
				await this.negociacoes.save(travada, tx)
			}
			// O avanço relê a negociação travada, já com o correspondente gravado acima.
			if (travada.etapa === EtapaNegociacao.INICIADA)
				await this.avancarEtapa.peloFinanciamento(
					n.id.value,
					EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
					contexto,
				)
			// O `avancar_etapa` da negociação, quando houver, é gravado pelo `AvancarEtapa`, na mesma transação.
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId: n.clienteId.value,
				dados: { etapa: p.etapa },
			})
			return { id: p.id.value }
		})
	}
}
```

- [ ] **Step 6: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/financiamento src/conducao/usecases/CancelarNegociacao.corrida.test.ts --sem-esperar
bun run tsc
```

Expected: OK. As corridas de `AbrirProcessoCaixa` e de `CancelarNegociacao` abrem como o correspondente de uma negociação com correspondente, e não mudam.

- [ ] **Step 7: Commit**

```bash
bun x biome check --write src/financiamento/usecases/AbrirProcessoCaixa.ts src/financiamento/usecases/FinanciamentoUsecases.test.ts src/financiamento/handlers/Financiamento.http.test.ts src/financiamento/handlers/internal.ts src/financiamento/errors/index.ts
git add src/financiamento/usecases/AbrirProcessoCaixa.ts src/financiamento/usecases/FinanciamentoUsecases.test.ts src/financiamento/handlers/Financiamento.http.test.ts src/financiamento/handlers/internal.ts src/financiamento/errors/index.ts
git commit -m "feat(financiamento): let the broker open the Caixa process and assign the correspondent at the lock"
```

---

### Task 5: O que conta como documentação anexada

**Files:**
- Create: `packages/api/src/documento/objects/DocumentacaoAnexada.test.ts`
- Create: `packages/api/src/documento/objects/DocumentacaoAnexada.ts`
- Modify: `packages/api/src/documento/objects/index.ts`
- Modify: `packages/api/src/documento/enums/TipoDocumento.ts`

- [ ] **Step 1: O teste**

`packages/api/src/documento/objects/DocumentacaoAnexada.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { documentacaoQueFalta } from './DocumentacaoAnexada'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRA_NEGOCIACAO = '5c8e2a41-7d3b-4f69-8a10-2e6d9b4c1f73'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'

type Situacao = 'ENVIANDO' | 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO'

function documento(tipo: TipoDocumento, negociacaoId: string | null, situacao: Situacao = 'AGUARDANDO_REVISAO') {
	const d = Documento.criar({
		clienteId: CLIENTE,
		negociacaoId,
		tipo,
		origem: negociacaoId ? OrigemDocumento.WHATSAPP : OrigemDocumento.APP,
		nomeArquivo: 'arquivo.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: negociacaoId ? CORRETOR : null,
		tentativa: 1,
	})
	if (situacao === 'ENVIANDO') return d
	d.confirmarEnvio()
	if (situacao === 'APROVADO') d.aprovar(CORRESPONDENTE)
	if (situacao === 'DEVOLVIDO') d.devolver(CORRESPONDENTE, 'ilegível')
	return d
}

describe('documentacaoQueFalta', () => {
	it('sem nenhum documento, faltam identidade e comprovante de residência', () => {
		expect(documentacaoQueFalta([], NEGOCIACAO)).toEqual([
			TipoDocumento.RG_CPF,
			TipoDocumento.COMPROVANTE_RESIDENCIA,
		])
	})

	it('os dois em revisão, ou já aprovados, completam a leva', () => {
		expect(
			documentacaoQueFalta(
				[
					documento(TipoDocumento.RG_CPF, NEGOCIACAO),
					documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO, 'APROVADO'),
				],
				NEGOCIACAO,
			),
		).toEqual([])
	})

	it('o documento do onboarding conta: é do mesmo cliente', () => {
		expect(
			documentacaoQueFalta(
				[documento(TipoDocumento.RG_CPF, null), documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO)],
				NEGOCIACAO,
			),
		).toEqual([])
	})

	/** `ENVIANDO` ainda não chegou; `DEVOLVIDO` não ocupa a vaga — é o que `estaVivo` já diz para o checklist. */
	it('upload não confirmado e documento devolvido não contam', () => {
		expect(
			documentacaoQueFalta(
				[
					documento(TipoDocumento.RG_CPF, NEGOCIACAO, 'ENVIANDO'),
					documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO, 'DEVOLVIDO'),
				],
				NEGOCIACAO,
			),
		).toEqual([TipoDocumento.RG_CPF, TipoDocumento.COMPROVANTE_RESIDENCIA])
	})

	it('documento de outra negociação do cliente não conta', () => {
		expect(
			documentacaoQueFalta(
				[
					documento(TipoDocumento.RG_CPF, OUTRA_NEGOCIACAO),
					documento(TipoDocumento.COMPROVANTE_RESIDENCIA, NEGOCIACAO),
				],
				NEGOCIACAO,
			),
		).toEqual([TipoDocumento.RG_CPF])
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/objects/DocumentacaoAnexada.test.ts --sem-esperar`
Expected: FALHOU — `Cannot find module './DocumentacaoAnexada'`.

- [ ] **Step 3: A lista e a função**

Em `packages/api/src/documento/enums/TipoDocumento.ts`, acrescentar depois do bloco de `EXIGIDOS_NO_PROCESSO`:

```ts
/**
 * O que a sinalização "documentação anexada" confere antes de atribuir o correspondente e abrir o
 * processo (fase 1D da spec `2026-09-23-hub-sem-admin-design.md`, decisão 6).
 *
 * **Provisória até a task `86e3cunh8`** (documentos em duas levas), que troca esta lista por uma
 * função da leva e do tipo de renda. Mínimo decidido em 24/09 (PR #70).
 *
 * É a parte da primeira leva que vale para todo cliente: identidade e comprovante de residência.
 * Os contracheques dependem do tipo de renda, que só a `jornada` do app guarda; cobrá-los aqui
 * travaria o informal e o cliente cadastrado pelo Hub.
 */
export const EXIGIDOS_NA_SINALIZACAO: readonly TipoDocumento[] = [
	TipoDocumento.RG_CPF,
	TipoDocumento.COMPROVANTE_RESIDENCIA,
]
```

`packages/api/src/documento/objects/DocumentacaoAnexada.ts`:

```ts
import type { Documento } from '@documento/entities'
import { EXIGIDOS_NA_SINALIZACAO, SituacaoDocumento, type TipoDocumento } from '@documento/enums'

/**
 * "Anexado" é o arquivo que chegou e ninguém recusou. `ENVIANDO` ainda não chegou; `DEVOLVIDO` e
 * `ABANDONADO` não ocupam a vaga do tipo.
 */
const CHEGOU: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])

/**
 * Os tipos obrigatórios que ainda faltam para a sinalização "documentação anexada".
 *
 * Contam os documentos da própria negociação e os do onboarding (`negociacaoId` nulo), que são
 * do mesmo cliente e chegaram antes de existir negociação. Documento de negociação anterior do
 * cliente não conta: a leva é desta venda.
 *
 * Recebe os documentos do cliente, e não um repositório, pelo mesmo motivo de `montarChecklist`:
 * a regra é leitura pura, e o teste não precisa de banco.
 */
export function documentacaoQueFalta(documentos: readonly Documento[], negociacaoId: string): TipoDocumento[] {
	const anexados = new Set(
		documentos
			.filter(
				d =>
					CHEGOU.has(d.situacao) && (d.negociacaoId === null || d.negociacaoId.value === negociacaoId),
			)
			.map(d => d.tipo),
	)
	return EXIGIDOS_NA_SINALIZACAO.filter(tipo => !anexados.has(tipo))
}
```

`packages/api/src/documento/objects/index.ts` passa a ser:

```ts
export * from './AcessoAoDocumento'
export * from './Checklist'
export * from './DocumentacaoAnexada'
```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/objects --sem-esperar
bun run tsc
```

Expected: OK.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/documento/objects src/documento/enums/TipoDocumento.ts
git add src/documento/objects src/documento/enums/TipoDocumento.ts
git commit -m "feat(documento): define the documentation the broker must attach before handing over"
```

---

### Task 6: A negociação nasce sem correspondente

**Files:**
- Modify: `packages/api/src/negociacao/usecases/IniciarNegociacao.test.ts`
- Modify: `packages/api/src/negociacao/usecases/IniciarNegociacao.ts`
- Modify: `packages/api/src/negociacao/registry.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`

- [ ] **Step 1: Os testes**

Em `packages/api/src/negociacao/usecases/IniciarNegociacao.test.ts`:

Apagar as três linhas de import

```ts
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
```

Apagar as declarações `	let usuarios: MockUsuarioRepository` e `	let processos: MockProcessosDoCorrespondente`. Apagar, no `beforeEach`, as linhas `		usuarios = new MockUsuarioRepository()` e `		processos = new MockProcessosDoCorrespondente()`, e o bloco inteiro `		await usuarios.save(Usuario.restore({ ... }))` que fecha o `beforeEach`.

Trocar

```ts
	const usecase = () =>
		new IniciarNegociacao(negociacoes, interesses, unidades, new EscolherCorrespondente(usuarios, processos))
```

por

```ts
	const usecase = () => new IniciarNegociacao(negociacoes, interesses, unidades)
```

Trocar os dois testes

```ts
	it('atribui o correspondente disponível', async () => {
```

(até o `})` que o fecha) e

```ts
	it('deixa o evento de auditoria com a unidade e o correspondente atribuído', async () => {
```

(até o `})` que o fecha) por

```ts
	/**
	 * Fase 1D: o correspondente entra quando o corretor sinaliza a documentação anexada
	 * (`conducao/usecases/SinalizarDocumentacaoAnexada`), não quando a negociação abre.
	 */
	it('nasce sem correspondente', async () => {
		const interesseId = await cenario()

		const saida = await usecase().execute({ interesseId }, corretor)

		expect(saida).toEqual({ id: saida.id })
		expect((await negociacoes.findById(saida.id))?.correspondenteId).toBeNull()
	})

	it('deixa o evento de auditoria com a unidade, e não sorteia correspondente', async () => {
		const interesseId = await cenario()

		const { id } = await usecase().execute({ interesseId }, corretor)

		const [evento] = await eventosDe('iniciar_negociacao')
		expect(evento).toMatchObject({ entidade: 'negociacao', entidadeId: id })
		expect(evento?.dados).toEqual({ unidadeId })
		expect(await eventosDe('escolher_correspondente')).toHaveLength(0)
	})
```

Apagar o teste inteiro `	it('sem correspondente disponível, a negociação nasce sem dono', async () => {` com o comentário `/** A venda não para porque a equipe interna está incompleta: vai para a fila do admin. */` acima dele.

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/usecases/IniciarNegociacao.test.ts --sem-esperar`
Expected: FALHOU — `undefined is not an object (evaluating 'this.escolherCorrespondente.execute')` em todos os testes que iniciam negociação.

- [ ] **Step 3: O usecase**

`packages/api/src/negociacao/usecases/IniciarNegociacao.ts` passa a ser:

```ts
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import { carregarNoAlcance } from '@interesse/usecases'
import { Negociacao } from '@negociacao/entities'
import type { ApplicationErrors } from '@negociacao/errors'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarNegociacaoInputSchema = z.object({ interesseId: z.uuid() })
export const IniciarNegociacaoOutputSchema = z.object({ id: z.string() })

/**
 * O momento em que o imóvel sai do estoque.
 *
 * Tudo numa transação: mover a unidade, criar a negociação, converter o interesse de origem e
 * encerrar os concorrentes. Se qualquer passo falhar, a unidade não pode ficar bloqueada por uma
 * venda que não existe.
 *
 * **A negociação nasce sem correspondente** (fase 1D da spec `2026-09-23-hub-sem-admin-design.md`,
 * decisão 6). Entre abrir a negociação e os documentos chegarem passam dias, e isso não é trabalho
 * do correspondente ainda: quem o atribui, junto com o processo na Caixa, é a sinalização
 * "documentação anexada" do corretor (`conducao/usecases/SinalizarDocumentacaoAnexada`).
 */
@injectable()
export class IniciarNegociacao extends Handler<
	typeof IniciarNegociacaoInputSchema,
	typeof IniciarNegociacaoOutputSchema
> {
	readonly name = 'iniciar_negociacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = IniciarNegociacaoInputSchema
	readonly outputSchema = IniciarNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly interesses: InteresseRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(this.interesses, input.interesseId, usuario, transaction)

			/**
			 * Iniciar antes de o cliente escolher tiraria a unidade do estoque por um interesse
			 * que ninguém confirmou — e a fila do corretor esvaziaria sozinha.
			 */
			if (interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
				throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ESTA_PRONTO', {
					estado: interesse.estado,
				})
			}

			const unidade = await this.unidades.findById(interesse.unidadeId.value, transaction)
			if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: interesse.unidadeId.value,
				})
			}

			await moverUnidade(
				this.unidades,
				unidade,
				u => u.entrarEmNegociacao(),
				{ usuarioId: usuario.id, motivo: 'negociação iniciada' },
				transaction,
			)

			const negociacao = Negociacao.criar({
				clienteId: interesse.clienteId.value,
				unidadeId: interesse.unidadeId.value,
				// Dono do interesse, não de quem chama: para o ADMIN_GERAL (escopo TODOS) os dois divergem, e é o corretor da carteira quem precisa continuar vendo a negociação.
				corretorId: interesse.corretorId?.value ?? usuario.id,
				interesseId: interesse.id.value,
				correspondenteId: null,
			})

			/**
			 * As consultas acima não decidem corrida: dois corretores leem "disponível" antes
			 * de qualquer um gravar. Quem arbitra são os índices únicos parciais, e a derrota
			 * de cada um tem a sua própria resposta de negócio — não um 500.
			 */
			try {
				await this.negociacoes.save(negociacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('UNIDADE_JA_EM_NEGOCIACAO')
				}
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('CLIENTE_JA_NEGOCIA')
				}
				throw erro
			}

			interesse.converter()
			await this.interesses.save(interesse, transaction)

			await this.encerrarConcorrentes(interesse, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { unidadeId: negociacao.unidadeId.value },
			})

			return { id: negociacao.id.value }
		})
	}

	/**
	 * Os dois lados, decididos em 10/09: os outros interesses do mesmo cliente, porque ele
	 * escolheu esta unidade, e os interesses de outros clientes nesta unidade, porque ela
	 * saiu do estoque. O `Map` desduplica quem aparece nas duas listas.
	 */
	private async encerrarConcorrentes(origem: Interesse, tx: Transaction): Promise<void> {
		const doCliente = await this.interesses.findVivosDoCliente(origem.clienteId.value, tx)
		const daUnidade = await this.interesses.findVivosDaUnidade(origem.unidadeId.value, tx)

		const concorrentes = new Map<string, Interesse>()
		for (const outro of [...doCliente, ...daUnidade]) {
			if (outro.id.value !== origem.id.value) concorrentes.set(outro.id.value, outro)
		}

		for (const outro of concorrentes.values()) {
			outro.encerrar()
			await this.interesses.save(outro, tx)
		}
	}
}
```

Em `packages/api/src/shared/auditoria/acoes.ts`, trocar

```ts
	iniciar_negociacao: z.object({ unidadeId: z.string(), correspondenteId: z.string().nullable() }),
```

por

```ts
	/** Desde a fase 1D a negociação nasce sem correspondente; eventos antigos guardam o `correspondenteId`. */
	iniciar_negociacao: z.object({ unidadeId: z.string() }),
```

Em `packages/api/src/negociacao/registry.ts`, trocar o comentário

```ts
/**
 * Só os tokens deste módulo. `InteresseRepository`, `UnidadeRepository` e
 * `EscolherCorrespondente` vêm dos registries de origem — no teste, passando todos ao
 * `TestBed`; em produção, pelo `src/index.ts`.
 */
```

por

```ts
/**
 * Só os tokens deste módulo. `InteresseRepository` e `UnidadeRepository` vêm dos registries de
 * origem — no teste, passando todos ao `TestBed`; em produção, pelo `src/index.ts`.
 */
```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao tests/casos-limite-do-wireframe.test.ts src/shared/auditoria src/hub --sem-esperar
bun run tsc
```

Expected: OK. `IniciarNegociacao.corrida.test.ts` e `casos-limite-do-wireframe.test.ts` resolvem `IniciarNegociacao` pelo `TestBed` e não olham o correspondente.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/negociacao/usecases/IniciarNegociacao.ts src/negociacao/usecases/IniciarNegociacao.test.ts src/negociacao/registry.ts src/shared/auditoria/acoes.ts
git add src/negociacao/usecases/IniciarNegociacao.ts src/negociacao/usecases/IniciarNegociacao.test.ts src/negociacao/registry.ts src/shared/auditoria/acoes.ts
git commit -m "feat(negociacao): open the negotiation without a correspondent"
```

(Conferir no diff que os três `biome-ignore` de `IniciarNegociacao.ts` continuam em cima dos imports de token.)

---

### Task 7: A sinalização "documentação anexada"

**Files:**
- Create: `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.test.ts`
- Create: `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.ts`
- Modify: `packages/api/src/conducao/errors/index.ts`
- Modify: `packages/api/src/conducao/usecases/index.ts`, `packages/api/src/conducao/registry.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`

- [ ] **Step 1: Os testes (Mock)**

`packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import { MockUnidadeRepository } from '@estoque/repositories'
import { EtapaProcesso } from '@financiamento/enums'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import { CONDUCAO, comoCorrespondente, comoCorretor, comoDono, comoOutroCorretor } from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { SinalizarDocumentacaoAnexada } from './SinalizarDocumentacaoAnexada'

const JA_ATRIBUIDO = '6b3d9f27-1a4c-4e85-9c02-7f5a8d3e1b64'

/**
 * A negociação em `INICIADA`, sem correspondente (como `IniciarNegociacao` a deixa desde a 1D), e
 * um correspondente disponível na equipe. Tudo em Mock; os eventos vão ao Postgres pela transação
 * do `Handler`.
 */
async function montar(opcoes: { correspondenteId?: string | null; equipeVazia?: boolean } = {}) {
	const negociacoes = new MockNegociacaoRepository()
	const documentos = new MockDocumentoRepository()
	const processos = new MockProcessoCaixaRepository(negociacoes)
	const usuarios = new MockUsuarioRepository()
	const cargas = new MockProcessosDoCorrespondente()

	if (!opcoes.equipeVazia)
		await usuarios.save(
			Usuario.restore({
				id: CONDUCAO.CORRESPONDENTE,
				nome: 'Correspondente',
				email: 'corresp@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)

	const negociacao = Negociacao.criar({
		clienteId: CONDUCAO.CLIENTE,
		unidadeId: randomUUID(),
		corretorId: CONDUCAO.CORRETOR,
		interesseId: CONDUCAO.INTERESSE,
		correspondenteId: opcoes.correspondenteId ?? null,
	})
	await negociacoes.save(negociacao)
	const negociacaoId = negociacao.id.value

	/** Um documento que chegou (`AGUARDANDO_REVISAO`); `null` é o onboarding. */
	const anexar = async (tipo: TipoDocumento, daNegociacao: string | null = negociacaoId) => {
		const d = Documento.criar({
			clienteId: CONDUCAO.CLIENTE,
			negociacaoId: daNegociacao,
			tipo,
			origem: daNegociacao ? OrigemDocumento.WHATSAPP : OrigemDocumento.APP,
			nomeArquivo: 'arquivo.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: daNegociacao ? CONDUCAO.CORRETOR : null,
			tentativa: 1,
		})
		d.confirmarEnvio()
		await documentos.save(d)
	}
	const anexarLevaCompleta = async () => {
		await anexar(TipoDocumento.RG_CPF)
		await anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)
	}

	/** Direto na entidade, sem `AvancarEtapa`: o que importa é a etapa de partida. */
	const levarA = async (etapa: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO | EtapaNegociacao.CONTRATO_ASSINADO) => {
		const n = await negociacoes.findById(negociacaoId)
		if (!n) throw new Error('negociação do cenário não encontrada')
		while (n.etapa !== etapa) n.avancar(30)
		await negociacoes.save(n)
	}
	const cancelar = async () => {
		const n = await negociacoes.findById(negociacaoId)
		if (!n) throw new Error('negociação do cenário não encontrada')
		n.cancelar('cliente desistiu', 30)
		await negociacoes.save(n)
	}

	const sinalizar = (ctx: ExecutionContext = comoCorretor) =>
		new SinalizarDocumentacaoAnexada(
			negociacoes,
			documentos,
			processos,
			new AbrirProcessoCaixa(processos, negociacoes, new AvancarEtapa(negociacoes, new MockUnidadeRepository())),
			new EscolherCorrespondente(usuarios, cargas),
		).execute({ id: negociacaoId }, ctx)

	return { negociacoes, processos, negociacaoId, anexar, anexarLevaCompleta, levarA, cancelar, sinalizar }
}

describe('SinalizarDocumentacaoAnexada · a leva entregue ao correspondente', () => {
	beforeEach(async () => {
		await truncar(['evento_auditoria'])
	})

	it('atribui o correspondente, abre o processo e leva a negociação ao financiamento', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()

		const saida = await c.sinalizar()

		expect(saida.correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId?.value).toBe(CONDUCAO.CORRESPONDENTE)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		const processo = await c.processos.findVivoDaNegociacao(c.negociacaoId)
		expect(processo?.id.value).toBe(saida.processoId)
		expect(processo?.etapa).toBe(EtapaProcesso.DOCUMENTOS_RECEBIDOS)
	})

	it('audita a sinalização, a abertura do processo e o avanço da negociação', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()

		const { processoId } = await c.sinalizar()

		expect((await eventosDe('sinalizar_documentacao_anexada'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { processoId, correspondenteId: CONDUCAO.CORRESPONDENTE, atribuido: true },
		})
		expect((await eventosDe('abrir_processo_caixa'))[0]).toMatchObject({ entidadeId: processoId })
		expect((await eventosDe('avancar_etapa'))[0]?.dados).toEqual({
			de: EtapaNegociacao.INICIADA,
			para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		})
	})

	it('o documento do onboarding conta na leva', async () => {
		const c = await montar()
		await c.anexar(TipoDocumento.RG_CPF, null)
		await c.anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)

		expect((await c.sinalizar()).correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
	})

	it('leva incompleta é recusada e nada muda', async () => {
		const c = await montar()
		await c.anexar(TipoDocumento.RG_CPF)

		const erro = (await erroDe(c.sinalizar())) as BaseError
		expect(erro.code).toBe('DOCUMENTACAO_INCOMPLETA')
		expect(erro.details).toEqual({ faltam: [TipoDocumento.COMPROVANTE_RESIDENCIA] })
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId).toBeNull()
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
		expect(await eventosDe('sinalizar_documentacao_anexada')).toHaveLength(0)
	})

	it('negociação que já tem correspondente fica com ele', async () => {
		const c = await montar({ correspondenteId: JA_ATRIBUIDO })
		await c.anexarLevaCompleta()

		expect((await c.sinalizar()).correspondenteId).toBe(JA_ATRIBUIDO)
		expect((await c.negociacoes.findById(c.negociacaoId))?.correspondenteId?.value).toBe(JA_ATRIBUIDO)
		expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toMatchObject({ atribuido: false })
	})

	/**
	 * Desde a fase 1D o passo comercial não chega aqui (`FINANCIAMENTO_SO_PELA_SINALIZACAO`). Sobra a
	 * negociação que ele levou antes da fase, e a que ficou sem processo depois de um `RECUSADO`.
	 */
	it('em financiamento sem processo, abre sem avançar a negociação', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.levarA(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		await c.sinalizar()

		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(await eventosDe('avancar_etapa')).toHaveLength(0)
	})

	it('com processo vivo, a documentação já foi sinalizada', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.sinalizar()

		expect((await erroDe(c.sinalizar())).code).toBe('DOCUMENTACAO_JA_SINALIZADA')
	})

	/** Decisão 7: recusa sem efeito e sem evento. Sem evento, nenhuma regra de notificação roda. */
	it('sem correspondente disponível, recusa, nada muda e nada é registrado', async () => {
		const c = await montar({ equipeVazia: true })
		await c.anexarLevaCompleta()

		expect((await erroDe(c.sinalizar())).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId).toBeNull()
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
		expect(await eventosDe('sinalizar_documentacao_anexada')).toHaveLength(0)
		expect(await eventosDe('abrir_processo_caixa')).toHaveLength(0)
	})

	it('depois do contrato assinado não há o que sinalizar', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.levarA(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(c.sinalizar())).code).toBe('ETAPA_NAO_ADMITE_SINALIZACAO')
	})

	it('negociação cancelada não sinaliza', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.cancelar()

		expect((await erroDe(c.sinalizar())).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('fora da carteira é 404; correspondente e administrador geral não sinalizam', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()

		expect((await erroDe(c.sinalizar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(c.sinalizar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(c.sinalizar(comoDono))).code).toBe('NAO_AUTORIZADO')
	})
})
```

(`comoDono` tem `papel: PAPEL_DO_DONO`, que na fase 1 é `ADMIN_GERAL`.)

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao/usecases/SinalizarDocumentacaoAnexada.test.ts --sem-esperar`
Expected: FALHOU — `Cannot find module './SinalizarDocumentacaoAnexada'`.

- [ ] **Step 3: Os códigos de erro**

Em `packages/api/src/conducao/errors/index.ts`, acrescentar ao fim do union:

```ts
	/** A sinalização vale em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`; depois do contrato não há leva a entregar. */
	| 'ETAPA_NAO_ADMITE_SINALIZACAO'
	/** Já existe processo vivo na Caixa para a negociação: a leva foi entregue. */
	| 'DOCUMENTACAO_JA_SINALIZADA'
	/** Falta documento obrigatório (`EXIGIDOS_NA_SINALIZACAO`); `details.faltam` diz quais. */
	| 'DOCUMENTACAO_INCOMPLETA'
```

- [ ] **Step 4: O usecase**

`packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.ts`:

```ts
import type { ApplicationErrors } from '@conducao/errors'
import { documentacaoQueFalta } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorrespondente } from '@equipe/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const SinalizarDocumentacaoAnexadaInputSchema = z.object({ id: z.uuid() })

export const SinalizarDocumentacaoAnexadaOutputSchema = z.object({
	processoId: z.string(),
	correspondenteId: z.string(),
})

/** As etapas em que `AbrirProcessoCaixa` abre processo; aqui só para responder com o código certo antes. */
const ETAPAS_QUE_ADMITEM_SINALIZACAO: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
])

/**
 * Decisão 6 da spec `2026-09-23-hub-sem-admin-design.md`: o corretor sinaliza que a documentação
 * obrigatória está anexada, e nesse ato o correspondente é atribuído e o processo nasce.
 *
 * Confere a leva (`documentacaoQueFalta`), escolhe o correspondente por menor carga
 * (`EscolherCorrespondente`) quando a negociação ainda não tem um, e abre o processo por
 * `AbrirProcessoCaixa.naSinalizacao`, que grava o correspondente depois da trava da negociação —
 * a ordem de travas do financiamento, processo antes da negociação. Tudo numa transação.
 *
 * O aviso ao correspondente sai do evento de auditoria (`shared/notificacao/regras.ts`,
 * `PROCESSO_ATRIBUIDO`).
 */
@injectable()
export class SinalizarDocumentacaoAnexada extends Handler<
	typeof SinalizarDocumentacaoAnexadaInputSchema,
	typeof SinalizarDocumentacaoAnexadaOutputSchema
> {
	readonly name = 'sinalizar_documentacao_anexada'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = SinalizarDocumentacaoAnexadaInputSchema
	readonly outputSchema = SinalizarDocumentacaoAnexadaOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly documentos: DocumentoRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly abrirProcesso: AbrirProcessoCaixa,
		private readonly escolherCorrespondente: EscolherCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const contexto: ExecutionContext = { ...ctx, tx: transaction }

			/**
			 * Sem trava. A negociação é a última trava do financiamento, e quem a toma é
			 * `AbrirProcessoCaixa`, depois do `INSERT` do processo. As checagens daqui são pela
			 * mensagem; a verdade é cobrada de novo lá, com a linha travada.
			 */
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}
			if (!ETAPAS_QUE_ADMITEM_SINALIZACAO.has(negociacao.etapa)) {
				throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_SINALIZACAO', { etapa: negociacao.etapa })
			}
			/** `SELECT` sem `FOR UPDATE`: não trava o processo, então não inverte a ordem. */
			const vivo = await this.processos.findVivoDaNegociacao(negociacao.id.value, transaction)
			if (vivo) {
				throw new BaseError<ApplicationErrors>('DOCUMENTACAO_JA_SINALIZADA', { processoId: vivo.id.value })
			}

			const faltam = documentacaoQueFalta(
				await this.documentos.findDoCliente(negociacao.clienteId.value, transaction),
				negociacao.id.value,
			)
			if (faltam.length > 0) {
				throw new BaseError<ApplicationErrors>('DOCUMENTACAO_INCOMPLETA', { faltam })
			}

			/**
			 * Quem já tem correspondente fica com ele (atribuído antes da fase 1D, ou redistribuído
			 * pelo admin). Sem ninguém disponível, `SEM_CORRESPONDENTE_DISPONIVEL` sobe e a transação
			 * cai inteira: processo sem correspondente não aparece em fila nenhuma. A rota responde
			 * 409, e ninguém é avisado, nem administrador nem Dono: sem evento, nenhuma regra de
			 * notificação roda (decidido em 24/09). O corretor tenta de novo quando houver alguém.
			 */
			const escolhido =
				negociacao.correspondenteId?.value ??
				(await this.escolherCorrespondente.execute({}, contexto)).correspondenteId

			const { id: processoId } = await this.abrirProcesso.naSinalizacao(
				negociacao.id.value,
				escolhido,
				contexto,
			)

			/** Relida depois da abertura: a linha já está travada por ela, e traz o correspondente que ficou. */
			const depois = await this.negociacoes.findById(negociacao.id.value, transaction)
			const correspondenteId = depois?.correspondenteId?.value ?? escolhido

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { processoId, correspondenteId, atribuido: negociacao.correspondenteId === null },
			})

			return { processoId, correspondenteId }
		})
	}
}
```

`packages/api/src/conducao/usecases/index.ts`:

```ts
export * from './AvisarDesistencia'
export * from './CancelarNegociacao'
export * from './SinalizarDocumentacaoAnexada'
export * from './TrocarUnidade'
```

`packages/api/src/conducao/registry.ts` passa a ser:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { AvisarDesistencia, CancelarNegociacao, SinalizarDocumentacaoAnexada, TrocarUnidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvisarDesistencia, instance: AvisarDesistencia },
	{ token: CancelarNegociacao, instance: CancelarNegociacao },
	{ token: SinalizarDocumentacaoAnexada, instance: SinalizarDocumentacaoAnexada },
	{ token: TrocarUnidade, instance: TrocarUnidade },
]

/**
 * Só os usecases: `conducao` não tem repositório próprio. Negociação, estoque, financiamento,
 * solicitação, documento e equipe vêm dos registries de origem — no teste, passando todos ao
 * `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
```

Em `packages/api/src/shared/auditoria/acoes.ts`, depois da linha de `avisar_desistencia`:

```ts
	// documentação anexada (fase 1D) — `atribuido` é falso quando a negociação já tinha correspondente
	sinalizar_documentacao_anexada: z.object({
		processoId: z.string(),
		correspondenteId: z.string(),
		atribuido: z.boolean(),
	}),
```

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao src/shared/auditoria --sem-esperar
bun run tsc
```

Expected: OK, inclusive `shared/auditoria/cobertura.test.ts`, que acha o usecase novo em `@conducao/usecases` e a entrada dele em `DADOS_POR_ACAO`.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/conducao src/shared/auditoria/acoes.ts
git add src/conducao src/shared/auditoria/acoes.ts
git commit -m "feat(conducao): let the broker hand the attached documentation to a correspondent and open the process"
```

(Conferir no diff que os cinco `biome-ignore` de `SinalizarDocumentacaoAnexada.ts` continuam em cima dos imports de token.)

---

### Task 8: Corrida no Postgres

A ordem de travas é a razão de a sinalização passar por `naSinalizacao`. Estes testes garantem duas coisas:
- duas sinalizações não criam dois processos;
- sinalizar e cancelar ao mesmo tempo nunca deixam negociação cancelada com processo vivo, nem terminam em deadlock (o `40P01` do Postgres não é `BaseError` e reprova o teste).

**Files:**
- Create: `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts`

- [ ] **Step 1: O teste**

`packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts`:

```ts
import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { DrizzleDocumentoRepository } from '@documento/repositories'
import { DrizzleProcessosDoCorrespondente, DrizzleUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { negociacao, processoCaixa } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { DrizzleSolicitacaoRepository } from '@solicitacao/repositories'
import { CLIENTE_ID, CORRETOR_ID, criarDocumento, OUTRO_CORRETOR } from '@test/support'
import { corretor, prepararFinanciamento } from '@test/support/financiamento'
import { eq } from 'drizzle-orm'
import { CancelarNegociacao } from './CancelarNegociacao'
import { SinalizarDocumentacaoAnexada } from './SinalizarDocumentacaoAnexada'

/**
 * A sinalização abre o processo e só então trava a negociação para atribuir o correspondente —
 * a ordem do financiamento. `prepararFinanciamento` deixa `OUTRO_CORRETOR` como correspondente
 * disponível; a negociação volta a ficar sem ele, como `IniciarNegociacao` a deixa desde a 1D.
 */
describe('SinalizarDocumentacaoAnexada · corrida no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento()
		await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
		for (const tipo of ['RG_CPF', 'COMPROVANTE_RESIDENCIA'] as const)
			await criarDocumento({
				clienteId: CLIENTE_ID,
				negociacaoId: env.n.id.value,
				tipo,
				situacao: 'AGUARDANDO_REVISAO',
				origem: 'WHATSAPP',
				anexadoPor: CORRETOR_ID,
			})
	})
	afterEach(async () => env.bed.destroy())

	const processos = () => env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
	const sinalizar = () =>
		new SinalizarDocumentacaoAnexada(
			env.ns,
			new DrizzleDocumentoRepository(),
			processos(),
			env.bed.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa),
			new EscolherCorrespondente(new DrizzleUsuarioRepository(), new DrizzleProcessosDoCorrespondente()),
		).execute({ id: env.n.id.value }, corretor)
	const cancelar = () =>
		new CancelarNegociacao(env.ns, env.us, processos(), new DrizzleSolicitacaoRepository()).execute(
			{ id: env.n.id.value, motivo: 'cliente desistiu' },
			corretor,
		)
	const codigos = (resultados: PromiseSettledResult<unknown>[]) =>
		resultados
			.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
			.map(r => (r.reason as BaseError).code)

	it('duas sinalizações ao mesmo tempo: um processo, um correspondente, a outra recebe 409', async () => {
		const resultados = await Promise.allSettled([sinalizar(), sinalizar()])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const [codigo] = codigos(resultados)
		expect(['PROCESSO_JA_ABERTO', 'DOCUMENTACAO_JA_SINALIZADA']).toContain(codigo as string)
		const linhas = await db.select().from(processoCaixa).where(eq(processoCaixa.negociacaoId, env.n.id.value))
		expect(linhas).toHaveLength(1)
		const final = await env.ns.findById(env.n.id.value)
		expect(final?.correspondenteId?.value).toBe(OUTRO_CORRETOR)
		expect(final?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})

	it('sinalizar e cancelar ao mesmo tempo nunca deixam negociação cancelada com processo vivo', async () => {
		const resultados = await Promise.allSettled([sinalizar(), cancelar()])

		for (const codigo of codigos(resultados))
			expect(['NEGOCIACAO_ENCERRADA', 'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO']).toContain(codigo)
		const cancelada = (await env.ns.findById(env.n.id.value))?.etapa === EtapaNegociacao.CANCELADA
		const vivo = await processos().findVivoDaNegociacao(env.n.id.value)
		expect(cancelada && vivo !== null).toBe(false)
	})
})
```

- [ ] **Step 2: Rodar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts --sem-esperar`
Expected: OK. A lógica já existe (Tasks 4 e 7), e este teste prova a ordem das travas contra o Postgres.
- Se aparecer um código fora da lista (por exemplo `40P01`, deadlock), a sinalização está travando a negociação antes do `INSERT`. Corrija `SinalizarDocumentacaoAnexada`/`naSinalizacao`, não o teste.
- Para ver o teste reprovar, troque temporariamente, em `SinalizarDocumentacaoAnexada.handle`, o `carregarNegociacaoNoAlcance(..., transaction)` por `carregarNegociacaoNoAlcance(..., transaction, true)` (trava a negociação antes do processo), rode, veja o deadlock ou a espera, e desfaça.

- [ ] **Step 3: Commit**

```bash
bun x biome check --write src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts
git add src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts
git commit -m "test(conducao): race the documentation hand-over against itself and against the cancellation"
```

---

### Task 9: Notificações — processo atribuído, e o documento que espera

**Files:**
- Modify: `packages/api/src/shared/notificacao/derivar.test.ts`
- Modify: `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts`
- Modify: `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/notificacao.ts`
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Create (gerado): `packages/api/src/shared/db/drizzle/migrations/0033_processo_atribuido.sql`, `meta/0033_snapshot.json`, `meta/_journal.json`

- [ ] **Step 1: Testes das regras**

Em `packages/api/src/shared/notificacao/derivar.test.ts`, dentro de `describe('documento para revisar', () => {`:

Inserir, logo depois do `it('vai para o correspondente da negociação', ...)` (depois do `})` que o fecha):

```ts

		/** Fase 1D: a sinalização "documentação anexada" é que entrega a leva ao correspondente. */
		it('documento da negociação ainda sem correspondente espera a sinalização: ninguém é avisado', async () => {
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('confirmar_anexo', 'documento', doc, dados, corretor)

			expect(await notificacoes()).toEqual([])
		})
```

No teste da 1B `it('sem negociação e com a do cliente encerrada, o correspondente dela não é avisado', ...)`, trocar a última linha

```ts
			expect(linhas.map(l => l.destinatarioId)).toEqual([ADMIN_ID])
```

por

```ts
			expect(linhas).toEqual([])
```

e renomear o teste para `'sem negociação e com a do cliente encerrada, o documento espera: ninguém é avisado'`.

Trocar o teste inteiro da 1B

```ts
		it('sem negociação e sem correspondente na ativa, vai para os administradores e diz que veio do cliente', async () => {
```

(até o `})` que o fecha) por

```ts
		it('sem negociação e sem correspondente na ativa, o documento espera: ninguém é avisado', async () => {
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			expect(await notificacoes()).toEqual([])
		})
```

(A descrição "enviado pelo cliente" continua coberta pelo teste da 1B `'sem negociação, vai para o correspondente da negociação ativa do cliente'`.)

Inserir, imediatamente antes da linha `	describe('preferência', () => {`:

```ts
	describe('documentação anexada (fase 1D)', () => {
		it('avisa o correspondente atribuído, e leva ao processo', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const processoId = await semearProcesso()

			await gravar(
				'sinalizar_documentacao_anexada',
				'negociacao',
				NEGOCIACAO_ID,
				{ processoId, correspondenteId: CORRESPONDENTE_ID, atribuido: true },
				corretor,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo, l.entidade, l.entidadeId])).toEqual([
				[CORRESPONDENTE_ID, 'PROCESSO_ATRIBUIDO', 'processo_caixa', processoId],
			])
			expect(linhas[0]).toMatchObject({
				titulo: 'Processo novo',
				descricao: 'Thiago Souza · documentação anexada por Corretor de Teste',
				clienteId: CLIENTE_ID,
			})
		})

		it('correspondente inativo: vai para os administradores', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
			const processoId = await semearProcesso()

			await gravar(
				'sinalizar_documentacao_anexada',
				'negociacao',
				NEGOCIACAO_ID,
				{ processoId, correspondenteId: CORRESPONDENTE_ID, atribuido: false },
				corretor,
			)

			expect((await notificacoes()).map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})
	})

```

Em `packages/api/src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts`, trocar

```ts
import { negociacao, processoCaixa } from '@shared/db/drizzle/schema'
```

por

```ts
import { negociacao, notificacao, processoCaixa, usuario } from '@shared/db/drizzle/schema'
```

acrescentar, logo antes da linha `import { corretor, prepararFinanciamento } from '@test/support/financiamento'` (a ordem que o `biome` pede):

```ts
import { erroDe } from '@test/support/erro'
```

e acrescentar, depois do último `it(...)`:

```ts
	it('a sinalização avisa o correspondente, e o aviso abre o processo', async () => {
		const { processoId } = await sinalizar()

		const avisos = await db.select().from(notificacao).where(eq(notificacao.tipo, 'PROCESSO_ATRIBUIDO'))
		expect(avisos.map(a => [a.destinatarioId, a.entidade, a.entidadeId])).toEqual([
			[OUTRO_CORRETOR, 'processo_caixa', processoId],
		])
	})

	/**
	 * Decisão 7 (decidida em 24/09): sem correspondente disponível, a sinalização recusa e ninguém é
	 * avisado — nem administrador, nem Dono. Contra as regras reais, no Postgres: nenhuma linha em
	 * `notificacao`, de tipo nenhum.
	 */
	it('sem correspondente disponível: recusa, nada muda e ninguém é avisado', async () => {
		await db.update(usuario).set({ disponivel: false }).where(eq(usuario.id, OUTRO_CORRETOR))

		expect((await erroDe(sinalizar())).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
		expect((await env.ns.findById(env.n.id.value))?.correspondenteId).toBeNull()
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).toBeNull()
		expect(await db.select().from(notificacao)).toEqual([])
	})
```

(`prepararFinanciamento` trunca `notificacao` a cada teste, e `OUTRO_CORRETOR` é o único correspondente da equipe semeada.)

Em `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`, trocar

```ts
			expect(Object.keys(saida.emailPorTipo)).toHaveLength(10)
```

por

```ts
			expect(Object.keys(saida.emailPorTipo)).toHaveLength(11)
```

(Se a 1C entrar antes com um tipo novo, o número de partida é 11 e o novo é 12. Conte `TIPOS_COM_PREFERENCIA` na base.)

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao/derivar.test.ts src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts src/notificacao/usecases/NotificacaoUsecases.test.ts --sem-esperar`
Expected: FALHOU:
- os documentos sem correspondente ainda avisam `ADMIN_ID`;
- nenhuma linha `PROCESSO_ATRIBUIDO`;
- `toHaveLength(11)` recebe 10.

`'sem correspondente disponível: recusa, nada muda e ninguém é avisado'` já passa aqui e continua passando depois do Step 4: é a guarda contra alguém acrescentar um aviso para esse caso.

- [ ] **Step 3: O tipo no schema e a migration**

Em `packages/api/src/shared/db/drizzle/schema/notificacao.ts`, no `pgEnum('tipo_notificacao', [...])`, acrescentar depois de `'CONSULTA_DE_CREDITO',`:

```ts
	/**
	 * Processo novo atribuído ao correspondente (fase 1D): a sinalização "documentação anexada" do
	 * corretor. É o interruptor que sobrevive na C06, e desligável como os outros.
	 */
	'PROCESSO_ATRIBUIDO',
```

De `packages/api`:

```bash
bun x drizzle-kit generate --config=drizzle.config.ts --name processo_atribuido
bun --env-file=.env.test.local scripts/migrar-no-schema.ts < /dev/null
```

Expected: `0033_processo_atribuido.sql` com exatamente uma linha, `ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'PROCESSO_ATRIBUIDO';` (no fim do enum, sem `BEFORE`), e `aplicada 0033_processo_atribuido`.

- [ ] **Step 4: As regras**

Em `packages/api/src/shared/notificacao/regras.ts`:

Trocar o comentário de `documentoParaRevisar` (o que a 1B deixou, começando em `Quem revisa documento é quem \`AprovarDocumento\` aceita`) por:

```ts
/**
 * Quem revisa documento é quem `AprovarDocumento` aceita: o correspondente da negociação e, sem
 * negociação (onboarding), o correspondente da negociação ativa do cliente (fase 1B).
 *
 * Sem correspondente, ninguém é avisado: o documento espera a sinalização "documentação anexada"
 * (fase 1D), que atribui o correspondente e o avisa da leva inteira (`processoAtribuido`). Avisar
 * os administradores aqui os chamaria a revisar o que a decisão 3 tirou deles. Correspondente
 * inativo passa o aviso aos administradores, como toda regra daqui.
 * Pedido repetido (`retomada`) e anexo que não chegou à revisão não avisam.
 */
```

Logo depois do bloco

```ts
	const correspondenteId = linha.negociacaoId
		? linha.correspondenteId
		: await correspondenteDaNegociacaoAtiva(linha.clienteId, tx)
```

acrescentar:

```ts
	if (!correspondenteId) return null
```

Acrescentar, logo depois do `}` que fecha `negociacaoCancelada`:

```ts
/**
 * A sinalização "documentação anexada" (fase 1D): o correspondente recebe a leva e o processo que
 * acabou de nascer. O aviso abre o processo (a C02), onde ele trabalha. Correspondente inativo —
 * só acontece com o que já estava na negociação antes da sinalização — passa aos administradores.
 */
const processoAtribuido: Regra = async (evento, autor, tx) => {
	const { processoId } = evento.dados as { processoId: string }
	const [linha] = await tx
		.select({ correspondenteId: negociacao.correspondenteId })
		.from(negociacao)
		.where(eq(negociacao.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'PROCESSO_ATRIBUIDO',
		titulo: 'Processo novo',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · documentação anexada por ${autor.nome ?? 'o corretor'}`,
		destinatarios: await responsavelOuAdministradores(linha.correspondenteId, tx),
		alvo: { entidade: 'processo_caixa', entidadeId: processoId },
	}
}
```

Em `REGRAS_POR_ACAO`, depois de `cancelar_negociacao: negociacaoCancelada,`:

```ts
	sinalizar_documentacao_anexada: processoAtribuido,
```

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao src/notificacao src/conducao src/shared/db/drizzle/schema/notificacao --sem-esperar
bun run tsc
```

Expected: OK.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/shared/notificacao/regras.ts src/shared/notificacao/derivar.test.ts src/shared/db/drizzle/schema/notificacao.ts src/notificacao/usecases/NotificacaoUsecases.test.ts src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts
git add src/shared/notificacao src/shared/db/drizzle src/notificacao/usecases/NotificacaoUsecases.test.ts src/conducao/usecases/SinalizarDocumentacaoAnexada.corrida.test.ts
git commit -m "feat(notificacao): tell the correspondent about the handed-over process and hold documents until then"
```

---

### Task 10: A rota

`src/index.ts` já registra `CONDUCAO_REGISTRY`, `DOCUMENTO_REGISTRY` e `EQUIPE_REGISTRY` e monta `conducaoInterno`. Basta a rota.

**Files:**
- Modify: `packages/api/src/conducao/handlers/Conducao.http.test.ts`
- Modify: `packages/api/src/conducao/handlers/internal.ts`

- [ ] **Step 1: Teste HTTP**

Em `packages/api/src/conducao/handlers/Conducao.http.test.ts`:

Acrescentar aos imports:

```ts
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO } from '@documento/registry'
import { DocumentoRepository } from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY as EQUIPE } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
```

Trocar

```ts
			registries: [INSTANCE_REGISTRY, SOLICITACAO, NEGOCIACAO, ESTOQUE, FINANCIAMENTO],
```

por

```ts
			registries: [INSTANCE_REGISTRY, SOLICITACAO, NEGOCIACAO, ESTOQUE, FINANCIAMENTO, DOCUMENTO, EQUIPE],
```

Inserir, depois do último `it(...)`:

```ts
	it('a documentação anexada abre o processo com o correspondente, e traduz os erros', async () => {
		const rota = `/negociacoes/${negociacaoId}/documentacao-anexada`
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'DOCUMENTACAO_INCOMPLETA' } })

		const documentos = bed.resolve<DocumentoRepository>(DocumentoRepository)
		for (const tipo of [TipoDocumento.RG_CPF, TipoDocumento.COMPROVANTE_RESIDENCIA]) {
			const d = Documento.criar({
				clienteId: CONDUCAO.CLIENTE,
				negociacaoId,
				tipo,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'arquivo.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1000,
				anexadoPor: CONDUCAO.CORRETOR,
				tentativa: 1,
			})
			d.confirmarEnvio()
			await documentos.save(d)
		}
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'SEM_CORRESPONDENTE_DISPONIVEL' } })

		await bed.resolve<UsuarioRepository>(UsuarioRepository).save(
			Usuario.restore({
				id: CONDUCAO.CORRESPONDENTE,
				nome: 'Correspondente',
				email: 'corresp@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)
		const aberta = await chamar(rota, {})
		expect(aberta.status).toBe(201)
		expect(aberta.body).toMatchObject({ correspondenteId: CONDUCAO.CORRESPONDENTE })
		expect(await chamar(rota, {})).toEqual({ status: 409, body: { error: 'DOCUMENTACAO_JA_SINALIZADA' } })

		usuario = { id: CONDUCAO.CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		expect((await chamar(rota, {})).status).toBe(403)
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao/handlers --sem-esperar`
Expected: FALHOU — a rota não existe (404 em vez de 409).

- [ ] **Step 3: A rota**

`packages/api/src/conducao/handlers/internal.ts`:

Trocar o import

```ts
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '@conducao/usecases'
```

por

```ts
import {
	AvisarDesistencia,
	CancelarNegociacao,
	SinalizarDocumentacaoAnexada,
	TrocarUnidade,
} from '@conducao/usecases'
```

Trocar a primeira linha do comentário

```ts
 * As ações diretas do corretor sobre a negociação (fase 1A da spec
```

por

```ts
 * As ações diretas do corretor sobre a negociação (fases 1A e 1D da spec
```

Acrescentar, antes do `}` que fecha `rotasInternas`:

```ts
	rota.post('/negociacoes/:id/documentacao-anexada', SinalizarDocumentacaoAnexada, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_SINALIZACAO: 409,
			DOCUMENTACAO_JA_SINALIZADA: 409,
			DOCUMENTACAO_INCOMPLETA: 409,
			/**
			 * Nada muda e ninguém é avisado (decisão 7 do plano da 1D). A B08 mostra: "Nenhum
			 * correspondente está disponível agora. A documentação continua anexada e nada foi
			 * alterado. Tente de novo mais tarde ou avise o administrador."
			 */
			SEM_CORRESPONDENTE_DISPONIVEL: 409,
			PROCESSO_JA_ABERTO: 409,
			TRANSICAO_DE_PROCESSO_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
		},
	})
```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao --sem-esperar
bun run tsc
```

Expected: OK.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/conducao/handlers
git add src/conducao/handlers
git commit -m "feat(conducao): expose the documentation hand-over route"
```

---

### Task 11: Comentários do chamador antigo e rótulo da auditoria

**Files:**
- Modify: `packages/api/src/equipe/usecases/EscolherCorrespondente.ts`
- Modify: `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx`

- [ ] **Step 1: `EscolherCorrespondente` diz quem o chama agora**

Só comentários; a lógica não muda (spec de financiamento, seção 4: "não encoste em `EscolherCorrespondente`").

Em `packages/api/src/equipe/usecases/EscolherCorrespondente.ts`, trocar

```ts
 * **Não tem rota, e nem por isso é público.** Quem chama é o usecase da negociação, passando
 * o `ctx` que recebeu — a atribuição é disparada pela negociação, não por uma tela de
 * equipe. `papeis` fica indefinido, o que no `Handler` significa "basta estar autenticado":
 * quem inicia a negociação é o corretor, e é a negociação que decide se ele podia.
```

por

```ts
 * **Não tem rota, e nem por isso é público.** Quem chama é a sinalização "documentação
 * anexada" (`conducao/usecases/SinalizarDocumentacaoAnexada`, fase 1D), passando o `ctx` que
 * recebeu — a atribuição é disparada pela sinalização, não por uma tela de equipe. `papeis` fica
 * indefinido, o que no `Handler` significa "basta estar autenticado": quem sinaliza é o
 * corretor, e é a sinalização que decide se ele podia.
```

trocar

```ts
	/** Só lê e sorteia; quem grava a atribuição — e o evento — é `iniciar_negociacao`. */
```

por

```ts
	/** Só lê e sorteia; quem grava a atribuição — e o evento — é `sinalizar_documentacao_anexada`. */
```

e trocar

```ts
		/**
		 * Estado real, não exceção esquecida. A negociação segue sem atribuição e entra na
		 * fila de decisão do administrador — atribuir a alguém inativo para "não travar"
		 * mandaria o processo para quem não vai olhar para ele.
		 */
```

por

```ts
		/**
		 * Estado real, não exceção esquecida. A sinalização recusa e nada muda, e ninguém é
		 * avisado: o corretor tenta de novo quando houver alguém disponível — atribuir a alguém
		 * inativo para "não travar" mandaria o processo para quem não vai olhar para ele.
		 */
```

- [ ] **Step 2: Rótulo na A12**

Em `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx`, em `LEITURA_DA_ACAO`, depois da linha de `avisar_desistencia`:

```ts
	sinalizar_documentacao_anexada: { titulo: 'Documentação anexada pelo corretor', tipo: 'CORRESPONDENTE_ATRIBUIDO' },
```

- [ ] **Step 3: Rodar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/equipe --sem-esperar
bun run tsc
cd ../site && bun run tsc
```

Expected: OK.

- [ ] **Step 4: Commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1d/packages/api
bun x biome check --write src/equipe/usecases/EscolherCorrespondente.ts ../site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git add src/equipe/usecases/EscolherCorrespondente.ts ../site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git commit -m "docs: point the correspondent choice at the hand-over and label it in the audit trail"
```

---

### Task 12: Gate final

- [ ] **Step 1: Tipos e lint (o que o CI roda)**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1d/packages/api && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1d/packages/site && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1d && bun run lint
cd C:/Users/detup/Desktop/dw-aprova-fase-1d && git diff origin/integracao/2026-09-24 | grep "^+import type {"
```

Expected: nenhum erro. No `grep`, só tipos, nunca um token de DI. `bun run lint` na raiz é só `biome check --diagnostic-level=error .`: não lê `.env` nem toca o banco.

- [ ] **Step 2: Bateria das áreas afetadas** (com a vez dada pela orquestradora)

De `packages/api`:

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao src/financiamento src/conducao src/solicitacao src/documento src/equipe src/hub src/shared src/notificacao tests/casos-limite-do-wireframe.test.ts --sem-esperar
```

Expected: tudo OK, menos o que já falha nesse ambiente também na base: `ConfirmarAnexo.corrida` (Storage), o `pg_cron` e o que depender deles. Qualquer outra falha é desta branch. A suíte inteira é o CI (verify).

- [ ] **Step 3: Não anunciar conclusão sem os dois passos acima verdes.** Push e PR só quando a orquestradora pedir; a PR vai para `integracao/2026-09-24`.

---

## Pontos em aberto (para a orquestradora) — todos resolvidos

**Decididos em 24/09, PR #70** (viraram decisões deste plano):

1. **A lista mínima da sinalização é `RG_CPF` + `COMPROVANTE_RESIDENCIA`, provisória até a `86e3cunh8`.** Decidido em 24/09, PR #70. Ver decisão 4.
   - Os contracheques da renda formal não são cobrados, porque o Hub não sabe o tipo de renda do cliente que ele mesmo cadastrou. O corretor não declara o tipo de renda na sinalização.
   - A lista mora numa constante só (`EXIGIDOS_NA_SINALIZACAO`), e o JSDoc dela diz que é provisória (Task 5).
2. **Sem correspondente disponível, a sinalização responde 409 e ninguém é avisado.** Decidido em 24/09, PR #70. Ver decisão 7.
   - Sem notificação nova: nem aos administradores, nem ao Dono. Sem tipo novo, sem migration.
   - O texto da tela fica fixado na decisão 7, para a 1E.
   - Testes: Task 7 (Mock, sem evento) e Task 9 (Postgres, nenhuma linha em `notificacao`). Rota: Task 10.
3. **O passo comercial deixa de levar a negociação ao financiamento.** Decidido em 24/09, PR #70. Ver decisão 14 e a Task 1.
   - `AvancarEtapa.handle` recusa `INICIADA → FINANCIAMENTO_EM_ANDAMENTO` com `FINANCIAMENTO_SO_PELA_SINALIZACAO` (409). `peloFinanciamento`, e com ele a sinalização, continua levando.
   - A sinalização continua aceitando `FINANCIAMENTO_EM_ANDAMENTO` sem processo (Task 7, "em financiamento sem processo"): a negociação levada até lá antes desta fase, e a que ficou sem processo depois de um `RECUSADO`.
   - O botão da A06 (admin) que chama a rota recebe o 409 sem mensagem até a 1E. A B08 não chama a rota (Task 1, Step 6).

**Aceitos como escritos:**

4. **Aceito como escrito.** O admin ainda pode revisar o documento antes da sinalização, pela `ListarParaRevisao` com escopo `TODAS`, até a fase 2 (1B, decisão 7). Esta fase só para de chamá-lo por notificação (decisão 10).
   - Fechar o buraco já seria tirar `ADMIN_GERAL` de `AprovarDocumento`, `DevolverDocumento` e `ListarParaRevisao` aqui, contra a decisão 7 da 1B. Não se faz.
5. **Aceito como escrito.** Depois de um `RECUSADO`, o botão "Documentação anexada" volta, porque a B08 só enxerga processo vivo. Sinalizar de novo reabre o processo com o mesmo correspondente.
   - É coerente com a spec de financiamento ("reabrir"), mas a tela pode preferir outro texto.
   - Some com a `86e3de9g5`, que tira o `RECUSADO`.
6. **Aceito como escrito.** Numeração e cruzamentos:
   - a migration é `0033` só se a 1C não trouxer uma antes;
   - `acoes.ts`, `AuditoriaConectada.tsx` e a contagem de `TIPOS_COM_PREFERENCIA` podem conflitar com a 1C no rebase.
7. **Aceito como escrito.** A 1E herda daqui:
   - o botão "Documentação anexada" e "Registrar contrato assinado" na B08 (spec, Telas; pen antes);
   - o interruptor de `PROCESSO_ATRIBUIDO` na G04 e o da C06;
   - o texto de `DOCUMENTACAO_INCOMPLETA` (a tela aponta a B09);
   - o texto de `SEM_CORRESPONDENTE_DISPONIVEL`, já fixado na decisão 7;
   - acrescentado pela decisão 14: o botão "Avançar etapa" da A06, que em `INICIADA` recebe `FINANCIAMENTO_SO_PELA_SINALIZACAO`. Esconder nessa etapa ou mostrar o texto da decisão 14.

## Self-Review

**Cobertura da spec (fase 1D):**

| Requisito | Task |
|---|---|
| Decisão 6: o corretor sinaliza a documentação obrigatória **anexada**; nesse ato o correspondente é atribuído e o processo nasce | 5, 7, 10 |
| Decisão 9: abrir o processo e registrar o contrato, corretor e correspondente | 3, 4 |
| "O que isto substitui", linha 1: o processo nasce na sinalização, não pela mão do correspondente | 4 (`naSinalizacao`), 7 |
| "O que isto substitui", linha 2: a atribuição na sinalização vira código | 6 (sai de `IniciarNegociacao`), 7 |
| Financiamento: `AbrirProcessoCaixa` e `RegistrarContratoAssinado` passam a `[CORRETOR, CORRESPONDENTE]` | 3, 4 |
| Financiamento: `AvancarEtapa.peloFinanciamento` aceita o corretor (senão os dois dariam `NAO_AUTORIZADO`) | 2 |
| Financiamento: a ordem de travas documentada em `AbrirProcessoCaixa` (processo antes da negociação) | 4, 7, 8 |
| Domínio → Documento: "antes da sinalização ainda não há correspondente, e o documento espera — a 1D fecha isso" | 9 (`documentoParaRevisar`), decisão 10 |
| Notificações: `DOCUMENTO_PARA_REVISAR` continua indo ao correspondente | 9 (inativo segue aos administradores) |
| Mapa de wireframes, alerta "processo novo atribuído ao correspondente" | 9 |
| Notas de implementação: o alcance por carteira já existe (`carregarNegociacaoNoAlcance`, `carregarProcessoDoCliente`) | 1, 2, 3, 4, 7 (testes de outra carteira) |
| Testes: cada usecase que muda de papel ganha o teste do papel novo e o da recusa do que saiu | 2, 3, 4 (+ tabela literal do HTTP), 7 |
| Testes: corretor não age sobre cliente de outro corretor | 1, 2, 3, 4, 7 |
| Testes: corridas contra o Postgres, no molde de `AbrirProcessoCaixa.corrida.test.ts` | 8, 9 |
| Impacto (Cauet): abrir processo e registrar contrato aceitam o corretor, com a correção de `peloFinanciamento` | 2, 3, 4 |
| Entrevista, itens 2 e 3: a carga da distribuição continua sendo negociação atribuída, e passa a contar um conjunto menor | decisão 12 (sem código) |
| Entrevista, item 13: o corretor marca a assinatura (`RegistrarContratoAssinado`) | 3 |
| Decidido em 24/09 (PR #70), ponto 1: lista mínima `RG_CPF` + `COMPROVANTE_RESIDENCIA` numa constante, provisória até a `86e3cunh8` | 5 (decisão 4) |
| Decidido em 24/09 (PR #70), ponto 2: sem correspondente disponível, 409 e nenhum aviso | 7 (Mock, sem evento), 9 (Postgres, sem notificação), 10 (rota) (decisão 7) |
| Decidido em 24/09 (PR #70), ponto 3: o passo comercial não leva ao financiamento; `peloFinanciamento` e a sinalização levam | 1 (decisão 14) |

**Varredura de placeholder:** nenhum "TBD" nem "similar à Task N"; todo passo de código traz o código. O SQL da migration é gerado pelo drizzle-kit, e o plano diz a linha que conferir nele.

**Consistência de nomes:**
- **Criados:**
  - `SinalizarDocumentacaoAnexada(negociacoes, documentos, processos, abrirProcesso, escolherCorrespondente)`, ação `sinalizar_documentacao_anexada`, `dados { processoId, correspondenteId, atribuido }`, saída `{ processoId, correspondenteId }`;
  - `AbrirProcessoCaixa.naSinalizacao(negociacaoId, correspondenteId, ctx)`, `exigirCorrespondente`;
  - `NEGOCIACAO_SEM_CORRESPONDENTE` (financiamento), `ETAPA_NAO_ADMITE_SINALIZACAO`, `DOCUMENTACAO_JA_SINALIZADA` e `DOCUMENTACAO_INCOMPLETA` (conducao);
  - `EXIGIDOS_NA_SINALIZACAO`, `documentacaoQueFalta(documentos, negociacaoId)`;
  - `QUEM_AVANCA_PELO_FINANCIAMENTO`;
  - `FINANCIAMENTO_SO_PELA_SINALIZACAO` (negociacao, 409 em `PATCH /negociacoes/:id/etapa`), o auxiliar de teste `levarAoFinanciamento()` e `negociacao/handlers/Negociacao.http.test.ts`;
  - `PROCESSO_ATRIBUIDO` e a regra `processoAtribuido`;
  - a rota `POST /negociacoes/:id/documentacao-anexada`.
- **Conferidos em `origin/integracao/2026-09-24` (`ba14262`):**
  - `carregarNegociacaoNoAlcance(repo, id, usuario, tx?, travar)`, `findByIdTravada`, `Negociacao.atribuirCorrespondente`, `Negociacao.estaAtiva`, `avancar(prazo)`, `cancelar(motivo, prazo)`;
  - `ProcessoCaixaRepository.findVivoDaNegociacao`, `ProcessoCaixa.criar`, `MockProcessoCaixaRepository(negociacoes)` (lança `PROCESSO_JA_ABERTO`);
  - `EscolherCorrespondente(usuarioRepository, processos)`, `SEM_CORRESPONDENTE_DISPONIVEL`, `MockUsuarioRepository.save`, `Usuario.restore({ id, nome, email, papel, codigoCorretor, ativo, disponivel })`, `MockProcessosDoCorrespondente`, `DrizzleUsuarioRepository`, `DrizzleProcessosDoCorrespondente`;
  - `DocumentoRepository.findDoCliente(clienteId, tx?)`, `Documento.criar`/`confirmarEnvio`/`aprovar`/`devolver`, `SituacaoDocumento`, `OrigemDocumento`, `DrizzleDocumentoRepository`, `MockDocumentoRepository`;
  - `CONDUCAO`, `comoCorretor`/`comoOutroCorretor`/`comoCorrespondente`/`comoDono` (`@test/support/conducao`);
  - `prepararFinanciamento`, `corretor`/`correspondente`/`admin` (`@test/support/financiamento`), `criarDocumento`, `CLIENTE_ID`, `CORRETOR_ID`, `OUTRO_CORRETOR`, `eventosDe`, `truncar`, `erroDe`;
  - `responsavelOuAdministradores`, `nomeDoCliente`, `REGRAS_POR_ACAO`, `Aviso.alvo`;
  - `ERROS_FINANCIAMENTO`, `toHttpResponse` (só `{ error }`);
  - `DADOS_POR_ACAO` validado com `.strict()` na gravação;
  - `AvancarEtapa.handle` → `avancar(id, ctx, destino?)`, a guarda existente de `FINANCIAMENTO_EM_ANDAMENTO` sem `destino`, `EtapaNegociacao.INICIADA`, `ORDEM`, o union `ApplicationErrors` de `negociacao/errors` (termina em `ETAPA_NAO_ADMITE_TROCA`), `rotasInternas` de `negociacao/handlers` com o mapa de `PATCH /negociacoes/:id/etapa`;
  - os seis testes de `NegociacaoUsecases.test.ts` que chamam `avancar()` a partir de `INICIADA`, e os que não passam pelo passo comercial (`tests/support/conducao.ts`, `SolicitacaoUsecases.test.ts`, `casos-limite-do-wireframe.test.ts`, `FinanciamentoUsecases.test.ts`, `AbrirProcessoCaixa.corrida.test.ts`, `src/hub`);
  - `prepararFinanciamento('mock')` (negociação `INICIADA`, correspondente `OUTRO_CORRETOR`, unidade `EM_NEGOCIACAO`), `createRouter`, `registerAll`, `INSTANCE_REGISTRY` de `negociacao/registry`, a coluna `usuario.disponivel`;
  - no site: a única chamada a `PATCH /negociacoes/:id/etapa` é a `avancar()` de `components/hub/admin/conectadas/NegociacaoConectada.tsx` (A06), sem tratamento de erro; o "Atualizar etapa" da navbar da B08 não tem `aoClicar`.
- **Da 1B**, conferidos em `feat/hub-sem-admin-fase-1b` (`9dc72cc`): `correspondenteDaNegociacaoAtiva`, `documentoDevolvido` e os testes `'sem negociação e com a do cliente encerrada, o correspondente dela não é avisado'` e `'sem negociação e sem correspondente na ativa, vai para os administradores e diz que veio do cliente'`.

**Fora do escopo desta fase:**
- **1E:** telas (os botões da B08, a G04 e a C06 com `PROCESSO_ATRIBUIDO`, os textos de erro) — depois do pen, com `bun fidelity --group corretor`. Inclui:
  - o texto de `SEM_CORRESPONDENTE_DISPONIVEL` fixado na decisão 7;
  - o botão "Avançar etapa" da A06 (`components/hub/admin/conectadas/NegociacaoConectada.tsx`), que em `INICIADA` recebe 409 `FINANCIAMENTO_SO_PELA_SINALIZACAO` e hoje o engole sem mensagem. Esconder nessa etapa ou mostrar o texto da decisão 14. Esta fase não mexe no site por isso (Task 1, Step 6).
- **`86e3de9g5`:** `CONFORME`, `TipoRetorno` em dois valores, o destino de `RegistrarContratoAssinado` e a dependência dele do processo. Ver "Sobreposição com `86e3de9g5`".
- **`86e3cunh8`:** a lista da sinalização por leva e tipo de renda.
- **Fase 2:** `ADMIN_GERAL` fora de `AvancarEtapa` (rota comercial), de `IniciarNegociacao`, dos três usecases de documento e das leituras de financiamento (`carregarProcessoDoCliente`, `ListarProcessos`, `ObterProcesso` → `DONO`); `RedistribuirProcessos` → `[DONO]`.
- A fila da C01, os indicadores da C06 e a carga da distribuição: não mudam de código (decisão 12).
