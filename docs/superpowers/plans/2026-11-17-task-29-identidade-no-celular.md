# A identidade no celular, sem a Didit · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o cliente do app confirma a identidade com a Human no próprio celular, e a Didit sai do código.

**Architecture:** o app captura o documento (frente e verso) e a selfie com piscada, roda a Human (antispoof, liveness,
similaridade) e manda à API o resultado, os scores e as fotos do documento; a selfie não sai do aparelho. A API grava o
`RG_CPF` e decide a jornada com o miolo do `AplicarDecisaoDaIdentidade`. O `configurado` da porta vem de
`IDENTIDADE_NO_CELULAR`.

**Tech Stack:** `@vladmandic/human` 3.3.6 (MIT), Vite/React/TanStack no `packages/app`, Hono + Drizzle + tsyringe-neo na
API, `pdf-lib` (já instalado).

**Spec:** `docs/superpowers/specs/2026-11-17-task-29-identidade-no-celular-design.md`

## Global Constraints

- **Task 0 é portão.** Se a Human não achar o rosto no RG ou não separar a mesma pessoa de outra, nada depois dela
  começa: volta à conversa com o Gabriel.
- **Task 1 é portão das telas.** O código das telas novas (Task 4) só começa com o ok do Gabriel no pen.
- A selfie nunca sai do aparelho: nenhum campo, log ou auditoria leva imagem do rosto.
- A auditoria nunca leva imagem nem CPF; leva o resultado, os scores e a versão do consentimento.
- Sem migration. A tabela `sessao_de_identidade` e a definição dela no schema do Drizzle ficam (tirar do schema faria o
  `drizzle-kit generate` propor um `DROP`).
- Testes da API de dentro de `packages/api` (`bun test`), nunca da raiz (o `.env` da raiz é o remoto).
- `biome check --write` só nos caminhos mexidos; import de token de DI leva o `// biome-ignore lint/style/useImportType`.
- Commits em inglês, sem `Co-Authored-By` nem qualquer atribuição ao Claude.
- **O site publica a `main`:** o texto novo dos termos vai ao ar no merge. A DW aprova o texto **antes do merge**.
- Antes de abrir a PR: `/revisar-pr`. Merge só por "Create a merge commit" do Gabriel.

## Review Focus

1. **Foto do documento sem rosto achado** (reflexo, documento de lado): o app pede a foto de novo na hora, sem ir à
   API. Teste na Task 4 (`decidirDocumento` devolve `SEM_ROSTO`).
2. **Duas chamadas `POST /identidade` juntas** (toque duplo, duas abas): a segunda não decide de novo nem deixa arquivo
   no bucket. Teste na Task 2.
3. **Jornada que já não espera a identidade** (outro aparelho já decidiu): 409 `TRANSICAO_INVALIDA`, o arquivo sai do
   bucket, e o app relê a jornada. Testes na Task 2 e na Task 4.
4. **Câmera negada ou ausente** (permissão recusada, desktop sem webcam): a tela diz o que fazer, sem travar. Teste na
   Task 4.
5. **Modelos que não carregam** (4G caindo no meio dos 11 MB): erro com "Tentar de novo", sem tela branca. Teste na
   Task 4.

---

### Task 0: Spike da Human no celular (descartável, não entra na branch)

**Files:**
- Create: `/private/tmp/claude-501/-Users-g7-Desktop-job-psb-01---Projects-dw-aprova/a89c6c3b-cb99-4e1f-a57e-61c1d7790d3f/scratchpad/spike-human/index.html`

**Interfaces:**
- Produces: a tabela de medições e os limiares `LIMIARES = { similaridade, antispoof, liveness }` que a Task 4 usa.

- [ ] **Step 1: Montar a página.** Um HTML só, com a Human 3.3.6 do jsDelivr (`modelBasePath` do jsDelivr também; só no
  spike). Três blocos: foto do documento (`<input type="file" accept="image/*" capture="environment">`), selfie ao vivo
  (`getUserMedia({ video: { facingMode: 'user' } })`) com contador de piscadas pela `gesture` `blink left eye`/`blink
  right eye`, e o painel que mostra: rosto achado no documento (sim/não), `antispoof`, `liveness`, similaridade
  (`human.match.similarity`), tempo de carga dos modelos. Configuração: `face.detector.rotation`, `face.mesh`,
  `face.description`, `face.antispoof`, `face.liveness` ligados; `body`, `hand`, `object`, `gesture` do corpo desligados.
- [ ] **Step 2: Servir com HTTPS para o celular.** `bunx serve` na pasta e `cloudflared tunnel --url http://localhost:3000`
  (túnel grátis com HTTPS; a câmera não abre em `http://` pela rede). Sem `cloudflared`, `bunx localtunnel --port 3000`.
- [ ] **Step 3: O Gabriel mede** num Android barato e num iPhone, pelo navegador, e anota numa tabela:
  - RG e CNH dele × a selfie dele (similaridade da mesma pessoa);
  - o RG dele × a selfie de outra pessoa (similaridade de outra pessoa);
  - a selfie feita apontando a câmera para uma foto dele na tela de outro celular (antispoof e liveness);
  - o tempo de carga dos modelos no 4G.
- [ ] **Step 4: Decidir.** Passa se o rosto é achado no RG e na CNH e se o menor valor da mesma pessoa fica acima do
  maior de outra pessoa. Os limiares são o meio do intervalo entre os dois grupos (antispoof e liveness, idem entre
  rosto real e foto na tela). Grave a tabela e os limiares no fim da spec, seção "Spike". **Se não passa, pare aqui.**
- [ ] **Step 5: Commit só da spec.**

```bash
git add docs/superpowers/specs/2026-11-17-task-29-identidade-no-celular-design.md
git commit -m "docs: record the Human spike results and thresholds (task 29)"
```

O APK não entra no spike (o WebView do Android é o mesmo Chromium); ele é testado na Task 6.

---

### Task 1: As telas novas no pen

**Files:**
- Modify: `design/dw-aprova-e-hub.pen` (pelas ferramentas do Pencil; nunca ler o `.pen` como texto)
- Modify: `packages/app/fidelity.config.json`

**Interfaces:**
- Produces: os ids dos nós das telas novas, que as stories da Task 4 usam em `parameters.fidelity = { pen }`.

- [ ] **Step 1: Procurar o que já existe.** A `TelaId` da API ainda tem `FACE_PREPARANDO = '04D-face-preparando'`: veja
  se o pen guarda os quadros 04B–04F de antes da Didit e parta deles.
- [ ] **Step 2: Desenhar**, no estilo das 04A/04G/04H:
  - **04B · Foto do documento:** frente e depois verso, com a moldura do documento, a prévia, "Tirar de novo" e
    "Usar esta foto"; o estado "Não achamos o rosto na foto. Tire de novo, sem reflexo." (Review Focus 1);
  - **04C · Selfie:** o oval do rosto, "Olhe para a câmera e pisque", e o estado de câmera negada ("Libere a câmera nas
    configurações do celular para continuar.", Review Focus 4);
  - **04D · Preparando:** o carregando dos modelos e da conferência, e o erro "Não carregou. Confira a internet e tente
    de novo." com "Tentar de novo" (Review Focus 5);
  - **04A:** o texto do aceite sem a Didit (Task 5 tem a cópia exata).
- [ ] **Step 3: Ok do Gabriel** nas telas. Sem ok, a Task 4 não começa.
- [ ] **Step 4: Fidelidade.** No grupo da identidade do `packages/app/fidelity.config.json`, saem `xfsxh` e `u3Utw`
  (04E) e entram os nós novos.
- [ ] **Step 5: Commit.**

```bash
git add design/dw-aprova-e-hub.pen packages/app/fidelity.config.json
git commit -m "design: on-device identity screens (task 29)"
```

---

### Task 2: A API recebe a identidade do celular

**Files:**
- Modify: `packages/api/src/shared/provaDeVida/ProvaDeVidaProvider.ts`, `ProvaDeVidaNaoConfigurada.ts`,
  `MockProvaDeVidaProvider.ts`, `index.ts`, `ProvaDeVidaErrors.ts`
- Create: `packages/api/src/shared/provaDeVida/IdentidadeNoCelular.ts`
- Modify: `packages/api/src/shared/registry.ts:78-86`
- Create: `packages/api/src/identidade/usecases/RegistrarIdentidade.ts`
- Move: `packages/api/src/identidade/usecases/DecisaoDaIdentidade.test.ts` → `RegistrarIdentidade.test.ts`
- Modify: `packages/api/src/identidade/handlers/external.ts`, `packages/api/src/identidade/objects/limites.ts`
- Modify: o leitor do e2e em `packages/api/scripts/app-e2e/` (a rota `/prova-de-vida` perde o `cenario`)

**Interfaces:**
- Produces (Task 4 consome):
  - `POST /identidade` (cliente, `portaDoApp`, `criarRateLimit`), corpo
    `{ consentimento: { versao: string }, resultado: 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO', scores: { similaridade:
    number, antispoof: number, liveness: number }, frente: string, verso: string }` (frente e verso em base64 de JPEG);
  - resposta 200 `{ situacao: 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO' | 'DOCUMENTO_NAO_CONFIRMADO' }`;
  - erros: 404 `PROVA_DE_VIDA_NAO_CONFIGURADA` e `JORNADA_NAO_ENCONTRADA`, 409 `TRANSICAO_INVALIDA`, 422
    `TERMOS_DESATUALIZADOS`.
- `abstract class ProvaDeVidaProvider { abstract readonly configurado: boolean }`: os leitores de fora da identidade
  (`ObterJornada`, `InformarRenda`, `CriarConta`, `EnviarParaAnalise`, `InformarContatoDaJornada`,
  `AvaliarCreditoDaJornada`, `NovaNegociacao`, `DetalheDoCliente`, `IniciarNegociacao`, `AbrirNegociacaoDireta`) não
  mudam.

- [ ] **Step 1: Mover e adaptar o teste.** `git mv` de `DecisaoDaIdentidade.test.ts` para `RegistrarIdentidade.test.ts`;
  o `describe` vira `'a identidade do celular na jornada'`, e cada caso chama `RegistrarIdentidade` com o corpo acima
  (fotos em base64 de JPEG; o `pngDeRuido` vira JPEG ou o teste do teto usa um JPEG grande). Ficam, adaptados:
  - `'confirmado: IDENTIDADE_CONFIRMADA e um RG_CPF em PDF do app aguardando revisão'` (2 páginas: frente e verso);
  - `'rosto não confirmado: FACE_FALHOU, sem documento e nada no bucket'`;
  - `'imagem que não é JPEG nem PNG: DOCUMENTO_NAO_CONFIRMADO e FACE_FALHOU'`;
  - o grupo do storage (falha passageira sobe 503 e nada muda; recusa permanente e PDF acima do limite vigente dão
    `DOCUMENTO_NAO_CONFIRMADO`; configuração sobe);
  - o grupo "o arquivo que não virou documento não fica no bucket";
  - `'trava o cliente antes da jornada'` (J2);
  - o grupo do RG novo que reavalia a pré-análise (106.5);
  - `'a auditoria leva resultado, scores e consentimento, e nunca imagem nem CPF'`.
  Novos:
  - `'duas chamadas juntas decidem uma vez: a segunda recebe TRANSICAO_INVALIDA e não deixa arquivo no bucket'`
    (Review Focus 2: as duas com o upload feito, portão depois do upload da primeira);
  - `'a jornada que já não espera a identidade: 409 TRANSICAO_INVALIDA e o arquivo sai do bucket'` (Review Focus 3);
  - `'consentimento de versão antiga: 422 TERMOS_DESATUALIZADOS, antes de qualquer upload'`;
  - `'sem IDENTIDADE_NO_CELULAR: 404 PROVA_DE_VIDA_NAO_CONFIGURADA'`;
  - `'imagem acima de BYTES_DA_FOTO_DO_DOCUMENTO: 400 ENTRADA_INVALIDA'`.
  Saem os casos só da Didit: expirada, em andamento, Didit fora do ar, webhook e consulta juntos, imagem que não baixa,
  sem a frente, teto da Didit, apagar na Didit, User que não sai, sem sessão, log do link da sessão, autor pelo aviso.
- [ ] **Step 2: Rodar e ver falhar.** `cd packages/api && bun test src/identidade/usecases/RegistrarIdentidade.test.ts`
  → FAIL (`RegistrarIdentidade` não existe).
- [ ] **Step 3: A porta.** `ProvaDeVidaProvider` fica só com `configurado`; `IdentidadeNoCelular` (`configurado = true`);
  `ProvaDeVidaNaoConfigurada` (`configurado = false`, sem métodos); o Mock fica com `configurado` mutável (o e2e liga e
  desliga) e perde os cenários. No `registry.ts`: `process.env.IDENTIDADE_NO_CELULAR === 'true' ? IdentidadeNoCelular :
  ProvaDeVidaNaoConfigurada`, com o comentário dizendo que a variável só liga depois dos termos aprovados.
- [ ] **Step 4: `RegistrarIdentidade`** (`name = 'registrar_identidade'`, `auditoria = 'registra'`), no lugar do
  `AplicarDecisaoDaIdentidade`, levando o miolo dele: confere `configurado` e a versão do consentimento
  (`TERMOS_VIGENTES`) antes de tudo; decodifica `frente` e `verso`; no `CONFIRMADO`, monta o PDF
  (`montarPdfDoDocumento`) e grava antes da transação com o mesmo tratamento de falha do storage (o `copiarDocumento` de
  hoje, sem a Didit); na transação, `clientes.travarSemChave` → `jornadas.findByClienteIdForUpdate` → sem
  `aguardaIdentidade`, `TRANSICAO_INVALIDA` → `identidadeDecidida(resultado === 'CONFIRMADO')` → a pré-análise que
  existe → `auditar` com `entidade: 'prova_de_vida'`, `entidadeId: randomUUID()` e `dados: { resultado, scores,
  consentimentoVersao, documentoId }` (autor: o cliente, sem `semPosse`). O arquivo que não virou documento sai do bucket
  como hoje. Em `limites.ts`: `BYTES_DA_FOTO_DO_DOCUMENTO = 2 * 1024 * 1024`, aplicado no schema pelo tamanho do base64.
- [ ] **Step 5: A rota** `POST /identidade` em `external.ts`, com `portaDoApp`, o `limite` por IP de hoje e os erros da
  interface.
- [ ] **Step 6: Rodar e ver passar.** `cd packages/api && bun test src/identidade src/shared/provaDeVida src/jornada
  src/negociacao src/hub` → PASS; `bun x tsc --noEmit -p packages/api` limpo.
- [ ] **Step 7: Commit.**

```bash
git add packages/api
git commit -m "feat(api): take the identity result from the phone (task 29)"
```

---

### Task 3: A Didit sai da API

**Files:**
- Delete: `packages/api/src/shared/provaDeVida/DiditProvaDeVidaProvider.ts` (e os `.test.ts` e `.integration.test.ts`
  dele), `assinatura.ts`, `ProvaDeVida.test.ts` (o que ainda valer da porta vai para um teste do registry)
- Delete: `packages/api/src/identidade/usecases/AbrirSessaoDeIdentidade.ts`, `ConsultarSessaoDeIdentidade.ts`,
  `ReceberAvisoDaDidit.ts`, `ConferirSessoesDeIdentidade.ts`, `AplicarDecisaoDaIdentidade.ts` e os testes deles
- Delete: `packages/api/src/identidade/middlewares/`, `objects/apagarNaDidit.ts`, `handlers/Aviso.http.test.ts`,
  `repositories/*SessaoDeIdentidade*` e `entities/SessaoDeIdentidade.ts` (fica só o `pgTable` no schema)
- Modify: `packages/api/src/rotina/usecases/RodarRotinaDiaria.ts` (sai o passo das sessões), `identidade/registry.ts`,
  `identidade/handlers/external.ts` (saem `/identidade/sessao` e `/webhooks/didit`), `shared/auditoria/acoes.ts`,
  `documento/usecases/EnviarDocumentoDoOnboarding.ts`, `documento/objects/Exigencias.ts`,
  `documento/objects/PrimeiraLevaDoApp.ts`, `negociacao/objects/exigirCreditoLiberado.ts`,
  `jornada/objects/telaNoApp.ts`, `jornada/usecases/ObterJornada.ts` (comentários que dizem "Didit")
- Modify: `.env.example` da raiz (saem `DIDIT_*` e `PROVA_DE_VIDA_CENARIO`; entra `IDENTIDADE_NO_CELULAR`)

**Interfaces:**
- Consumes: a Task 2 inteira.

- [ ] **Step 1: Apagar e ajustar** os arquivos acima. Em `identidade/objects/limites.ts` saem `SESSOES_DE_IDENTIDADE_POR_DIA`,
  `JANELA_DO_LIMITE_MS` e `INTERVALO_DA_CONSULTA_MS` (sem limite de tentativas, decisão da spec); em `ProvaDeVidaErrors.ts`
  e nos erros da aplicação saem os códigos só da Didit (`PROVA_DE_VIDA_EM_EXCESSO`, `PROVA_DE_VIDA_INDISPONIVEL`,
  `SESSAO_DE_IDENTIDADE_NAO_ENCONTRADA`, `DOCUMENTO_SEM_IMAGEM`, `IMAGEM_ACIMA_DO_TETO`).
- [ ] **Step 2: Conferir que não sobrou nada.** `grep -rni "didit" packages/api/src packages/api/scripts .env.example`
  → só o `pgTable('sessao_de_identidade'` e as migrations antigas.
- [ ] **Step 3: Rodar a API inteira.** `cd packages/api && bun test` → PASS; `tsc` limpo; `bun run lint` limpo.
- [ ] **Step 4: Commit.**

```bash
git add -A packages/api .env.example
git commit -m "refactor(api): remove the Didit integration (task 29)"
```

---

### Task 4: O app confere no celular

**Files:**
- Modify: `packages/app/package.json` (sai `@didit-protocol/sdk-web`, entra `@vladmandic/human` `3.3.6` exato)
- Modify: `packages/app/vite.config.ts` (plugin de poucas linhas que copia `blazeface`, `facemesh`, `faceres`,
  `antispoof` e `liveness` de `node_modules/@vladmandic/human/models/` para `/modelos/` no build e serve no dev)
- Create: `packages/app/src/identidade/conferencia.ts` + `conferencia.test.ts` (as decisões puras)
- Create: `packages/app/src/identidade/human.ts` (carrega a Human e os modelos, sem teste: é a borda da biblioteca)
- Create: `packages/app/src/telas/FotoDoDocumento.tsx`, `Selfie.tsx`, `Preparando.tsx`, com stories (`parameters.fidelity
  = { pen }` dos nós da Task 1) e `.test.tsx`
- Modify: `packages/app/src/rotas/identidade.tsx`, `src/contexto.ts`, `src/api/rotasDaApi.ts`, `src/api/tipos.ts`,
  `src/lib/telas.ts`, `src/lib/faixa.ts`, `src/lib/navegacao.ts`, `src/telas/IdentidadeNaoConfirmada.tsx`
- Delete: `packages/app/src/identidade/verificacao.ts`, `espera.ts` (e testes), `src/telas/EsperaDaIdentidade.tsx` (e
  story/teste), a rota `/identidade/espera`
- Modify: `packages/app/e2e/identidade.spec.ts`, `e2e/apoio.ts`, `src/rotas/montadas.test.tsx`, `src/api/erros.ts` (saem
  as mensagens dos códigos que a Task 3 apaga)

**Interfaces:**
- Consumes: `POST /identidade` da Task 2; `LIMIARES` da Task 0; os nós do pen da Task 1.
- Produces:
  - `conferencia.ts`: `export const LIMIARES = { similaridade: number, antispoof: number, liveness: number }`;
    `decidirDocumento(rostos: number): 'OK' | 'SEM_ROSTO' | 'MAIS_DE_UM_ROSTO'`;
    `selfieViva(s: { piscou: boolean, antispoof: number, liveness: number }): boolean`;
    `decidirRosto(s: { similaridade: number, antispoof: number, liveness: number }): 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO'`;
  - `human.ts`: `carregarHuman(): Promise<ConferidorDeRosto>` com `ConferidorDeRosto = { rostoDaFoto(img:
    HTMLImageElement | HTMLCanvasElement): Promise<{ rostos: number, vetor: number[] | null }>, acompanharSelfie(video:
    HTMLVideoElement, sinal: AbortSignal): Promise<{ antispoof: number, liveness: number, vetor: number[] }>,
    similaridade(a: number[], b: number[]): number }`;
  - `api.registrarIdentidade(corpo)` → `{ situacao }`;
  - no `Contexto`: `conferidor?: () => Promise<ConferidorDeRosto>` (os testes e o e2e passam um de mentira; sem ele,
    `carregarHuman`).

- [ ] **Step 1: Testes das decisões** em `conferencia.test.ts`:
  - `decidirDocumento(0)` → `'SEM_ROSTO'`; `decidirDocumento(1)` → `'OK'`; `decidirDocumento(2)` → `'MAIS_DE_UM_ROSTO'`;
  - `selfieViva` falso sem piscada, falso com `antispoof` ou `liveness` abaixo do limiar, verdadeiro no limiar;
  - `decidirRosto` `'CONFIRMADO'` com tudo no limiar e `'ROSTO_NAO_CONFIRMADO'` com a similaridade um centésimo abaixo.
- [ ] **Step 2: Ver falhar** (`cd packages/app && bun test src/identidade/conferencia.test.ts`).
- [ ] **Step 3: Implementar `conferencia.ts`** com os `LIMIARES` gravados na spec pela Task 0.
- [ ] **Step 4: Ver passar.**
- [ ] **Step 5: Testes das telas** (`.test.tsx`, como os vizinhos):
  - `FotoDoDocumento`: mostra "Não achamos o rosto na foto. Tire de novo, sem reflexo." no estado `SEM_ROSTO`; pede
    frente e depois verso;
  - `Selfie`: com `camera: 'negada'`, o texto da Task 1 e nenhum vídeo (Review Focus 4);
  - `Preparando`: com `erro`, "Tentar de novo" chama `aoTentarDeNovo` (Review Focus 5).
- [ ] **Step 6: Testes da rota** em `montadas.test.tsx`, com `conferidor` de mentira e a API simulada:
  - aceite → captura → `CONFIRMADO` → 04G "Identidade confirmada!", e o corpo enviado não tem campo de selfie;
  - `ROSTO_NAO_CONFIRMADO` → 04H `motivo=rosto`; `DOCUMENTO_NAO_CONFIRMADO` da API → 04H `motivo=documento`;
  - 409 `TRANSICAO_INVALIDA` → relê a jornada e vai a `/` (Review Focus 3);
  - `PROVA_DE_VIDA_NAO_CONFIGURADA` → `/`; `TERMOS_DESATUALIZADOS` → "Os termos mudaram. Atualize o aplicativo para
    continuar.";
  - a 04H pela guarda (sem motivo na URL) mostra o texto do rosto sem pedir nada à API;
  - saem os testes da espera, do `esgotado` e da sessão da Didit.
- [ ] **Step 7: Ver falhar**, implementar as telas, a rota `/identidade/captura` (estados: preparando → documento frente →
  verso → selfie → enviando), `human.ts`, o plugin do Vite e o `registrarIdentidade`. A Human é importada só dentro de
  `carregarHuman` (`import()` dinâmico): a abertura do app não carrega nada dela. As fotos vão em JPEG com o lado maior
  em 1600 px e qualidade 0,85. Ver passar.
- [ ] **Step 8: e2e.** O `identidade.spec.ts` troca a Didit de mentira por um `conferidor` de mentira que o app lê de
  `window.__conferidorDeMentira` só quando `import.meta.env.VITE_CONFERIDOR_DE_MENTIRA === 'true'` (o build do e2e liga;
  o `page.addInitScript` escolhe o resultado). Casos: confirmado até a pré-aprovação; rosto não confirmado com "Tentar
  de novo"; o "recarregar na espera" sai. O checkbox passa a ser `/Autorizo a DW a usar/`.
- [ ] **Step 9: Fidelidade.** `bun fidelity --group <grupo da identidade>` sai com código 0.
- [ ] **Step 10: Conferir peso.** `bun run build` e anotar no PR: o tamanho do chunk inicial não muda (a Human fica num
  chunk à parte) e `/modelos/` tem os cinco arquivos.
- [ ] **Step 11: Commit.**

```bash
git add -A packages/app
git commit -m "feat(app): check identity on the phone with Human (task 29)"
```

---

### Task 5: Termos, textos e docs sem a Didit

**Files:**
- Modify: `packages/api/src/identificacao/objects/termos.ts` (`TERMOS_VIGENTES = '2026-12'`;
  `TERMOS_ACEITOS_NA_ENTRADA = ['2026-10', '2026-11', TERMOS_VIGENTES]`, para nenhum app instalado ficar fora da
  entrada)
- Modify: `packages/site/components/termos/Termos.tsx`, `packages/site/lib/termos.test.ts`
- Modify: `packages/app/src/telas/Identidade.tsx` (e story/teste)
- Modify: `packages/site/lib/hub/preAprovacao.ts`, `packages/site/lib/hub/leituraDaAuditoria.ts` (e testes)
- Delete: `docs/identidade-didit.md`; Create: `docs/identidade-no-celular.md`
- Modify: a spec de 19/10, com uma linha no topo de "A identidade pela Didit" apontando para a spec de 17/11

- [ ] **Step 1: Testes.**
  - `termos.test.ts`: `'a 2026-12 traz a confirmação de identidade no celular: o rosto não sai do aparelho, sem
    empresa de fora'` → contém `'a comparação é feita no seu próprio celular'` e `'A foto do seu rosto não sai do
    celular'`, e não contém `'Didit'`;
  - `Identidade.test.tsx`: o aceite é `'Autorizo a DW a usar a foto do meu documento e do meu rosto só para confirmar que
    sou eu.'` e a tela não cita a Didit;
  - `preAprovacao` e `leituraDaAuditoria`: o documento da identidade diz `` `Rosto comparado no celular do cliente em
    ${diaMes(d.enviadoEm)}` ``; a trilha da `registrar_identidade` diz "Identidade confirmada no celular" ou "Rosto não
    confirmado no celular", e a de `aplicar_decisao_da_identidade` (registros antigos) segue legível.
- [ ] **Step 2: Ver falhar.**
- [ ] **Step 3: Texto dos termos** (seção da identidade, no lugar dos parágrafos da Didit):
  "Na confirmação de identidade, você tira uma foto do seu documento e uma do seu rosto. A comparação é feita no seu
  próprio celular. A foto do seu rosto não sai do celular: para a DW vão só o resultado e a foto do documento, que fica
  com os outros documentos da sua compra." O compartilhamento perde "e com a Didit". **A DW aprova este texto antes do
  merge.**
- [ ] **Step 4: Ver passar** (site e app). `docs/identidade-no-celular.md`: como ligar (os termos aprovados,
  `IDENTIDADE_NO_CELULAR=true` no Render, tirar as `DIDIT_*`, APK novo) e como testar.
- [ ] **Step 5: Commit.**

```bash
git add -A packages/api/src/identificacao packages/site packages/app/src/telas docs
git commit -m "docs: terms and copy for the on-device identity check (task 29)"
```

---

### Task 6: Revisão, PR e ligar

- [ ] **Step 1:** `/revisar-pr` no diff contra a `main`; o que procede vira `fix: address the review of #N`.
- [ ] **Step 2:** PR sem migration. Na descrição: o risco aceito (D-2), o texto dos termos para a DW aprovar e o passo a
  passo de `docs/identidade-no-celular.md`.
- [ ] **Step 3 (Gabriel):** a DW aprova os termos; merge por "Create a merge commit".
- [ ] **Step 4 (Gabriel):** no Render, `IDENTIDADE_NO_CELULAR=true` e tirar as `DIDIT_*`; gerar o APK novo e fazer o
  percurso no navegador e no APK com um CPF de teste: captura, 04G, `RG_CPF` no Hub com "Rosto comparado no celular".
- [ ] **Step 5:** Projects Dashboard com o resultado.
