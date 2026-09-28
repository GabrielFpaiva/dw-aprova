# Documentos em duas levas: checklist por leva e tipo de renda

**Data:** 2026-09-28
**Status:** decidida com o Gabriel em 28/09. Próximo passo: plano de implementação.
**Task:** [02 · API · Documentos em duas levas](https://app.clickup.com/t/86e3cunh8)
**Fontes:** `docs/reuniao-correspondente-2026-09-22.md` (item 1) e
`docs/fluxo-do-correspondente-2026-09-23.md` (item 14).

## Por quê

Hoje a checklist é uma lista fixa de nove tipos para todo cliente (`EXIGIDOS_NO_PROCESSO`), e três
deles eram suposição. O correspondente disse em 22/09 como funciona de verdade: os documentos
chegam em duas levas, uma antes da simulação e outra depois, e o que se pede depende do tipo de
renda. A sinalização "documentação anexada" (fase 1D) cobra só identidade e residência, marcada
como provisória até esta task.

Um segundo problema: o tipo de renda só existe na `Jornada` do app, e nenhum usecase o preenche.
O cliente cadastrado pelo Hub não tem renda nenhuma, então não há como saber se ele deve
contracheque.

**Sucesso:** a B09 mostra ao corretor o que falta em cada leva, com quantidade; a sinalização só
passa com a primeira leva completa para a renda daquele cliente; a 03 tem uma função pronta para
cobrar a segunda leva antes do envio ao banco.

## Decisões

| # | Decisão |
|---|---|
| 1 | A renda declarada (tipo e valor) é dado do `Cliente`. Um lugar só, lido pelo Hub e pelo app. |
| 2 | O corretor pode informar a renda no cadastro (A14) ou depois. A sinalização da primeira leva recusa enquanto ela faltar. |
| 3 | Tipo com três valores: `FORMAL`, `INFORMAL`, `FORMAL_E_INFORMAL`. Os nomes `CLT` e `AUTONOMO` saem. Um valor mensal total, não um por tipo. |
| 4 | A regra é uma função pura da leva e da renda. A leva sai do tipo do documento: nenhum tipo pertence às duas. O `Documento` não muda. |
| 5 | As duas certidões (nascimento e estado civil) são pedidas sempre (ata de 22/09). O cadastro não pergunta estado civil. |
| 6 | `CARTEIRA_TRABALHO` é aceita e aparece, mas não conta ("quando aplicável", 23/09). `IMPOSTO_RENDA` e `COMPROVANTE_RENDA` saem da regra; os valores ficam no enum pelos documentos já gravados. |
| 7 | O valor declarado não é conferido contra o contracheque. Quem confere é o correspondente, na simulação. |

## Fora do escopo

- **Validade do comprovante de residência** (data de emissão no `Documento`, janela de três
  meses). Task própria, logo depois da 03. Até lá quem confere é o correspondente.
- **Entrevista da renda informal**, que o corretor marca. É passo pós-simulação: task 03.
- **Cobrar a segunda leva antes do envio ao banco.** Esta task entrega a função; quem a chama em
  `RegistrarEnvioACaixa` é a 03.
- **A segunda leva enviada pelo cliente no app.** Depende de `packages/app`, que não existe.

## A regra

`documento/objects/Exigencias.ts`:

```ts
type Leva = 'PRIMEIRA' | 'SEGUNDA'
interface Exigencia { tipo: TipoDocumento; quantidade: number }

function exigencias(leva: Leva, renda: TipoRenda | null): Exigencia[]
function oQueFalta(exigidas: Exigencia[], documentos: readonly Documento[], negociacaoId: string):
  { tipo: TipoDocumento; faltam: number }[]
function levaDo(tipo: TipoDocumento): Leva | null   // null: fora da regra (item 6)
```

| Leva | Todo cliente | `FORMAL` ou `FORMAL_E_INFORMAL` | `INFORMAL` ou `FORMAL_E_INFORMAL` |
|---|---|---|---|
| Primeira | `RG_CPF` ×1, `COMPROVANTE_RESIDENCIA` ×1 | `CONTRACHEQUE` ×2 | — |
| Segunda | `FGTS` ×1, `CERTIDAO_NASCIMENTO` ×1, `CERTIDAO_ESTADO_CIVIL` ×1 | — | `EXTRATO_BANCARIO` ×1 |

Com `renda === null` a primeira leva sai só com identidade e residência; quem chama decide o que
fazer com a renda pendente.

`oQueFalta` conta como chegado o mesmo que `documentacaoQueFalta` conta hoje: situação
`AGUARDANDO_REVISAO` ou `APROVADO`, da própria negociação ou do onboarding (`negociacaoId` nulo).
Documento de negociação anterior do cliente não conta. Somem `EXIGIDOS_NO_PROCESSO`,
`EXIGIDOS_NA_SINALIZACAO`, `QUANTIDADE_NO_ONBOARDING` e `exigidosNoOnboarding`, e
`documentacaoQueFalta` passa a ser `oQueFalta(exigencias('PRIMEIRA', renda), …)`.

Para a 03: `segundaLevaCompleta(renda, documentos, negociacaoId): boolean`, sobre `oQueFalta`.

## A renda no `Cliente`

- Objeto de valor `RendaDeclarada { tipo: TipoRenda; valorMensalCentavos: number | null }`, em
  `cliente/objects`. O `Cliente` tem `renda: RendaDeclarada | null`. Valor, quando vem, é inteiro
  positivo. `TipoRenda` sai de `jornada/enums` e vai para `cliente/enums`.
- **Banco**, migration `0040`:
  - enum `tipo_renda` (`FORMAL`, `INFORMAL`, `FORMAL_E_INFORMAL`);
  - `cliente.renda_tipo` (nulo) e `cliente.renda_valor_centavos` (`integer`, nulo), com
    `CHECK (renda_valor_centavos IS NULL OR (renda_tipo IS NOT NULL AND renda_valor_centavos > 0))`;
  - copia `jornada.tipo_renda` para o cliente da jornada (`CLT` → `FORMAL`,
    `AUTONOMO` → `INFORMAL`), só onde o cliente ainda não tem renda;
  - apaga `jornada.tipo_renda`.
- **`Jornada`** perde o campo. O invariante "estados a partir de `TIPO_RENDA_ESCOLHIDO` exigem
  renda" sai do `restore` da entidade e vira checagem do usecase que avança a jornada, lendo o
  cliente. `telaAtual(renda)` recebe o tipo; `INFORMAL` leva a `DOCUMENTOS_AUTONOMO`.
  `ObterJornada` lê a renda do cliente. Nenhum usecase de hoje grava a renda na jornada, então
  nenhum fluxo em uso quebra.
- **Onboarding do app** (`EnviarDocumentoDoOnboarding`): o tipo esperado vem de
  `exigencias('PRIMEIRA', renda)`. Formal (e formal e informal) manda dois contracheques; informal
  não manda documento de renda na entrada. `DOCUMENTOS_EXIGIDOS` da `Jornada` deixa de ser 4 e
  passa a vir da mesma função. O recorte do índice de `schema/documento.ts:120`, que fala em
  "quatro", é conferido junto.

## Usecases

- **`CadastrarCliente`** (A14): entrada opcional `renda: { tipo, valorMensalCentavos? }`. Sem ela o
  cliente nasce com `renda: null`.
- **`DeclararRenda`** (novo, `cliente/usecases`): `PUT /clientes/:id/renda`, papéis `[CORRETOR]`,
  `auditoria = 'registra'` com `{ de, para }`. Alcance pela carteira: cliente de outro corretor
  responde `CLIENTE_NAO_ENCONTRADO`, como `ObterCliente`. O Dono lê, não escreve.
- **`SinalizarDocumentacaoAnexada`**: antes de contar documento, recusa com `RENDA_NAO_DECLARADA`
  (409) se o cliente estiver sem renda. Depois cobra `exigencias('PRIMEIRA', renda)`.
  `DOCUMENTACAO_INCOMPLETA` segue com `details.faltam`, agora `{ tipo, faltam }[]`. O comentário
  "provisória até a 86e3cunh8" sai.
- **`ListarDocumentosDoCliente`** (B09): a saída troca `itens`, `aprovados` e `exigidos` por
  `levas: [{ leva, itens, aprovados, exigidos }]`, `outros: itens[]` (tipos fora da regra) e
  `renda: { tipo, valorMensalCentavos } | null`. `exigidos` soma as quantidades (a primeira leva de
  um formal é 4). O contador sai da mesma lista que a tela mostra.

Erros novos: `RENDA_NAO_DECLARADA` (409, conducao) e `RENDA_INVALIDA` (400, cliente).

## Telas

Tudo passa pelo `design/dw-hub.pen` antes do código.

- **A14:** bloco opcional "Renda" com tipo (três opções) e valor mensal.
- **B09:** duas seções, "Primeira leva" e "Segunda leva", cada uma com o seu "X de Y aprovados";
  um grupo "Outros documentos" quando houver; aviso "Renda não declarada" com o botão
  "Declarar renda", que abre um diálogo com os dois campos e chama `DeclararRenda`. Com a renda
  declarada, ela aparece no cabeçalho da seção com o mesmo botão para trocar.
- **B08:** a recusa da sinalização lista o que falta com quantidade ("falta 1 contracheque") ou
  diz "declare a renda do cliente", com o mesmo botão.

## Testes

De dentro de `packages/api`, com `bun test` e o Postgres da 5437. **Nunca `bun run test` da raiz**:
o `nx` injeta o `.env` da raiz, que aponta para o Supabase remoto.

- `exigencias`: as seis combinações de leva e renda da tabela, mais `renda === null`. Cada caso
  afirma a lista inteira, não o tamanho.
- `oQueFalta`: um de dois contracheques falta 1; devolvido não conta; de outra negociação não
  conta; do onboarding conta.
- `RendaDeclarada`: valor zero, negativo e fracionário recusados.
- Migration, contra o Postgres, com uma jornada `CLT`, uma `AUTONOMO` e uma sem renda gravadas
  antes: os clientes terminam `FORMAL`, `INFORMAL` e nulo, e a coluna da jornada não existe mais.
- `SinalizarDocumentacaoAnexada`: recusa sem renda; recusa um formal com um contracheque; passa com
  dois; um informal passa sem contracheque.
- `DeclararRenda`: o corretor da carteira grava e a auditoria tem `de` e `para`; corretor de outra
  carteira e Dono recusados.
- `ListarDocumentosDoCliente`: `exigidos` e `aprovados` de cada leva batem com os `itens` da mesma
  resposta; `CARTEIRA_TRABALHO` cai em `outros`.
- `Jornada`: `telaAtual` com cada renda; o `restore` não recusa mais jornada sem campo de renda.
- Site: `bun fidelity --group corretor` verde com A14, B08 e B09.

## Entrega

Uma PR, com commits nesta ordem: renda no `Cliente` e migration; regra das levas; sinalização;
B09 na API; `DeclararRenda`; telas.
