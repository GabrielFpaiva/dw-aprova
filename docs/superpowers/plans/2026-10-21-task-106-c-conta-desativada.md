# Task 106, PR C — conta desativada entra e só vê o aviso

**Spec:** `docs/superpowers/specs/2026-10-21-task-106-ajustes-do-pablo-design.md`, frente C (C-C1 a C-C15, D-2, D-3) e a
matriz "qualquer tela do Hub com a conta desativada". Subtask [106.9](https://app.clickup.com/t/86e3uewfz). Branch
`feat/task-106-c-conta-desativada` a partir de `docs/task-106-spec`; worktree `../dw-aprova-106-c`; schema
`dw_aprova_106_c` (`packages/api/.env.test.local` copiado da pasta principal trocando só o `search_path`; migrar com
`bun --env-file=.env.test.local scripts/migrar-no-schema.ts`); e2e na porta **3200**. Se a PR A mexer no `dw-hub.pen`,
**A entra antes de C** e o script da C roda de novo sobre o pen da `main`.

## Restrições

- API e site na mesma PR; a ordem de deploy e o sintoma de cada ordem vão no corpo (C-C14).
- Teste antes da implementação com o middleware e o `Router` de verdade (C-C2).
- Import de token de DI com o `biome-ignore` do `CLAUDE.md`.
- Testes da API só de dentro de `packages/api`, pela bateria (`bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts
  <áreas>`), uma por vez na máquina.

## Task C1 · A API distingue a conta desativada (106.9)

**Agente:** ts-implementador (API) · **Modelo:** opus — o caminho de autenticação de toda rota.
**Portão:** `cd packages/api && bun x tsc -p tsconfig.json --noEmit` · biome nos tocados · bateria
`shared/http shared/auth equipe` (e as áreas que o grep abaixo apontar).
**Files:** `packages/api/src/shared/http/middlewares/Authentication.ts` (+ `Authentication.test.ts`),
`shared/types/Handler.ts`, `shared/types/ExecutionContext.ts`, `shared/types/HonoEnv.ts` (a marca no contexto),
`shared/auth/AuthErrors.ts`, `shared/http/Router.ts` (`ERROS_DE_ACESSO`; `registrarAcessoNegado` com a marca quando não
há `usuario`, `:107-108`), `shared/auth/RegistroDeAcessoNegado.ts` (se a assinatura pedir), `estoque/usecases/index.ts`
(`exigirContaOuApp`, `:98`) e os mapas de erro das três rotas que o usam, `estoque/handlers/Estoque.http.test.ts`, um
teste de rota no padrão de `Router.aal2.test.ts`; os comentários de `Authentication.ts:46-53` (C-C16).
**Interfaces:** contexto com `contaDesativada?: { id: string; papel: Papel }`; erro `CONTA_DESATIVADA` → 403
`{ error: 'CONTA_DESATIVADA' }`.
**Critérios:** C-C1 a C-C7, C-C2b, C-C15, a parte da API da C-C16. Vermelho: `Authentication.test.ts:91-98`, um
`GET /equipe/me` do desativado e um `GET /empreendimentos-admin/:id` do Gerente desativado, que hoje dão 401.
**Sítios:** os consumidores de `criarAutenticacao` (`Estoque.http.test.ts`, `regra/handlers/rotas.test.ts`,
`Router.aal2.test.ts`, `Authentication.test.ts`, `IdentidadeDeCliente.test.ts`) e o `App.ts` passam sem mudar o que
afirmam; `grep -rn "ativo: false" packages/api/src --include=*.test.ts` e confira cada teste que afirma 401 de inativo.

## Task C2 · O site leva o desativado ao aviso (106.9)

**Agente:** ts-implementador (tela) · **Modelo:** opus — guarda de rota e sessão.
**Portão:** `cd packages/site && bun test lib/auth lib/hub` · `bun test app` · `bun test components` · tsc · biome.
**Files:** `packages/site/lib/hub/api.ts` (o 403 `CONTA_DESATIVADA` → `location.replace`, uma vez, no `chamarApi` `:153` e no
`buscarArquivo` `:228`, com a trava de "saindo" do 401; nunca na própria `/dwhub/conta-desativada`; o comentário
`:79-81`), `lib/auth/sair.ts` (o comentário `:30-33`), `components/hub/EstadoDaTela.tsx` (o comentário `:58`), `lib/hub/falhas.ts`
(o código não cai no "sem permissão"), `app/dwhub/(protegido)/layout.tsx` (sem nova tentativa para esse erro),
`app/dwhub/(protegido)/PortaProvisoria.tsx`, `app/dwhub/sem-permissao/page.tsx`, a página nova
`app/dwhub/conta-desativada/page.tsx` (+ o componente de apresentação e a story com `parameters.fidelity = { pen }`),
`lib/hub/rotasDoHub.test.ts`, testes unitários de cada um. A página nova lê `/equipe/me` por `fetch` próprio (como
`sem-permissao/page.tsx:74-84`) e o e-mail da sessão do Supabase no navegador (D-13).
**Interfaces:** consome o 403 `CONTA_DESATIVADA` de C1 (pode andar em paralelo: o contrato está fixo aqui).
**Critérios:** C-C8 a C-C12, a parte do site da C-C16, a matriz da spec linha a linha (inclusive "ao abrir o próprio
aviso", com teste de que a página não redireciona para si mesma).
**Sítios:** todo `fetch` de `/equipe/me` fora do `chamarApi` (`grep -rn "equipe/me" packages/site --include=*.ts*`).

## Task C3 · Desenho e régua da tela (106.9)

**Agente:** ts-implementador (tela) · **Modelo:** sonnet (padrão).
**Portão:** `PENCIL_MCP_BIN=… bun fidelity --group acesso` sai 0.
**Files:** `design/dw-hub.pen` (nó novo a partir de `GHKRH`), `ferramentas/pen/106-c-conta-desativada.*`,
`design/telas/<id novo>.png`, `fidelity.config.json` (o id no grupo `acesso`).
**Critérios:** C-C13. Antes de C2 fechar a story (o desenho é a fonte da tela).

## Task C4 · e2e da conta desativada

**Agente:** ts-testador-e2e · **Modelo:** sonnet (padrão).
**Portão:** o spec novo verde na porta 3200; `sair.spec.ts`, `erros-e-vazio.spec.ts`, `sem-permissao.spec.ts` e
`duas-etapas.spec.ts` seguem verdes.
**Files:** `packages/site/e2e/conta-desativada.spec.ts` (novo, com o mock do Supabase e da API: login aceito,
`/equipe/me` 403 `CONTA_DESATIVADA` → o aviso com o e-mail da sessão; o aviso não recarrega sozinho; "Sair" → login;
reativada → `/dwhub`; uma escrita recebendo o 403 no meio de uma tela; a tela do estoque do Gerente),
`e2e/erros-e-vazio.spec.ts:74-93` (renomear: é sessão revogada ou perfil inexistente — C-C16).
**Critérios:** o aceite do ClickUp e C-C8, C-C12, C-C16; a 390 px sem rolagem lateral.

## Ordem

C3 → C1 e C2 em paralelo (o contrato está na spec) → C4.
