# Plano · task 104 · Falhas da main que atrapalham toda PR

Spec: `docs/superpowers/specs/2026-10-23-task-104-falhas-da-main-design.md`. Uma PR (D-8), branch
`fix/task-104-falhas-da-main`, worktree `C:/Users/detup/Desktop/Trabalho/dw-aprova-104`, schema `dw_aprova_104_a`
(Postgres local 5440, `packages/api/.env.test.local`). Executores de API em paralelo: um schema cada
(`dw_aprova_104_a_<n>` num `.env.test.104-<n>.local`, migrado com `scripts/migrar-no-schema.ts`). Sem porta de e2e (nada
de e2e nesta task). Régua e pen em fila (um navegador sem cabeça por vez).

Tasks: **11** — T1, T2, T3, T4, T5, T6a, T6b, T6c, T8a, T8b no repo, T7 fora (a T6c entrou na execução). Levas (pelo `Depende de:`): **1** = T1, T3,
T5, T6a, T8a, T8b (independentes, arquivos disjuntos) · **2** = T2 (T1), T4 (T3, T5), T6b (T6a) · **3** = T7 (fora do
repo, depois da PR). Schemas: T5 `_1`, depois T4 `_1`; T8a `_2`; T8b `_3`.

---

### T1 · Helper único do mock de `next/navigation`

**Agente:** ts-implementador (tela) · **Modelo:** sonnet: o helper é pequeno, mas 32 arquivos com valores diferentes
(convite com `consulta` mutável e `push`) pedem atenção a cada um.
**Depende de:** nada.
**Files:**
- novo `packages/site/lib/testes/navegacao.ts` (`mockarNavegacao`) e `packages/site/lib/testes/navegacao.test.ts`;
- os 32 arquivos da spec, § Inventário › Site › "Mocks de `next/navigation`" (cada `mock.module('next/navigation', …)`
  vira `mockarNavegacao({ … })` com os mesmos valores; o `await import(...)` depois do mock fica como está).
**Interfaces:**
```ts
// packages/site/lib/testes/navegacao.ts
export type OpcoesDaNavegacao = {
	pathname?: string                         // padrão '/dwhub'
	router?: Record<string, unknown>          // padrão {}
	searchParams?: () => URLSearchParams      // padrão () => new URLSearchParams()
}
export function mockarNavegacao(opcoes?: OpcoesDaNavegacao): void
```
O mock é `{ ...real, usePathname, useRouter, useSearchParams }`, com `real` importado do `next/navigation` no topo do
helper (todas as exportações: `notFound`, `redirect`, `useParams`…).
**Critérios:**
- C-1 · `navegacao.test.ts`: toda chave do `next/navigation` real existe no objeto que o helper registra (exponha a
  montagem do objeto numa função `moduloDaNavegacao(opcoes)` para testar sem registrar). Vermelho: tirar o `...real`.
- C-2 · `navegacao.test.ts`: varre `app/`, `lib/`, `components/` (`*.test.ts`, `*.test.tsx`) e falha listando os arquivos
  que casam ``mock\.module\(\s*['"`]next/navigation``, fora de `lib/testes/navegacao.ts` e do próprio
  `navegacao.test.ts`. Vermelho: devolver um arquivo ao mock direto, rodar, ver o nome dele na falha, desfazer.
- C-3 · `bun test --randomize --seed=2156484903 ./components ./lib` (hoje 5 falhas) e `bun test ./app ./lib ./components`
  (hoje 53) com 0 falhas; mais três `--randomize` sem seed, com os seeds no relato.
**Portão:** `cd packages/site && bun test lib/testes && bun test --randomize --seed=2156484903 ./components ./lib && bun test ./app ./lib ./components && bun x tsc --noEmit && bun x biome check --diagnostic-level=error lib/testes app components lib/hub/mensagensDeAcao.test.ts`

### T2 · Alvo `test` do nx do site por caminho

**Agente:** ts-implementador (tela) · **Modelo:** haiku: uma linha de config e a prova.
**Depende de:** T1 (com `./app` primeiro, a ordem expõe o vazamento que a T1 fecha).
**Files:** `packages/site/project.json:25-26` (o comando, e `{projectRoot}/next.config*.ts` nos `inputs`, senão o cache
do nx serve resultado velho quando ele muda).
**Critérios:**
- C-4 · o comando vira `bun test ./app ./lib ./components ./next.config.test.ts` (o `next.config.test.ts` não rodava em
  alvo nenhum; passa sozinho, 5 testes); `bun x nx run site:test --skip-nx-cache` (da raiz da
  worktree; o site não lê o `.env` da raiz para nada que trunque) sai 0 e a saída não tem nenhuma linha com `e2e`.
  Vermelho: com o comando antigo, `Playwright Test did not expect test.describe()` e exit 1.
**Portão:** `bun x nx run site:test --skip-nx-cache` (exit 0, `grep -c e2e` = 0 na saída).

### T3 · Apoio `soCom(recurso)` da API

**Agente:** ts-implementador (API) · **Modelo:** sonnet: regra de três ramos com CI, sem banco nos testes dela.
**Depende de:** nada.
**Files:** novo `packages/api/tests/support/recursos.ts` e `packages/api/tests/support/recursos.test.ts`;
`packages/api/tests/support/index.ts` (reexporta).
**Interfaces:**
```ts
// packages/api/tests/support/recursos.ts
export type Recurso = 'schema auth' | 'pg_cron' | 'Supabase local'
export function temRecurso(recurso: Recurso): Promise<boolean>   // sonda memoizada por recurso
// `caminho` = import.meta.path do arquivo de teste (chave do aviso único)
export function soCom(
	recursos: Recurso | Recurso[], caminho: string,
): Promise<{ describe: typeof describe; it: typeof it }>
// núcleo testável, sem sonda nem ambiente reais (o bun 1.4.3 não espia describe.skip/it.skip: injete falsos):
export function escolher(
	faltando: Recurso | undefined, caminho: string, ci: string | undefined,
	base?: { describe: typeof describe; it: typeof it },   // padrão: os do bun:test
	avisar?: (linha: string) => void,                        // padrão: console.warn
): { describe: typeof describe; it: typeof it }
```
Os wrappers repassam `...args` (o prazo do `it` é o 3º argumento).
Sondas: `schema auth` = `select to_regclass('auth.users') is not null`; `pg_cron` = `select to_regclass('cron.job') is
not null` (pelo `db` de `@shared/db/drizzle`); `Supabase local` = `fetch(process.env.SUPABASE_URL, { signal:
AbortSignal.timeout(2000) })` resolvido com qualquer status = presente, rejeitado = falta. O comentário do arquivo diz o
porquê (task 104: falha da `main` que custava 8–25 min por PR; o pulo nunca vale no CI).
**Critérios:**
- C-5 `[lógica]` · `escolher` (função de entrada): nada faltando → `base` como veio, com ou sem CI; algo faltando e
  `ci` vazio/indefinido → wrappers que chamam `base.describe.skip`/`base.it.skip` com o título
  `<título> · pulado (falta <recurso>)` e os outros argumentos repassados, e `avisar('PULADO (falta <recurso>): <caminho>')`
  uma vez por caminho; algo faltando e `ci` não vazio → lança `Error('O CI precisa de <recurso> (<caminho>): o teste não
  pode ser pulado aqui.')`. `soCom` sonda os recursos na ordem e passa o primeiro que falta. `recursos.test.ts` cobre os
  três ramos, o título, o repasse do prazo e o aviso único (dois `it` pulados no mesmo caminho, um aviso), com falsos
  injetados. Vermelho: trocar o ramo do CI por um pulo e ver o teste falhar.
**Portão:** `cd packages/api && bun test tests/support/recursos.test.ts && bun x tsc -p tsconfig.json --noEmit && bun x biome check --diagnostic-level=error tests/support`

### T4 · Os testes que precisam do recurso usam `soCom`

**Agente:** ts-implementador (API) · **Modelo:** haiku: aplicação mecânica de uma interface pronta a sítios listados.
**Depende de:** T3 (`soCom`, `tests/support/recursos.ts`) e T5 (o mesmo `migracaoDono.test.ts`, outras linhas).
**Files / Sítios** (spec, § Inventário › API): `src/equipe/migracaoDono.test.ts:72`, `:92` (dois `it`);
`src/equipe/papelNoAuth.test.ts:25` (`describe`); `src/equipe/usecases/ConviteFimAFim.test.ts:23` (`describe`);
`src/shared/auth/SupabaseContasDeAcesso.test.ts:20` (`describe`, `['Supabase local', 'schema auth']`);
`src/shared/storage/DocumentoStorage.test.ts` (só os testes que usam a rede, spec C-6: o `contrato` recebe o `it` a usar
nos 11 testes de rede e mantém o `it` normal nos 3 de `CHAVE_INVALIDA`; no "bucket privado", `:204`, os 4 que chamam o
Storage pulam e o "exige a configuração…" roda); `src/shared/db/drizzle/schema/rotinas.constraints.test.ts:138` (`it`).
`ConviteFimAFim` também com `['Supabase local', 'schema auth']`. Padrão no topo do arquivo:
`const auth = await soCom('schema auth', import.meta.path)` e `auth.it(…)`.
**Critérios:**
- C-6 · cada sítio usa `soCom` e só ele; os outros testes desses arquivos rodam como hoje.
- C-7 · no schema `_1`: os 6 arquivos saem 0, com exatamente 27 `skip` no resumo (auth 3, Supabase local 23, pg_cron
  1) e uma linha `PULADO (falta …): <caminho>` no stderr por arquivo; com `CI=true` na frente do comando, cada um dos 6
  falha com `O CI precisa de …`. Relato com as contagens por arquivo.
**Portão:** `cd packages/api && bun --env-file=.env.test.104-1.local test src/equipe/migracaoDono.test.ts src/equipe/papelNoAuth.test.ts src/equipe/usecases/ConviteFimAFim.test.ts src/shared/auth/SupabaseContasDeAcesso.test.ts src/shared/storage/DocumentoStorage.test.ts src/shared/db/drizzle/schema/rotinas.constraints.test.ts` (0 fail, 27 skip) e o mesmo com `CI=true` (6 arquivos com o erro do C-5), mais `bun x tsc -p tsconfig.json --noEmit` e o biome nos arquivos.

### T5 · Testes que falhavam por defeito próprio passam sem o recurso

**Agente:** ts-implementador (API) · **Modelo:** sonnet: três testes de banco e de corrida; mudar a montagem sem mudar o
que eles provam.
**Depende de:** nada.
**Files:** `src/equipe/migracaoDono.test.ts:120-138`; `src/equipe/migracaoGerente.test.ts:45-47`;
`src/equipe/usecases/DesativarUsuario.corrida.test.ts:115`, `:445` (e o import de `semearContaDeAcesso`);
`src/documento/usecases/ConfirmarAnexo.corrida.test.ts:53-69`. (O `migracaoDono.test.ts` também é da T4: por isso a
T4 espera a T5.)
**Critérios:**
- C-8 · as duas cópias da URL fazem `url.searchParams.delete('options')` com o comentário "o `search_path` da frente
  (schema próprio) não existe no banco descartável". Passam no local: migracaoDono "sem o schema auth", migracaoGerente
  "no Auth, o claim DONO vira GERENTE…" e "sem o schema auth". Vermelho: sem o `delete`, `nenhum esquema foi
  selecionado`.
- C-9 · os dois inserts crus viram `semearContaDeAcesso(id)`; os dois testes passam no local. Vermelho: o insert cru de
  volta → `relation "auth.users" does not exist`.
- C-10 · o 1º `describe` registra `MockDocumentoStorage` (como `:116-120`); o comentário de `:52-56` diz que quem
  serializa as duas chamadas é a trava da negociação (`IniciarAnexo.ts:72`, antes do `findVivoDoTipo` de `:138`), que o
  índice `documento_tipo_vivo_unico` é a última defesa e que o storage só entra depois da transação (`:226`); "dois anexos
  simultâneos…" passa 3 de 3 no local. Vermelho: sem o registro, `FALHA_NO_ARMAZENAMENTO` nas duas chamadas.
**Portão:** `cd packages/api && bun --env-file=.env.test.104-1.local test src/equipe/migracaoDono.test.ts src/equipe/migracaoGerente.test.ts src/equipe/usecases/DesativarUsuario.corrida.test.ts src/documento/usecases/ConfirmarAnexo.corrida.test.ts` (só as falhas que a T4 pula, se ela ainda não entrou) e `bun x tsc -p tsconfig.json --noEmit`, biome nos arquivos.

### T6a · Pen: o "Sair" da gaveta (`qzOpN`) e a legenda do G05 (`RbIGx`)

**Agente:** orquestradora (o desenho e o export dos alvos são dela: `ts-orquestrar` Princípio 1 e o overlay do
implementador de tela) · **Modelo:** —. A régua dos grupos sai num `ts-verificador` (haiku) depois da T6b.
**Depende de:** nada.
**Files:** `design/dw-hub.pen`; `design/telas/qzOpN.png`, `design/telas/RbIGx.png`; script do pen guardado em
`C:/Users/detup/Desktop/Trabalho/metodo-tres-saberes/projetos/dw-aprova/ferramentas/pen/pen-104-*.txt`. Pen só pela CLI
(`penx.sh`), nunca `bun fidelity:pen export`; `PENCIL_MCP_BIN` do `projeto.md` para a régua.
**Critérios:**
- C-11 · `qzOpN`: a `nav` `UJx2I` cresce e ganha o "Sair" (ícone de saída e texto na cor de perigo, como o `Navbar.tsx`
  desenha na gaveta, posição medida no DOM da story `hub-corretor-navbar-no-celular--gaveta-aberta`), com variáveis do
  pen. `bun fidelity --group corretor` sai 0.
- C-12 · `RbIGx`: os itens que a tela marca "· fixo por enquanto" ganham a legenda no pen; as entradas do `RbIGx` saem
  da allowlist; `bun fidelity --group admin` sai 0. Fallback (D-7): se o C-13 achar deriva, a allowlist fica e ganha
  (1260,480) com o mesmo `why` e a deriva dita.
- C-13 · os dois PNGs novos comparados com os da `main` (`git show origin/main:design/telas/<id>.png`): 0 pixels
  diferentes fora da caixa do que mudou, ou a deriva medida no relato.
**Portão:** `PENCIL_MCP_BIN=… bun fidelity --group corretor` e `--group admin` (exit 0, em fila, pelo verificador depois
da T6b), e o script de diff do C-13.

### T6b · A allowlist do `RbIGx` sai

**Agente:** ts-implementador (tela) · **Modelo:** haiku: apagar uma entrada e o comentário dela.
**Depende de:** T6a (só se o C-13 não achar deriva; com deriva, vale o fallback do D-7: a entrada fica e ganha (1260,480)).
**Files:** `scripts/fidelity/allowlists.ts:9-26`; o comentário de `packages/site/components/hub/gerente/RegrasOperacionais.tsx:45-49`
("É divergência declarada contra o pen." passa a "O pen desenha a legenda desde a task 104.", L-79). A spec de 23/09 é
histórica e fica.
**Critérios:** C-12 (a parte da allowlist e o texto que descreve a divergência).
**Portão:** `bun test scripts/fidelity` e o biome no arquivo; a régua `admin` é do verificador.

### T6c · Pen: a G04 (`ANxCt`) alcança a tela

Entrou na execução: o `ANxCt` da tabela da task é do grupo `perfil`, e lá reprovava com 40 tiles.
**Agente:** orquestradora (pen e export) · **Modelo:** —.
**Depende de:** nada.
**Files:** `design/dw-hub.pen`, `design/telas/ANxCt.png`; scripts `ferramentas/pen/pen-104-anxct-alertas.txt` e
`pen-104-anxct-altura.txt`.
**Critérios:** C-17, C-13 (deriva).
**Portão:** `bun fidelity --group perfil` (exit 0).

### T8a · Os testes de papel da #343 provam a regra nova

**Agente:** ts-implementador (API) · **Modelo:** sonnet: sete testes de autorização; a regra nova vem do diff da #343, e
cada teste tem de manter a recusa de quem continua de fora.
**Depende de:** nada.
**Files:** `src/hub/usecases/NovaNegociacao.test.ts`, `src/hub/usecases/SimulacaoDoCorretor.test.ts`,
`src/interesse/usecases/InteresseUsecases.test.ts`, `src/negociacao/usecases/AbrirNegociacaoDireta.test.ts`,
`src/negociacao/usecases/IniciarNegociacao.test.ts`, `src/negociacao/usecases/NegociacaoUsecases.test.ts`,
`src/visita/usecases/VisitaUsecases.test.ts` (só os testes da tabela da spec, § "Bateria da API inteira"). A regra:
`git show 510ba159` (o commit da #343) — o `papeis` de cada usecase.
**Critérios:**
- C-15 · cada teste "o Gerente não…/só o corretor…" vira "o Gerente também… (#343); o correspondente não", com o
  título igual ao corpo; o Gerente passa da checagem de papel (chega ao resultado ou à regra seguinte, como o
  `FINANCIAMENTO_SO_PELA_SINALIZACAO` do `AvancarEtapa`, afirmado), e o papel que segue de fora recebe `NAO_AUTORIZADO`.
  Vermelho: tirar o `GERENTE` do `papeis` de um dos usecases (sem commitar) e ver o teste novo falhar; desfazer. O teste
  afirma só que o Gerente passa da checagem de papel, nunca o estado que resulta (por exemplo a negociação com o id do
  Gerente no lugar do corretor): resultado estranho nesse caminho é observação para a PR (D-9), não asserção.
**Portão:** `cd packages/api && bun --env-file=.env.test.104-2.local test <os 7 arquivos>` (0 fail), `bun x tsc -p tsconfig.json --noEmit`, biome nos arquivos.

### T8b · A causa do `IniciarNegociacao.corrida`

**Agente:** ts-implementador (API) · **Modelo:** sonnet: investigação de corrida com bisect; decide entre teste velho e
defeito de código pela regra do D-9.
**Depende de:** nada.
**Files:** `src/negociacao/usecases/IniciarNegociacao.corrida.test.ts` (só se o teste estiver velho por decisão
registrada). Bisect numa worktree descartável própria (`git worktree add --detach
C:/Users/detup/Desktop/Trabalho/dw-aprova-104-bisect <sha>` e `bun install` nela; a `dw-aprova-base-main` é de todas as
frentes), com o `packages/api/.env.test.104-3.local` copiado para lá (schema `dw_aprova_104_a_3`; migrar de novo a cada
passo do bisect que mude migration). No fim, `git worktree remove --force` dela.
**Critérios:**
- C-16 · causa medida: 3 rodadas no `_3` (determinística ou não), o commit que a introduziu (`git bisect` entre `de66a7bc`
  e `2f3d44b8`, ou mais atrás) e o porquê. Teste velho por decisão registrada (spec ou PR, citada) → o teste se alinha e
  passa 3 de 3; defeito de código → nada muda no repo, e o relato traz a entrada mínima e o arquivo:linha da causa.
**Portão:** `cd packages/api && bun --env-file=.env.test.104-3.local test src/negociacao/usecases/IniciarNegociacao.corrida.test.ts` 3× (o resultado, verde ou a falha da causa).

### T7 · Fora do repo (orquestradora, depois da PR)

**Agente:** orquestradora · **Modelo:** —.
**Depende de:** T1–T6b, T8a, T8b (os números finais).
**Files:** `metodo-tres-saberes/projetos/dw-aprova/falhas-conhecidas.md`, `contexto.md` (§3 Gerente depois da #343, e "O
que entrou" com a #343 e a #345), `projeto.md` (portão "testes do site") e os
overlays `agentes/implementador-tela.md` e `agentes/verificador.md` (tirar "captura trava" e "components com lib vaza");
`C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts` (soma `skip`, lista as linhas `PULADO (falta …)` no resumo).
**Critérios:** C-14.
**Portão:** a bateria das áreas `src/equipe src/shared src/documento` no schema da frente imprime `skip` e os pulados.

---

## Pré-revisão do plano

`ts-revisor` em modo plano, 23/10 (opus, 41 chamadas): nenhum P1, sete P2, todos aceitos e aplicados na spec e aqui —
DocumentoStorage pulava 19 e não 15 (agora só os testes de rede); "8 arquivos" eram 6; o bun 1.4.3 não imprime o título
do teste pulado num pipe (a prova passa a ser a linha `PULADO` no stderr e o `N skip`); `describe.skip` não se espia (o
`escolher` recebe falsos injetados; chave do aviso é `import.meta.path`); o comentário do C-10 dizia que o índice
serializa, quando é a trava da negociação; `SupabaseContasDeAcesso` e `ConviteFimAFim` precisam também do schema `auth`
(D-10); a regex do C-2 cobre aspas e crase e exclui o próprio helper. Achados novos: os testes que passam calados em
forma de `if`/`skipIf` sem nome (fora desta task, listados na spec) e o `next.config.test.ts` que nenhum alvo rodava
(entra no alvo, D-5). Medido e ok pelo revisor: o `import * as real` do helper fecha o vazamento (o `mock.module` remenda
o módulo carregado em lugar); `describe.skip` depois de top-level await; o `throw` com `CI=true`; o `delete('options')`.
Depois da pré-revisão entraram a T8a e a T8b (a bateria inteira da linha de base terminou e mostrou a #343, D-9).
