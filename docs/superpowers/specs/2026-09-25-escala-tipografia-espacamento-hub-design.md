# Escala do Hub: texto maior, espaço menor, em tokens

**Data:** 2026-09-25
**Status:** decidida com o Gabriel em 25/09. Próximo passo: o plano de implementação.

## Por quê

Testando o Hub local em 24/09, o Gabriel apontou que o texto está pequeno e sobra espaço entre os
elementos (`docs/ajustes-de-design-hub.md`, item Geral 1). O pedido é aumentar a fonte e diminuir
os espaçamentos no Hub inteiro.

Hoje isso não se faz mudando um token, porque não existe token de tipografia nem de espaçamento.
O `design/dw-hub.pen` tem 12.229 nós em 95 telas, e cada um guarda `fontSize`, `gap` e `padding`
como número solto. No CSS do Hub são 147 `font-size` e 309 `gap`/`padding` em px. A régua de
fidelidade compara tela com pen, então mudar só um lado reprova tudo.

**Sucesso:** o Hub inteiro sobe de tamanho de texto e aperta o espaçamento na escala abaixo, a
régua fica verde em todos os grupos, e o próximo ajuste de escala é trocar valores de variável,
não 12 mil números.

## Decisões

| # | Decisão | Origem |
|---|---|---|
| 1 | Escala **moderada**: texto do corpo +2px, títulos cerca de +10%, espaçamento ×0,75. | Gabriel |
| 2 | O ajuste vira **token** nos dois lados, pen e CSS, com os mesmos nomes. Aplicado por script, não à mão. | Gabriel |
| 3 | Os tokens se chamam pela posição na escala (`texto-1`…`texto-16`, `espaco-1`…`espaco-16`), não pelo valor, para o nome continuar certo quando o valor mudar. | Gabriel |
| 4 | Fica fora: espaçamento de 1 a 6px, valores acima de 32px, ícone, largura, altura, raio e `lineHeight`. | Gabriel |
| 5 | Só o Hub. A landing (`app/globals.css`) e o app do cliente não mudam. | Gabriel |
| 6 | Colunas que apertarem com o texto maior são ajustadas tela a tela, no pen e no TSX, depois da escala. | Gabriel |

## A tabela

**Texto** (`fontSize` no pen, `font-size` no CSS):

| token | texto-1 | texto-2 | texto-3 | texto-4 | texto-5 | texto-6 | texto-7 | texto-8 | texto-9 | texto-10 | texto-11 | texto-12 | texto-13 | texto-14 | texto-15 | texto-16 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hoje | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 23 | 24 | 26 | 30 | 34 | 36 |
| novo | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 26 | 27 | 29 | 33 | 37 | 40 |

**Espaçamento** (`gap` e `padding` no pen; `gap`, `padding` e `padding-*` no CSS), ×0,75
arredondado para cima a partir de ,5:

| token | espaco-1 | espaco-2 | espaco-3 | espaco-4 | espaco-5 | espaco-6 | espaco-7 | espaco-8 | espaco-9 | espaco-10 | espaco-11 | espaco-12 | espaco-13 | espaco-14 | espaco-15 | espaco-16 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| hoje | 8 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 18 | 20 | 22 | 24 | 26 | 28 | 30 | 32 |
| novo | 6 | 8 | 8 | 9 | 10 | 11 | 11 | 12 | 14 | 15 | 17 | 18 | 20 | 21 | 23 | 24 |

`espaco-2` e `espaco-3`, e também `espaco-6` e `espaco-7`, terminam com o mesmo valor. Continuam
tokens separados porque hoje são valores diferentes no desenho, e um ajuste futuro pode querer
separá-los de novo.

## Onde a mudança mora

**Pen.** Os 32 tokens entram em `variables` do `dw-hub.pen`, como `{type: "number"}`, ao lado de
`radius-card`. Todo `fontSize`, `gap` e `padding` (número ou item da lista de `padding`) cujo valor
está na tabela vira `$texto-n` ou `$espaco-n`, em qualquer profundidade, inclusive nas overrides
de `descendants` das instâncias.

Um teste em 25/09 confirmou que o Pen aplica variável nesses três campos. A C01 tokenizada com os
valores de hoje sai praticamente igual ao alvo da régua, e com os valores novos muda a tela
inteira. O schema do Pen declara os três como `NumberOrVariable`.

**CSS.** Os mesmos 32 entram em `app/dwhub/tokens.css`, que já guarda `--radius-card` e as cores,
como `--texto-n` e `--espaco-n`. O script reescreve, nos arquivos de CSS do Hub, só os valores da
tabela, e deixa o resto como está:

- `components/hub/catalogo.css`
- `app/dwhub/(protegido)/hub.css`
- `app/dwhub/login/login.css`, `duas-etapas/duas-etapas.css`, `recuperar-senha/recuperar-senha.css`,
  `convite/[token]/convite.css`, `sem-permissao/sem-permissao.css`, `components/auth-layout.css`

Seletores que carregam o valor no nome (`[data-respiro="13"]`) não mudam de nome. O valor em px
dentro da regra é que vira token.

**TSX.** O único espaçamento passado por código é o `respiro` da `Tabela` (10, 12 ou 13, via
`--tabela-respiro` inline). Ele passa a apontar para o token correspondente. `size` de ícone e
`largura` de coluna não mudam na escala.

**Script.** `scripts/escala/`, com a tabela num arquivo só, lido pelos dois passos:

- `tokenizar`: troca os valores pelas variáveis, gravando os valores de hoje. Não pode mudar nada
  na tela.
- `escalar`: grava os valores novos nas variáveis, no pen e no `tokens.css`.

Os dois passos são idempotentes. O que escreve no `.pen` só roda com o Pen fechado, porque o app
só grava com Save manual e sobrescreveria o arquivo com o documento em memória.

## Ordem, e a prova de cada passo

1. **Tokenizar** pen e CSS com os valores de hoje. Prova: `bun fidelity --group <g>` verde em todos
   os grupos, sem re-exportar alvo, porque nada visual mudou. É um commit sozinho.
2. **Escalar**: valores novos nos dois lados. Re-exportar os alvos das 95 telas
   (`bun fidelity:pen export --group <g>`) com o Pen aberto só no `dw-hub.pen`. Prova: régua verde
   em todos os grupos, agora novo contra novo.
3. **Ajustar o que apertou**: listar texto quebrado ou cortado por tela e o conteúdo que passou do
   quadro (o `Get` do Pen devolve `ctx.problems`), e corrigir tela a tela. Um commit por tela.

Tudo num PR só, com os três passos separados em commits.

## Riscos

- **O Pen junta cópias com os mesmos ids num documento só em memória.** Foi o que aconteceu no
  teste de 25/09: o `dw-hub.pen` aberto passou a mostrar as variáveis das cópias. O export só roda
  com o `dw-hub.pen` aberto sozinho, conferindo com `Get(..., {resolveVariables: true})` que o
  documento carregado é o certo.
- **Colunas de largura fixa.** A C01 já mostrou "PARADO HÁ" quebrando em duas linhas. O passo 3
  existe para isso, e a largura nova é valor da escala do projeto, nunca valor arbitrário.
- **Tela que passa de 900px de altura.** O quadro da tela cresce em altura. O Hub não tem rolagem
  lateral, e a vertical é normal.
- **Nó que o script não alcança.** Depois do passo 1, uma varredura conta quantos `fontSize`,
  `gap` e `padding` com valor da tabela sobraram como número. O esperado é zero.

## Fora de escopo

- A landing, o app do cliente e o `dw-aprova-e-hub.pen` antigo.
- Tokens de cor, raio, ícone e largura, e qualquer mudança de layout além do passo 3.
- Juntar degraus da escala que ficaram com o mesmo valor.
