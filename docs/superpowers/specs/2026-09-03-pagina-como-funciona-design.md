# Página `/como-funciona` — design

**Data:** 2026-09-03
**Status:** aguardando revisão do Gabriel
**Revisor:** Gabriel
**Base:** `docs/superpowers/specs/2026-09-02-landing-dwimoveisjp-design.md`, `docs/pendencias-dw-landing.md`

## Contexto

A rota `/como-funciona` existe desde a spec da landing, mas nunca foi escrita. Hoje ela é um
placeholder que promete três passos e pede desculpa por não os ter:

> "Estamos escrevendo esta página com calma, porque ela precisa ser entendida de primeira."

Este documento define o que entra no lugar.

A página tem dois trabalhos, nessa ordem. Primeiro, explicar **o que a DW vende e por meio de
quem**: apartamentos do Minha Casa Minha Vida, através de construtoras parceiras, com corretor
e correspondente ao alcance do cliente. Depois, explicar **como a pessoa sai do aluguel**, que
são os três passos que o placeholder já promete.

A ordem importa. Quem abre "Como funciona" quer saber como consegue o apartamento, e o modelo
de negócio é o contexto que sustenta os passos. Sem ele, "assinar na Caixa" aparece do nada.

## Decisões de produto

**A página não nomeia construtora nenhuma.** Explica o modelo e o que ele muda para o
comprador. Nenhum nome, nenhuma logo. A pendência 5 registra que a DW ainda não confirmou se
pode exibir a marca da BSN, e que a segunda parceira da dobra não existe. Uma página que
descreve o arranjo sem nomear ninguém não depende dessa confirmação, e pode ir ao ar assim que
o texto for aprovado. A faixa de logos continua sendo assunto da dobra, não desta rota.

**A palavra "correspondente" aparece com o sentido regulado.** A DW é correspondente bancário
da Caixa. Isso é credenciamento formal sob a Resolução CMN 4.935, não figura de linguagem, e é
o que autoriza a empresa a instruir o financiamento em nome do banco. Dito na página, é uma
vantagem real sobre imobiliária que só encaminha o cliente. Dito sem contrato, é afirmação
falsa de credenciamento — mesma natureza do CRECI inventado. Vira a pendência 12.

**Quatro formas de atendimento, não uma frase.** "Perto de você o tempo todo" só se sustenta
porque há quatro coisas por trás: corretor que vai até o cliente, plantão nos empreendimentos,
escritório com endereço, e WhatsApp em horário estendido. A página lista as quatro. Cada uma
precisa de um dado concreto da DW, e sem esse dado a frase não se sustenta. Ver pendência 13.

**Nenhum valor nesta página.** A regra da landing continua valendo: só parcela mensal
estimada, nunca preço total, e nunca "sem entrada" como promessa geral. Como esta página não
mostra empreendimento, ela não mostra valor nenhum. Quem quer número vê a pilha da dobra.

**A página não promete aprovação.** Nada de "aprovamos seu crédito" ou "seu nome limpo em 24h".
Quem aprova é a Caixa. O texto diz que o corretor confere e acompanha, que é o que a DW
realmente faz.

## Estrutura da página

Três blocos dentro do `PaginaSimples`, na ordem abaixo. A moldura já entrega o "Voltar", a
`folha` e a chamada de WhatsApp no fim, então a página só escreve o miolo.

### Bloco 1 — O que vendemos

Parágrafo curto de abertura. Responde "que empresa é essa" antes de qualquer outra coisa.

Conteúdo a cobrir:

- Apartamentos do Minha Casa Minha Vida, em João Pessoa e região
- Vendidos por meio de construtoras parceiras — a DW não constrói, ela vende e acompanha
- O que isso muda para o comprador: quem levanta a obra e entrega a chave é a construtora;
  quem cuida do cliente do primeiro contato até a assinatura é a DW

O terceiro item é o que justifica o bloco existir. Sem ele, "trabalhamos com construtoras
parceiras" é informação sobre a DW, não sobre o comprador.

### Bloco 2 — Perto de você

As quatro formas de atendimento. Formato de lista, uma linha cada, porque são quatro itens
paralelos e prosa corrida esconderia um deles.

| Forma | O que a página afirma | Dado que falta |
|---|---|---|
| Corretor vai até você | O corretor atende onde for combinado | O raio de deslocamento |
| Plantão nos empreendimentos | Há corretor no local | Em quais empreendimentos, e os dias |
| Escritório | Endereço para quem prefere ir | Endereço e horário |
| WhatsApp | Resposta em horário estendido | A janela real de atendimento |

O bloco fecha nomeando o correspondente: além do corretor, a DW é correspondente da Caixa, e
por isso instrui o financiamento sem terceirizar o cliente. Uma frase, não um parágrafo.

### Bloco 3 — Os três passos

Lista ordenada. O placeholder atual já fixou os três, e eles seguem certos:

1. **Conferir se o seu nome passa na análise.** O corretor levanta a documentação e a DW,
   como correspondente, encaminha para a Caixa analisar. A página deixa claro que quem
   aprova é o banco.
2. **Escolher o apartamento.** Entre os empreendimentos das construtoras parceiras, com o
   corretor mostrando o que cabe na parcela que a análise liberou.
3. **Assinar na Caixa.** A DW acompanha a assinatura e o que vem depois dela.

O passo 1 é o que mais muda em relação ao placeholder: hoje ele diz "conferir se o seu nome
passa na análise" sem dizer quem confere nem quem decide. Com o correspondente confirmado, dá
para escrever a frase inteira.

O `metadata.description` da rota ("Do CPF à chave: os três passos para sair do aluguel com o
Minha Casa Minha Vida") continua válido e não muda.

## O que muda no código

**`packages/site/lib/conteudo.ts`** — ganha o conteúdo da página como dado, seguindo a
convenção do arquivo: um export por bloco, comentário `DEMO` no que for provisório.

```
COMO_FUNCIONA = {
  vendemos: string[]        // parágrafos do bloco 1
  atendimento: { titulo, detalhe }[]   // as quatro formas
  correspondente: string    // a frase de fecho do bloco 2 — DEMO até a pendência 12
  passos: { titulo, detalhe }[]        // os três passos
}
```

O texto vira dado em vez de JSX por um motivo: os marcadores `DEMO` do arquivo são como o
projeto rastreia o que não pode ir ao ar. Texto solto dentro do componente escapa desse
controle.

**`packages/site/app/(marketing)/como-funciona/page.tsx`** — monta os três blocos a partir do
dado. O `PaginaSimples` continua sendo a moldura. O `convite` da chamada final muda: hoje ele
pede desculpa pela página incompleta ("Enquanto esta página não fica pronta..."), e isso sai.

**`packages/site/app/globals.css`** — uma classe para a lista de passos numerados, dentro da
seção `paginas internas` que já existe. Nenhum token novo: a página usa os que estão no
`:root`.

Nenhum componente novo. Nenhum arquivo fora de `packages/site/`.

## Pendências novas

Entram em `docs/pendencias-dw-landing.md` na numeração existente.

### 🔴 12. Comprovação do correspondente Caixa

A página afirma que a DW é correspondente bancário da Caixa. É credenciamento regulado, e a
afirmação sustenta o argumento central do bloco 2.

**Precisamos:** confirmação do contrato de correspondente com a Caixa, e sob qual CNPJ ele
está. Se o contrato for de um parceiro e não da DW, o texto muda de "somos correspondente"
para "trabalhamos com um correspondente" — a diferença é jurídica, não de estilo.

### 🟡 13. Dados das quatro formas de atendimento

A página lista quatro formas de atender, e cada uma precisa de um dado da DW para ser
verdadeira:

- Até onde o corretor se desloca
- Em quais empreendimentos há plantão, e em que dias
- Endereço e horário do escritório — o mesmo dado da pendência 7
- A janela real do WhatsApp, incluindo fim de semana

## Definição de pronto

- Os três blocos renderizam a partir de `COMO_FUNCIONA`, sem texto solto no componente
- A chamada final não pede mais desculpa por página incompleta
- Nenhuma construtora nomeada, nenhuma logo
- Nenhum valor em reais na página
- Nenhuma frase que prometa aprovação de crédito
- `bun run build` passa e a rota continua estática
- A página continua enviando `noindex` enquanto `NEXT_PUBLIC_INDEXAR` não estiver ligada

## Método de verificação

- `bun run build` — a rota tem que sair como `○ (Static)`, como as outras três
- `curl` na rota buildada procurando por `R$`, por nome de construtora e por "aprovad" —
  todos têm que dar zero
- Leitura em 390px de largura: os quatro itens de atendimento e os três passos precisam caber
  sem quebrar palavra ao meio
- O piso de 14px de fonte vale aqui como vale no resto da landing

## Fora de escopo

- Faixa de logos de parceiras — é assunto da dobra
- Qualquer componente visual novo (`Passos`, `Cobertura`). Se o Pablo desenhar essas seções no
  `.pen`, vira spec própria
- Página de política de privacidade, que continua sendo a pendência 9
- Mudança na navegação: continuam quatro rotas
