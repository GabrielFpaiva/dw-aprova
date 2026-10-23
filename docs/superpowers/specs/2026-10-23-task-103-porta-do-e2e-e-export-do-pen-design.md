# Task 103 — porta do e2e por variável e alvos da régua pela CLI do pen

Tarefa: [103 · Testes · Porta do e2e por variável e alvos da régua pela CLI do pen](https://app.clickup.com/t/86e3t07u7).
Frente: `C:/Users/detup/Desktop/Trabalho/dw-aprova-103-a`, branch `chore/task-103-a-e2e-e-pen`, de `origin/main` em
`2f3d44b8` (#346). Plano: `docs/superpowers/plans/2026-10-23-task-103-porta-do-e2e-e-export-do-pen.md`.

- **Papéis:** nenhum do produto. Quem usa é quem roda e2e e exporta alvo (as frentes do método, o time).
- **Telas e interfaces:** nenhuma tela. Interfaces: `packages/site/playwright.config.ts`, `playwright.celular.config.ts`,
  `scripts/fidelity/pen.ts` (`bun fidelity:pen export|html`).
- **Módulos e máquinas de estado:** nenhum.
- **Fora do lugar óbvio:** o CI roda `site:test-e2e`, `test:e2e:2fa` e `test:e2e:celular` sem a variável (a porta
  padrão é o que o CI prova; o Actions está parado desde 09/10); as regras do método (`projeto.md`, overlays) descrevem
  o contorno de hoje e mudam depois do merge.
- **Repos e contratos:** um repo só. Contrato: o nome `PLAYWRIGHT_PORT` e o login da CLI `pen` (`pen login` ou
  `PEN_CLI_KEY`), que passam a valer para quem roda.

## Por que

As duas peças rodam, em silêncio, contra a coisa errada:

1. `playwright.config.ts` fixa a 3100 com `reuseExistingServer: !CI`. Duas worktrees ao mesmo tempo: a segunda usa o
   `next dev` da primeira. Em 18/10 (task 101) o e2e da PR B rodou contra o servidor da PR E.
2. `bun fidelity:pen export` fala com o MCP do app Pen, que age no documento aberto no app, não no `filePath`. Em
   18/10 o export do `JK41B`, com o app em outro `.pen`, respondeu "✓" e gravou um desenho velho.

## Medido em 23/10 (CLI `pen` 0.3.12, conta logada)

- `pen interactive --in <pen> --out <outro.pen>` com `execute({ input: 'Export(["JK41B"],"png","<dir>",{scale:1})' })`
  e `exit()` no stdin: ~8 s, imprime `Exported /C:/…/JK41B.png`, grava o PNG, **não grava o `--out`** (sem `save()`),
  e o `--in` sai idêntico (`cmp`).
- Id que não existe: `[ERROR] … Failed to find a node with id NAOEXISTE` (`kind: 'missing-node'`), só aquele bloco
  volta atrás, a sessão segue, e **o processo sai 0**. O código de saída não diz nada; o resultado é por id.
- Sem login (perfil vazio): `[ERROR] Authentication required. Run "pen login" or set PEN_CLI_KEY environment
  variable.` e sai 1.
- `Export([id],"html-tailwind","<arquivo>.html")` grava no caminho dado e imprime `Exported /C:/…/<arquivo>.html`.
- Streams (pré-revisão): o `Exported …` sai no **stdout**; o `[ERROR] … Failed to find a node with id …` e o
  `Authentication required` saem no **stderr**; o stdout traz ANSI e o banner "Update available" mesmo em pipe. A
  linha `[ERROR]` repete o `Export(["<id>"],…)` que falhou.
- `pen` é o shim `pen.cmd`: `Bun.spawn` passa por `cmd.exe`, e `proc.kill()` derruba só o `cmd.exe`; o `node.exe` neto
  segue vivo (medido na pré-revisão: `exited` 143 e o `node.exe` ainda na lista). Matar no prazo é matar a árvore
  (`taskkill /PID <pid> /T /F` no Windows).
- `Bun.spawn(['pen', …])` acha o `pen.cmd` no Windows (`Bun.which('pen')` = `C:\nvm4w\nodejs\pen.cmd`).
- O `JK41B.png` da CLI difere em bytes do commitado (o serrilhado do texto, como a tarefa avisa; lista §8, #319).
- A régua (`bun fidelity`) não usa `PENCIL_MCP_BIN` (`grep` em `scripts/fidelity/*.ts`: só o `pen.ts`).

## Inventário

**Porta do e2e** (padrão de busca `localhost:3[0-9]{3}|:310[0-9]` em `packages/site/{e2e,lib,app,components,scripts}`):

| Sítio | Hoje | Vai |
|---|---|---|
| `packages/site/playwright.config.ts` `use.baseURL` | `http://localhost:3100` | a porta da variável |
| idem `webServer.command` | `bun x next dev --port 3100` | idem |
| idem `webServer.url` | `http://localhost:3100` | idem |
| idem `webServer.env.NEXT_PUBLIC_SITE_URL` | `http://localhost:3100` | idem (senão o site na 3150 gera link para a 3100) |
| idem `webServer.reuseExistingServer` | `!process.env.CI` | `false` com a variável definida; igual sem ela |
| idem `NEXT_PUBLIC_API_URL` e o `const API = 'http://localhost:3101'` de ~60 specs | 3101 | **fora, porque** nada escuta na 3101: o `page.route` intercepta no navegador, e duas worktrees dividem a 3101 sem se ver |
| `packages/site/playwright.celular.config.ts` `baseURL`, `webServer.url`, `webServer.command` (`servirStorybook.ts 3102`) | 3102 | porta da variável + 2 (padrão 3102) |
| `packages/site/playwright.percurso.config.ts` (3200–3202) e `playwright.api-real.config.ts` (3400–3402, com 3401 em `e2e/api-real/{desvios,isolamento,volume}.spec.ts`) | fixas, `reuseExistingServer: false` | **fora, porque** os dois rodam por `bun ../app/e2e/rodar.ts`, que toma a trava `/tmp/dw-aprova-5437.lock` da máquina: nunca há dois ao mesmo tempo, e a porta variável não compra paralelismo. Colisão com outro processo já falha alto (`reuseExistingServer: false`) |
| "2FA" | `test:e2e:2fa` é a mesma config com `NEXT_PUBLIC_EXIGIR_2FA=true` | coberto pela config principal |
| "auditoria" | não há config com esse nome: a bateria da auditoria de 18/10 é a `playwright.api-real.config.ts` (task 102.3) | fora pela D-4, com o desvio escrito na PR e na tarefa |
| `packages/app/package.json:16` (`fidelity:pen` → o mesmo `pen.ts`), `packages/app/fidelity.config.json` (`design/dw-aprova-e-hub.pen`, `outDir` `design/fidelity-app`, no `.gitignore`), `packages/app/README.md:60` | consumidor do `pen.ts` pelo app | nada no código (o `parseConfig` resolve tudo para absoluto); um export manual de um nó do app prova (T2) |
| `packages/app/playwright.config.ts` | já variável (`APP_E2E_PORTA_BASE`, `e2e/portas.ts`) | fora, já resolvido; é o vizinho que o site espelha |
| `packages/site/e2e/link-do-email.spec.ts:66` | usa `baseURL` | nada (já tolera outra porta, task 100) |
| docs: cabeçalho do `playwright.config.ts` | descreve a 3100 | descreve a variável |

**Export do pen** (padrão `app Pen|Pen aberto|fidelity:pen export|PENCIL_MCP_BIN|PencilBridge`):

| Sítio | Vai |
|---|---|
| `scripts/fidelity/pen.ts` `PencilBridge`, `PENCIL_BIN`, `export`, `html`, cabeçalho | CLI `pen`; sai o MCP |
| `tests/fidelity/pen.test.ts` | testes das partes puras novas |
| `CLAUDE.md:130-131` ("com o app Pen aberto no `.pen`") | o texto novo, com o login |
| `scripts/fidelity/gate.ts:45`, `run.ts:336` ("rode `bun fidelity:pen export`") | nada: a mensagem continua certa |
| `scripts/escala/run.ts` (grava o `.pen` e recusa com o app aberto) | fora, porque escreve o desenho, não exporta |
| specs e planos antigos em `docs/superpowers/` que citam o app aberto | fora, porque são histórico datado |
| método (`projeto.md` "Porta do e2e", "nunca `bun fidelity:pen export`", `PENCIL_MCP_BIN` no portão da régua; overlays `testador-e2e.md`, `implementador-tela.md`, `verificador.md`; `contexto.md`) | fora do repo: atualizados pela orquestradora depois do merge |

Quem roda o teste: `bun test app lib components` (site, CI) não pega `e2e/`; `tests/fidelity/*.test.ts` não tem
runner no CI. Os dois testes novos rodam no portão da task, direto (como o `packages/app/e2e/trava.test.ts`).

## Critérios

**Porta do e2e**

- **C-1** · `packages/site/e2e/portas.ts` + `playwright.config.ts`: `PLAYWRIGHT_PORT` alimenta os quatro sítios
  (`baseURL`, `--port`, `webServer.url`, `NEXT_PUBLIC_SITE_URL`); sem a variável, ou com ela vazia, tudo fica na 3100,
  idêntico a hoje. `[lógica]` entrada: `lerPorta(valor: string | undefined): number` em `packages/site/e2e/portas.ts`.
- **C-2** · `lerPorta`: só dígitos decimais (`/^\d+$/`, sem `trim`) com valor entre 1024 e 65533, inclusive; o resto
  (`abc`, `80`, `3150.5`, ` 3150`, ` 3150x`, `'  '`, `3e3`, `0x0C1E`, `+3150`, `70000`) lança erro com o nome da
  variável e o valor; `03150` vale 3150; nunca cai em silêncio na 3100 (seria o mesmo defeito). A **3101** também lança
  (`PLAYWRIGHT_PORT inválida: "3101" (é a porta da API de mentira dos specs)`): o `page.route('http://localhost:3101/**')`
  de ~60 specs capturaria a navegação do próprio site (revisão rolante, 23/10). `[lógica]` mesma entrada.
- **C-3** · `playwright.config.ts`: com a variável definida, `reuseExistingServer: false` (porta tomada falha alto,
  "is already used"); sem ela, `!process.env.CI`, como hoje. `[lógica]` entrada: o `PORTAS`/flag exportado de `portas.ts`.
- **C-4** · `playwright.celular.config.ts`: o Storybook estático na porta da variável + 2 (padrão 3102), nos três
  sítios. `[lógica]` mesma entrada.
- **C-5** · `playwright.config.ts`: `testMatch: '**/*.spec.ts'`, para o `e2e/portas.test.ts` não entrar no Playwright
  (o padrão dele pega `*.test.ts`); `playwright test --list` lista o mesmo número de testes que na `main`. · lista §11
  ("Spec com config própria que a config padrão também pega").
- **C-6** · duas worktrees: com os padrões, em sequência (A sobe e a 3100 fica em LISTEN, só então B começa), B
  **reaproveita** o servidor de A (prova do vermelho, um listener no `netstat`, B sem `next dev` próprio); com `PLAYWRIGHT_PORT=3150` numa e `3160` na outra, as duas passam ao mesmo tempo, dois
  listeners, cada uma no seu.

**Export do pen**

- **C-7** · `pen.ts export|html`: abrem uma sessão `pen interactive --in <config.pen> --out <temp>/rascunho.pen` (o
  `--out` nunca é o `.pen` do repo; nada manda `save()`), uma linha `execute` por id, depois `exit()`; o `.pen` do repo
  sai com o mesmo hash. `html <id> <saida>` grava `<saida>`. Sem `PencilBridge` nem `PENCIL_MCP_BIN`; `PEN_BIN`
  troca o executável (padrão `pen`).
- **C-8** · resultado por id: o PNG (ou o HTML) vai para uma pasta temporária nova (dentro de `outDir`, no
  `.gitignore`); `✓ <id>` só com o arquivo lá **e** a linha `Exported …/<id>.png` (`…/<saida>.html` no `html`); aí
  copia para `targetsDir` (ou para `<saida>`). `lerSaida` lê stdout **e** stderr juntos, sem ANSI; a linha `Exported`
  casa o nome do arquivo inteiro (`y2F4` não casa `…/y2F4k.png`); o erro se atribui pelo `Export(["<id>"]` que a linha
  `[ERROR]` repete; com `Exported` e erro para o mesmo id, vale o erro. Id que falha: `✗ <id> — <motivo>` (o motivo
  contém o `Failed to find a node with id <id>`; erro de outro tipo leva a linha `[ERROR]` dele), o alvo antigo fica, e
  o comando sai 1. `html` que falha: `✗`, `<saida>` antiga intacta, saída 1. `--group` que não existe: erro com o nome
  do grupo. `[lógica]` entrada: `lerSaida(texto, ids)` em `pen.ts`.
- **C-9** · falha da sessão: sem login, a mensagem da CLI literal (`Authentication required. Run "pen login" or set
  PEN_CLI_KEY …`) e saída 1; `pen` não encontrado, `pen não encontrado: npm i -g @pen.dev/cli (ou PEN_BIN)` e saída 1;
  prazo (60 s + 10 s por id) estourado: **a árvore** do processo morre (`taskkill /PID <pid> /T /F` no Windows,
  `kill()` fora dele), nenhum `node.exe` fica, a pasta temporária sai num `finally`, e os ids sem resultado saem
  `✗ … prazo`. · lista §11 ("Trava solta em todo sinal, mas sem prazo"); achado novo da pré-revisão (shim `.cmd`).
- **C-10** · caminho do Windows: `config.pen`, a pasta e a saída vão com `/` antes de montar a linha, e a linha é
  `execute(${JSON.stringify({ input })})` com os argumentos do `Export` por `JSON.stringify`; um caminho com `\`,
  espaço, apóstrofo e `ção` sai numa linha que a CLI aceita, sem `\n` nem `\r`. `[lógica]` entrada: `linhaDoExport(ids, formato, destino)` em `pen.ts`.
- **C-11** · com o app Pen fechado e com ele aberto em outro `.pen`, o export de um nó sai com os mesmos bytes (o
  desenho é o do `.pen` da worktree).
- **C-12** · régua: `bun fidelity --group <g>` antes (alvos da `main`) e depois de `bun fidelity:pen export --group
  <g>`, para `hub-preaprovacao` e `correspondente`: o mesmo passa/reprova por nó (antes, medido em 23/10:
  `hub-preaprovacao` TFrcJ 0,9678 e UDoEj 0,991 ✓, y2F4k e RhGrt "a story não renderizou nada", da `main`;
  `correspondente` 12/12 ✓, tiles ✗0); o placar de cada nó, antes e depois, vai ao relatório. Deriva de serrilhado que
  vire reprovação entra no relatório e na lista §8 (#319), nunca calada na allowlist. Os PNGs reexportados **não** são
  commitados (`git checkout design/telas`): sem mudança de desenho, alvo não muda.
- **C-13** · texto (o literal de cada um está na T4 do plano): `CLAUDE.md:130-131` deixa o "com o app Pen aberto";
  o cabeçalho do `pen.ts` descreve a CLI, o `--out` temporário, o resultado por id, o prazo que mata a árvore, o login
  e o `PEN_BIN`; o cabeçalho do `playwright.config.ts` descreve `PLAYWRIGHT_PORT` (padrão 3100, a 3101 da API de mentira
  fixa, percurso e api-real fora e por quê, passos de 10 entre frentes) e corrige "O CI não roda e2e" (o `ci.yml:121-129`
  roda `site:test-e2e`, `test:e2e:2fa` e `test:e2e:celular`); o do `playwright.celular.config.ts` diz a porta +2.

## Matriz de estados

| Ação | Momento | Hoje | Depois | Critério |
|---|---|---|---|---|
| `playwright test` (principal) | ao abrir, porta livre | sobe na 3100 | sobe na variável ou 3100 | C-1 |
| | ao abrir, porta tomada por outra worktree | reaproveita em silêncio | com a variável: falha alto; sem ela: como hoje | C-3, C-6 |
| | variável inválida | — | erro na carga do config, com o valor | C-2 |
| | `--list` | só `*.spec.ts` existem | `portas.test.ts` existe e fica de fora | C-5 |
| `test:e2e:celular` | ao abrir | 3102 | variável + 2 | C-4 |
| `fidelity:pen export` | ao abrir, app fechado | "Pencil MCP encerrou" | exporta | C-7, C-11 |
| | ao abrir, app em outro `.pen` | "✓" com o desenho errado | exporta o do repo | C-11 |
| | ao abrir, app aberto **neste** `.pen` com edição não salva | exportava o que estava na tela | exporta o salvo em disco e **avisa** que o app está aberto ("salve antes") | D-11 (revisão final, aberta) |
| | sem login / sem `pen` | — | mensagem e saída 1 | C-9 |
| | durante | um `execute` por id, 2,5–3 s de espera cada | uma sessão, um `execute` por id | C-7 |
| | id inexistente no meio do lote | erro derruba o lote | `✗` daquele id, o resto segue, saída 1 | C-8 |
| | sucesso | `✓` por `existsSync` (passa com o alvo velho) | `✓` só com arquivo novo na pasta temporária | C-8 |
| | falha depois de gravar parte | — | os `✓` copiados, os `✗` mantêm o alvo antigo, saída 1 | C-8 |
| | prazo | 120 s por resposta | 60 s + 10 s por id, mata o processo | C-9 |
| | o `.pen` do repo | intacto (o MCP não grava) | intacto (`--out` temporário) | C-7 |
| `fidelity:pen html` | sucesso | MCP | CLI, mesmo caminho | C-7 |
| | id inexistente, `<saida>` velha no lugar | — | `✗`, a velha intacta, saída 1 | C-8 |
| | prazo | — | a árvore morre, nenhum `node.exe` fica | C-9 |

## Decisões

| # | Decisão | Decidido por |
|---|---|---|
| D-1 | Nome `PLAYWRIGHT_PORT`, o que a tarefa sugere e o "Pronto quando" usa | fonte (tarefa) |
| D-2 | A API de mentira fica na 3101 em todas as portas | advisor, 23/10 (nada escuta nela) |
| D-3 | Com a variável definida, `reuseExistingServer: false` | advisor, 23/10 (porta explícita = servidor próprio; o defeito era o silêncio) |
| D-4 | Percurso e api-real ficam fora | advisor, 23/10 (a trava da 5437 já os põe em fila) |
| D-5 | Celular entra, na variável + 2 | advisor, 23/10 (trivial; mantém a 3102 do padrão e não colide com a principal na mesma frente) |
| D-6 | Reexportar e medir os grupos `hub-preaprovacao` e `correspondente`, sem commitar os PNGs | advisor, 23/10 (o menor grupo do site fora de `falhas-conhecidas.md`: o `perfil` tem o `ANxCt`, que já reprova na `main`; lista §8, #319); orquestradora, 23/10: o `correspondente` entrou porque a B16 não renderiza na `main` e deixava só 2 nós úteis |
| D-8 | Ambiguidades do oráculo: espaço é erro (sem `trim`); `03150` vale 3150; 1024–65533 inclusivo; erro vence `Exported` no mesmo id | orquestradora, 23/10 (o defeito da tarefa é o "✓" falso: na dúvida, `✗`) |
| D-9 | Prazo mata a árvore por `taskkill /T /F` no Windows | ts-revisor (pré-revisão), 23/10, medido |
| D-11 | O export lê o `.pen` salvo; com o app Pen aberto, imprime um aviso ("o app Pen está aberto: o export usa o `.pen` salvo em disco; salve no app antes"), sem recusar (o app pode estar em outro arquivo); o `CLAUDE.md` diz para salvar antes | orquestradora, 23/10 (P2 da revisão final aberta: a fonte do export ≠ a tela) |
| D-10 | A 3101 é recusada como porta do site; a 3099 (Storybook do celular na 3101) fica aceita | orquestradora, 23/10: os specs de `e2e/storybook/**` só interceptam `**/dwhub/login**` (`celular.spec.ts:252,280`, medido pelo revisor rolante) |
| D-7 | Os testes novos rodam no portão da task, não no CI (nenhum runner pega `e2e/` nem `tests/fidelity`) | advisor, 23/10 (como o `trava.test.ts` do app) |

## Entregas

Uma PR, uma frente (o código todo cabe em ~300 linhas, e as duas partes não entregam nada que espere a outra).
Recursos: e2e nas portas 3150 e 3160 (C-6; `netstat -ano | grep -E ':3150|:3160'` vazio antes), a segunda worktree da
prova é `C:/Users/detup/Desktop/Trabalho/dw-aprova-103-a2` (detached no commit da frente, apagada no fim); a CLI
`pen` e a régua **em fila**, nunca juntas (navegador sem cabeça: um); a T6 toma **dois** navegadores e dois `next dev`
por natureza, numa leva só dela, sem nada pesado ao lado; nenhum banco.

## Pré-revisão do plano (ts-revisor, modo plano, 23/10)

1 P1 e 9 P2, todos aceitos e já no plano e nesta spec:

1. P1 · o prazo não matava o `node.exe` neto do `pen.cmd` → C-9 com `taskkill /T /F`, `finally` e teste (D-9).
2. stdout e stderr → `lerSaida` lê os dois, sem ANSI, com fronteira de nome e atribuição pelo `Export(["<id>"]`; o
   fixture sai de um `Bun.spawn` em pipe (C-8).
3. o `tsc` da raiz já sai 2 na `main` (4 erros em `node_modules/.bun/bun-types`) → o portão conta só `error TS` fora
   de `node_modules`.
4. os manuais da T2 reexportariam o `y2F4k` do grupo medido → usam o `K7gs1h` (`acesso`) e um nó do app.
5. a T6 roda dois navegadores → leva própria.
6. `Depende de:` sem consumo → a T6 roda também o celular na 3152 (consome a T3); a T4 passa a depender de T1–T3
   porque leva os cabeçalhos.
7. o C-13 sem task que o confira → os três cabeçalhos vão à T4, com o texto literal; a frase "O CI não roda e2e" é
   corrigida.
8. o `html` sem critério de falha → no C-8 e na matriz.
9. o vermelho do C-6 "juntas" não reproduzia → em sequência.
10. inventário: o consumidor do app e a "auditoria" → no inventário.

Achado novo para a lista (§11, depois de a PR ter número): processo filho por shim `.cmd` no Windows; `kill()` não
alcança o neto. Outra ocorrência a conferir, fora desta PR: `packages/app/e2e/rodar.ts:69-70`.
