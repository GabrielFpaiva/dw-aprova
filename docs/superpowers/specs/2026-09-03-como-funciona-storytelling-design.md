# Página `/como-funciona` — storytelling com cenas

**Data:** 2026-09-03
**Status:** aguardando revisão do Gabriel
**Revisor:** Gabriel
**Revoga (visual e moldura):** `2026-09-03-pagina-como-funciona-design.md` — a copy e os
guardrails de produto dessa spec **permanecem**; o que muda é a apresentação (sai a
“folha” / `PaginaSimples`).
**Base:** tokens e regras de `2026-09-02-landing-dwimoveisjp-design.md`,
`docs/pendencias-dw-landing.md` (itens 12 e 13).

## Contexto

A rota `/como-funciona` já tem texto completo em `COMO_FUNCIONA` (o que vendemos, quatro
formas de atendimento, correspondente, três passos). A implementação atual usa
`PaginaSimples`: fundo bege, coluna ~62ch alinhada à esquerda, sem mídia, sem scroll
substantivo. Lê como documento, não como página de conversão.

Decisão de produto desta rodada: **abordagem 3 — storytelling com vídeo/parallax**. A
página vira uma sequência de cenas full-bleed com motion controlado e um trecho interativo
nos três passos. A copy aprovada não é reescrita; ganha mídia e estrutura visual.

## Decisões de produto (herdadas — não negociar nesta spec)

- Nenhuma construtora nomeada, nenhuma logo de parceira.
- Nenhum valor em reais, nenhuma promessa de “sem entrada”.
- Nenhuma frase que prometa aprovação de crédito. Quem aprova é a Caixa.
- A palavra “correspondente” só aparece no sentido regulado (pendência 12 — DEMO até
  comprovação do contrato).
- Detalhes numéricos das quatro formas de atendimento ficam genéricos até a pendência 13.
- Marca do cabeçalho: **dwimoveisjp**. CTA final: WhatsApp (`WHATSAPP`).
- Tipografia: Nunito Sans. Tokens da landing. Piso de 14px.

## Estrutura — cinco cenas

A página **não** usa `PaginaSimples`. Usa a `Barra` no tema claro e um `<main>` próprio com
scroll. Ordem fixa:

### 1. Abertura

Full-bleed (foto ou vídeo em loop). Headline “Como funciona” + uma linha de apoio alinhada
ao `metadata.description` (“Do CPF à chave…”). Hint de scroll. Sem cards, sem stats, sem
overlay de badges.

**Mídia:** se existir arquivo em `/video/` aproveitável, loop silencioso com `poster`; senão
capa DEMO (Unsplash / mesmo banco da dobra), com Ken Burns lento.

### 2. O que a DW faz (modelo)

Texto dos parágrafos `COMO_FUNCIONA.vendemos`. Desktop: texto à esquerda, imagem à direita
com parallax leve (~8–12% do scroll da seção). Mobile: imagem acima, texto abaixo.

Mensagem que a cena precisa deixar clara: a construtora entrega a chave; a DW acompanha do
primeiro contato à assinatura — sem nomear a construtora.

### 3. Perto de você

Título `COMO_FUNCIONA.titulos.atendimento` + as quatro formas + a frase do correspondente
no fecho. Layout 2×2 no desktop, coluna única no mobile. Cada item revela no scroll (não
é lista tipográfica de documento). Sem inventar ícones decorativos em excesso — um símbolo
discreto por forma, no máximo, ou só tipografia + ritmo.

### 4. Do CPF à chave (passos)

Título `COMO_FUNCIONA.titulos.passos`. Três passos de `COMO_FUNCIONA.passos`.

Interação: um passo ativo por vez. Clique no título do passo **ou** avanço por scroll na
seção troca a cena. Crossfade da imagem de fundo/lateral do passo ativo. Setas do teclado
quando o bloco está focado. No mobile, os três títulos viram controle empilhado ou tabs
acessíveis; a imagem fica acima do detalhe.

Imagens: uma URL DEMO por passo em `COMO_FUNCIONA.midia.passos`.

### 5. Chamada final

`COMO_FUNCIONA.convite` + botão “Falar conosco” → `WHATSAPP`. Faixa larga, sem repetir a
moldura de card da folha antiga.

## Motion

Três momentos orquestrados — não fade-up em cada bloco:

1. Abertura: Ken Burns na capa **ou** loop de vídeo.
2. Cenas 2–3: reveal no scroll + parallax da imagem.
3. Cena 4: crossfade de imagem + ênfase no passo ativo.

`prefers-reduced-motion: reduce` desliga parallax, Ken Burns e crossfade automático; a
troca de passo por clique permanece instantânea.

## O que muda no código

| Arquivo | Mudança |
|---|---|
| `packages/site/app/(marketing)/como-funciona/page.tsx` | Monta as cinco cenas; deixa de importar `PaginaSimples` |
| `packages/site/components/como-funciona/*` | `Abertura`, `Modelo`, `PertoDeVoce`, `PassosCena`, `ChamadaFinal` (+ hook de passo/scroll se necessário) |
| `packages/site/lib/conteudo.ts` | `COMO_FUNCIONA.midia` com URLs DEMO (`abertura`, `modelo`, `passos[3]`) |
| `packages/site/app/globals.css` | Estilos da página storytelling; tokens existentes |
| `packages/site/lib/conteudo.test.ts` | Guardrail de aprovação reforçado (abaixo) |

`PaginaSimples` continua existindo para `/colaboradores` e `/duvidas`. Fora de escopo
alterá-las.

Nenhum token de cor novo sem necessidade. Nenhuma dependência nova de animação se CSS +
um client component fino resolverem.

## Guardrail — promessas passivas de aprovação

O teste atual rejeita só algumas formas ativas/contíguas (`aprovação na hora`, `sai
aprovado`, `nome limpo`). Frases como “Seu crédito é aprovado na hora” ou “Seu nome fica
limpo em 24h” passam — falsa confiança de compliance.

**Exigência:** o matcher (ou conjunto de matchers) deve falhar também para inflexões
passivas e comuns, no mínimo:

- crédito (é|fica|sai) aprovado…
- aprovado na hora / aprovação imediata (já parcial)
- seu crédito é aprovado…
- nome (fica|sai|está) limpo…
- nome limpo em 24h / em 24 horas

Implementação preferida: extrair o regex (ou função `prometeAprovacao(texto)`) testável, e
cobrir com `it.each` de **casos que devem casar** (o guardrail da página continua
assertando que `textoDaPagina()` não casa). Não usar `aprovad` solto — continuaria a
derrubar “Quem aprova é a Caixa”.

## Definição de pronto

- `/como-funciona` scrolla em viewport de 390×844 e em desktop; não parece folha A4.
- Cinco cenas na ordem acima; copy ainda vem de `COMO_FUNCIONA`, sem texto solto que
  escape dos marcadores DEMO.
- Abertura full-bleed; passos com troca de cena (clique e/ou scroll).
- `prefers-reduced-motion` respeitado.
- Guardrail cobre os casos passivos listados; `bun test` em `conteudo.test.ts` verde.
- `bun run build`: rota `○ (Static)`; `noindex` enquanto `NEXT_PUBLIC_INDEXAR` off.
- Curl/grep de build: zero `R$`, zero nomes BSN/Aurora, zero promessas do matcher.

## Método de verificação

- `cd packages/site && bun test lib/conteudo.test.ts`
- `bun run build` — `/como-funciona` estática
- Manual: 390px e desktop; Tab até os passos + setas; ligar “reduce motion” no SO
- Visual: abertura não pode parecer card inset; CTA não compete com hero

## Fora de escopo

- Vídeo real da DW (fica DEMO / Unsplash / reuso do poster da dobra até asset chegar)
- Redesign de `/colaboradores` e `/duvidas`
- Faixa de logos de parceiras (assunto da dobra + pendência de autorização)
- Mudança de navegação (continuam quatro rotas)
- Resolver pendências 12 e 13 (só consumir o texto DEMO já acordado)

## Pendências tocadas (sem fechar)

- **12** — frase do correspondente permanece DEMO.
- **13** — detalhes de atendimento continuam sem número.
- **Nova (opcional, registrar em pendencias se quiser rastreio):** assets reais de cena
  (fotos de corretor/empreendimento/Caixa com autorização de imagem) para trocar o DEMO.
