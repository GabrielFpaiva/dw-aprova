# Task 101, PR E — mensagens de erro: A14–A29 e a regra B1 da D01

> **Execução:** skill pessoal `orquestrar-task`; commits com o marcador `(101-E task N)`.

**Goal:** os códigos de erro da parte A do item 5 que não são do corretor (A14–A29) e a regra por status da D01 (B1)
deixam de cair no "Tente de novo"; as telas relêem onde o texto diz "a lista foi atualizada"; os mapas que viviam
dentro de componente vão para `lib/hub` e entram na lista de regressão.

**Spec:** `docs/superpowers/specs/2026-10-18-task-101-pendencias-da-auditoria-design.md`, D5. Tabela completa (código,
rota, tela, mapa de hoje, texto proposto) na subtask [101.5](https://app.clickup.com/t/86e3rjgqq); as linhas usadas aqui
estão copiadas abaixo. A PR A fez A1–A13.

**Branch / worktree:** `feat/task-101-e-mensagens` em `C:/Users/detup/Desktop/dw-aprova-101-e`, empilhada sobre a #276.
Sem API, sem pen.

## Global Constraints

- O texto vai no mapa que a tela já usa (coluna "Mapa de hoje"), não num mapa novo — salvo quando o texto está dentro
  de componente (A20, A21, A22): aí vai para uma função em `lib/hub` que começa por `textoGeralDaAcao`.
- "A lista foi atualizada" / "A tela foi atualizada" só com releitura conferida (`recarregarComResultado`), com a
  variante "Atualize a página para ver a situação de agora." — lição da PR A.
- Um caso de teste por código no teste do mapa, conferindo o texto exato e que não é o genérico; estender a lista de
  `lib/hub/errosDaNegociacao.test.ts` ("códigos das ações que não podem cair no genérico") onde o mapa for o dela.
- Recusa terminal num diálogo: relê, fecha, texto no `ErroFlutuante`; primário com `carregando`, sem `disabled` nativo.
- Relocalize pelo símbolo (linhas da subtask são de `4608992e`). Git: worktree compartilhada, sem stash/checkout.

## A tabela (texto exato)

| # | Código | Tela · mapa de hoje | Texto / comportamento |
|---|---|---|---|
| A14 | `PROCESSO_CORROMPIDO` (422, toda rota de `/processos-caixa`) | todas · `textoGeralDaAcao` (`lib/hub/falhas.ts`) | "Este processo tem um dado inconsistente, e tentar de novo não resolve. Avise o Gerente." |
| A15 | `ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO` (409, download) | C07 · `mensagemDoDownload` (`lib/hub/decisaoDoDocumento.ts`) | "O arquivo deste documento não está mais no armazenamento. Peça ao corretor para anexar de novo." |
| A16 | `PAPEL_SEM_USO` (409, `PATCH /equipe/:id/ativo`) | D03/A11 "Reativar" · `mensagemDoErroDaEquipe` (`lib/hub/gerente.ts`) | "Esta conta é de um papel que o Hub não usa mais e não pode ser reativada. Avise o suporte técnico." (só o texto; tirar a ação é API) |
| A17 | `DISPONIBILIDADE_NAO_SE_APLICA` (422) | C06 · `mensagemAoSalvar` (`lib/hub/falhas.ts`) — dar à C06 um mapa próprio se o `mensagemAoSalvar` for compartilhado | "Você não é mais correspondente, e a disponibilidade só vale para correspondentes. Recarregue a página." |
| A18 | `REGRAS_SEM_MUDANCA` (422, `PUT /regras-operacionais`) | G05 · `lib/hub/falhaAoSalvarRegras.ts` | "Nada mudou em relação ao que já está salvo." |
| A19 | `REGRA_FORA_DO_INTERVALO` (422) | G05 · o mesmo | "Um dos valores está fora do intervalo aceito. Recarregue a página para ver os limites atuais e confira os campos." |
| A20 | `ENTRADA_INVALIDA` (400, ações do pedido do titular) | A16 · genérico no componente | "O texto passou do limite de caracteres. Encurte e envie de novo." + `maxLength` nos campos dos diálogos (`DialogosDoPedido.tsx`) com o limite do schema (2000 ou 5000, conferir no zod de `packages/api/src/titular`) |
| A21 | 403 e 500 depois do commit | A15.1 · mapa próprio sem `textoGeralDaAcao` (`RegistrarPedidoConectado.tsx`) | `textoGeralDaAcao` antes do mapa — o "Tente de novo" de hoje registra o pedido **em dobro** |
| A22 | 403 e 500 depois do commit | Editar/novo empreendimento (`FormularioDeEmpreendimentoConectada.tsx`) | `textoGeralDaAcao` antes do mapa — repetir cria o empreendimento **em dobro** |
| A23 | `ARQUIVO_ACIMA_DO_LIMITE` (422, `POST /documentos/personalizados`) | B09 e C02 · `mensagemDoPersonalizado` → `mensagemDoAnexo` (`lib/hub/anexo.ts`) | "O arquivo passa do limite de tamanho, que mudou. A tela foi atualizada: escolha um arquivo menor." + reler, como o anexo comum faz |
| A24 | `PROCESSO_NAO_ENCONTRADO` (404) | B08/D05 e B16 · `errosDaNegociacao.ts` | "Este processo não está mais ao seu alcance. Atualize a página." |
| A25 | `VENDA_INVALIDA` (422, contrato-assinado) | B08 e B16 · `mensagemDoContrato` (PR A) | "O valor desta venda é inválido. Peça ao Gerente para conferir o valor do imóvel e a comissão, e registre o contrato de novo." |
| A26 | `PDF_NAO_ENVIADO` (409) e `PDF_INVALIDO` (422) | C04 · `mensagemDoErroAoSalvar` (`lib/hub/simulacao.ts`) | "O PDF da simulação não está mais no Hub. Anexe o PDF de novo antes de salvar." e "O PDF anexado não serve mais. Anexe o PDF da simulação de novo." |
| A27 | `FINALIDADE_EXIGE_DESCRICAO` (400) | C07 · `decisaoDoDocumento.ts` | "Descreva o motivo do download: a opção Outro motivo pede a descrição." |
| A28 | `DOCUMENTO_NAO_ENCONTRADO` (404, `GET /documentos/:id/arquivo`) | Visualizador · `mensagemDoArquivo` (`components/hub/Visualizador.tsx`) | "Este documento não está mais disponível para você. Recarregue a página." |
| A29 | `INTERESSE_JA_REGISTRADO` (409, `POST /negociacoes/direta`) | B10 · `negociacaoDoCliente.ts` | "Este interesse acabou de ser registrado em outra tela. Tente abrir de novo." |
| B1 | todo 409 fora do mapa na D01 | `mensagemDoErroDaLiberacao` (`lib/hub/gerente.ts`) | regra por status: "Este pedido mudou e não pode mais ser decidido. A lista foi atualizada." (a D01 já relê em toda falha — conferir que é releitura conferida) |

## Tasks

### Task 1: API do processo, documento e simulação (A14, A15, A24, A25, A26, A27, A28)

**Agente:** dw-implementador-tela
**Files:** `lib/hub/falhas.ts` (+ teste), `lib/hub/decisaoDoDocumento.ts` (+ teste), `lib/hub/errosDaNegociacao.ts`
(+ teste), `lib/hub/simulacao.ts` (+ teste), `components/hub/Visualizador.tsx` (o mapa do arquivo; se testável, extrair
para `lib/hub`).
**Critérios:** os textos da tabela, um caso por código. A14 vale em toda tela (está no `textoGeralDaAcao`).

### Task 2: Gerente e correspondente (A16, A17, A18, A19, B1)

**Agente:** dw-implementador-tela
**Files:** `lib/hub/gerente.ts` (+ teste), `lib/hub/falhas.ts` só se a C06 precisar de mapa próprio (coordene com a
Task 1 pela orquestradora: a Task 1 é dona do `falhas.ts`; se a C06 precisar, crie `mensagemDaDisponibilidade` em
`lib/hub/disponibilidade.ts`), `components/hub/correspondente/conectadas/DisponibilidadeConectada.tsx` (reler o perfil
no A17), `lib/hub/falhaAoSalvarRegras.ts` (+ teste).

### Task 3: Textos que viviam no componente e os pedidos em dobro (A20, A21, A22)

**Agente:** dw-implementador-tela
**Modelo:** opus — dois bugs de duplicação depois do commit (A21, A22) e `maxLength` alinhado ao schema da API.
**Files:** `components/hub/gerente/DialogosDoPedido.tsx`, `components/hub/gerente/conectadas/PedidoDoTitularConectada.tsx`,
`components/hub/gerente/conectadas/RegistrarPedidoConectado.tsx`, `components/hub/gerente/conectadas/FormularioDeEmpreendimentoConectada.tsx`,
funções novas em `lib/hub` (ex. `lib/hub/pedidoDoTitular.ts`, `lib/hub/empreendimento.ts`) com teste.
**Critérios:** cada texto fora do componente, começando por `textoGeralDaAcao`; teste que prova que o 500 depois do
commit não sugere "Tente de novo"; `maxLength` com o limite do zod da API (conferido no fonte).

### Task 4: B09/C02 e B10 (A23, A29)

**Agente:** dw-implementador-tela
**Files:** `lib/hub/anexo.ts` / `lib/hub/documentoPersonalizado.ts` (+ testes), `components/hub/corretor/conectadas/DocumentosConectada.tsx`
e `components/hub/correspondente/conectadas/ProcessoConectada.tsx` (reler no A23, com resultado), `lib/hub/negociacaoDoCliente.ts` (+ teste). Decidido na conferência (18/10): o envio pela vaga personalizada já existente (B09) tem texto próprio, "O arquivo passa do limite de X MB.", que mostra o limite novo e não promete releitura — fica como está; o A23 vale para o envio de "outro documento" (B09 e C02), que é o caminho da subtask.

### Task 5: e2e

**Agente:** dw-testador-e2e
**Files:** `packages/site/e2e/mensagens-do-gerente.spec.ts`.
**Critérios:** dois caminhos provados: A22 (o 500 depois do commit no novo empreendimento não manda "tente de novo") e
B1 (D01 com um 409 fora do mapa mostra o texto e relê).

## Levas

Leva 1: Tasks 1, 2 e 4 (arquivos distintos; o `falhas.ts` é só da 1). Leva 2: Task 3. Leva 3: Task 5. Portões
(site: tsc, biome, testes separados, e2e de 1 worker; régua `gerente`, `admin` e `correspondente` se algum texto
aparecer numa story) e revisão.
