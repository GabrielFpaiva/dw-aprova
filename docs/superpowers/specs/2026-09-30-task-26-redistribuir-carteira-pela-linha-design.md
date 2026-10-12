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
- **A tela só usa ao desativar.** O D03.1 (desativar corretor com carteira, `xjBPH`) pede o destino e a
  `DesativarUsuario` transfere na mesma transação (#141). Na linha da equipe, `REDISTRIBUIR` (corretor e
  correspondente ativos) leva à G06 (`EquipeConectada.tsx`).
- **Pen:** D03.1 e D03.2 desenham o destino na desativação; não há redistribuição avulsa.

## O que muda (proposta)

- **Diálogo "Redistribuir"** na linha, na casca do D03.1, com o mesmo seletor de destino:
  - **corretor:** "Passar a carteira de <nome>" — destino: os corretores ativos menos ele; a nota diz o que
    vai ("12 clientes, 3 negociações e 2 leads passam para <destino>"), lido da carga da linha. Chama
    `POST /equipe/:id/carteira`. É a carteira inteira (pergunta 2).
  - **correspondente:** "Passar os processos de <nome>" — destino: correspondentes ativos menos ele;
    leva **todos** os processos abertos dele, pela lista que a carga já conhece (pergunta 3). Chama
    `POST /equipe/redistribuicao`.
- Depois: a D03 relida com a carga nova, e o aviso verde "Carteira passada para <destino>." / "Processos
  passados para <destino>.". Erros: `DESTINO_INVALIDO` → o texto do D03.2; os de sempre.
- Sai a pendência `redistribuir-carteira-pela-linha`.
- **Pen antes do código:** frames **D03.7 · Passar a carteira** e **D03.8 · Passar os processos**,
  clonados do D03.1, no grupo `gerente`.
- Se a leitura não trouxer os ids dos processos do correspondente, ela ganha o campo (é a lista que a C06
  já conta).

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
- Testes de componente dos dois diálogos e e2e com `page.route` (abre na linha, escolhe, a linha relida
  com carga zero, o destino com a carga somada; `DESTINO_INVALIDO` com o texto).
- `/revisar-pr`.

## Tamanho

Média: API pronta; dois diálogos, a leitura dos processos (se faltar) e o pen.
