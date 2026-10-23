# Plano — task 103, porta do e2e por variável e export do pen pela CLI

Spec: `docs/superpowers/specs/2026-10-23-task-103-porta-do-e2e-e-export-do-pen-design.md` (os C-n e as decisões D-n
são de lá). Frente `C:/Users/detup/Desktop/Trabalho/dw-aprova-103-a`, branch `chore/task-103-a-e2e-e-pen`. Uma PR.

Regras da frente: nada de banco; e2e só nas portas 3150 e 3160 (e a 3152 do celular); a CLI `pen` e a régua **em
fila** (um navegador sem cabeça na máquina); `bun x biome check --write` só nos arquivos tocados; commits em inglês,
sem coautoria.

Mapa de levas (pelo `Depende de:`): **leva 1** T1 ∥ T2 (T5a já rodou: o "antes" está medido); **leva 2** T3 (T1);
**leva 3** T4 (T1, T2, T3) ∥ T5b (T2), em fila com a CLI; **leva 4** T6 sozinha (T1, T3: dois navegadores).

---

### T1 — `PLAYWRIGHT_PORT` na config principal

**Agente:** ts-implementador (tela) · **Modelo:** sonnet: padrão do papel; lógica pequena com teste puro.
**Depende de:** nada.
**Files:**
- novo `packages/site/e2e/portas.ts`: `lerPorta(valor: string | undefined): number` (ausente ou `''` → 3100;
  `/^\d+$/` sem `trim` e valor entre 1024 e 65533, inclusive, → o número; senão
  `Error('PLAYWRIGHT_PORT inválida: "<valor>" (um inteiro entre 1024 e 65533)')`), `export const PORTA_DEFINIDA`
  (`process.env.PLAYWRIGHT_PORT` não vazia) e `export const PORTAS = { site, storybook: site + 2 }`, lidos na carga do
  módulo. Comentário de topo curto, no tom do `packages/app/e2e/portas.ts` (o cabeçalho longo é da T4).
- novo `packages/site/e2e/portas.test.ts` (`bun:test`).
- `packages/site/playwright.config.ts` (só o código; o cabeçalho é da T4): `testMatch: '**/*.spec.ts'` com o
  comentário "só os specs: o `portas.test.ts` é do `bun test`"; `baseURL`, `webServer.command` (`--port`),
  `webServer.url` e `NEXT_PUBLIC_SITE_URL` de `PORTAS.site`; `reuseExistingServer: PORTA_DEFINIDA ? false :
  !process.env.CI`.
**Interfaces:** produz `lerPorta`, `PORTAS`, `PORTA_DEFINIDA` (a T3 consome `PORTAS.storybook`).
**Critérios:**
- C-1 — `portas.test.ts`: `lerPorta(undefined)` e `lerPorta('')` = 3100; `'3150'` = 3150; `'03150'` = 3150; `'1024'` e
  `'65533'` aceitos. Vermelho: `lerPorta` que devolve sempre 3100 reprova o `'3150'`.
- C-2 — `portas.test.ts`: `'abc'`, `'80'`, `'1023'`, `'65534'`, `'3150.5'`, `' 3150'`, `' 3150x'`, `'  '`, `'3e3'`,
  `'0x0C1E'`, `'+3150'`, `'70000'` lançam, e a mensagem tem `PLAYWRIGHT_PORT` e o valor. Vermelho: com
  `Number(valor) || 3100`, `'abc'` não lança.
- C-3 — `bun -e` que importa o config sem a variável imprime `reuseExistingServer` `true` (fora do CI) e
  `http://localhost:3100` nos quatro sítios; com `PLAYWRIGHT_PORT=3150`, `false` e `3150` nos quatro.
- C-5 — `bun x playwright test --list | tail -1` igual com e sem a mudança (rode na `main` antes de editar), e
  `portas.test.ts` fora da lista. Vermelho: sem o `testMatch`, a lista ganha o arquivo (ou o `--list` falha nele).
**Portão:** `cd packages/site && bun test e2e/portas.test.ts && bun x tsc --noEmit`, o `--list` antes e depois, os
dois `bun -e`, e `bun x biome check --diagnostic-level=error e2e/portas.ts e2e/portas.test.ts playwright.config.ts`.

### T2 — export e html pela CLI `pen`

**Agente:** ts-implementador (tela) · **Modelo:** sonnet: padrão do papel; processo filho e parser puro, com a saída
medida na spec (§ Medido em 23/10, inclusive os dois streams e o shim `.cmd`).
**Depende de:** nada.
**Files:**
- `scripts/fidelity/pen.ts` (só o código; o cabeçalho é da T4): sai `PencilBridge` e `PENCIL_BIN`; entram
  - `linhaDoExport(ids: string[], formato: 'png' | 'html-tailwind', destino: string): string` — troca `\` por `/` no
    destino e devolve `execute(${JSON.stringify({ input: `Export(${JSON.stringify(ids)},${JSON.stringify(formato)},${JSON.stringify(destino)}${formato === 'png' ? ',{scale:1}' : ''})` })})`;
  - `lerSaida(texto: string, ids: string[]): Map<string, { ok: true } | { ok: false; motivo: string }>` — recebe
    stdout + stderr juntos; tira o ANSI (`/\x1b\[[0-9;]*m/g`) e o `\r`; ok com uma linha `Exported <caminho>` cujo nome
    de arquivo é `<id>.png` ou `<id>.html` inteiro; erro pela linha `[ERROR]`/`Error:` que contém `Export(["<id>"]`, com
    motivo `Failed to find a node with id <id>` quando presente, senão a linha do erro; erro vence ok; sem nenhum dos
    dois, `sem resposta da CLI`; uma chave por id, na ordem de `ids`;
  - `rodarCli(comando: string[], linhas: string[], prazoMs: number): Promise<{ codigo: number | null; texto: string;
    estourou: boolean }>` — `Bun.spawn(comando)` com stdout e stderr em pipe, as linhas e `exit()` no stdin; no prazo
    mata **a árvore** (`taskkill /PID <pid> /T /F` em `win32`, `proc.kill()` fora dele); `ENOENT` →
    `Error('pen não encontrado: npm i -g @pen.dev/cli (ou PEN_BIN)')`;
  - `export`: pasta temporária nova `<outDir>/export-<pid>-<agora>`, comando `[process.env.PEN_BIN ?? 'pen',
    'interactive', '--in', <config.pen com />, '--out', <temp>/rascunho.pen]`, uma linha por id numa sessão, prazo
    60 s + 10 s por id; código ≠ 0 → erro com as linhas `[ERROR]` do texto, literais; `✓`/`✗` por id (`✓` só com o
    arquivo na pasta temporária **e** ok no `lerSaida`; estourado, os sem resultado saem `✗ <id> — prazo`), cópia dos `✓`
    para `targetsDir`, remoção da pasta num `finally`, saída 1 com algum `✗`; `--group` desconhecido → erro `grupo <g>
    não existe em fidelity.config.json`;
  - `html <id> <saida>`: a mesma sessão com `html-tailwind` para `<temp>/<id>.html`, e só no ok copia para `<saida>`;
    senão `✗`, `<saida>` intacta, saída 1.
- `tests/fidelity/pen.test.ts`: casos novos; novo `tests/fidelity/fixtures/saida-do-pen.txt` (bytes crus de um
  `Bun.spawn` em pipe da CLI com `K7gs1h` e `NAOEXISTE`, stdout seguido de stderr).
**Interfaces:** produz `linhaDoExport`, `lerSaida`, `rodarCli` (exportadas para teste).
**Critérios:**
- C-7 — teste: a linha do `png` e a do `html-tailwind` têm a forma medida; manual: `sha1sum design/dw-hub.pen` igual
  antes e depois de `bun fidelity:pen export K7gs1h`; `bun fidelity:pen html K7gs1h <scratchpad>/k.html` grava o
  arquivo; de dentro de `packages/app`, `bun fidelity:pen export <um nó do app-entrada>` grava em `design/telas-app`.
- C-8 — teste de `lerSaida` com o fixture: `K7gs1h` ok, `NAOEXISTE` erro com `Failed to find a node with id
  NAOEXISTE`, um terceiro id `sem resposta da CLI`, e `K7gs` (prefixo) **não** ok; o mesmo com o fixture passado por
  `replace(/\n/g, '\r\n')` (o git normaliza o fim de linha do fixture). Vermelho: `lerSaida` que lê só o
  stdout deixa o `NAOEXISTE` como `sem resposta`; `includes(id)` sem fronteira dá ok ao `K7gs`. Manual: `bun
  fidelity:pen export K7gs1h NAOEXISTE` imprime `✓ K7gs1h`, `✗ NAOEXISTE — …` e sai 1; `bun fidelity:pen html NAOEXISTE
  <scratchpad>/velho.html` com um `velho.html` já lá sai 1 e o deixa igual.
- C-9 — teste (`test.if(process.platform === 'win32')`): `rodarCli(['cmd', '/c', 'node', '-e',
  'setTimeout(()=>{},60000)', 'marcador-103'], [], 1500)` volta com `estourou` e, depois, nenhum processo com
  `marcador-103` na linha de comando (`Get-CimInstance Win32_Process` ou `wmic`). Vermelho: com `proc.kill()` no
  lugar do `taskkill`, o `node.exe` fica. Manual: `PEN_BIN=nao-existe bun fidelity:pen export K7gs1h` sai 1 com a dica;
  com `USERPROFILE`/`HOME`/`APPDATA`/`LOCALAPPDATA` numa pasta vazia do scratchpad, sai 1 com o `Authentication
  required`.
- C-10 — teste: `linhaDoExport(['a'], 'png', "C:\\x\\Dona d'Ávila ção")` tem `C:/x/Dona d'Ávila ção`, não tem `\n` nem
  `\r`, e, com o prefixo `execute(` tirado e avaliada por `JSON.parse`, devolve o `input` com o caminho com `/`.
  Vermelho: sem a troca de `\`, o caminho sai com `\\`.
**Portão:** `bun test tests/fidelity/pen.test.ts`; `bun x tsc --noEmit -p tsconfig.json 2>&1 | grep "error TS" | grep
-v node_modules` vazio (a `main` já tem 4 erros dentro de `node_modules/.bun/bun-types`); `bun x biome check
--diagnostic-level=error scripts/fidelity/pen.ts tests/fidelity/pen.test.ts`; os manuais de C-7, C-8 e C-9 (em fila:
nenhuma régua rodando). Depois, `git checkout design/telas design/telas-app` (nenhum alvo muda nesta PR).

### T3 — a config do celular

**Agente:** ts-implementador (tela) · **Modelo:** haiku: troca mecânica de três literais por um import.
**Depende de:** T1 (`PORTAS.storybook` de `e2e/portas.ts`).
**Files:** `packages/site/playwright.celular.config.ts` (só o código: `baseURL`, `webServer.url` e o `command` com
`servirStorybook.ts ${PORTAS.storybook}`; o cabeçalho é da T4).
**Critérios:**
- C-4 — `bun -e` que importa o config sem e com `PLAYWRIGHT_PORT=3150` imprime `http://localhost:3102` /
  `http://localhost:3152` no `baseURL` e no `webServer.url`, e o `command` termina em `3102` / `3152`.
**Portão:** os dois `bun -e`, `cd packages/site && bun x tsc --noEmit`, `bun x biome check --diagnostic-level=error
playwright.celular.config.ts`.

### T4 — os textos

**Agente:** ts-implementador (tela) · **Modelo:** haiku: os textos vão literais abaixo.
**Depende de:** T1, T2 e T3 (descrevem o código delas).
**Files e texto:**
- `CLAUDE.md:130-131`: de "exportar o alvo (`bun fidelity:pen export <id>`, com o\napp Pen aberto no `.pen`)," para
  "exportar o alvo (`bun fidelity:pen export <id>`, pela CLI `pen` sobre o\n`.pen` do repo: pede `pen login` ou
  `PEN_CLI_KEY` e não depende do app Pen),". Nada mais no arquivo.
- `scripts/fidelity/pen.ts`, cabeçalho: o parágrafo do MCP (do "`export` e `html` falam com o MCP" até o fim do
  "Protocolo medido") vira:
  ```
  // `export` e `html` usam a CLI headless do pen.dev (`pen interactive`) sobre o .pen do repo, não o app: o MCP do
  // app exportava o documento aberto nele, e em 18/10 gravou um alvo velho dizendo "✓" (task 103). Medido em 23/10:
  //   · uma sessão por comando, uma linha `execute` por id e `exit()`. O `--out` é um rascunho na pasta
  //     temporária: o .pen do repo nunca é o `--out`, e nada manda `save()`.
  //   · a CLI sai 0 mesmo com id inexistente; vale, por id, a linha `Exported` (stdout) e o arquivo novo na pasta
  //     temporária. O erro vem no stderr, com o `Export([...])` que falhou.
  //   · `pen` é um shim `.cmd` no Windows: o prazo mata a árvore (`taskkill /T /F`), senão o node da CLI fica.
  //   · pede login: `pen login` uma vez, ou `PEN_CLI_KEY`. `PEN_BIN` troca o executável.
  //   · alvo é scale 1: a captura do Playwright é 1x, e comparar 2x com 1x é dimensão errada, não diferença de desenho.
  ```
  e a linha do uso `export <id...>` troca "(Pencil)" por "(CLI pen)".
- `packages/site/playwright.config.ts`, cabeçalho: o parágrafo "Nenhum dos dois cobre o outro; … O CI não roda e2e
  (`--exclude=e2e` em `.github/workflows/ci.yml`), então isto é disciplina local." troca a segunda frase por "O CI roda
  os dois (`site:test-e2e` e `test:e2e:2fa` em `.github/workflows/ci.yml`), sem `PLAYWRIGHT_PORT`."; e entra, antes do
  parágrafo do `localhost`, o parágrafo:
  ```
   * ## A porta
   *
   * `PLAYWRIGHT_PORT` (padrão 3100, `e2e/portas.ts`) muda a porta do site. Com ela definida o servidor nunca é
   * reaproveitado: uma porta tomada falha alto, em vez de testar o `next dev` de outra worktree (em 18/10 o e2e de uma
   * PR rodou contra o servidor de outra; task 103). Uma frente por porta, de 10 em 10 (3150, 3160…): o celular usa a
   * porta + 2. A API de mentira fica na 3101 em todas: nada escuta nela, o `page.route` intercepta no navegador. O
   * percurso e o api-real têm portas fixas e não precisam dela: rodam em fila pela trava da 5437 (`../app/e2e/rodar.ts`).
  ```
- `packages/site/playwright.celular.config.ts`, cabeçalho: depois de "…para o teste nunca medir um CSS velho.", a
  frase "Porta: `PLAYWRIGHT_PORT` + 2 (padrão 3102), ver `playwright.config.ts`."
**Critérios:**
- C-13a — `grep -n "app Pen aberto" CLAUDE.md` vazio e o texto novo presente, e `git diff --stat CLAUDE.md` com 2 linhas.
- C-13b — o cabeçalho do `pen.ts` com o bloco acima e sem "MCP" fora da frase do histórico; `grep -n "PENCIL"
  scripts/fidelity/pen.ts` vazio.
- C-13c — o cabeçalho do `playwright.config.ts` com "## A porta" e sem "O CI não roda e2e".
- C-13d — o cabeçalho do celular com a frase.
**Portão:** os `grep`, `bun x biome check --diagnostic-level=error scripts/fidelity/pen.ts packages/site/playwright.config.ts
packages/site/playwright.celular.config.ts`.

### T5a — a régua antes (feita)

**Agente:** ts-verificador · **Modelo:** haiku: roda um comando e copia o placar.
**Depende de:** nada. **Files:** nenhum.
**Critérios:** a metade "antes" de C-12. Rodada em 23/10 18:00–18:06 (diário): `hub-preaprovacao` TFrcJ 0,9678 e
UDoEj 0,991 ✓, y2F4k e RhGrt "a story não renderizou nada" (saída 1); `correspondente` 12/12 ✓ (saída 0). Placar em
`<scratchpad>/regua-antes/` e `<scratchpad>/regua-antes-correspondente/`.
**Portão:** os dois comandos (feitos).

### T5b — reexportar e medir depois; o app aberto em outro `.pen`

**Agente:** ts-verificador · **Modelo:** haiku: roda comandos e compara (abre o app Pen com `start`).
**Depende de:** T2 (o export novo) e T5a (o placar de antes).
**Files:** nenhum commitado (`git checkout design/telas` no fim).
**Critérios:**
- C-11 — export do `TFrcJ` com o app fechado; abrir o app Pen em outro `.pen` (`untitled.pen` da pasta principal);
  export de novo; `cmp` dos dois PNGs igual.
- C-12 — `bun fidelity:pen export --group hub-preaprovacao` e `--group correspondente`, depois `bun fidelity --group`
  de cada um: o mesmo passa/reprova por nó que na T5a; placares lado a lado no relatório.
**Portão:** o `cmp`, os dois placares; `git status design/` limpo depois do checkout.

### T6 — duas worktrees ao mesmo tempo, e o celular na 3152

**Agente:** ts-testador-e2e · **Modelo:** sonnet: padrão do papel; dois servidores e a prova do vermelho.
**Depende de:** T1 (a variável) e T3 (o celular).
**Files:** nenhum commitado. Segunda worktree `C:/Users/detup/Desktop/Trabalho/dw-aprova-103-a2`, `git worktree add
--detach` no commit da frente + `bun install`, removida no fim. Leva sozinha: toma dois navegadores.
**Critérios:**
- C-6 — vermelho, determinístico (a forma de 18/10): na a2 (detached em `origin/main`), um `bun x next dev --port 3100`
  à mão, com o `env` do `webServer` do config; com a 3100 em LISTEN, a frente roda `e2e/sair.spec.ts` (ou outro spec
  curto que passe na `main`) **sem** a variável: `netstat -ano | grep LISTEN | grep :3100` com um listener (o da a2) e
  nenhum `next dev` novo com o `cwd` da frente. Derrube o servidor à mão antes da metade verde.
  Verde: `PLAYWRIGHT_PORT=3150` na frente e `3160` na a2 (no commit da frente), o mesmo spec junto, as duas passam,
  dois listeners (3150, 3160), cada `next dev` com o `cwd` da sua worktree.
- C-4 (rodada real) — `PLAYWRIGHT_PORT=3150 bun x playwright test -c playwright.celular.config.ts <um spec curto do
  storybook>` na frente, com o listener na 3152 no `netstat`.
**Portão:** `cd packages/site && PLAYWRIGHT_CHANNEL=chrome PLAYWRIGHT_PORT=<porta> bun x playwright test <spec>
--workers=1 --reporter=line` nas duas, e os `netstat` copiados.

---

## Cobertura

| C-n | Task | Prova |
|---|---|---|
| C-1, C-2, C-3, C-5 | T1 | `portas.test.ts`, `--list`, `bun -e` |
| C-4 | T3 (`bun -e`), T6 (rodada) | `bun -e`, `netstat` 3152 |
| C-6 | T6 | duas worktrees, `netstat` |
| C-7, C-8, C-9, C-10 | T2 | `pen.test.ts` + manuais |
| C-11, C-12 | T5a, T5b | `cmp`, placar antes/depois |
| C-13 | T4 (a–d) | `grep` |

`[lógica]` para o `ts-logico` (oráculo pronto em `<scratchpad>/logico/`): `lerPorta`, `PORTAS`, `PORTA_DEFINIDA`
(`packages/site/e2e/portas.ts`), `lerSaida` e `linhaDoExport` (`scripts/fidelity/pen.ts`).

Depois do merge (fora do `Files:`, no método): `projeto.md` (linha "Porta do e2e", "nunca `bun fidelity:pen export`",
o `PENCIL_MCP_BIN` do portão da régua, "a CI não roda e2e"), overlays `testador-e2e.md`, `implementador-tela.md`,
`verificador.md`, e o `contexto.md`. Na lista do repo (§11), o achado novo do shim `.cmd`, num commit `docs` depois de a
PR ter número.

## Pré-revisão do plano

`ts-revisor` em modo plano, 23/10: 1 P1 e 9 P2, todos aplicados (lista na spec, § Pré-revisão do plano).
