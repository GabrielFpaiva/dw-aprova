# 42 · Hub · Paginação das listas — design

> Origem: "P2 que ficaram de fora em 29/09" (`docs/BACKLOG.md:156`), da PR #131 (varredura do
> correspondente): "Listas cortadas em 50 sem aviso (fila, clientes, auditoria): pedem um contrato de
> paginação". Task 42 no ClickUp.
>
> **Decidida em 12/10 (Gabriel: todas as propostas), feita em duas PRs.** A primeira (#244) pôs o contrato
> da API nas quatro rotas e um aviso de lista cortada. A segunda trocou o aviso pelo componente
> `Paginacao` (C · Paginação, `u3vQjz` no pen), com "Mostrando 51–100 de 132" e os botões Anterior e
> Próxima, nas quatro telas. A página mora na URL (`?pagina=`) e entra no histórico. Trocar de aba,
> filtro ou busca volta à página 1, e uma página depois do fim volta para a última. A A03 do Gerente na
> página 2 é o frame `BGJkG` (D04.1), medido no grupo `gerente`.
>
> Escolhas além do texto: o `total` é o do recorte com a busca aplicada, e a A12, que conta eventos, diz
> "Mostrando 51–100 de 132 eventos".


## Como é hoje

Quatro leituras do Hub param em 50 linhas, e nenhuma diz à tela que parou.

| Tela | Rota | Consulta | Ordem | Corte |
|---|---|---|---|---|
| A03 · Clientes (Dono e correspondente) | `GET /hub/admin/clientes` | `DrizzleLeiturasDoHub.carteira` | `atualizado_em desc` | `DrizzleLeiturasDoHub.ts:264-270` |
| B04 · Meus clientes (corretor) | `GET /hub/corretor/clientes` | `carteiraDoCorretor` | `atualizado_em desc` | `DrizzleLeiturasDoCorretor.ts:493-508` |
| A07 · Financiamentos (o "Ver todos" da C01, do correspondente) | `GET /hub/admin/financiamentos` | `filaDeProcessos` | `p.atualizado_em asc` (o mais parado primeiro) | `DrizzleLeiturasDoHub.ts:621-649` |
| A12 · Auditoria (Dono) | `GET /hub/admin/auditoria` | `trilha` | `e.em desc` | `DrizzleLeiturasDoHub.ts:954-986` |

As rotas estão em `hub/handlers/internal.ts:11,35,41,51`.

**O que a tela sabe hoje:**
- A A03, a B04 e a A07 recebem uma `contagem` por aba, que conta tudo, não só as 50. As abas mostram o
  número certo ("Todos 132"), e a tabela mostra 50 linhas sem dizer que há mais.
- A A12 recebe `total` (o schema está em `TrilhaDeAuditoria.ts:26-40`) e escreve "132 eventos no
  período" (`AuditoriaConectada.tsx:47-52`) acima de uma lista de 50.
- A B04 tem busca na API (`busca`, `CarteiraDoCorretor.ts:17`), e o comentário assume o corte ("a
  lista chega com 50 linhas no máximo (item 33)", `corretor/conectadas/ClientesConectada.tsx:37`).
  A A03 não tem busca.
- A escolha do processo da "Nova simulação" já contorna o corte: lê as duas abas que aceitam
  simulação separadas e avisa quantos ficaram de fora (`deFora`, `lib/hub/novaSimulacao.ts:40-53`,
  `correspondente/conectadas/useNovaSimulacao.tsx:32-37`). É o único lugar que avisa.
- As ordens não têm desempate: duas linhas com o mesmo `atualizado_em` (ou `em`) podem trocar de
  lugar entre duas leituras.
- **Pen:** nenhum texto de paginação no `design/dw-hub.pen` ("Anterior", "Próxima", "Mostrando…",
  "Carregar mais": nenhum). **Não há desenho.**

## O que muda

### Contrato de paginação (API)

Um contrato só, por **página numerada** (offset), nas quatro rotas:

- **Entrada:** `pagina: z.coerce.number().int().min(1).default(1)`, somada ao schema de entrada de
  cada usecase. O tamanho fica fixo em 50 (`POR_PAGINA`, uma constante em `hub/repositories`), sem
  parâmetro: ninguém precisa escolher, e um `porPagina=10000` viraria o corte de volta ao contrário.
- **Saída:** cada leitura ganha `pagina: { atual: number; porPagina: number; total: number }`.
  - `total` é o total do recorte pedido (aba, filtro, busca), que já sai hoje:
    - A03, A07: `contagem[aba ?? 'TODOS']`, com o mesmo recorte;
    - B04: a contagem da aba **com a busca aplicada**. Hoje a contagem ignora a busca, e pede um
      `count` a mais (`DrizzleLeiturasDoCorretor.ts:470-480`);
    - A12: o `total` que já existe.
  - Página além do fim devolve lista vazia com o `total` certo, sem erro. A tela volta para a
    última.
- **SQL:** `limit ${POR_PAGINA} offset ${(pagina - 1) * POR_PAGINA}`, com desempate por `id` em
  toda ordem (`order by carteira.atualizado_em desc, carteira.id`, `order by e.em desc, e.id desc`…),
  para a página não repetir nem pular linha entre duas leituras.
- A12 mantém o campo `total` na raiz, por compatibilidade, e ele passa a ser igual a
  `pagina.total`. Sai numa PR seguinte.

**Por que offset e não cursor.**
- As listas são curtas: dezenas a poucas centenas de clientes, e a trilha filtrada por período (a
  semana, por padrão).
- A tela precisa de "página 3 de 7" e do total, que o offset dá de graça.
- A auditoria é a única que cresce sem parar, e tem índice em `(em)`
  (`shared/db/drizzle/schema/auditoria.ts`). Se o offset dela ficar lento em período longo, ela troca
  para cursor (`antesDe: em,id`) sozinha, sem mudar as outras.

### Tela

**Componente novo `Paginacao`** (`components/hub/Paginacao.tsx`), abaixo da `Tabela`, só quando
`total > porPagina`:
- texto: "Mostrando 51–100 de 132" (A12: "de 132 eventos");
- dois botões `Botao` secundários, "Anterior" e "Próxima", desabilitados na primeira e na última
  página. Sem números de página: com 3 a 5 páginas, dois botões bastam.
- a página vai na URL (`?pagina=2`), junto da aba (`ClientesConectada.tsx:78`,
  `FinanciamentosConectada.tsx:51-53`), para o Voltar do navegador e o link colado voltarem à mesma
  página.
- trocar de aba ou de busca volta para a página 1.
- a leitura usa o `manterAoTrocar` do `useLeitura` (`lib/hub/api.ts:390`), como a B02 faz: a página
  velha fica esmaecida enquanto a nova chega, sem esqueleto.

**Antes do código, o pen:** o componente entra no `dw-hub.pen`, e a A03 ganha um frame com ele (a
régua mede a story com 132 clientes na página 2). Divergência se resolve com token.

**Textos:** "Mostrando {de}–{até} de {total}", "Anterior", "Próxima". Nada de "Caixa".

### O que não muda

- A "Nova simulação" segue lendo as duas abas e avisando o `deFora`. Com paginação ela poderia ler
  todas as páginas, mas o aviso já resolve o caso raro. Ver pergunta 3.
- As contagens das abas.

Sem migration, sem auditoria nova (as leituras são `somente-leitura`), sem notificação.

## Fora do escopo

- Busca na A03 e filtros da A12. Os filtros do pen estão escondidos (#134); quando voltarem, usam o
  mesmo `pagina`.
- Ordenar por coluna.
- As outras listas curtas (leads da B02, interesses da B05, equipe da A11), que não têm corte hoje.
  Se um dia tiverem, usam o mesmo contrato.
- A aba Histórico da C02 (task 19), que tem limite próprio (`EVENTOS_DO_HISTORICO`,
  `DrizzleLeiturasDasAbas.ts:167`).

## Perguntas em aberto (para o Gabriel)

1. **Página numerada ou "Carregar mais"?** Proposta: numerada com Anterior/Próxima. "Carregar mais"
   acumula linhas na tela, perde a posição no Voltar e não combina com o total no topo.
2. **Um passo antes, sem pen?** Se o desenho demorar, a primeira PR pode ser só API mais o texto
   "Mostrando 50 de 132. Refine pela aba." abaixo da tabela, sem botões. Assim o corte deixa de ser
   calado. Proposta: fazer assim, e a paginação completa na segunda PR, com o pen.
3. **A "Nova simulação" com mais de 50 por aba?** Proposta: deixar o aviso de hoje. Com o correspondente
   tendo dezenas de processos, 50 por etapa não chega.
4. **50 por página?** Proposta: manter. É o corte de hoje, e cabe numa tela de desktop com rolagem.

## Pronto quando

- **API, por rota** (teste de integração no Postgres local, com 120 linhas semeadas):
  - `?pagina=1` devolve 50, `?pagina=3` devolve 20, e `pagina.total = 120`;
  - `?pagina=4` devolve lista vazia com `total = 120`;
  - duas linhas com o mesmo `atualizado_em` não se repetem entre as páginas 1 e 2 (desempate por
    `id`);
  - B04 com `busca`: o `total` é o da busca, não o da aba.
- **Schema:** `pagina=0` e `pagina=abc` respondem `ENTRADA_INVALIDA`.
- **Site:**
  - teste unitário da função pura que monta o texto e o estado dos botões
    (`lib/hub/paginacao.ts`: primeira, meio, última, página vazia, total menor que uma página);
  - story da `Paginacao` e da A03 com 132 clientes na página 2, medida pela régua
    (`bun fidelity --group gerente`, código 0);
  - E2E com `page.route`: A03 com 132 clientes, "Próxima" pede `?pagina=2`, o texto vira
    "Mostrando 51–100 de 132", e o Voltar do navegador volta à página 1. Trocar de aba volta à
    página 1.
- `rotasDoHub.test.ts` segue verde (a URL com `?pagina` é a mesma rota).
- `/revisar-pr` antes de abrir.

## Tamanho e dependências

**Média.** API em quatro leituras e quatro usecases, um componente novo e quatro telas. Nenhuma
migration.
- Depende do desenho no pen (ou da pergunta 2, para a primeira PR).
- Toca as mesmas consultas da 41: se andarem juntas, a 41 entra antes.
- A 32 (índice de `evento_auditoria`) não é pré-requisito: a trilha filtra por `em`, que já tem
  índice.
