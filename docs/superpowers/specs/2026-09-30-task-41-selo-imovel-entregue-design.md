# 41 · API · Selo "Imóvel entregue" na carteira — design

> Origem: "P2 que ficaram de fora em 29/09" (`docs/BACKLOG.md:155`), da PR #130 (registrar a entrega
> do imóvel na B08, task 12). Task 41 no ClickUp.
>
> **Proposta, não implementada.** Dono sugerido: sem dono no ClickUp; cabe a quem fez a #130.

## Como é hoje

Depois de "Registrar entrega" a negociação vai para `IMOVEL_ENTREGUE`. As telas de negociação sabem
disso, mas as de cliente seguem dizendo "Contrato assinado".

**As duas reduções que juntam as etapas**

- `CARTEIRA`, a leitura da A03 (clientes do Dono e do correspondente) e do detalhe do cliente (A04 do
  Dono e B16 do corretor, que usam `detalheDoCliente`):
  `when neg.etapa in ('CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE') then 'CONTRATO_ASSINADO'`
  (`hub/repositories/DrizzleLeiturasDoHub.ts:93`). O comentário do bloco diz de propósito
  "contrato assinado (ou entregue)" (`:57-58`).
- `carteiraDe`, a leitura da B04 (carteira do corretor), repete a mesma linha
  (`hub/repositories/DrizzleLeiturasDoCorretor.ts:422`).

**As listas de etapa**

- `ETAPAS_COMERCIAIS` termina em `CONTRATO_ASSINADO` (`hub/repositories/LeiturasDoHub.ts:32-42`).
  O `ETAPAS_DO_CLIENTE` da B04 estende essa lista (`:419-425`).
- As abas repartem as etapas: `ABAS_DA_CARTEIRA.CONTRATO_ASSINADO = ['CONTRATO_ASSINADO']`
  (`LeiturasDoHub.ts:46-51`), e na B04 o `CONTRATO_ASSINADO` fica em `EM_NEGOCIACAO` (`:429-438`).
- Os schemas de saída validam contra essas listas: `CarteiraDeClientes.ts:32`,
  `CarteiraDoCorretor.ts:33` e `DetalheDoCliente.ts:21` (`z.enum(...)`).

**No site**

- `ETAPA_CLIENTE` (`components/hub/etapas.ts:31-52`) não tem entrada para entregue. A B04 tem o
  mapa dela em `components/hub/corretor/Clientes.tsx:15-30`.
- A leitura da **negociação** já separa: `LINHA_DA_NEGOCIACAO` devolve `ENTREGUE`
  (`DrizzleLeiturasDoHub.ts:174`), e o site tem `ENTREGUE: { rotulo: 'Imóvel entregue', tom: 'green' }`
  (`etapas.ts:83`). A A05 e a B08 mostram certo.
- O card do próximo passo da B16 também já diz "Imóvel entregue" (`proximoPasso.ts:47`,
  `dono/conectadas/ClienteConectada.tsx:284-289`). Na B16 de um cliente entregue, o card diz
  "Imóvel entregue" e o selo do cabeçalho diz "Contrato assinado"
  (`ClienteConectada.tsx:368`, `rotuloNoCabecalho(cliente.etapa, ETAPA_CLIENTE[cliente.etapa])`).
- A jornada da A04/B16 já tem o passo `IMOVEL_ENTREGUE` (`LeiturasDoHub.ts:70-80`,
  `DrizzleLeiturasDoHub.ts:448-451`).

## O que muda

**Regra.** A etapa comercial do cliente ganha `IMOVEL_ENTREGUE`, depois de `CONTRATO_ASSINADO`. A
redução passa a separar as duas.

**API**
- `ETAPAS_COMERCIAIS`: acrescenta `'IMOVEL_ENTREGUE'` no fim. Entra por consequência no
  `ETAPAS_DO_CLIENTE` e nos três `z.enum` de saída.
- `CARTEIRA` (`DrizzleLeiturasDoHub.ts:92-93`) e `carteiraDe` (`DrizzleLeiturasDoCorretor.ts:421-422`):
  ```sql
  when neg.etapa = 'IMOVEL_ENTREGUE' then 'IMOVEL_ENTREGUE'
  when neg.etapa = 'CONTRATO_ASSINADO' then 'CONTRATO_ASSINADO'
  ```
  O comentário de `:57-58` perde o "(ou entregue)".
- **Abas.** Todo cliente cai em exatamente uma (`LeiturasDoHub.ts:45`), então a etapa nova precisa
  de aba:
  - A03: `ABAS_DA_CARTEIRA.CONTRATO_ASSINADO = ['CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE']`. O id da aba
    não muda (é contrato da rota, `?aba=CONTRATO_ASSINADO`); o rótulo fica na pergunta 1.
  - B04: `IMOVEL_ENTREGUE` entra em `EM_NEGOCIACAO`, ao lado do `CONTRATO_ASSINADO`, onde ele já está.
    Ver a pergunta 2.
- Os contadores (`contagem`) não mudam de forma: são por aba.

**Site**
- `EtapaCliente` e `ETAPA_CLIENTE` (`etapas.ts`) ganham
  `IMOVEL_ENTREGUE: { rotulo: 'Imóvel entregue', tom: 'green' }`, o mesmo do `ENTREGUE` da
  negociação. O mapa da B04 (`corretor/Clientes.tsx`) herda.
- `rotuloNoCabecalho` não precisa de longo: "Imóvel entregue" cabe.
- Conferir quem decide pela etapa do cliente no site:
  - `destinoDeAbrirNegociacao` e `destinoDeRegistrarInteresse` (`lib/hub/negociacaoDoCliente.ts:17-38`)
    só oferecem destino antes da escolha, então a etapa nova cai no `null`, como o
    `CONTRATO_ASSINADO`.
- Stories: `Clientes.stories.tsx` (A03 e B04) e `Cliente.stories.tsx` ganham um cliente entregue.

**Banco:** nada. `IMOVEL_ENTREGUE` já existe no enum da negociação; a mudança é só na leitura.
**Notificação e auditoria:** nada.

**Pen.** O selo "Imóvel entregue" já existe como tom verde na A05. As telas A03, B04 e B16 no pen
não têm um cliente entregue. Não é divergência de medida (a régua mede a story com dado fixo), mas a
36 pode acrescentar um exemplo.

## Fora do escopo

- O que o corretor ou o Dono **faz** com um cliente entregue (nova compra, pós-venda). Hoje a
  negociação entregue é a "que conta" e não há ação nova. Continua assim.
- Indicadores da A01 e da B01 que contam contrato ou negociação ativa
  (`DrizzleLeiturasDoCorretor.ts:253-256` já tira `IMOVEL_ENTREGUE` das ativas).
- A C01/A07 do correspondente, que é por processo, não por cliente.

## Perguntas em aberto (para o Gabriel)

1. **Rótulo da aba da A03.** A aba "Contrato assinado" passa a ter os entregues também. Proposta:
   manter "Contrato assinado", porque todo entregue assinou, e o selo da linha diz qual é. A
   alternativa, "Contrato e entrega", muda o pen.
2. **B04: entregue em "Em negociação"?** Hoje o contrato assinado já está lá (`LeiturasDoHub.ts:437`),
   e o entregue vai junto por não ter aba melhor. Proposta: manter, e abrir task se o corretor pedir
   uma aba "Concluídos". Tirar o entregue da carteira não é opção: é cliente dele, e a regra das abas
   é que todo cliente cai numa.
3. **Ordem.** O entregue, parado há semanas, vai para o fim da lista pela data de atualização
   (`order by atualizado_em desc`). Proposta: nada a fazer.

## Pronto quando

- **Teste de integração da leitura** (Postgres local, na suíte da `DrizzleLeiturasDoHub`): cliente com
  negociação em `IMOVEL_ENTREGUE` sai com `etapa: 'IMOVEL_ENTREGUE'`:
  - na `carteira()`, contado e listado na aba `CONTRATO_ASSINADO`;
  - no `detalheDoCliente()`;
  - na `carteiraDoCorretor()`, contado em `EM_NEGOCIACAO`.
  Um cliente em `CONTRATO_ASSINADO` segue `CONTRATO_ASSINADO`.
- Os três usecases validam a saída com a etapa nova (o teste de usecase, com uma leitura falsa devolvendo a etapa, não quebra no
  `z.enum`).
- **Site:** teste unitário de que `ETAPA_CLIENTE` cobre todas as `ETAPAS_COMERCIAIS`. Uma lista espelho
  no site, com o comentário apontando para a API, basta.
- A story da A03 com um entregue mostra "Imóvel entregue" verde.
- **E2E do percurso** (`e2e/percurso-da-reuniao.spec.ts`): o passo 15 (`:365-373`) confere
  "Imóvel entregue" no cabeçalho da B08. Ele passa a abrir também a B16 do cliente e conferir o mesmo
  texto no selo do cabeçalho, que hoje diria "Contrato assinado".
- `/revisar-pr` antes de abrir.

## Tamanho e dependências

**Pequena.** Nenhuma migration. Não depende de outra task. Toca a mesma leitura que a 42 (paginação
da A03 e da B04): se as duas andarem juntas, a 41 entra primeiro, porque é menor.
