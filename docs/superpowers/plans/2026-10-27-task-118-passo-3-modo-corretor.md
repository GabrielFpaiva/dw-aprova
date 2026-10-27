# Plano · Task 118 passo 3: o modo corretor da gerente

Spec: `docs/superpowers/specs/2026-10-27-task-118-passo-3-modo-corretor-design.md`. Uma PR (sem migration, sem flag; o site
tolera a API velha pelo `podeAtuarComoCorretor`). Frente `dw-aprova-118-b` (worktree irmã), Postgres local da 5437 para a
integração da API (`tests/setup.ts` recusa banco que não seja local). O schema por frente do `projeto.md` é do Railway
(máquina do Pablo); aqui a 5437 é dividida com outras worktrees: as baterias desta frente rodam uma por vez, e uma falha de
dado alheio se confere rodando de novo sozinha. e2e na porta 3150.

## T1 · API: o papel efetivo e o `/equipe/me`

- **Agente:** ts-implementador (API). **Modelo:** opus: a regra mexe na autenticação de toda requisição.
- **Portão:** `cd packages/api && bun test src/shared/http/middlewares/Authentication.test.ts src/shared/auth src/equipe/usecases/MeuPerfil* src/equipe/handlers && bun x tsc -p tsconfig.json --noEmit`.
- **Files:** `src/shared/auth/AuthenticatedUser.ts` (`papelReal?`), `src/shared/auth/papelEfetivo.ts` (novo, puro, com
  `.test.ts`), `src/shared/auth/index.ts` (export), `src/shared/http/middlewares/Authentication.ts` (lê `x-hub-modo`, aplica
  `papelEfetivo` depois das travas de conta desativada e AAL2), `Authentication.test.ts`, `src/equipe/usecases/MeuPerfil.ts`
  (papel do contexto, `podeAtuarComoCorretor`, `noModoCorretor`) e o teste dele; um teste HTTP com o app montado para C-4
  (`/hub/corretor/visao-geral` 200 e `/hub/admin/equipe` 403 no modo; o contrário sem ele); um teste de integração de uma ação
  auditada no modo (C-7: `autor_papel` CORRETOR, `autor_id` dela).
- **Interfaces:** `papelEfetivo(papelDoBanco: Papel, modo: string | undefined): { papel: Papel; papelReal?: Papel }`;
  `MeuPerfilOutputSchema` + `podeAtuarComoCorretor: boolean`, `noModoCorretor: boolean`.
- **Critérios:** C-1 (tabela de `papelEfetivo` + middleware com conta desativada e AAL2), C-2, C-3, C-4, C-7.

## T2 · API: follow-up e pré-aprovação da gerente

- **Agente:** ts-implementador (API). **Modelo:** sonnet: duas condições SQL com teste de integração.
- **Portão:** `cd packages/api && bun test src/followup src/jornada && bun x tsc -p tsconfig.json --noEmit`.
- **Files:** `src/followup/repositories/regras.ts` (`DONO_DO_FOLLOW_UP`: `u.papel in ('CORRETOR','GERENTE')`, comentário com
  a D-4); `src/jornada/repositories/DrizzleLeiturasDaPreAprovacao.ts:32-33,52-57` (D-5; comentário); os testes de integração
  dos dois (lista de follow-ups com dono gerente; fila e `ObterPreAprovacao` com cliente de gerente, `podeRevisar` no modo).
  O teste que fixa o comportamento antigo da D-5, `jornada/usecases/PreAprovacao.test.ts:225-250`, e os comentários
  `jornada/usecases/ObterPreAprovacao.ts:89` e `site/lib/hub/preAprovacao.ts:243` passam a dizer a regra nova. O teste da
  C-5 cobre a lista, a fila do dia da B01 (`DrizzleLeiturasDoCorretor.ts:327`) e a rotina das 8 h (`regras.ts:746-760`,
  aviso só a ela).
- **Critérios:** C-5, C-6.

## T3 · Site: o modo no navegador e o cabeçalho

- **Agente:** ts-implementador (tela). **Modelo:** sonnet: módulo pequeno e três pontos de cabeçalho.
- **Portão:** `cd packages/site && bun test lib/hub lib/auth && bun x tsc --noEmit`.
- **Files:** `lib/hub/modo.ts` (novo) e `modo.test.ts`; `lib/hub/api.ts:279-282,358-361,227` (cabeçalhos do modo) e o teste
  dele; `lib/hub/perfil.ts` (`Perfil` com os dois campos opcionais); `lib/auth/sair.ts` e `lib/auth/login.ts:77`
  (`limparModo()`), com os testes.
- **Interfaces:** `CHAVE_DO_MODO = 'dwhub.modo'`, `lerModo(): 'corretor' | null`, `entrarNoModoCorretor()`,
  `sairDoModoCorretor()`, `limparModo()`, `cabecalhosDoModo(): Record<string, string>`.
- **Critérios:** C-8, C-9, C-10, C-13.

## T4 · Site: o item do menu e o descompasso

- **Agente:** ts-implementador (tela). **Modelo:** sonnet.
- **Portão:** `cd packages/site && bun test components/hub lib/hub && bun x tsc --noEmit && bun x biome check --diagnostic-level=error <tocados>`.
- **Files:** `app/dwhub/sem-permissao/page.tsx` (C-12b) e `app/dwhub/conta-desativada/page.tsx:47` (`limparModo()`);
  `components/hub/MenuDePerfil.tsx` (botão do modo acima do "Sair", pelo `PerfilDoHubContext`; ícones
  `BriefcaseBusiness`, `LayoutDashboard`) e o teste; `app/dwhub/(protegido)/layout.tsx` (descompasso: chave sem
  `noModoCorretor` → `limparModo()` e recarrega uma vez; evento `storage` da `CHAVE_DO_MODO` → recarrega) com a lógica num
  puro em `lib/hub/modo.ts` (`acaoDoModo(chave, perfil): 'nada' | 'limpar-e-recarregar'`) testado.
- **Critérios:** C-11, C-12, C-12b.

## T5 · e2e e textos

- **Agente:** ts-testador-e2e. **Modelo:** sonnet.
- **Portão:** `cd packages/site && PLAYWRIGHT_CHANNEL=chrome bun x playwright test -c <cópia do config na 3150> e2e/modo-corretor.spec.ts --workers=1`.
- **Files:** `e2e/modo-corretor.spec.ts` (novo, API simulada como os outros e2e do Hub); `CLAUDE.md` (uma linha em papéis, se
  houver seção; senão, nada) e `~/.claude/tres-saberes/projetos/dw-aprova/contexto.md` §3 (a gerente pode atender como
  corretor pelo cabeçalho `X-Hub-Modo`).
- **Critérios:** C-14, C-15.

## Ordem

T1 e T3 em paralelo (arquivos disjuntos); T2 depois da T1 (mesma bateria da API, uma por vez); T4 depois da T3; T5 no fim.
Revisão da branch pelo `revisar-pr`, depois PR.
