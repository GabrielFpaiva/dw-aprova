# Simulação: campos do PDF opcionais e sem proponentes

Decidido com o Gabriel em 28/09/2026. Altera a spec `2026-09-24-simulacao-pdf-caixa-design.md`.

## O problema

Para salvar uma simulação na C04, o correspondente precisa preencher, além do PDF e dos valores de
base, oito campos que vêm do PDF, as sete perguntas e pelo menos um proponente. Quando o leitor não
acha um desses campos no PDF, ou o PDF da Caixa não traz, o correspondente fica sem conseguir salvar.
Os proponentes também não deveriam existir no Hub: são dado pessoal de mais gente, que ninguém usa.

## Decisões

| # | Decisão |
|---|---|
| 1 | Continuam obrigatórios o PDF e os sete valores de base: valor da unidade, renda considerada, entrada, subsídio, valor financiado, prazo e parcela. É o que as outras telas leem (C02, B08, o app). |
| 2 | Passam a ser opcionais os oito campos do PDF que eram obrigatórios: valor de avaliação, cota máxima, comprometimento da renda, sistema de amortização, juros nominais, juros efetivos, item de produto e data da simulação. Os outros campos do PDF já eram opcionais. |
| 3 | Cada uma das sete perguntas é opcional sozinha: sim, não ou sem resposta. Acaba a regra de que as sete vêm juntas. |
| 4 | Os proponentes saem de tudo: entidade, schemas, leitor do PDF, leituras, cópia LGPD, seed e a tabela `simulacao_proponente`, com os dados que ela tiver. |
| 5 | O que vier preenchido é validado como hoje (dinheiro com duas casas, percentual até 100, prazo entre 1 e 420, texto até 120). Opcional quer dizer que pode vir vazio, e não que qualquer valor serve. |

## API (`financiamento`)

- `Simulacao.criar` deixa de conferir `OBRIGATORIOS_NOVOS`, a lista de proponentes e a presença de
  `perguntas`. O PDF continua sendo exigido ali.
- `PerguntasDaSimulacao` passa a ter `boolean | null` em cada pergunta, e `perguntas` deixa de ser
  nulo como um todo. A simulação antiga, de antes do PDF, fica com as sete nulas, que é o mesmo que
  "sem resposta".
- `ValoresSimulacao` passa a aceitar `null` nos oito campos. O schema de entrada do
  `RegistrarSimulacao` segue a entidade.
- Saem `ProponenteDaSimulacao`, `proponentes` dos props, dos schemas de entrada e saída, do
  repositório Drizzle e do leitor (`lerItens`, `LeitorDeSimulacaoCaixa`). O "Y" de "Lido: X de Y
  campos" deixa de contar os proponentes.

## Banco

Uma migration só:

- `drop table simulacao_proponente`;
- `drop constraint simulacao_perguntas_check` (a das sete juntas).

Os `NOT NULL` e o `simulacao_valores_check` dos valores de base ficam. A migration é aplicada à mão
no banco de produção pelo pooler, porque o Render não roda o preDeploy. O número depende da ordem do
merge com a #98, que já ocupa `0040`–`0042`: se a #98 entrar antes, esta é a `0043`; se não, a #98
renumera as dela.

## C04 (`CadastrarSimulacao`)

- Some o bloco de proponentes, com o estado e a validação dele em `lib/hub/simulacao.ts`.
- Os oito campos passam a `obrigatorio: false` em `CAMPOS_DA_SIMULACAO`. As perguntas já aceitam
  `null` no formulário, e perdem a exigência de resposta antes de salvar.
- "Salvar" liga com o PDF e os sete valores de base.

## Fora do escopo

Tornar opcionais o PDF ou os valores de base. Mexer nas telas que leem a simulação: elas leem os
valores de base, que continuam obrigatórios.

## Testes

- Entidade: `criar` só com o PDF e os valores de base; perguntas parciais; valor inválido num campo
  opcional ainda é recusado.
- Constraints contra o Postgres: perguntas parciais gravam; a tabela de proponentes não existe mais.
- `lib/hub/simulacao.test.ts`: o formulário sem os oito campos e sem perguntas é enviável; sem valor
  de base, não.
- Leitor: `lerItens` não devolve mais proponentes.
