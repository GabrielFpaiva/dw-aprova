# Plano · task 119 · entrega C (119.4 Meus documentos sem negociação)

Spec: `docs/superpowers/specs/2026-10-27-task-119-ajustes-do-gabriel-design.md` (C-C1 a C-C4, D-4, D-5, D-12).
Frente `dw-aprova-119-c`, branch `feat/task-119-c-meus-documentos`, de `docs/task-119-spec`. Schema `dw_aprova_119_c`;
app e2e `APP_E2E_PORTA_BASE=3330`. Duas tasks, em paralelo (o app segue o contrato da spec).

## C1 · API: a consulta da pré-aprovação

- **Agente:** ts-implementador + overlay api. **Modelo:** sonnet.
- **Depende de:** nada.
- **Files:** `packages/api/src/documento/usecases/ListarMeusDocumentos.ts`; `documento/objects/DocumentosNoApp.ts` e o
  teste dele; `documento/usecases/MeusDocumentos.test.ts`; `negociacao/repositories/NegociacaoRepository.ts`,
  `DrizzleNegociacaoRepository.ts`, o `Mock*` e `NegociacaoRepository.test.ts` (`existeDoCliente`); a spec da task 31
  (`docs/superpowers/specs/2026-10-19-task-31-acompanhamento-push-segunda-leva-design.md:74-78`, `:174-175`, texto do
  C-C4).
- **Interfaces:** produz a saída `{ itens: [...], consulta: boolean }` e `documentosDaConsulta(documentos)`.
- **Critérios:** C-C1 `[lógica]`, C-C2, a parte da spec do C-C4.
- **Portão:** `cd packages/api && bun --env-file=.env.test.local test src/documento/usecases/MeusDocumentos.test.ts
  src/documento/objects src/negociacao/repositories/NegociacaoRepository.test.ts src/documento/usecases/MeusDocumentos.corrida.test.ts`.
- **Passos:** vermelho dos três casos (nunca teve, cancelada, ativa/entregue) e de `documentosDaConsulta` (por vaga, pela
  régua do `montarChecklist(exigencias('PRIMEIRA', …))` restrita à origem APP — os dois contracheques aparecem; a vaga em
  `FALTA` não; `ENVIANDO` e `ABANDONADO` filtrados antes; um documento de negociação fora) → repositório → usecase.

## C2 · App: a 20.1 em modo consulta

- **Agente:** ts-implementador + overlay tela. **Modelo:** sonnet.
- **Depende de:** nada (contrato da spec: `consulta: boolean` na resposta).
- **Files:** `packages/app/src/api/tipos.ts` (a resposta da lista); `src/lib/documentos.ts` e o teste dele (`acaoDoItem`
  com o caso da consulta: devolvido → "Reenviar" a `/`, o resto sem ação); `src/rotas/compra.tsx`; `src/telas/MeusDocumentos.tsx`
  e `.stories.tsx` (story `Consulta`, `parameters.fidelity.pen` no nó novo); `src/rotas/montadas.test.tsx` (o I4 continua
  com a cancelada; caso novo da consulta); `src/lib/navegacao.ts:95-96` (comentário); `packages/app/fidelity.config.json`
  (o nó novo em `app-compra`); `design/dw-aprova-e-hub.pen`, `design/telas-app/<nó novo>.png` e o script
  `<pasta do método>/projetos/dw-aprova/ferramentas/pen/pen-119-c-consulta.txt` (cópia do `t31Doc` sem os botões, com o
  subtítulo novo).
- **Critérios:** C-C3, C-C4 (o vazio e os comentários da I4).
- **Portão:** `cd packages/app && bun test src/rotas/montadas.test.tsx src/telas/MeusDocumentos.test.tsx
  src/lib/documentos.test.ts src/lib/compra.test.ts` (os que existirem) e `bun fidelity --group app-compra` (código 0).
- **Passos:** vermelho em `montadas.test.tsx` (200 com `consulta: true` fica na tela, sem "Enviar"; 404 volta) → tela →
  pen e régua.
