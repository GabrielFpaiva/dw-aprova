# Plano · Task 118 · o envio do lead a outra gerente

Spec: `docs/superpowers/specs/2026-10-27-task-118-envio-a-outra-gerente-design.md`. Uma PR, sem migration nem flag.
Frente `dw-aprova-118-c` (worktree irmã), Postgres local da 5437 (dividido com outras worktrees: bateria uma por vez),
e2e na porta 3150.

## T1 · API: o envio, o aceite, a leitura e o aviso

- **Agente:** inline (orquestradora). **Modelo:** opus: trava de destino e de aceite em transação com corrida já testada.
- **Portão:** `cd packages/api && bun test src/lead src/hub src/shared/notificacao && bun x tsc -p tsconfig.json --noEmit`.
- **Files:** `src/lead/usecases/EnviarLead.ts`, `AceitarLead.ts` e os testes; `src/hub/repositories/DrizzleLeiturasDoGerente.ts`,
  `LeiturasDoHub.ts`, `src/hub/usecases/LeadsDoGerente.ts` e o teste da leitura; `src/shared/notificacao/regras.ts`
  (`leadEnviado`) e `derivar.test.ts`.
- **Interfaces:** `LeadsDoGerente` output + `enviosParaVoce: z.array(z.date())`.
- **Critérios:** C-1, C-2, C-3, C-4, C-5, C-8 (textos da API).

## T2 · Site: o aviso da A02 e o e2e

- **Agente:** inline. **Modelo:** sonnet: aviso e um parâmetro novo.
- **Portão:** `cd packages/site && bun test ./components/hub ./lib/hub && bun x tsc --noEmit`, e
  `PLAYWRIGHT_PORT=3150 PLAYWRIGHT_CHANNEL=chrome bun x playwright test e2e/envio-a-outra-gerente.spec.ts e2e/modo-corretor.spec.ts --workers=1`.
- **Files:** `lib/hub/modo.ts` (`trocarDeModo` com destino) e o teste; `lib/hub/envioDoLead.ts` (`avisoDosEnviosParaVoce`, puro, com
  teste); `components/hub/gerente/conectadas/LeadsConectada.tsx` (o aviso e o botão); `e2e/envio-a-outra-gerente.spec.ts`
  (novo); `DialogoDeEnvio.tsx`, `Leads.stories.tsx` (textos); `contexto.md` §3.
- **Critérios:** C-6, C-7, C-8 (contexto).

Revisão da branch pelo `revisar-pr` (lista inteira), depois PR.
