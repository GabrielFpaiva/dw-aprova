# Task 29, frente 2 — documentos da entrada no app

Data: 16/10/2026. Task: [29 · App do cliente · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903).
Segue a frente 1 (`2026-10-15-task-29-codigo-antes-do-token-design.md`) e fecha o que a spec das duas levas
(`2026-09-28-documentos-em-duas-levas-design.md`, "Fora do escopo") deixou para a task do app.

## Por que

O app pede, na entrada, quatro arquivos de um tipo só: quatro contracheques para a renda formal, quatro extratos
para a informal (`exigidosNoOnboarding` e `DOCUMENTOS_EXIGIDOS = 4`). O Hub já segue a regra das duas levas: a
primeira pede dois contracheques, e o extrato do informal só entra na segunda, depois da simulação. O app e o Hub
pedem coisas diferentes para o mesmo cliente.

## A regra (Gabriel, 16/10)

| Renda | Hoje | Agora |
|---|---|---|
| Formal | 4 contracheques | 2 contracheques |
| Informal | 4 extratos | nenhum documento na entrada; o extrato fica na segunda leva |
| Formal e informal | 4 contracheques | 2 contracheques, sem extrato na entrada |

## Decisões

1. **Uma fonte só.** A quantidade da entrada sai de `exigencias('PRIMEIRA', renda)`, a régua do Hub: os contracheques
   dela. Função nova em `documento/objects/Exigencias.ts`:
   `documentosDeRendaNaEntrada(renda: TipoRenda | null): number` (2, 0 ou 0 sem renda). A `Jornada` importa dali.
   Não há ciclo: `Exigencias.ts` importa só os enums de `documento` e de `cliente` (e o tipo `Documento`).
2. **Sem estado novo (opção A).** O informal passa de `TIPO_RENDA_ESCOLHIDO` direto para `DOCUMENTOS_PENDENTES`
   com 0 de 0, numa chamada só (transição dupla, como `faceConfirmada()`). A tela de quem completou a lista já é a
   de explorar os imóveis (review da #217), então o informal cai nela. Nenhuma migration.
3. **`DOCUMENTOS_AUTONOMO` sai.** Era a lista de extratos do informal. Com o informal sem documento, nenhum estado
   leva a ela. O app ainda não existe, então nada lê esse valor.

## Domínio

`jornada/entities/Jornada.ts`:

- `DOCUMENTOS_EXIGIDOS` sai. Os métodos que dependiam dele recebem a renda e perguntam a
  `documentosDeRendaNaEntrada`:
  - `rendaInformada(renda: TipoRenda)`: vai a `TIPO_RENDA_ESCOLHIDO`; se a renda não pede documento, segue para
    `DOCUMENTOS_PENDENTES` na mesma chamada.
  - `registrarDocumentoDeRenda(renda)`: conta até o exigido da renda.
  - `enviarParaAnalise(renda)`: `DOCUMENTOS_INCOMPLETOS` abaixo do exigido.
  - `documentosExigidos(renda)`: o número que o `GET /jornada` devolve.
  - `telaAtual(renda)`: em `DOCUMENTOS_PENDENTES` com `enviados >= exigidos`, `EXPLORAR`; nas telas de documento,
    sempre `DOCUMENTOS_CLT`.
- `restore` aceita `documentosEnviados` de 0 até o maior exigido entre as rendas (2). Uma linha com 3 ou 4 é
  `JORNADA_CORROMPIDA`. Produção não deve ter nenhuma, porque o app nunca abriu; a conferência está em "Pronto
  quando".

`documento/enums/TipoDocumento.ts`: `exigidosNoOnboarding` e `QUANTIDADE_NO_ONBOARDING` saem. Os comentários que
citam "quatro contracheques" (`devolucoesEmAberto.ts` e testes) passam a dizer dois. A regra do pareamento não
depende da quantidade: o documento do onboarding nunca conta como reenvio.

## API

- `EnviarDocumentoDoOnboarding`: renda que não pede documento (informal) é `TIPO_NAO_EXIGIDO`, 409, o código que o
  anexo do Hub já usa para tipo que a leva não pede. As outras
  mandam `CONTRACHEQUE`. Reenviar depois de uma devolução continua valendo: a contagem para no exigido, como hoje
  para no 4.
- `ConfirmarDocumentoDoOnboarding`: passa a renda do cliente a `registrarDocumentoDeRenda`; sem renda, recusa com
  `TIPO_RENDA_NAO_ESCOLHIDO`, como o envio.
- `ObterJornada`: `documentosExigidos` pela renda do cliente (0 ou 2). A renda nula conta 0.
- `AvaliarCreditoDaJornada` e `AplicarResultadoDeCredito` já passam a renda a `telaAtual`; não mudam.

## Fora desta frente

- **O passo da renda no app.** `rendaInformada` não tem chamador em produção: hoje só o Hub declara a renda
  (`DeclararRenda`, no cliente), e a jornada nunca chega a `TIPO_RENDA_ESCOLHIDO`. O endpoint em que o cliente
  escolhe a renda vai com as telas do app (frente 3), e ele chama `rendaInformada(renda)` com esta regra.
- As telas do app (frente 3) e a prova de vida (frente 4).
- A segunda leva enviada pelo cliente no app.

## Testes

Todos de dentro de `packages/api` (`bun test`), com o Postgres na 5437.

- **`Exigencias`:** `documentosDeRendaNaEntrada` dá 2, 0, 2 e 0 (formal, informal, as duas, sem renda), e bate com
  os contracheques de `exigencias('PRIMEIRA', renda)` para todo valor de `TipoRenda`.
- **`Jornada`:** o informal cai em `DOCUMENTOS_PENDENTES` com a tela de explorar ao escolher a renda; o formal
  completa com 2 e a tela vira a de explorar; o terceiro envio do formal não passa de 2; `enviarParaAnalise` recusa
  o formal com 1 e aceita o informal com 0; `restore` recusa 3.
- **`EnviarDocumentoDoOnboarding`:** o informal recebe `TIPO_NAO_EXIGIDO` e nenhum documento é criado; o
  formal cria um contracheque.
- **`ObterJornada`:** `documentosExigidos` 0 para o informal e 2 para o formal.
- **Prova do vermelho:** com a quantidade de volta a 4, o teste da tela de explorar do formal com 2 falha.

## Pronto quando

- Os testes acima passam, e o vermelho foi provado.
- `select count(*) from jornada where documentos_enviados > 2` dá 0 em produção (conferido antes do merge).
- O `BACKLOG.md` e o `docs/estado-do-projeto.md` registram a frente 2 como entregue.
