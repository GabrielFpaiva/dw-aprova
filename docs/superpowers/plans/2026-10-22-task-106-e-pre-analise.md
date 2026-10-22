# Plano · frente E · 106.5 pré-análise do correspondente

Spec: `docs/superpowers/specs/2026-10-22-task-106-5-pre-analise-design.md`. Worktree `../dw-aprova-106-e`, branch
`feat/task-106-e-pre-analise` (base `main` `af569888`; `bun install` feito). Schema `dw_aprova_106_e` (criar e migrar no
pré-voo), porta 3230.

Seis tasks. Ordem: **E1 → (E2 ∥ E3) → E4 → E5 → E6**. E1 produz o predicado e a escolha extraída, que E2 e E3 consomem;
E2 e E3 não dividem arquivo (E2: jornada e identidade; E3: documento — inclusive o confirmar do onboarding e o
`documento/registry.ts` — e o hub C03); as duas tocam `acoes.ts` em entradas diferentes: a E3 commita depois da E2. E4 é o
único que toca `regras.ts`, `acoes.ts` (ações de equipe e sinalização), equipe, conducao, financiamento e titular. E5
toca `DrizzleLeiturasDoCorrespondente.ts` depois de E3.

## E1 · A tabela, o agregado, o predicado e a escolha extraída

- **Agente:** `ts-implementador` + overlay `implementador-api`.
- **Modelo:** opus — o predicado é o coração da frente (decide alcance LGPD) e a extração da escolha muda o
  `EscolherCorrespondente` que a sinalização usa.
- **Files:** `packages/api/src/shared/db/drizzle/schema/preAnalise.ts` (+ export), a migration gerada
  `0077_pre_analise.sql` + `meta/`, `packages/api/scripts/release/classify.test.ts` (caso do SQL gerado),
  `packages/api/src/pre-analise/{entities,objects,repositories,errors}/…` + `registry.ts` (molde `jornada/`), testes;
  `equipe/usecases/EscolherCorrespondente.ts` (extrai a função; o `Handler` vira casca) + teste.
- **Interfaces:** produz `PreAnaliseRepository` (`findDoCliente`, `findDoClienteForUpdate`, `findAbertasDoCorrespondente`,
  `contarAbertasPorCorrespondente`, `atribuirOrfas` — escrita condicional, ordem fixa —, `save`), `preAnaliseAberta(fatos)`,
  `fatosDaPreAnalise(repos, clienteId, tx)` (o **único** leitor dos fatos), `reavaliarPreAnalise(...)` (a **única** função
  que as escritas chamam: lê sem trava → escolhe → trava → reconfere → grava, na ordem da E-9; devolve a troca para a
  trilha e o aviso) e a função de escolha (`escolherCorrespondente(repos, opções, tx)`).
- **Critérios:** C-E1, C-E2 `[lógica]`, C-E10, a reconferência da E-9 (teste com a pré-análise trocada entre a leitura e a
  trava).
- **Portão:** `cd packages/api && bun x tsc -p tsconfig.json --noEmit`; biome nos tocados; bateria dos testes novos, de
  `EscolherCorrespondente` e de `scripts/release/classify.test.ts` (schema `dw_aprova_106_e`).

## E2 · Envio, o caminho do corretor e a identidade reavaliam

- **Agente:** `ts-implementador` + overlay `implementador-api`.
- **Modelo:** opus — três travas, corrida de dois envios, teste pela rota com token de cliente.
- **Files:** `jornada/usecases/EnviarParaAnalise.ts` (+ teste pela rota e `.corrida.test.ts`), `jornada/usecases/revisarNaPreAprovacao.ts`,
  `ConferirDocumentoDaPreAprovacao.ts`, `DevolverDocumentoDaPreAprovacao.ts` (o aviso, se mudar a assinatura),
  `RecusarPreAprovacao.ts`, `LiberarPreAprovacaoRecusada.ts` (no fecho de cada um; **não** `decidirPreAprovacao.ts`),
  `identidade/usecases/AplicarDecisaoDaIdentidade.ts` (+ teste), os `registry.ts` de `jornada` e `identidade` (**não** o de
  `documento`, que é da E3), `shared/auditoria/acoes.ts` (só `enviar_para_analise` e `liberar_pre_aprovacao_recusada`).
- **Critérios:** C-E3 (pela rota; corrida), C-E4 (a parte destas escritas), C-E16 (as duas ações).
- **Portão:** tsc, biome, bateria de `src/jornada` e do teste do confirmar.

## E3 · O alcance do correspondente e a decisão dele

- **Agente:** `ts-implementador` + overlay `implementador-api`.
- **Modelo:** opus — LGPD: a mesma regra em TS e em SQL, isolamento e corrida.
- **Files:** `documento/objects/AcessoAoDocumento.ts` (+ teste), `documento/usecases/carregarNoAlcance.ts`, os
  chamadores (só a injeção): `AbrirArquivoDoDocumento.ts`, `BaixarDocumento.ts`, `ConfirmarAnexo.ts`, `ListarEventos.ts`,
  `ObterDocumento.ts`, `CancelarPedidoDeDocumento.ts`, `HistoricoDosDocumentos.ts`, `ListarDocumentosDoCliente.ts`; os
  literais (só o campo): `IniciarAnexo.ts`, `vagaPersonalizada.ts`, `documento/repositories/
  ConcessoesDeAcessoAoDocumento.ts`; `AprovarDocumento.ts`, `DevolverDocumento.ts` (+ `Revisao.test.ts`,
  `Decisoes.corrida.test.ts`); `ConfirmarDocumentoDoOnboarding.ts` (+ teste; reavalia antes do `auditar`);
  `ListarParaRevisao.ts` e o repositório que ele chama; `hub/repositories/
  DrizzleLeiturasDoCorrespondente.ts` **só** `documentoEmRevisao` (+ `hub/usecases/DocumentoEmRevisao.test.ts`);
  `documento/registry.ts`; `shared/auditoria/acoes.ts` só `confirmar_documento_do_onboarding` (aprovar/devolver não ganham
  dados novos).
- **Critérios:** C-E4 (aprovar/devolver reavaliam), C-E5 `[lógica]`, C-E6 (TS × SQL), C-E7, C-E8 `[lógica]` + corrida,
  C-E9.
- **Portão:** tsc, biome, bateria de `src/documento` e `src/hub`.

## E4 · Sinalização, processo, carga, saída, avisos, trilha e titular

- **Agente:** `ts-implementador` + overlay `implementador-api`.
- **Modelo:** opus — ordem de travas com `usuario` (corrida determinista) e avisos que não podem duplicar.
- **Files:** `conducao/usecases/SinalizarDocumentacaoAnexada.ts` (+ teste), `financiamento/usecases/
  AbrirProcessoCaixa.ts` (`abrir`, inclusive o `POST /processos-caixa`) (+ teste), `equipe/repositories/
  DrizzleProcessosDoCorrespondente.ts` (+ teste), `equipe/usecases/DesativarUsuario.ts`, `EditarPermissoes.ts` (+ testes e a
  corrida no molde `TriarLead × DesativarUsuario`), as portas da E-3b (`equipe/usecases/DefinirDisponibilidade.ts`,
  `AceitarConvite.ts`, `DesativarUsuario.ts` na reativação, `EditarPermissoes.ts`) com a função que puxa as órfãs +
  testes, `packages/site/lib/hub/alertas.ts:39-42` (o `detalhe` da G04),
  `shared/notificacao/regras.ts` (+ `regras.test.ts`; entradas para `confirmar_documento_do_onboarding`,
  `liberar_pre_aprovacao_recusada` e as portas da E-3b), `shared/auditoria/acoes.ts` (sinalização, desativação,
  permissões, disponibilidade, convite), `packages/site/lib/hub/leituraDaAuditoria.ts` (+ teste), `titular/repositories/DrizzleLeiturasDaCopia.ts`,
  `hub/repositories/DrizzleLeiturasDoTitular.ts:267`, `titular/usecases/CorrigirDados.ts` (+ testes), os `registry.ts`.
- **Critérios:** C-E4 (sinalização e processo), C-E11, C-E12 `[lógica]`, C-E13, C-E14 (corrida), C-E15, C-E16, C-E19
  `[lógica]`.
- **Portão:** tsc api/site, biome, bateria de `src/conducao src/financiamento src/equipe src/shared/notificacao
  src/titular`, `bun test lib/hub` no site.

## E5 · O painel "Pré-análises" na C01 e a volta da C03

- **Agente:** `ts-implementador` + overlay `implementador-tela`.
- **Modelo:** sonnet — leitura e painel no padrão da C01; o desenho vem do pen.
- **Antes da task (orquestradora):** o nó do painel no `design/dw-hub.pen` por script guardado
  (`ferramentas/pen/pen-106-e-pre-analise.txt`), feito sobre o pen que já tem o uhLJl (C) e o CRECI (A) — reaplicar os
  scripts deles numa cópia antes de desenhar —, e o alvo exportado em `design/telas/<id>.png`.
- **Files:** `hub/repositories/DrizzleLeiturasDoCorrespondente.ts` (`visaoGeralDoCorrespondente`),
  `hub/usecases/VisaoGeralCorrespondente.ts` (+ teste), `packages/site/components/hub/correspondente/VisaoGeral.tsx`,
  `…/conectadas/VisaoGeralConectada.tsx`, `…/conectadas/DocumentoConectada.tsx` (relê antes de voltar), a story da C01
  (`parameters.fidelity = { pen }`), `fidelity.config.json` (grupo `correspondente`), `packages/site/lib/hub/` se a leitura
  ganhar tipo, `design/telas/<id>.png`.
- **Critérios:** C-E17 (isolamento), C-E18.
- **Portão:** tsc api/site, biome, `bun test components` e `bun test lib/auth lib/hub`, bateria de `src/hub`,
  `bun fidelity --pen <id>`.

## E6 · e2e do correspondente

- **Agente:** `ts-testador-e2e`.
- **Modelo:** sonnet — padrão do papel.
- **Files:** `packages/site/e2e/pre-analise.spec.ts` (API interceptada, porta 3230).
- **Critérios:** C-E18 de ponta a ponta (a C01 mostra a pré-análise, o documento abre a C03, aprovar volta à C01 sem
  "aguardando" no primeiro quadro; sem a chave, o painel não aparece).
- **Portão:** o spec na 3230, `--workers=1`.

## Revisão

Duas passadas na branch inteira (§1, §2, §3, §7, §11); `ts-logico` nos `[lógica]` (C-E2, C-E5, C-E8, C-E12) junto com os
portões finais.
