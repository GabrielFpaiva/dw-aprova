# Task 29, frente 4 — identidade, pré-aprovação e conta: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Neste repo a execução é o pipeline de agentes** (ver "Pipeline" no fim): um implementador por task (29 e 31 em
> paralelo), uma PR por letra (A–H), e o revisor, o aprovador, o de testes e o de comunicação em cima das PRs.

**Goal:** levar o cliente do app da 04A à conta criada: identidade pela Didit (documento, prova de vida e rosto),
renda, primeira leva (identidade, contracheques e comprovante), pré-aprovação revisada pelo corretor no Hub e conta
sem senha, com a negociação travada até a aprovação.

**Architecture:** a identidade entra por uma porta (`ProvaDeVidaProvider`, em `shared/provaDeVida`) com Mock,
NaoConfigurada e o adaptador da Didit. Um módulo novo `identidade` guarda cada sessão da Didit (`prova_de_vida`),
abre sessões, recebe o webhook e aplica a decisão na `Jornada`, copiando o documento como `RG_CPF`. A pré-aprovação
sai do conjunto vigente da primeira leva (`documento/objects/PrimeiraLevaDoApp.ts`), revisado pelo corretor em rotas
novas do Hub. O app segue o `GET /jornada` (frente 3, decisão 5), abre a Didit pelo SDK web em modal e reaproveita o
upload assinado que já existe.

**Tech Stack:** Bun, Hono, Drizzle, Postgres (5437), zod 4, `pdf-lib` na API; Vite, React 19.2.8, TanStack Router e
Query, Tailwind 4, Storybook 10, Playwright, Capacitor 8 (Android) e `@didit-protocol/sdk-web@0.4.0` no app; Next 16 no
site (Hub e `/termos`).

**Spec:** `docs/superpowers/specs/2026-10-19-task-29-frente-4-identidade-e-pre-aprovacao-design.md` (aprovada pelo
Gabriel em 19/10, commit `2b698374`).

## Global Constraints

- Testes da API **só de dentro de `packages/api`**, com o Postgres na 5437. Nunca `bun run test` da raiz: o `.env` da
  raiz é o banco remoto.
- **Toda bateria que usa o banco roda com a trava do 5437.** O comando exato, que todo "Run" de teste de banco usa:
  `until mkdir /tmp/dw-aprova-5437.lock 2>/dev/null; do sleep 5; done; trap 'rmdir /tmp/dw-aprova-5437.lock' EXIT; <comando>`
  (num `bash -c '…'` próprio, para o `trap` soltar a trava mesmo em erro). Teste puro (entidade, objeto, função) roda
  sem a trava.
- Migration local: `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts`, de dentro de `packages/api`, com a trava.
- Commits em inglês, sem trailer de coautoria, sem `Claude-Session:`, sem rodapé de atribuição na PR. O último commit
  de cada push tem autor e committer `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`
  (`git -c user.name='Gabriel Fernandes Paiva' -c user.email='gabrielpurse006@gmail.com' commit …`).
- Toda PR passa pelo `.claude/skills/revisar-pr/SKILL.md` antes de abrir e antes de cada push que muda código.
  **Nunca escrever "@codex"** em PR, comentário ou commit.
- Import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. `biome check --write` só nos caminhos tocados.
- Domínio em português, infraestrutura em inglês, todo texto para o usuário em português.
- Todo usecase com `auditoria = 'registra'` ganha a entrada dele em `shared/auditoria/acoes.ts` (`DADOS_POR_ACAO`),
  sem CPF, token, e-mail, URL de sessão nem imagem.
- **PR com migration só mescla depois de a migration estar em produção** (CLAUDE.md, "Enquanto o Actions estiver
  parado"): `bun scripts/release/manual.ts` de dentro de `packages/api`, na branch da PR atualizada com a `main`, com
  `RELEASE_DATABASE_URL` no pooler de sessão (5432) com a CA (`?sslmode=verify-full&sslrootcert=/tmp/supabase-ca.crt`)
  e `EXPECT_MIGRATION=<tag>`. Primeiro `DRY_RUN=true`, depois a rodada de verdade. **Aplicar em produção precisa do ok
  do Gabriel.** O merge espera a saída 0.
- O Render publica a `main` sozinho. Conferir `curl -s https://dw-aprova-z2lo.onrender.com/version` antes de mesclar.
- `APP_DO_CLIENTE_ABERTO` não muda nesta frente. Sem `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` e `DIDIT_WEBHOOK_SECRET`,
  produção fica como hoje (explorar com a faixa "Em breve").
- A Vercel publica só a `main`, no site e no app.
- Portas do app: dev 3300, Storybook 6007, e2e pela `APP_E2E_PORTA_BASE` (app, API, Supabase de mentira, leitor do
  código = base, +1, +2, +3). Implementador 3310, revisor 3320, testes 3330. Nunca 3000/3100/3200–3202.
- O app é desenhado em 390 × 844, sem rolagem horizontal, com `env(safe-area-inset-*)`.
- Divergência da régua se resolve com token, nunca com valor arbitrário do Tailwind (`p-[18px]`).
- Textos para o usuário, iguais em todo lugar onde aparecem:
  - 04A, aceite: "Autorizo a DW e a Didit a usar a foto do meu documento e do meu rosto só para confirmar que sou eu."
  - Espera: "Estamos confirmando sua identidade".
  - Faixa de `EM_ANALISE`: "Estamos analisando seus documentos. A gente avisa por e-mail quando sair."
  - Faixa de `RECUSADA`: "Por enquanto não conseguimos concluir a sua pré-aprovação. Sua corretora vai falar com você."
  - Faixa de identidade sem a Didit (já existe): "Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis."

## Review Focus

1. **O webhook e a consulta do app chegam juntos com a mesma decisão.** Uma aplicação só: um `RG_CPF`, uma transição,
   um evento "decidida". A segunda vê a sessão decidida e apaga o arquivo que subiu. Teste na Task 8.
2. **A Didit aprova, mas a imagem do documento não baixa** (link vencido ou rede). A jornada não anda sem o documento:
   a decisão não é gravada, e a próxima consulta ou o próximo aviso tentam de novo. Teste na Task 8.
3. **A Didit aprova sem `front_image`.** O cliente não fica preso na espera: vira `DOCUMENTO_NAO_CONFIRMADO` e refaz
   (Ruling P8). Teste na Task 8.
4. **O cliente fecha o modal da Didit ou recarrega no meio.** Volta à 04A sem erro. Abrir de novo reaproveita a
   sessão inacabada e não conta duas vezes no limite. Testes nas Tasks 7 e 24.
5. **Toque duplo ou recarga no 05F depois de mandar para a análise.** O segundo `POST /jornada/analise` devolve o
   estado sem erro, e o app segue para a espera. Teste na Task 15.

Também:
- o aviso da Didit de uma sessão que a API não conhece responde 200 e não faz nada (senão a Didit repete); teste na
  Task 9;
- a devolução reenviada pelo app não fica aberta nem na 05I nem na fila do Hub (P16); testes nas Tasks 13, 14 e 17;
- o app instalado antes da troca dos termos continua entrando (P17); teste na Task 33.

## Rulings do plano (decididos aqui, contra a spec ou além dela)

- **P1.** O e2e liga o Mock pelo leitor do `api-percurso.ts`, e não por uma "rota só de teste" num registry de
  integração: o `api-percurso` roda o registry `real`, e o leitor já é a porta só de teste (frente 3). O Mock entra só
  com `PROVA_DE_VIDA_MOCK=1` e nasce desligado (`configurado = false`), para o e2e da frente 3 seguir igual. Custo se
  errado: nenhum em produção.
- **P2.** `enviarParaAnalise` passa a aceitar também `TIPO_RENDA_ESCOLHIDO` (com a lista completa), em vez de
  generalizar o `rendaInformada`. Cobre a volta da R4 e a troca de renda para informal antes do envio. Custo: uma
  transição a mais.
- **P3.** O bloco "Pré-aprovação do app" do Hub é desenhado no `design/dw-hub.pen`, que é o pen do Hub e tem a régua
  dele. O pen do app recebe só as telas do app. Custo: mover um quadro.
- **P4.** Entra `GET /pre-aprovacoes/:clienteId`: a ficha do cliente precisa de um cliente só, e a spec lista só a
  fila.
- **P5.** A trava mantém o código `CREDITO_NAO_LIBERADO` (spec), mas com `publicDetails = { motivo: 'PRE_APROVACAO' }`,
  e as leituras do Hub ganham `preAprovacaoPendente`. Sem isso o Hub diria "o lead ainda não foi liberado".
- **P6.** A PR F sai em duas: **F1** só com o envio de arquivo (Task 27) e **F2** com o resto. A F1 destrava a PR E da
  task 31, que reusa o componente.
- **P7.** `baixarDocumento(sessaoId)` em vez de `baixarDocumento(decisao)`: o adaptador relê a decisão para ter links
  novos (são de vida curta).
- **P8.** `Approved` sem `front_image` vira `DOCUMENTO_NAO_CONFIRMADO` (`faceFalhou()`), em vez de esperar para
  sempre.
- **P9.** A `prova_de_vida` ganha `consultada_em`: a consulta de no máximo uma vez a cada 5 s por sessão precisa de
  uma hora gravada.
- **P10.** A decisão da Didit entra na `Jornada` por um método só, `identidadeDecidida(confirmada)`, que faz
  `documentoEnviado()` e `faceConfirmada()` ou `faceFalhou()` e aceita começar em `PODE_CONTINUAR`,
  `DOCUMENTO_ENVIADO` ou `FACE_FALHOU`. É o "documentoEnviado e em seguida faceConfirmada ou faceFalhou" da spec, num
  lugar só.
- **P11.** A consulta da decisão (`GET /identidade/sessao`) e o webhook são usecases `somente-leitura` que chamam o
  `AplicarDecisaoDaIdentidade` (`registra`) só quando a decisão é final. Assim a consulta de 3 em 3 s não enche a
  auditoria.
- **P12.** A rotina diária também consulta a decisão das sessões sem decisão há mais de uma hora, além de tentar de
  novo a exclusão. É o "não depender só do webhook" para quem fechou o app.
- **P13.** A migration é a `0075_prova_de_vida` se o número estiver livre. Se outra PR mesclar uma 0075 antes,
  regenerar com o próximo número (Task 5, passo 6).
- **P14.** O botão da 04H é "Falar com a DW" e abre o WhatsApp geral da DW (`WHATSAPP_DA_DW`), e não "Falar com
  minha corretora": a API não dá ao app o contato do corretor (frente 3, R3). Custo: um texto no pen.
- **P15.** O app só ganha as rotas da pré-aprovação na PR F. Até lá (entre a E e a F), a jornada depois da identidade
  cai no explorar. Não afeta produção: a identidade só liga depois da PR H.
- **P16.** O envio do app fecha a devolução da pré-aprovação, pelo mesmo pareamento do `ConfirmarAnexo`
  (`devolucoesEmAberto`): por tipo, um a um, só o que nasceu depois da devolução, e só para devolução de documento
  **sem** negociação. Sem isso, a fila de correções do Hub mostraria "Corrigir" para sempre. A devolução de documento
  da negociação (inclusive o `RG_CPF`) continua fechando só com o anexo do corretor (ruling I8 da task 31); a R4, com a
  Didit de novo, vale só na pré-aprovação. Teste na Task 13 (Steps 6–8) e na Task 17.
- **P17.** A troca dos termos para `2026-11` não trava o app de antes. Na entrada (identificação e verificação do
  código) a API aceita `2026-10` e `2026-11` (`versaoAceitaNaEntrada`); só o aceite do rosto, na 04A
  (`POST /identidade/sessao`), exige a vigente, que é onde a biometria entra. O app que já está instalado segue
  entrando e vê o explorar (ele não tem a 04A); o app novo manda sempre a vigente. Na 04A, `TERMOS_DESATUALIZADOS`
  vira "Os termos mudaram. Atualize o aplicativo para continuar." (o caso de uma troca futura com o APK velho).
  Testes na Task 33 e na Task 25.
- **P18.** A fila das pré-aprovações abre por um cartão na Visão geral do corretor e do Gerente, e não por um item novo
  no menu: o menu está em toda tela do Hub, e mudar o menu mudaria o alvo da régua de todas elas. Custo: um clique a
  mais para chegar à fila.

## Mapa de arquivos

**Pen (PR A)**
- Modify `design/dw-aprova-e-hub.pen`, Create `design/telas-app/*.png` (alvos das telas do app).
- Modify `design/dw-hub.pen`, Create `design/telas/*.png` (alvo do bloco do Hub).
- Modify `packages/app/fidelity.config.json` (grupos `app-identidade` e `app-preaprovacao`) e `fidelity.config.json`
  da raiz (grupo `hub-preaprovacao`).

**API (PRs B, C, D)**
```
packages/api/src/shared/provaDeVida/
  ProvaDeVidaProvider.ts   a porta e os tipos da decisão (zod)
  ProvaDeVidaErrors.ts     os códigos
  assinatura.ts            HMAC-SHA256 do aviso, comum ao Mock e à Didit
  ProvaDeVidaNaoConfigurada.ts  MockProvaDeVidaProvider.ts  DiditProvaDeVidaProvider.ts (PR D)  index.ts
packages/api/src/identidade/                   módulo novo (alias @identidade já coberto pelo "@*")
  entities/SessaoDeIdentidade.ts (+ .test.ts)
  objects/pdfDoDocumento.ts (+ .test.ts)  objects/limites.ts  objects/index.ts
  errors/index.ts
  repositories/{SessaoDeIdentidadeRepository,DrizzleSessaoDeIdentidadeRepository,MockSessaoDeIdentidadeRepository,index}.ts
  usecases/{AbrirSessaoDeIdentidade,AplicarDecisaoDaIdentidade,ConsultarSessaoDeIdentidade,ReceberAvisoDaDidit,
            ConferirSessoesDeIdentidade (PR D),index}.ts (+ testes)
  handlers/{external.ts,index.ts}   middlewares/avisoDaDidit.ts
  registry.ts
packages/api/src/shared/db/drizzle/schema/provaDeVida.ts  (+ index.ts)  migrations/0075_prova_de_vida.sql
packages/api/src/shared/storage/{DocumentoStorage,SupabaseDocumentoStorage,MockDocumentoStorage}.ts  — `enviar`
packages/api/src/jornada/entities/Jornada.ts (+ .test.ts)
packages/api/src/jornada/usecases/{ObterJornada,InformarRenda,EnviarParaAnalise,CriarConta,
            ListarPreAprovacoes,ObterPreAprovacao,AprovarDocumentoDaPreAprovacao,DevolverDocumentoDaPreAprovacao,
            RecusarPreAprovacao,LiberarPreAprovacaoRecusada,avaliarPreAprovacao,avisoDaPreAprovacao}.ts
packages/api/src/jornada/handlers/{external.ts,internal.ts,index.ts}  jornada/errors/index.ts  jornada/registry.ts
packages/api/src/documento/objects/PrimeiraLevaDoApp.ts (+ .test.ts)
packages/api/src/documento/usecases/{EnviarDocumentoDoOnboarding,ConfirmarDocumentoDoOnboarding}.ts
packages/api/src/negociacao/objects/exigirCreditoLiberado.ts  negociacao/usecases/{IniciarNegociacao,AbrirNegociacaoDireta}.ts
packages/api/src/hub/repositories/{LeiturasDoHub,DrizzleLeiturasDoHub,DrizzleLeiturasDoCorretor}.ts
packages/api/src/hub/usecases/{DetalheDoCliente,NovaNegociacao}.ts
packages/api/src/rotina/usecases/RodarRotinaDiaria.ts (PR D)
packages/api/src/shared/auditoria/acoes.ts  packages/api/src/shared/registry.ts  packages/api/src/index.ts
packages/api/tests/support/semear.ts (TABELAS)
packages/api/scripts/api-percurso.ts  packages/api/scripts/app-e2e/dados.ts (PR E)
```

**App (PRs E e F)** — em `packages/app/`:
```
src/api/{rotasDaApi.ts,tipos.ts,erros.ts}  src/contexto.ts  src/lib/telas.ts (+ .test.ts)
src/identidade/{verificacao.ts,verificacaoDidit.ts,espera.ts (+ .test.ts)}
src/lib/envio.ts (+ .test.ts)  src/ui/EnvioDeArquivo.tsx (+ .stories.tsx)     ← PR F1, a 31 reusa
src/telas/{Identidade,EsperaDaIdentidade,IdentidadeConfirmada,IdentidadeNaoConfirmada,
           PreAprovacaoIntro,TipoDeRenda,Contracheques,Comprovante,ResumoDosDocumentos,EmAnalise,
           DocumentoDevolvido,PreAprovacaoAprovada,CriarConta,PreAprovacaoRecusada}.tsx (+ .stories.tsx)
src/rotas/{identidade.tsx,preaprovacao.tsx}  src/rotas/arvore.tsx (duas linhas)
src/telas/Explorar.tsx (a faixa vem do `estado`)
capacitor.config.ts  android/app/src/main/AndroidManifest.xml  vercel.json  package.json
e2e/{identidade.spec.ts,preaprovacao.spec.ts,apoio.ts}  playwright.config.ts
```

**Site (PRs G e H)**
```
packages/site/components/hub/corretor/PreAprovacao.tsx (+ stories, test)
packages/site/components/hub/corretor/conectadas/PreAprovacaoConectada.tsx
packages/site/app/dwhub/(protegido)/pre-aprovacoes/page.tsx  + o cartão nas Visões gerais do corretor e do Gerente (P18)
packages/site/lib/hub/preAprovacao.ts (+ .test.ts)  lib/hub/negociacaoDoCliente.ts  lib/hub/novaNegociacao.ts
packages/site/components/termos/Termos.tsx (PR H)
```

## Em paralelo com a task 31

O pipeline roda a 29 e a 31 ao mesmo tempo, com um implementador para cada. O que pode andar junto e o que espera:

| 29 (este plano) | 31 | Regra |
|---|---|---|
| PR A (pen do app) | PR C (pen) | **Em série no mesmo `.pen`:** a C da 31 só começa depois da A da 29 mesclada. |
| PRs B, C, D (API) | PRs A e B (API) | **Em paralelo.** Os dois mexem em `documento/handlers/external.ts` (uma rota cada) e em `shared/auditoria/acoes.ts`: quem mescla por último faz o rebase e junta as linhas. |
| PR B (migration 0075) | sem migration | Se a 31 ganhar migration no caminho, a P13 vale. |
| PR F1 (envio de arquivo) | PR E (Meus documentos) | **A E da 31 espera a F1 mesclada.** O implementador da 29 faz a F1 logo depois da E. |
| PRs E, F2 (app) | PRs D, E, F (app) | **Em paralelo.** Os dois acrescentam uma linha em `src/rotas/arvore.tsx`, `src/api/rotasDaApi.ts`, `src/api/tipos.ts`, `src/api/erros.ts` e `fidelity.config.json`; o resto fica em arquivos próprios. A barra de baixo é da 31: a 29 não a mexe. |
| PR G (Hub) | — | Livre. |
| PR H (termos) | PR G (registro) | O registro de cada task é dela; o BACKLOG recebe uma linha de cada, e quem mescla por último faz o rebase. |

Banco local: as duas usam o 5437. A trava do 5437 vale entre os dois implementadores e os agentes de teste.

---
## PR A — `feat/task-29-f4-a-desenho`

Worktree `.worktrees/task-29-f4-a`, branch a partir da `origin/main`. **Só mescla com o ok do Gabriel no desenho, dado na
PR.** A PR C da task 31 (pen) espera esta mesclada.

Antes de começar, ler as memórias do pen: o Pencil só grava no Save manual; frame novo só renderiza com os filhos
inline no `children` do Insert; cópia com os mesmos ids contamina o documento aberto. Conferir com o original fechado
e exportar com o Pen aberto no `.pen` certo.

### Task 1: As telas do app no pen

**Files:**
- Modify: `design/dw-aprova-e-hub.pen`
- Create: `design/telas-app/<id>.png` (um por alvo novo ou mudado)
- Modify: `packages/app/fidelity.config.json`

**Interfaces:**
- Produces: os ids dos nós que as Tasks 25, 28 e 29 usam em `parameters.fidelity = { pen }`, escritos na descrição da
  PR numa tabela "tela → id". Os ids que já existem ficam: `qiImT` (04A), `xfsxh` (04E), `w6KKiH` (04G), `kiKGu` (04H),
  `FEnhe` (05A), `t72xN7` (05B), `p1ToRR` (05C), `tNssP` (05E), `IZFI6` (05F), `oSDlw` (05G), `Wq5C9` (05H),
  `CONNP` (05I), `qRJer` (05J), `aQA7X` (05K), `b5q7L` (13 com faixa).

- [ ] **Step 1: Ler os nós que mudam**

Run (de `packages/app`, com o Pen aberto no `design/dw-aprova-e-hub.pen`):
`for id in qiImT xfsxh kiKGu p1ToRR IqsYK tNssP IZFI6 CONNP qRJer aQA7X b5q7L; do bun fidelity:pen node $id --depth 2; done`
Expected: o texto de cada tela, que as mudanças abaixo trocam.

- [ ] **Step 2: Mudar as telas, no estilo das 04 · CPF e 08 · Cadastro**

| Tela | Mudança |
|---|---|
| 04A `qiImT` | Linha de aceite com caixa, abaixo do texto: "Autorizo a DW e a Didit a usar a foto do meu documento e do meu rosto só para confirmar que sou eu." Apoio: "A verificação abre numa tela da Didit, a empresa que confere documento e rosto para a DW." Botão "Começar" na variante bloqueada até a caixa marcada (dois estados: `qiImT` sem marca e uma variante nova marcada). |
| 04E `xfsxh` | Vira a espera nossa: título "Estamos confirmando sua identidade", apoio "Leva poucos segundos. Não feche o aplicativo.", o círculo do C2 · Câmera facial sem câmera (só o anel girando, do componente `J5NLw3`). Variante "demorou": "Ainda estamos confirmando. A gente avisa por e-mail quando sair." com o botão "Ver os imóveis". |
| 04H `kiKGu` | Três variantes: **rosto** ("Não conseguimos confirmar seu rosto" · "Costuma ser a luz. Tente num lugar claro, sem óculos escuros nem boné." · "Tentar de novo" e "Falar com a DW"); **documento** ("Não conseguimos ler seu documento" · "Use o RG ou a CNH, com a foto à vista e sem reflexo." · os mesmos dois botões); **esgotado** ("Você já tentou muitas vezes hoje" · "Fale com a DW pelo WhatsApp para continuar." · só "Falar com a DW"). O botão abre o WhatsApp geral da DW (plano P14). |
| 04B `zheKP`, 04C `THjnw`, 04D `DqZ8O`, 04F `tPzw6` | Saem do fluxo (são da Didit). Mover para a área de fora de uso, junto das 08–12. |
| 05C `p1ToRR` | "Seus dois últimos contracheques". Lista com duas vagas (C2 · Item Documento `cX8y8`), cada uma com "Enviar" ou "Enviado". |
| 05D `IqsYK` | Sai do fluxo (o informal não manda nada na entrada). Área de fora de uso. |
| 05E `tNssP` | "Comprovante de residência" · "Uma conta dos últimos três meses, com o seu endereço." Uma vaga. |
| 05F `IZFI6` | "Tudo pronto" · resumo com três linhas: "Documento de identidade · confirmado", "Contracheques · 2 enviados" (ou "Renda informal · sem documento agora"), "Comprovante de residência · enviado". Botão "Mandar para a análise". |
| 05I `CONNP` | Título "Um documento precisa ser reenviado" e uma linha por documento devolvido, com o nome e o motivo que vêm da API. Botão "Reenviar". |
| 05J `qRJer` | Texto da recusa: "Por enquanto não conseguimos concluir a sua pré-aprovação" · "Isso não é o fim. Sua corretora vai falar com você." · "Ver os imóveis". |
| 05K `aQA7X` | "Falta pouco para criar seu acesso" · campos "Seu nome" e "Seu WhatsApp" (C2 · Campo `O7k1C`) · "Criar meu acesso". Sai a lista de quatro passos. |
| 13 `b5q7L` | Duas variantes novas da faixa (C2 · Aviso `J5DP1Q`): a de `EM_ANALISE` e a de `RECUSADA`, com os textos das Global Constraints; a de `RECUSADA` com o "Ver detalhes" que abre a 05J. |

Os textos de cada tela são os da coluna; o que a tabela não diz fica como está no pen.

- [ ] **Step 3: Salvar, reabrir e conferir**

Salvar no Pen (Cmd+S), fechar, reabrir o `.pen` e ler de novo os nós do Step 1. Expected: os textos novos, e os
quadros 04B, 04C, 04D, 04F e 05D na área de fora de uso.

- [ ] **Step 4: Exportar os alvos**

Run (de `packages/app`): `for id in <cada id novo ou mudado>; do bun fidelity:pen export $id; done`
Expected: um `design/telas-app/<id>.png` por tela, em escala 1.

- [ ] **Step 5: Os grupos da régua**

Em `packages/app/fidelity.config.json`, acrescentar depois de `app-explorar`:

```json
		"app-identidade": [
			{ "node": "qiImT", "label": "04A · Identidade — por que confirmar" },
			{ "node": "<id da 04A marcada>", "label": "04A · Identidade — aceite marcado" },
			{ "node": "xfsxh", "label": "04E · Espera da identidade" },
			{ "node": "<id da espera demorou>", "label": "04E · Espera — demorou" },
			{ "node": "w6KKiH", "label": "04G · Identidade confirmada" },
			{ "node": "kiKGu", "label": "04H · Não confirmado — rosto" },
			{ "node": "<id 04H documento>", "label": "04H · Não confirmado — documento" },
			{ "node": "<id 04H esgotado>", "label": "04H · Tentativas esgotadas" }
		],
		"app-preaprovacao": [
			{ "node": "FEnhe", "label": "05A · Pré-aprovação — introdução" },
			{ "node": "t72xN7", "label": "05B · Tipo de renda" },
			{ "node": "p1ToRR", "label": "05C · Contracheques" },
			{ "node": "tNssP", "label": "05E · Comprovante de residência" },
			{ "node": "IZFI6", "label": "05F · Tudo pronto" },
			{ "node": "oSDlw", "label": "05G · Em análise" },
			{ "node": "Wq5C9", "label": "05H · Aprovada" },
			{ "node": "CONNP", "label": "05I · Documento devolvido" },
			{ "node": "qRJer", "label": "05J · Recusada" },
			{ "node": "aQA7X", "label": "05K · Criar meu acesso" },
			{ "node": "<id 13 faixa em análise>", "label": "13 · Explorar — em análise" },
			{ "node": "<id 13 faixa recusada>", "label": "13 · Explorar — recusada" }
		]
```

Os `<id …>` são os ids que o Pen deu às variantes novas no Step 2; trocar antes do commit (a PR não sai com `<`).

- [ ] **Step 6: Commit e PR**

```bash
git add design/dw-aprova-e-hub.pen design/telas-app packages/app/fidelity.config.json
git commit -m "design(app): identity, pre-approval and account screens for task 29 front 4"
```

PR com a tabela "tela → id", uma imagem de cada tela mudada e a frase "Só mescla com o ok do Gabriel no desenho".

### Task 2: O bloco "Pré-aprovação do app" no pen do Hub

**Files:**
- Modify: `design/dw-hub.pen`
- Create: `design/telas/<id>.png`
- Modify: `fidelity.config.json` (raiz)

**Interfaces:**
- Produces: os ids do bloco na ficha do cliente e da fila, usados pela Task 31 e pela Task 32.

- [ ] **Step 1: Desenhar no estilo da B16 (ficha do cliente) e da aba Documentos**

- **Bloco na ficha do cliente (B16), acima das abas, só quando há pré-aprovação em análise:** título "Pré-aprovação do
  app", apoio "O cliente mandou os documentos pelo app. Revise para liberar a negociação.", uma linha por documento do
  conjunto (nome, "Ver", "Aprovar", "Devolver"), e no pé "Recusar a pré-aprovação" (link de perigo). Estados da linha:
  aguardando, aprovado (selo verde), devolvido (selo âmbar com o motivo).
- **Variante recusada, só para o Gerente:** "Pré-aprovação recusada em <data>" · motivo · "Liberar depois da
  conversa".
- **Cartão "Pré-aprovações para revisar (N)"** na Visão geral do corretor (B01) e do Gerente (A01), que abre a fila
  (plano P18: fora do menu, que está em toda tela do Hub).
- **Fila "Pré-aprovações"** (página nova): tabela com cliente, enviada em e número de documentos aguardando; a linha
  leva à ficha.

- [ ] **Step 2: Salvar, reabrir, exportar**

Run (da raiz, com o Pen aberto no `design/dw-hub.pen`): `bun fidelity:pen export <id>` para o bloco, a variante e a
fila. Expected: `design/telas/<id>.png`.

- [ ] **Step 3: O grupo da régua do Hub**

No `fidelity.config.json` da raiz, em `groups`, acrescentar:

```json
		"hub-preaprovacao": [
			{ "node": "<id do bloco>", "label": "B16 · Pré-aprovação do app" },
			{ "node": "<id da variante recusada>", "label": "B16 · Pré-aprovação recusada (Gerente)" },
			{ "node": "<id da fila>", "label": "Pré-aprovações · fila" },
			{ "node": "<id do cartão>", "label": "Visão geral · cartão das pré-aprovações" }
		]
```

- [ ] **Step 4: Commit**

```bash
git add design/dw-hub.pen design/telas fidelity.config.json
git commit -m "design(hub): app pre-approval block and queue"
```

A PR A leva as Tasks 1 e 2 juntas: o Gabriel aprova tudo de uma vez.

---
## PR B — `feat/task-29-f4-b-identidade-api`

Worktree `.worktrees/task-29-f4-b`, branch a partir da `origin/main`. Anda em paralelo com a PR A.

**Esta PR tem a migration `0075_prova_de_vida`. Ela só mescla depois de a migration estar em produção**, pelo
`scripts/release/manual.ts` com `EXPECT_MIGRATION=0075_prova_de_vida` (ou o nome que a P13 der), primeiro com
`DRY_RUN=true`. **Aplicar em produção precisa do ok do Gabriel**: o aprovador pede na PR e espera. A migration só cria
tabela e índices (o verificador classifica como `auto`).

### Task 3: A jornada aceita a decisão da Didit, a análise com comprovante e as saídas novas

**Files:**
- Modify: `packages/api/src/jornada/entities/Jornada.ts`
- Modify: `packages/api/src/jornada/entities/Jornada.test.ts`
- Modify: `packages/api/src/jornada/usecases/{ObterJornada,AvaliarCreditoDaJornada,AplicarResultadoDeCredito}.ts` (só a chamada de `telaAtual`)
- Modify: `CLAUDE.md` (seção "Estados de passagem e telas do app")

**Interfaces:**
- Produces (na `Jornada`):
  - `get aguardaIdentidade(): boolean` — estado em `PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` ou `FACE_FALHOU`;
  - `identidadeDecidida(confirmada: boolean): void` — P10;
  - `enviarParaAnalise(renda: TipoRenda | null, comprovanteEnviado: boolean): void`;
  - `preAprovacaoPendente(contrachequesDevolvidos: number): void`;
  - `identidadeDevolvida(contrachequesDevolvidos: number): void`;
  - `liberadaDepoisDaRecusa(): void`;
  - `telaAtual(): TelaId` (sem a renda).

- [ ] **Step 1: Escrever os testes**

Em `Jornada.test.ts`:
- trocar toda chamada `telaAtual(<renda>)` por `telaAtual()`;
- trocar `enviarParaAnalise(<renda>)` por `enviarParaAnalise(<renda>, true)`;
- trocar `preAprovacaoPendente()` por `preAprovacaoPendente(1)`;
- nos testes da frente 2 que esperavam `TelaId.EXPLORAR` com a lista de contracheques completa ("o informal não tem
  documento…", "o formal e as duas rendas completam…", "contracheque confirmado com a renda já informal…", "formal no
  app e informal no Hub…", "a renda trocada no Hub…"), esperar `TelaId.DOCUMENTOS_CLT`: agora ainda faltam o
  comprovante e o envio para a análise. Nos títulos, trocar "ele vai explorar" por "ele segue na lista".

Acrescentar no fim do `describe('Jornada')`:

```ts
	describe('identidade pela Didit (task 29, frente 4)', () => {
		const liberada = () => {
			const j = novaJornada()
			j.liberadaSemConsulta()
			return j
		}

		it('a decisão confirmada leva de PODE_CONTINUAR a IDENTIDADE_CONFIRMADA de uma vez', () => {
			const j = liberada()
			j.identidadeDecidida(true)
			expect(j.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('a decisão recusada leva a FACE_FALHOU', () => {
			const j = liberada()
			j.identidadeDecidida(false)
			expect(j.estado).toBe(EstadoJornada.FACE_FALHOU)
		})

		it('depois de uma recusa, a sessão nova pode confirmar ou recusar de novo', () => {
			const j = liberada()
			j.identidadeDecidida(false)
			j.identidadeDecidida(false)
			expect(j.estado).toBe(EstadoJornada.FACE_FALHOU)
			j.identidadeDecidida(true)
			expect(j.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('a jornada parada em DOCUMENTO_ENVIADO (rodada antiga) também aceita a decisão', () => {
			const j = liberada()
			j.documentoEnviado()
			j.identidadeDecidida(true)
			expect(j.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		})

		it('só quem espera a identidade aceita a decisão', () => {
			expect(() => novaJornada().identidadeDecidida(true)).toThrow(BaseError)
			expect(() => ateIdentidadeConfirmada().identidadeDecidida(true)).toThrow(BaseError)
		})

		it('aguardaIdentidade só nos três estados da identidade', () => {
			const esperam = new Set([
				EstadoJornada.PODE_CONTINUAR,
				EstadoJornada.DOCUMENTO_ENVIADO,
				EstadoJornada.FACE_FALHOU,
			])
			for (const estado of Object.values(EstadoJornada)) {
				const j = Jornada.restore({ id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60', clienteId: CLIENTE_ID, estado, documentosEnviados: 0 })
				expect(j.aguardaIdentidade).toBe(esperam.has(estado))
			}
		})

		it('DOCUMENTO_ENVIADO volta à 04A, e não à 04D, que agora é da Didit', () => {
			const j = liberada()
			j.documentoEnviado()
			expect(j.telaAtual()).toBe(TelaId.IDENTIDADE_INTRO)
		})
	})

	describe('análise com o comprovante (task 29, frente 4)', () => {
		it('sem o comprovante não vai para a análise, mesmo com os contracheques', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda()
			j.registrarDocumentoDeRenda()
			expect(() => j.enviarParaAnalise(TipoRenda.FORMAL, false)).toThrow(BaseError)
		})

		it('o informal vai para a análise só com o comprovante', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.INFORMAL)
			j.enviarParaAnalise(TipoRenda.INFORMAL, true)
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('com a lista completa, vai para a análise também de TIPO_RENDA_ESCOLHIDO (P2)', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			// a renda trocada para informal antes de qualquer contracheque: nada a enviar
			j.enviarParaAnalise(TipoRenda.INFORMAL, true)
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('TIPO_RENDA_ESCOLHIDO e DOCUMENTOS_PENDENTES ficam na 05C mesmo com os contracheques completos', () => {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(TipoRenda.FORMAL)
			j.registrarDocumentoDeRenda()
			j.registrarDocumentoDeRenda()
			expect(j.telaAtual()).toBe(TelaId.DOCUMENTOS_CLT)
		})
	})

	describe('saídas da análise (task 29, frente 4)', () => {
		it('pendente desconta só os contracheques devolvidos', () => {
			const j = ateEmAnalise()
			j.preAprovacaoPendente(0)
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
			expect(j.documentosEnviados).toBe(2)
			const k = ateEmAnalise()
			k.preAprovacaoPendente(2)
			expect(k.documentosEnviados).toBe(0)
		})

		it('o documento de identidade devolvido volta a PODE_CONTINUAR, com os contracheques mantidos (R4)', () => {
			const j = ateEmAnalise()
			j.identidadeDevolvida(0)
			expect(j.estado).toBe(EstadoJornada.PODE_CONTINUAR)
			expect(j.documentosEnviados).toBe(2)
			j.identidadeDecidida(true)
			j.rendaInformada(TipoRenda.FORMAL)
			j.enviarParaAnalise(TipoRenda.FORMAL, true)
			expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
		})

		it('a identidade devolvida junto com um contracheque desconta o contracheque', () => {
			const j = ateEmAnalise()
			j.identidadeDevolvida(1)
			expect(j.documentosEnviados).toBe(1)
		})

		it('identidade devolvida só sai de EM_ANALISE', () => {
			expect(() => ateIdentidadeConfirmada().identidadeDevolvida(0)).toThrow(BaseError)
		})

		it('a recusa vai ao explorar, sem tela de espera (task 85)', () => {
			const j = ateEmAnalise()
			j.preAprovacaoRecusada()
			expect(j.telaAtual()).toBe(TelaId.EXPLORAR)
		})

		it('o Gerente libera a recusada depois da conversa: CONTA_LIBERADA de uma vez (R3)', () => {
			const j = ateEmAnalise()
			j.preAprovacaoRecusada()
			j.liberadaDepoisDaRecusa()
			expect(j.estado).toBe(EstadoJornada.CONTA_LIBERADA)
		})

		it('a liberação só vale para a recusada, e a aprovação comum não sai da recusa', () => {
			expect(() => ateEmAnalise().liberadaDepoisDaRecusa()).toThrow(BaseError)
			const j = ateEmAnalise()
			j.preAprovacaoRecusada()
			expect(() => j.preAprovacaoAprovada()).toThrow(BaseError)
		})
	})
```

Os auxiliares `ateIdentidadeConfirmada` e `ateEmAnalise` do topo do arquivo passam a usar o caminho novo:

```ts
const ateIdentidadeConfirmada = () => {
	const j = novaJornada()
	j.serasaLiberou()
	j.identidadeDecidida(true)
	return j
}

const ateEmAnalise = () => {
	const j = ateIdentidadeConfirmada()
	j.rendaInformada(TipoRenda.FORMAL)
	for (let i = 0; i < 2; i++) j.registrarDocumentoDeRenda()
	j.enviarParaAnalise(TipoRenda.FORMAL, true)
	return j
}
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/jornada/entities/Jornada.test.ts`
Expected: FAIL — `identidadeDecidida is not a function` e as asserções de `telaAtual` com a tela antiga.

- [ ] **Step 3: Implementar**

Em `Jornada.ts`, a tabela de transições inteira passa a ser:

```ts
const TRANSICOES: Record<EstadoJornada, EstadoJornada[]> = {
	[EstadoJornada.CPF_INFORMADO]: [EstadoJornada.PODE_CONTINUAR, EstadoJornada.BLOQUEADO_CORRETOR],
	[EstadoJornada.PODE_CONTINUAR]: [EstadoJornada.DOCUMENTO_ENVIADO],
	[EstadoJornada.BLOQUEADO_CORRETOR]: [EstadoJornada.PODE_CONTINUAR],
	[EstadoJornada.DOCUMENTO_ENVIADO]: [EstadoJornada.FACE_CONFIRMADA, EstadoJornada.FACE_FALHOU],
	// a sessão nova da Didit depois de uma recusa passa de novo pelo documento (frente 4)
	[EstadoJornada.FACE_FALHOU]: [EstadoJornada.FACE_CONFIRMADA, EstadoJornada.DOCUMENTO_ENVIADO],
	[EstadoJornada.FACE_CONFIRMADA]: [EstadoJornada.IDENTIDADE_CONFIRMADA],
	[EstadoJornada.IDENTIDADE_CONFIRMADA]: [EstadoJornada.TIPO_RENDA_ESCOLHIDO],
	// com a lista completa, a análise também sai daqui (plano da frente 4, P2)
	[EstadoJornada.TIPO_RENDA_ESCOLHIDO]: [EstadoJornada.DOCUMENTOS_PENDENTES, EstadoJornada.EM_ANALISE],
	[EstadoJornada.DOCUMENTOS_PENDENTES]: [EstadoJornada.DOCUMENTOS_PENDENTES, EstadoJornada.EM_ANALISE],
	// o documento de identidade devolvido refaz a identidade (frente 4, R4)
	[EstadoJornada.EM_ANALISE]: [
		EstadoJornada.APROVADA,
		EstadoJornada.PENDENTE,
		EstadoJornada.RECUSADA,
		EstadoJornada.PODE_CONTINUAR,
	],
	[EstadoJornada.APROVADA]: [EstadoJornada.CONTA_LIBERADA],
	[EstadoJornada.PENDENTE]: [EstadoJornada.DOCUMENTOS_PENDENTES],
	// o Gerente libera depois da conversa (frente 4, R3)
	[EstadoJornada.RECUSADA]: [EstadoJornada.APROVADA],
	[EstadoJornada.CONTA_LIBERADA]: [EstadoJornada.CONTA_CRIADA],
	[EstadoJornada.CONTA_CRIADA]: [],
}
```

No mapa `TELAS`, duas linhas mudam:

```ts
	// a captura do documento e do rosto é da Didit (frente 4): parada aqui, a jornada volta à 04A
	[EstadoJornada.DOCUMENTO_ENVIADO]: TelaId.IDENTIDADE_INTRO,
	// esperando a conversa com a corretora, o cliente vê os imóveis (task 85); a faixa do app diz o resto
	[EstadoJornada.RECUSADA]: TelaId.EXPLORAR,
```

O `telaAtual` perde a renda e a regra "lista completa → explorar" da frente 2 (agora ainda faltam o comprovante e o
envio). O docstring dele diz isso:

```ts
	/**
	 * A tela de cada estado. Esperando outra pessoa, a tela é a de explorar os imóveis (task 85). Desde a frente 4, a
	 * lista de contracheques completa não leva mais ao explorar: o cliente ainda manda o comprovante e envia para a
	 * análise, na 05C → 05E → 05F, e quem diz o sub-passo ao app são os campos do `GET /jornada`.
	 */
	telaAtual(): TelaId {
		return TELAS[this.estadoAtual]
	}
```

Os métodos novos e os que mudam (no lugar dos de hoje, mesma ordem do arquivo):

```ts
	/** Os estados em que o cliente ainda confirma a identidade (04A–04H). */
	get aguardaIdentidade(): boolean {
		return ESPERAM_IDENTIDADE.has(this.estadoAtual)
	}

	/**
	 * A decisão da Didit (frente 4, P10): o documento e o rosto chegam juntos, numa sessão só. Passa por
	 * `DOCUMENTO_ENVIADO` (a não ser que já esteja nele) e termina em `IDENTIDADE_CONFIRMADA` (pela transição dupla
	 * do `faceConfirmada`) ou em `FACE_FALHOU`. Quem chama salva uma vez.
	 */
	identidadeDecidida(confirmada: boolean): void {
		if (!this.aguardaIdentidade) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { estado: this.estadoAtual })
		if (this.estadoAtual !== EstadoJornada.DOCUMENTO_ENVIADO) this.documentoEnviado()
		if (confirmada) this.faceConfirmada()
		else this.faceFalhou()
	}

	/** Os contracheques da renda e o comprovante de residência (frente 4, decisão 5). */
	enviarParaAnalise(renda: TipoRenda | null, comprovanteEnviado: boolean): void {
		if (this.enviados < this.documentosExigidos(renda) || !comprovanteEnviado) {
			throw new BaseError<DomainErrors>('DOCUMENTOS_INCOMPLETOS')
		}
		this.transicionar(EstadoJornada.EM_ANALISE)
	}

	/** Só da análise: a liberação da recusada é a do Gerente (`liberadaDepoisDaRecusa`). */
	preAprovacaoAprovada(): void {
		if (this.estadoAtual !== EstadoJornada.EM_ANALISE) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.transicionar(EstadoJornada.APROVADA)
		this.transicionar(EstadoJornada.CONTA_LIBERADA)
	}

	/**
	 * Algum documento da primeira leva voltou. Só os contracheques devolvidos descontam: o comprovante não entra na
	 * contagem da jornada (frente 4).
	 */
	preAprovacaoPendente(contrachequesDevolvidos: number): void {
		this.transicionar(EstadoJornada.PENDENTE)
		this.enviados = Math.max(this.enviados - contrachequesDevolvidos, 0)
		this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
	}

	/**
	 * O documento de identidade voltou na revisão (frente 4, R4): o rosto foi comparado com ele, então a identidade
	 * recomeça numa sessão nova da Didit. A renda (do cliente) e os outros documentos ficam.
	 */
	identidadeDevolvida(contrachequesDevolvidos: number): void {
		if (this.estadoAtual !== EstadoJornada.EM_ANALISE) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.enviados = Math.max(this.enviados - contrachequesDevolvidos, 0)
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}

	/** O Gerente libera a recusada depois da conversa (frente 4, R3). Transição dupla: salva uma vez. */
	liberadaDepoisDaRecusa(): void {
		if (this.estadoAtual !== EstadoJornada.RECUSADA) throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		this.transicionar(EstadoJornada.APROVADA)
		this.transicionar(EstadoJornada.CONTA_LIBERADA)
	}
```

E, perto do topo, depois do `TELAS`:

```ts
const ESPERAM_IDENTIDADE: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.PODE_CONTINUAR,
	EstadoJornada.DOCUMENTO_ENVIADO,
	EstadoJornada.FACE_FALHOU,
])
```

Nos três chamadores, `jornada.telaAtual(<renda>)` vira `jornada.telaAtual()`
(`rg -n "telaAtual\(" packages/api/src`). Onde a renda era lida só para isso, a leitura sai; no `ObterJornada` ela
fica (vai no `tipoRenda` e no `documentosExigidos`).

No `CLAUDE.md`, na seção "Estados de passagem e telas do app", trocar a primeira frase por:

```markdown
Quando um usecase chama um dos métodos de transição dupla (`faceConfirmada()`, `preAprovacaoAprovada()`, `preAprovacaoPendente()`, `liberadaDepoisDaRecusa()`), ou o `identidadeDecidida()` da frente 4 (que passa por `DOCUMENTO_ENVIADO` e termina em `IDENTIDADE_CONFIRMADA` ou `FACE_FALHOU`), a entidade faz as transições numa chamada e persiste apenas o estado final.
```

- [ ] **Step 4: Rodar**

Run (de `packages/api`): `bun test src/jornada/entities/Jornada.test.ts`
Expected: PASS.

Run (de `packages/api`, com a trava): `bun test src/jornada src/documento src/lead src/negociacao`
Expected: PASS. Se algum teste fora daqui chamava `enviarParaAnalise`, `preAprovacaoPendente` ou `telaAtual` com a
assinatura velha, o `tsc` acusa: `bun x tsc --noEmit -p .` e corrigir cada um.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada CLAUDE.md
git commit -m "feat(api): the journey takes the identity decision and the new pre-approval exits"
```

### Task 4: A porta da prova de vida

**Files:**
- Create: `packages/api/src/shared/provaDeVida/{ProvaDeVidaProvider,ProvaDeVidaErrors,assinatura,ProvaDeVidaNaoConfigurada,MockProvaDeVidaProvider,index}.ts`
- Create: `packages/api/src/shared/provaDeVida/ProvaDeVida.test.ts`
- Modify: `packages/api/src/shared/registry.ts`

**Interfaces:**
- Produces:
  - `abstract class ProvaDeVidaProvider { readonly configurado: boolean; readonly nome: 'DIDIT' | 'MOCK'; abrirSessao({ clienteId, cpf }): Promise<SessaoAberta>; decisao(sessaoId): Promise<DecisaoDaIdentidade>; baixarDocumento(sessaoId): Promise<ImagensDoDocumento>; apagarSessao(sessaoId): Promise<void>; conferirAviso(corpoCru, cabecalhos, agora): AvisoConferido | null }`;
  - `SessaoAberta = { sessaoId: string; url: string }`;
  - `DecisaoFinalSchema` (zod) e `DecisaoFinal = { status: 'APROVADA' | 'RECUSADA' | 'EXPIRADA'; resultado: ResultadoDaIdentidade; etapas: { documento, vida, rosto: EtapaDaDecisao | null } }`;
  - `DecisaoDaIdentidade = { final: false } | ({ final: true } & DecisaoFinal)`;
  - `ResultadoDaIdentidade = 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO' | 'DOCUMENTO_NAO_CONFIRMADO' | 'EXPIRADA'`;
  - `EtapaDaDecisao = { status: string; score: number | null; riscos: string[] }`;
  - `ImagensDoDocumento = { frente: Uint8Array; verso: Uint8Array | null }`;
  - `AvisoConferido = { sessaoId: string; eventoId: string }`;
  - `ProvaDeVidaErrors = 'PROVA_DE_VIDA_NAO_CONFIGURADA' | 'PROVA_DE_VIDA_INDISPONIVEL' | 'DOCUMENTO_SEM_IMAGEM'`;
  - `assinarAviso(corpoCru, segredo): string`, `avisoAssinado(corpoCru, assinatura, horario, segredo, agora): boolean`,
    `lerAviso(corpoCru): AvisoConferido | null`, `TOLERANCIA_DO_AVISO_EM_SEGUNDOS = 300`;
  - `MockProvaDeVidaProvider` com `configurado` (mutável), `cenario`, `segredo`, `abertas`, `consultas`, `apagadas`,
    `falharAoApagar`; `SEGREDO_DO_MOCK`; `DOCUMENTO_DE_TESTE` (PNG 1×1).

- [ ] **Step 1: Escrever o teste**

`ProvaDeVida.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import {
	assinarAviso,
	avisoAssinado,
	DOCUMENTO_DE_TESTE,
	lerAviso,
	MockProvaDeVidaProvider,
	ProvaDeVidaNaoConfigurada,
	SEGREDO_DO_MOCK,
} from '.'

const agora = new Date('2026-10-19T12:00:00Z')
const segundos = String(Math.floor(agora.getTime() / 1000))
const corpo = JSON.stringify({ session_id: 's-1', event_id: 'e-1', status: 'Approved' })

describe('assinatura do aviso', () => {
	it('aceita o HMAC certo dentro de 5 minutos', () => {
		expect(avisoAssinado(corpo, assinarAviso(corpo, 'k'), segundos, 'k', agora)).toBe(true)
	})

	it('recusa outro segredo, outro corpo, horário velho e cabeçalho faltando', () => {
		const certa = assinarAviso(corpo, 'k')
		expect(avisoAssinado(corpo, assinarAviso(corpo, 'outro'), segundos, 'k', agora)).toBe(false)
		expect(avisoAssinado(`${corpo} `, certa, segundos, 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, certa, String(Number(segundos) - 301), 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, null, segundos, 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, certa, null, 'k', agora)).toBe(false)
		expect(avisoAssinado(corpo, 'zz', segundos, 'k', agora)).toBe(false)
	})

	it('lê a sessão e o evento, e nada além', () => {
		expect(lerAviso(corpo)).toEqual({ sessaoId: 's-1', eventoId: 'e-1' })
		expect(lerAviso('{}')).toBeNull()
		expect(lerAviso('não é json')).toBeNull()
	})
})

describe('MockProvaDeVidaProvider', () => {
	it('reaproveita a sessão inacabada do mesmo cliente, como a Didit', async () => {
		const p = new MockProvaDeVidaProvider()
		const a = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		const b = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		expect(b.sessaoId).toBe(a.sessaoId)
		await p.decisao(a.sessaoId)
		const c = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		expect(c.sessaoId).not.toBe(a.sessaoId)
	})

	it('decide pelo cenário', async () => {
		const p = new MockProvaDeVidaProvider()
		const { sessaoId } = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' })
		p.cenario = 'EM_ANDAMENTO'
		expect(await p.decisao(sessaoId)).toEqual({ final: false })
		p.cenario = 'ROSTO_RECUSADO'
		expect(await p.decisao(sessaoId)).toMatchObject({ final: true, status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO' })
		p.cenario = 'APROVADA'
		expect(await p.decisao(sessaoId)).toMatchObject({ final: true, status: 'APROVADA', resultado: 'CONFIRMADO' })
		expect((await p.baixarDocumento(sessaoId)).frente).toEqual(DOCUMENTO_DE_TESTE)
		expect(p.consultas).toBe(3)
	})

	it('confere o aviso com o próprio segredo', () => {
		const p = new MockProvaDeVidaProvider()
		const cab = { assinatura: assinarAviso(corpo, SEGREDO_DO_MOCK), horario: segundos }
		expect(p.conferirAviso(corpo, cab, agora)).toEqual({ sessaoId: 's-1', eventoId: 'e-1' })
		expect(p.conferirAviso(corpo, { ...cab, assinatura: assinarAviso(corpo, 'x') }, agora)).toBeNull()
	})
})

describe('ProvaDeVidaNaoConfigurada', () => {
	it('não liga nada: configurado falso, toda chamada recusa e nenhum aviso passa', async () => {
		const p = new ProvaDeVidaNaoConfigurada()
		expect(p.configurado).toBe(false)
		const erro = await p.abrirSessao({ clienteId: 'c1', cpf: '52998224725' }).catch(e => e)
		expect(erro).toBeInstanceOf(BaseError)
		expect((erro as BaseError<string>).code).toBe('PROVA_DE_VIDA_NAO_CONFIGURADA')
		expect(p.conferirAviso(corpo, { assinatura: 'a', horario: segundos }, agora)).toBeNull()
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/shared/provaDeVida`
Expected: FAIL — `Cannot find module '.'`.

- [ ] **Step 3: Implementar**

`ProvaDeVidaErrors.ts`:

```ts
export type ProvaDeVidaErrors = 'PROVA_DE_VIDA_NAO_CONFIGURADA' | 'PROVA_DE_VIDA_INDISPONIVEL' | 'DOCUMENTO_SEM_IMAGEM'
```

`ProvaDeVidaProvider.ts`:

```ts
import { z } from 'zod'

export const RESULTADOS_DA_IDENTIDADE = [
	'CONFIRMADO',
	'ROSTO_NAO_CONFIRMADO',
	'DOCUMENTO_NAO_CONFIRMADO',
	'EXPIRADA',
] as const
export type ResultadoDaIdentidade = (typeof RESULTADOS_DA_IDENTIDADE)[number]

/** Uma etapa da verificação (documento, prova de vida, rosto), como a auditoria a guarda: nunca imagem. */
export const EtapaDaDecisaoSchema = z.object({
	status: z.string(),
	score: z.number().nullable(),
	riscos: z.array(z.string()),
})
export type EtapaDaDecisao = z.infer<typeof EtapaDaDecisaoSchema>

export const DecisaoFinalSchema = z.object({
	status: z.enum(['APROVADA', 'RECUSADA', 'EXPIRADA']),
	resultado: z.enum(RESULTADOS_DA_IDENTIDADE),
	etapas: z.object({
		documento: EtapaDaDecisaoSchema.nullable(),
		vida: EtapaDaDecisaoSchema.nullable(),
		rosto: EtapaDaDecisaoSchema.nullable(),
	}),
})
export type DecisaoFinal = z.infer<typeof DecisaoFinalSchema>
export type DecisaoDaIdentidade = { final: false } | ({ final: true } & DecisaoFinal)

export interface SessaoAberta {
	readonly sessaoId: string
	/** O link da verificação. Leva o token da sessão: é segredo, não vai para log nem auditoria. */
	readonly url: string
}

export interface ImagensDoDocumento {
	readonly frente: Uint8Array
	readonly verso: Uint8Array | null
}

export interface AvisoConferido {
	readonly sessaoId: string
	readonly eventoId: string
}

export interface CabecalhosDoAviso {
	readonly assinatura: string | null
	readonly horario: string | null
}

/**
 * A porta da identidade do app (task 29, frente 4): documento, prova de vida e rosto, numa sessão do fornecedor (a
 * Didit, `DiditProvaDeVidaProvider`). O padrão é o da consulta de crédito e do push: `configurado` decide se a
 * identidade existe em produção, e a `ProvaDeVidaNaoConfigurada` recusa tudo enquanto as credenciais não chegam.
 *
 * A selfie nunca passa por aqui: a captura é do fornecedor. O que volta é a decisão e, no aprovado, a foto do
 * documento, que vira o `RG_CPF` da primeira leva.
 */
export abstract class ProvaDeVidaProvider {
	abstract readonly configurado: boolean
	abstract readonly nome: 'DIDIT' | 'MOCK'
	abstract abrirSessao(p: { clienteId: string; cpf: string }): Promise<SessaoAberta>
	/** `{ final: false }` enquanto a pessoa não terminou. Falha de rede lança `PROVA_DE_VIDA_INDISPONIVEL`. */
	abstract decisao(sessaoId: string): Promise<DecisaoDaIdentidade>
	/** Relê a decisão para ter links novos (são de vida curta). Sem a frente: `DOCUMENTO_SEM_IMAGEM` (plano P8). */
	abstract baixarDocumento(sessaoId: string): Promise<ImagensDoDocumento>
	abstract apagarSessao(sessaoId: string): Promise<void>
	/** O aviso (webhook) com a assinatura e o horário conferidos, ou `null`. */
	abstract conferirAviso(corpoCru: string, cabecalhos: CabecalhosDoAviso, agora: Date): AvisoConferido | null
}
```

`assinatura.ts`:

```ts
import { createHmac, timingSafeEqual } from 'node:crypto'
import type { AvisoConferido } from './ProvaDeVidaProvider'

/** A Didit manda o aviso com até 5 minutos de diferença no `X-Timestamp` (docs.didit.me, webhooks). */
export const TOLERANCIA_DO_AVISO_EM_SEGUNDOS = 300

/** O `X-Signature` da Didit: HMAC-SHA256 dos bytes exatos do corpo, em hexadecimal. */
export function assinarAviso(corpoCru: string, segredo: string): string {
	return createHmac('sha256', segredo).update(corpoCru, 'utf8').digest('hex')
}

/** Assinatura e horário conferidos, a assinatura em tempo constante. */
export function avisoAssinado(
	corpoCru: string,
	assinatura: string | null,
	horario: string | null,
	segredo: string,
	agora: Date,
): boolean {
	if (!assinatura || !horario || !segredo) return false
	const enviadoEm = Number(horario)
	if (!Number.isFinite(enviadoEm)) return false
	if (Math.abs(agora.getTime() / 1000 - enviadoEm) > TOLERANCIA_DO_AVISO_EM_SEGUNDOS) return false
	const esperada = Buffer.from(assinarAviso(corpoCru, segredo), 'hex')
	const recebida = Buffer.from(assinatura, 'hex')
	return recebida.length === esperada.length && timingSafeEqual(recebida, esperada)
}

/** Só a sessão e o evento: o resto do corpo (a `decision`) não é lido, a API busca a decisão pela API. */
export function lerAviso(corpoCru: string): AvisoConferido | null {
	try {
		const corpo = JSON.parse(corpoCru) as { session_id?: unknown; event_id?: unknown }
		if (typeof corpo.session_id !== 'string' || typeof corpo.event_id !== 'string') return null
		return { sessaoId: corpo.session_id, eventoId: corpo.event_id }
	} catch {
		return null
	}
}
```

`ProvaDeVidaNaoConfigurada.ts`:

```ts
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import type { ProvaDeVidaErrors } from './ProvaDeVidaErrors'
import {
	type AvisoConferido,
	type DecisaoDaIdentidade,
	type ImagensDoDocumento,
	ProvaDeVidaProvider,
	type SessaoAberta,
} from './ProvaDeVidaProvider'

const recusar = (): never => {
	throw new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_NAO_CONFIGURADA', {
		dica: 'Defina DIDIT_API_KEY, DIDIT_WORKFLOW_ID e DIDIT_WEBHOOK_SECRET (task 29, frente 4)',
	})
}

/**
 * O que produção recebe sem as credenciais da Didit. Como a `ConsultaCreditoNaoConfigurada`: o Mock aqui aprovaria
 * todo mundo. Com `configurado = false`, o `GET /jornada` manda ao explorar com a faixa e a rota da sessão dá 404;
 * as chamadas que lançam são a rede de quem esquecer de olhar a flag.
 */
@injectable()
export class ProvaDeVidaNaoConfigurada extends ProvaDeVidaProvider {
	readonly configurado = false
	readonly nome = 'DIDIT' as const

	async abrirSessao(): Promise<SessaoAberta> {
		return recusar()
	}

	async decisao(): Promise<DecisaoDaIdentidade> {
		return recusar()
	}

	async baixarDocumento(): Promise<ImagensDoDocumento> {
		return recusar()
	}

	async apagarSessao(): Promise<void> {
		recusar()
	}

	conferirAviso(): AvisoConferido | null {
		return null
	}
}
```

`MockProvaDeVidaProvider.ts`:

```ts
import { randomUUID } from 'node:crypto'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { avisoAssinado, lerAviso } from './assinatura'
import type { ProvaDeVidaErrors } from './ProvaDeVidaErrors'
import {
	type AvisoConferido,
	type CabecalhosDoAviso,
	type DecisaoDaIdentidade,
	type DecisaoFinal,
	type ImagensDoDocumento,
	ProvaDeVidaProvider,
	type SessaoAberta,
} from './ProvaDeVidaProvider'

const CENARIOS = [
	'APROVADA',
	'ROSTO_RECUSADO',
	'DOCUMENTO_RECUSADO',
	'EXPIRADA',
	'EM_ANDAMENTO',
	'INDISPONIVEL',
	/** Aprovada sem a frente do documento (plano P8). */
	'SEM_IMAGEM',
	/** Aprovada, mas a imagem não baixa (Review Focus 2). */
	'IMAGEM_FALHA',
] as const
export type CenarioDaProvaDeVida = (typeof CENARIOS)[number]

function lerCenario(valor: string | undefined): CenarioDaProvaDeVida {
	if (valor === undefined || valor === '') return 'APROVADA'
	if ((CENARIOS as readonly string[]).includes(valor)) return valor as CenarioDaProvaDeVida
	throw new Error(`PROVA_DE_VIDA_CENARIO desconhecido: ${valor} (use ${CENARIOS.join(', ')})`)
}

export const SEGREDO_DO_MOCK = 'segredo-do-aviso-da-prova-de-vida-de-mentira'

/** PNG 1×1 válido: o `pdf-lib` embute de verdade, e o documento de teste vira PDF como o de produção. */
export const DOCUMENTO_DE_TESTE = Uint8Array.from(
	Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
		'base64',
	),
)

const aprovada = { status: 'Approved', score: 90, riscos: [] }
const DECISOES: Record<'APROVADA' | 'ROSTO_RECUSADO' | 'DOCUMENTO_RECUSADO' | 'EXPIRADA', DecisaoFinal> = {
	APROVADA: { status: 'APROVADA', resultado: 'CONFIRMADO', etapas: { documento: aprovada, vida: aprovada, rosto: aprovada } },
	ROSTO_RECUSADO: {
		status: 'RECUSADA',
		resultado: 'ROSTO_NAO_CONFIRMADO',
		etapas: {
			documento: aprovada,
			vida: aprovada,
			rosto: { status: 'Declined', score: 12, riscos: ['LOW_FACE_MATCH_SIMILARITY'] },
		},
	},
	DOCUMENTO_RECUSADO: {
		status: 'RECUSADA',
		resultado: 'DOCUMENTO_NAO_CONFIRMADO',
		etapas: { documento: { status: 'Declined', score: null, riscos: ['DOCUMENTO_ILEGIVEL'] }, vida: null, rosto: null },
	},
	EXPIRADA: { status: 'EXPIRADA', resultado: 'EXPIRADA', etapas: { documento: null, vida: null, rosto: null } },
}

const indisponivel = (cenario: string) =>
	new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_INDISPONIVEL', { cenario })

/**
 * A Didit de mentira. O cenário vem de `PROVA_DE_VIDA_CENARIO` (padrão `APROVADA`), e os testes o trocam no campo.
 * Reaproveita a sessão inacabada do mesmo cliente, como a Didit faz com o mesmo `vendor_data`.
 *
 * `configurado` é mutável só para o e2e do app (plano P1): o `api-percurso.ts` o registra desligado, e o leitor
 * de teste liga.
 */
@injectable()
export class MockProvaDeVidaProvider extends ProvaDeVidaProvider {
	configurado = true
	readonly nome = 'MOCK' as const
	cenario: CenarioDaProvaDeVida = lerCenario(process.env.PROVA_DE_VIDA_CENARIO)
	readonly segredo = SEGREDO_DO_MOCK
	readonly abertas: { clienteId: string; cpf: string; sessaoId: string }[] = []
	readonly apagadas: string[] = []
	falharAoApagar = false
	/** Quantas vezes a decisão foi pedida: prova o intervalo da consulta. */
	consultas = 0
	private readonly decididas = new Set<string>()

	async abrirSessao({ clienteId, cpf }: { clienteId: string; cpf: string }): Promise<SessaoAberta> {
		if (this.cenario === 'INDISPONIVEL') throw indisponivel(this.cenario)
		const inacabada = [...this.abertas]
			.reverse()
			.find(a => a.clienteId === clienteId && !this.decididas.has(a.sessaoId))
		const sessaoId = inacabada?.sessaoId ?? randomUUID()
		if (!inacabada) this.abertas.push({ clienteId, cpf, sessaoId })
		return { sessaoId, url: `mock:${sessaoId}` }
	}

	async decisao(sessaoId: string): Promise<DecisaoDaIdentidade> {
		this.consultas += 1
		if (this.cenario === 'INDISPONIVEL') throw indisponivel(this.cenario)
		if (this.cenario === 'EM_ANDAMENTO') return { final: false }
		this.decididas.add(sessaoId)
		const chave = this.cenario === 'SEM_IMAGEM' || this.cenario === 'IMAGEM_FALHA' ? 'APROVADA' : this.cenario
		return { final: true, ...DECISOES[chave] }
	}

	async baixarDocumento(_sessaoId: string): Promise<ImagensDoDocumento> {
		if (this.cenario === 'SEM_IMAGEM') throw new BaseError<ProvaDeVidaErrors>('DOCUMENTO_SEM_IMAGEM')
		if (this.cenario === 'IMAGEM_FALHA') throw indisponivel(this.cenario)
		return { frente: DOCUMENTO_DE_TESTE, verso: null }
	}

	async apagarSessao(sessaoId: string): Promise<void> {
		if (this.falharAoApagar) throw indisponivel('falharAoApagar')
		this.apagadas.push(sessaoId)
	}

	conferirAviso(corpoCru: string, cabecalhos: CabecalhosDoAviso, agora: Date): AvisoConferido | null {
		return avisoAssinado(corpoCru, cabecalhos.assinatura, cabecalhos.horario, this.segredo, agora)
			? lerAviso(corpoCru)
			: null
	}
}
```

`index.ts`:

```ts
export * from './assinatura'
export * from './MockProvaDeVidaProvider'
export * from './ProvaDeVidaErrors'
export * from './ProvaDeVidaNaoConfigurada'
export * from './ProvaDeVidaProvider'
```

Em `shared/registry.ts`: importar `{ MockProvaDeVidaProvider, ProvaDeVidaNaoConfigurada, ProvaDeVidaProvider }` de
`'./provaDeVida'` e acrescentar uma linha em cada modo: `mock` e `integration` com
`{ token: ProvaDeVidaProvider, instance: MockProvaDeVidaProvider }`, e `real` com
`{ token: ProvaDeVidaProvider, instance: ProvaDeVidaNaoConfigurada }` (a PR D troca pela Didit), com o comentário:

```ts
/**
 * A identidade do app (task 29, frente 4) só liga com as três variáveis da Didit. Sem elas, produção recebe a
 * `ProvaDeVidaNaoConfigurada` (`configurado = false`): o app fica no explorar com a faixa "Em breve", como antes.
 */
```

- [ ] **Step 4: Rodar**

Run (de `packages/api`): `bun test src/shared/provaDeVida`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/shared/provaDeVida packages/api/src/shared/registry.ts
git commit -m "feat(api): identity check port with mock and not-configured providers"
```

### Task 5: A sessão de identidade e a tabela `prova_de_vida`

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/provaDeVida.ts`; Modify: `schema/index.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0075_prova_de_vida.sql` (+ snapshot e journal gerados)
- Create: `packages/api/src/identidade/entities/{SessaoDeIdentidade,index}.ts` e `SessaoDeIdentidade.test.ts`
- Create: `packages/api/src/identidade/objects/{limites,index}.ts`, `packages/api/src/identidade/errors/index.ts`
- Create: `packages/api/src/identidade/repositories/{SessaoDeIdentidadeRepository,DrizzleSessaoDeIdentidadeRepository,MockSessaoDeIdentidadeRepository,index}.ts`
- Create: `packages/api/src/identidade/repositories/Repositorio.test.ts`
- Create: `packages/api/src/identidade/registry.ts`
- Modify: `packages/api/tests/support/semear.ts` (`TABELAS`)

**Interfaces:**
- Consumes: `DecisaoFinal`, `EtapaDaDecisao`, `ResultadoDaIdentidade` (Task 4).
- Produces:
  - `SessaoDeIdentidade.abrir({ clienteId, sessaoDidit, consentimentoVersao, agora })`, `.restore(props)`, `.props()`;
    getters `clienteId: Id`, `sessaoDidit: string`, `decidida: boolean`, `situacao: SituacaoDaIdentidade`,
    `pendenteDeApagar: boolean`, `criadaEm: Date`; métodos `decidir(decisao: DecisaoFinal, agora)`,
    `jaRecebeu(eventoId): boolean`, `registrarAviso(eventoId)`, `podeConsultar(agora): boolean`,
    `marcarConsulta(agora)`, `marcarApagada(agora)`;
  - `SituacaoDaIdentidade = 'AGUARDANDO' | ResultadoDaIdentidade`, `SITUACOES_DA_IDENTIDADE`;
  - `SESSOES_DE_IDENTIDADE_POR_DIA = 5`, `JANELA_DO_LIMITE_MS`, `INTERVALO_DA_CONSULTA_MS = 5000`,
    `LIMITE_POR_IP_DA_IDENTIDADE = 20`;
  - `SessaoDeIdentidadeRepository`: `save(s, tx?)`, `insertIfNew(s, tx): Promise<boolean>`,
    `findBySessaoDidit(id, tx?)`, `findBySessaoDiditForUpdate(id, tx)`, `findUltimaDoCliente(clienteId, tx?)`,
    `countDoClienteDesde(clienteId, desde, tx?): Promise<number>`, `findPendentesDeApagar(limite, tx?)`,
    `findSemDecisaoAntesDe(antes, limite, tx?)`;
  - `IdentidadeErrors`: `ApplicationErrors = 'SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA' | 'PROVA_DE_VIDA_EM_EXCESSO'`,
    `DomainErrors = 'SESSAO_JA_DECIDIDA' | 'SESSAO_CORROMPIDA' | 'IMAGEM_DO_DOCUMENTO_INVALIDA'`;
  - `INSTANCE_REGISTRY` de `@identidade/registry`.

- [ ] **Step 1: Escrever o teste da entidade**

`SessaoDeIdentidade.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { DecisaoFinal } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import { SessaoDeIdentidade } from './SessaoDeIdentidade'

const agora = new Date('2026-10-19T12:00:00Z')
const nova = () =>
	SessaoDeIdentidade.abrir({
		clienteId: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
		sessaoDidit: 'didit-1',
		consentimentoVersao: '2026-10',
		agora,
	})
const confirmada: DecisaoFinal = {
	status: 'APROVADA',
	resultado: 'CONFIRMADO',
	etapas: { documento: null, vida: { status: 'Approved', score: 91, riscos: [] }, rosto: null },
}

describe('SessaoDeIdentidade', () => {
	it('nasce aguardando, sem decisão nem exclusão pendente', () => {
		const s = nova()
		expect(s.situacao).toBe('AGUARDANDO')
		expect(s.decidida).toBe(false)
		expect(s.pendenteDeApagar).toBe(false)
	})

	it('a decisão grava o resultado e as etapas, e fica pendente de apagar na Didit', () => {
		const s = nova()
		s.decidir(confirmada, agora)
		expect(s.situacao).toBe('CONFIRMADO')
		expect(s.props().scores).toEqual(confirmada.etapas)
		expect(s.pendenteDeApagar).toBe(true)
		s.marcarApagada(agora)
		expect(s.pendenteDeApagar).toBe(false)
	})

	it('não decide duas vezes', () => {
		const s = nova()
		s.decidir(confirmada, agora)
		expect(() => s.decidir(confirmada, agora)).toThrow(BaseError)
	})

	it('consulta à Didit no máximo a cada 5 s', () => {
		const s = nova()
		expect(s.podeConsultar(agora)).toBe(true)
		s.marcarConsulta(agora)
		expect(s.podeConsultar(new Date(agora.getTime() + 4999))).toBe(false)
		expect(s.podeConsultar(new Date(agora.getTime() + 5000))).toBe(true)
	})

	it('reconhece o aviso repetido pelo id do evento', () => {
		const s = nova()
		expect(s.jaRecebeu('e-1')).toBe(false)
		s.registrarAviso('e-1')
		expect(s.jaRecebeu('e-1')).toBe(true)
		expect(s.jaRecebeu('e-2')).toBe(false)
	})

	it('o restore recusa resultado desconhecido', () => {
		expect(() => SessaoDeIdentidade.restore({ ...nova().props(), resultado: 'TALVEZ' as never })).toThrow(BaseError)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/identidade/entities`
Expected: FAIL — `Cannot find module './SessaoDeIdentidade'`.

- [ ] **Step 3: Implementar a entidade, os limites e os erros**

`identidade/errors/index.ts`:

```ts
export type ApplicationErrors = 'SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA' | 'PROVA_DE_VIDA_EM_EXCESSO'
export type DomainErrors = 'SESSAO_JA_DECIDIDA' | 'SESSAO_CORROMPIDA' | 'IMAGEM_DO_DOCUMENTO_INVALIDA'
```

`identidade/objects/limites.ts`:

```ts
/**
 * Os limites da identidade (task 29, frente 4), contados antes de chamar a Didit: cada verificação que termina gasta
 * a cota grátis (500 por recurso por mês). Cinco sessões novas por cliente em 24 h cobrem quem erra a luz algumas
 * vezes; acima disso a 04H manda falar com a DW. A sessão inacabada que a Didit devolve de novo não conta.
 */
export const SESSOES_DE_IDENTIDADE_POR_DIA = 5
export const JANELA_DO_LIMITE_MS = 24 * 60 * 60 * 1000
/** A consulta da decisão pela API da Didit, por sessão: a tela de espera pergunta a cada 3 s (spec). */
export const INTERVALO_DA_CONSULTA_MS = 5000
/** Pedidos de sessão por IP, na janela padrão do `RateLimit`. */
export const LIMITE_POR_IP_DA_IDENTIDADE = 20
```

`identidade/objects/index.ts`: `export * from './limites'` (a Task 6 acrescenta `pdfDoDocumento`).

`identidade/entities/SessaoDeIdentidade.ts`:

```ts
import type { DomainErrors } from '@identidade/errors'
import { INTERVALO_DA_CONSULTA_MS } from '@identidade/objects'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import {
	type DecisaoFinal,
	type EtapaDaDecisao,
	RESULTADOS_DA_IDENTIDADE,
	type ResultadoDaIdentidade,
} from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'

export type SituacaoDaIdentidade = 'AGUARDANDO' | ResultadoDaIdentidade
export const SITUACOES_DA_IDENTIDADE = ['AGUARDANDO', ...RESULTADOS_DA_IDENTIDADE] as const

export interface SessaoDeIdentidadeProps {
	id: string
	clienteId: string
	sessaoDidit: string
	criadaEm: Date
	consentimentoVersao: string
	status: DecisaoFinal['status'] | null
	resultado: ResultadoDaIdentidade | null
	scores: DecisaoFinal['etapas'] | null
	ultimoEventoId: string | null
	consultadaEm: Date | null
	decididaEm: Date | null
	apagadaNaDiditEm: Date | null
}

/**
 * Uma sessão de verificação na Didit (task 29, frente 4). Guarda a prova do consentimento da 04A (R6), o que a
 * decisão disse (status, score e riscos de cada etapa, nunca imagem) e se a sessão já foi apagada lá.
 */
export class SessaoDeIdentidade extends AggregateRoot {
	private constructor(private p: SessaoDeIdentidadeProps) {
		super(new Id(p.id))
	}

	static abrir(a: { clienteId: string; sessaoDidit: string; consentimentoVersao: string; agora: Date }) {
		return new SessaoDeIdentidade({
			id: new Id().value,
			clienteId: a.clienteId,
			sessaoDidit: a.sessaoDidit,
			criadaEm: a.agora,
			consentimentoVersao: a.consentimentoVersao,
			status: null,
			resultado: null,
			scores: null,
			ultimoEventoId: null,
			consultadaEm: null,
			decididaEm: null,
			apagadaNaDiditEm: null,
		})
	}

	static restore(p: SessaoDeIdentidadeProps): SessaoDeIdentidade {
		if (p.resultado !== null && !(RESULTADOS_DA_IDENTIDADE as readonly string[]).includes(p.resultado)) {
			throw new BaseError<DomainErrors>('SESSAO_CORROMPIDA', { id: p.id, resultado: p.resultado })
		}
		if ((p.resultado === null) !== (p.decididaEm === null)) {
			throw new BaseError<DomainErrors>('SESSAO_CORROMPIDA', { id: p.id, motivo: 'resultado sem decisão' })
		}
		return new SessaoDeIdentidade({ ...p })
	}

	props(): SessaoDeIdentidadeProps {
		return { ...this.p }
	}

	get clienteId(): Id {
		return new Id(this.p.clienteId)
	}

	get sessaoDidit(): string {
		return this.p.sessaoDidit
	}

	get criadaEm(): Date {
		return this.p.criadaEm
	}

	get decidida(): boolean {
		return this.p.decididaEm !== null
	}

	get situacao(): SituacaoDaIdentidade {
		return this.p.resultado ?? 'AGUARDANDO'
	}

	get pendenteDeApagar(): boolean {
		return this.decidida && this.p.apagadaNaDiditEm === null
	}

	decidir(decisao: DecisaoFinal, agora: Date): void {
		if (this.decidida) throw new BaseError<DomainErrors>('SESSAO_JA_DECIDIDA', { id: this.p.id })
		this.p = { ...this.p, status: decisao.status, resultado: decisao.resultado, scores: decisao.etapas, decididaEm: agora }
	}

	jaRecebeu(eventoId: string): boolean {
		return this.p.ultimoEventoId === eventoId
	}

	registrarAviso(eventoId: string): void {
		this.p = { ...this.p, ultimoEventoId: eventoId }
	}

	podeConsultar(agora: Date): boolean {
		return this.p.consultadaEm === null || agora.getTime() - this.p.consultadaEm.getTime() >= INTERVALO_DA_CONSULTA_MS
	}

	marcarConsulta(agora: Date): void {
		this.p = { ...this.p, consultadaEm: agora }
	}

	marcarApagada(agora: Date): void {
		this.p = { ...this.p, apagadaNaDiditEm: agora }
	}
}

export type { EtapaDaDecisao }
```

`identidade/entities/index.ts`: `export * from './SessaoDeIdentidade'`.

- [ ] **Step 4: Rodar o teste da entidade**

Run (de `packages/api`): `bun test src/identidade/entities`
Expected: PASS.

- [ ] **Step 5: A tabela**

`schema/provaDeVida.ts`:

```ts
import type { DecisaoFinal } from '@shared/provaDeVida'
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'

/**
 * Uma linha por sessão de verificação na Didit (task 29, frente 4). **Nenhuma imagem**: a selfie nunca passa pela
 * API, e a foto do documento vira `documento` (`RG_CPF`). `scores` guarda o status, o score e os códigos de risco de
 * cada etapa, para ajustar os limiares no console da Didit.
 *
 * `sessao_didit` é única: a Didit devolve a mesma sessão inacabada para o mesmo cliente, e a segunda abertura não
 * vira linha nova (nem conta no limite). `consentimento_versao` é a prova do aceite do rosto da 04A (R6).
 * `apagada_na_didit_em` nulo numa sessão decidida é o que a rotina diária tenta apagar de novo.
 */
export const provaDeVida = pgTable(
	'prova_de_vida',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		sessaoDidit: text('sessao_didit').notNull(),
		criadaEm: timestamp('criada_em', { withTimezone: true }).notNull().defaultNow(),
		consentimentoVersao: varchar('consentimento_versao', { length: 16 }).notNull(),
		status: text('status'),
		resultado: text('resultado'),
		scores: jsonb('scores').$type<DecisaoFinal['etapas']>(),
		ultimoEventoId: text('ultimo_evento_id'),
		consultadaEm: timestamp('consultada_em', { withTimezone: true }),
		decididaEm: timestamp('decidida_em', { withTimezone: true }),
		apagadaNaDiditEm: timestamp('apagada_na_didit_em', { withTimezone: true }),
	},
	table => [
		uniqueIndex('prova_de_vida_sessao_unica').on(table.sessaoDidit),
		index('prova_de_vida_cliente_idx').on(table.clienteId, table.criadaEm),
	],
).enableRLS()
```

Em `schema/index.ts`, `export * from './provaDeVida'` (na ordem alfabética do arquivo).

- [ ] **Step 6: Gerar e aplicar a migration**

Run (de `packages/api`): `bun x drizzle-kit generate --config=drizzle.config.ts --name prova_de_vida`
Expected: `0075_prova_de_vida.sql` com um `CREATE TABLE "prova_de_vida"`, o `ENABLE ROW LEVEL SECURITY`, a chave
estrangeira para `cliente` e os dois índices. Nada em tabela que já existia. Se o número não for 0075 porque outra PR
mesclou antes (P13), seguir com o número gerado e trocar o `EXPECT_MIGRATION` da descrição da PR.

Run (de `packages/api`, com a trava): `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts`
Expected: aplicada sem erro.

Em `tests/support/semear.ts`, acrescentar `'prova_de_vida',` em `TABELAS`, logo antes de `'jornada'` (o truncate
apaga os filhos antes do `cliente`).

- [ ] **Step 7: O repositório, com teste contra o Postgres**

`SessaoDeIdentidadeRepository.ts`:

```ts
import type { SessaoDeIdentidade } from '@identidade/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class SessaoDeIdentidadeRepository {
	abstract save(sessao: SessaoDeIdentidade, tx?: Transaction): Promise<void>
	/** Grava só a sessão que a Didit criou agora; a mesma sessão inacabada devolvida de novo não vira linha. */
	abstract insertIfNew(sessao: SessaoDeIdentidade, tx: Transaction): Promise<boolean>
	abstract findBySessaoDidit(sessaoDidit: string, tx?: Transaction): Promise<SessaoDeIdentidade | null>
	/** Serializa a aplicação da decisão: o webhook e a consulta do app podem chegar juntos (Review Focus 1). */
	findBySessaoDiditForUpdate(sessaoDidit: string, tx: Transaction): Promise<SessaoDeIdentidade | null> {
		return this.findBySessaoDidit(sessaoDidit, tx)
	}
	abstract findUltimaDoCliente(clienteId: string, tx?: Transaction): Promise<SessaoDeIdentidade | null>
	abstract countDoClienteDesde(clienteId: string, desde: Date, tx?: Transaction): Promise<number>
	abstract findPendentesDeApagar(limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]>
	abstract findSemDecisaoAntesDe(antes: Date, limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]>
}
```

`DrizzleSessaoDeIdentidadeRepository.ts`:

```ts
import { SessaoDeIdentidade, type SessaoDeIdentidadeProps } from '@identidade/entities'
import { db } from '@shared/db/drizzle'
import { provaDeVida } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, count, desc, eq, gte, isNotNull, isNull, lt } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { SessaoDeIdentidadeRepository } from './SessaoDeIdentidadeRepository'

type Linha = typeof provaDeVida.$inferSelect

const daLinha = (l: Linha): SessaoDeIdentidade =>
	SessaoDeIdentidade.restore({
		id: l.id,
		clienteId: l.clienteId,
		sessaoDidit: l.sessaoDidit,
		criadaEm: l.criadaEm,
		consentimentoVersao: l.consentimentoVersao,
		status: l.status as SessaoDeIdentidadeProps['status'],
		resultado: l.resultado as SessaoDeIdentidadeProps['resultado'],
		scores: l.scores ?? null,
		ultimoEventoId: l.ultimoEventoId,
		consultadaEm: l.consultadaEm,
		decididaEm: l.decididaEm,
		apagadaNaDiditEm: l.apagadaNaDiditEm,
	})

@injectable()
export class DrizzleSessaoDeIdentidadeRepository extends SessaoDeIdentidadeRepository {
	async save(sessao: SessaoDeIdentidade, tx?: Transaction): Promise<void> {
		const { id, ...resto } = sessao.props()
		await (tx ?? db).insert(provaDeVida).values({ id, ...resto }).onConflictDoUpdate({ target: provaDeVida.id, set: resto })
	}

	async insertIfNew(sessao: SessaoDeIdentidade, tx: Transaction): Promise<boolean> {
		const gravadas = await tx
			.insert(provaDeVida)
			.values(sessao.props())
			.onConflictDoNothing({ target: provaDeVida.sessaoDidit })
			.returning({ id: provaDeVida.id })
		return gravadas.length > 0
	}

	async findBySessaoDidit(sessaoDidit: string, tx?: Transaction): Promise<SessaoDeIdentidade | null> {
		const [l] = await (tx ?? db).select().from(provaDeVida).where(eq(provaDeVida.sessaoDidit, sessaoDidit)).limit(1)
		return l ? daLinha(l) : null
	}

	override async findBySessaoDiditForUpdate(sessaoDidit: string, tx: Transaction): Promise<SessaoDeIdentidade | null> {
		const [l] = await tx
			.select()
			.from(provaDeVida)
			.where(eq(provaDeVida.sessaoDidit, sessaoDidit))
			.limit(1)
			.for('update')
		return l ? daLinha(l) : null
	}

	async findUltimaDoCliente(clienteId: string, tx?: Transaction): Promise<SessaoDeIdentidade | null> {
		const [l] = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(eq(provaDeVida.clienteId, clienteId))
			.orderBy(desc(provaDeVida.criadaEm), desc(provaDeVida.id))
			.limit(1)
		return l ? daLinha(l) : null
	}

	async countDoClienteDesde(clienteId: string, desde: Date, tx?: Transaction): Promise<number> {
		const [l] = await (tx ?? db)
			.select({ n: count() })
			.from(provaDeVida)
			.where(and(eq(provaDeVida.clienteId, clienteId), gte(provaDeVida.criadaEm, desde)))
		return l?.n ?? 0
	}

	async findPendentesDeApagar(limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]> {
		const linhas = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(and(isNotNull(provaDeVida.decididaEm), isNull(provaDeVida.apagadaNaDiditEm)))
			.orderBy(asc(provaDeVida.decididaEm))
			.limit(limite)
		return linhas.map(daLinha)
	}

	async findSemDecisaoAntesDe(antes: Date, limite: number, tx?: Transaction): Promise<SessaoDeIdentidade[]> {
		const linhas = await (tx ?? db)
			.select()
			.from(provaDeVida)
			.where(and(isNull(provaDeVida.decididaEm), lt(provaDeVida.criadaEm, antes)))
			.orderBy(asc(provaDeVida.criadaEm))
			.limit(limite)
		return linhas.map(daLinha)
	}
}
```

`MockSessaoDeIdentidadeRepository.ts`: um `Map<string, SessaoDeIdentidadeProps>` por `id`, com as mesmas regras
(`insertIfNew` olha se algum valor tem o mesmo `sessaoDidit`; `findUltimaDoCliente` ordena por `criadaEm` desc;
`countDoClienteDesde` conta `criadaEm >= desde`; os dois `find…` de lista filtram e ordenam como o Drizzle). Sempre
`SessaoDeIdentidade.restore({ ...props })` na leitura, para o teste não ver a mesma instância.

`repositories/index.ts` exporta os três. `identidade/registry.ts`:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSessaoDeIdentidadeRepository,
	MockSessaoDeIdentidadeRepository,
	SessaoDeIdentidadeRepository,
} from './repositories'

const usecases: InstanceRegistry['mock'] = []

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SessaoDeIdentidadeRepository, instance: MockSessaoDeIdentidadeRepository }, ...usecases],
	integration: [{ token: SessaoDeIdentidadeRepository, instance: DrizzleSessaoDeIdentidadeRepository }, ...usecases],
	real: [{ token: SessaoDeIdentidadeRepository, instance: DrizzleSessaoDeIdentidadeRepository }, ...usecases],
}
```

(As Tasks 7–9 acrescentam os usecases em `usecases`.)

`Repositorio.test.ts` (contra o Postgres, `TestBed.create('integration', { registries: [SHARED_REGISTRY,
CLIENTE_REGISTRY, INSTANCE_REGISTRY], tables: TABELAS })`, `semearCliente()` no `beforeEach`):

```ts
	it('ida e volta, e a segunda abertura da mesma sessão não grava', async () => {
		const s = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: 'd-1', consentimentoVersao: '2026-10', agora: new Date() })
		await db.transaction(async tx => {
			expect(await repo.insertIfNew(s, tx)).toBe(true)
			const outra = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: 'd-1', consentimentoVersao: '2026-10', agora: new Date() })
			expect(await repo.insertIfNew(outra, tx)).toBe(false)
		})
		expect((await repo.findBySessaoDidit('d-1'))?.id.value).toBe(s.id.value)
		expect(await repo.countDoClienteDesde(CLIENTE_ID, new Date(Date.now() - 60_000))).toBe(1)
	})

	it('a decisão gravada volta com os scores, e entra na lista do que falta apagar', async () => {
		const s = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: 'd-2', consentimentoVersao: '2026-10', agora: new Date() })
		s.decidir({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO', etapas: { documento: null, vida: { status: 'Declined', score: 12, riscos: ['LOW_LIVENESS_SCORE'] }, rosto: null } }, new Date())
		await repo.save(s)
		const lida = await repo.findBySessaoDidit('d-2')
		expect(lida?.situacao).toBe('ROSTO_NAO_CONFIRMADO')
		expect(lida?.props().scores?.vida?.riscos).toEqual(['LOW_LIVENESS_SCORE'])
		expect((await repo.findPendentesDeApagar(10)).map(x => x.sessaoDidit)).toEqual(['d-2'])
	})

	it('a sessão sem decisão antiga aparece para a rotina; a nova não', async () => {
		const velha = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: 'd-3', consentimentoVersao: '2026-10', agora: new Date(Date.now() - 2 * 3600_000) })
		const nova = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: 'd-4', consentimentoVersao: '2026-10', agora: new Date() })
		await repo.save(velha)
		await repo.save(nova)
		const lista = await repo.findSemDecisaoAntesDe(new Date(Date.now() - 3600_000), 10)
		expect(lista.map(x => x.sessaoDidit)).toEqual(['d-3'])
		expect((await repo.findUltimaDoCliente(CLIENTE_ID))?.sessaoDidit).toBe('d-4')
	})
```

- [ ] **Step 8: Rodar**

Run (de `packages/api`, com a trava): `bun test src/identidade`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add packages/api/src/identidade packages/api/src/shared/db/drizzle packages/api/tests/support/semear.ts
git commit -m "feat(api): identity session aggregate and the prova_de_vida table"
```

### Task 6: O documento da Didit vira PDF e entra no storage pela API

**Files:**
- Modify: `packages/api/src/shared/storage/{DocumentoStorage,SupabaseDocumentoStorage,MockDocumentoStorage}.ts`
- Create: `packages/api/src/identidade/objects/pdfDoDocumento.ts` e `pdfDoDocumento.test.ts`
- Modify: `packages/api/src/identidade/objects/index.ts`

**Interfaces:**
- Consumes: `ImagensDoDocumento` (Task 4).
- Produces: `DocumentoStorage.enviar(path: string, bytes: Uint8Array, contentType: string): Promise<void>`;
  `montarPdfDoDocumento(imagens: ImagensDoDocumento): Promise<Uint8Array>` (lança `IMAGEM_DO_DOCUMENTO_INVALIDA` para
  formato que não seja PNG nem JPEG).

- [ ] **Step 1: Escrever o teste**

`pdfDoDocumento.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { DOCUMENTO_DE_TESTE } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import { PDFDocument } from 'pdf-lib'
import { montarPdfDoDocumento } from './pdfDoDocumento'

describe('o PDF do documento de identidade (R9)', () => {
	it('frente só: uma página', async () => {
		const pdf = await PDFDocument.load(await montarPdfDoDocumento({ frente: DOCUMENTO_DE_TESTE, verso: null }))
		expect(pdf.getPageCount()).toBe(1)
	})

	it('frente e verso: duas páginas, na ordem', async () => {
		const pdf = await PDFDocument.load(
			await montarPdfDoDocumento({ frente: DOCUMENTO_DE_TESTE, verso: DOCUMENTO_DE_TESTE }),
		)
		expect(pdf.getPageCount()).toBe(2)
	})

	it('recusa imagem que não é PNG nem JPEG', async () => {
		const webp = new TextEncoder().encode('RIFF....WEBPVP8 ')
		const erro = await montarPdfDoDocumento({ frente: webp, verso: null }).catch(e => e)
		expect(erro).toBeInstanceOf(BaseError)
		expect((erro as BaseError<string>).code).toBe('IMAGEM_DO_DOCUMENTO_INVALIDA')
	})
})
```

E, em `shared/storage/DocumentoStorage.test.ts` (ou, se o arquivo só cobre a chave, num `MockDocumentoStorage.test.ts`
novo):

```ts
	it('enviar pela API guarda o arquivo, e baixar devolve os mesmos bytes', async () => {
		const s = new MockDocumentoStorage()
		await s.enviar('documento/x', new Uint8Array([1, 2, 3]), 'application/pdf')
		expect(await s.baixar('documento/x')).toEqual({ bytes: new Uint8Array([1, 2, 3]), contentType: 'application/pdf' })
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/identidade/objects src/shared/storage`
Expected: FAIL — `montarPdfDoDocumento` e `enviar` não existem.

- [ ] **Step 3: Implementar**

Em `DocumentoStorage.ts`, na classe:

```ts
	/**
	 * Grava o arquivo **pela API**, sem URL assinada: é o documento que a Didit capturou (task 29, frente 4), que
	 * chega ao servidor e não ao navegador. Não sobrescreve (a chave é o id do documento, nova a cada vez).
	 */
	abstract enviar(path: string, bytes: Uint8Array, contentType: string): Promise<void>
```

Em `SupabaseDocumentoStorage.ts`:

```ts
	async enviar(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
		validarChave(path)

		const resposta = await this.pedir(`/object/${this.bucket}/${encodePath(path)}`, {
			method: 'POST',
			headers: { 'content-type': contentType, 'x-upsert': 'false' },
			body: bytes,
		})

		if (!resposta.ok) throw await this.erroDe(resposta, path)
	}
```

Em `MockDocumentoStorage.ts`:

```ts
	async enviar(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
		validarChave(path)
		this.enviados.set(path, { bytes, contentType })
	}
```

`identidade/objects/pdfDoDocumento.ts`:

```ts
import type { DomainErrors } from '@identidade/errors'
import type { ImagensDoDocumento } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import { PDFDocument } from 'pdf-lib'

const ehPng = (b: Uint8Array) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
const ehJpeg = (b: Uint8Array) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff

/**
 * O `RG_CPF` da primeira leva é um arquivo só (spec, R9): a frente e, quando houver, o verso, uma página cada, no
 * tamanho da imagem. Formato que não seja PNG nem JPEG é recusado (o `pdf-lib` só embute os dois).
 */
export async function montarPdfDoDocumento({ frente, verso }: ImagensDoDocumento): Promise<Uint8Array> {
	const pdf = await PDFDocument.create()
	for (const bytes of verso ? [frente, verso] : [frente]) {
		const imagem = ehPng(bytes) ? await pdf.embedPng(bytes) : ehJpeg(bytes) ? await pdf.embedJpg(bytes) : null
		if (!imagem) throw new BaseError<DomainErrors>('IMAGEM_DO_DOCUMENTO_INVALIDA')
		const pagina = pdf.addPage([imagem.width, imagem.height])
		pagina.drawImage(imagem, { x: 0, y: 0, width: imagem.width, height: imagem.height })
	}
	return pdf.save()
}
```

Em `identidade/objects/index.ts`: `export * from './pdfDoDocumento'`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`): `bun test src/identidade/objects src/shared/storage`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/shared/storage packages/api/src/identidade/objects
git commit -m "feat(api): server-side document upload and the identity document as a PDF"
```

### Task 7: `POST /identidade/sessao`

**Files:**
- Create: `packages/api/src/identidade/usecases/{AbrirSessaoDeIdentidade,index}.ts`
- Create: `packages/api/src/identidade/usecases/AbrirSessaoDeIdentidade.test.ts`
- Create: `packages/api/src/identidade/handlers/{external,index}.ts`
- Modify: `packages/api/src/identidade/registry.ts`, `packages/api/src/shared/auditoria/acoes.ts`, `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `ProvaDeVidaProvider`, `SessaoDeIdentidadeRepository`, `SessaoDeIdentidade.abrir`, `Jornada.aguardaIdentidade`,
  `TERMOS_VIGENTES` e `AceiteSchema` de `@identificacao/objects`.
- Produces: `POST /identidade/sessao { consentimento: { versao } } → 200 { url: string, provedor: 'DIDIT' | 'MOCK' }`;
  erros `PROVA_DE_VIDA_NAO_CONFIGURADA` 404, `TERMOS_DESATUALIZADOS` 422, `JORNADA_NAO_ENCONTRADA` 404,
  `TRANSICAO_INVALIDA` 409, `PROVA_DE_VIDA_EM_EXCESSO` 429, `PROVA_DE_VIDA_INDISPONIVEL` 503. `rotasExternas` de
  `@identidade/handlers`.

- [ ] **Step 1: Escrever o teste**

`AbrirSessaoDeIdentidade.test.ts` (contra o Postgres):

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { SessaoDeIdentidade } from '@identidade/entities'
import { INSTANCE_REGISTRY } from '@identidade/registry'
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { TERMOS_VIGENTES } from '@identificacao/objects'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { MockProvaDeVidaProvider, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { SHARED_REGISTRY } from '@shared/registry'
import { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { AbrirSessaoDeIdentidade } from './AbrirSessaoDeIdentidade'

const CTX = { clienteId: CLIENTE_ID }
const ENTRADA = { consentimento: { versao: TERMOS_VIGENTES } }
const codigo = async (p: Promise<unknown>) => ((await p.catch(e => e)) as BaseError<string>).code

describe('abrir a sessão de identidade', () => {
	let bed: TestBed
	let abrir: AbrirSessaoDeIdentidade
	let didit: MockProvaDeVidaProvider
	let sessoes: SessaoDeIdentidadeRepository
	let jornadas: JornadaRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY, INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		abrir = bed.resolve(AbrirSessaoDeIdentidade)
		didit = bed.resolve(ProvaDeVidaProvider as never) as MockProvaDeVidaProvider
		sessoes = bed.resolve(SessaoDeIdentidadeRepository)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
		didit.configurado = true
		didit.cenario = 'APROVADA'
		didit.abertas.length = 0
		const j = Jornada.create({ clienteId: CLIENTE_ID })
		j.liberadaSemConsulta()
		await jornadas.save(j)
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('abre na Didit com o CPF do cliente e guarda a sessão com a versão do consentimento', async () => {
		const r = await abrir.execute(ENTRADA, CTX)
		expect(r.provedor).toBe('MOCK')
		expect(r.url).toStartWith('mock:')
		expect(didit.abertas).toEqual([{ clienteId: CLIENTE_ID, cpf: '52998224725', sessaoId: expect.any(String) }])
		const s = await sessoes.findUltimaDoCliente(CLIENTE_ID)
		expect(s?.props().consentimentoVersao).toBe(TERMOS_VIGENTES)
	})

	it('a auditoria diz se reaproveitou, e nunca leva CPF nem a URL', async () => {
		await abrir.execute(ENTRADA, CTX)
		const [evento] = await eventosDe('abrir_sessao_de_identidade')
		expect(evento?.dados).toEqual({ reaproveitada: false })
	})

	it('abrir de novo antes de terminar reaproveita a sessão: uma linha só (Review Focus 4)', async () => {
		const a = await abrir.execute(ENTRADA, CTX)
		const b = await abrir.execute(ENTRADA, CTX)
		expect(b.url).toBe(a.url)
		expect(await sessoes.countDoClienteDesde(CLIENTE_ID, new Date(Date.now() - 60_000))).toBe(1)
	})

	it('sem a Didit configurada: PROVA_DE_VIDA_NAO_CONFIGURADA, e a Didit não é chamada', async () => {
		didit.configurado = false
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_NAO_CONFIGURADA')
		expect(didit.abertas).toHaveLength(0)
	})

	it('consentimento de outra versão: TERMOS_DESATUALIZADOS', async () => {
		expect(await codigo(abrir.execute({ consentimento: { versao: '2026-09' } }, CTX))).toBe('TERMOS_DESATUALIZADOS')
	})

	it('jornada que não espera a identidade: TRANSICAO_INVALIDA', async () => {
		const j = (await jornadas.findByClienteId(CLIENTE_ID)) as Jornada
		j.identidadeDecidida(true)
		await jornadas.save(j)
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('TRANSICAO_INVALIDA')
	})

	it('na sexta sessão nova em 24 h: PROVA_DE_VIDA_EM_EXCESSO, sem chamar a Didit e sem gravar', async () => {
		for (let i = 0; i < 5; i++) {
			const s = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: `d-${i}`, consentimentoVersao: TERMOS_VIGENTES, agora: new Date() })
			s.decidir({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO', etapas: { documento: null, vida: null, rosto: null } }, new Date())
			await sessoes.save(s)
		}
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_EM_EXCESSO')
		expect(didit.abertas).toHaveLength(0)
		expect(await sessoes.countDoClienteDesde(CLIENTE_ID, new Date(Date.now() - 60_000))).toBe(5)
	})

	it('no limite, a sessão inacabada ainda abre (é a mesma), e uma nova não', async () => {
		for (let i = 0; i < 4; i++) {
			const s = SessaoDeIdentidade.abrir({ clienteId: CLIENTE_ID, sessaoDidit: `d-${i}`, consentimentoVersao: TERMOS_VIGENTES, agora: new Date() })
			s.decidir({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO', etapas: { documento: null, vida: null, rosto: null } }, new Date())
			await sessoes.save(s)
		}
		const quinta = await abrir.execute(ENTRADA, CTX)
		expect(await abrir.execute(ENTRADA, CTX)).toEqual(quinta)
		// a Didit decide a quinta: a próxima seria a sexta nova
		await didit.decisao(quinta.url.slice('mock:'.length))
		expect(await codigo(abrir.execute(ENTRADA, CTX))).toBe('PROVA_DE_VIDA_EM_EXCESSO')
	})
})
```

(`eventosDe(acao)` é o auxiliar de `tests/support/auditoria.ts`: a consulta dos eventos de uma ação.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/identidade/usecases/AbrirSessaoDeIdentidade.test.ts`
Expected: FAIL — `Cannot find module './AbrirSessaoDeIdentidade'`.

- [ ] **Step 3: Implementar**

`AbrirSessaoDeIdentidade.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SessaoDeIdentidade } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
import { JANELA_DO_LIMITE_MS, SESSOES_DE_IDENTIDADE_POR_DIA } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import type { ApplicationErrors as ErrosDaIdentificacao } from '@identificacao/errors'
import { AceiteSchema, TERMOS_VIGENTES } from '@identificacao/objects'
import type { ApplicationErrors as ErrosDaJornada, DomainErrors as ErrosDoDominioDaJornada } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider, type ProvaDeVidaErrors } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AbrirSessaoDeIdentidadeInputSchema = z.object({ consentimento: AceiteSchema })
export const AbrirSessaoDeIdentidadeOutputSchema = z.object({ url: z.string(), provedor: z.enum(['DIDIT', 'MOCK']) })

/**
 * A 04A abre a verificação da Didit (task 29, frente 4). O aceite do rosto vai junto (R6) e fica na sessão.
 *
 * **Limite antes da Didit.** Cinco sessões novas por cliente em 24 h. A Didit devolve a mesma sessão inacabada
 * para o mesmo cliente, e essa não conta: no limite, a API ainda pergunta (abrir não gasta cota) e só entrega o link
 * se a sessão já existia. A sessão nova que a Didit criou e não foi entregue vence sozinha, sem custo.
 *
 * A chamada à Didit fica fora da transação: rede não prende conexão do Postgres.
 */
@injectable()
export class AbrirSessaoDeIdentidade extends Handler<
	typeof AbrirSessaoDeIdentidadeInputSchema,
	typeof AbrirSessaoDeIdentidadeOutputSchema
> {
	readonly name = 'abrir_sessao_de_identidade'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AbrirSessaoDeIdentidadeInputSchema
	readonly outputSchema = AbrirSessaoDeIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly jornadas: JornadaRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		if (!this.provaDeVida.configurado) throw new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_NAO_CONFIGURADA')
		if (input.consentimento.versao !== TERMOS_VIGENTES)
			throw new BaseError<ErrosDaIdentificacao>('TERMOS_DESATUALIZADOS')

		const jornada = await this.jornadas.findByClienteId(clienteId, ctx.tx)
		if (!jornada) throw new BaseError<ErrosDaJornada>('JORNADA_NAO_ENCONTRADA')
		if (!jornada.aguardaIdentidade)
			throw new BaseError<ErrosDoDominioDaJornada>('TRANSICAO_INVALIDA', { estado: jornada.estado })

		const agora = new Date()
		const recentes = await this.sessoes.countDoClienteDesde(clienteId, new Date(agora.getTime() - JANELA_DO_LIMITE_MS), ctx.tx)
		const noLimite = recentes >= SESSOES_DE_IDENTIDADE_POR_DIA
		const ultima = await this.sessoes.findUltimaDoCliente(clienteId, ctx.tx)
		// no limite e sem sessão inacabada, nem pergunta à Didit
		if (noLimite && (!ultima || ultima.decidida)) throw new BaseError<ApplicationErrors>('PROVA_DE_VIDA_EM_EXCESSO')

		const cliente = await this.clientes.findById(clienteId, ctx.tx)
		if (!cliente) throw new BaseError<ErrosDaJornada>('JORNADA_NAO_ENCONTRADA')
		const aberta = await this.provaDeVida.abrirSessao({ clienteId, cpf: cliente.cpf.value })

		return this.withTransaction(ctx, async tx => {
			const existente = await this.sessoes.findBySessaoDidit(aberta.sessaoId, tx)
			if (!existente && noLimite) throw new BaseError<ApplicationErrors>('PROVA_DE_VIDA_EM_EXCESSO')
			const sessao =
				existente ??
				SessaoDeIdentidade.abrir({
					clienteId,
					sessaoDidit: aberta.sessaoId,
					consentimentoVersao: input.consentimento.versao,
					agora,
				})
			const nova = existente ? false : await this.sessoes.insertIfNew(sessao, tx)
			const gravada = nova ? sessao : ((await this.sessoes.findBySessaoDidit(aberta.sessaoId, tx)) as SessaoDeIdentidade)
			await this.auditar(tx, ctx, {
				entidade: 'prova_de_vida',
				entidadeId: gravada.id.value,
				clienteId,
				dados: { reaproveitada: !nova },
			})
			return { url: aberta.url, provedor: this.provaDeVida.nome }
		})
	}
}
```

`usecases/index.ts`: `export * from './AbrirSessaoDeIdentidade'`. No `registry.ts` do módulo, `usecases` ganha
`{ token: AbrirSessaoDeIdentidade, instance: AbrirSessaoDeIdentidade }`.

Em `shared/auditoria/acoes.ts`, numa seção nova `// identidade (task 29, frente 4)`:

```ts
	/** Abriu (ou reaproveitou) a sessão da Didit. Nunca o CPF nem o link, que leva o token da sessão. */
	abrir_sessao_de_identidade: z.object({ reaproveitada: z.boolean() }),
```

`handlers/external.ts`:

```ts
import { LIMITE_POR_IP_DA_IDENTIDADE } from '@identidade/objects'
import { AbrirSessaoDeIdentidade } from '@identidade/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { criarRateLimit } from '@shared/http/middlewares/RateLimit'

/** A identidade do app (task 29, frente 4). Contador de IP próprio: não divide a janela com a identificação. */
const limite = criarRateLimit({ limite: LIMITE_POR_IP_DA_IDENTIDADE })

export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/identidade/sessao', AbrirSessaoDeIdentidade, {
		middlewares: [portaDoApp, limite],
		erros: {
			PROVA_DE_VIDA_NAO_CONFIGURADA: 404,
			JORNADA_NAO_ENCONTRADA: 404,
			TRANSICAO_INVALIDA: 409,
			TERMOS_DESATUALIZADOS: 422,
			PROVA_DE_VIDA_EM_EXCESSO: 429,
			PROVA_DE_VIDA_INDISPONIVEL: 503,
		},
	})
}
```

`handlers/index.ts`: `export * from './external'`.

Em `src/index.ts`: importar `{ rotasExternas as identidadeExterno }` de `'@identidade/handlers'` e
`{ INSTANCE_REGISTRY as IDENTIDADE_REGISTRY }` de `'@identidade/registry'`; `registerAll(container,
IDENTIDADE_REGISTRY.real)` logo depois do da jornada; `identidadeExterno` na lista do `createApp`, depois de
`identificacaoExterno`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/identidade src/shared/auditoria`
Expected: PASS (o teste do catálogo da auditoria aceita a ação nova).

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identidade packages/api/src/shared/auditoria/acoes.ts packages/api/src/index.ts
git commit -m "feat(api): open the Didit identity session with the face consent and limits"
```

### Task 8: A decisão entra na jornada (`GET /identidade/sessao`)

**Files:**
- Create: `packages/api/src/identidade/usecases/{AplicarDecisaoDaIdentidade,ConsultarSessaoDeIdentidade}.ts`
- Create: `packages/api/src/identidade/usecases/DecisaoDaIdentidade.test.ts`
- Modify: `packages/api/src/identidade/usecases/index.ts`, `registry.ts`, `handlers/external.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`

**Interfaces:**
- Consumes: Tasks 3–7; `DocumentoRepository.ultimaTentativa(clienteId, tipo, personalizadoId, tx)`,
  `Documento.criar`, `Documento.confirmarEnvio`, `DocumentoStorage.enviar/remove`.
- Produces:
  - `AplicarDecisaoDaIdentidade.execute({ sessaoDidit: string, decisao: DecisaoFinal }, ctx) → { situacao }`;
  - `GET /identidade/sessao → 200 { situacao: 'AGUARDANDO' | 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO' | 'DOCUMENTO_NAO_CONFIRMADO' | 'EXPIRADA' }`,
    404 `SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA`.

- [ ] **Step 1: Escrever o teste**

`DecisaoDaIdentidade.test.ts` (contra o Postgres; registries `[SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY,
DOCUMENTO_REGISTRY, INSTANCE_REGISTRY]`; no `beforeEach`, cliente, jornada em `PODE_CONTINUAR`, Mock com
`cenario = 'APROVADA'`, `falharAoApagar = false`, `apagadas.length = 0`, e `storage.enviados.clear()` no
`MockDocumentoStorage`… **atenção:** no modo `integration` o `DocumentoStorage` é o Supabase; neste arquivo registrar
por cima, depois do `TestBed.create`, `container.registerSingleton(DocumentoStorage as never, MockDocumentoStorage)`
com `testContainer: container`, como o `Identificacao.http.test.ts` faz com o container). Um auxiliar abre a sessão
pelo usecase da Task 7 e devolve o `sessaoDidit`.

```ts
	const abrirSessao = async () => {
		const { url } = await abrir.execute({ consentimento: { versao: TERMOS_VIGENTES } }, CTX)
		return url.slice('mock:'.length)
	}
	const estado = async () => (await jornadas.findByClienteId(CLIENTE_ID))?.estado
	const documentosRg = async () =>
		(await documentos.findDoCliente(CLIENTE_ID)).filter(d => d.tipo === TipoDocumento.RG_CPF)

	it('aprovada: IDENTIDADE_CONFIRMADA, um RG_CPF em PDF do app aguardando revisão, e a sessão apagada na Didit', async () => {
		const sessao = await abrirSessao()
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
		const [rg] = await documentosRg()
		expect(rg?.origem).toBe(OrigemDocumento.APP)
		expect(rg?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		expect(rg?.contentType).toBe('application/pdf')
		const arquivo = storage.enviados.get(rg?.chave as string)
		expect(new TextDecoder().decode(arquivo?.bytes.slice(0, 4))).toBe('%PDF')
		expect(didit.apagadas).toEqual([sessao])
		expect((await sessoes.findBySessaoDidit(sessao))?.pendenteDeApagar).toBe(false)
	})

	it('rosto recusado: FACE_FALHOU, sem documento, e apagada na Didit', async () => {
		await abrirSessao()
		didit.cenario = 'ROSTO_RECUSADO'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'ROSTO_NAO_CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
		expect(didit.apagadas).toHaveLength(1)
	})

	it('expirada: a jornada não muda e a sessão fica decidida', async () => {
		await abrirSessao()
		didit.cenario = 'EXPIRADA'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'EXPIRADA' })
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('em andamento: AGUARDANDO, e a segunda consulta em menos de 5 s não vai à Didit', async () => {
		await abrirSessao()
		didit.cenario = 'EM_ANDAMENTO'
		didit.consultas = 0
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
		expect(didit.consultas).toBe(1)
	})

	it('a Didit fora do ar responde AGUARDANDO, sem erro para o app', async () => {
		await abrirSessao()
		didit.cenario = 'INDISPONIVEL'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
	})

	it('o webhook e a consulta juntos aplicam uma vez só (Review Focus 1)', async () => {
		const sessao = await abrirSessao()
		const decisao = await didit.decisao(sessao)
		if (!decisao.final) throw new Error('o Mock devia decidir')
		const { final: _, ...final } = decisao
		const [a, b] = await Promise.all([
			aplicar.execute({ sessaoDidit: sessao, decisao: final }, {}),
			aplicar.execute({ sessaoDidit: sessao, decisao: final }, {}),
		])
		expect([a.situacao, b.situacao]).toEqual(['CONFIRMADO', 'CONFIRMADO'])
		expect(await documentosRg()).toHaveLength(1)
		expect(storage.enviados.size).toBe(1)
		const eventos = await eventosDe('aplicar_decisao_da_identidade')
		expect(eventos.map(e => (e.dados as { repetida: boolean }).repetida).sort()).toEqual([false, true])
	})

	it('aprovada, mas a imagem não baixa: nada muda, e a próxima consulta aplica (Review Focus 2)', async () => {
		await abrirSessao()
		didit.cenario = 'IMAGEM_FALHA'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'AGUARDANDO' })
		expect(await estado()).toBe(EstadoJornada.PODE_CONTINUAR)
		didit.cenario = 'APROVADA'
		setSystemTime(new Date(Date.now() + 6000))
		try {
			expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		} finally {
			setSystemTime()
		}
	})

	it('aprovada sem a frente do documento: DOCUMENTO_NAO_CONFIRMADO e FACE_FALHOU (P8, Review Focus 3)', async () => {
		await abrirSessao()
		didit.cenario = 'SEM_IMAGEM'
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'DOCUMENTO_NAO_CONFIRMADO' })
		expect(await estado()).toBe(EstadoJornada.FACE_FALHOU)
		expect(await documentosRg()).toHaveLength(0)
	})

	it('a exclusão que falha deixa a sessão pendente para a rotina', async () => {
		const sessao = await abrirSessao()
		didit.falharAoApagar = true
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect((await sessoes.findBySessaoDidit(sessao))?.pendenteDeApagar).toBe(true)
	})

	it('a jornada que já não espera a identidade grava a decisão e não sobe documento', async () => {
		const sessao = await abrirSessao()
		const j = (await jornadas.findByClienteId(CLIENTE_ID)) as Jornada
		j.identidadeDecidida(true)
		await jornadas.save(j)
		expect(await consultar.execute({}, CTX)).toEqual({ situacao: 'CONFIRMADO' })
		expect(await documentosRg()).toHaveLength(0)
		expect(storage.enviados.size).toBe(0)
		expect((await sessoes.findBySessaoDidit(sessao))?.decidida).toBe(true)
	})

	it('sem sessão: SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA', async () => {
		const erro = (await consultar.execute({}, CTX).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')
	})

	it('o log da Didit fora do ar não leva o link da sessão', async () => {
		const sessao = await abrirSessao()
		didit.cenario = 'IMAGEM_FALHA'
		const linhas: string[] = []
		const original = console.error
		console.error = (...partes: unknown[]) => void linhas.push(partes.map(String).join(' '))
		try {
			await consultar.execute({}, CTX)
		} finally {
			console.error = original
		}
		expect(linhas.length).toBeGreaterThan(0)
		expect(linhas.join('\n')).not.toContain(`mock:${sessao}`)
		expect(linhas.join('\n')).not.toContain('52998224725')
	})

	it('a auditoria da decisão não leva imagem, link nem CPF', async () => {
		await abrirSessao()
		await consultar.execute({}, CTX)
		const [evento] = await eventosDe('aplicar_decisao_da_identidade')
		expect(Object.keys(evento?.dados as object).sort()).toEqual(['documentoId', 'repetida', 'resultado'])
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/identidade/usecases/DecisaoDaIdentidade.test.ts`
Expected: FAIL — os usecases não existem.

- [ ] **Step 3: Implementar**

`AplicarDecisaoDaIdentidade.ts`:

```ts
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { SITUACOES_DA_IDENTIDADE, type SessaoDeIdentidade } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
import { montarPdfDoDocumento } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DecisaoFinalSchema, ProvaDeVidaProvider } from '@shared/provaDeVida'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AplicarDecisaoDaIdentidadeInputSchema = z.object({
	sessaoDidit: z.string().min(1),
	decisao: DecisaoFinalSchema,
})
export const AplicarDecisaoDaIdentidadeOutputSchema = z.object({ situacao: z.enum(SITUACOES_DA_IDENTIDADE) })

const SEM_DOCUMENTO = new Set(['DOCUMENTO_SEM_IMAGEM', 'IMAGEM_DO_DOCUMENTO_INVALIDA'])

/**
 * A decisão final da Didit entra na jornada (task 29, frente 4). Chamado pela consulta do app e pelo aviso da Didit
 * (`ConsultarSessaoDeIdentidade`, `ReceberAvisoDaDidit`), que podem chegar juntos: a sessão travada decide uma vez, e
 * a segunda chamada só registra que repetiu (Review Focus 1).
 *
 * No aprovado, a foto do documento vira o `RG_CPF` da primeira leva (R9), baixada e gravada **antes** da transação
 * (rede fora do Postgres); o arquivo que não entrou (corrida ou jornada que já não esperava) sai do bucket. Imagem que
 * não baixa deixa tudo como estava (Review Focus 2): quem chamou tenta de novo. Aprovado sem a frente vira
 * `DOCUMENTO_NAO_CONFIRMADO` (P8).
 *
 * Depois do commit, a sessão é apagada na Didit. Falhou, fica para a rotina diária.
 */
@injectable()
export class AplicarDecisaoDaIdentidade extends Handler<
	typeof AplicarDecisaoDaIdentidadeInputSchema,
	typeof AplicarDecisaoDaIdentidadeOutputSchema
> {
	readonly name = 'aplicar_decisao_da_identidade'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AplicarDecisaoDaIdentidadeInputSchema
	readonly outputSchema = AplicarDecisaoDaIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly jornadas: JornadaRepository,
		private readonly documentos: DocumentoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.sessoes.findBySessaoDidit(input.sessaoDidit, ctx.tx)
		if (!lida) throw new BaseError<ApplicationErrors>('SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')

		let resultado = input.decisao.resultado
		let documento: Documento | null = null
		if (resultado === 'CONFIRMADO' && !lida.decidida) {
			const pdf = await tryCatchAsync(async () =>
				montarPdfDoDocumento(await this.provaDeVida.baixarDocumento(input.sessaoDidit)),
			)
			if (pdf.error) {
				if (!(pdf.error instanceof BaseError && SEM_DOCUMENTO.has(pdf.error.code))) throw pdf.error
				resultado = 'DOCUMENTO_NAO_CONFIRMADO'
			} else {
				const clienteId = lida.clienteId.value
				const tentativa = (await this.documentos.ultimaTentativa(clienteId, TipoDocumento.RG_CPF, null, ctx.tx)) + 1
				documento = Documento.criar({
					clienteId,
					negociacaoId: null,
					tipo: TipoDocumento.RG_CPF,
					origem: OrigemDocumento.APP,
					nomeArquivo: 'documento-de-identidade.pdf',
					contentType: 'application/pdf',
					tamanhoBytes: pdf.data.byteLength,
					anexadoPor: null,
					tentativa,
				})
				await this.storage.enviar(documento.chave, pdf.data, 'application/pdf')
			}
		}

		const { situacao, aplicada } = await this.withTransaction(ctx, async tx => {
			const sessao = (await this.sessoes.findBySessaoDiditForUpdate(input.sessaoDidit, tx)) as SessaoDeIdentidade
			if (sessao.decidida) {
				await this.auditar(tx, ctx, {
					entidade: 'prova_de_vida',
					entidadeId: sessao.id.value,
					clienteId: sessao.clienteId.value,
					dados: { resultado: sessao.situacao, repetida: true, documentoId: null },
				})
				return { situacao: sessao.situacao, aplicada: false }
			}
			const jornada = await this.jornadas.findByClienteIdForUpdate(sessao.clienteId.value, tx)
			const anda = resultado !== 'EXPIRADA' && jornada?.aguardaIdentidade === true
			if (anda && jornada) {
				if (resultado === 'CONFIRMADO' && documento) {
					documento.confirmarEnvio()
					await this.documentos.save(documento, tx)
				}
				jornada.identidadeDecidida(resultado === 'CONFIRMADO')
				await this.jornadas.save(jornada, tx)
			}
			sessao.decidir({ ...input.decisao, resultado }, new Date())
			await this.sessoes.save(sessao, tx)
			await this.auditar(tx, ctx, {
				entidade: 'prova_de_vida',
				entidadeId: sessao.id.value,
				clienteId: sessao.clienteId.value,
				dados: {
					resultado,
					repetida: false,
					documentoId: documento?.situacao === SituacaoDocumento.AGUARDANDO_REVISAO ? documento.id.value : null,
				},
			})
			return { situacao: sessao.situacao, aplicada: true }
		})

		// o arquivo que não virou documento (corrida perdida, ou jornada que já não esperava) não fica no bucket
		if (documento && documento.situacao === SituacaoDocumento.ENVIANDO) {
			const chave = documento.chave
			await tryCatchAsync(() => this.storage.remove(chave))
		}
		if (aplicada) await this.apagarNaDidit(input.sessaoDidit, ctx)
		return { situacao }
	}

	private async apagarNaDidit(sessaoDidit: string, ctx: ExecutionContext): Promise<void> {
		const apagou = await tryCatchAsync(() => this.provaDeVida.apagarSessao(sessaoDidit))
		if (apagou.error) return // a rotina diária tenta de novo (PR D)
		await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findBySessaoDiditForUpdate(sessaoDidit, tx)
			if (!sessao) return
			sessao.marcarApagada(new Date())
			await this.sessoes.save(sessao, tx)
		})
	}
}
```

`ConsultarSessaoDeIdentidade.ts`:

```ts
import { SITUACOES_DA_IDENTIDADE } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import type { AuthErrors } from '@shared/auth'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'

export const ConsultarSessaoDeIdentidadeInputSchema = z.object({})
export const ConsultarSessaoDeIdentidadeOutputSchema = z.object({ situacao: z.enum(SITUACOES_DA_IDENTIDADE) })

const AGUARDANDO = { situacao: 'AGUARDANDO' as const }

/**
 * A tela de espera do app (04E) pergunta a cada 3 s. A resposta sai da sessão gravada; sem decisão, a API pergunta
 * à Didit no máximo a cada 5 s por sessão, para não depender só do aviso (spec). `somente-leitura` (plano P11): a
 * auditoria é do `AplicarDecisaoDaIdentidade`, chamado só com a decisão final. A Didit fora do ar responde
 * `AGUARDANDO`: o app segue esperando, e o erro vai para o log.
 */
@injectable()
export class ConsultarSessaoDeIdentidade extends Handler<
	typeof ConsultarSessaoDeIdentidadeInputSchema,
	typeof ConsultarSessaoDeIdentidadeOutputSchema
> {
	readonly name = 'consultar_sessao_de_identidade'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ConsultarSessaoDeIdentidadeInputSchema
	readonly outputSchema = ConsultarSessaoDeIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly aplicar: AplicarDecisaoDaIdentidade,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const ultima = await this.sessoes.findUltimaDoCliente(clienteId, ctx.tx)
		if (!ultima) throw new BaseError<ApplicationErrors>('SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA')
		if (ultima.decidida) return { situacao: ultima.situacao }

		const agora = new Date()
		const liberada = await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findBySessaoDiditForUpdate(ultima.sessaoDidit, tx)
			if (!sessao || sessao.decidida || !sessao.podeConsultar(agora)) return false
			sessao.marcarConsulta(agora)
			await this.sessoes.save(sessao, tx)
			return true
		})
		if (!liberada) return AGUARDANDO

		const lida = await tryCatchAsync(() => this.provaDeVida.decisao(ultima.sessaoDidit))
		if (lida.error) {
			console.error(`[identidade] decisão da Didit indisponível\n${erroParaOLog(lida.error)}`)
			return AGUARDANDO
		}
		if (!lida.data.final) return AGUARDANDO
		const { final: _, ...decisao } = lida.data
		const aplicada = await tryCatchAsync(() =>
			this.aplicar.execute({ sessaoDidit: ultima.sessaoDidit, decisao }, ctx),
		)
		if (aplicada.error) {
			const indisponivel = aplicada.error instanceof BaseError && aplicada.error.code === 'PROVA_DE_VIDA_INDISPONIVEL'
			if (!indisponivel) throw aplicada.error
			console.error(`[identidade] documento da Didit não baixou\n${erroParaOLog(aplicada.error)}`)
			return AGUARDANDO
		}
		return aplicada.data
	}
}
```

`usecases/index.ts` exporta os três; o `registry.ts` do módulo ganha os dois em `usecases`. Em `handlers/external.ts`:

```ts
	rota.get('/identidade/sessao', ConsultarSessaoDeIdentidade, {
		middlewares: [portaDoApp],
		erros: { SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA: 404 },
	})
```

Em `acoes.ts`, na seção da identidade:

```ts
	/**
	 * A decisão da Didit aplicada (ou repetida, quando o aviso e a consulta chegam juntos). O resultado e o documento
	 * criado; os scores ficam na `prova_de_vida`. Nunca imagem, link ou CPF.
	 */
	aplicar_decisao_da_identidade: z.object({
		resultado: z.string(),
		repetida: z.boolean(),
		documentoId: z.string().nullable(),
	}),
```


- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/identidade`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identidade packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): apply the Didit decision to the journey and copy the identity document"
```

### Task 9: O aviso da Didit (`POST /webhooks/didit`)

**Files:**
- Create: `packages/api/src/identidade/middlewares/avisoDaDidit.ts`
- Create: `packages/api/src/identidade/usecases/ReceberAvisoDaDidit.ts`
- Create: `packages/api/src/identidade/handlers/Aviso.http.test.ts`
- Modify: `packages/api/src/identidade/usecases/index.ts`, `registry.ts`, `handlers/external.ts`

**Interfaces:**
- Consumes: `ProvaDeVidaProvider.conferirAviso`, `SessaoDeIdentidade.jaRecebeu/registrarAviso`,
  `AplicarDecisaoDaIdentidade`.
- Produces: `POST /webhooks/didit` → 200 `{ recebido: true }`; 401 `AVISO_INVALIDO`; 404 `ROTA_NAO_ENCONTRADA` sem a
  Didit configurada; 503 `PROVA_DE_VIDA_INDISPONIVEL` (a Didit tenta de novo).

- [ ] **Step 1: Escrever o teste por HTTP**

`Aviso.http.test.ts`, no molde do `Identificacao.http.test.ts` (Hono com `createRouter`, `testContainer: container`,
registries `[SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY, DOCUMENTO_REGISTRY, INSTANCE_REGISTRY]`,
`MockDocumentoStorage` registrado por cima, cliente e jornada em `PODE_CONTINUAR` e uma sessão aberta pela Task 7 no
`beforeEach`):

```ts
	const avisar = (corpo: object, segredo = SEGREDO_DO_MOCK, segundos = Math.floor(Date.now() / 1000)) => {
		const cru = JSON.stringify(corpo)
		return app.request('/webhooks/didit', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-signature': assinarAviso(cru, segredo),
				'x-timestamp': String(segundos),
			},
			body: cru,
		})
	}

	it('assinado: busca a decisão pela API e aplica', async () => {
		const r = await avisar({ session_id: sessao, event_id: 'e-1', status: 'Approved', webhook_type: 'status.updated' })
		expect(r.status).toBe(200)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})

	it('o corpo não manda: o aviso diz Approved, a API diz recusado, vale a API', async () => {
		didit.cenario = 'ROSTO_RECUSADO'
		await avisar({ session_id: sessao, event_id: 'e-1', status: 'Approved', decision: { status: 'Approved' } })
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.FACE_FALHOU)
	})

	it('assinatura errada: 401, sem perguntar à Didit', async () => {
		didit.consultas = 0
		const r = await avisar({ session_id: sessao, event_id: 'e-1' }, 'outro-segredo')
		expect(r.status).toBe(401)
		expect(await r.json()).toEqual({ error: 'AVISO_INVALIDO' })
		expect(didit.consultas).toBe(0)
	})

	it('horário velho: 401', async () => {
		const r = await avisar({ session_id: sessao, event_id: 'e-1' }, SEGREDO_DO_MOCK, Math.floor(Date.now() / 1000) - 301)
		expect(r.status).toBe(401)
	})

	it('o mesmo evento duas vezes (a Didit repete): a segunda não pergunta à Didit', async () => {
		didit.cenario = 'EM_ANDAMENTO'
		await avisar({ session_id: sessao, event_id: 'e-1' })
		didit.consultas = 0
		await avisar({ session_id: sessao, event_id: 'e-1' })
		expect(didit.consultas).toBe(0)
	})

	it('sessão que a API não conhece: 200 e nada muda', async () => {
		const r = await avisar({ session_id: 'nao-existe', event_id: 'e-9' })
		expect(r.status).toBe(200)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('sem a Didit configurada: 404', async () => {
		didit.configurado = false
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(404)
	})

	it('a Didit fora do ar ao buscar a decisão: 503, para ela repetir o aviso', async () => {
		didit.cenario = 'INDISPONIVEL'
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(503)
		didit.cenario = 'APROVADA'
		expect((await avisar({ session_id: sessao, event_id: 'e-1' })).status).toBe(200)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.IDENTIDADE_CONFIRMADA)
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/identidade/handlers/Aviso.http.test.ts`
Expected: FAIL — 404 na rota (não existe).

- [ ] **Step 3: Implementar**

`middlewares/avisoDaDidit.ts`:

```ts
import type { HonoEnv } from '@shared/http/HonoEnv'
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { createMiddleware } from 'hono/factory'
import { container } from 'tsyringe-neo'

/**
 * Confere o aviso da Didit antes do usecase: o `X-Signature` é o HMAC-SHA256 dos bytes exatos do corpo, então o
 * corpo é lido cru aqui, antes do parse do `Router` (o Hono guarda o corpo lido e o `json()` de depois funciona).
 * Sem a Didit configurada, a rota não existe.
 */
export const avisoDaDidit = createMiddleware<HonoEnv>(async (c, next) => {
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	const provaDeVida = container.resolve(ProvaDeVidaProvider as any) as ProvaDeVidaProvider
	if (!provaDeVida.configurado) return c.json({ error: 'ROTA_NAO_ENCONTRADA' }, 404)
	const corpo = await c.req.text()
	const aviso = provaDeVida.conferirAviso(
		corpo,
		{ assinatura: c.req.header('x-signature') ?? null, horario: c.req.header('x-timestamp') ?? null },
		new Date(),
	)
	if (!aviso) return c.json({ error: 'AVISO_INVALIDO' }, 401)
	await next()
})
```

`ReceberAvisoDaDidit.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'

export const ReceberAvisoDaDiditInputSchema = z.object({ session_id: z.string().min(1), event_id: z.string().min(1) })
export const ReceberAvisoDaDiditOutputSchema = z.object({ recebido: z.literal(true) })

/**
 * O aviso da Didit, com a assinatura já conferida (`avisoDaDidit`). O corpo não decide nada: a decisão vem da API
 * da Didit. O `event_id` se repete nas novas tentativas dela, e o evento já tratado é ignorado; ele só é gravado
 * **depois** de tratar, para a nova tentativa de um aviso que falhou (503) ser tratada. Sessão desconhecida
 * responde 200, senão a Didit repetiria para sempre. `somente-leitura` (P11): quem audita é o
 * `AplicarDecisaoDaIdentidade`.
 */
@injectable()
export class ReceberAvisoDaDidit extends Handler<
	typeof ReceberAvisoDaDiditInputSchema,
	typeof ReceberAvisoDaDiditOutputSchema
> {
	readonly name = 'receber_aviso_da_didit'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ReceberAvisoDaDiditInputSchema
	readonly outputSchema = ReceberAvisoDaDiditOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly aplicar: AplicarDecisaoDaIdentidade,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const sessao = await this.sessoes.findBySessaoDidit(input.session_id, ctx.tx)
		if (!sessao || sessao.decidida || sessao.jaRecebeu(input.event_id)) return { recebido: true }

		const decisao = await this.provaDeVida.decisao(input.session_id)
		if (decisao.final) {
			const { final: _, ...final } = decisao
			await this.aplicar.execute({ sessaoDidit: input.session_id, decisao: final }, ctx)
		}

		await this.withTransaction(ctx, async tx => {
			const atual = await this.sessoes.findBySessaoDiditForUpdate(input.session_id, tx)
			if (!atual) return
			atual.registrarAviso(input.event_id)
			await this.sessoes.save(atual, tx)
		})
		return { recebido: true }
	}
}
```

Exportar e registrar. Em `handlers/external.ts`:

```ts
	/** Sem `portaDoApp`: o aviso vem da Didit, não do app. A assinatura é a porta (`avisoDaDidit`). */
	rota.post('/webhooks/didit', ReceberAvisoDaDidit, {
		middlewares: [avisoDaDidit],
		erros: { PROVA_DE_VIDA_INDISPONIVEL: 503 },
	})
```

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/identidade`
Expected: PASS. Se o teste "assinado" falhar com o corpo vazio no usecase, o `c.req.json()` do `Router` não reaproveitou
o corpo lido: no `avisoDaDidit`, guardar o texto com `c.set` não resolve o `Router`; a correção é ler com
`await c.req.raw.clone().text()` em vez de `c.req.text()`.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identidade
git commit -m "feat(api): signed Didit webhook that re-reads the decision"
```

### Task 10: Sem a Didit, o `GET /jornada` segue no explorar

**Files:**
- Modify: `packages/api/src/jornada/usecases/ObterJornada.ts`
- Modify: `packages/api/src/jornada/usecases/ObterJornada.test.ts`

**Interfaces:**
- Consumes: `ProvaDeVidaProvider.configurado`, `Jornada.aguardaIdentidade`, `Jornada.telaAtual()`.
- Produces: com `configurado = false`, `telaAtual = '13-explorar'` para `PODE_CONTINUAR`, `DOCUMENTO_ENVIADO` e
  `FACE_FALHOU`; o `estado` segue o de verdade (o app escolhe a faixa por ele).

- [ ] **Step 1: Escrever o teste**

Em `ObterJornada.test.ts` (acrescentar `SHARED_REGISTRY` aos registries, se ainda não houver, e resolver o
`ProvaDeVidaProvider` como `MockProvaDeVidaProvider`):

```ts
	describe('sem a Didit configurada (task 29, frente 4)', () => {
		afterEach(() => {
			didit.configurado = true
		})

		it('quem espera a identidade fica no explorar, com o estado de verdade', async () => {
			const j = Jornada.create({ clienteId: CLIENTE_ID })
			j.liberadaSemConsulta()
			await jornadas.save(j)
			didit.configurado = false
			expect(await obter.execute({}, { clienteId: CLIENTE_ID })).toMatchObject({
				estado: EstadoJornada.PODE_CONTINUAR,
				telaAtual: TelaId.EXPLORAR,
			})
		})

		it('com a Didit, a mesma jornada abre a 04A', async () => {
			const j = Jornada.create({ clienteId: CLIENTE_ID })
			j.liberadaSemConsulta()
			await jornadas.save(j)
			expect((await obter.execute({}, { clienteId: CLIENTE_ID })).telaAtual).toBe(TelaId.IDENTIDADE_INTRO)
		})
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/ObterJornada.test.ts`
Expected: FAIL — `telaAtual` é a 04A com a Didit desligada.

- [ ] **Step 3: Implementar**

No `ObterJornada`, injetar `private readonly provaDeVida: ProvaDeVidaProvider` (com o `biome-ignore`) e trocar a
linha da tela:

```ts
		// sem a Didit, a identidade não existe em produção: o cliente vê os imóveis com a faixa "Em breve" (frente 4)
		const telaAtual =
			!this.provaDeVida.configurado && jornada.aguardaIdentidade ? TelaId.EXPLORAR : jornada.telaAtual()
```

e devolver `telaAtual` no objeto. Todo teste que monta o `ObterJornada` pelos registries
(`rg -l "JORNADA_REGISTRY" packages/api/src --glob '*.test.ts'`) precisa do `SHARED_REGISTRY` na lista, onde a porta é
registrada; acrescentar onde faltar.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada src/identificacao`
Expected: PASS.

- [ ] **Step 5: Commit, revisão e PR**

```bash
git add packages/api/src/jornada
git commit -m "feat(api): without Didit, journeys waiting for identity stay on explore"
```

Rodar a bateria inteira da API (de `packages/api`, com a trava): `bun test`, `bun x tsc --noEmit -p .` e
`bun run lint`. Depois o `revisar-pr` sobre o diff. PR com: as rotas novas, a migration (só cria tabela), o plano de
release (`DRY_RUN=true` e depois a rodada, **com o ok do Gabriel**, `EXPECT_MIGRATION=0075_prova_de_vida`), e "não
mesclar antes da migration em produção".

---
## PR C — `feat/task-29-f4-c-preaprovacao-api`

Worktree `.worktrees/task-29-f4-c`, branch a partir da `origin/main` **com a PR B mesclada** (usa a `Jornada` da Task 3
e o `ProvaDeVidaProvider` da Task 4). Sem migration.

### Task 11: O conjunto vigente da primeira leva do app

**Files:**
- Create: `packages/api/src/documento/objects/PrimeiraLevaDoApp.ts` e `PrimeiraLevaDoApp.test.ts`
- Modify: `packages/api/src/documento/objects/index.ts`

**Interfaces:**
- Consumes: `exigencias('PRIMEIRA', renda)` (`documento/objects/Exigencias.ts`), `Documento`.
- Produces: `primeiraLevaDoApp(documentos: readonly Documento[], renda: TipoRenda | null): PrimeiraLevaDoApp`, com
  `vigentes: Documento[]`, `completa`, `aguardandoRevisao`, `todosAprovados`, `comprovanteEnviado: boolean`,
  `devolvidos: { tipo: TipoDocumento; motivo: string | null }[]`, `contrachequesDevolvidos: number`,
  `identidadeDevolvida: boolean`.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { primeiraLevaDoApp } from './PrimeiraLevaDoApp'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
let n = 0
const doc = (
	tipo: TipoDocumento,
	situacao: SituacaoDocumento,
	extra: { minutos?: number; motivo?: string; origem?: OrigemDocumento; negociacaoId?: string } = {},
) =>
	Documento.restore({
		id: crypto.randomUUID(),
		clienteId: CLIENTE,
		negociacaoId: extra.negociacaoId ?? null,
		tipo,
		origem: extra.origem ?? OrigemDocumento.APP,
		situacao,
		nomeArquivo: 'a.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 10,
		tentativa: ++n,
		anexadoPor: null,
		revisadoPor: null,
		revisadoEm: null,
		motivoDevolucao: extra.motivo ?? null,
		enviadoEm: new Date(Date.UTC(2026, 9, 19, 12, extra.minutos ?? n)),
	})
const { RG_CPF, CONTRACHEQUE, COMPROVANTE_RESIDENCIA } = TipoDocumento
const { AGUARDANDO_REVISAO: AGUARDANDO, APROVADO, DEVOLVIDO, ENVIANDO } = SituacaoDocumento

describe('a primeira leva do app (task 29, frente 4)', () => {
	it('formal completo: identidade, dois contracheques e o comprovante', () => {
		const l = primeiraLevaDoApp(
			[doc(RG_CPF, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO), doc(CONTRACHEQUE, AGUARDANDO), doc(COMPROVANTE_RESIDENCIA, AGUARDANDO)],
			TipoRenda.FORMAL,
		)
		expect(l.completa).toBe(true)
		expect(l.aguardandoRevisao).toBe(true)
		expect(l.todosAprovados).toBe(false)
		expect(l.comprovanteEnviado).toBe(true)
	})

	it('o informal não precisa de contracheque', () => {
		const l = primeiraLevaDoApp([doc(RG_CPF, APROVADO), doc(COMPROVANTE_RESIDENCIA, APROVADO)], TipoRenda.INFORMAL)
		expect(l.completa).toBe(true)
		expect(l.todosAprovados).toBe(true)
	})

	it('sem comprovante não está completa', () => {
		const l = primeiraLevaDoApp([doc(RG_CPF, APROVADO)], TipoRenda.INFORMAL)
		expect(l.completa).toBe(false)
		expect(l.comprovanteEnviado).toBe(false)
		expect(l.devolvidos).toEqual([])
	})

	it('o contracheque devolvido aparece com o motivo e conta para o desconto', () => {
		const l = primeiraLevaDoApp(
			[doc(RG_CPF, APROVADO), doc(CONTRACHEQUE, APROVADO), doc(CONTRACHEQUE, DEVOLVIDO, { motivo: 'Embaçado' }), doc(COMPROVANTE_RESIDENCIA, APROVADO)],
			TipoRenda.FORMAL,
		)
		expect(l.completa).toBe(false)
		expect(l.devolvidos).toEqual([{ tipo: CONTRACHEQUE, motivo: 'Embaçado' }])
		expect(l.contrachequesDevolvidos).toBe(1)
		expect(l.identidadeDevolvida).toBe(false)
	})

	it('o contracheque reenviado entra no lugar do devolvido, e o aprovado continua contando', () => {
		const l = primeiraLevaDoApp(
			[
				doc(RG_CPF, APROVADO, { minutos: 1 }),
				doc(CONTRACHEQUE, APROVADO, { minutos: 2 }),
				doc(CONTRACHEQUE, DEVOLVIDO, { minutos: 3, motivo: 'Embaçado' }),
				doc(COMPROVANTE_RESIDENCIA, APROVADO, { minutos: 4 }),
				doc(CONTRACHEQUE, AGUARDANDO, { minutos: 5 }),
			],
			TipoRenda.FORMAL,
		)
		expect(l.completa).toBe(true)
		expect(l.devolvidos).toEqual([])
		expect(l.vigentes.filter(d => d.tipo === CONTRACHEQUE).map(d => d.situacao).sort()).toEqual([AGUARDANDO, APROVADO])
	})

	it('a identidade devolvida aparece', () => {
		const l = primeiraLevaDoApp([doc(RG_CPF, DEVOLVIDO, { motivo: 'Ilegível' }), doc(COMPROVANTE_RESIDENCIA, APROVADO)], TipoRenda.INFORMAL)
		expect(l.identidadeDevolvida).toBe(true)
	})

	it('não conta envio inacabado, documento do Hub nem documento de negociação', () => {
		const l = primeiraLevaDoApp(
			[
				doc(RG_CPF, APROVADO),
				doc(COMPROVANTE_RESIDENCIA, ENVIANDO),
				doc(COMPROVANTE_RESIDENCIA, AGUARDANDO, { origem: OrigemDocumento.WHATSAPP }),
				doc(COMPROVANTE_RESIDENCIA, AGUARDANDO, { negociacaoId: '8d4f2a61-3c7e-4b95-8a02-1e6d9f3c5b84' }),
			],
			TipoRenda.INFORMAL,
		)
		expect(l.comprovanteEnviado).toBe(false)
	})
})
```

(`OrigemDocumento` tem `APP` e `WHATSAPP`: o documento que o corretor anexou no Hub é `WHATSAPP`.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/documento/objects/PrimeiraLevaDoApp.test.ts`
Expected: FAIL — `Cannot find module './PrimeiraLevaDoApp'`.

- [ ] **Step 3: Implementar**

```ts
import type { TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { exigencias } from './Exigencias'

export interface DocumentoDevolvido {
	tipo: TipoDocumento
	motivo: string | null
}

export interface PrimeiraLevaDoApp {
	/** Por tipo exigido, os mais recentes do app aguardando revisão ou aprovados, até a quantidade pedida. */
	vigentes: Documento[]
	completa: boolean
	aguardandoRevisao: boolean
	todosAprovados: boolean
	comprovanteEnviado: boolean
	/** Os devolvidos que ainda não foram reenviados: um por vaga que falta, o mais recente primeiro. */
	devolvidos: DocumentoDevolvido[]
	contrachequesDevolvidos: number
	identidadeDevolvida: boolean
}

const CONTAM: ReadonlySet<SituacaoDocumento> = new Set([SituacaoDocumento.AGUARDANDO_REVISAO, SituacaoDocumento.APROVADO])

/**
 * A primeira leva que o cliente mandou pelo app (task 29, frente 4): o documento de identidade da Didit, os
 * contracheques da renda e o comprovante, pela régua da primeira leva (`exigencias`). É o que a pré-aprovação revisa
 * no Hub, e o que o `GET /jornada` diz ao app (`comprovanteEnviado`, `devolvidos`). Só os documentos do app sem
 * negociação: o que o corretor anexa na negociação é outra conta.
 */
export function primeiraLevaDoApp(documentos: readonly Documento[], renda: TipoRenda | null): PrimeiraLevaDoApp {
	const doApp = documentos
		.filter(d => d.negociacaoId === null && d.origem === OrigemDocumento.APP)
		.sort((a, b) => b.enviadoEm.getTime() - a.enviadoEm.getTime())
	const vigentes: Documento[] = []
	const devolvidos: DocumentoDevolvido[] = []
	let completa = true
	for (const { tipo, quantidade } of exigencias('PRIMEIRA', renda)) {
		const doTipo = doApp.filter(d => d.tipo === tipo)
		const vivos = doTipo.filter(d => CONTAM.has(d.situacao)).slice(0, quantidade)
		vigentes.push(...vivos)
		const faltam = quantidade - vivos.length
		if (faltam > 0) completa = false
		for (const d of doTipo.filter(x => x.situacao === SituacaoDocumento.DEVOLVIDO).slice(0, faltam)) {
			devolvidos.push({ tipo, motivo: d.motivoDevolucao })
		}
	}
	return {
		vigentes,
		completa,
		aguardandoRevisao: vigentes.some(d => d.situacao === SituacaoDocumento.AGUARDANDO_REVISAO),
		todosAprovados: completa && vigentes.every(d => d.situacao === SituacaoDocumento.APROVADO),
		comprovanteEnviado: vigentes.some(d => d.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA),
		devolvidos,
		contrachequesDevolvidos: devolvidos.filter(d => d.tipo === TipoDocumento.CONTRACHEQUE).length,
		identidadeDevolvida: devolvidos.some(d => d.tipo === TipoDocumento.RG_CPF),
	}
}
```

Em `documento/objects/index.ts`: `export * from './PrimeiraLevaDoApp'`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`): `bun test src/documento/objects`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento/objects
git commit -m "feat(api): the app's current first document batch"
```

### Task 12: O cliente declara a renda (`POST /jornada/renda`)

**Files:**
- Create: `packages/api/src/jornada/usecases/InformarRenda.ts` e `InformarRenda.test.ts`
- Modify: `packages/api/src/jornada/usecases/index.ts`, `jornada/registry.ts`, `jornada/handlers/external.ts`,
  `shared/auditoria/acoes.ts`

**Interfaces:**
- Consumes: `Cliente.declararRenda(RendaDeclarada.criar(...))`, `Jornada.rendaInformada`, `Jornada.telaAtual()`.
- Produces: `POST /jornada/renda { tipo: 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL', valorMensalCentavos?: number }
  → 200 { estado, telaAtual }`; 409 `TRANSICAO_INVALIDA` fora de `IDENTIDADE_CONFIRMADA`, `TIPO_RENDA_ESCOLHIDO` e
  `DOCUMENTOS_PENDENTES`; 404 `JORNADA_NAO_ENCONTRADA`.

- [ ] **Step 1: Escrever o teste** (Postgres; registries `[SHARED_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY]`;
  jornada levada a `IDENTIDADE_CONFIRMADA` com `liberadaSemConsulta()` e `identidadeDecidida(true)` no `beforeEach`)

```ts
	it('grava a renda no cliente e dá o passo da jornada', async () => {
		const r = await informar.execute({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 }, CTX)
		expect(r).toEqual({ estado: EstadoJornada.TIPO_RENDA_ESCOLHIDO, telaAtual: TelaId.DOCUMENTOS_CLT })
		expect((await clientes.findById(CLIENTE_ID))?.renda?.props()).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 })
	})

	it('o informal passa direto a DOCUMENTOS_PENDENTES (nada a enviar de renda)', async () => {
		expect((await informar.execute({ tipo: TipoRenda.INFORMAL }, CTX)).estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
	})

	it('antes da análise, trocar a renda só muda o cliente', async () => {
		await informar.execute({ tipo: TipoRenda.FORMAL }, CTX)
		const r = await informar.execute({ tipo: TipoRenda.INFORMAL }, CTX)
		expect(r.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		expect((await clientes.findById(CLIENTE_ID))?.renda?.tipo).toBe(TipoRenda.INFORMAL)
	})

	it('antes da identidade: TRANSICAO_INVALIDA, e a renda não muda', async () => {
		await semearJornadaEm(EstadoJornada.PODE_CONTINUAR)
		const erro = (await informar.execute({ tipo: TipoRenda.FORMAL }, CTX).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('TRANSICAO_INVALIDA')
		expect((await clientes.findById(CLIENTE_ID))?.renda).toBeNull()
	})
```

(`semearJornadaEm(estado)` é um auxiliar local que regrava a jornada com `Jornada.restore({ …, estado,
documentosEnviados: 0 })` e `jornadas.save`.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/InformarRenda.test.ts`
Expected: FAIL — o usecase não existe.

- [ ] **Step 3: Implementar**

```ts
import { TipoRenda } from '@cliente/enums'
import { MAIOR_RENDA_EM_CENTAVOS, RendaDeclarada } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors, DomainErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const InformarRendaInputSchema = z.object({
	tipo: z.enum(TipoRenda),
	valorMensalCentavos: z.number().int().positive().max(MAIOR_RENDA_EM_CENTAVOS).optional(),
})
export const InformarRendaOutputSchema = z.object({ estado: z.enum(EstadoJornada), telaAtual: z.enum(TelaId) })

const ACEITAM_RENDA: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.IDENTIDADE_CONFIRMADA,
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
])

/**
 * A 05B · Tipo de renda (task 29, frente 4): o cliente declara a renda. A renda é do cliente
 * (`Cliente.declararRenda`, spec de 28/09) e a jornada só guarda o passo, dado uma vez, saindo de
 * `IDENTIDADE_CONFIRMADA`. Depois disso e antes da análise, a troca só muda o cliente: o `enviarParaAnalise` lê a
 * renda de agora (plano P2). Travas: o cliente e depois a jornada.
 */
@injectable()
export class InformarRenda extends Handler<typeof InformarRendaInputSchema, typeof InformarRendaOutputSchema> {
	readonly name = 'informar_renda'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = InformarRendaInputSchema
	readonly outputSchema = InformarRendaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!cliente || !jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			if (!ACEITAM_RENDA.has(jornada.estado))
				throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })

			const { de, para } = cliente.declararRenda(
				RendaDeclarada.criar({ tipo: input.tipo, valorMensalCentavos: input.valorMensalCentavos ?? null }),
			)
			if (jornada.estado === EstadoJornada.IDENTIDADE_CONFIRMADA) jornada.rendaInformada(input.tipo)
			await this.clientes.save(cliente, tx)
			await this.jornadas.save(jornada, tx)
			await this.auditar(tx, ctx, { entidade: 'cliente', entidadeId: clienteId, clienteId, dados: { de, para } })
			return { estado: jornada.estado, telaAtual: jornada.telaAtual() }
		})
	}
}
```

Em `acoes.ts`, ao lado de `declarar_renda`:

```ts
	/** A renda que o próprio cliente declarou no app (task 29, frente 4), no formato do `declarar_renda`. */
	informar_renda: z.object({
		de: z.object({ tipo: z.string(), valorMensalCentavos: z.number().nullable() }).nullable(),
		para: z.object({ tipo: z.string(), valorMensalCentavos: z.number().nullable() }),
	}),
```

Em `jornada/handlers/external.ts`:

```ts
	rota.post('/jornada/renda', InformarRenda, {
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404, TRANSICAO_INVALIDA: 409, RENDA_INVALIDA: 422 },
	})
```

Exportar no `usecases/index.ts` e registrar no `jornada/registry.ts`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): the client declares the income in the app"
```

### Task 13: O comprovante de residência entra pelo app, e o reenvio do app fecha a devolução

**Files:**
- Modify: `packages/api/src/documento/usecases/{EnviarDocumentoDoOnboarding,ConfirmarDocumentoDoOnboarding}.ts`
- Modify: os testes deles (`rg -l "EnviarDocumentoDoOnboarding|ConfirmarDocumentoDoOnboarding" packages/api/src --glob '*.test.ts'`)
- Modify: `packages/api/src/documento/objects/devolucoesEmAberto.ts` e `devolucoesEmAberto.test.ts`
- Modify: os três que montam a linha do tempo: `documento/repositories/{DrizzleDocumentoRepository,MockDocumentoRepository}.ts`
  e `hub/repositories/DrizzleLeiturasDoCorretor.ts`

**Interfaces:**
- Produces: `POST /documentos/onboarding { nomeArquivo, contentType, tamanhoBytes, tipo?: 'CONTRACHEQUE' | 'COMPROVANTE_RESIDENCIA' }`
  (sem `tipo`, contracheque, como hoje). O comprovante só em `TIPO_RENDA_ESCOLHIDO` ou `DOCUMENTOS_PENDENTES`
  (409 `TRANSICAO_INVALIDA` fora). A confirmação do comprovante não mexe na contagem da jornada.
- Produces: `DocumentoNaLinhaDoTempo.doApp?: boolean` (origem `APP` e sem negociação). O envio do app depois da
  devolução de um documento sem negociação fecha a devolução, pelo mesmo pareamento do `ConfirmarAnexo` (plano P16).

- [ ] **Step 1: Escrever os testes** (no arquivo de teste que já cobre o envio da entrada)

```ts
	describe('comprovante de residência (task 29, frente 4)', () => {
		it('entra com a renda escolhida e, confirmado, não conta como contracheque', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			const { documentoId } = await enviar.execute({ ...ARQUIVO, tipo: TipoDocumento.COMPROVANTE_RESIDENCIA }, CTX)
			await subirArquivo(documentoId)
			const r = await confirmar.execute({ id: documentoId }, CTX)
			expect(r).toEqual({ situacao: SituacaoDocumento.AGUARDANDO_REVISAO, documentosEnviados: 0 })
			expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		})

		it('o informal manda o comprovante em DOCUMENTOS_PENDENTES', async () => {
			await levarA(EstadoJornada.DOCUMENTOS_PENDENTES, TipoRenda.INFORMAL)
			const { documentoId } = await enviar.execute({ ...ARQUIVO, tipo: TipoDocumento.COMPROVANTE_RESIDENCIA }, CTX)
			expect(documentoId).toBeString()
		})

		it('antes da renda: TRANSICAO_INVALIDA', async () => {
			await levarA(EstadoJornada.IDENTIDADE_CONFIRMADA, null)
			const erro = (await enviar.execute({ ...ARQUIVO, tipo: TipoDocumento.COMPROVANTE_RESIDENCIA }, CTX).catch(e => e)) as BaseError<string>
			expect(erro.code).toBe('TRANSICAO_INVALIDA')
		})

		it('o documento de identidade não entra por aqui: é da Didit', async () => {
			await levarA(EstadoJornada.TIPO_RENDA_ESCOLHIDO, TipoRenda.FORMAL)
			const erro = await enviar.execute({ ...ARQUIVO, tipo: TipoDocumento.RG_CPF }, CTX).catch(e => e)
			expect(erro).toBeInstanceOf(ZodError)
		})
	})
```

`levarA(estado, renda)` é o auxiliar local que grava a renda no cliente (quando dada) e a jornada no estado;
`subirArquivo(id)` grava os bytes no `MockDocumentoStorage` na chave `documento/<id>`, como os testes de confirmação
já fazem (reaproveitar o auxiliar que o arquivo tiver).

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/documento/usecases`
Expected: FAIL — o `tipo` é ignorado e o comprovante vira contracheque.

- [ ] **Step 3: Implementar**

No `EnviarDocumentoDoOnboarding`:

```ts
/** O que o app manda na entrada (task 29, frente 4). O `RG_CPF` vem da Didit, não daqui. */
export const TIPOS_DA_ENTRADA = [TipoDocumento.CONTRACHEQUE, TipoDocumento.COMPROVANTE_RESIDENCIA] as const

export const EnviarDocumentoDoOnboardingInputSchema = ArquivoDocumentoSchema.extend({
	tipo: z.enum(TIPOS_DA_ENTRADA).default(TipoDocumento.CONTRACHEQUE),
})

const RECEBEM_COMPROVANTE: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.TIPO_RENDA_ESCOLHIDO,
	EstadoJornada.DOCUMENTOS_PENDENTES,
])
```

e, dentro da transação, no lugar das linhas de `jornada.validarEnvioDeDocumentoDeRenda()` até `const tipo = …`:

```ts
			let tipo: TipoDocumento
			if (input.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA) {
				if (!RECEBEM_COMPROVANTE.has(jornada.estado))
					throw new BaseError<JornadaDomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })
				tipo = TipoDocumento.COMPROVANTE_RESIDENCIA
			} else {
				jornada.validarEnvioDeDocumentoDeRenda()
				// a entrada pede só contracheques, e o informal nenhum: o extrato é da segunda leva (task 29, frente 2)
				if (jornada.documentosExigidos(renda) === 0)
					throw new BaseError<ApplicationErrors>('TIPO_NAO_EXIGIDO', { tipo: TipoDocumento.EXTRATO_BANCARIO })
				tipo = TipoDocumento.CONTRACHEQUE
			}
```

(importar `EstadoJornada` de `@jornada/enums`). No `ConfirmarDocumentoDoOnboarding`, no ramo `confirmaAgora`:

```ts
			if (confirmaAgora) {
				if (atual.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA) {
					// o comprovante não entra na contagem da jornada; só precisa da jornada no passo dos documentos
					if (!RECEBEM_COMPROVANTE.has(jornada.estado))
						throw new BaseError<JornadaDomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })
				} else {
					// sem renda, o envio já teria sido recusado (task 29, frente 2): a confirmação recusa igual
					const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo
					if (!renda) throw new BaseError<JornadaDomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
					jornada.registrarDocumentoDeRenda()
					await this.jornadas.save(jornada, tx)
				}
				atual.confirmarEnvio()
				await this.documentos.save(atual, tx)
			}
```

`RECEBEM_COMPROVANTE` mora no `EnviarDocumentoDoOnboarding.ts`, exportado, e o `Confirmar` importa de lá.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/documento`
Expected: PASS (os testes de contracheque de antes seguem iguais: o `tipo` padrão é contracheque).

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento
git commit -m "feat(api): the proof of address goes through the app's entry upload"
```

- [ ] **Step 6: O reenvio do app fecha a devolução — o teste (P16)**

Sem isto, a devolução da pré-aprovação nunca fecha: o `devolucoesEmAberto` só aceita reenvio com negociação, a fila de
correções do Hub mostra "Corrigir" para sempre e a B09 conta a devolução como aberta. Em `devolucoesEmAberto.test.ts`:

```ts
	describe('o reenvio pelo app (task 29, frente 4, plano P16)', () => {
		it('o envio do app depois da devolução da pré-aprovação fecha a devolução', () => {
			const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false, { doApp: true })
			const reenvio = doc(SituacaoDocumento.AGUARDANDO_REVISAO, false, { doApp: true })
			expect([...devolucoesEmAberto([devolvido, reenvio])]).toEqual([])
		})

		it('o envio do app de antes da devolução não fecha (era da mesma leva)', () => {
			const antes = doc(SituacaoDocumento.AGUARDANDO_REVISAO, false, { doApp: true })
			const devolvido = doc(SituacaoDocumento.DEVOLVIDO, false, { doApp: true })
			expect([...devolucoesEmAberto([antes, devolvido])]).toEqual([devolvido.id])
		})

		it('o envio do app não fecha a devolução de um documento da negociação: lá quem anexa é o corretor (I8 da 31)', () => {
			const devolvido = doc(SituacaoDocumento.DEVOLVIDO, true)
			const doApp = doc(SituacaoDocumento.AGUARDANDO_REVISAO, false, { doApp: true })
			expect([...devolucoesEmAberto([devolvido, doApp])]).toEqual([devolvido.id])
		})

		it('dois contracheques devolvidos pedem dois reenvios do app', () => {
			const d1 = doc(SituacaoDocumento.DEVOLVIDO, false, { doApp: true })
			const d2 = doc(SituacaoDocumento.DEVOLVIDO, false, { doApp: true })
			const r1 = doc(SituacaoDocumento.AGUARDANDO_REVISAO, false, { doApp: true })
			expect([...devolucoesEmAberto([d1, d2, r1])]).toEqual([d2.id])
		})
	})
```

O teste antigo "quatro contracheques do onboarding, o primeiro devolvido: a devolução fica aberta" continua como está
(sem `doApp`, os documentos não contam como reenvio), e continua passando.

Run (de `packages/api`): `bun test src/documento/objects/devolucoesEmAberto.test.ts`
Expected: FAIL nos três primeiros novos — o envio do app não fecha nada.

- [ ] **Step 7: Implementar**

Em `devolucoesEmAberto.ts`, na interface:

```ts
	/**
	 * Documento do app sem negociação (origem `APP`): o envio da entrada. Desde a frente 4 da task 29, ele é o reenvio
	 * da devolução da pré-aprovação, que só acontece com a leva inteira enviada (a jornada em `EM_ANALISE`).
	 * Opcional: quem não sabe a origem não muda o pareamento de antes.
	 */
	doApp?: boolean
```

No docstring da função, depois de "Reenvio é documento **com negociação**", acrescentar: "ou, desde a frente 4 da
task 29, o envio do app (`doApp`) de depois da devolução de um documento **sem** negociação: a pré-aprovação só revisa a
leva inteira, então o que chega depois da devolução é o reenvio dela. A devolução de documento da negociação continua
fechando só com o anexo do corretor (I8 da task 31)." E, no corpo, a escolha do reenvio e do alvo:

```ts
		const reenvios = ordenada.filter(d => REENVIO.has(d.situacao) && (d.comNegociacao || d.doApp === true))
		const fechadas = new Set<string>()
		for (const reenvio of reenvios) {
			const alvo = devolucoes.find(
				d =>
					!fechadas.has(d.id) &&
					d.id !== reenvio.id &&
					(d.devolvidoEm ?? d.criadoEm) <= reenvio.criadoEm &&
					// o envio do app só fecha devolução de documento sem negociação
					(reenvio.comNegociacao || !d.comNegociacao),
			)
			if (alvo) fechadas.add(alvo.id)
		}
```

Nos três que montam a linha do tempo, passar `doApp`:
- `DrizzleDocumentoRepository.findDevolvidosEmAberto`: acrescentar `origem: documentoTable.origem` no `select` da
  linha do tempo e `doApp: l.origem === 'APP' && l.negociacaoId === null` no `map`;
- `MockDocumentoRepository.findDevolvidosEmAberto`: `doApp: d.origem === OrigemDocumento.APP && d.negociacaoId === null`;
- `DrizzleLeiturasDoCorretor` (a consulta que monta `com_negociacao`): `d.origem::text = 'APP' and d.negociacao_id is null
  as do_app` no SQL e `doApp: r.do_app` no `map`.

- [ ] **Step 8: O teste pela fila de correções**

No teste da fila (`rg -l "ListarDevolvidosDoCorretor" packages/api/src --glob '*.test.ts'`), um caso novo: cliente da
carteira, contracheque do app sem negociação devolvido (`Documento.restore` com `situacao: DEVOLVIDO`, `revisadoEm`
agora), e um contracheque do app criado depois e confirmado. A fila do corretor não mostra a devolução; sem o
segundo, mostra.

Run (de `packages/api`, com a trava): `bun test src/documento src/hub`
Expected: PASS.

```bash
git add packages/api/src/documento packages/api/src/hub
git commit -m "fix(api): the app re-upload closes the pre-approval return"
```

### Task 14: O `GET /jornada` diz o comprovante e os devolvidos

**Files:**
- Modify: `packages/api/src/jornada/usecases/ObterJornada.ts` e `ObterJornada.test.ts`

**Interfaces:**
- Consumes: `primeiraLevaDoApp` (Task 11), `DocumentoRepository.findDoCliente`.
- Produces: o `GET /jornada` ganha `comprovanteEnviado: boolean` e
  `devolvidos: { tipo: TipoDocumento; motivo: string | null }[]` (vazio fora da pré-aprovação pendente).

- [ ] **Step 1: Escrever o teste** (acrescentar `DOCUMENTO_REGISTRY` aos registries)

```ts
	it('comprovante e devolvidos saem da primeira leva do app (frente 4)', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearDocumento({ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		await semearDocumento({ tipo: TipoDocumento.CONTRACHEQUE, situacao: SituacaoDocumento.DEVOLVIDO, motivo: 'Cortado' })
		const r = await obter.execute({}, { clienteId: CLIENTE_ID })
		expect(r.comprovanteEnviado).toBe(true)
		expect(r.devolvidos).toEqual([{ tipo: TipoDocumento.CONTRACHEQUE, motivo: 'Cortado' }])
	})

	it('o contracheque reenviado tira a devolução da lista (a 05I não volta em laço)', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 1)
		await semearDocumento({ tipo: TipoDocumento.CONTRACHEQUE, situacao: SituacaoDocumento.APROVADO })
		await semearDocumento({ tipo: TipoDocumento.CONTRACHEQUE, situacao: SituacaoDocumento.DEVOLVIDO, motivo: 'Cortado' })
		await semearDocumento({ tipo: TipoDocumento.CONTRACHEQUE, situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		expect((await obter.execute({}, { clienteId: CLIENTE_ID })).devolvidos).toEqual([])
	})

	it('sem documento: comprovante falso e nenhum devolvido', async () => {
		await semearJornadaEm(EstadoJornada.TIPO_RENDA_ESCOLHIDO, 0)
		const r = await obter.execute({}, { clienteId: CLIENTE_ID })
		expect(r.comprovanteEnviado).toBe(false)
		expect(r.devolvidos).toEqual([])
	})
```

(`semearDocumento` grava um `Documento.restore({...})` do app, sem negociação, pelo `DocumentoRepository.save`; a renda do
cliente é `FORMAL`.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/ObterJornada.test.ts`
Expected: FAIL — os campos não existem.

- [ ] **Step 3: Implementar**

No `ObterJornadaOutputSchema`:

```ts
	/** O comprovante de residência da primeira leva já foi enviado e não voltou (frente 4): o 05E vira "Enviado". */
	comprovanteEnviado: z.boolean(),
	/** Os documentos devolvidos na pré-aprovação que o cliente ainda não reenviou: a 05I mostra cada um. */
	devolvidos: z.array(z.object({ tipo: z.enum(TipoDocumento), motivo: z.string().nullable() })),
```

Injetar `private readonly documentos: DocumentoRepository` (com o `biome-ignore`) e, no `handle`:

```ts
		const leva = primeiraLevaDoApp(await this.documentos.findDoCliente(jornada.clienteId.value, ctx.tx), renda)
```

e devolver `comprovanteEnviado: leva.comprovanteEnviado, devolvidos: leva.devolvidos`. O `ObterJornada` passa a
depender do `DocumentoRepository`: os testes que o montam pelos registries
(`rg -l "JORNADA_REGISTRY" packages/api/src --glob '*.test.ts'`, entre eles o `Identificacao.http.test.ts`) ganham o
`DOCUMENTO_REGISTRY` na lista.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada
git commit -m "feat(api): the journey read tells the proof of address and the returned documents"
```

### Task 15: Mandar para a análise (`POST /jornada/analise`)

**Files:**
- Create: `packages/api/src/jornada/usecases/EnviarParaAnalise.ts` e `EnviarParaAnalise.test.ts`
- Modify: `jornada/usecases/index.ts`, `jornada/registry.ts`, `jornada/handlers/external.ts`, `shared/auditoria/acoes.ts`

**Interfaces:**
- Consumes: `Jornada.enviarParaAnalise(renda, comprovanteEnviado)`, `primeiraLevaDoApp`.
- Produces: `POST /jornada/analise {} → 200 { estado, telaAtual }`; 409 `DOCUMENTOS_INCOMPLETOS` e
  `TRANSICAO_INVALIDA`. Repetido em `EM_ANALISE`, devolve o estado sem erro (Review Focus 5).

- [ ] **Step 1: Escrever o teste**

```ts
	it('com contracheques e comprovante, vai para EM_ANALISE e o app vê o explorar', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearDocumento({ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		expect(await enviar.execute({}, CTX)).toEqual({ estado: EstadoJornada.EM_ANALISE, telaAtual: TelaId.EXPLORAR })
	})

	it('sem o comprovante: DOCUMENTOS_INCOMPLETOS', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		const erro = (await enviar.execute({}, CTX).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('DOCUMENTOS_INCOMPLETOS')
	})

	it('repetido (toque duplo, recarga no 05F): devolve EM_ANALISE sem erro e audita a repetição', async () => {
		await semearJornadaEm(EstadoJornada.DOCUMENTOS_PENDENTES, 2)
		await semearDocumento({ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		await enviar.execute({}, CTX)
		expect((await enviar.execute({}, CTX)).estado).toBe(EstadoJornada.EM_ANALISE)
		const eventos = await eventosDe('enviar_para_analise')
		expect(eventos.map(e => (e.dados as { repetida: boolean }).repetida)).toEqual([false, true])
	})

	it('a renda trocada para informal antes de qualquer contracheque vai de TIPO_RENDA_ESCOLHIDO (P2)', async () => {
		await semearJornadaEm(EstadoJornada.TIPO_RENDA_ESCOLHIDO, 0, TipoRenda.INFORMAL)
		await semearDocumento({ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		expect((await enviar.execute({}, CTX)).estado).toBe(EstadoJornada.EM_ANALISE)
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/EnviarParaAnalise.test.ts`
Expected: FAIL — o usecase não existe.

- [ ] **Step 3: Implementar**

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { primeiraLevaDoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EnviarParaAnaliseInputSchema = z.object({})
export const EnviarParaAnaliseOutputSchema = z.object({ estado: z.enum(EstadoJornada), telaAtual: z.enum(TelaId) })

/**
 * O "Mandar para a análise" da 05F (task 29, frente 4). Confere os contracheques pela contagem da jornada e o
 * comprovante pela primeira leva do app. Repetido em `EM_ANALISE` (toque duplo, recarga) devolve o estado sem
 * erro (Review Focus 5) e audita a repetição.
 */
@injectable()
export class EnviarParaAnalise extends Handler<typeof EnviarParaAnaliseInputSchema, typeof EnviarParaAnaliseOutputSchema> {
	readonly name = 'enviar_para_analise'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EnviarParaAnaliseInputSchema
	readonly outputSchema = EnviarParaAnaliseOutputSchema

	constructor(
		private readonly jornadas: JornadaRepository,
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
	) {
		super()
	}

	protected handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			const repetida = jornada.estado === EstadoJornada.EM_ANALISE
			if (!repetida) {
				const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo ?? null
				const leva = primeiraLevaDoApp(await this.documentos.findDoCliente(clienteId, tx), renda)
				jornada.enviarParaAnalise(renda, leva.comprovanteEnviado)
				await this.jornadas.save(jornada, tx)
			}
			await this.auditar(tx, ctx, { entidade: 'jornada', entidadeId: jornada.id.value, clienteId, dados: { repetida } })
			return { estado: jornada.estado, telaAtual: jornada.telaAtual() }
		})
	}
}
```

`acoes.ts`: `enviar_para_analise: z.object({ repetida: z.boolean() }),`. Rota:

```ts
	rota.post('/jornada/analise', EnviarParaAnalise, {
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404, DOCUMENTOS_INCOMPLETOS: 409, TRANSICAO_INVALIDA: 409 },
	})
```

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): send the first batch to the pre-approval analysis"
```

### Task 16: As leituras da pré-aprovação no Hub

**Files:**
- Create: `packages/api/src/jornada/repositories/{LeiturasDaPreAprovacao,DrizzleLeiturasDaPreAprovacao}.ts`
- Create: `packages/api/src/jornada/usecases/{ListarPreAprovacoes,ObterPreAprovacao}.ts` e `PreAprovacao.test.ts`
- Create: `packages/api/src/jornada/handlers/internal.ts`; Modify: `jornada/handlers/index.ts`, `jornada/registry.ts`,
  `jornada/repositories/index.ts`, `jornada/errors/index.ts`, `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `escopoDe`, `alcanca` (`@cliente/objects`), `primeiraLevaDoApp`.
- Produces:
  - `GET /pre-aprovacoes` (CORRETOR: a carteira; GERENTE: todos) → `{ itens: { clienteId, nome: string | null, enviadaEm: Date, aguardando: number }[] }`;
  - `GET /pre-aprovacoes/:clienteId` → `{ clienteId, nome, estado, documentos: { id, tipo, situacao, nomeArquivo, enviadoEm, motivoDevolucao }[], devolvidos: { tipo, motivo }[], recusa: { em: Date, motivo: string } | null, podeRevisar: boolean, podeRecusar: boolean, podeLiberar: boolean }`;
    404 `CLIENTE_NAO_ENCONTRADO` fora do alcance ou sem jornada.
  - `LeiturasDaPreAprovacao.fila(corretorId: string | null)` e `.ultimaRecusa(clienteId): Promise<{ em: Date; motivo: string } | null>`.
  - `rotasInternas` em `@jornada/handlers`.

- [ ] **Step 1: Escrever o teste** (Postgres; registries `[SHARED_REGISTRY, CLIENTE_REGISTRY, DOCUMENTO_REGISTRY,
  JORNADA_REGISTRY]`; `semearCorretores()`; o cliente na carteira de `CORRETOR_ID`)

```ts
const corretor = { usuario: { id: CORRETOR_ID, email: 'c@dw.com', papel: Papel.CORRETOR } }
const outro = { usuario: { id: OUTRO_CORRETOR, email: 'o@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: ADMIN_ID, email: 'g@dw.com', papel: Papel.GERENTE } }

	it('a fila do corretor tem só a carteira dele, com quantos documentos esperam', async () => {
		await semearEmAnalise() // jornada EM_ANALISE, RG, 2 contracheques e comprovante aguardando
		expect((await listar.execute({}, corretor)).itens).toEqual([
			{ clienteId: CLIENTE_ID, nome: null, enviadaEm: expect.any(Date), aguardando: 4 },
		])
		expect((await listar.execute({}, outro)).itens).toEqual([])
		expect((await listar.execute({}, gerente)).itens).toHaveLength(1)
	})

	it('o detalhe mostra o conjunto vigente e o que cada papel pode fazer', async () => {
		await semearEmAnalise()
		const doCorretor = await obter.execute({ clienteId: CLIENTE_ID }, corretor)
		expect(doCorretor.documentos.map(d => d.tipo).sort()).toEqual(['COMPROVANTE_RESIDENCIA', 'CONTRACHEQUE', 'CONTRACHEQUE', 'RG_CPF'])
		expect(doCorretor).toMatchObject({ podeRevisar: true, podeRecusar: true, podeLiberar: false, recusa: null })
		expect(await obter.execute({ clienteId: CLIENTE_ID }, gerente)).toMatchObject({ podeRevisar: false, podeRecusar: true })
	})

	it('fora da carteira responde como se não existisse', async () => {
		await semearEmAnalise()
		const erro = (await obter.execute({ clienteId: CLIENTE_ID }, outro).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('CLIENTE_NAO_ENCONTRADO')
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/PreAprovacao.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`LeiturasDaPreAprovacao.ts`:

```ts
export interface ItemDaFila {
	clienteId: string
	nome: string | null
	enviadaEm: Date
	aguardando: number
}

/** As leituras da pré-aprovação no Hub (task 29, frente 4): a fila e a última recusa, que só a auditoria guarda. */
export abstract class LeiturasDaPreAprovacao {
	/** `corretorId` nulo é o Gerente: todos. */
	abstract fila(corretorId: string | null): Promise<ItemDaFila[]>
	abstract ultimaRecusa(clienteId: string): Promise<{ em: Date; motivo: string } | null>
}
```

`DrizzleLeiturasDaPreAprovacao.ts`:

```ts
import { db } from '@shared/db/drizzle'
import { sql } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type ItemDaFila, LeiturasDaPreAprovacao } from './LeiturasDaPreAprovacao'

@injectable()
export class DrizzleLeiturasDaPreAprovacao extends LeiturasDaPreAprovacao {
	async fila(corretorId: string | null): Promise<ItemDaFila[]> {
		const { rows } = await db.execute<{ cliente_id: string; nome: string | null; enviada_em: Date; aguardando: number }>(sql`
			select c.id as cliente_id, c.nome, j.updated_at as enviada_em,
				(select count(*) from documento d
				 where d.cliente_id = c.id and d.negociacao_id is null and d.origem = 'APP'
					and d.situacao = 'AGUARDANDO_REVISAO')::int as aguardando
			from jornada j join cliente c on c.id = j.cliente_id
			where j.estado = 'EM_ANALISE' ${corretorId ? sql`and c.corretor_id = ${corretorId}` : sql``}
			order by j.updated_at asc
		`)
		return rows.map(r => ({ clienteId: r.cliente_id, nome: r.nome, enviadaEm: new Date(r.enviada_em), aguardando: Number(r.aguardando) }))
	}

	async ultimaRecusa(clienteId: string): Promise<{ em: Date; motivo: string } | null> {
		const { rows } = await db.execute<{ em: Date; motivo: string }>(sql`
			select em, dados->>'motivo' as motivo from evento_auditoria
			where acao = 'recusar_pre_aprovacao' and cliente_id = ${clienteId}
			order by em desc limit 1
		`)
		const r = rows[0]
		return r ? { em: new Date(r.em), motivo: r.motivo } : null
	}
}
```

No `jornada/registry.ts`: `{ token: LeiturasDaPreAprovacao, instance: DrizzleLeiturasDaPreAprovacao }` nos três modos
(o mock também usa o Drizzle, como as leituras do Hub; os testes do módulo rodam em `integration`).

`ObterPreAprovacao.ts`:

```ts
import { alcanca, escopoDe } from '@cliente/objects'
import type { ApplicationErrors as ErrosDoCliente } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { primeiraLevaDoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository, LeiturasDaPreAprovacao } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterPreAprovacaoInputSchema = z.object({ clienteId: z.uuid() })
export const ObterPreAprovacaoOutputSchema = z.object({
	clienteId: z.string(),
	nome: z.string().nullable(),
	estado: z.enum(EstadoJornada),
	documentos: z.array(
		z.object({
			id: z.string(),
			tipo: z.enum(TipoDocumento),
			situacao: z.enum(SituacaoDocumento),
			nomeArquivo: z.string(),
			enviadoEm: z.date(),
			motivoDevolucao: z.string().nullable(),
		}),
	),
	devolvidos: z.array(z.object({ tipo: z.enum(TipoDocumento), motivo: z.string().nullable() })),
	recusa: z.object({ em: z.date(), motivo: z.string() }).nullable(),
	podeRevisar: z.boolean(),
	podeRecusar: z.boolean(),
	podeLiberar: z.boolean(),
})

/**
 * O bloco "Pré-aprovação do app" da ficha do cliente (task 29, frente 4; plano P4). Quem revisa é o corretor da
 * carteira (R1); o Gerente lê, recusa e libera a recusada (R3). Fora da carteira responde como o `ObterCliente`:
 * não existe.
 */
@injectable()
export class ObterPreAprovacao extends Handler<typeof ObterPreAprovacaoInputSchema, typeof ObterPreAprovacaoOutputSchema> {
	readonly name = 'obter_pre_aprovacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = ObterPreAprovacaoInputSchema
	readonly outputSchema = ObterPreAprovacaoOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly documentos: DocumentoRepository,
		private readonly leituras: LeiturasDaPreAprovacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const cliente = await this.clientes.findById(input.clienteId, ctx.tx)
		const jornada = cliente ? await this.jornadas.findByClienteId(cliente.id.value, ctx.tx) : null
		if (!cliente || !jornada || !alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null))
			throw new BaseError<ErrosDoCliente>('CLIENTE_NAO_ENCONTRADO')

		const leva = primeiraLevaDoApp(await this.documentos.findDoCliente(cliente.id.value, ctx.tx), cliente.renda?.tipo ?? null)
		const emAnalise = jornada.estado === EstadoJornada.EM_ANALISE
		const recusada = jornada.estado === EstadoJornada.RECUSADA
		return {
			clienteId: cliente.id.value,
			nome: cliente.nome,
			estado: jornada.estado,
			documentos: leva.vigentes.map(d => ({
				id: d.id.value,
				tipo: d.tipo,
				situacao: d.situacao,
				nomeArquivo: d.nomeArquivo,
				enviadoEm: d.enviadoEm,
				motivoDevolucao: d.motivoDevolucao,
			})),
			devolvidos: leva.devolvidos,
			recusa: recusada ? await this.leituras.ultimaRecusa(cliente.id.value) : null,
			podeRevisar: emAnalise && usuario.papel === Papel.CORRETOR,
			podeRecusar: emAnalise,
			podeLiberar: recusada && usuario.papel === Papel.GERENTE,
		}
	}
}
```

`ListarPreAprovacoes.ts`: `papeis = [CORRETOR, GERENTE]`, `somente-leitura`, input `z.object({})`, saída
`{ itens: z.array(z.object({ clienteId: z.string(), nome: z.string().nullable(), enviadaEm: z.date(), aguardando:
z.number() })) }`, e o `handle` devolve `{ itens: await this.leituras.fila(usuario.papel === Papel.GERENTE ? null :
usuario.id) }`.

`jornada/handlers/internal.ts`:

```ts
import { ListarPreAprovacoes, ObterPreAprovacao } from '@jornada/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A pré-aprovação do app no Hub (task 29, frente 4). */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/pre-aprovacoes', ListarPreAprovacoes)
	rota.get('/pre-aprovacoes/:clienteId', ObterPreAprovacao, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
}
```

`jornada/handlers/index.ts`: `export * from './external'` e `export * from './internal'`. Em `src/index.ts`, importar
`rotasInternas as jornadaInterno` junto do `rotasExternas as rotasJornada` e pôr `jornadaInterno` na lista do
`createApp`, depois de `rotasJornada`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada packages/api/src/index.ts
git commit -m "feat(api): Hub reads of the app pre-approval"
```

### Task 17: O corretor aprova e devolve; a pré-aprovação sai da revisão

**Files:**
- Create: `packages/api/src/jornada/objects/{avaliarPreAprovacao,index}.ts` (ou acrescentar no `index.ts` que existir)
- Create: `packages/api/src/jornada/usecases/{AvisoDaPreAprovacao,AprovarDocumentoDaPreAprovacao,DevolverDocumentoDaPreAprovacao}.ts`
- Create: `packages/api/src/jornada/usecases/RevisaoDaPreAprovacao.test.ts`
- Modify: `jornada/usecases/index.ts`, `jornada/registry.ts`, `jornada/handlers/internal.ts`, `jornada/errors/index.ts`,
  `shared/auditoria/acoes.ts`

**Interfaces:**
- Consumes: `primeiraLevaDoApp`, `Jornada.preAprovacaoAprovada/preAprovacaoPendente/identidadeDevolvida`,
  `Documento.aprovar(revisorId)/devolver(revisorId, motivo)`, `EmailProvider.enviar`.
- Produces:
  - `type DesfechoDaPreAprovacao = 'APROVADA' | 'PENDENTE' | 'IDENTIDADE_DEVOLVIDA' | 'RECUSADA' | 'LIBERADA'`;
  - `avaliarPreAprovacao(jornada: Jornada, leva: PrimeiraLevaDoApp): DesfechoDaPreAprovacao | null`;
  - `AvisoDaPreAprovacao.enviar(email: string | null, desfecho: DesfechoDaPreAprovacao): Promise<void>` (nunca lança);
  - `POST /pre-aprovacoes/documentos/:id/aprovar → { situacao, desfecho }`;
    `POST /pre-aprovacoes/documentos/:id/devolver { motivo } → { situacao, desfecho }`;
    erros `DOCUMENTO_NAO_ENCONTRADO` 404, `PRE_APROVACAO_NAO_ESTA_EM_ANALISE` 409,
    `DOCUMENTO_FORA_DA_PRE_APROVACAO` 409, `TRANSICAO_DE_DOCUMENTO_INVALIDA` 409.

- [ ] **Step 1: Escrever o teste** (Postgres; registries da Task 16; `MockEmailProvider` resolvido para olhar os
  envios; o cliente com e-mail `cliente@exemplo.com`, renda `FORMAL`, jornada `EM_ANALISE` com `documentosEnviados = 2`
  e os quatro documentos aguardando)

```ts
	const aprovarTodos = async () => {
		for (const d of (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos)
			await aprovar.execute({ id: d.id }, corretor)
	}

	it('enquanto algum documento espera, a jornada não muda', async () => {
		const [primeiro] = (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos
		expect(await aprovar.execute({ id: primeiro?.id as string }, corretor)).toEqual({ situacao: 'APROVADO', desfecho: null })
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.EM_ANALISE)
	})

	it('todos aprovados: CONTA_LIBERADA e o e-mail ao cliente', async () => {
		await aprovarTodos()
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.CONTA_LIBERADA)
		expect(email.enviados.map(e => [e.para, e.assunto])).toEqual([['cliente@exemplo.com', 'Sua pré-aprovação saiu']])
	})

	it('um contracheque devolvido: DOCUMENTOS_PENDENTES com uma vaga a menos, depois de revisar os outros', async () => {
		const docs = (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos
		const contracheque = docs.find(d => d.tipo === 'CONTRACHEQUE') as { id: string }
		expect((await devolver.execute({ id: contracheque.id, motivo: 'Cortado' }, corretor)).desfecho).toBeNull()
		for (const d of docs.filter(x => x.id !== contracheque.id)) await aprovar.execute({ id: d.id }, corretor)
		const j = await jornadas.findByClienteId(CLIENTE_ID)
		expect(j?.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(j?.documentosEnviados).toBe(1)
		expect(email.enviados.at(-1)?.assunto).toBe('Um documento precisa ser reenviado')
	})

	it('o reenvio pelo app fecha a devolução: some da fila de correções do corretor (P16)', async () => {
		const docs = (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos
		const contracheque = docs.find(d => d.tipo === 'CONTRACHEQUE') as { id: string }
		await devolver.execute({ id: contracheque.id, motivo: 'Cortado' }, corretor)
		for (const d of docs.filter(x => x.id !== contracheque.id)) await aprovar.execute({ id: d.id }, corretor)
		expect((await filaDeCorrecoes.execute({ limite: 50, offset: 0 }, corretor)).itens).toHaveLength(1)
		// o cliente reenvia pelo app, como a 05I faz
		const { documentoId } = await enviarDoApp.execute(
			{ nomeArquivo: 'c.pdf', contentType: 'application/pdf', tamanhoBytes: 15 },
			{ clienteId: CLIENTE_ID },
		)
		await subirArquivo(documentoId)
		await confirmarDoApp.execute({ id: documentoId }, { clienteId: CLIENTE_ID })
		expect((await filaDeCorrecoes.execute({ limite: 50, offset: 0 }, corretor)).itens).toHaveLength(0)
	})

	it('o comprovante devolvido não desconta contracheque', async () => {
		const docs = (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos
		const comprovante = docs.find(d => d.tipo === 'COMPROVANTE_RESIDENCIA') as { id: string }
		await devolver.execute({ id: comprovante.id, motivo: 'Vencido' }, corretor)
		for (const d of docs.filter(x => x.id !== comprovante.id)) await aprovar.execute({ id: d.id }, corretor)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.documentosEnviados).toBe(2)
	})

	it('o documento de identidade devolvido volta a PODE_CONTINUAR (R4)', async () => {
		const docs = (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos
		const rg = docs.find(d => d.tipo === 'RG_CPF') as { id: string }
		await devolver.execute({ id: rg.id, motivo: 'Ilegível' }, corretor)
		for (const d of docs.filter(x => x.id !== rg.id)) await aprovar.execute({ id: d.id }, corretor)
		expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('só o corretor da carteira revisa; o Gerente não', async () => {
		const [d] = (await obter.execute({ clienteId: CLIENTE_ID }, corretor)).documentos
		expect(((await aprovar.execute({ id: d?.id as string }, outro).catch(e => e)) as BaseError<string>).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		expect(((await aprovar.execute({ id: d?.id as string }, gerente).catch(e => e)) as BaseError<string>).code).toBe('NAO_AUTORIZADO')
	})

	it('fora de EM_ANALISE: PRE_APROVACAO_NAO_ESTA_EM_ANALISE', async () => {
		await aprovarTodos()
		const novo = await semearDocumento({ tipo: TipoDocumento.CONTRACHEQUE, situacao: SituacaoDocumento.AGUARDANDO_REVISAO })
		expect(((await aprovar.execute({ id: novo }, corretor).catch(e => e)) as BaseError<string>).code).toBe(
			'PRE_APROVACAO_NAO_ESTA_EM_ANALISE',
		)
	})

	it('o e-mail que falha não desfaz a revisão', async () => {
		const enviar = email.enviar
		email.enviar = async () => {
			throw new Error('Resend fora do ar')
		}
		try {
			await aprovarTodos()
			expect((await jornadas.findByClienteId(CLIENTE_ID))?.estado).toBe(EstadoJornada.CONTA_LIBERADA)
		} finally {
			email.enviar = enviar
		}
	})
```

(`filaDeCorrecoes` é o `ListarDevolvidosDoCorretor`, `enviarDoApp` e `confirmarDoApp` são o
`EnviarDocumentoDoOnboarding` e o `ConfirmarDocumentoDoOnboarding`, todos por `bed.resolve`; a jornada do teste do
reenvio é posta em `DOCUMENTOS_PENDENTES` pelo próprio devolver. O nome da lista na saída da fila é o que o
`ListarDevolvidosDoCorretor` já devolve: conferir e usar.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/RevisaoDaPreAprovacao.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`jornada/objects/avaliarPreAprovacao.ts`:

```ts
import type { PrimeiraLevaDoApp } from '@documento/objects'
import type { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'

export type DesfechoDaPreAprovacao = 'APROVADA' | 'PENDENTE' | 'IDENTIDADE_DEVOLVIDA' | 'RECUSADA' | 'LIBERADA'

/**
 * A pré-aprovação sai da revisão da primeira leva (task 29, frente 4, decisão 3), e só quando nenhum documento do
 * conjunto espera revisão: o corretor revisa tudo antes de a jornada mudar. Identidade devolvida refaz a identidade
 * (R4); outro devolvido volta para os documentos; tudo aprovado libera a conta.
 */
export function avaliarPreAprovacao(jornada: Jornada, leva: PrimeiraLevaDoApp): DesfechoDaPreAprovacao | null {
	if (jornada.estado !== EstadoJornada.EM_ANALISE || leva.aguardandoRevisao) return null
	if (leva.identidadeDevolvida) {
		jornada.identidadeDevolvida(leva.contrachequesDevolvidos)
		return 'IDENTIDADE_DEVOLVIDA'
	}
	if (leva.devolvidos.length > 0) {
		jornada.preAprovacaoPendente(leva.contrachequesDevolvidos)
		return 'PENDENTE'
	}
	if (leva.todosAprovados) {
		jornada.preAprovacaoAprovada()
		return 'APROVADA'
	}
	return null
}
```

`AvisoDaPreAprovacao.ts`:

```ts
import type { DesfechoDaPreAprovacao } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmailProvider } from '@shared/email'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'

const TEXTOS: Record<DesfechoDaPreAprovacao, { assunto: string; html: string }> = {
	APROVADA: {
		assunto: 'Sua pré-aprovação saiu',
		html: '<p>Boa notícia: seus documentos foram aprovados.</p><p>Abra o aplicativo da DW Imóveis para criar o seu acesso.</p>',
	},
	LIBERADA: {
		assunto: 'Sua conta está liberada',
		html: '<p>Depois da conversa com a sua corretora, sua conta foi liberada.</p><p>Abra o aplicativo da DW Imóveis para criar o seu acesso.</p>',
	},
	PENDENTE: {
		assunto: 'Um documento precisa ser reenviado',
		html: '<p>Um dos documentos que você mandou precisa ser reenviado.</p><p>Abra o aplicativo da DW Imóveis para ver qual e mandar de novo.</p>',
	},
	IDENTIDADE_DEVOLVIDA: {
		assunto: 'Um documento precisa ser reenviado',
		html: '<p>Precisamos confirmar o seu documento de identidade de novo.</p><p>Abra o aplicativo da DW Imóveis para continuar.</p>',
	},
	RECUSADA: {
		assunto: 'Sobre a sua pré-aprovação',
		html: '<p>Por enquanto não conseguimos concluir a sua pré-aprovação.</p><p>Sua corretora vai falar com você.</p>',
	},
}

/**
 * O e-mail do resultado da pré-aprovação ao cliente (task 29, frente 4, R7: a 05G promete "a gente avisa"). Sai
 * depois do commit e nunca lança: e-mail que falha vai para o log, e a revisão fica.
 */
@injectable()
export class AvisoDaPreAprovacao {
	constructor(private readonly email: EmailProvider) {}

	async enviar(para: string | null, desfecho: DesfechoDaPreAprovacao): Promise<void> {
		if (!para) return
		const texto = TEXTOS[desfecho]
		const envio = await tryCatchAsync(() => this.email.enviar({ para, assunto: texto.assunto, html: texto.html }))
		if (envio.error) console.error(`[pre-aprovacao] e-mail do desfecho ${desfecho} não saiu\n${erroParaOLog(envio.error)}`)
	}
}
```

Em `jornada/errors/index.ts`, `ApplicationErrors` ganha `'PRE_APROVACAO_NAO_ESTA_EM_ANALISE' |
'DOCUMENTO_FORA_DA_PRE_APROVACAO'`.

`AprovarDocumentoDaPreAprovacao.ts` (o `Devolver` é o mesmo, com `motivo: z.string().trim().min(3).max(500)` na entrada,
`documento.devolver(usuario.id, input.motivo)` no lugar do `aprovar`, `name = 'devolver_documento_da_pre_aprovacao'` e o
`motivo` na auditoria). Os dois compartilham o miolo num `revisarNaPreAprovacao.ts` do mesmo diretório:

```ts
// jornada/usecases/revisarNaPreAprovacao.ts
import { alcanca, escopoDe } from '@cliente/objects'
import type { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, type SituacaoDocumento } from '@documento/enums'
import type { ApplicationErrors as ErrosDoDocumento } from '@documento/errors'
import { primeiraLevaDoApp } from '@documento/objects'
import type { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { avaliarPreAprovacao, type DesfechoDaPreAprovacao } from '@jornada/objects'
import type { JornadaRepository } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface Revisado {
	documento: Documento
	desfecho: DesfechoDaPreAprovacao | null
	email: string | null
}

/**
 * O miolo da revisão da pré-aprovação (R1): o documento do app, sem negociação, de um cliente da carteira, com a
 * jornada em análise e dentro do conjunto vigente. Fora do alcance responde como não existe. Travas na ordem das
 * outras escritas do cliente: o documento, o cliente, a jornada.
 */
export async function revisarNaPreAprovacao(
	repos: { documentos: DocumentoRepository; clientes: ClienteRepository; jornadas: JornadaRepository },
	documentoId: string,
	usuario: AuthenticatedUser,
	revisar: (documento: Documento) => void,
	tx: Transaction,
): Promise<Revisado> {
	const documento = await repos.documentos.findByIdForUpdate(documentoId, tx)
	const cliente = documento ? await repos.clientes.findByIdForUpdate(documento.clienteId.value, tx) : null
	if (
		!documento ||
		!cliente ||
		documento.negociacaoId !== null ||
		documento.origem !== OrigemDocumento.APP ||
		!alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null)
	)
		throw new BaseError<ErrosDoDocumento>('DOCUMENTO_NAO_ENCONTRADO')

	const jornada = await repos.jornadas.findByClienteIdForUpdate(cliente.id.value, tx)
	if (!jornada || jornada.estado !== EstadoJornada.EM_ANALISE)
		throw new BaseError<ApplicationErrors>('PRE_APROVACAO_NAO_ESTA_EM_ANALISE')
	const renda = cliente.renda?.tipo ?? null
	const antes = primeiraLevaDoApp(await repos.documentos.findDoCliente(cliente.id.value, tx), renda)
	if (!antes.vigentes.some(d => d.id.value === documento.id.value))
		throw new BaseError<ApplicationErrors>('DOCUMENTO_FORA_DA_PRE_APROVACAO')

	revisar(documento)
	await repos.documentos.save(documento, tx)
	const depois = primeiraLevaDoApp(await repos.documentos.findDoCliente(cliente.id.value, tx), renda)
	const desfecho = avaliarPreAprovacao(jornada, depois)
	if (desfecho) await repos.jornadas.save(jornada, tx)
	return { documento, desfecho, email: cliente.email }
}

export type { SituacaoDocumento }
```

```ts
// jornada/usecases/AprovarDocumentoDaPreAprovacao.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoDaPreAprovacao } from './AvisoDaPreAprovacao'
import { revisarNaPreAprovacao } from './revisarNaPreAprovacao'

export const AprovarDocumentoDaPreAprovacaoInputSchema = z.object({ id: z.uuid() })
export const RevisaoDaPreAprovacaoOutputSchema = z.object({
	situacao: z.enum(SituacaoDocumento),
	desfecho: z.enum(['APROVADA', 'PENDENTE', 'IDENTIDADE_DEVOLVIDA', 'RECUSADA', 'LIBERADA']).nullable(),
})

/** O corretor da carteira aprova um documento da pré-aprovação do app (task 29, frente 4, R1). */
@injectable()
export class AprovarDocumentoDaPreAprovacao extends Handler<
	typeof AprovarDocumentoDaPreAprovacaoInputSchema,
	typeof RevisaoDaPreAprovacaoOutputSchema
> {
	readonly name = 'aprovar_documento_da_pre_aprovacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AprovarDocumentoDaPreAprovacaoInputSchema
	readonly outputSchema = RevisaoDaPreAprovacaoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly aviso: AvisoDaPreAprovacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const revisado = await this.withTransaction(ctx, async tx => {
			const r = await revisarNaPreAprovacao(this, input.id, usuario, d => d.aprovar(usuario.id), tx)
			await this.auditar(tx, ctx, {
				entidade: 'documento',
				entidadeId: r.documento.id.value,
				clienteId: r.documento.clienteId.value,
				dados: { tipo: r.documento.tipo, situacao: r.documento.situacao, desfecho: r.desfecho },
			})
			return r
		})
		if (revisado.desfecho) await this.aviso.enviar(revisado.email, revisado.desfecho)
		return { situacao: revisado.documento.situacao, desfecho: revisado.desfecho }
	}
}
```

(O `this` passado ao `revisarNaPreAprovacao` tem `documentos`, `clientes` e `jornadas`: são as mesmas propriedades
privadas; se o TypeScript recusar o acesso às privadas, passar `{ documentos: this.documentos, clientes:
this.clientes, jornadas: this.jornadas }`.)

`acoes.ts`:

```ts
	/** A revisão do corretor na pré-aprovação do app (task 29, frente 4) e o desfecho que ela deu, se deu. */
	aprovar_documento_da_pre_aprovacao: z.object({ tipo: z.string(), situacao: z.string(), desfecho: z.string().nullable() }),
	devolver_documento_da_pre_aprovacao: z.object({
		tipo: z.string(),
		situacao: z.string(),
		motivo: z.string(),
		desfecho: z.string().nullable(),
	}),
```

Rotas em `jornada/handlers/internal.ts`:

```ts
	const ERROS_DA_REVISAO = {
		DOCUMENTO_NAO_ENCONTRADO: 404,
		PRE_APROVACAO_NAO_ESTA_EM_ANALISE: 409,
		DOCUMENTO_FORA_DA_PRE_APROVACAO: 409,
		TRANSICAO_DE_DOCUMENTO_INVALIDA: 409,
		MOTIVO_DE_DEVOLUCAO_OBRIGATORIO: 422,
	}
	rota.post('/pre-aprovacoes/documentos/:id/aprovar', AprovarDocumentoDaPreAprovacao, { erros: ERROS_DA_REVISAO })
	rota.post('/pre-aprovacoes/documentos/:id/devolver', DevolverDocumentoDaPreAprovacao, { erros: ERROS_DA_REVISAO })
```

Registrar `AvisoDaPreAprovacao` e os dois usecases no `jornada/registry.ts`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada src/documento`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): the broker reviews the app first batch and the pre-approval follows"
```

### Task 18: Recusar a pré-aprovação e liberar depois da conversa

**Files:**
- Create: `packages/api/src/jornada/usecases/{RecusarPreAprovacao,LiberarPreAprovacaoRecusada}.ts` e
  `RecusaDaPreAprovacao.test.ts`
- Modify: `jornada/usecases/index.ts`, `jornada/registry.ts`, `jornada/handlers/internal.ts`, `shared/auditoria/acoes.ts`

**Interfaces:**
- Produces: `POST /pre-aprovacoes/:clienteId/recusa { motivo }` (CORRETOR da carteira ou GERENTE; jornada em
  `EM_ANALISE`) → `{ estado }`; `POST /pre-aprovacoes/:clienteId/liberacao { motivo }` (GERENTE; jornada em
  `RECUSADA`) → `{ estado }`; erros `CLIENTE_NAO_ENCONTRADO` 404, `TRANSICAO_INVALIDA` 409. Auditoria
  `recusar_pre_aprovacao { motivo }` (é dela que a Task 16 lê a recusa) e `liberar_pre_aprovacao_recusada { motivo }`.

- [ ] **Step 1: Escrever o teste**

```ts
	it('o corretor recusa: RECUSADA, o motivo aparece no detalhe e o cliente recebe o e-mail', async () => {
		expect(await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, corretor)).toEqual({ estado: EstadoJornada.RECUSADA })
		expect((await obter.execute({ clienteId: CLIENTE_ID }, gerente)).recusa?.motivo).toBe('Renda incompatível')
		expect(email.enviados.at(-1)?.assunto).toBe('Sobre a sua pré-aprovação')
	})

	it('o Gerente libera a recusada: CONTA_LIBERADA (R3)', async () => {
		await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'Renda incompatível' }, gerente)
		expect(await liberar.execute({ clienteId: CLIENTE_ID, motivo: 'Conversou com a corretora' }, gerente)).toEqual({ estado: EstadoJornada.CONTA_LIBERADA })
		expect(email.enviados.at(-1)?.assunto).toBe('Sua conta está liberada')
	})

	it('o corretor não libera', async () => {
		await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor)
		expect(((await liberar.execute({ clienteId: CLIENTE_ID, motivo: 'y y y' }, corretor).catch(e => e)) as BaseError<string>).code).toBe('NAO_AUTORIZADO')
	})

	it('recusar fora de EM_ANALISE: TRANSICAO_INVALIDA', async () => {
		await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor)
		expect(((await recusar.execute({ clienteId: CLIENTE_ID, motivo: 'x x x' }, corretor).catch(e => e)) as BaseError<string>).code).toBe('TRANSICAO_INVALIDA')
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/RecusaDaPreAprovacao.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`RecusarPreAprovacao.ts`:

```ts
import type { ApplicationErrors as ErrosDoCliente } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisoDaPreAprovacao } from './AvisoDaPreAprovacao'

export const DecisaoComMotivoInputSchema = z.object({ clienteId: z.uuid(), motivo: z.string().trim().min(3).max(500) })
export const DecisaoComMotivoOutputSchema = z.object({ estado: z.enum(EstadoJornada) })

/**
 * A recusa explícita da pré-aprovação (task 29, frente 4, decisão 3): o corretor da carteira ou o Gerente, com
 * motivo, com a jornada em análise. O motivo fica na auditoria (é de lá que o detalhe o lê).
 */
@injectable()
export class RecusarPreAprovacao extends Handler<typeof DecisaoComMotivoInputSchema, typeof DecisaoComMotivoOutputSchema> {
	readonly name = 'recusar_pre_aprovacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = DecisaoComMotivoInputSchema
	readonly outputSchema = DecisaoComMotivoOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly aviso: AvisoDaPreAprovacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const { estado, email } = await this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(input.clienteId, tx)
			if (!cliente || !alcanca(escopoDe(usuario), cliente.corretorId?.value ?? null))
				throw new BaseError<ErrosDoCliente>('CLIENTE_NAO_ENCONTRADO')
			const jornada = await this.jornadas.findByClienteIdForUpdate(cliente.id.value, tx)
			if (!jornada) throw new BaseError<ErrosDoCliente>('CLIENTE_NAO_ENCONTRADO')
			jornada.preAprovacaoRecusada()
			await this.jornadas.save(jornada, tx)
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId: cliente.id.value,
				dados: { motivo: input.motivo },
			})
			return { estado: jornada.estado, email: cliente.email }
		})
		await this.aviso.enviar(email, 'RECUSADA')
		return { estado }
	}
}
```

`LiberarPreAprovacaoRecusada.ts`: igual, com `papeis = [Papel.GERENTE]`, `name = 'liberar_pre_aprovacao_recusada'`,
`jornada.liberadaDepoisDaRecusa()` e o aviso `'LIBERADA'`.

`acoes.ts`:

```ts
	/** A recusa explícita da pré-aprovação e o motivo, que o detalhe mostra ao Gerente (task 29, frente 4). */
	recusar_pre_aprovacao: z.object({ motivo: z.string() }),
	/** O Gerente liberou a recusada depois da conversa (R3). */
	liberar_pre_aprovacao_recusada: z.object({ motivo: z.string() }),
```

Rotas:

```ts
	rota.post('/pre-aprovacoes/:clienteId/recusa', RecusarPreAprovacao, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TRANSICAO_INVALIDA: 409 },
	})
	rota.post('/pre-aprovacoes/:clienteId/liberacao', LiberarPreAprovacaoRecusada, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TRANSICAO_INVALIDA: 409 },
	})
```

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/jornada`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/jornada packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): refuse the pre-approval and release it after the talk"
```

### Task 19: A negociação espera a pré-aprovação do cliente do app

**Files:**
- Modify: `packages/api/src/negociacao/objects/exigirCreditoLiberado.ts`
- Modify: `packages/api/src/negociacao/usecases/{IniciarNegociacao,AbrirNegociacaoDireta}.ts`
- Modify: `packages/api/src/hub/repositories/{LeiturasDoHub,DrizzleLeiturasDoHub,DrizzleLeiturasDoCorretor}.ts`
- Modify: `packages/api/src/hub/usecases/{DetalheDoCliente,NovaNegociacao}.ts`
- Test: `packages/api/src/negociacao/usecases/TravaDaPreAprovacao.test.ts`, e os testes de `DetalheDoCliente` e
  `NovaNegociacao`

**Interfaces:**
- Produces:
  - `exigirCreditoLiberado(clientes, jornadas, clienteId, tx, travaDoApp: boolean)`; com a trava, o
    `CREDITO_NAO_LIBERADO` leva `publicDetails = { motivo: 'PRE_APROVACAO' }` (P5);
  - `LIBERAM_O_APP: ReadonlySet<EstadoJornada>` (`APROVADA`, `CONTA_LIBERADA`, `CONTA_CRIADA`);
  - `preAprovacaoPendenteSql(colunaDoCliente: string, travaDoApp: boolean): SQL`;
  - `LeiturasDoHub.detalheDoCliente(id, corretorId?, travaDoApp?: boolean)` e `novaNegociacao(corretorId, clienteId,
    travaDoApp?: boolean)` (padrão `false`); `DetalheDoCliente` e `NovaNegociacao` passam
    `this.provaDeVida.configurado` e devolvem `preAprovacaoPendente: boolean` além do `creditoPendente`.

- [ ] **Step 1: Escrever o teste**

`TravaDaPreAprovacao.test.ts` (Postgres; registries como os dos testes de `IniciarNegociacao`, mais o
`SHARED_REGISTRY`; usar o auxiliar de negociação que esses testes já usam para ter um interesse `UNIDADE_ESCOLHIDA`):

```ts
	it('cliente do app com a pré-aprovação pendente: CREDITO_NAO_LIBERADO com o motivo da pré-aprovação', async () => {
		await clienteDoAppEm(EstadoJornada.EM_ANALISE)
		const erro = (await iniciar.execute(entrada, corretor).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('CREDITO_NAO_LIBERADO')
		expect(erro.publicDetails).toEqual({ motivo: 'PRE_APROVACAO' })
	})

	it('aprovado (CONTA_LIBERADA ou CONTA_CRIADA) negocia', async () => {
		await clienteDoAppEm(EstadoJornada.CONTA_LIBERADA)
		expect((await iniciar.execute(entrada, corretor)).id).toBeString()
	})

	it('cliente do Hub com jornada parada na identidade negocia como hoje', async () => {
		await clienteDoHubEm(EstadoJornada.PODE_CONTINUAR)
		expect((await iniciar.execute(entrada, corretor)).id).toBeString()
	})

	it('sem a Didit configurada, ninguém do app é travado (R2)', async () => {
		didit.configurado = false
		try {
			await clienteDoAppEm(EstadoJornada.PODE_CONTINUAR)
			expect((await iniciar.execute(entrada, corretor)).id).toBeString()
		} finally {
			didit.configurado = true
		}
	})

	it('a leitura do Hub diz o mesmo que a escrita', async () => {
		await clienteDoAppEm(EstadoJornada.EM_ANALISE)
		const d = await detalhe.execute({ id: CLIENTE_ID }, corretor)
		expect(d.cliente).toMatchObject({ creditoPendente: true, preAprovacaoPendente: true })
	})
```

(`clienteDoAppEm(estado)` grava o cliente com `origem: 'APP'` e a jornada no estado; `clienteDoHubEm`, com
`origem: 'HUB'`. O resultado do `IniciarNegociacao` e o nome do campo do detalhe seguem o que os testes de lá já
usam: conferir e ajustar.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/negociacao/usecases/TravaDaPreAprovacao.test.ts`
Expected: FAIL — o cliente do app em `EM_ANALISE` negocia.

- [ ] **Step 3: Implementar**

`exigirCreditoLiberado.ts`:

```ts
/** Os estados em que o cliente do app já passou da pré-aprovação (task 29, frente 4, decisão 4). */
export const LIBERAM_O_APP: ReadonlySet<EstadoJornada> = new Set([
	EstadoJornada.APROVADA,
	EstadoJornada.CONTA_LIBERADA,
	EstadoJornada.CONTA_CRIADA,
])

export async function exigirCreditoLiberado(
	clientes: ClienteRepository,
	jornadas: JornadaRepository,
	clienteId: string,
	tx: Transaction,
	/** A identidade existe (a Didit configurada): sem ela, a trava do app prenderia todo mundo (R2). */
	travaDoApp: boolean,
): Promise<void> {
	await clientes.travar(clienteId, tx)
	const jornada = await jornadas.findByClienteId(clienteId, tx)
	if (jornada && CREDITO_PENDENTE.has(jornada.estado)) {
		throw new BaseError<ApplicationErrors>('CREDITO_NAO_LIBERADO', { estado: jornada.estado })
	}
	if (!travaDoApp || !jornada || LIBERAM_O_APP.has(jornada.estado)) return
	const cliente = await clientes.findById(clienteId, tx)
	// o cliente cadastrado pelo Hub segue como hoje, mesmo que tenha aberto o app (decisão 4)
	if (cliente?.origem === 'APP') {
		throw new BaseError<ApplicationErrors>(
			'CREDITO_NAO_LIBERADO',
			{ estado: jornada.estado },
			{ motivo: 'PRE_APROVACAO' },
		)
	}
}

/**
 * A mesma regra em SQL, para as leituras do Hub não oferecerem o que a escrita recusa. `colunaDoCliente` é o id do
 * cliente na consulta de quem chama (`c.id`, `carteira.id`): texto fixo do código, nunca entrada.
 */
export function preAprovacaoPendenteSql(colunaDoCliente: string, travaDoApp: boolean): SQL {
	if (!travaDoApp) return sql`false`
	return sql`exists (
		select 1 from cliente cp join jornada jp on jp.cliente_id = cp.id
		where cp.id = ${sql.raw(colunaDoCliente)} and cp.origem = 'APP'
			and jp.estado not in ('APROVADA', 'CONTA_LIBERADA', 'CONTA_CRIADA')
	)`
}
```

(importar `sql` e `type SQL` de `drizzle-orm`; o docstring de cima ganha uma frase: "Desde a frente 4 da task 29, o
cliente do app também espera a pré-aprovação, com `publicDetails.motivo = 'PRE_APROVACAO'`, quando a Didit está
configurada.")

`IniciarNegociacao` e `AbrirNegociacaoDireta`: injetar `private readonly provaDeVida: ProvaDeVidaProvider` (com o
`biome-ignore`) e passar `this.provaDeVida.configurado` como último argumento do `exigirCreditoLiberado`. Os testes que
constroem esses usecases à mão (`rg -n "new IniciarNegociacao\|new AbrirNegociacaoDireta" packages/api/src`) passam um
`MockProvaDeVidaProvider`.

`DrizzleLeiturasDoCorretor.novaNegociacao(corretorId, clienteId, travaDoApp = false)`: na consulta `donos`, acrescentar
`${preAprovacaoPendenteSql('c.id', travaDoApp)} as pre_aprovacao_pendente`, e o `credito_pendente` vira
`(… o exists de hoje …) or ${preAprovacaoPendenteSql('c.id', travaDoApp)}`. No `motivo`, antes de
`dono.credito_pendente ? 'Lead não liberado'`, o ramo `dono.pre_aprovacao_pendente ? 'Pré-aprovação do app pendente'`.
`NovaNegociacaoLida` ganha `preAprovacaoPendente: boolean`.

`DrizzleLeiturasDoHub.detalheDoCliente(id, corretorId?, travaDoApp = false)`: mesma coisa com `'carteira.id'`, e o
retorno ganha `preAprovacaoPendente`. O tipo do detalhe em `LeiturasDoHub.ts` (ao lado do `creditoPendente`, linha
~198) ganha o campo, e as duas assinaturas abstratas ganham o parâmetro.

`DetalheDoCliente` e `NovaNegociacao` (hub/usecases): injetar o `ProvaDeVidaProvider`, passar
`this.provaDeVida.configurado`, e o `OutputSchema` ganha `preAprovacaoPendente: z.boolean()` ao lado do
`creditoPendente`.

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/negociacao src/hub src/interesse`
Expected: PASS (o interesse segue sem trava: os testes do `RegistrarInteresse` não mudam).

**Prova do vermelho (spec, "Testes"):** comentar o `throw` da trava do app no `exigirCreditoLiberado`, rodar
`bun test src/negociacao/usecases/TravaDaPreAprovacao.test.ts` e ver o primeiro teste falhar (o cliente não aprovado
abre negociação); desfazer.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/negociacao packages/api/src/hub
git commit -m "feat(api): app clients negotiate only after the pre-approval"
```

### Task 20: A conta sem senha (`POST /jornada/conta`)

**Files:**
- Create: `packages/api/src/jornada/usecases/CriarConta.ts` e `CriarConta.test.ts`
- Modify: `jornada/usecases/index.ts`, `jornada/registry.ts`, `jornada/handlers/external.ts`, `shared/auditoria/acoes.ts`

**Interfaces:**
- Consumes: `Cliente.informarDados`, `Lead.corrigirCopiaDoContato`, `LeadRepository.findByClienteIdForUpdate /
  existeOutroComTelefone / gravarContato`, `Jornada.contaCriada`.
- Produces: `POST /jornada/conta { nome: string (2–120), whatsapp: string }` → `{ estado, telaAtual }`; repetido em
  `CONTA_CRIADA` devolve o estado; 409 `TRANSICAO_INVALIDA` fora de `CONTA_LIBERADA`; 409 `TELEFONE_DE_OUTRO_LEAD`.

- [ ] **Step 1: Escrever o teste** (registries com `LEAD_REGISTRY`; jornada em `CONTA_LIBERADA`)

```ts
	it('grava nome e WhatsApp (sem o DDI) e cria a conta', async () => {
		expect(await criar.execute({ nome: '  Maria da Silva ', whatsapp: '+55 83 99876-5432' }, CTX)).toEqual({
			estado: EstadoJornada.CONTA_CRIADA,
			telaAtual: TelaId.EXPLORAR,
		})
		const c = await clientes.findById(CLIENTE_ID)
		expect([c?.nome, c?.telefone]).toEqual(['Maria da Silva', '83998765432'])
	})

	it('repetido devolve CONTA_CRIADA sem erro', async () => {
		await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)
		expect((await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX)).estado).toBe(EstadoJornada.CONTA_CRIADA)
	})

	it('antes da conta liberada: TRANSICAO_INVALIDA', async () => {
		await semearJornadaEm(EstadoJornada.EM_ANALISE, 2)
		expect(((await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX).catch(e => e)) as BaseError<string>).code).toBe('TRANSICAO_INVALIDA')
	})

	it('o WhatsApp de outro lead é recusado, como no Editar contato', async () => {
		await semearLeadComTelefone('83998765432') // outro cliente, outro lead
		await semearLeadDoCliente(CLIENTE_ID)
		expect(((await criar.execute({ nome: 'Maria', whatsapp: '83998765432' }, CTX).catch(e => e)) as BaseError<string>).code).toBe('TELEFONE_DE_OUTRO_LEAD')
	})
```

(Os dois auxiliares de lead seguem os dos testes do `EditarContatoDoCliente`: reaproveitar de lá.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/jornada/usecases/CriarConta.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors, DomainErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { ApplicationErrors as ErrosDoLead } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthErrors } from '@shared/auth'
import { TelefoneComDdiSchema } from '@shared/objects/Telefone'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CriarContaInputSchema = z.object({ nome: z.string().trim().min(2).max(120), whatsapp: TelefoneComDdiSchema })
export const CriarContaOutputSchema = z.object({ estado: z.enum(EstadoJornada), telaAtual: z.enum(TelaId) })

/**
 * A 05K (task 29, frente 4, decisão 6): sem senha. O acesso é o CPF com o código no e-mail (frente 1), e o e-mail já
 * veio na 04.1; a conta confirma o nome e o WhatsApp. O telefone vai também à cópia do lead e é recusado quando já
 * está em outro lead, a regra do "Editar contato" (#269). Travas: o cliente, o lead, a jornada.
 */
@injectable()
export class CriarConta extends Handler<typeof CriarContaInputSchema, typeof CriarContaOutputSchema> {
	readonly name = 'criar_conta'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = CriarContaInputSchema
	readonly outputSchema = CriarContaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly leads: LeadRepository,
		private readonly jornadas: JornadaRepository,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			const lead = await this.leads.findByClienteIdForUpdate(clienteId, tx)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!cliente || !jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			const repetida = jornada.estado === EstadoJornada.CONTA_CRIADA
			if (!repetida) {
				if (jornada.estado !== EstadoJornada.CONTA_LIBERADA)
					throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })
				const telefoneMuda = cliente.telefone !== input.whatsapp
				if (telefoneMuda && (await this.leads.existeOutroComTelefone(input.whatsapp, lead?.id.value ?? null, tx)))
					throw new BaseError<ErrosDoLead>('TELEFONE_DE_OUTRO_LEAD')
				cliente.informarDados({ nome: input.nome, telefone: input.whatsapp })
				if (lead && lead.corrigirCopiaDoContato({ telefone: input.whatsapp }).length > 0)
					await this.leads.gravarContato(lead, tx)
				jornada.contaCriada()
				await this.clientes.save(cliente, tx)
				await this.jornadas.save(jornada, tx)
			}
			await this.auditar(tx, ctx, { entidade: 'jornada', entidadeId: jornada.id.value, clienteId, dados: { repetida } })
			return { estado: jornada.estado, telaAtual: jornada.telaAtual() }
		})
	}
}
```

`acoes.ts`: `criar_conta: z.object({ repetida: z.boolean() }),` (nunca o nome nem o telefone). Rota:

```ts
	rota.post('/jornada/conta', CriarConta, {
		middlewares: [portaDoApp],
		erros: { JORNADA_NAO_ENCONTRADA: 404, TRANSICAO_INVALIDA: 409, TELEFONE_DE_OUTRO_LEAD: 409 },
	})
```

(Se a assinatura de `existeOutroComTelefone` ou de `corrigirCopiaDoContato` for outra, seguir a do
`EditarContatoDoCliente`, que é a referência.)

- [ ] **Step 4: Rodar a bateria e abrir a PR**

Run (de `packages/api`, com a trava): `bun test`, depois `bun x tsc --noEmit -p .` e `bun run lint`.
Expected: tudo verde.

```bash
git add packages/api/src/jornada packages/api/src/shared/auditoria/acoes.ts
git commit -m "feat(api): create the passwordless account"
```

`revisar-pr` sobre o diff, PR com as rotas novas (do app e do Hub), a trava (P5) e "sem migration".

---
## PR D — `feat/task-29-f4-d-didit`

Worktree `.worktrees/task-29-f4-d`, branch a partir da `origin/main` **com a PR B mesclada**. Anda em paralelo com a C
e a E. Sem migration.

### Task 21: O adaptador da Didit

**Files:**
- Create: `packages/api/src/shared/provaDeVida/DiditProvaDeVidaProvider.ts` e `DiditProvaDeVidaProvider.test.ts`
- Create: `packages/api/src/shared/provaDeVida/DiditProvaDeVidaProvider.integration.test.ts`
- Modify: `packages/api/src/shared/provaDeVida/index.ts`, `packages/api/src/shared/registry.ts`
- Modify: `.env.example` (raiz) e `render.yaml`

**Interfaces:**
- Consumes: a porta e a assinatura da Task 4.
- Produces: `DiditProvaDeVidaProvider` (configurado com `DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID` e `DIDIT_WEBHOOK_SECRET`;
  `DIDIT_BASE_URL` opcional, padrão `https://verification.didit.me`), com `buscar: typeof fetch` trocável nos testes
  e `TEMPO_DA_DIDIT_MS = 15000`.

O que a documentação diz (docs.didit.me, conferido em 19/10, ver a spec):
- `POST /v3/session/` com `x-api-key` e JSON; 201 com `session_id`, `session_token` e `url`. 400 também é "sem
  crédito"; 401/403 é chave; 429 é limite.
- `GET /v3/session/{id}/decision/`: `status` da sessão (`Not Started`, `In Progress`, `Awaiting User`, `In Review`,
  `Approved`, `Declined`, `Resubmitted`, `Expired`, `Kyc Expired`, `Abandoned`; um exemplo da própria doc vem em
  maiúsculas, então a comparação normaliza), `id_verifications[]` (`status`, `front_image`, `back_image`, `warnings`),
  `liveness_checks[]` (`status`, `score`, `warnings`), `face_matches[]` (`status`, `score`, `warnings`); cada
  `warnings[]` tem `risk`. As imagens são links pré-assinados de vida curta.
- `DELETE /v3/session/{id}/delete/`: 200; repetido dá 404 (já apagada); 503 é para repetir.

- [ ] **Step 1: Escrever o teste com o `fetch` falso**

```ts
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { assinarAviso } from './assinatura'
import { DiditProvaDeVidaProvider } from './DiditProvaDeVidaProvider'

type Chamada = { url: string; init?: RequestInit }
const antes = { ...process.env }

describe('DiditProvaDeVidaProvider', () => {
	let didit: DiditProvaDeVidaProvider
	let chamadas: Chamada[]
	let respostas: Response[]

	beforeEach(() => {
		process.env.DIDIT_API_KEY = 'chave'
		process.env.DIDIT_WORKFLOW_ID = '11111111-2222-3333-4444-555555555555'
		process.env.DIDIT_WEBHOOK_SECRET = 'segredo'
		didit = new DiditProvaDeVidaProvider()
		chamadas = []
		respostas = []
		didit.buscar = (async (url: string, init?: RequestInit) => {
			chamadas.push({ url, init })
			return respostas.shift() ?? new Response('{}', { status: 500 })
		}) as typeof fetch
	})

	afterEach(() => {
		process.env = { ...antes }
	})

	const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status })
	const decisao = (status: string, extra: Record<string, unknown> = {}) =>
		json({
			status,
			id_verifications: [{ status: 'Approved', front_image: 'https://img/f', back_image: null, warnings: [] }],
			liveness_checks: [{ status: 'Approved', score: 89.92, warnings: [] }],
			face_matches: [{ status: 'Approved', score: 65.43, warnings: [] }],
			...extra,
		})

	it('só fica configurado com as três variáveis', () => {
		expect(didit.configurado).toBe(true)
		delete process.env.DIDIT_WEBHOOK_SECRET
		expect(new DiditProvaDeVidaProvider().configurado).toBe(false)
	})

	it('abre a sessão com o workflow, o id do cliente e o CPF esperado, nunca o CPF no vendor_data', async () => {
		respostas.push(json({ session_id: 's-1', session_token: 't', url: 'https://verify.didit.me/session/t', status: 'Not Started' }, 201))
		expect(await didit.abrirSessao({ clienteId: 'c-1', cpf: '52998224725' })).toEqual({
			sessaoId: 's-1',
			url: 'https://verify.didit.me/session/t',
		})
		const [c] = chamadas
		expect(c?.url).toBe('https://verification.didit.me/v3/session/')
		expect(new Headers(c?.init?.headers).get('x-api-key')).toBe('chave')
		expect(JSON.parse(String(c?.init?.body))).toEqual({
			workflow_id: '11111111-2222-3333-4444-555555555555',
			vendor_data: 'c-1',
			language: 'pt',
			expected_details: { identification_number: '52998224725', id_country: 'BRA' },
		})
	})

	it('400, 401, 403, 429 e 5xx viram PROVA_DE_VIDA_INDISPONIVEL', async () => {
		for (const status of [400, 401, 403, 429, 503]) {
			respostas.push(json({ detail: 'x' }, status))
			const erro = (await didit.abrirSessao({ clienteId: 'c', cpf: '1' }).catch(e => e)) as BaseError<string>
			expect(erro.code).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		}
	})

	it('traduz cada status da sessão', async () => {
		const casos: [string, unknown][] = [
			['Approved', { final: true, status: 'APROVADA', resultado: 'CONFIRMADO' }],
			['APPROVED', { final: true, status: 'APROVADA', resultado: 'CONFIRMADO' }],
			['Expired', { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA' }],
			['Kyc Expired', { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA' }],
			['Abandoned', { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA' }],
			['In Progress', { final: false }],
			['Not Started', { final: false }],
			['Awaiting User', { final: false }],
			['Resubmitted', { final: false }],
		]
		for (const [status, esperado] of casos) {
			respostas.push(decisao(status))
			expect(await didit.decisao('s-1')).toMatchObject(esperado as object)
		}
	})

	it('recusa: documento quando a etapa do documento recusou, rosto no resto; In Review conta como recusa', async () => {
		respostas.push(decisao('Declined', { id_verifications: [{ status: 'Declined', warnings: [{ risk: 'DOCUMENT_EXPIRED' }] }] }))
		expect(await didit.decisao('s')).toMatchObject({ status: 'RECUSADA', resultado: 'DOCUMENTO_NAO_CONFIRMADO' })
		respostas.push(decisao('Declined', { face_matches: [{ status: 'Declined', score: 12, warnings: [{ risk: 'LOW_FACE_MATCH_SIMILARITY' }] }] }))
		const rosto = await didit.decisao('s')
		expect(rosto).toMatchObject({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO' })
		expect(rosto.final && rosto.etapas.rosto).toEqual({ status: 'Declined', score: 12, riscos: ['LOW_FACE_MATCH_SIMILARITY'] })
		respostas.push(decisao('In Review'))
		expect(await didit.decisao('s')).toMatchObject({ status: 'RECUSADA', resultado: 'ROSTO_NAO_CONFIRMADO' })
	})

	it('baixa a frente pelo link novo da decisão, sem a chave no pedido da imagem', async () => {
		respostas.push(decisao('Approved'), new Response(new Uint8Array([0xff, 0xd8, 0xff, 1])))
		const imagens = await didit.baixarDocumento('s-1')
		expect(imagens.frente).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 1]))
		expect(imagens.verso).toBeNull()
		expect(chamadas[1]?.url).toBe('https://img/f')
		expect(new Headers(chamadas[1]?.init?.headers).get('x-api-key')).toBeNull()
	})

	it('sem front_image: DOCUMENTO_SEM_IMAGEM (P8)', async () => {
		respostas.push(decisao('Approved', { id_verifications: [{ status: 'Approved', warnings: [] }] }))
		expect(((await didit.baixarDocumento('s').catch(e => e)) as BaseError<string>).code).toBe('DOCUMENTO_SEM_IMAGEM')
	})

	it('a imagem que não baixa: PROVA_DE_VIDA_INDISPONIVEL (Review Focus 2)', async () => {
		respostas.push(decisao('Approved'), new Response('x', { status: 403 }))
		expect(((await didit.baixarDocumento('s').catch(e => e)) as BaseError<string>).code).toBe('PROVA_DE_VIDA_INDISPONIVEL')
	})

	it('apagar: 200 e 404 (já apagada) passam; 503 lança', async () => {
		respostas.push(json({}), json({}, 404), json({}, 503))
		await didit.apagarSessao('s')
		await didit.apagarSessao('s')
		expect(((await didit.apagarSessao('s').catch(e => e)) as BaseError<string>).code).toBe('PROVA_DE_VIDA_INDISPONIVEL')
		expect(chamadas[0]?.url).toBe('https://verification.didit.me/v3/session/s/delete/')
		expect(chamadas[0]?.init?.method).toBe('DELETE')
	})

	it('confere o aviso com o DIDIT_WEBHOOK_SECRET', () => {
		const corpo = JSON.stringify({ session_id: 's', event_id: 'e' })
		const agora = new Date()
		const horario = String(Math.floor(agora.getTime() / 1000))
		expect(didit.conferirAviso(corpo, { assinatura: assinarAviso(corpo, 'segredo'), horario }, agora)).toEqual({ sessaoId: 's', eventoId: 'e' })
		expect(didit.conferirAviso(corpo, { assinatura: assinarAviso(corpo, 'outro'), horario }, agora)).toBeNull()
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun test src/shared/provaDeVida/DiditProvaDeVidaProvider.test.ts`
Expected: FAIL — o módulo não existe.

- [ ] **Step 3: Implementar**

```ts
import { BaseError } from '@shared/types/BaseError'
import { comLimite } from '@shared/utils/comLimite'
import { injectable } from 'tsyringe-neo'
import { avisoAssinado, lerAviso } from './assinatura'
import type { ProvaDeVidaErrors } from './ProvaDeVidaErrors'
import {
	type AvisoConferido,
	type CabecalhosDoAviso,
	type DecisaoDaIdentidade,
	type EtapaDaDecisao,
	type ImagensDoDocumento,
	ProvaDeVidaProvider,
	type SessaoAberta,
} from './ProvaDeVidaProvider'

/** Quanto a API espera a Didit em cada chamada. Acima disso a tela de espera tenta de novo. */
export const TEMPO_DA_DIDIT_MS = 15_000

interface EtapaDaDidit {
	status?: string
	score?: number | null
	front_image?: string | null
	back_image?: string | null
	warnings?: { risk?: string }[]
}
interface DecisaoDaDidit {
	status?: string
	id_verifications?: EtapaDaDidit[]
	liveness_checks?: EtapaDaDidit[]
	face_matches?: EtapaDaDidit[]
}

/** "Kyc Expired", "In Review", "APPROVED": a doc mostra as duas grafias. */
const normalizar = (s: string | undefined) => (s ?? '').trim().toUpperCase().replace(/\s+/g, '_')

const etapa = (e: EtapaDaDidit | undefined): EtapaDaDecisao | null =>
	e ? { status: e.status ?? '', score: typeof e.score === 'number' ? e.score : null, riscos: (e.warnings ?? []).map(w => w.risk ?? '').filter(Boolean) } : null

const indisponivel = (detalhe: Record<string, unknown>) =>
	new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_INDISPONIVEL', detalhe)

/**
 * A Didit (didit.me), pelo fluxo hospedado (task 29, frente 4): a sessão de um workflow com o documento, a prova de
 * vida passiva e a comparação do rosto, que o app abre pelo SDK web. A decisão volta pela API (`GET …/decision/`) e
 * pelo aviso assinado; a sessão é apagada lá depois do resultado.
 *
 * Só o `vendor_data` (o id do cliente) e o CPF esperado do documento (R8) vão para a Didit. Erro de rede, de chave, de
 * limite e de crédito (que a Didit responde com 400) viram `PROVA_DE_VIDA_INDISPONIVEL`: para o app, "não foi
 * possível agora".
 */
@injectable()
export class DiditProvaDeVidaProvider extends ProvaDeVidaProvider {
	readonly nome = 'DIDIT' as const
	readonly configurado: boolean
	/** O `fetch`, trocável no teste. */
	buscar: typeof fetch = ((url: string, init?: RequestInit) => fetch(url, init)) as typeof fetch
	private readonly base: string
	private readonly chave: string
	private readonly workflow: string
	private readonly segredo: string

	constructor() {
		super()
		this.chave = process.env.DIDIT_API_KEY ?? ''
		this.workflow = process.env.DIDIT_WORKFLOW_ID ?? ''
		this.segredo = process.env.DIDIT_WEBHOOK_SECRET ?? ''
		this.base = (process.env.DIDIT_BASE_URL ?? 'https://verification.didit.me').replace(/\/$/, '')
		this.configurado = Boolean(this.chave && this.workflow && this.segredo)
	}

	private async pedir(caminho: string, init: RequestInit = {}): Promise<Response> {
		const headers = new Headers(init.headers)
		headers.set('x-api-key', this.chave)
		if (init.body !== undefined) headers.set('content-type', 'application/json')
		try {
			return await comLimite(this.buscar(`${this.base}${caminho}`, { ...init, headers }), TEMPO_DA_DIDIT_MS)
		} catch (erro) {
			throw indisponivel({ caminho, causa: String(erro) })
		}
	}

	private async lerDecisao(sessaoId: string): Promise<DecisaoDaDidit> {
		const r = await this.pedir(`/v3/session/${encodeURIComponent(sessaoId)}/decision/`)
		if (!r.ok) throw indisponivel({ status: r.status, etapa: 'decisao' })
		return (await r.json()) as DecisaoDaDidit
	}

	async abrirSessao({ clienteId, cpf }: { clienteId: string; cpf: string }): Promise<SessaoAberta> {
		const r = await this.pedir('/v3/session/', {
			method: 'POST',
			body: JSON.stringify({
				workflow_id: this.workflow,
				vendor_data: clienteId,
				language: 'pt',
				expected_details: { identification_number: cpf, id_country: 'BRA' },
			}),
		})
		if (!r.ok) throw indisponivel({ status: r.status, etapa: 'sessao' })
		const corpo = (await r.json()) as { session_id?: string; url?: string }
		if (!corpo.session_id || !corpo.url) throw indisponivel({ etapa: 'sessao', motivo: 'resposta sem sessão' })
		return { sessaoId: corpo.session_id, url: corpo.url }
	}

	async decisao(sessaoId: string): Promise<DecisaoDaIdentidade> {
		const d = await this.lerDecisao(sessaoId)
		const etapas = {
			documento: etapa(d.id_verifications?.[0]),
			vida: etapa(d.liveness_checks?.[0]),
			rosto: etapa(d.face_matches?.[0]),
		}
		switch (normalizar(d.status)) {
			case 'APPROVED':
				return { final: true, status: 'APROVADA', resultado: 'CONFIRMADO', etapas }
			case 'DECLINED':
			case 'IN_REVIEW': {
				const documentoRecusado = normalizar(d.id_verifications?.[0]?.status) === 'DECLINED'
				return {
					final: true,
					status: 'RECUSADA',
					resultado: documentoRecusado ? 'DOCUMENTO_NAO_CONFIRMADO' : 'ROSTO_NAO_CONFIRMADO',
					etapas,
				}
			}
			case 'EXPIRED':
			case 'KYC_EXPIRED':
			case 'ABANDONED':
				return { final: true, status: 'EXPIRADA', resultado: 'EXPIRADA', etapas }
			default:
				return { final: false }
		}
	}

	async baixarDocumento(sessaoId: string): Promise<ImagensDoDocumento> {
		const documento = (await this.lerDecisao(sessaoId)).id_verifications?.[0]
		if (!documento?.front_image) throw new BaseError<ProvaDeVidaErrors>('DOCUMENTO_SEM_IMAGEM')
		const frente = await this.baixarImagem(documento.front_image)
		const verso = documento.back_image ? await this.baixarImagem(documento.back_image) : null
		return { frente, verso }
	}

	/** O link pré-assinado já carrega a autorização: a chave não vai junto. */
	private async baixarImagem(url: string): Promise<Uint8Array> {
		let r: Response
		try {
			r = await comLimite(this.buscar(url), TEMPO_DA_DIDIT_MS)
		} catch (erro) {
			throw indisponivel({ etapa: 'imagem', causa: String(erro) })
		}
		if (!r.ok) throw indisponivel({ etapa: 'imagem', status: r.status })
		return new Uint8Array(await r.arrayBuffer())
	}

	async apagarSessao(sessaoId: string): Promise<void> {
		const r = await this.pedir(`/v3/session/${encodeURIComponent(sessaoId)}/delete/`, { method: 'DELETE' })
		// 404 é a repetição de uma exclusão que já deu certo
		if (!r.ok && r.status !== 404) throw indisponivel({ status: r.status, etapa: 'exclusao' })
	}

	conferirAviso(corpoCru: string, cabecalhos: CabecalhosDoAviso, agora: Date): AvisoConferido | null {
		return avisoAssinado(corpoCru, cabecalhos.assinatura, cabecalhos.horario, this.segredo, agora)
			? lerAviso(corpoCru)
			: null
	}
}
```

Em `index.ts`: `export * from './DiditProvaDeVidaProvider'`. No `shared/registry.ts`:

```ts
/**
 * A Didit liga com as três variáveis (task 29, frente 4). Faltando uma, produção segue sem a identidade
 * (`ProvaDeVidaNaoConfigurada`): o app no explorar com a faixa, e a trava da negociação desligada (R2).
 */
const provaDeVidaDeProducao =
	process.env.DIDIT_API_KEY && process.env.DIDIT_WORKFLOW_ID && process.env.DIDIT_WEBHOOK_SECRET
		? DiditProvaDeVidaProvider
		: ProvaDeVidaNaoConfigurada
```

e, no modo `real`, `{ token: ProvaDeVidaProvider, instance: provaDeVidaDeProducao }`.

No `.env.example`, depois do bloco do Resend:

```bash
# Identidade do app pela Didit (task 29, frente 4). As três juntas ligam a identidade; sem uma delas o app fica no
# explorar com a faixa "Em breve" e a negociação do cliente do app não espera a pré-aprovação. Em dev e no e2e vale o
# Mock (PROVA_DE_VIDA_CENARIO: APROVADA, ROSTO_RECUSADO, DOCUMENTO_RECUSADO, EXPIRADA, EM_ANDAMENTO, INDISPONIVEL).
# O segredo do webhook é o secret_shared_key do destino, que o console da Didit mostra uma vez só.
DIDIT_API_KEY=
DIDIT_WORKFLOW_ID=
DIDIT_WEBHOOK_SECRET=
```

No `render.yaml`, em `envVars`, as três com `sync: false` e o comentário "Identidade do app (task 29, frente 4)".

- [ ] **Step 4: O teste contra a Didit de verdade (pulado sem chave)**

`DiditProvaDeVidaProvider.integration.test.ts`, no molde do `SerasaConsultaCreditoProvider.integration.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { DiditProvaDeVidaProvider } from './DiditProvaDeVidaProvider'

/**
 * Contra a Didit de verdade, só com uma chave e um workflow de teste no ambiente (nunca os de produção):
 * `DIDIT_API_KEY_DE_TESTE` e `DIDIT_WORKFLOW_ID_DE_TESTE`. Sem eles, pulado.
 */
const chave = process.env.DIDIT_API_KEY_DE_TESTE
const workflow = process.env.DIDIT_WORKFLOW_ID_DE_TESTE

describe.skipIf(!chave || !workflow)('Didit de verdade', () => {
	it('abre uma sessão, ela começa sem decisão, e apaga', async () => {
		process.env.DIDIT_API_KEY = chave
		process.env.DIDIT_WORKFLOW_ID = workflow
		process.env.DIDIT_WEBHOOK_SECRET = 'nao-usado-aqui'
		const didit = new DiditProvaDeVidaProvider()
		const { sessaoId, url } = await didit.abrirSessao({ clienteId: crypto.randomUUID(), cpf: '52998224725' })
		expect(url).toStartWith('https://')
		expect(await didit.decisao(sessaoId)).toEqual({ final: false })
		await didit.apagarSessao(sessaoId)
	})
})
```

Rodar uma vez com a chave de teste do Gabriel, se ele a passar, e anotar na PR o `content-type` da `front_image` de uma
sessão aprovada no console de teste (o PDF da Task 6 aceita só PNG e JPEG; se vier WebP, é achado bloqueante da PR).

- [ ] **Step 5: Rodar e commit**

Run (de `packages/api`): `bun test src/shared/provaDeVida`
Expected: PASS (o de integração pulado sem as variáveis).

```bash
git add packages/api/src/shared .env.example render.yaml
git commit -m "feat(api): Didit identity adapter behind the identity port"
```

### Task 22: A rotina diária confere e apaga as sessões

**Files:**
- Create: `packages/api/src/identidade/usecases/ConferirSessoesDeIdentidade.ts` e `ConferirSessoesDeIdentidade.test.ts`
- Modify: `packages/api/src/identidade/usecases/index.ts`, `identidade/registry.ts`
- Modify: `packages/api/src/rotina/usecases/RodarRotinaDiaria.ts` e o teste que confere a saída dela
  (`rg -n "anexosRecolhidos" packages/api/src/rotina --glob '*.test.ts'`)

**Interfaces:**
- Consumes: `SessaoDeIdentidadeRepository.findSemDecisaoAntesDe/findPendentesDeApagar`, `ProvaDeVidaProvider`,
  `AplicarDecisaoDaIdentidade`.
- Produces: `ConferirSessoesDeIdentidade.execute({ agora: Date }, ctx) → { decididas: number, apagadas: number, falhas: number }`;
  a saída da `RodarRotinaDiaria` ganha `identidadesDecididas` e `identidadesApagadas`.

- [ ] **Step 1: Escrever o teste** (Postgres; o Mock da Didit; `MockDocumentoStorage` por cima)

```ts
	it('sem a Didit configurada, não faz nada', async () => {
		didit.configurado = false
		expect(await conferir.execute({ agora: new Date() }, SISTEMA)).toEqual({ decididas: 0, apagadas: 0, falhas: 0 })
	})

	it('decide a sessão parada há mais de uma hora e apaga as decididas que ficaram na Didit (P12)', async () => {
		const parada = await sessaoAbertaHa(2 * 60) // minutos
		const recente = await sessaoAbertaHa(10)
		const pendente = await sessaoDecididaSemApagar()
		const r = await conferir.execute({ agora: new Date() }, SISTEMA)
		expect(r).toEqual({ decididas: 1, apagadas: 1, falhas: 0 })
		expect((await sessoes.findBySessaoDidit(parada))?.decidida).toBe(true)
		expect((await sessoes.findBySessaoDidit(recente))?.decidida).toBe(false)
		expect((await sessoes.findBySessaoDidit(pendente))?.pendenteDeApagar).toBe(false)
	})

	it('a exclusão que falha conta como falha e fica para amanhã', async () => {
		await sessaoDecididaSemApagar()
		didit.falharAoApagar = true
		expect((await conferir.execute({ agora: new Date() }, SISTEMA)).falhas).toBe(1)
	})
```

(`SISTEMA = { sistema: true as const }`; os auxiliares gravam a `SessaoDeIdentidade` direto pelo repositório, com
`criadaEm` no passado e o `sessaoDidit` aberto no Mock, para a decisão dele achar a sessão.)

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/identidade/usecases/ConferirSessoesDeIdentidade.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarDecisaoDaIdentidade } from './AplicarDecisaoDaIdentidade'

const HORA_MS = 60 * 60 * 1000
/** Por rodada: a rotina é diária e o volume é pequeno; o resto fica para amanhã. */
const POR_RODADA = 50

export const ConferirSessoesDeIdentidadeInputSchema = z.object({ agora: z.date() })
export const ConferirSessoesDeIdentidadeOutputSchema = z.object({
	decididas: z.number(),
	apagadas: z.number(),
	falhas: z.number(),
})

/**
 * O passo da identidade na rotina diária (task 29, frente 4; plano P12): a sessão sem decisão há mais de uma hora
 * (quem fechou o app, aviso que não chegou) é consultada e, se a Didit já decidiu, aplicada; a sessão decidida que
 * não saiu da Didit é apagada de novo. Cada item que falha vai ao log e não para os outros.
 */
@injectable()
export class ConferirSessoesDeIdentidade extends Handler<
	typeof ConferirSessoesDeIdentidadeInputSchema,
	typeof ConferirSessoesDeIdentidadeOutputSchema
> {
	readonly name = 'conferir_sessoes_de_identidade'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = ConferirSessoesDeIdentidadeInputSchema
	readonly outputSchema = ConferirSessoesDeIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly aplicar: AplicarDecisaoDaIdentidade,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const contagem = { decididas: 0, apagadas: 0, falhas: 0 }
		if (!this.provaDeVida.configurado) return contagem

		const paradas = await this.sessoes.findSemDecisaoAntesDe(new Date(input.agora.getTime() - HORA_MS), POR_RODADA)
		for (const s of paradas) {
			const r = await tryCatchAsync(async () => {
				const d = await this.provaDeVida.decisao(s.sessaoDidit)
				if (!d.final) return false
				const { final: _, ...decisao } = d
				await this.aplicar.execute({ sessaoDidit: s.sessaoDidit, decisao }, ctx)
				return true
			})
			if (r.error) {
				contagem.falhas += 1
				console.error(`[identidade] sessão ${s.id.value} sem decisão\n${erroParaOLog(r.error)}`)
			} else if (r.data) contagem.decididas += 1
		}

		for (const s of await this.sessoes.findPendentesDeApagar(POR_RODADA)) {
			const r = await tryCatchAsync(() => this.provaDeVida.apagarSessao(s.sessaoDidit))
			if (r.error) {
				contagem.falhas += 1
				console.error(`[identidade] sessão ${s.id.value} não saiu da Didit\n${erroParaOLog(r.error)}`)
				continue
			}
			await this.withTransaction(ctx, async tx => {
				const atual = await this.sessoes.findBySessaoDiditForUpdate(s.sessaoDidit, tx)
				if (!atual) return
				atual.marcarApagada(input.agora)
				await this.sessoes.save(atual, tx)
			})
			contagem.apagadas += 1
		}
		return contagem
	}
}
```

(A sessão que o `aplicar` decide nesta rodada já é apagada na Didit por ele, então não volta na segunda lista, lida
depois: por isso o teste espera `apagadas: 1`, só a `pendente`.)

Na `RodarRotinaDiaria`: injetar `private readonly conferirIdentidades: ConferirSessoesDeIdentidade` (com o
`biome-ignore`, importado de `@identidade/usecases`), acrescentar `identidadesDecididas: z.number()` e
`identidadesApagadas: z.number()` no `OutputSchema` e, antes do resumo:

```ts
		// a identidade do app (task 29, frente 4): o que o aviso da Didit não trouxe e o que não saiu de lá
		const identidade = await this.tentar(async () => {
			const r = await this.conferirIdentidades.execute({ agora }, ctx)
			identidades = r
		})
		if (identidade !== 'ok') contagem[identidade] += 1
```

com `let identidades = { decididas: 0, apagadas: 0, falhas: 0 }` declarado antes, `contagem.falhas +=
identidades.falhas`, e o retorno `{ ...contagem, identidadesDecididas: identidades.decididas, identidadesApagadas:
identidades.apagadas, resumos }`. O teste que confere a saída inteira da rotina ganha os dois campos com 0. O
`ROTINA_REGISTRY` e os testes da rotina passam a precisar do `IDENTIDADE_REGISTRY` (acrescentar onde o `TestBed` da
rotina monta os registries) e o `src/index.ts` já registra o módulo (Task 7).

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/identidade src/rotina`
Expected: PASS.

- [ ] **Step 5: Commit e PR**

```bash
git add packages/api/src/identidade packages/api/src/rotina
git commit -m "feat(api): the daily routine settles and deletes Didit sessions"
```

Bateria inteira da API com a trava, `tsc`, lint, `revisar-pr`, PR com "sem migration" e "nada liga sem as três
variáveis".

---
## PR E — `feat/task-29-f4-e-identidade-app`

Worktree `.worktrees/task-29-f4-e`, branch a partir da `origin/main` **com as PRs A e B mescladas**. Anda em paralelo
com a C e a D. Todos os comandos de `bun test`, `tsc`, régua e e2e são de dentro de `packages/app`.

### Task 23: A API da identidade no app e a faixa pelo estado

**Files:**
- Modify: `packages/app/src/api/{rotasDaApi,tipos,erros}.ts`, `packages/app/src/api/erros.test.ts`
- Modify: `packages/app/src/lib/telas.ts` e `telas.test.ts`
- Create: `packages/app/src/lib/faixa.ts` e `faixa.test.ts`
- Modify: `packages/app/src/telas/Explorar.tsx`, `Explorar.stories.tsx`, `packages/app/src/rotas/explorar.tsx`

**Interfaces:**
- Produces:
  - `api.abrirSessaoDeIdentidade(): Promise<{ url: string; provedor: 'DIDIT' | 'MOCK' }>`;
  - `api.consultarSessaoDeIdentidade(): Promise<{ situacao: SituacaoDaIdentidade }>`;
  - `SituacaoDaIdentidade = 'AGUARDANDO' | 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO' | 'DOCUMENTO_NAO_CONFIRMADO' | 'EXPIRADA'`;
  - `Jornada` ganha `comprovanteEnviado?: boolean` e `devolvidos?: { tipo: string; motivo: string | null }[]`
    (opcionais: a PR C pode não ter chegado à produção);
  - `type Faixa = 'IDENTIDADE_EM_BREVE' | 'EM_ANALISE' | 'RECUSADA'`, `faixaDoExplorar(j: Pick<Jornada, 'estado' | 'telaAtual'>): Faixa | null`,
    `TEXTO_DA_FAIXA: Record<Faixa, string>`;
  - `Explorar` troca `avisoDeIdentidade: boolean` por `faixa: Faixa | null` e `aoVerDetalheDaFaixa?: () => void`.

- [ ] **Step 1: Escrever os testes**

`faixa.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { faixaDoExplorar, TEXTO_DA_FAIXA } from './faixa'

describe('a faixa do explorar vem do estado (task 85, frente 4)', () => {
	it('sem a Didit, quem espera a identidade vê "Em breve"', () => {
		for (const estado of [EstadoJornada.PODE_CONTINUAR, EstadoJornada.DOCUMENTO_ENVIADO, EstadoJornada.FACE_FALHOU])
			expect(faixaDoExplorar({ estado, telaAtual: TelaId.EXPLORAR })).toBe('IDENTIDADE_EM_BREVE')
	})

	it('com a Didit, a mesma jornada vai para a 04A e o explorar aberto à mão não mostra a faixa', () => {
		expect(faixaDoExplorar({ estado: EstadoJornada.PODE_CONTINUAR, telaAtual: TelaId.IDENTIDADE_INTRO })).toBeNull()
	})

	it('em análise e recusada têm a faixa delas', () => {
		expect(faixaDoExplorar({ estado: EstadoJornada.EM_ANALISE, telaAtual: TelaId.EXPLORAR })).toBe('EM_ANALISE')
		expect(faixaDoExplorar({ estado: EstadoJornada.RECUSADA, telaAtual: TelaId.EXPLORAR })).toBe('RECUSADA')
	})

	it('conta criada e bloqueio não mostram faixa', () => {
		expect(faixaDoExplorar({ estado: EstadoJornada.CONTA_CRIADA, telaAtual: TelaId.EXPLORAR })).toBeNull()
		expect(faixaDoExplorar({ estado: EstadoJornada.BLOQUEADO_CORRETOR, telaAtual: TelaId.EXPLORAR })).toBeNull()
	})

	it('os textos são os da spec', () => {
		expect(TEXTO_DA_FAIXA.EM_ANALISE).toBe('Estamos analisando seus documentos. A gente avisa por e-mail quando sair.')
		expect(TEXTO_DA_FAIXA.RECUSADA).toBe(
			'Por enquanto não conseguimos concluir a sua pré-aprovação. Sua corretora vai falar com você.',
		)
	})
})
```

Em `telas.test.ts`, o teste "identidade e pré-aprovação ficam no explorar com o aviso" sai, e entram:

```ts
	it('a identidade tem rota própria (frente 4)', () => {
		expect(rotaDaTela(TelaId.IDENTIDADE_INTRO)).toBe('/identidade')
		expect(rotaDaTela(TelaId.FACE_PREPARANDO)).toBe('/identidade')
		expect(rotaDaTela(TelaId.FACE_NAO_DEU_CERTO)).toBe('/identidade/nao-confirmada')
	})
```

(o `import` de `pedeAvisoDeIdentidade` sai do teste.) Em `erros.test.ts`, os códigos novos entram na lista que o teste
percorre (o teste já cobre `CODIGOS_CONHECIDOS`).

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun test src/lib src/api`
Expected: FAIL — `./faixa` não existe e a 04A ainda cai no explorar.

- [ ] **Step 3: Implementar**

`src/lib/faixa.ts`:

```ts
import { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'

export type Faixa = 'IDENTIDADE_EM_BREVE' | 'EM_ANALISE' | 'RECUSADA'

export const TEXTO_DA_FAIXA: Record<Faixa, string> = {
	IDENTIDADE_EM_BREVE: 'Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis.',
	EM_ANALISE: 'Estamos analisando seus documentos. A gente avisa por e-mail quando sair.',
	RECUSADA: 'Por enquanto não conseguimos concluir a sua pré-aprovação. Sua corretora vai falar com você.',
}

const ESPERAM_IDENTIDADE = new Set<string>([
	EstadoJornada.PODE_CONTINUAR,
	EstadoJornada.DOCUMENTO_ENVIADO,
	EstadoJornada.FACE_FALHOU,
])

/**
 * A faixa do explorar sai do `estado` do `GET /jornada` (task 85; frente 4). "Em breve" é a identidade sem a Didit:
 * a API manda o explorar no lugar da 04A, então a faixa só aparece quando a tela é o explorar.
 */
export function faixaDoExplorar(j: { estado: string; telaAtual: string }): Faixa | null {
	if (ESPERAM_IDENTIDADE.has(j.estado)) return j.telaAtual === TelaId.EXPLORAR ? 'IDENTIDADE_EM_BREVE' : null
	if (j.estado === EstadoJornada.EM_ANALISE) return 'EM_ANALISE'
	if (j.estado === EstadoJornada.RECUSADA) return 'RECUSADA'
	return null
}
```

`src/lib/telas.ts`: o `FORA_DO_APP_POR_ENQUANTO` e o `pedeAvisoDeIdentidade` saem; o mapa fica:

```ts
/**
 * O app nunca deduz a próxima tela: ela vem do `GET /jornada` (frente 3, decisão 5). A identidade tem rota própria
 * desde a frente 4; a pré-aprovação e a conta entram na PR F (até lá, o explorar).
 */
export const ROTA_DA_TELA: Record<TelaId, string> = {
	[TelaId.ANALISANDO]: '/analisando',
	[TelaId.RESULTADO_PRECISA_AVALIAR]: '/explorar',
	[TelaId.EXPLORAR]: '/explorar',
	[TelaId.IDENTIDADE_INTRO]: '/identidade',
	// a captura é da Didit: a jornada parada no documento recomeça na 04A
	[TelaId.FACE_PREPARANDO]: '/identidade',
	[TelaId.FACE_NAO_DEU_CERTO]: '/identidade/nao-confirmada',
	[TelaId.IDENTIDADE_CONFIRMADA]: '/explorar',
	[TelaId.PREAPROVACAO_INTRO]: '/explorar',
	[TelaId.DOCUMENTOS_CLT]: '/explorar',
	[TelaId.PREAPROVACAO_EM_ANALISE]: '/explorar',
	[TelaId.PREAPROVACAO_APROVADA]: '/explorar',
	[TelaId.PREAPROVACAO_PENDENTE]: '/explorar',
	[TelaId.PREAPROVACAO_RECUSADA]: '/explorar',
	[TelaId.CONTA_LIBERADA]: '/explorar',
}
```

`src/api/tipos.ts`:

```ts
/** `SITUACOES_DA_IDENTIDADE` (`identidade/entities/SessaoDeIdentidade.ts`), de `GET /identidade/sessao`. */
export type SituacaoDaIdentidade =
	| 'AGUARDANDO'
	| 'CONFIRMADO'
	| 'ROSTO_NAO_CONFIRMADO'
	| 'DOCUMENTO_NAO_CONFIRMADO'
	| 'EXPIRADA'

/** `AbrirSessaoDeIdentidadeOutputSchema` (`identidade/usecases/AbrirSessaoDeIdentidade.ts`). */
export type SessaoDeIdentidade = { url: string; provedor: 'DIDIT' | 'MOCK' }
```

e, no `Jornada`, os dois campos opcionais com o comentário "da frente 4 (`ObterJornadaOutputSchema`); opcionais até a
API com a PR C estar no ar".

`src/api/rotasDaApi.ts`, dentro do objeto:

```ts
		abrirSessaoDeIdentidade: () =>
			c.pedir<SessaoDeIdentidade>('/identidade/sessao', post({ consentimento: { versao: TERMOS_VIGENTES } })),
		consultarSessaoDeIdentidade: () => c.pedir<{ situacao: SituacaoDaIdentidade }>('/identidade/sessao'),
```

`src/api/erros.ts`, no `MENSAGENS`:

```ts
	PROVA_DE_VIDA_EM_EXCESSO: 'Você já tentou muitas vezes hoje. Fale com a DW para continuar.',
	PROVA_DE_VIDA_INDISPONIVEL: 'Não foi possível abrir a verificação agora. Tente de novo em alguns minutos.',
	PROVA_DE_VIDA_NAO_CONFIGURADA: 'Em breve você confirma sua identidade por aqui.',
	SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA: 'Comece a verificação de novo.',
	TRANSICAO_INVALIDA: 'Essa etapa já mudou. Atualize para continuar.',
```

`Explorar.tsx`: a prop `avisoDeIdentidade` vira `faixa: Faixa | null` e `aoVerDetalheDaFaixa?: () => void`; o bloco
da faixa passa a ser:

```tsx
			{faixa && (
				<div className="px-6 pt-3.5">
					<Aviso icone={faixa === 'IDENTIDADE_EM_BREVE' ? ShieldCheck : Info}>
						{TEXTO_DA_FAIXA[faixa]}
						{faixa === 'RECUSADA' && aoVerDetalheDaFaixa && (
							<>
								{' '}
								<button type="button" onClick={aoVerDetalheDaFaixa} className="underline">
									Ver detalhes
								</button>
							</>
						)}
					</Aviso>
				</div>
			)}
```

(a constante `AVISO_DE_IDENTIDADE` sai do arquivo; quem a importava — stories e testes — passa a usar
`TEXTO_DA_FAIXA.IDENTIDADE_EM_BREVE`). Nas stories do 13, a variante `b5q7L` passa `faixa: 'IDENTIDADE_EM_BREVE'`, e
entram as variantes `EM_ANALISE` e `RECUSADA` com os ids da Task 1. Na `RotaDoExplorar`,
`avisoDeIdentidade={…}` vira `faixa={jornada.data ? faixaDoExplorar(jornada.data) : null}`.

- [ ] **Step 4: Rodar**

Run: `bun test src` e `bun run tsc`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/app/src
git commit -m "feat(app): identity API calls and the explore banner from the journey state"
```

### Task 24: A verificação da Didit, a espera, a câmera no Android e a CSP

**Files:**
- Modify: `packages/app/package.json` (dependência `@didit-protocol/sdk-web` `0.4.0`, exata)
- Create: `packages/app/src/identidade/{verificacao,espera}.ts` e `espera.test.ts`
- Modify: `packages/app/src/contexto.ts`
- Modify: `packages/app/capacitor.config.ts`, `packages/app/android/app/src/main/AndroidManifest.xml`,
  `packages/app/android/app/src/main/java/br/com/dwimoveisjp/app/MainActivity.java`
- Modify: `packages/app/vercel.json`

**Interfaces:**
- Produces:
  - `type FimDaVerificacao = 'concluida' | 'cancelada' | 'falhou'`;
  - `verificarPeloProvedor(provedor: 'DIDIT' | 'MOCK', url: string): Promise<FimDaVerificacao>`;
  - `Contexto.verificar?: (provedor, url) => Promise<FimDaVerificacao>` (padrão `verificarPeloProvedor`);
  - `esperarDecisao(consultar: () => Promise<SituacaoDaIdentidade>, opcoes?: { intervaloMs?: number; limiteMs?: number; dormir?: (ms: number) => Promise<void>; agora?: () => number }): Promise<SituacaoDaIdentidade | 'DEMOROU'>`;
  - `INTERVALO_DA_ESPERA_MS = 3000`, `LIMITE_DA_ESPERA_MS = 120000`.

- [ ] **Step 1: Escrever o teste da espera**

```ts
import { describe, expect, it } from 'bun:test'
import { ErroDaApi, ErroDeRede } from '../api/erros'
import type { SituacaoDaIdentidade } from '../api/tipos'
import { esperarDecisao } from './espera'

const relogio = () => {
	let t = 0
	return { agora: () => t, dormir: async (ms: number) => void (t += ms) }
}
const em = (...respostas: (SituacaoDaIdentidade | Error)[]) => {
	let i = 0
	return async () => {
		const r = respostas[Math.min(i++, respostas.length - 1)]
		if (r instanceof Error) throw r
		return r as SituacaoDaIdentidade
	}
}

describe('a espera da decisão (04E)', () => {
	it('pergunta até a decisão chegar', async () => {
		expect(await esperarDecisao(em('AGUARDANDO', 'AGUARDANDO', 'CONFIRMADO'), relogio())).toBe('CONFIRMADO')
	})

	it('desiste em 2 minutos: DEMOROU', async () => {
		expect(await esperarDecisao(em('AGUARDANDO'), relogio())).toBe('DEMOROU')
	})

	it('a rede que cai no meio não interrompe a espera', async () => {
		expect(await esperarDecisao(em(new ErroDeRede(), 'ROSTO_NAO_CONFIRMADO'), relogio())).toBe('ROSTO_NAO_CONFIRMADO')
	})

	it('erro da API sobe (a sessão que acabou vai para a abertura)', async () => {
		const erro = await esperarDecisao(em(new ErroDaApi(401, 'SESSAO_INVALIDA')), relogio()).catch(e => e)
		expect(erro).toBeInstanceOf(ErroDaApi)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun test src/identidade`
Expected: FAIL — `./espera` não existe.

- [ ] **Step 3: Implementar**

`src/identidade/espera.ts`:

```ts
import { ErroDeRede } from '../api/erros'
import type { SituacaoDaIdentidade } from '../api/tipos'

/** A 04E pergunta a cada 3 s (spec); a API vai à Didit no máximo a cada 5 s por sessão. */
export const INTERVALO_DA_ESPERA_MS = 3000
/** Depois de 2 minutos, a espera vira "a gente avisa por e-mail" e o cliente vê os imóveis. */
export const LIMITE_DA_ESPERA_MS = 120_000

const dormirDeVerdade = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))

export async function esperarDecisao(
	consultar: () => Promise<SituacaoDaIdentidade>,
	{
		intervaloMs = INTERVALO_DA_ESPERA_MS,
		limiteMs = LIMITE_DA_ESPERA_MS,
		dormir = dormirDeVerdade,
		agora = Date.now,
	}: { intervaloMs?: number; limiteMs?: number; dormir?: (ms: number) => Promise<void>; agora?: () => number } = {},
): Promise<SituacaoDaIdentidade | 'DEMOROU'> {
	const inicio = agora()
	for (;;) {
		try {
			const situacao = await consultar()
			if (situacao !== 'AGUARDANDO') return situacao
		} catch (erro) {
			// sem rede, a espera continua; erro da API (sessão que acabou) sobe para a rota
			if (!(erro instanceof ErroDeRede)) throw erro
		}
		if (agora() - inicio >= limiteMs) return 'DEMOROU'
		await dormir(intervaloMs)
	}
}
```

`src/identidade/verificacao.ts`:

```ts
export type FimDaVerificacao = 'concluida' | 'cancelada' | 'falhou'

/**
 * Abre a verificação da Didit (task 29, frente 4): o SDK web em modal, no navegador e no APK (o WebView do
 * Capacitor). O resultado do cliente nunca decide nada (a Didit diz isso na doc): ele só leva à tela de espera, e a
 * decisão vem da API. O SDK é carregado só aqui, para não pesar a abertura do app.
 *
 * Com o Mock da API (`provedor: 'MOCK'`, dev e e2e), não há tela da Didit: a verificação "termina" na hora, e o
 * cenário do Mock decide.
 */
export async function verificarPeloProvedor(provedor: 'DIDIT' | 'MOCK', url: string): Promise<FimDaVerificacao> {
	if (provedor === 'MOCK') return 'concluida'
	const { DiditSdk } = await import('@didit-protocol/sdk-web')
	return new Promise<FimDaVerificacao>(resolver => {
		DiditSdk.shared.onComplete = resultado => {
			resolver(resultado.type === 'completed' ? 'concluida' : resultado.type === 'cancelled' ? 'cancelada' : 'falhou')
		}
		DiditSdk.shared.startVerification({
			url,
			configuration: { closeModalOnComplete: true, showExitConfirmation: true },
		})
	})
}
```

`src/contexto.ts`: `export type Contexto = { queryClient: QueryClient; sessao: Sessao; api: Api; verificar?: typeof
verificarPeloProvedor }` (opcional: os testes da frente 3 montam o contexto sem ele). A rota usa
`contexto.verificar ?? verificarPeloProvedor`.

`package.json`: `"@didit-protocol/sdk-web": "0.4.0"` em `dependencies`, e `bun install` da raiz.

Android, pelo que a doc da Didit pede para o WebView (spec, "O app"):
- `AndroidManifest.xml`, ao lado do `INTERNET`: `<uses-permission android:name="android.permission.CAMERA" />`;
- `capacitor.config.ts`:

```ts
const config: CapacitorConfig = {
	appId: 'br.com.dwimoveisjp.app',
	appName: 'DW Imóveis JP',
	webDir: 'dist',
	android: {
		allowMixedContent: false,
		/**
		 * A Didit pede um user agent móvel genérico no WebView (docs.didit.me, WebView em iOS e Android): com a marca
		 * de WebView, a verificação não roda. Task 29, frente 4.
		 */
		overrideUserAgent:
			'Mozilla/5.0 (Linux; Android 10; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
	},
}
```

- `MainActivity.java`:

```java
package br.com.dwimoveisjp.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // a câmera da verificação da Didit abre sem toque (task 29, frente 4)
        getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
    }
}
```

A permissão em tempo de execução é do `BridgeWebChromeClient` do Capacitor, que pede a `CAMERA` declarada quando a
página pede a câmera.

`vercel.json`, na CSP: acrescentar `frame-src https://verify.didit.me;` (o modal da Didit é um iframe) e, no
`connect-src`, `https://verification.didit.me`. Conferir no navegador (Step 4) se o SDK pede outra origem e, se pedir,
acrescentar só ela, com uma linha na PR.

- [ ] **Step 4: Rodar e conferir no navegador**

Run: `bun test src` e `bun run tsc`
Expected: PASS.

Com a API local e uma chave de teste da Didit (se o Gabriel passar): `bun run dev`, abrir a 04A num navegador de
celular emulado, e conferir no console que a CSP não bloqueia nada. Sem chave, registrar na PR que a conferência da
CSP fica para a Task 26 (APK) e para o teste de produção do Gabriel.

- [ ] **Step 5: Commit**

```bash
git add packages/app bun.lock
git commit -m "feat(app): Didit web verification, decision wait, Android camera and CSP"
```

### Task 25: As telas e as rotas da identidade

**Files:**
- Create: `packages/app/src/telas/{Identidade,EsperaDaIdentidade,IdentidadeConfirmada,IdentidadeNaoConfirmada}.tsx`
  e uma `.stories.tsx` para cada
- Create: `packages/app/src/rotas/identidade.tsx`
- Modify: `packages/app/src/rotas/arvore.tsx` (as rotas novas), `packages/app/src/rotas/montadas.test.tsx`

**Interfaces:**
- Consumes: Tasks 23 e 24; `WHATSAPP_DA_DW` (`src/lib/contato.ts`), `useAcaoUnica`, `Tela`, `Botao`, `BotaoLink`,
  `LinhaDeErro`.
- Produces: rotas `/identidade`, `/identidade/espera`, `/identidade/nao-confirmada?motivo=rosto|documento|esgotado`.

- [ ] **Step 1: Escrever o teste da rota montada** (em `montadas.test.tsx`, que é o único arquivo que monta rotas no
  DOM)

Primeiro, um auxiliar de montagem genérico (a F2 reusa), ao lado do `montarNoCodigo`:

```tsx
/** Monta o app numa rota, com sessão, a API de mentira e o que mais o contexto precisar (frente 4). */
async function montar(api: Api, caminho: string, extra: Partial<Contexto> = {}) {
	const queryClient = new QueryClient()
	const router = criarRouterDoApp(
		{ queryClient, sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r' })), api, ...extra },
		{ history: createMemoryHistory({ initialEntries: [caminho] }) },
	)
	const { createRoot } = await import('react-dom/client')
	const raiz = document.createElement('div')
	document.body.appendChild(raiz)
	const root = createRoot(raiz)
	root.render(
		<StrictMode>
			<QueryClientProvider client={queryClient}>
				<RouterProvider router={router} />
			</QueryClientProvider>
		</StrictMode>,
	)
	const desmontar = async () => {
		root.unmount()
		raiz.remove()
		await new Promise(r => setTimeout(r, 20))
	}
	return { router, desmontar }
}

const botaoPorNome = (rotulo: string) =>
	[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === rotulo) as HTMLButtonElement | undefined
const caixaPorNome = (nome: RegExp) =>
	[...document.querySelectorAll('input[type="checkbox"]')].find(c => nome.test(c.getAttribute('aria-label') ?? '')) as
		| HTMLInputElement
		| undefined
```

(importar `type Contexto` de `'../contexto'` e `ErroDaApi` de `'../api/erros'`.) E os testes:

```tsx
describe('identidade (frente 4)', () => {
	let desmontar: (() => Promise<void>) | undefined
	afterEach(async () => {
		await desmontar?.()
		desmontar = undefined
	})

	async function montarNaIdentidade(fim: 'concluida' | 'cancelada', trocar: Partial<Api> = {}) {
		const pedidos = { abrir: 0 }
		const api = {
			obterJornada: async () => ({ estado: 'PODE_CONTINUAR', telaAtual: '04A-identidade-por-que-confirmar' }),
			abrirSessaoDeIdentidade: async () => {
				pedidos.abrir++
				return { url: 'mock:s', provedor: 'MOCK' }
			},
			consultarSessaoDeIdentidade: async () => ({ situacao: 'CONFIRMADO' }),
			...trocar,
		} as unknown as Api
		const montado = await montar(api, '/identidade', { verificar: async () => fim })
		desmontar = montado.desmontar
		return { router: montado.router, pedidos }
	}

	it('sem o aceite, "Começar" não abre a verificação', async () => {
		const { pedidos } = await montarNaIdentidade('concluida')
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
		await new Promise(r => setTimeout(r, 50))
		expect(pedidos.abrir).toBe(0)
	})

	it('fechou o modal da Didit: fica na 04A, sem erro, e pode abrir de novo (Review Focus 4)', async () => {
		const { router, pedidos } = await montarNaIdentidade('cancelada')
		;(await esperarAte(() => caixaPorNome(/Autorizo a DW e a Didit/))).click()
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
		await esperarAte(() => pedidos.abrir === 1)
		expect(router.state.location.pathname).toBe('/identidade')
		expect(document.querySelector('[role="alert"]')).toBeNull()
		botaoPorNome('Começar')?.click()
		await esperarAte(() => pedidos.abrir === 2)
	})

	it('termos de outra versão na 04A: pede para atualizar o app, sem laço (P17)', async () => {
		const { pedidos } = await montarNaIdentidade('concluida', {
			abrirSessaoDeIdentidade: async () => {
				throw new ErroDaApi(422, 'TERMOS_DESATUALIZADOS')
			},
		})
		;(await esperarAte(() => caixaPorNome(/Autorizo a DW e a Didit/))).click()
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
		await esperarAte(() => document.body.textContent?.includes('Atualize o aplicativo para continuar'))
		expect(pedidos.abrir).toBe(0)
	})

	it('concluiu: vai para a espera, e a decisão confirmada mostra a 04G', async () => {
		const { router } = await montarNaIdentidade('concluida')
		;(await esperarAte(() => caixaPorNome(/Autorizo a DW e a Didit/))).click()
		;(await esperarAte(() => botaoPorNome('Começar'))).click()
		await esperarAte(() => router.state.location.pathname === '/identidade/espera')
		await esperarAte(() => document.body.textContent?.includes('Identidade confirmada!'))
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun test src/rotas/montadas.test.tsx`
Expected: FAIL — a rota `/identidade` não existe (cai no "Página não encontrada").

- [ ] **Step 3: As telas**

Medidas, cores e espaços saem do pen (Task 1), pela régua: o que segue é a estrutura e os textos. Ícones do
`lucide-react` que o pen usar.

`src/telas/Identidade.tsx` (04A, `qiImT` e a variante marcada):

```tsx
import { Botao } from '../ui/Botao'
import { LinhaDeErro } from '../ui/LinhaDeErro'
import { Apoio, Tela, Titulo } from '../ui/Tela'

export const ACEITE_DO_ROSTO =
	'Autorizo a DW e a Didit a usar a foto do meu documento e do meu rosto só para confirmar que sou eu.'

type Props = {
	aceito: boolean
	aoAceitar: (aceito: boolean) => void
	aoComecar: () => void
	ocupado?: boolean
	erro?: string
}

/** 04A · Identidade — por que confirmar (`qiImT`), com o aceite do rosto da frente 4 (R6). */
export function Identidade({ aceito, aoAceitar, aoComecar, ocupado = false, erro }: Props) {
	return (
		<Tela
			acoes={
				<>
					{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
					<Botao variante={aceito ? 'primario' : 'bloqueado'} ocupado={ocupado} onClick={aoComecar}>
						Começar
					</Botao>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-17.5">
				<Titulo>Agora vamos confirmar que é você</Titulo>
				<Apoio>
					São dois passos simples: uma foto do seu documento e uma foto do seu rosto. A verificação abre numa tela da
					Didit, a empresa que confere documento e rosto para a DW.
				</Apoio>
				<label className="flex items-start gap-3 pt-2">
					<input
						type="checkbox"
						checked={aceito}
						onChange={e => aoAceitar(e.target.checked)}
						aria-label={ACEITE_DO_ROSTO}
						className="mt-1 size-5 shrink-0 accent-navy"
					/>
					<span className="text-corpo text-ink-soft">{ACEITE_DO_ROSTO}</span>
				</label>
			</div>
		</Tela>
	)
}
```

`src/telas/EsperaDaIdentidade.tsx` (04E `xfsxh` e a variante "demorou"):

```tsx
import { Botao } from '../ui/Botao'
import { Apoio, Tela, Titulo } from '../ui/Tela'

/** 04E · Espera da identidade (`xfsxh`): a decisão da Didit chegando. "Demorou" é a variante dos 2 minutos. */
export function EsperaDaIdentidade({ demorou = false, aoVerImoveis }: { demorou?: boolean; aoVerImoveis: () => void }) {
	return (
		<Tela acoes={demorou ? <Botao onClick={aoVerImoveis}>Ver os imóveis</Botao> : undefined}>
			<div className="flex flex-col items-center gap-4 px-6 pt-17.5 text-center" aria-live="polite">
				<div aria-hidden="true" className="size-30 animate-spin rounded-full border-4 border-border border-t-navy" />
				<Titulo>{demorou ? 'Ainda estamos confirmando' : 'Estamos confirmando sua identidade'}</Titulo>
				<Apoio>
					{demorou
						? 'A gente avisa por e-mail quando sair. Enquanto isso, veja os imóveis.'
						: 'Leva poucos segundos. Não feche o aplicativo.'}
				</Apoio>
			</div>
		</Tela>
	)
}
```

`src/telas/IdentidadeConfirmada.tsx` (04G `w6KKiH`): título "Identidade confirmada!", apoio "Tudo certo com o seu
documento e com a sua foto. Agora falta só a pré-aprovação.", botão "Continuar" (`aoContinuar`).

`src/telas/IdentidadeNaoConfirmada.tsx` (04H `kiKGu` e as duas variantes):

```tsx
import { Botao, BotaoLink } from '../ui/Botao'
import { Apoio, Tela, Titulo } from '../ui/Tela'

export type MotivoDaRecusa = 'rosto' | 'documento' | 'esgotado'

const TEXTOS: Record<MotivoDaRecusa, { titulo: string; apoio: string }> = {
	rosto: {
		titulo: 'Não conseguimos confirmar seu rosto',
		apoio: 'Costuma ser a luz. Tente num lugar claro, sem óculos escuros nem boné.',
	},
	documento: {
		titulo: 'Não conseguimos ler seu documento',
		apoio: 'Use o RG ou a CNH, com a foto à vista e sem reflexo.',
	},
	esgotado: {
		titulo: 'Você já tentou muitas vezes hoje',
		apoio: 'Fale com a DW pelo WhatsApp para continuar.',
	},
}

type Props = { motivo: MotivoDaRecusa; urlDoWhatsapp: string; aoTentarDeNovo: () => void }

/** 04H · Não confirmado (`kiKGu`): rosto, documento ou tentativas esgotadas (plano P14: o WhatsApp é o da DW). */
export function IdentidadeNaoConfirmada({ motivo, urlDoWhatsapp, aoTentarDeNovo }: Props) {
	const { titulo, apoio } = TEXTOS[motivo]
	return (
		<Tela
			acoes={
				<>
					{motivo !== 'esgotado' && <Botao onClick={aoTentarDeNovo}>Tentar de novo</Botao>}
					<BotaoLink
						href={urlDoWhatsapp}
						target="_blank"
						rel="noopener noreferrer"
						variante={motivo === 'esgotado' ? 'primario' : 'secundario'}
					>
						Falar com a DW
					</BotaoLink>
				</>
			}
		>
			<div className="flex flex-col gap-4 px-6 pt-17.5">
				<Titulo>{titulo}</Titulo>
				<Apoio>{apoio}</Apoio>
			</div>
		</Tela>
	)
}
```

Uma story por tela e variante, com `parameters: { fidelity: { pen: … } }` e o id da tabela "tela → id" da PR A, no molde da
`ResultadoPodeContinuar.stories.tsx` (título `Identidade/<tela>`).

- [ ] **Step 4: As rotas**

`src/rotas/identidade.tsx`:

```tsx
import { useNavigate, useRouter, useSearch } from '@tanstack/react-router'
import { type JSX, useEffect, useRef, useState } from 'react'
import { ErroDaApi } from '../api/erros'
import { mensagemDoErro } from '../api/erros'
import type { SituacaoDaIdentidade } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { esperarDecisao } from '../identidade/espera'
import { verificarPeloProvedor } from '../identidade/verificacao'
import { useAcaoUnica } from '../lib/acaoUnica'
import { WHATSAPP_DA_DW } from '../lib/contato'
import { EsperaDaIdentidade } from '../telas/EsperaDaIdentidade'
import { Identidade } from '../telas/Identidade'
import { IdentidadeConfirmada } from '../telas/IdentidadeConfirmada'
import { IdentidadeNaoConfirmada, type MotivoDaRecusa } from '../telas/IdentidadeNaoConfirmada'

const useContexto = (): Contexto => useRouter().options.context as Contexto

const MOTIVO: Partial<Record<SituacaoDaIdentidade, MotivoDaRecusa>> = {
	ROSTO_NAO_CONFIRMADO: 'rosto',
	DOCUMENTO_NAO_CONFIRMADO: 'documento',
}

/** 04A: o aceite do rosto, a sessão na API e a verificação da Didit. Fechar o modal deixa na 04A, sem erro. */
export function RotaDaIdentidade(): JSX.Element {
	const contexto = useContexto()
	const navegar = useNavigate()
	const [aceito, setAceito] = useState(false)
	const [erro, setErro] = useState<string>()
	const verificar = contexto.verificar ?? verificarPeloProvedor
	const comecar = useAcaoUnica(async () => {
		setErro(undefined)
		try {
			const { url, provedor } = await contexto.api.abrirSessaoDeIdentidade()
			const fim = await verificar(provedor, url)
			if (fim === 'concluida') await navegar({ to: '/identidade/espera', replace: true })
			else if (fim === 'falhou') setErro('A verificação não abriu. Tente de novo.')
		} catch (e) {
			if (e instanceof ErroDaApi && e.codigo === 'PROVA_DE_VIDA_EM_EXCESSO')
				return void navegar({ to: '/identidade/nao-confirmada', search: { motivo: 'esgotado' }, replace: true })
			if (e instanceof ErroDaApi && e.codigo === 'SESSAO_INVALIDA') throw e
			// o app instalado com a versão de termos de antes (plano P17): só a atualização resolve
			if (e instanceof ErroDaApi && e.codigo === 'TERMOS_DESATUALIZADOS')
				return setErro('Os termos mudaram. Atualize o aplicativo para continuar.')
			setErro(mensagemDoErro(e))
		}
	})
	return (
		<Identidade
			aceito={aceito}
			aoAceitar={setAceito}
			aoComecar={() => {
				if (!aceito) return setErro('Marque a autorização para começar.')
				void comecar.executar()
			}}
			ocupado={comecar.ocupado}
			erro={erro}
		/>
	)
}

/** 04E: pergunta à API até a decisão. Confirmada, a 04G é reação local (CLAUDE.md, estados de passagem). */
export function RotaDaEspera(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const [estado, setEstado] = useState<'esperando' | 'confirmada' | 'demorou'>('esperando')
	const [falha, setFalha] = useState<unknown>(null)
	const pediu = useRef(false)
	useEffect(() => {
		if (pediu.current) return
		pediu.current = true
		esperarDecisao(async () => (await api.consultarSessaoDeIdentidade()).situacao)
			.then(situacao => {
				void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
				if (situacao === 'CONFIRMADO') return setEstado('confirmada')
				if (situacao === 'DEMOROU') return setEstado('demorou')
				const motivo = MOTIVO[situacao]
				if (motivo) return void navegar({ to: '/identidade/nao-confirmada', search: { motivo }, replace: true })
				void navegar({ to: '/identidade', replace: true }) // EXPIRADA: começa de novo
			})
			.catch(setFalha)
	}, [api, navegar, queryClient])
	if (falha) throw falha
	if (estado === 'confirmada') return <IdentidadeConfirmada aoContinuar={() => void navegar({ to: '/', replace: true })} />
	return <EsperaDaIdentidade demorou={estado === 'demorou'} aoVerImoveis={() => void navegar({ to: '/explorar', replace: true })} />
}

/** 04H, pelo motivo da URL; a jornada em `FACE_FALHOU` chega sem motivo e vê o do rosto. */
export function RotaDaIdentidadeNaoConfirmada(): JSX.Element {
	const navegar = useNavigate()
	const { motivo } = useSearch({ strict: false }) as { motivo?: MotivoDaRecusa }
	return (
		<IdentidadeNaoConfirmada
			motivo={motivo ?? 'rosto'}
			urlDoWhatsapp={WHATSAPP_DA_DW}
			aoTentarDeNovo={() => void navegar({ to: '/identidade', replace: true })}
		/>
	)
}
```

Em `arvore.tsx`: `import { RotaDaEspera, RotaDaIdentidade, RotaDaIdentidadeNaoConfirmada } from './identidade'` e, no
objeto `rotas`:

```tsx
	identidade: protegida('/identidade', RotaDaIdentidade),
	esperaDaIdentidade: protegida('/identidade/espera', RotaDaEspera),
	identidadeNaoConfirmada: createRoute({
		getParentRoute: () => raiz,
		path: '/identidade/nao-confirmada',
		beforeLoad: exigirSessao,
		validateSearch: (s: Record<string, unknown>): { motivo?: 'rosto' | 'documento' | 'esgotado' } =>
			s.motivo === 'rosto' || s.motivo === 'documento' || s.motivo === 'esgotado' ? { motivo: s.motivo } : {},
		component: RotaDaIdentidadeNaoConfirmada,
	}),
```

- [ ] **Step 5: Rodar, medir e commit**

Run: `bun test src`, `bun run tsc` e `bun fidelity --group app-identidade` (com o Storybook buildado pelo próprio
comando)
Expected: PASS e a régua com código 0. Divergência se resolve com token; valor fora da escala no pen é achado contra o
pen (escrever na PR).

```bash
git add packages/app/src
git commit -m "feat(app): identity screens and routes on the fidelity gauge"
```

### Task 26: e2e da identidade contra a API com o Mock, e o APK

**Files:**
- Modify: `packages/api/scripts/api-percurso.ts` (Mock opcional e o leitor)
- Modify: `packages/api/scripts/app-e2e/dados.ts`
- Modify: `packages/app/playwright.config.ts`, `packages/app/e2e/apoio.ts`
- Create: `packages/app/e2e/identidade.spec.ts`
- Modify: `packages/app/README.md` (o APK com a câmera)

**Interfaces:**
- Produces:
  - `api-percurso.ts` com `PROVA_DE_VIDA_MOCK=1`: o `MockProvaDeVidaProvider` no lugar da porta, nascido com
    `configurado = false`; o leitor ganha `POST /prova-de-vida?configurado=true|false&cenario=<CENARIO>` e
    `GET /cliente?cpf=<cpf>` → `{ id: string | null }`;
  - `apoio.ts`: `ligarProvaDeVida(cenario = 'APROVADA')`, `desligarProvaDeVida()`,
    `entrarComClienteNovoPeloLink(page, { cpf, email })` (abertura com `?c=APPE2E`, aceite, CPF, e-mail, código,
    análise, "Ver apartamentos"), `idDoCliente(cpf)`;
  - `dados.ts`: `IDENTIDADE = { aprovada, recusada, recarregar }` e `PRE_APROVACAO = { conta, devolvido }`, cada um
    `{ cpf, email }`.

- [ ] **Step 1: O Mock e o leitor no `api-percurso.ts`**

Depois do registro do `MockEmailProvider`:

```ts
/**
 * Só para o e2e do app (task 29, frente 4, plano P1), e só com `PROVA_DE_VIDA_MOCK=1`: a Didit de mentira no lugar da
 * porta, **desligada** (`configurado = false`), para o e2e da frente 3 seguir vendo o explorar com a faixa. O e2e da
 * identidade liga pelo leitor.
 */
const { MockProvaDeVidaProvider, ProvaDeVidaProvider } = await import('@shared/provaDeVida')
const provaDeVida = new MockProvaDeVidaProvider()
if (process.env.PROVA_DE_VIDA_MOCK === '1') {
	provaDeVida.configurado = false
	// biome-ignore lint/suspicious/noExplicitAny: o container aceita token abstrato em runtime
	container.registerInstance(ProvaDeVidaProvider as any, provaDeVida)
}
```

e, no `fetch` do leitor, antes da leitura do código:

```ts
			if (url.pathname === '/prova-de-vida' && req.method === 'POST') {
				provaDeVida.configurado = url.searchParams.get('configurado') === 'true'
				const cenario = url.searchParams.get('cenario')
				if (cenario) provaDeVida.cenario = cenario as typeof provaDeVida.cenario
				return Response.json({ configurado: provaDeVida.configurado, cenario: provaDeVida.cenario })
			}
			if (url.pathname === '/cliente') {
				const { rows } = await pool.query<{ id: string }>('select id from cliente where cpf = $1', [
					url.searchParams.get('cpf'),
				])
				return Response.json({ id: rows[0]?.id ?? null })
			}
```

O `container.registerInstance` vem antes de qualquer pedido (o `src/index.ts` já subiu, mas os usecases resolvem a
porta a cada pedido): o `Router` resolve o usecase no primeiro pedido, e o `src/index.ts` não resolve nenhum usecase da
identidade no boot.

No `playwright.config.ts`, no `env` do servidor da API: `PROVA_DE_VIDA_MOCK: '1'`.

- [ ] **Step 2: Os dados e os auxiliares**

Em `dados.ts`, CPFs válidos e novos (o cliente nasce na verificação, com o corretor do link):

```ts
/** A identidade e a pré-aprovação (task 29, frente 4): um CPF e um e-mail por teste, todos novos e pelo link. */
export const IDENTIDADE = {
	aprovada: { cpf: '04302512709', email: 'identidade.aprovada@exemplo.com' },
	recusada: { cpf: '49441597651', email: 'identidade.recusada@exemplo.com' },
	recarregar: { cpf: '82827941805', email: 'identidade.recarregar@exemplo.com' },
} as const

export const PRE_APROVACAO = {
	conta: { cpf: '81390203468', email: 'pre.conta@exemplo.com' },
	devolvido: { cpf: '29110155503', email: 'pre.devolvido@exemplo.com' },
} as const
```

Em `apoio.ts`:

```ts
export async function ligarProvaDeVida(cenario = 'APROVADA') {
	await fetch(`${LEITOR}/prova-de-vida?configurado=true&cenario=${cenario}`, { method: 'POST' })
}

export async function desligarProvaDeVida() {
	await fetch(`${LEITOR}/prova-de-vida?configurado=false&cenario=APROVADA`, { method: 'POST' })
}

export async function idDoCliente(cpf: string): Promise<string> {
	return ((await (await fetch(`${LEITOR}/cliente?cpf=${cpf}`)).json()) as { id: string }).id
}

/** Cliente novo pelo link do corretor (o código `APPE2E`), da abertura até o fim da análise. */
export async function entrarComClienteNovoPeloLink(page: Page, { cpf, email }: { cpf: string; email: string }) {
	await ateOCpf(page, `/abertura?c=${CORRETOR_DO_LINK.codigo}`)
	await page.getByLabel('CPF').fill(cpf)
	await page.getByRole('button', { name: 'Iniciar análise' }).click()
	const marcador = await enviadosPara(email)
	await page.getByLabel('E-mail').fill(email)
	await page.getByRole('button', { name: 'Continuar' }).click()
	await digitarCodigo(page, await codigoMandadoPara(email, marcador))
	await page.getByRole('button', { name: 'Ver apartamentos' }).click()
}
```

(`CORRETOR_DO_LINK` vem de `../../api/scripts/app-e2e/dados`; os rótulos do CPF, do e-mail e dos botões são os do
`entrada.spec.ts`.)

- [ ] **Step 3: O e2e**

`e2e/identidade.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { IDENTIDADE } from '../../api/scripts/app-e2e/dados'
import { desligarProvaDeVida, entrarComClienteNovoPeloLink, ligarProvaDeVida } from './apoio'

test.afterEach(desligarProvaDeVida)

test('aprovada: aceite, espera, identidade confirmada', async ({ page }) => {
	await ligarProvaDeVida('APROVADA')
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.aprovada)
	await expect(page.getByRole('heading', { name: 'Agora vamos confirmar que é você' })).toBeVisible()
	await page.getByRole('checkbox', { name: /Autorizo a DW e a Didit/ }).check()
	await page.getByRole('button', { name: 'Começar' }).click()
	await expect(page.getByRole('heading', { name: 'Identidade confirmada!' })).toBeVisible()
})

test('rosto recusado: 04H, e "Tentar de novo" volta à 04A', async ({ page }) => {
	await ligarProvaDeVida('ROSTO_RECUSADO')
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.recusada)
	await page.getByRole('checkbox', { name: /Autorizo a DW e a Didit/ }).check()
	await page.getByRole('button', { name: 'Começar' }).click()
	await expect(page.getByRole('heading', { name: 'Não conseguimos confirmar seu rosto' })).toBeVisible()
	await page.getByRole('button', { name: 'Tentar de novo' }).click()
	await expect(page.getByRole('heading', { name: 'Agora vamos confirmar que é você' })).toBeVisible()
})

test('recarregar na espera continua a espera até a decisão', async ({ page }) => {
	await ligarProvaDeVida('EM_ANDAMENTO')
	await entrarComClienteNovoPeloLink(page, IDENTIDADE.recarregar)
	await page.getByRole('checkbox', { name: /Autorizo a DW e a Didit/ }).check()
	await page.getByRole('button', { name: 'Começar' }).click()
	await expect(page.getByRole('heading', { name: 'Estamos confirmando sua identidade' })).toBeVisible()
	await page.reload()
	await ligarProvaDeVida('APROVADA')
	await expect(page.getByRole('heading', { name: 'Identidade confirmada!' })).toBeVisible({ timeout: 20_000 })
})
```

Run (de `packages/app`, porta própria do agente): `bun run test:e2e` (toma a trava do 5437 sozinho)
Expected: os specs da frente 3 e os três novos passando.

**Prova do vermelho:** comentar o `if (fim === 'concluida')` da `RotaDaIdentidade` (navegar sempre para a espera) e ver
o teste montado "fechou o modal" falhar; desfazer.

- [ ] **Step 4: O APK com a câmera**

No `README.md` do app, na seção do APK, acrescentar: "Desde a frente 4 o app pede a câmera (a verificação da Didit).
Conferir no aparelho: a 04A abre o modal da Didit, a câmera de trás abre no documento e a da frente no rosto. Se a
câmera não abrir, o caminho é o plano B da spec (abrir o `url` no navegador do sistema)." Sem Android SDK nesta máquina,
o APK é do Gabriel: a PR leva a pendência escrita.

- [ ] **Step 5: Commit e PR**

```bash
git add packages/api/scripts packages/app
git commit -m "test(app): identity end to end against the API with the mock provider"
```

`revisar-pr`, PR com as telas (imagens da régua), o e2e, a CSP nova e a pendência do APK.

---
## PR F1 — `feat/task-29-f4-f1-envio-de-arquivo`

Worktree `.worktrees/task-29-f4-f1`, branch a partir da `origin/main` com a PR E mesclada. **Sai sozinha e cedo
(plano P6):** a PR E da task 31 (Meus documentos) espera esta mesclada para reusar o componente.

### Task 27: O envio de arquivo do app

**Files:**
- Create: `packages/app/src/lib/envio.ts` e `envio.test.ts`
- Create: `packages/app/src/ui/EnvioDeArquivo.tsx` e `EnvioDeArquivo.stories.tsx`
- Modify: `packages/app/vercel.json` (CSP: o storage)

**Interfaces:**
- Produces (a task 31 consome estes nomes):
  - `type IniciarEnvio = (a: { nomeArquivo: string; contentType: TipoDoArquivo; tamanhoBytes: number }) => Promise<{ documentoId: string; uploadUrl: string }>`;
  - `type TipoDoArquivo = 'application/pdf' | 'image/jpeg' | 'image/png'`;
  - `enviarArquivo(arquivo: File, f: { iniciar: IniciarEnvio; confirmar: (documentoId: string) => Promise<unknown>; subir?: SubirArquivo; reduzir?: ReduzirImagem }): Promise<{ documentoId: string }>`;
  - `class ErroDoEnvio extends Error { codigo: 'TIPO_DE_ARQUIVO' | 'ENVIO_DO_ARQUIVO' }`;
  - `LADO_MAXIMO_DA_IMAGEM = 1600`, `QUALIDADE_DO_JPEG = 0.85`;
  - `<EnvioDeArquivo rotulo enviado ocupado erro aoEscolher aceitar? />`.

- [ ] **Step 1: Escrever o teste**

```ts
import { describe, expect, it } from 'bun:test'
import { enviarArquivo, ErroDoEnvio } from './envio'

const pdf = () => new File([new TextEncoder().encode('%PDF-1.4\n%%EOF')], 'Contracheque Março.pdf', { type: 'application/pdf' })
const foto = () => new File([new Uint8Array(5000)], 'IMG_0001.HEIC', { type: 'image/heic' })

describe('enviar um arquivo pela URL assinada (frente 4, a 31 reusa)', () => {
	it('PDF vai como veio: inicia, sobe e confirma, nessa ordem', async () => {
		const passos: string[] = []
		const r = await enviarArquivo(pdf(), {
			iniciar: async a => {
				passos.push(`iniciar ${a.contentType} ${a.tamanhoBytes}`)
				return { documentoId: 'd1', uploadUrl: 'https://storage/x' }
			},
			subir: async (url, corpo, tipo) => void passos.push(`subir ${url} ${tipo} ${corpo.size}`),
			confirmar: async id => void passos.push(`confirmar ${id}`),
		})
		expect(r).toEqual({ documentoId: 'd1' })
		expect(passos).toEqual(['iniciar application/pdf 15', 'subir https://storage/x application/pdf 15', 'confirmar d1'])
	})

	it('foto (até HEIC) é reduzida e vai como JPEG', async () => {
		let tipo = ''
		await enviarArquivo(foto(), {
			iniciar: async a => {
				tipo = a.contentType
				return { documentoId: 'd1', uploadUrl: 'u' }
			},
			reduzir: async () => new Blob([new Uint8Array(1200)], { type: 'image/jpeg' }),
			subir: async () => {},
			confirmar: async () => {},
		})
		expect(tipo).toBe('image/jpeg')
	})

	it('o nome do arquivo vai sem acento nem espaço estranho, com a extensão do tipo enviado', async () => {
		let nome = ''
		await enviarArquivo(pdf(), {
			iniciar: async a => {
				nome = a.nomeArquivo
				return { documentoId: 'd1', uploadUrl: 'u' }
			},
			subir: async () => {},
			confirmar: async () => {},
		})
		expect(nome).toBe('Contracheque-Marco.pdf')
	})

	it('tipo que não é imagem nem PDF: TIPO_DE_ARQUIVO, sem ir à API', async () => {
		let iniciou = false
		const erro = await enviarArquivo(new File(['x'], 'a.docx', { type: 'application/msword' }), {
			iniciar: async () => {
				iniciou = true
				return { documentoId: 'd', uploadUrl: 'u' }
			},
			confirmar: async () => {},
		}).catch(e => e)
		expect(erro).toBeInstanceOf(ErroDoEnvio)
		expect((erro as ErroDoEnvio).codigo).toBe('TIPO_DE_ARQUIVO')
		expect(iniciou).toBe(false)
	})

	it('a subida que falha não confirma', async () => {
		let confirmou = false
		const erro = await enviarArquivo(pdf(), {
			iniciar: async () => ({ documentoId: 'd', uploadUrl: 'u' }),
			subir: async () => {
				throw new ErroDoEnvio('ENVIO_DO_ARQUIVO')
			},
			confirmar: async () => {
				confirmou = true
			},
		}).catch(e => e)
		expect((erro as ErroDoEnvio).codigo).toBe('ENVIO_DO_ARQUIVO')
		expect(confirmou).toBe(false)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/app`): `bun test src/lib/envio.test.ts`
Expected: FAIL — `./envio` não existe.

- [ ] **Step 3: Implementar**

`src/lib/envio.ts`:

```ts
export type TipoDoArquivo = 'application/pdf' | 'image/jpeg' | 'image/png'
export type IniciarEnvio = (a: {
	nomeArquivo: string
	contentType: TipoDoArquivo
	tamanhoBytes: number
}) => Promise<{ documentoId: string; uploadUrl: string }>
export type SubirArquivo = (url: string, corpo: Blob, contentType: TipoDoArquivo) => Promise<void>
export type ReduzirImagem = (arquivo: File) => Promise<Blob>

/** Foto de documento lida a olho: 1600 px no lado maior bastam, e o arquivo cai para poucas centenas de KB. */
export const LADO_MAXIMO_DA_IMAGEM = 1600
export const QUALIDADE_DO_JPEG = 0.85

export class ErroDoEnvio extends Error {
	constructor(readonly codigo: 'TIPO_DE_ARQUIVO' | 'ENVIO_DO_ARQUIVO') {
		super(codigo)
		this.name = 'ErroDoEnvio'
	}
}

/** O PUT na URL assinada do storage (o mesmo caminho do anexo do Hub): o arquivo não passa pela API. */
export const subirNoStorage: SubirArquivo = async (url, corpo, contentType) => {
	let r: Response
	try {
		r = await fetch(url, { method: 'PUT', headers: { 'content-type': contentType }, body: corpo })
	} catch {
		throw new ErroDoEnvio('ENVIO_DO_ARQUIVO')
	}
	if (!r.ok) throw new ErroDoEnvio('ENVIO_DO_ARQUIVO')
}

/** A foto vira JPEG de até 1600 px no navegador (inclusive a HEIC do iPhone, que o Safari decodifica). */
export const reduzirNoCanvas: ReduzirImagem = async arquivo => {
	const bitmap = await createImageBitmap(arquivo)
	const escala = Math.min(1, LADO_MAXIMO_DA_IMAGEM / Math.max(bitmap.width, bitmap.height))
	const canvas = document.createElement('canvas')
	canvas.width = Math.round(bitmap.width * escala)
	canvas.height = Math.round(bitmap.height * escala)
	canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
	return new Promise<Blob>((ok, falha) =>
		canvas.toBlob(b => (b ? ok(b) : falha(new ErroDoEnvio('TIPO_DE_ARQUIVO'))), 'image/jpeg', QUALIDADE_DO_JPEG),
	)
}

/** A chave do storage não aceita acento (`DocumentoStorage`); o nome guardado também fica simples. */
function nomeSeguro(original: string, tipo: TipoDoArquivo): string {
	const base = original.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '')
	const limpo = base.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'documento'
	return `${limpo}.${tipo === 'application/pdf' ? 'pdf' : tipo === 'image/png' ? 'png' : 'jpg'}`
}

/**
 * O envio de um documento do app (task 29, frente 4; a task 31 reusa para a segunda leva): pede a URL à API, sobe o
 * arquivo direto ao storage e confirma. PDF vai como veio; foto vira JPEG reduzido. A confirmação é que conta na
 * API, e ela confere o arquivo guardado: a subida que falha não confirma.
 */
export async function enviarArquivo(
	arquivo: File,
	{
		iniciar,
		confirmar,
		subir = subirNoStorage,
		reduzir = reduzirNoCanvas,
	}: { iniciar: IniciarEnvio; confirmar: (documentoId: string) => Promise<unknown>; subir?: SubirArquivo; reduzir?: ReduzirImagem },
): Promise<{ documentoId: string }> {
	const ehPdf = arquivo.type === 'application/pdf'
	if (!ehPdf && !arquivo.type.startsWith('image/')) throw new ErroDoEnvio('TIPO_DE_ARQUIVO')
	const contentType: TipoDoArquivo = ehPdf ? 'application/pdf' : 'image/jpeg'
	const corpo = ehPdf ? arquivo : await reduzir(arquivo)
	const { documentoId, uploadUrl } = await iniciar({
		nomeArquivo: nomeSeguro(arquivo.name, contentType),
		contentType,
		tamanhoBytes: corpo.size,
	})
	await subir(uploadUrl, corpo, contentType)
	await confirmar(documentoId)
	return { documentoId }
}
```

`src/ui/EnvioDeArquivo.tsx` (o `C2 · Item Documento`, `cX8y8`, com a ação):

```tsx
import { Check, Upload } from 'lucide-react'
import { useRef } from 'react'
import { LinhaDeErro } from './LinhaDeErro'

type Props = {
	rotulo: string
	enviado: boolean
	ocupado?: boolean
	erro?: string
	/** O `accept` do input: foto ou PDF por padrão. */
	aceitar?: string
	aoEscolher: (arquivo: File) => void
}

/**
 * Uma vaga de documento (`C2 · Item Documento`, `cX8y8`): o nome, e "Enviar" ou "Enviado". O toque abre a câmera ou a
 * galeria do aparelho (sem `capture`, a pessoa escolhe). Entregue na frente 4 da 29; a 31 reusa.
 */
export function EnvioDeArquivo({ rotulo, enviado, ocupado = false, erro, aceitar = 'image/*,application/pdf', aoEscolher }: Props) {
	const entrada = useRef<HTMLInputElement>(null)
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-3 rounded-campo bg-surface px-4 py-3.5 shadow-cartao">
				<span className="font-semibold text-campo text-ink">{rotulo}</span>
				{enviado ? (
					<span className="flex items-center gap-1.5 font-semibold text-corpo text-ok-text">
						<Check size={18} aria-hidden="true" />
						Enviado
					</span>
				) : (
					<button
						type="button"
						aria-busy={ocupado || undefined}
						onClick={() => {
							if (!ocupado) entrada.current?.click()
						}}
						className="flex items-center gap-1.5 font-bold text-corpo text-navy aria-busy:opacity-70"
					>
						<Upload size={18} aria-hidden="true" />
						Enviar
					</button>
				)}
				<input
					ref={entrada}
					type="file"
					accept={aceitar}
					aria-label={`Enviar ${rotulo}`}
					className="sr-only"
					onChange={e => {
						const arquivo = e.target.files?.[0]
						e.target.value = ''
						if (arquivo) aoEscolher(arquivo)
					}}
				/>
			</div>
			{erro && <LinhaDeErro>{erro}</LinhaDeErro>}
		</div>
	)
}
```

(Os tokens `text-ok-text`, `shadow-cartao` e o resto seguem os que existem em `src/estilos.css`; a régua das telas
05C e 05E, na Task 28, acerta o resto contra o pen.) Story com três estados: a enviar, ocupado, enviado.

`vercel.json`: o `connect-src` ganha a origem do storage do Supabase de produção (o `SUPABASE_URL` do Render, hoje
`https://bdvpuehruuycahqejnps.supabase.co`; conferir no painel antes de escrever): a URL assinada da subida aponta
para lá.

- [ ] **Step 4: Rodar**

Run (de `packages/app`): `bun test src` e `bun run tsc`
Expected: PASS.

- [ ] **Step 5: Commit e PR**

```bash
git add packages/app
git commit -m "feat(app): document upload through the signed storage URL"
```

PR curta (P6), com a frase "a PR E da task 31 usa `enviarArquivo` e `EnvioDeArquivo`".

---

## PR F2 — `feat/task-29-f4-f2-preaprovacao-app`

Worktree `.worktrees/task-29-f4-f2`, branch a partir da `origin/main` **com as PRs C e F1 mescladas** (usa as rotas da
API da pré-aprovação e o envio de arquivo).

### Task 28: Renda, contracheques, comprovante, resumo, devolvido e em análise

**Files:**
- Modify: `packages/app/src/api/{rotasDaApi,tipos,erros}.ts`, `packages/app/src/lib/telas.ts` e `telas.test.ts`
- Create: `packages/app/src/lib/passos.ts` e `passos.test.ts`
- Create: `packages/app/src/telas/{PreAprovacaoIntro,TipoDeRenda,Contracheques,Comprovante,ResumoDosDocumentos,DocumentoDevolvido,EmAnalise}.tsx` (+ stories)
- Modify: `packages/app/src/rotas/montadas.test.tsx`
- Create: `packages/app/src/rotas/preaprovacao.tsx`; Modify: `packages/app/src/rotas/arvore.tsx`

**Interfaces:**
- Consumes: `enviarArquivo`, `EnvioDeArquivo` (Task 27); rotas da PR C.
- Produces:
  - `api.informarRenda({ tipo, valorMensalCentavos? })`, `api.iniciarDocumento({ nomeArquivo, contentType, tamanhoBytes, tipo })`,
    `api.confirmarDocumento(id)`, `api.enviarParaAnalise()`, `api.criarConta({ nome, whatsapp })`;
  - `type PassoDosDocumentos = 'devolvidos' | 'contracheques' | 'comprovante' | 'resumo'`,
    `passoDosDocumentos(j: Jornada): PassoDosDocumentos`;
  - rotas `/pre-aprovacao` (05A → 05B) e `/pre-aprovacao/documentos` (05I, 05C, 05E, 05F e a 05G local).

- [ ] **Step 1: Escrever os testes**

`passos.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { Jornada } from '../api/tipos'
import { passoDosDocumentos } from './passos'

const j = (p: Partial<Jornada>): Jornada =>
	({
		estado: 'DOCUMENTOS_PENDENTES',
		telaAtual: '05C-documentos-clt',
		tipoRenda: 'FORMAL',
		documentosEnviados: 0,
		documentosExigidos: 2,
		comprovanteEnviado: false,
		devolvidos: [],
		...p,
	}) as Jornada

describe('o passo dentro da 05C (frente 4)', () => {
	it('faltam contracheques: 05C', () => expect(passoDosDocumentos(j({ documentosEnviados: 1 }))).toBe('contracheques'))
	it('contracheques completos, sem comprovante: 05E', () =>
		expect(passoDosDocumentos(j({ documentosEnviados: 2 }))).toBe('comprovante'))
	it('o informal vai direto ao comprovante', () =>
		expect(passoDosDocumentos(j({ tipoRenda: 'INFORMAL', documentosExigidos: 0 }))).toBe('comprovante'))
	it('tudo enviado: o resumo (05F)', () =>
		expect(passoDosDocumentos(j({ documentosEnviados: 2, comprovanteEnviado: true }))).toBe('resumo'))
	it('com devolvido, a 05I vem primeiro', () =>
		expect(passoDosDocumentos(j({ devolvidos: [{ tipo: 'CONTRACHEQUE', motivo: 'Cortado' }] }))).toBe('devolvidos'))
	it('a API sem os campos da frente 4 não quebra: falta o comprovante', () =>
		expect(passoDosDocumentos(j({ documentosEnviados: 2, comprovanteEnviado: undefined, devolvidos: undefined }))).toBe('comprovante'))
})
```

Em `telas.test.ts`:

```ts	
	it('a pré-aprovação e a conta têm rota própria (frente 4)', () => {
		expect(rotaDaTela(TelaId.IDENTIDADE_CONFIRMADA)).toBe('/pre-aprovacao')
		expect(rotaDaTela(TelaId.PREAPROVACAO_INTRO)).toBe('/pre-aprovacao')
		expect(rotaDaTela(TelaId.DOCUMENTOS_CLT)).toBe('/pre-aprovacao/documentos')
		expect(rotaDaTela(TelaId.PREAPROVACAO_PENDENTE)).toBe('/pre-aprovacao/documentos')
		expect(rotaDaTela(TelaId.PREAPROVACAO_RECUSADA)).toBe('/pre-aprovacao/recusada')
		expect(rotaDaTela(TelaId.PREAPROVACAO_APROVADA)).toBe('/conta')
		expect(rotaDaTela(TelaId.CONTA_LIBERADA)).toBe('/conta')
	})
```

E, em `montadas.test.tsx`, com o `montar` da Task 25, o toque duplo no "Mandar para a análise" (Review Focus 5) e o
reenvio que sai da 05I:

```tsx
describe('documentos da pré-aprovação (frente 4)', () => {
	let desmontar: (() => Promise<void>) | undefined
	afterEach(async () => {
		await desmontar?.()
		desmontar = undefined
	})
	const pendente = (extra: object = {}) => ({
		estado: 'DOCUMENTOS_PENDENTES', telaAtual: '05C-documentos-clt', tipoRenda: 'FORMAL',
		documentosEnviados: 2, documentosExigidos: 2, comprovanteEnviado: true, devolvidos: [], ...extra,
	})

	it('dois toques no "Mandar para a análise" mandam um pedido só, e a 05G aparece', async () => {
		let pedidos = 0
		const api = {
			obterJornada: async () => pendente(),
			enviarParaAnalise: async () => {
				pedidos++
				return { estado: 'EM_ANALISE', telaAtual: '13-explorar' }
			},
		} as unknown as Api
		const montado = await montar(api, '/pre-aprovacao/documentos')
		desmontar = montado.desmontar
		const botao = await esperarAte(() => botaoPorNome('Mandar para a análise'))
		botao.click()
		botao.click()
		await esperarAte(() => document.body.textContent?.includes('Estamos analisando seus documentos'))
		expect(pedidos).toBe(1)
	})

	it('com devolvido, a 05I vem primeiro; "Reenviar" leva ao envio do contracheque', async () => {
		const api = {
			obterJornada: async () =>
				pendente({ documentosEnviados: 1, devolvidos: [{ tipo: 'CONTRACHEQUE', motivo: 'Cortado' }] }),
		} as unknown as Api
		const montado = await montar(api, '/pre-aprovacao/documentos')
		desmontar = montado.desmontar
		;(await esperarAte(() => botaoPorNome('Reenviar'))).click()
		await esperarAte(() => document.body.textContent?.includes('Seus dois últimos contracheques'))
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/app`): `bun test src/lib src/rotas`
Expected: FAIL.

- [ ] **Step 3: Implementar a lógica e a API**

`src/lib/passos.ts`:

```ts
import type { Jornada } from '../api/tipos'

export type PassoDosDocumentos = 'devolvidos' | 'contracheques' | 'comprovante' | 'resumo'

/**
 * O sub-passo da 05C, pelos campos do `GET /jornada` (spec da frente 4: a API diz a tela, o app escolhe o passo
 * dentro dela). Os campos da frente 4 podem faltar numa API de antes da PR C: sem eles, falta o comprovante.
 */
export function passoDosDocumentos(j: Jornada): PassoDosDocumentos {
	if ((j.devolvidos ?? []).length > 0) return 'devolvidos'
	if (j.documentosEnviados < j.documentosExigidos) return 'contracheques'
	if (!j.comprovanteEnviado) return 'comprovante'
	return 'resumo'
}
```

`telas.ts`, as linhas que mudam:

```ts
	[TelaId.IDENTIDADE_CONFIRMADA]: '/pre-aprovacao',
	[TelaId.PREAPROVACAO_INTRO]: '/pre-aprovacao',
	[TelaId.DOCUMENTOS_CLT]: '/pre-aprovacao/documentos',
	[TelaId.PREAPROVACAO_EM_ANALISE]: '/explorar',
	[TelaId.PREAPROVACAO_APROVADA]: '/conta',
	[TelaId.PREAPROVACAO_PENDENTE]: '/pre-aprovacao/documentos',
	[TelaId.PREAPROVACAO_RECUSADA]: '/pre-aprovacao/recusada',
	[TelaId.CONTA_LIBERADA]: '/conta',
```

`rotasDaApi.ts`:

```ts
		informarRenda: (p: { tipo: TipoRenda; valorMensalCentavos?: number }) =>
			c.pedir<RespostaDaJornada>('/jornada/renda', post(p)),
		iniciarDocumento: (p: {
			nomeArquivo: string
			contentType: TipoDoArquivo
			tamanhoBytes: number
			tipo: 'CONTRACHEQUE' | 'COMPROVANTE_RESIDENCIA'
		}) => c.pedir<{ documentoId: string; uploadUrl: string }>('/documentos/onboarding', post(p)),
		confirmarDocumento: (id: string) =>
			c.pedir<{ situacao: string; documentosEnviados: number }>(
				`/documentos/onboarding/${encodeURIComponent(id)}/confirmar`,
				post({}),
			),
		enviarParaAnalise: () => c.pedir<RespostaDaJornada>('/jornada/analise', post({})),
		criarConta: (p: { nome: string; whatsapp: string }) => c.pedir<RespostaDaJornada>('/jornada/conta', post(p)),
```

`tipos.ts`: `export type TipoRenda = 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL'` (de `cliente/enums/TipoRenda.ts`) e
`export type RespostaDaJornada = { estado: EstadoJornada; telaAtual: TelaId }` (`InformarRendaOutputSchema` e
irmãos). `erros.ts`, no `MENSAGENS`:

```ts
	DOCUMENTOS_INCOMPLETOS: 'Falta mandar algum documento.',
	TIPO_NAO_EXIGIDO: 'Esse documento não é pedido agora.',
	TIPO_RENDA_NAO_ESCOLHIDO: 'Escolha como você recebe antes de mandar os documentos.',
	ARQUIVO_ACIMA_DO_LIMITE: 'O arquivo é grande demais. Tire uma foto ou mande um PDF menor.',
	ARQUIVO_DO_DOCUMENTO_INVALIDO: 'O arquivo não chegou inteiro. Mande de novo.',
	DOCUMENTO_NAO_ENVIADO: 'O arquivo não chegou inteiro. Mande de novo.',
	TELEFONE_DE_OUTRO_LEAD: 'Esse WhatsApp já está em outro cadastro. Fale com a DW.',
	RENDA_INVALIDA: 'Confira a renda e tente de novo.',
```

e o `mensagemDoErro` reconhece o `ErroDoEnvio`: `TIPO_DE_ARQUIVO` → "Mande uma foto ou um PDF.", `ENVIO_DO_ARQUIVO` →
"O arquivo não subiu. Confira a internet e mande de novo."

- [ ] **Step 4: As telas**

Medidas e cores pela régua (Task 1). Estrutura e textos:

- `PreAprovacaoIntro` (05A `FEnhe`): título "Falta pouco para a pré-aprovação", apoio "Agora vamos olhar a sua renda e
  onde você mora. Com isso já dá para saber quanto você pode financiar.", botão "Continuar".
- `TipoDeRenda` (05B `t72xN7`): título "Como você recebe seu dinheiro?", apoio "Escolha a opção mais parecida com a
  sua. Isso muda só os documentos que pedimos.", três opções (C2 · Opcao Grande `NVas6`): `FORMAL` "Carteira assinada
  ou contracheque", `INFORMAL` "Por conta própria, sem contracheque", `FORMAL_E_INFORMAL` "As duas coisas"; botão
  "Continuar" bloqueado sem escolha; props `escolhida`, `aoEscolher`, `aoContinuar`, `ocupado`, `erro`.
- `Contracheques` (05C `p1ToRR`): título "Seus dois últimos contracheques", apoio "Pode ser foto ou arquivo em PDF —
  um de cada mês.", uma `EnvioDeArquivo` por vaga (`documentosExigidos` vagas; as `documentosEnviados` primeiras
  "Enviado"), sem botão de avançar (a vaga enviada avança sozinha pela jornada).
- `Comprovante` (05E `tNssP`): título "Comprovante de residência", apoio "Uma conta dos últimos três meses, com o seu
  endereço.", uma `EnvioDeArquivo`.
- `ResumoDosDocumentos` (05F `IZFI6`): título "Tudo pronto", as três linhas da Task 1 (com "Renda informal · sem
  documento agora" quando `documentosExigidos === 0`), botão "Mandar para a análise" com `ocupado` e `erro`.

- `DocumentoDevolvido` (05I `CONNP`): título "Um documento precisa ser reenviado", uma linha por `devolvidos` com o nome
  (`NOME_DO_DOCUMENTO`, exportado do arquivo: `CONTRACHEQUE` "Contracheque", `COMPROVANTE_RESIDENCIA` "Comprovante de
  residência", `RG_CPF` "Documento de identidade") e o motivo, botão "Reenviar". O `RG_CPF` devolvido nunca chega aqui:
  a jornada volta a `PODE_CONTINUAR` e a guarda leva à 04A (R4).
- `EmAnalise` (05G `oSDlw`): "Estamos analisando seus documentos com segurança" · "Pode levar até um dia útil. Você
  pode fechar o aplicativo — a gente avisa por e-mail." · "Ver os imóveis".

Uma story por tela, com o `parameters.fidelity.pen` de cada id.

- [ ] **Step 5: As rotas**

`src/rotas/preaprovacao.tsx`:

```tsx
import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate, useRouter } from '@tanstack/react-router'
import { type JSX, useState } from 'react'
import { mensagemDoErro } from '../api/erros'
import type { TipoRenda } from '../api/tipos'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { enviarArquivo } from '../lib/envio'
import { passoDosDocumentos } from '../lib/passos'
import { Comprovante } from '../telas/Comprovante'
import { Contracheques } from '../telas/Contracheques'
import { PreAprovacaoIntro } from '../telas/PreAprovacaoIntro'
import { ResumoDosDocumentos } from '../telas/ResumoDosDocumentos'
import { TipoDeRenda } from '../telas/TipoDeRenda'

const useContexto = (): Contexto => useRouter().options.context as Contexto

/** 05A e 05B, dois passos locais da mesma tela da jornada (`PREAPROVACAO_INTRO`). */
export function RotaDaPreAprovacao(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const [passo, setPasso] = useState<'intro' | 'renda'>('intro')
	const [renda, setRenda] = useState<TipoRenda | null>(null)
	const [erro, setErro] = useState<string>()
	const informar = useAcaoUnica(async (tipo: TipoRenda) => {
		try {
			await api.informarRenda({ tipo })
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			await navegar({ to: '/pre-aprovacao/documentos', replace: true })
		} catch (e) {
			setErro(mensagemDoErro(e))
		}
	})
	if (passo === 'intro') return <PreAprovacaoIntro aoContinuar={() => setPasso('renda')} />
	return (
		<TipoDeRenda
			escolhida={renda}
			aoEscolher={setRenda}
			aoContinuar={() => {
				if (!renda) return setErro('Escolha uma opção.')
				void informar.executar(renda)
			}}
			ocupado={informar.ocupado}
			erro={erro}
		/>
	)
}

/** 05C, 05E e 05F (e a 05I, Task 29), pelo passo que a jornada diz; a 05G é a reação local ao envio. */
export function RotaDosDocumentos(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const jornada = useQuery({ queryKey: CHAVES.jornada, queryFn: () => api.obterJornada() })
	const [erro, setErro] = useState<string>()
	const [enviada, setEnviada] = useState(false)
	// "Reenviar" na 05I: segue para o passo do envio, sem a lista de devolvidos na frente
	const [reenviando, setReenviando] = useState(false)
	const enviar = useAcaoUnica(async (tipo: 'CONTRACHEQUE' | 'COMPROVANTE_RESIDENCIA', arquivo: File) => {
		setErro(undefined)
		try {
			await enviarArquivo(arquivo, {
				iniciar: a => api.iniciarDocumento({ ...a, tipo }),
				confirmar: id => api.confirmarDocumento(id),
			})
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
		} catch (e) {
			setErro(mensagemDoErro(e))
		}
	})
	const analise = useMutation({ mutationFn: () => api.enviarParaAnalise() })
	const mandar = useAcaoUnica(async () => {
		try {
			await analise.mutateAsync()
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			setEnviada(true)
		} catch (e) {
			setErro(mensagemDoErro(e))
		}
	})
	if (jornada.error) throw jornada.error
	if (enviada) return <EmAnalise aoVerImoveis={() => void navegar({ to: '/explorar', replace: true })} />
	if (!jornada.data) return <Tela>{null}</Tela>
	const j = jornada.data
	switch (passoDosDocumentos(reenviando ? { ...j, devolvidos: [] } : j)) {
		case 'devolvidos':
			return <DocumentoDevolvido devolvidos={j.devolvidos ?? []} aoReenviar={() => setReenviando(true)} />
		case 'contracheques':
			return (
				<Contracheques
					exigidos={j.documentosExigidos}
					enviados={j.documentosEnviados}
					ocupado={enviar.ocupado}
					erro={erro}
					aoEscolher={arquivo => void enviar.executar('CONTRACHEQUE', arquivo)}
				/>
			)
		case 'comprovante':
			return (
				<Comprovante
					ocupado={enviar.ocupado}
					erro={erro}
					aoEscolher={arquivo => void enviar.executar('COMPROVANTE_RESIDENCIA', arquivo)}
				/>
			)
		case 'resumo':
			return (
				<ResumoDosDocumentos
					contracheques={j.documentosExigidos}
					ocupado={mandar.ocupado}
					erro={erro}
					aoMandar={() => void mandar.executar()}
				/>
			)
	}
}
```

(imports a mais: `DocumentoDevolvido`, `EmAnalise` e `Tela` de `'../ui/Tela'`.)

Em `arvore.tsx`: `import { RotaDaPreAprovacao, RotaDosDocumentos } from './preaprovacao'` e, no `rotas`:

```tsx
	preAprovacao: protegida('/pre-aprovacao', RotaDaPreAprovacao),
	documentos: protegida('/pre-aprovacao/documentos', RotaDosDocumentos),
```

- [ ] **Step 6: Rodar e commit**

Run (de `packages/app`): `bun test src`, `bun run tsc`
Expected: PASS.

```bash
git add packages/app/src
git commit -m "feat(app): income, payslips, proof of address, summary and the returned document"
```

### Task 29: Conta e recusa

**Files:**
- Create: `packages/app/src/telas/{PreAprovacaoAprovada,CriarConta,PreAprovacaoRecusada}.tsx` (+ stories)
- Modify: `packages/app/src/rotas/preaprovacao.tsx`, `packages/app/src/rotas/arvore.tsx`, `packages/app/src/rotas/explorar.tsx`
- Create: `packages/app/src/lib/whatsapp.ts` e `whatsapp.test.ts`
- Modify: `packages/app/src/rotas/montadas.test.tsx`

**Interfaces:**
- Produces: rotas `/conta` (05H → 05K) e `/pre-aprovacao/recusada` (05J); o "Ver detalhes" da faixa recusada;
  `whatsappValido(texto): boolean`.

- [ ] **Step 1: Escrever os testes**

`whatsapp.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { whatsappValido } from './whatsapp'

describe('o WhatsApp da 05K', () => {
	it('aceita com DDD, com ou sem o 55 e a máscara', () => {
		for (const t of ['83998765432', '(83) 99876-5432', '+55 83 99876-5432', '8332225555']) expect(whatsappValido(t)).toBe(true)
	})
	it('recusa curto, longo e sem DDD', () => {
		for (const t of ['99876-5432', '839987654321234', '']) expect(whatsappValido(t)).toBe(false)
	})
})
```

E, em `montadas.test.tsx`, o "Ver detalhes" da faixa recusada abre a 05J:

```tsx
	it('a faixa recusada leva à 05J', async () => {
		const api = {
			obterJornada: async () => ({ estado: 'RECUSADA', telaAtual: '13-explorar', tipoRenda: 'FORMAL', documentosEnviados: 2, documentosExigidos: 2 }),
			vitrine: async () => ({ empreendimentos: [] }),
		} as unknown as Api
		const montado = await montar(api, '/explorar')
		;(await esperarAte(() => botaoPorNome('Ver detalhes'))).click()
		await esperarAte(() => document.body.textContent?.includes('Isso não é o fim'))
		await montado.desmontar()
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/app`): `bun test src`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`src/lib/whatsapp.ts`:

```ts
/** A mesma régua da API (`TelefoneComDdiSchema`): 10 ou 11 dígitos com DDD, o 55 da frente sai com 12 ou 13. */
export function whatsappValido(texto: string): boolean {
	const d = texto.replace(/\D/g, '')
	const semDdi = (d.length === 12 || d.length === 13) && d.startsWith('55') ? d.slice(2) : d
	return semDdi.length === 10 || semDdi.length === 11
}
```

As telas (estrutura e textos; medidas pela régua):
- `PreAprovacaoAprovada` (05H `Wq5C9`): "Pré-aprovação concluída!" · "Seus documentos foram aprovados. Agora é só
  criar o seu acesso." · "Criar meu acesso".
- `CriarConta` (05K `aQA7X`): "Falta pouco para criar seu acesso" · campos "Seu nome" e "Seu WhatsApp" (máscara de
  telefone, `inputMode="tel"`) · "Criar meu acesso" (bloqueado sem nome de 2 letras e WhatsApp válido) · `erro`.
- `PreAprovacaoRecusada` (05J `qRJer`): "Por enquanto não conseguimos concluir a sua pré-aprovação" · "Isso não é o
  fim. Sua corretora vai falar com você." · "Ver os imóveis".

Rotas, no `preaprovacao.tsx`:

```tsx
/** 05H (reação local à conta liberada) → 05K → a conta criada vai para o explorar. */
export function RotaDaConta(): JSX.Element {
	const { api, queryClient } = useContexto()
	const navegar = useNavigate()
	const [passo, setPasso] = useState<'aprovada' | 'conta'>('aprovada')
	const [nome, setNome] = useState('')
	const [whatsapp, setWhatsapp] = useState('')
	const [erro, setErro] = useState<string>()
	const criar = useAcaoUnica(async () => {
		try {
			await api.criarConta({ nome: nome.trim(), whatsapp })
			await queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			await navegar({ to: '/', replace: true })
		} catch (e) {
			setErro(mensagemDoErro(e))
		}
	})
	if (passo === 'aprovada') return <PreAprovacaoAprovada aoCriar={() => setPasso('conta')} />
	return (
		<CriarConta
			nome={nome}
			whatsapp={whatsapp}
			aoMudarNome={setNome}
			aoMudarWhatsapp={setWhatsapp}
			podeCriar={nome.trim().length >= 2 && whatsappValido(whatsapp)}
			aoCriar={() => void criar.executar()}
			ocupado={criar.ocupado}
			erro={erro}
		/>
	)
}

export function RotaDaRecusa(): JSX.Element {
	const navegar = useNavigate()
	return <PreAprovacaoRecusada aoVerImoveis={() => void navegar({ to: '/explorar', replace: true })} />
}
```

`arvore.tsx`:

```tsx
	conta: protegida('/conta', RotaDaConta),
	recusa: protegida('/pre-aprovacao/recusada', RotaDaRecusa),
```

`explorar.tsx`: `aoVerDetalheDaFaixa={() => void navegar({ to: '/pre-aprovacao/recusada' })}`.

- [ ] **Step 4: Rodar, medir e commit**

Run (de `packages/app`): `bun test src`, `bun run tsc`, `bun fidelity --group app-preaprovacao`
Expected: PASS, régua com código 0.

```bash
git add packages/app/src
git commit -m "feat(app): returned document, analysis, account and refusal screens"
```

### Task 30: e2e do CPF à conta criada, com a revisão pelo Hub

**Files:**
- Create: `packages/app/e2e/preaprovacao.spec.ts`
- Modify: `packages/app/e2e/apoio.ts`

**Interfaces:**
- Consumes: o leitor e os dados da Task 26; as rotas do Hub da PR C; o Supabase de mentira do `api-percurso` (login do
  corretor do link, `corretor.link@dwaprova.dev`, senha do percurso).
- Produces: `tokenDoCorretorDoLink(): Promise<string>`, `revisarPeloHub(clienteId, { devolver?: 'CONTRACHEQUE' })`.

- [ ] **Step 1: Os auxiliares**

```ts
import { SENHA_DO_PERCURSO } from '../../api/scripts/percurso/contas'

const API = `http://localhost:${PORTAS.api}`

export async function tokenDoCorretorDoLink(): Promise<string> {
	const r = await fetch(`http://localhost:${PORTAS.supabase}/auth/v1/token?grant_type=password`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ email: 'corretor.link@dwaprova.dev', password: SENHA_DO_PERCURSO }),
	})
	return ((await r.json()) as { access_token: string }).access_token
}

/** O corretor revisa pelo Hub (as rotas da PR C), como a ficha do cliente faz. */
export async function revisarPeloHub(clienteId: string, { devolver }: { devolver?: string } = {}) {
	const token = await tokenDoCorretorDoLink()
	const autorizado = { authorization: `Bearer ${token}`, 'content-type': 'application/json' }
	const detalhe = (await (await fetch(`${API}/pre-aprovacoes/${clienteId}`, { headers: autorizado })).json()) as {
		documentos: { id: string; tipo: string }[]
	}
	let devolvido = false
	for (const d of detalhe.documentos) {
		const devolve = !devolvido && d.tipo === devolver
		if (devolve) devolvido = true
		await fetch(`${API}/pre-aprovacoes/documentos/${d.id}/${devolve ? 'devolver' : 'aprovar'}`, {
			method: 'POST',
			headers: autorizado,
			body: JSON.stringify(devolve ? { motivo: 'Cortado na foto' } : {}),
		})
	}
}

/** Um PDF mínimo: a API confere o tamanho e o tipo do que subiu. */
export const PDF_DE_TESTE = { name: 'documento.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') }
```

(o e-mail do corretor do link é o do `seed-app.ts`.)

- [ ] **Step 2: O e2e**

```ts
import { expect, type Page, test } from '@playwright/test'
import { PRE_APROVACAO } from '../../api/scripts/app-e2e/dados'
import { desligarProvaDeVida, entrarComClienteNovoPeloLink, idDoCliente, ligarProvaDeVida, PDF_DE_TESTE, revisarPeloHub } from './apoio'

test.afterEach(desligarProvaDeVida)

async function ateMandarParaAnalise(page: Page) {
	await page.getByRole('checkbox', { name: /Autorizo a DW e a Didit/ }).check()
	await page.getByRole('button', { name: 'Começar' }).click()
	await page.getByRole('button', { name: 'Continuar' }).click() // 04G
	await page.getByRole('button', { name: 'Continuar' }).click() // 05A
	await page.getByText('Carteira assinada ou contracheque').click()
	await page.getByRole('button', { name: 'Continuar' }).click()
	for (let i = 0; i < 2; i++) {
		await page.getByLabel(/Enviar Contracheque/).first().setInputFiles(PDF_DE_TESTE)
		await expect(page.getByText('Enviado').nth(i)).toBeVisible()
	}
	await page.getByLabel(/Enviar Comprovante/).setInputFiles(PDF_DE_TESTE)
	await page.getByRole('button', { name: 'Mandar para a análise' }).click()
	await expect(page.getByRole('heading', { name: 'Estamos analisando seus documentos com segurança' })).toBeVisible()
}

test('do CPF à conta criada, com a pré-aprovação revisada pelo Hub', async ({ page }) => {
	await ligarProvaDeVida('APROVADA')
	await entrarComClienteNovoPeloLink(page, PRE_APROVACAO.conta)
	await ateMandarParaAnalise(page)
	await page.getByRole('button', { name: 'Ver os imóveis' }).click()
	await expect(page.getByText('Estamos analisando seus documentos. A gente avisa por e-mail quando sair.')).toBeVisible()

	await revisarPeloHub(await idDoCliente(PRE_APROVACAO.conta.cpf))
	await page.goto('/')
	await expect(page.getByRole('heading', { name: 'Pré-aprovação concluída!' })).toBeVisible()
	await page.getByRole('button', { name: 'Criar meu acesso' }).click()
	await page.getByLabel('Seu nome').fill('Maria da Silva')
	await page.getByLabel('Seu WhatsApp').fill('83998761234')
	await page.getByRole('button', { name: 'Criar meu acesso' }).click()
	await expect(page).toHaveURL(/\/explorar$/)
	await expect(page.getByText(/Estamos analisando/)).toHaveCount(0)
})

test('um contracheque devolvido volta pela 05I e é reenviado', async ({ page }) => {
	await ligarProvaDeVida('APROVADA')
	await entrarComClienteNovoPeloLink(page, PRE_APROVACAO.devolvido)
	await ateMandarParaAnalise(page)
	await revisarPeloHub(await idDoCliente(PRE_APROVACAO.devolvido.cpf), { devolver: 'CONTRACHEQUE' })
	await page.goto('/')
	await expect(page.getByRole('heading', { name: 'Um documento precisa ser reenviado' })).toBeVisible()
	await expect(page.getByText('Cortado na foto')).toBeVisible()
	await page.getByRole('button', { name: 'Reenviar' }).click()
	await page.getByLabel(/Enviar Contracheque/).first().setInputFiles(PDF_DE_TESTE)
	await page.getByRole('button', { name: 'Mandar para a análise' }).click()
	await expect(page.getByRole('heading', { name: 'Estamos analisando seus documentos com segurança' })).toBeVisible()
})
```

Run (de `packages/app`): `bun run test:e2e`
Expected: todos os specs passando (frente 3, identidade e pré-aprovação).

**Prova do vermelho:** na PR C já mesclada, comentar a linha `if (leva.devolvidos.length > 0)` do
`avaliarPreAprovacao` no worktree (sem commit), rodar o e2e do devolvido e vê-lo falhar (o cliente vai a
`CONTA_LIBERADA`); desfazer.

- [ ] **Step 3: Commit e PR**

```bash
git add packages/app/e2e
git commit -m "test(app): end to end from CPF to account with the Hub review"
```

`revisar-pr`, PR com as imagens da régua (`app-preaprovacao`) e o placar do e2e.

---
## PR G — `feat/task-29-f4-g-hub`

Worktree `.worktrees/task-29-f4-g`, branch a partir da `origin/main` **com as PRs A e C mescladas**. Comandos de
dentro de `packages/site` (`bun test`, `bun run tsc`), e a régua da raiz (`bun fidelity --group hub-preaprovacao`).

### Task 31: O bloco "Pré-aprovação do app" na ficha do cliente

**Files:**
- Create: `packages/site/lib/hub/preAprovacao.ts` e `preAprovacao.test.ts`
- Create: `packages/site/components/hub/corretor/PreAprovacao.tsx`, `PreAprovacao.stories.tsx`, `PreAprovacao.test.tsx`
- Create: `packages/site/components/hub/corretor/conectadas/PreAprovacaoConectada.tsx`
- Modify: `packages/site/components/hub/gerente/conectadas/ClienteConectada.tsx`

**Interfaces:**
- Consumes: `GET /pre-aprovacoes/:clienteId`, `POST /pre-aprovacoes/documentos/:id/aprovar|devolver`,
  `POST /pre-aprovacoes/:clienteId/recusa|liberacao` (PR C); `useLeitura`, `chamarApi`, `ErroDaApi`, `textoGeralDaAcao`,
  `DialogoDeMotivo`.
- Produces:
  - `type PreAprovacaoLida` (o `ObterPreAprovacaoOutputSchema` com as datas revividas);
  - `estadoDoBloco(l: PreAprovacaoLida | null): 'EM_ANALISE' | 'RECUSADA' | null`;
  - `mensagemDaPreAprovacao(erro: unknown): string`;
  - `NOME_NA_PRE_APROVACAO: Record<string, string>`;
  - `<PreAprovacao leitura ocupado erro aoAprovar aoDevolver aoRecusar aoLiberar hrefDoArquivo />`;
  - `<PreAprovacaoConectada clienteId aoMudar />`.

- [ ] **Step 1: Escrever os testes**

`lib/hub/preAprovacao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { estadoDoBloco, mensagemDaPreAprovacao, type PreAprovacaoLida } from './preAprovacao'

const leitura = (p: Partial<PreAprovacaoLida>): PreAprovacaoLida => ({
	clienteId: 'c',
	nome: 'Maria',
	estado: 'EM_ANALISE',
	documentos: [],
	devolvidos: [],
	recusa: null,
	podeRevisar: true,
	podeRecusar: true,
	podeLiberar: false,
	...p,
})

describe('o bloco da pré-aprovação', () => {
	it('aparece em análise e na recusa; some no resto e sem leitura', () => {
		expect(estadoDoBloco(leitura({}))).toBe('EM_ANALISE')
		expect(estadoDoBloco(leitura({ estado: 'RECUSADA' }))).toBe('RECUSADA')
		expect(estadoDoBloco(leitura({ estado: 'CONTA_LIBERADA' }))).toBeNull()
		expect(estadoDoBloco(null)).toBeNull()
	})

	it('as recusas da API viram frase', () => {
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'PRE_APROVACAO_NAO_ESTA_EM_ANALISE'))).toBe(
			'A pré-aprovação já mudou. Atualize a página.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'TRANSICAO_DE_DOCUMENTO_INVALIDA'))).toBe(
			'Esse documento já foi revisado. Atualize a página.',
		)
		expect(mensagemDaPreAprovacao(new ErroDaApi(409, 'DOCUMENTO_FORA_DA_PRE_APROVACAO'))).toBe(
			'Esse documento não está mais na pré-aprovação. Atualize a página.',
		)
	})
})
```

`PreAprovacao.test.tsx` (no molde dos testes de componente do Hub, com o `renderToStaticMarkup` ou o que os vizinhos
usam): o corretor vê "Aprovar" e "Devolver" em cada documento aguardando e o "Recusar a pré-aprovação"; o Gerente
(`podeRevisar: false`) não vê "Aprovar" nem "Devolver"; na recusa, o Gerente vê o motivo, a data e "Liberar depois da
conversa".

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/site`): `bun test lib/hub/preAprovacao.test.ts components/hub/corretor/PreAprovacao.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`lib/hub/preAprovacao.ts`:

```ts
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

export interface DocumentoDaPreAprovacao {
	id: string
	tipo: string
	situacao: 'ENVIANDO' | 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO' | 'ABANDONADO'
	nomeArquivo: string
	enviadoEm: Date
	motivoDevolucao: string | null
}

/** `ObterPreAprovacaoOutputSchema` (`api/src/jornada/usecases/ObterPreAprovacao.ts`). */
export interface PreAprovacaoLida {
	clienteId: string
	nome: string | null
	estado: string
	documentos: DocumentoDaPreAprovacao[]
	devolvidos: { tipo: string; motivo: string | null }[]
	recusa: { em: Date; motivo: string } | null
	podeRevisar: boolean
	podeRecusar: boolean
	podeLiberar: boolean
}

export const NOME_NA_PRE_APROVACAO: Record<string, string> = {
	RG_CPF: 'Documento de identidade',
	CONTRACHEQUE: 'Contracheque',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
}

/** O bloco aparece com a pré-aprovação em análise, e na recusa (para o Gerente liberar). */
export function estadoDoBloco(l: PreAprovacaoLida | null): 'EM_ANALISE' | 'RECUSADA' | null {
	if (l?.estado === 'EM_ANALISE') return 'EM_ANALISE'
	if (l?.estado === 'RECUSADA') return 'RECUSADA'
	return null
}

const MENSAGENS: Record<string, string> = {
	PRE_APROVACAO_NAO_ESTA_EM_ANALISE: 'A pré-aprovação já mudou. Atualize a página.',
	DOCUMENTO_FORA_DA_PRE_APROVACAO: 'Esse documento não está mais na pré-aprovação. Atualize a página.',
	TRANSICAO_DE_DOCUMENTO_INVALIDA: 'Esse documento já foi revisado. Atualize a página.',
	TRANSICAO_INVALIDA: 'A pré-aprovação já mudou. Atualize a página.',
	DOCUMENTO_NAO_ENCONTRADO: 'Esse documento não está mais disponível. Atualize a página.',
}

export function mensagemDaPreAprovacao(erro: unknown): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	const codigo = erro instanceof ErroDaApi ? erro.codigo : null
	return (codigo && MENSAGENS[codigo]) || 'Não foi possível agora. Tente de novo.'
}
```

`components/hub/corretor/PreAprovacao.tsx`: o bloco desenhado na Task 2 (medidas pela régua `hub-preaprovacao`), com
o título "Pré-aprovação do app", o apoio "O cliente mandou os documentos pelo app. Revise para liberar a negociação.",
uma linha por `documentos` (nome por `NOME_NA_PRE_APROVACAO`, o selo da situação, "Ver" como link para
`hrefDoArquivo(id)`, e "Aprovar"/"Devolver" só com `podeRevisar` e a situação `AGUARDANDO_REVISAO`), e no pé "Recusar
a pré-aprovação" (com `podeRecusar`). Na variante recusada: "Pré-aprovação recusada em <dia/mês>" · o motivo ·
"Liberar depois da conversa" (com `podeLiberar`). Os botões seguem os do Hub (`Botao`, `LinkDeAcao`) e o "ocupado" é
o id da linha em ação. Story com as três variantes da Task 2 e `parameters.fidelity.pen`.

`PreAprovacaoConectada.tsx`:

```tsx
'use client'

import { Ban, CircleCheck, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { chamarApi, useLeitura } from '@/lib/hub/api'
import { estadoDoBloco, mensagemDaPreAprovacao, type PreAprovacaoLida } from '@/lib/hub/preAprovacao'
import { DialogoDeMotivo, motivoEmBranco } from '../../DialogoDeMotivo'
import { PreAprovacao } from '../PreAprovacao'

type Pedido = { tipo: 'devolver'; id: string } | { tipo: 'recusar' } | { tipo: 'liberar' }

/**
 * O bloco da pré-aprovação do app na ficha do cliente (task 29, frente 4): o corretor da carteira revisa (R1), o
 * corretor ou o Gerente recusa, e o Gerente libera a recusada (R3). Sem jornada, a leitura dá 404 e o bloco some.
 */
export function PreAprovacaoConectada({ clienteId, aoMudar }: { clienteId: string; aoMudar: () => void }) {
	const leitura = useLeitura<PreAprovacaoLida>(`/pre-aprovacoes/${clienteId}`)
	const [ocupado, setOcupado] = useState<string | null>(null)
	const [erro, setErro] = useState<string>()
	const [pedido, setPedido] = useState<Pedido | null>(null)
	const [motivo, setMotivo] = useState('')
	const dados = leitura.dados ?? null
	if (!estadoDoBloco(dados) || !dados) return null

	const agir = async (chave: string, caminho: string, corpo: object) => {
		setOcupado(chave)
		setErro(undefined)
		try {
			await chamarApi(caminho, { metodo: 'POST', corpo })
			setPedido(null)
			setMotivo('')
			await leitura.recarregar()
			aoMudar()
		} catch (e) {
			setErro(mensagemDaPreAprovacao(e))
		} finally {
			setOcupado(null)
		}
	}

	const confirmar = () => {
		if (!pedido || motivoEmBranco(motivo)) return
		if (pedido.tipo === 'devolver')
			return void agir(pedido.id, `/pre-aprovacoes/documentos/${pedido.id}/devolver`, { motivo })
		if (pedido.tipo === 'recusar') return void agir('recusa', `/pre-aprovacoes/${clienteId}/recusa`, { motivo })
		return void agir('liberacao', `/pre-aprovacoes/${clienteId}/liberacao`, { motivo })
	}

	return (
		<>
			<PreAprovacao
				leitura={dados}
				ocupado={ocupado}
				erro={pedido ? undefined : erro}
				aoAprovar={id => void agir(id, `/pre-aprovacoes/documentos/${id}/aprovar`, {})}
				aoDevolver={id => setPedido({ tipo: 'devolver', id })}
				aoRecusar={() => setPedido({ tipo: 'recusar' })}
				aoLiberar={() => setPedido({ tipo: 'liberar' })}
				hrefDoArquivo={id => `/dwhub/documentos/${id}`}
			/>
			{pedido && (
				<DialogoDeMotivo
					icone={pedido.tipo === 'liberar' ? CircleCheck : pedido.tipo === 'recusar' ? Ban : Undo2}
					tom={pedido.tipo === 'liberar' ? 'green' : 'danger'}
					titulo={
						pedido.tipo === 'devolver'
							? 'Devolver o documento'
							: pedido.tipo === 'recusar'
								? 'Recusar a pré-aprovação'
								: 'Liberar depois da conversa'
					}
					subtitulo={dados.nome ?? 'Cliente sem nome'}
					acao={{
						rotulo: pedido.tipo === 'devolver' ? 'Devolver' : pedido.tipo === 'recusar' ? 'Recusar' : 'Liberar',
						icone: pedido.tipo === 'liberar' ? CircleCheck : pedido.tipo === 'recusar' ? Ban : Undo2,
					}}
					texto={
						pedido.tipo === 'devolver'
							? 'O cliente recebe o motivo no app e manda de novo.'
							: pedido.tipo === 'recusar'
								? 'O cliente vê os imóveis, mas a negociação não abre. A corretora fala com ele.'
								: 'A conta do cliente fica liberada no app.'
					}
					motivo={motivo}
					enviando={ocupado !== null}
					erro={erro}
					aoMudarMotivo={setMotivo}
					aoCancelar={() => {
						setPedido(null)
						setMotivo('')
						setErro(undefined)
					}}
					aoConfirmar={confirmar}
				/>
			)}
		</>
	)
}
```

(`TomDoIcone` é `'navy' | 'warn' | 'green' | 'danger'`; `/dwhub/documentos/[id]` é a página do documento que o
correspondente já abre, e o `rotasDoHub.test.ts` a reconhece.)

Em `ClienteConectada.tsx`, logo acima das abas, para os dois papéis:
`<PreAprovacaoConectada clienteId={id} aoMudar={recarregar} />`.

- [ ] **Step 4: Rodar e medir**

Run (de `packages/site`): `bun test` e `bun run tsc`; da raiz: `bun fidelity --group hub-preaprovacao`
Expected: PASS e régua com código 0.

- [ ] **Step 5: Commit**

```bash
git add packages/site
git commit -m "feat(hub): app pre-approval block on the client page"
```

### Task 32: A fila, o cartão da Visão geral e as mensagens da trava

**Files:**
- Create: `packages/site/app/dwhub/(protegido)/pre-aprovacoes/page.tsx`
- Create: `packages/site/components/hub/corretor/{FilaDePreAprovacoes.tsx,FilaDePreAprovacoes.stories.tsx}` e
  `conectadas/FilaDePreAprovacoesConectada.tsx`
- Modify: as duas Visões gerais (`components/hub/corretor/conectadas/VisaoGeralConectada.tsx` e
  `components/hub/gerente/conectadas/VisaoGeralConectada.tsx`, com os componentes de tela delas)
- Modify: `packages/site/lib/hub/{negociacaoDoCliente,novaNegociacao}.ts` e os testes deles;
  `components/hub/gerente/conectadas/ClienteConectada.tsx`
- Modify: `packages/site/lib/hub/rotasDoHub.test.ts` (se a lista de rotas for escrita à mão)

**Interfaces:**
- Consumes: `GET /pre-aprovacoes` (PR C); `preAprovacaoPendente` do detalhe do cliente e da B07 (Task 19);
  `CREDITO_NAO_LIBERADO` com `detalhes.motivo = 'PRE_APROVACAO'` (P5).
- Produces: a página `/dwhub/pre-aprovacoes` (CORRETOR e GERENTE); o cartão "Pré-aprovações para revisar (N)" nas duas
  Visões gerais (P18); a frase da trava no Hub.

- [ ] **Step 1: Escrever os testes das mensagens**

Em `negociacaoDoCliente.test.ts` e `novaNegociacao.test.ts`:

```ts
	it('a trava da pré-aprovação do app tem frase própria (frente 4, P5)', () => {
		const erro = new ErroDaApi(409, 'CREDITO_NAO_LIBERADO', { motivo: 'PRE_APROVACAO' })
		expect(mensagemDeAbrirNegociacao(erro)).toBe(
			'A pré-aprovação do cliente no app ainda não saiu. A negociação abre depois dela.',
		)
		// e o lead não liberado continua com a frase de antes
		expect(mensagemDeAbrirNegociacao(new ErroDaApi(409, 'CREDITO_NAO_LIBERADO'))).toContain('Meus leads')
	})
```

(e o mesmo para `mensagemDaNovaNegociacao(erro, 'Maria Souza')`, que começa por "A pré-aprovação de Maria no app ainda
não saiu.").

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/site`): `bun test lib/hub`
Expected: FAIL.

- [ ] **Step 3: Implementar**

Em `negociacaoDoCliente.ts`, no começo de `mensagemDeAbrirNegociacao`, depois do `textoGeralDaAcao`:

```ts
	if (erro instanceof ErroDaApi && erro.codigo === 'CREDITO_NAO_LIBERADO' && erro.detalhes.motivo === 'PRE_APROVACAO')
		return 'A pré-aprovação do cliente no app ainda não saiu. A negociação abre depois dela.'
```

Em `novaNegociacao.ts`, no `case 'CREDITO_NAO_LIBERADO'`:

```ts
		case 'CREDITO_NAO_LIBERADO':
			if (erro.detalhes.motivo === 'PRE_APROVACAO')
				return `A pré-aprovação de ${nome} no app ainda não saiu. A negociação abre depois dela.`
			// o código é de quando o Serasa decidia; desde a task 58 é o lead vivo
			return `O lead de ${nome} ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.`
```

No `ClienteConectada.tsx`, o tipo do detalhe ganha `preAprovacaoPendente: boolean`, e o `detalhe` do passo
`ABRIR_NEGOCIACAO`:

```tsx
					detalhe: cliente.preAprovacaoPendente
						? 'A pré-aprovação do cliente no app ainda não saiu. Revise os documentos dele acima.'
						: cliente.creditoPendente
							? 'O lead do cliente ainda não foi liberado. A negociação abre depois da liberação, em Meus leads.'
							: 'Escolha o imóvel e o andar com o cliente para começar.',
```

A fila: `FilaDePreAprovacoes` (tela pura, desenhada na Task 2) com as linhas de `GET /pre-aprovacoes` (cliente ou
"Cliente sem nome", "enviada em" com `diaMes`, e "N aguardando"), cada linha um link para `/dwhub/clientes/<id>`;
lista vazia: "Nenhuma pré-aprovação para revisar." A conectada usa `useLeitura<{ itens: … }>('/pre-aprovacoes')`.
`page.tsx`:

```tsx
'use client'

import { FilaDePreAprovacoesConectada } from '@/components/hub/corretor/conectadas/FilaDePreAprovacoesConectada'
import { ExigePapel } from '@/components/hub/gerente/conectadas/ExigePapel'

/** A fila da pré-aprovação do app (task 29, frente 4): o corretor vê a carteira dele, o Gerente vê todas. */
export default function PreAprovacoesPage() {
	return (
		<ExigePapel papeis={['GERENTE', 'CORRETOR']} pagina="Pré-aprovações">
			{(iniciais, perfil) => <FilaDePreAprovacoesConectada iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
```

O cartão nas duas Visões gerais: uma leitura a mais (`GET /pre-aprovacoes`), e o cartão com "Pré-aprovações para
revisar" e o número, link para `/dwhub/pre-aprovacoes`; com zero, o cartão some (o pen da Task 2 diz se fica com "0").
O destino entra no `rotasDoHub.test.ts` se a lista dele for escrita à mão.

- [ ] **Step 4: Rodar e medir**

Run (de `packages/site`): `bun test`, `bun run tsc`; da raiz: `bun fidelity --group hub-preaprovacao` e o grupo das
Visões gerais que já existe (o cartão novo muda o alvo delas: exportar de novo pela Task 2).
Expected: PASS e régua com código 0.

- [ ] **Step 5: Commit e PR**

```bash
git add packages/site
git commit -m "feat(hub): pre-approval queue, overview card and the gate message"
```

`revisar-pr`, PR com as imagens da régua.

---

## PR H — `chore/task-29-f4-h-termos-e-entrega`

Worktree `.worktrees/task-29-f4-h`, branch a partir da `origin/main` com todas as outras mescladas. **Só mescla com o
texto dos termos aprovado pela DW**: o aprovador pede ao Gabriel que registre na PR o ok da DW. Depois dela, o Gabriel liga
a Didit (ver "O que o Gabriel faz fora do código" na spec).

### Task 33: Os termos 2026-11, sem travar o app de antes

**Files:**
- Modify: `packages/api/src/identificacao/objects/termos.ts`
- Modify: `packages/api/src/identificacao/usecases/{IdentificarCliente,VerificarCodigo}.ts` e os testes deles
- Modify: `packages/site/components/termos/Termos.tsx`
- Modify: os testes que fixam `'2026-10'` (`rg -n "2026-10" packages --glob '*.test.*'`)

**Interfaces:**
- Produces: `TERMOS_VIGENTES = '2026-11'`; `TERMOS_ACEITOS_NA_ENTRADA = ['2026-10', '2026-11'] as const`;
  `versaoAceitaNaEntrada(versao: string | null | undefined): boolean` (P17). O `POST /identidade/sessao` segue exigindo
  a `TERMOS_VIGENTES`.

- [ ] **Step 1: Escrever os testes**

No teste do `IdentificarCliente` (e no HTTP da identificação):

```ts
	it('o app de antes, com os termos 2026-10, ainda entra (P17)', async () => {
		const r = await identificar.execute({ cpf: CPF_CONHECIDO, aceite: { versao: '2026-10' } }, {})
		expect(r.situacao).toBe('CODIGO_ENVIADO')
	})

	it('versão que nunca existiu, ou mais velha que a anterior: TERMOS_DESATUALIZADOS', async () => {
		const erro = (await identificar.execute({ cpf: CPF_CONHECIDO, aceite: { versao: '2026-09' } }, {}).catch(e => e)) as BaseError<string>
		expect(erro.code).toBe('TERMOS_DESATUALIZADOS')
	})
```

No `VerificarCodigo.test.ts`: o desafio aberto com `2026-10` verifica e entra (o aceite copiado para o cliente é
`2026-10`). No `AbrirSessaoDeIdentidade.test.ts`: o consentimento com `'2026-10'` dá `TERMOS_DESATUALIZADOS` (a 04A
exige a vigente).

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`, com a trava): `bun test src/identificacao src/identidade`
Expected: FAIL — a `TERMOS_VIGENTES` ainda é `2026-10`, e o teste do `2026-09` passa por acaso; o do consentimento
falha.

- [ ] **Step 3: Implementar**

`termos.ts` (segue sem import nenhum):

```ts
/**
 * A versão dos termos que o app mostra na 03 · Consentimento e que a página `/termos` do site publica. Mudou o texto,
 * muda a versão. Desde a frente 4 da task 29: `2026-11`, com a identidade pela Didit (documento, rosto e CPF).
 */
export const TERMOS_VIGENTES = '2026-11'

/**
 * As versões que a **entrada** (identificação e código) aceita (plano da frente 4, P17): a vigente e a anterior. O app
 * instalado antes da troca segue entrando, e o aceite do rosto, que é onde a biometria entra, exige a vigente na 04A.
 * A próxima troca decide se a `2026-10` sai daqui.
 */
export const TERMOS_ACEITOS_NA_ENTRADA = ['2026-10', TERMOS_VIGENTES] as const

export function versaoAceitaNaEntrada(versao: string | null | undefined): boolean {
	return (TERMOS_ACEITOS_NA_ENTRADA as readonly string[]).includes(versao ?? '')
}
```

No `IdentificarCliente` (`termosVersao !== TERMOS_VIGENTES`) e no `VerificarCodigo` (`desafio.aceite?.versao !==
TERMOS_VIGENTES`), trocar a comparação por `!versaoAceitaNaEntrada(…)`. O `AbrirSessaoDeIdentidade` não muda.

`Termos.tsx`, uma seção nova antes de "Por quanto tempo", com os itens da spec ("Site"):

```tsx
				<section>
					<h2>Confirmação da sua identidade</h2>
					<p>
						Para liberar a pré-aprovação, o aplicativo pede uma foto do seu documento (RG ou CNH) e uma foto do seu
						rosto, e confere se o documento é do CPF que você informou. Quem faz essa conferência para a DW é a Didit,
						empresa da Espanha, que processa as fotos na União Europeia.
					</p>
					<p>
						A Didit apaga as fotos e o vídeo da verificação logo depois do resultado. A DW guarda uma cópia do seu
						documento, como guarda os outros documentos do financiamento, e nunca guarda a foto do seu rosto.
					</p>
					<p>
						Esse uso é pedido à parte, no aplicativo, antes da verificação, e só acontece com a sua autorização.
					</p>
				</section>
```

(os nomes de elemento seguem os das outras seções do arquivo.)

- [ ] **Step 4: Rodar**

Run (de `packages/api`, com a trava): `bun test src/identificacao src/identidade`; de `packages/site`: `bun test` e
`bun run tsc`; de `packages/app`: `bun test src` (o app importa `TERMOS_VIGENTES`).
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/identificacao packages/site/components/termos packages
git commit -m "feat: terms 2026-11 with the Didit identity check, the previous version still enters"
```

### Task 34: Registro e o passo a passo de ligar

**Files:**
- Modify: `packages/app/README.md`, `docs/BACKLOG.md`, `docs/estado-do-projeto.md`
- Create: `docs/identidade-didit.md` (o runbook de ligar)

- [ ] **Step 1: O runbook**

`docs/identidade-didit.md`, com os passos da spec ("O que o Gabriel faz fora do código"), na ordem e com os nomes
exatos: conta na Didit (business.didit.me), workflow com ID Verification (Brasil, RG e CNH), Passive Liveness e Face
Match 1:1 com decisão automática, retenção de 1 mês, destino do webhook
`https://dw-aprova-z2lo.onrender.com/webhooks/didit`, chave com criar sessão, `read:sessions` e `delete:sessions`, as
três variáveis no Render (`DIDIT_API_KEY`, `DIDIT_WORKFLOW_ID`, `DIDIT_WEBHOOK_SECRET`) e o teste de ponta a ponta com
um CPF de teste, no navegador e no APK. E como desligar: apagar uma das três variáveis no Render (o app volta ao
explorar com a faixa e a trava da negociação desliga, R2).

- [ ] **Step 2: Registro**

- `docs/BACKLOG.md`, linha da 29: "Frente 4 entregue (#A–#H, data)": identidade pela Didit atrás da porta, primeira
  leva completa no app, pré-aprovação revisada pelo corretor no Hub, conta sem senha, trava da negociação, termos
  `2026-11`. O que falta: o Gabriel ligar a Didit pelo runbook. A 29 fecha com esta frente (decisão 2).
- `docs/estado-do-projeto.md`: o módulo `identidade`, a tabela `prova_de_vida`, as rotas novas e o que liga a
  identidade.
- `packages/app/README.md`: as telas novas e o APK com a câmera (Task 26).
- Projects Dashboard (vault): status do DW Aprova e o próximo passo (ligar a Didit).

- [ ] **Step 3: Commit e PR**

```bash
git add docs packages/app/README.md
git commit -m "docs: record task 29 front 4 and the Didit runbook"
```

PR com "só mescla com o texto dos termos aprovado pela DW".

---
## Pipeline (como os agentes usam este plano)

Mesmo protocolo da frente 3 (`scratchpad/pipeline/`: `PROTOCOLO.md`, `fila.md`, `decisoes.md`, `perguntas.md`,
`log.md`), agora com a 29 e a 31 ao mesmo tempo. Um implementador por task; os outros papéis atendem as duas.

| Agente | Faz | Não faz |
|---|---|---|
| **Implementador da 29** | Toma as PRs na ordem abaixo, um worktree por PR (`.worktrees/task-29-f4-<letra>`), TDD, commit, push, abre a PR depois do `revisar-pr`. | Mesclar; escrever "@codex"; aplicar migration em produção. |
| **Implementador da 31** | O plano da 31, na ordem dele, com as esperas da seção "Em paralelo com a task 31". | O mesmo. |
| **Revisor** | A cada head novo das duas tasks: `revisar-pr` sobre o diff, os comentários do Codex quando houver, e o veredito `<!-- revisor head=SHA veredito=APROVADO|MUDANCAS -->` citando o que foi feito com cada comentário do head. Roda o e2e na base 3320. | Corrigir código. |
| **Aprovador** | Mescla quando: veredito APROVADO no head atual, placar VERDE do de testes no mesmo head, todo comentário respondido, `/version` conferido. Aplica as travas abaixo. | Mesclar a A sem o ok do Gabriel no desenho; mesclar a B antes da 0075 em produção; mesclar a H sem o ok da DW nos termos. |
| **Testes** | Em cada head: a bateria da API com a trava do 5437, `tsc` e lint, o `bun test` do app e do site, a régua do grupo da PR e o e2e do app na base 3330; a prova do vermelho de cada task que pede. Placar `<!-- testes head=SHA resultado=VERDE|VERMELHO -->`. | Mudar teste para passar. |
| **Comunicação** | `docs/BACKLOG.md` a cada PR aberta ou mesclada (uma linha por task, a 29 e a 31 separadas), `estado-do-projeto.md`, o ClickUp da 29 e da 31 (comentário, nunca o status) e o Projects Dashboard; junta num resumo curto o que só o Gabriel responde. | Decidir pelo Gabriel. |

**Ordem do implementador da 29** (pensada para destravar a 31 cedo):
1. **A** (pen) — a C da 31 espera esta mesclada.
2. **B** (API identidade, com a migration).
3. **E** (app identidade; precisa de A e B).
4. **F1** (envio de arquivo) — a E da 31 espera esta mesclada.
5. **C** (API pré-aprovação; precisa de B).
6. **D** (Didit; precisa de B).
7. **F2** (app pré-aprovação; precisa de C e F1).
8. **G** (Hub; precisa de A e C).
9. **H** (termos e entrega; precisa de todas).

PRs da 29 que podem estar abertas juntas: a A com a B; a C, a D e a E depois da B. Revisão e testes andam em paralelo
com a implementação da PR seguinte.

**Travas do aprovador nesta frente:**
- **A:** só com o ok do Gabriel no desenho, escrito na PR.
- **B:** só depois de a `0075_prova_de_vida` estar em produção pelo `scripts/release/manual.ts` (`DRY_RUN=true`, depois
  a rodada, `EXPECT_MIGRATION=0075_prova_de_vida`), **e aplicar em produção precisa do ok do Gabriel**: o aprovador
  pede em `perguntas.md` e espera. Antes de mesclar, `/version` com 74 migrations (ou o número que a P13 der).
- **H:** só com o ok da DW no texto dos termos, registrado pelo Gabriel na PR.
- Toda PR: `curl -s https://dw-aprova-z2lo.onrender.com/version` antes do merge (o Render publica a `main` sozinho).

**Paradas que esperam o Gabriel:** o desenho da A; o ok para a 0075 em produção; o texto dos termos com a DW; a conta,
o workflow, o webhook e as três variáveis da Didit (depois da H, pelo `docs/identidade-didit.md`); o APK com a câmera;
o teste de ponta a ponta em produção; os status da 29 e da 31 no ClickUp. Nenhuma outra decisão para o pipeline: o
resto se resolve por ruling, registrado em `decisoes.md`.
