# Páginas `/duvidas` e `/colaboradores` — design da implementação

**Data:** 2026-09-03
**Status:** aguardando revisão do Gabriel
**Autor:** Pablo
**Revisor:** Gabriel
**Base:** `docs/spec-duvidas.md`, `docs/spec-colaboradores.md`, `docs/handoff-landing-pablo.md` (apagado em 23/09; está no histórico do git), `docs/superpowers/specs/2026-09-02-landing-dwimoveisjp-design.md`

> As duas specs de conteúdo chegaram em branches separadas: `docs/spec-duvidas.md` vem com
> `feat/landing-duvidas` e `docs/spec-colaboradores.md` com `feat/landing-colaboradores`. Este
> documento vive na primeira, então a segunda referência só resolve depois que as duas
> branches se encontrarem. Na main, as três ficam juntas.

## Contexto

As duas specs de conteúdo chegaram prontas em branches próprias e decidem o que cada página
diz. Este documento decide **como as duas entram no código** — o que elas compartilham, o que
elas quebram no que já existe, e onde ficam as fronteiras.

Nada aqui contradiz as duas specs. Onde este documento é mais específico, é porque a spec
parou no comportamento e a implementação precisa de uma forma.

## Pré-requisito: a regra de tela única vaza para todas as rotas

`app/globals.css` trava a rolagem no topo do arquivo, fora de qualquer escopo de rota:

```css
@media (min-width: 820px) and (min-height: 760px) {
	html, body { height: 100%; overflow: hidden; }
}
```

A regra foi escrita para a dobra, que é uma tela só de propósito. Mas ela vale para as quatro
rotas. Medido em Chrome headless numa rota descartável com 40 parágrafos:

| Viewport | Rola | `scrollTo(0,5000)` | Conteúdo | Janela | `html.overflowY` |
|---|---|---|---|---|---|
| 390×844 | sim | 3562 | 4311px | 749px | `visible` |
| 800×900 | sim | 2471 | 3276px | 805px | `visible` |
| 1440×700 | sim | 3553 | 4158px | 605px | `visible` |
| **1440×900** | **não** | **0** | 4158px | 805px | **`hidden`** |
| **1920×1080** | **não** | **0** | 4158px | 985px | **`hidden`** |

Em qualquer desktop comum, ~3.350px de conteúdo ficam inalcançáveis: sem barra, sem roda, sem
teclado. Hoje isso é invisível porque as três páginas internas são tocos de dois parágrafos.
`/duvidas` tem dez perguntas e `/colaboradores` é inteira dirigida por scroll — as duas
nascem quebradas sem este conserto.

**Decisão:** escopar a regra à home por `:has()`, aproveitando que `<header className="hero">`
(`components/hero/Capa.tsx:62`) só existe lá.

```css
@media (min-width: 820px) and (min-height: 760px) {
	html:has(.hero),
	html:has(.hero) body { height: 100%; overflow: hidden; }
}
```

Sem JavaScript, sem prop nova, sem tocar no `layout.tsx`. Num navegador sem `:has` ninguém
trava: a home volta a rolar, que é o comportamento anterior, não uma página quebrada.

A alternativa considerada era a home marcar `<html data-tela-unica>` por efeito de cliente.
Foi descartada: pisca no primeiro paint e troca um problema de CSS por um de hidratação.

O conserto é um bug da main, não de nenhuma das duas tasks, mas entra como primeiro commit de
`feat/landing-duvidas` por decisão do Gabriel — e `feat/landing-colaboradores` nasce em cima
dessa branch para herdá-lo.

## Organização do CSS

`globals.css` tem 716 linhas e as duas páginas somam cerca de 400. **Decisão:** quebrar em
parciais importadas logo depois do Tailwind.

```css
@import "tailwindcss";
@import "../styles/duvidas.css";
@import "../styles/colaboradores.css";
```

Mantém a convenção do projeto — CSS puro, `@layer components`, sem CSS Modules — e evita um
arquivo de 1.150 linhas. O `@tailwindcss/postcss` resolve o `@import` na build.

As parciais ficam em `packages/site/styles/`, e não dentro de `app/`: toda pasta sob `app/` é
rota em potencial no App Router, e uma pasta de CSS ali confunde quem lê a árvore.

Os tokens, o `@theme`, a `@layer base`, a dobra e as molduras existentes continuam em
`globals.css`. As parciais só carregam o que é exclusivo de cada página.

## Molduras: `PaginaSimples` não serve para nenhuma das duas

`components/PaginaSimples.tsx` foi escrito para uma coluna de prosa: `.folha` branca com
`max-width: 62ch` mais o bloco `.chamada`. É exatamente `/como-funciona`, e **fica como está**.

- **`/duvidas`** pede eyebrow + título + texto de apoio e uma lista editorial de três colunas
  (número / pergunta / resposta). Monta `<Barra tema="claro" />` e o próprio `<main>`, e
  **mantém o link `Voltar`** para não divergir de `/como-funciona` — tirá-lo é decisão de
  navegação, separada destas duas tasks.
- **`/colaboradores`** abre escura, sangra até a borda e usa `<Barra tema="escuro" />` dentro
  da primeira cena. Nenhuma moldura compartilhada serve.

**Decisão:** não transformar `PaginaSimples` num componente de flags. Uma prop
`moldura="folha" | "livre"` obrigaria a ler o componente para entender qualquer uma das
páginas, e o que se economiza são as quatro linhas do link `Voltar`. Extrair um
`MolduraInterna` só compensa com um terceiro consumidor de prosa, que não existe.

## `/duvidas`

**Rota:** `app/(marketing)/duvidas/page.tsx`, Server Component puro. Zero JavaScript de
página: o FAQ não tem estado e o CTA é um link comum.

**Conteúdo:** `lib/duvidas.ts`, fora do JSX conforme a §11 da spec.

```ts
export type DuvidaFrequente = {
	id: string
	pergunta: string
	resposta: string
}
```

As dez perguntas entram com o texto da §5.2 palavra por palavra. O arquivo carrega o aviso de
que a DW ainda não validou as respostas — são afirmações comerciais e operacionais.

**Semântica:** um `<section>` por item, pergunta em `<h2>`. A §9 pede hierarquia navegável por
leitor de tela, e uma `<dl>` não dá título navegável. As respostas ficam abertas: sem
`<details>`, sem sanfona, sem ícone de `+`. Esconder resposta atrás de clique é ruim para o
público do handoff, e a §5.1 proíbe explicitamente.

**Layout:** grade de três colunas no desktop (`01` / pergunta / resposta, resposta em até
620px), duas no tablet, uma no mobile com o número acima da pergunta. Divisória horizontal
entre itens, nunca cartões brancos repetidos.

**Movimento:** entrada do cabeçalho com deslocamento de até 16px e fade de 350–500ms. Nenhuma
resposta começa oculta, então a entrada é enfeite, não gate. Com `prefers-reduced-motion`,
tudo imediato.

**CTA final:** `Tirar dúvida no WhatsApp`, com a mensagem pré-preenchida da §6 e nome
acessível dizendo o destino. O `.btn` já está em 54px, que satisfaz o piso da spec.

## `/colaboradores`

A spec descreve seis cenas dirigidas por scroll cujo efeito depende de três fotos que a DW não
entregou. **Decisão do Gabriel:** implementar a narrativa completa agora, para que a chegada
das fotos não exija trabalho estrutural.

Isso só se sustenta se a foto for **troca de dado, não de código**. Duas medidas:

### O `Retrato` é o slot definitivo

Um componente recebe o `Corretor` e decide sozinho o que renderizar: a imagem, quando
`fotoRetrato` estiver preenchida; o bloco de placeholder, quando for `null`. Mesma caixa,
mesma proporção, mesmas classes, mesma posição na árvore. **A animação nunca toca no `<img>`
— ela anima o contêiner.** As faixas de progresso da §7.3 são calibradas contra a caixa, que
não muda quando a foto entra.

O placeholder é um bloco `--color-ph-warm` na proporção real (2:3 nos retratos, 4:5 na foto
conjunta) com as iniciais e selo `DEMO` visível. Nada de banco de imagem fingindo ser corretor
— a §3.3 e o handoff proíbem, e a foto de pessoa ainda depende de autorização de uso assinada.

### `focoRetrato` absorve o único ajuste que sobraria

O que de fato muda a cada foto é o enquadramento — onde está o rosto dentro do recorte. Vira
campo de dados, não CSS a reescrever. A §3.3 já pede "espaço negativo ao redor do rosto para
permitir recortes responsivos"; este campo é o encaixe dela.

```ts
export type Corretor = {
	slug: 'diego-sitonio' | 'william-honorio'
	nome: string
	primeiroNome: string
	cargo: string
	creci: string
	frase: string
	historia: string
	/** null enquanto a DW não entregar foto com autorização de uso assinada */
	fotoRetrato: string | null
	fotoAlt: string
	/** object-position do recorte, ex. '50% 32%' */
	focoRetrato: string
	whatsapp: string
	instagram?: string
}
```

Diego Sitonio e William Honorio são os únicos dados reais. Cargo, CRECI, frase e história
ficam com `DEMO` **no valor**, não em comentário, para não vazarem por descuido.

### Como o scroll vira animação

Um componente cliente `Narrativa.tsx` lê a posição do trilho por `requestAnimationFrame`,
ligado e desligado por `IntersectionObserver`, e escreve **uma variável por cena** já
normalizada de 0 a 1: `--p-diego`, `--p-william`, `--p-encontro`, `--p-casa`.

A tabela da §7.3 fica em TypeScript, num lugar só, calibrável sem tocar em CSS. O CSS apenas
consome. A alternativa — uma variável global de progresso e `clamp()` dentro de `calc()` em
cada regra — espalharia a calibragem por trinta seletores.

| Progresso | Cena |
|---:|---|
| 0–12% | abertura, crescimento inicial da linha |
| 12–36% | foco em Diego |
| 36–44% | transição |
| 44–68% | foco em William |
| 68–82% | revelação da foto conjunta |
| 82–100% | desenho da casa e manifesto |

Sem biblioteca de animação, conforme a §7.1. Só `transform`, `opacity`, `clip-path` e
`filter`; o traço da casa é SVG inline com `pathLength="1"` e `stroke-dashoffset`;
`will-change` apenas na seção ativa. O scroll nunca é capturado.

### O estado que sobrevive sem JavaScript

As seis cenas são renderizadas no servidor, em ordem semântica — Diego, William, encontro,
contatos — e legíveis no fluxo normal. `Narrativa.tsx` é enfeite por cima. Com
`prefers-reduced-motion: reduce` ele nem instala o listener, e a página inteira cai nesse
mesmo estado estático.

### Conversão

Os dois CTAs apontam para o único `WHATSAPP` que existe, mudando apenas a mensagem
pré-preenchida — a §5 autoriza explicitamente quando a empresa usa um número só. Os botões
continuam identificando o corretor na mensagem, e nomeiam o destino de forma acessível
(`Falar com Diego pelo WhatsApp`).

## Fora de escopo, de propósito

- **Rodapé e `/politica-de-privacidade`.** Superfície compartilhada por todas as rotas, fora
  das duas tasks. Continua na lista de bloqueio de publicação.
- **`lucide-react`.** O handoff exige ícones só do Lucide e a biblioteca não está instalada;
  hoje são quatro SVGs à mão em `icones.tsx`. Decisão separada.
- **Dado estruturado `FAQPage`.** A §12 só o libera depois da revisão das respostas pela DW.
- **Imagem Open Graph de `/colaboradores`.** Depende da foto conjunta e da autorização.
- **`next/image` e `images.remotePatterns`.** Sem foto real, não há o que configurar.

## Sequência de commits

**`feat/landing-duvidas`** — sai da main.

| # | Commit | O que entrega |
|---|---|---|
| 1 | `fix(site): keep the single-screen rule on the home route` | o `:has()` mais a medição em headless nos cinco viewports |
| 2 | `feat(site): add the FAQ content model` | `lib/duvidas.ts` com as dez perguntas |
| 3 | `feat(site): build the FAQ page` | cabeçalho, lista editorial, responsividade |
| 4 | `feat(site): close the FAQ with a contextual WhatsApp CTA` | bloco final e mensagem contextual |

**`feat/landing-colaboradores`** — sai de cima da branch acima.

| # | Commit | O que entrega |
|---|---|---|
| 1 | `feat(site): add the broker content model` | `lib/corretores.ts`, `Corretor[]` com DEMO |
| 2 | `feat(site): build the collaborators page structure` | as seis cenas, semânticas, sem movimento |
| 3 | `feat(site): make the collaborators page responsive` | os três cortes da §8 |
| 4 | `feat(site): drive the broker narrative from the scroll` | `Narrativa.tsx` e as cenas sticky |
| 5 | `feat(site): draw the house as the two paths meet` | a cena 4, máscaras e o traço em SVG |
| 6 | `feat(site): give each broker their own conversation` | perfis, microinterações e os dois CTAs |

## Verificação

`bun x nx run site:tsc`, `bun run lint` e `bun x nx run site:build` em cada branch.

Medição em Chrome headless nos cinco viewports obrigatórios das duas specs — 360×800, 390×844,
768×1024, 1024×768 e 1440×900 — mais 1920×1080 para a trava de rolagem. A spec da landing
exige medição empírica porque leitura de código já falhou três vezes neste projeto ao afirmar
comportamento de layout.

O que a medição precisa provar:

- as duas páginas rolam em todos os viewports, e a home continua sem rolar acima de 820×760;
- nenhuma rolagem horizontal de 360px a 1440px;
- as dez respostas do FAQ visíveis sem clique, com JavaScript desligado;
- as seis cenas de `/colaboradores` legíveis com JavaScript desligado;
- alvos interativos com pelo menos 48×48px.

## O que continua pendente da DW

Nada aqui muda `docs/pendencias-dw-landing.md`. As duas páginas somam:

| Item | Página | Estado |
|---|---|---|
| Validação das dez respostas | `/duvidas` | pendente |
| Confirmar se o atendimento inicial é gratuito | `/duvidas` | pendente |
| CRECI real de cada corretor | `/colaboradores` | bloqueia publicação |
| Retratos + foto conjunta | `/colaboradores` | bloqueia publicação |
| Autorização de uso de imagem assinada | `/colaboradores` | bloqueia publicação |
| História e frase pessoal de cada um | `/colaboradores` | bloqueia conteúdo |
| Cargo ou especialidade | `/colaboradores` | necessário |
| Número de WhatsApp e código de atribuição | ambas | bloqueia publicação |

Enquanto qualquer um destes for `DEMO`, `NEXT_PUBLIC_INDEXAR` continua desligado.
