# 26 · Hub · Redistribuir carteira pela linha da equipe (D03) — design

> Linha 26 do `docs/BACKLOG.md` ("ao desativar, a redistribuição já pede destino: #141") e a pendência
> `redistribuir-carteira-pela-linha` de `site/lib/hub/pendencias.ts`. Spec escrita em 12/10 pelo pipeline;
> **as decisões de produto estão em "Perguntas".**

## Como é hoje

- **A API já move as duas coisas:**
  - a carteira do corretor: `POST /equipe/:id/carteira` → `TransferirCarteira` (clientes, negociações,
    interesses, visitas e leads de que ele é responsável, tudo para um corretor ativo; origem corretor
    ativo ou não). Só o Gerente.
  - os processos do correspondente: `POST /equipe/redistribuicao` → `RedistribuirProcessos` (lote de
    `processoIds`, até 200, para um correspondente ativo, indisponível aceito). Só o Gerente.
- **O que a API não cobre para a linha (review da #251):**
  - o `RedistribuirProcessos` recebe ids de **negociação** (`DrizzleProcessosDoCorrespondente.transferir`
    resolve cada id em `negociacao.id`, e conta como aberta toda negociação não terminal, com ou sem
    `processo_caixa`), e não confere de quem eles são agora: um id guardado pela tela que outro Gerente já
    passou adiante é tirado do dono novo, calado;
  - o lote vai até 200 ids, e dividir perde o tudo-ou-nada;
  - a carga da linha não é a régua do que se move: a do corretor conta só clientes, e a do correspondente
    conta `processo_caixa` aberto, enquanto a transferência move negociações não terminais
    (`listarAbertosDe`).
  - O `DesativarUsuario` já faz o certo para o correspondente: lê os abertos da origem **dentro da
    transação**, com origem e destino travados na ordem do id, e move todos (`levarOsProcessos`).
- **A tela só usa ao desativar.** O D03.1 (desativar corretor com carteira, `xjBPH`) pede o destino e a
  `DesativarUsuario` transfere na mesma transação (#141). Na linha da equipe, `REDISTRIBUIR` (corretor e
  correspondente ativos) leva à G06 (`EquipeConectada.tsx`).
- **Pen:** D03.1 e D03.2 desenham o destino na desativação; não há redistribuição avulsa.

## O que muda (proposta)

- **Diálogo "Redistribuir"** na linha, na casca do D03.1, com o mesmo seletor de destino:
  - **corretor:** "Passar a carteira de <nome>" — destino: os corretores ativos menos ele; a nota diz "A
    carteira inteira de <nome> passa para <destino>: clientes, negociações, interesses, visitas e leads.",
    sem números: a linha só tem a contagem de clientes, e um número de outra régua seria mentira (nota do
    revisor da #251, seção 2 da `revisar-pr`, "Contagem que não é a da lista"). Chama
    `POST /equipe/:id/carteira`. É a carteira inteira (pergunta 2).
  - **correspondente:** "Passar os processos de <nome>" — destino: correspondentes ativos menos ele; leva
    **todos** os abertos dele (pergunta 3). Chama a **operação nova pela origem**, abaixo, e não o
    `POST /equipe/redistribuicao`.
- **API: passar os processos pela origem.** `POST /equipe/:id/processos` → `TransferirProcessos`, só o
  Gerente, `{ destinoId }`. Na mesma transação: trava origem e destino na ordem do id (a do
  `DesativarUsuario`), lê os abertos da origem (`listarAbertosDe`), move todos (`transferir`), grava a
  `redistribuicao` e audita. O miolo é o `levarOsProcessos` do `DesativarUsuario`, extraído para uma função
  que os dois usam (como a `transferirCarteira`). Sem limite de 200, sem ids vindos da tela, e o que outro
  Gerente moveu antes já não é da origem e não entra. Recusas: `DESTINO_INVALIDO` (422, inclui destino =
  origem), `NADA_A_TRANSFERIR` (409, origem sem aberto). O `RedistribuirProcessos` fica como está, para a
  escolha processo a processo (fora do escopo).
- **Sem o que passar, sem o botão.** A leitura da equipe só oferece `REDISTRIBUIR` a quem tem o que mover,
  pela **mesma régua da transferência**: `carteira.tamanho` para o corretor, `listarAbertosDe` para o
  correspondente (não a `carga` da linha). A API recusa a origem vazia como rede: `NADA_A_TRANSFERIR` no
  `TransferirProcessos`, e o usecase `TransferirCarteira` passa a recusar a carteira vazia do mesmo jeito
  (`carteira.tamanho` zero depois da trava), em vez de responder tudo zero (review da #251). A recusa fica no
  usecase, não na função `transferirCarteira`: a desativação já pula a carteira vazia antes de chamá-la.
- Depois: a D03 relida com a carga nova, e o aviso verde com o que a resposta diz que se moveu: "Carteira
  passada para <destino>: <n> clientes." (o `movidos` do `TransferirCarteira`) / "<n> processos passados
  para <destino>." (o `movidos` da operação nova). Erros: `DESTINO_INVALIDO` → o texto do D03.2;
  `NADA_A_TRANSFERIR` → "Não há mais o que passar: outra pessoa já passou." com a D03 relida; os de sempre.
- Sai a pendência `redistribuir-carteira-pela-linha`.
- **Pen antes do código:** frames **D03.7 · Passar a carteira** e **D03.8 · Passar os processos**,
  clonados do D03.1, no grupo `gerente`.
- A leitura da equipe **não** ganha os ids dos processos: a operação nova lê a origem no servidor.

## Fora do escopo

- Escolher cliente a cliente (redistribuição parcial do corretor): a API move a carteira inteira.
- Rebalancear automático pela carga.

## Perguntas (para o Gerente)

1. **Diálogo na linha (proposta) ou tela de carga (65/66/67 do mapa)?**
2. **Carteira inteira do corretor?** Proposta: sim, é o que a API faz e o que a desativação já usa; parte
   da carteira pediria um usecase novo.
3. **Processos do correspondente: todos ou escolher quais?** Proposta: todos, numa primeira versão;
   escolher pede lista com seleção (a 67 do mapa).
4. **O corretor de origem é avisado?** Proposta: não há notificação hoje na transferência; o destino
   também não é avisado. Sugerir um aviso ao destino ("<n> clientes passaram para você") numa task à
   parte.

## Pronto quando

- Stories D03.7 e D03.8 com `fidelity`; `bun fidelity --group gerente` com 0.
- Testes do `TransferirProcessos`: move todos os abertos da origem, inclusive negociação sem
  `processo_caixa`; mais de 200 de uma vez; `NADA_A_TRANSFERIR`; `DESTINO_INVALIDO` com destino = origem. E
  uma corrida no Postgres: outro Gerente passa um processo da origem com o diálogo aberto, e ele não volta.
- Teste da leitura da equipe: sem o que passar, sem `REDISTRIBUIR`, pela régua da transferência.
- Testes de componente dos dois diálogos e e2e com `page.route` (abre na linha, escolhe, a linha relida
  com carga zero, o destino com a carga somada; `DESTINO_INVALIDO` e `NADA_A_TRANSFERIR` com o texto).
- `/revisar-pr`.

## Tamanho

Média: um usecase novo (pela origem, com o miolo do `DesativarUsuario`), a recusa da carteira vazia, a
regra do `REDISTRIBUIR` na leitura, dois diálogos e o pen.

## Como fechou (12/10)

As quatro propostas foram decididas pelo Gabriel em 12/10.

- **D03.7 · Passar a carteira** (`OdCdp`) e **D03.8 · Passar os processos** (`ywAkd`) são o mesmo
  componente (`gerente/PassarCarga.tsx`), na casca do D03.1, mas a nota é navy: a pessoa continua na
  equipe.
- **Corretor:** `POST /equipe/:id/carteira`, a carteira inteira. O aviso verde conta o que a API moveu
  (clientes, negociações, interesses, visitas, leads), e não só os clientes da linha.
- **Correspondente:** `POST /equipe/redistribuicao` ganhou `origemId`, como alternativa a `processoIds`.
  A API lê os processos abertos da origem dentro da transação, e não pela tela, então o processo que
  chegou depois da leitura também vai. Isso dispensou o campo novo na leitura da equipe. Recusas novas:
  `ORIGEM_INVALIDA` (422, origem que não é correspondente) e `SEM_PROCESSOS_ABERTOS` (409). A
  auditoria do `redistribuir_processos` guarda o `origemId`.
- **Aviso a quem recebe:** fica para uma task à parte, como foi decidido. Está anotado na linha da 26 do
  BACKLOG, ainda sem número.
