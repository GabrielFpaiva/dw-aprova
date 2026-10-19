# Task 105 — Levas e aprovação dos documentos · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** As levas pedem o que a corretora pediu (extrato do autônomo na primeira; certidão pelo estado civil e FGTS
na segunda), e nenhuma etapa do processo anda sem o correspondente ter aprovado os documentos da leva.

**Architecture:** A regra continua uma função pura (`exigencias`) que agora lê o perfil do cliente (renda e estado
civil). As três travas do financiamento passam a contar o aprovado (`oQueFaltaAprovar`) depois do anexado
(`oQueFalta`). O corretor ganha o "Declarar estado civil", espelho do "Declarar renda".

**Tech Stack:** Bun, Hono, Drizzle, tsyringe-neo, zod (API); Next App Router, Playwright (site).

**Spec:** `docs/superpowers/specs/2026-10-19-task-105-levas-e-aprovacao-dos-documentos-design.md`

## Global Constraints

- Testes da API só de dentro de `packages/api` (`bun test`), banco local na 5437; nunca da raiz (o `.env` da raiz é o remoto).
- `biome check --write` só nos arquivos tocados. Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.
- Teste antes da implementação nas entidades, objetos e usecases.
- Domínio em português, infraestrutura em inglês; texto ao usuário em português.
- Commits em inglês, sem `Co-Authored-By`, sem `Claude-Session:`.
- Sem migration: os tipos de documento e `cliente.estado_civil` já existem.
- Códigos novos, exatamente: `DOCUMENTOS_NAO_APROVADOS`, `ESTADO_CIVIL_NAO_DECLARADO` (409).
- Rota nova, exatamente: `PUT /clientes/:id/estado-civil { estadoCivil }`; ação auditada `declarar_estado_civil`.

## Review Focus

1. **Cliente sem estado civil no envio** (entrou pelo app ou por lead): recusa `ESTADO_CIVIL_NAO_DECLARADO`, o site diz o que fazer, e a B09 oferece a declaração. Teste no Task 3 (envio) e no Task 5 (mensagem).
2. **FGTS do informal devolvido** (tipo de leva sem vaga para este cliente): a linha "Corrigir" continua na B09. Teste no Task 1 (`foraDasVagas`).
3. **Casado que anexou a certidão de nascimento:** não ocupa a vaga de `CERTIDAO_ESTADO_CIVIL`; o envio recusa com `SEGUNDA_LEVA_INCOMPLETA`. Teste no Task 1 (`oQueFalta`) e no Task 3 (envio).
4. **Dois contracheques, um aprovado e um em revisão:** `DOCUMENTOS_NAO_APROVADOS` com `faltam: 1`. Teste no Task 1 (`oQueFaltaAprovar`).
5. **O Gerente registra a análise com documento em revisão:** recusa igual à do correspondente, com a mensagem neutra (quem aprova é o correspondente). Teste no Task 3 e no Task 5.

---

### Task 1: A regra das levas

**Files:**
- Modify: `packages/api/src/documento/objects/Exigencias.ts`, `Exigencias.test.ts`
- Modify: `packages/api/src/documento/objects/Checklist.ts`, `Checklist.test.ts`
- Modify (só a chamada nova, para compilar): `conducao/usecases/SinalizarDocumentacaoAnexada.ts`, `financiamento/usecases/RegistrarAceiteDaSimulacao.ts`, `financiamento/usecases/RegistrarEnvioACaixa.ts`, `documento/usecases/ListarDocumentosDoCliente.ts`, `hub/repositories/DrizzleLeiturasDasAbas.ts`, `hub/repositories/DrizzleLeiturasDoCorretor.ts`, `hub/repositories/DrizzleLeiturasDoCorrespondente.ts`
- Modify (comentários "o extrato é da segunda leva"): `documento/usecases/EnviarDocumentoDoOnboarding.ts:75`, `shared/db/drizzle/schema/documento.ts:168-182`, `documento/usecases/IniciarAnexo.ts:118`

**Interfaces:**
- Produces:
  - `type PerfilDoCliente = { renda: TipoRenda | null; estadoCivil: EstadoCivil | null }`
  - `exigencias(leva: Leva, perfil: PerfilDoCliente): Exigencia[]`
  - `certidaoDo(estadoCivil: EstadoCivil): TipoDocumento` (`CERTIDAO_NASCIMENTO` para `SOLTEIRO`/`UNIAO_ESTAVEL`, `CERTIDAO_ESTADO_CIVIL` para os outros)
  - `oQueFaltaAprovar(exigidas, documentos, negociacaoId): { tipo: TipoDocumento; faltam: number }[]`
  - `segundaLevaCompleta(perfil: PerfilDoCliente, documentos, negociacaoId): boolean`
  - `checklistDoCliente({ renda, estadoCivil, documentos, negociacaoAtivaId, abertas, veTudo })`

- [ ] **Step 1: Testes da regra** em `Exigencias.test.ts`, substituindo os de hoje:
  - `exigencias` em tabela: `PRIMEIRA` × renda (`null` → base; `FORMAL` → base + contracheque ×2; `INFORMAL` → base + extrato ×1; `FORMAL_E_INFORMAL` → base + contracheque ×2 + extrato ×1), qualquer estado civil; `SEGUNDA` × estado civil × renda (`SOLTEIRO`/`UNIAO_ESTAVEL` → certidão de nascimento; `CASADO`/`DIVORCIADO`/`VIUVO` → certidão de estado civil; `null` → sem certidão; `FORMAL`/`FORMAL_E_INFORMAL` → + FGTS; `INFORMAL` e `null` → sem FGTS).
  - `levaDo`: `RG_CPF`, `COMPROVANTE_RESIDENCIA`, `CONTRACHEQUE`, `EXTRATO_BANCARIO` → `PRIMEIRA`; `FGTS`, `CERTIDAO_NASCIMENTO`, `CERTIDAO_ESTADO_CIVIL` → `SEGUNDA`; `CARTEIRA_TRABALHO`, `IMPOSTO_RENDA`, `COMPROVANTE_RENDA`, `PERSONALIZADO` → `null`.
  - `aceitaAnexo`: os sete das levas e `CARTEIRA_TRABALHO`.
  - `oQueFaltaAprovar`: dois contracheques, um `APROVADO` e um `AGUARDANDO_REVISAO` → `[{ CONTRACHEQUE, faltam: 1 }]`; tudo aprovado → `[]`; aprovado de outra negociação não conta; do onboarding conta.
  - `oQueFalta` com o casado: `CERTIDAO_NASCIMENTO` anexada não ocupa a vaga de `CERTIDAO_ESTADO_CIVIL`.
  - `segundaLevaCompleta`: solteiro formal sem nada → `false`; com certidão de nascimento e FGTS → `true`; sem estado civil e informal → `true` (nada pedido).
  - `documentosDeRendaNaEntrada` segue 2/2/0/0 e `MAXIMO_DE_DOCUMENTOS_NA_ENTRADA` segue 2.
- [ ] **Step 2: Testes de `Checklist.test.ts`:** `foraDasVagas` mostra a devolução em aberto do FGTS quando as vagas não têm FGTS (o informal), e da `CERTIDAO_NASCIMENTO` quando a vaga é de `CERTIDAO_ESTADO_CIVIL`; segue escondendo a de IR e a de um tipo que tem vaga. `checklistDoCliente` do casado formal tem, na segunda leva, as vagas `CERTIDAO_ESTADO_CIVIL` e `FGTS`.
- [ ] **Step 3: Rodar e ver falhar:** `cd packages/api && bun test src/documento/objects` → falha de compilação/asserção.
- [ ] **Step 4: Implementar** a regra em `Exigencias.ts` (`LEVA` e `OPCIONAIS` novos; `CHEGOU` e um `APROVADO` como conjuntos que um contador comum recebe) e, em `Checklist.ts`, `foraDasVagas` com `aparece = d.estaVivo || (abertas.has(id) && aceitaAnexo(d.tipo) && !tiposComVaga.has(d.tipo))`, onde `tiposComVaga` sai das `vagas`. Atualizar os comentários que citam a task 57.
- [ ] **Step 5: Ajustar as chamadas** listadas em Files para `exigencias(leva, { renda, estadoCivil })`, lendo `cliente.estadoCivil` onde já se lê a renda. Em SQL:
  - `EXIGENCIAS_POR_RENDA` vira `(renda, estado_civil, tipo, quantidade)` para todo par de `[null, ...TipoRenda] × [null, ...EstadoCivil]`, e o `where` casa também `e.estado_civil is not distinct from (select c.estado_civil::text ...)`;
  - `documentacaoQueFalta` lê `c.estado_civil` junto com a renda;
  - `VAGAS_POR_TIPO` usa `{ renda: FORMAL_E_INFORMAL, estadoCivil: null }`.
- [ ] **Step 6: Rodar** `bun test src/documento` e `bun x tsc -p tsconfig.json --noEmit` → verdes.
- [ ] **Step 7: Commit** `feat: ask the bank statement in the first batch and the certificate and FGTS in the second`.

### Task 2: As leituras com o estado civil

**Files:**
- Modify: `documento/usecases/ListarDocumentosDoCliente.ts` (saída ganha `estadoCivil: z.enum(EstadoCivil).nullable()`)
- Test: `ListarDocumentosDoCliente` (o teste dele), `hub/repositories/CarteiraDoCorretor.test.ts`, `hub/repositories/AbasDaNegociacao.test.ts`

**Interfaces:**
- Consumes: `exigencias`, `checklistDoCliente` do Task 1.
- Produces: `GET` da B09 com `estadoCivil`.

- [ ] **Step 1: Testes:** a B09 do casado formal devolve `estadoCivil: 'CASADO'` e a segunda leva com `CERTIDAO_ESTADO_CIVIL` e `FGTS`; a carteira marca `espera_documento` no casado sem a certidão de estado civil e desmarca com ela e o FGTS anexados (com a primeira leva completa); a aba Documentos conta a certidão anexada.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** o campo na saída e o que faltar nas leituras.
- [ ] **Step 4: Rodar** os três arquivos → verdes.
- [ ] **Step 5: Commit** `feat: read the marital status where the batches are counted`.

### Task 3: As travas de aprovação

**Files:**
- Modify: `financiamento/errors/index.ts`, `financiamento/handlers/internal.ts`
- Modify: `financiamento/usecases/RegistrarAnaliseDeCredito.ts` (+ `ClienteRepository`, `DocumentoRepository` no construtor), `RegistrarAceiteDaSimulacao.ts`, `RegistrarEnvioACaixa.ts`
- Modify: `packages/api/tests/support/financiamento.ts`
- Test: `RegistrarAnaliseDeCredito.test.ts`, `RegistrarAceiteDaSimulacao.test.ts`, `FinanciamentoUsecases.test.ts` (envio), `financiamento/handlers/Financiamento.http.test.ts`, e os testes que quebrarem pela trava nova

**Interfaces:**
- Consumes: `exigencias`, `oQueFalta`, `oQueFaltaAprovar` do Task 1.
- Produces, em `tests/support/financiamento.ts`:
  - `documentoAprovado(clienteId, negociacaoId, tipo): Documento`
  - `comRendaFormal(clienteId)` passa a ter `estadoCivil: SOLTEIRO`
  - `anexarPrimeiraLeva(bed, n, { aprovada }: { aprovada?: boolean } = {})` — aprovada por padrão
  - `anexarSegundaLeva(bed, n, { aprovada }: { aprovada?: boolean } = {})` — certidão de nascimento e FGTS

- [ ] **Step 1: Testes da análise:** primeira leva anexada e não aprovada → `DOCUMENTOS_NAO_APROVADOS`, pelo correspondente e pelo Gerente; faltando documento → `DOCUMENTACAO_INCOMPLETA`; sem renda → `RENDA_NAO_DECLARADA`; tudo aprovado → `ANALISE_CREDITO`; a recusa também barra o resultado `RECUSADO`.
- [ ] **Step 2: Testes do aceite:** a renda que passou a `FORMAL_E_INFORMAL` depois da análise pede o extrato: sem ele `DOCUMENTACAO_INCOMPLETA`; anexado e em revisão `DOCUMENTOS_NAO_APROVADOS`; aprovado, aceita.
- [ ] **Step 3: Testes do envio:** cliente sem estado civil → `ESTADO_CIVIL_NAO_DECLARADO`; solteiro formal sem a segunda leva → `SEGUNDA_LEVA_INCOMPLETA`; casado com a certidão de nascimento → `SEGUNDA_LEVA_INCOMPLETA`; segunda leva em revisão → `DOCUMENTOS_NAO_APROVADOS`; as duas aprovadas → `DOCUMENTACAO_ENVIADA`. HTTP: os dois códigos novos saem 409 com `{ error }`.
- [ ] **Step 4: Rodar e ver falhar.**
- [ ] **Step 5: Implementar:** os dois códigos com o comentário de cada um, o 409, e as travas na ordem da spec (perfil → falta anexar → falta aprovar), cada uma só na etapa dela.
- [ ] **Step 6: Ajustar os auxiliares** e os testes que passavam pela análise, pelo aceite ou pelo envio sem documento aprovado.
- [ ] **Step 7: Rodar a bateria inteira da API** (`bun test --timeout 30000`, de `packages/api`) → 0 falhas.
- [ ] **Step 8: Commit** `feat: require the correspondente to approve each batch before the process moves on`.

### Task 4: Declarar o estado civil

**Files:**
- Create: `cliente/usecases/DeclararEstadoCivil.ts`, `DeclararEstadoCivil.test.ts`
- Modify: `cliente/usecases/index.ts`, `cliente/registry.ts` (se o `DeclararRenda` estiver lá), `cliente/handlers/internal.ts`, `shared/auditoria/acoes.ts`
- Test: o teste HTTP das rotas de cliente

**Interfaces:**
- Produces: `PUT /clientes/:id/estado-civil` com `{ estadoCivil: EstadoCivil }` → `{ estadoCivil }`; auditoria `declarar_estado_civil` com `{ de: EstadoCivil | null, para: EstadoCivil }`.

- [ ] **Step 1: Testes** (espelho do `DeclararRenda.test.ts`): o corretor da carteira declara e troca; corretor de fora → `CLIENTE_NAO_ENCONTRADO`; Gerente → `NAO_AUTORIZADO`; a auditoria grava `de` e `para`; a rota responde 200 e 422 para valor fora do enum.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** o usecase, a rota ao lado de `/renda` e a entrada no catálogo da auditoria.
- [ ] **Step 4: Rodar** → verdes.
- [ ] **Step 5: Commit** `feat: let the corretor declare the client's marital status`.

### Task 5: O site

**Files:**
- Modify: `lib/hub/analiseDeCredito.ts`, `lib/hub/errosDaNegociacao.ts`, `lib/hub/envioAoBanco.ts`, `lib/hub/rendaDeclarada.ts`, `lib/hub/leituraDaAuditoria.ts`, `lib/hub/estadoCivil.ts`, `components/hub/gerente/NovoCliente.tsx` (comentário)
- Create: `components/hub/corretor/DialogoDeEstadoCivil.tsx`
- Modify: `components/hub/corretor/Documentos.tsx` (painel), `components/hub/corretor/conectadas/DocumentosConectada.tsx` (estado e `PUT`), `Documentos.stories.tsx` (story nova, sem `parameters.fidelity`)
- Test: os `.test.ts` dos `lib/hub` tocados; `e2e/renda.spec.ts` ou um `e2e/estado-civil.spec.ts` mockado

**Interfaces:**
- Consumes: os códigos do Task 3, a rota e o campo dos Tasks 2 e 4.

- [ ] **Step 1: Testes das mensagens:**
  - análise: `DOCUMENTOS_NAO_APROVADOS` → "Os documentos da primeira leva ainda não foram aprovados pelo correspondente. Veja a aba Documentos."; `DOCUMENTACAO_INCOMPLETA` e `RENDA_NAO_DECLARADA` deixam de cair no genérico;
  - aceite: `DOCUMENTOS_NAO_APROVADOS` → "O correspondente ainda não aprovou todos os documentos da primeira leva. O aceite espera a aprovação.";
  - envio: `ESTADO_CIVIL_NAO_DECLARADO` → "O estado civil do cliente não foi declarado. O corretor declara em Documentos do cliente, e ele define a certidão da segunda leva."; `DOCUMENTOS_NAO_APROVADOS` → "Aprove os documentos das duas levas antes do envio. Veja a aba Documentos."; `DOCUMENTACAO_INCOMPLETA` → "Falta documento da primeira leva. O corretor anexa na tela do cliente."; os três fecham o diálogo (`ENCERRA_O_ENVIO`);
  - `textoDaPrimeiraLeva`: formal "Formal pede dois contracheques na primeira leva."; informal "Informal pede o extrato bancário na primeira leva."; as duas "Formal e informal pede dois contracheques e o extrato bancário na primeira leva.".
- [ ] **Step 2: Rodar e ver falhar** (`bun test lib/hub` em `packages/site`).
- [ ] **Step 3: Implementar** mensagens e textos; o rótulo da auditoria "Estado civil declarado".
- [ ] **Step 4: Painel e diálogo:** o painel "Estado civil do cliente" embaixo do da renda, com o subtítulo do rótulo de `lib/hub/estadoCivil.ts` ou "Ainda não declarado", o texto da spec e o botão "Declarar estado civil"/"Trocar"; só leitura na visão do Gerente. O diálogo, no molde do `DialogoDeRenda`, com um `select` das cinco opções, "Salvar" e o erro da API.
- [ ] **Step 5: e2e mockado:** o corretor declara o estado civil na B09 e o painel mostra o rótulo; o `PUT` leva `{ estadoCivil: 'CASADO' }`.
- [ ] **Step 6: Rodar** `bun test` (site), `bun x tsc --noEmit`, os e2e mockados tocados e `bun x playwright test` dos que citam renda, análise, aceite e envio → verdes.
- [ ] **Step 7: Commit** `feat: show the new batch rule and the marital status in the Hub`.

### Task 6: Os percursos contra a API de verdade

**Files:**
- Modify: `packages/site/e2e/percurso-da-reuniao.spec.ts`, `percurso-com-correcoes.spec.ts`, `e2e/percurso/comum.ts`, `e2e/README-percurso.md`

**Interfaces:**
- Consumes: tudo acima. O cliente dos dois percursos é solteiro com renda formal: a segunda leva é `Certidão de nascimento` e `Extrato do FGTS`.

- [ ] **Step 1:** `comum.ts` ganha `SEGUNDA_LEVA = ['Certidão de nascimento', 'Extrato do FGTS'] as const`.
- [ ] **Step 2:** na reunião, antes do 11: "10.3 · corretor anexa a segunda leva (B16 → Documentos)", pelo mesmo modal do passo 5, com o aviso pelo `comAviso`; e "10.4 · o correspondente aprova a segunda leva (C03)", como o passo 8. Nas correções, o mesmo antes do envio do bloco "8b–12".
- [ ] **Step 3: Rodar** `bun x playwright test -c playwright.percurso.config.ts` → 29+ verdes (os passos novos inclusos).
- [ ] **Step 4:** o README conta os passos novos.
- [ ] **Step 5: Commit** `test: attach and approve the second batch in the percursos`.

### Task 7: Fechamento

- [ ] **Step 1:** bateria da API inteira, `bun test` do site, `tsc` dos dois pacotes, `biome check` nos arquivos tocados, os percursos 3 vezes seguidas.
- [ ] **Step 2:** `revisar-pr` no diff contra a `main`; o que proceder vira `fix: address the review of task 105` com teste.
- [ ] **Step 3:** uma linha no `docs/BACKLOG.md` para a task 105 com o link da spec.
