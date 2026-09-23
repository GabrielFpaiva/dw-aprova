# Landing dwimoveisjp — design da dobra

**Data:** 2026-09-02
**Status:** aguardando revisão do Gabriel
**Autor:** Pablo
**Revisor:** Gabriel
**Base:** `docs/handoff-landing-pablo.md` (apagado em 23/09; está no histórico do git), `untitled.pen`, `docs/superpowers/specs/2026-09-02-dw-aprova-arquitetura-design.md`

## Contexto

Landing pública de `dwimoveisjp.com.br`. Este documento cobre o que foi decidido no
brainstorming e o que a implementação em `packages/site/app/(marketing)/` deve seguir.

A marca do cabeçalho é **dwimoveisjp**, não DW Aprova. O doc de arquitetura separa os dois:
`dwimoveisjp.com.br` é a imobiliária, `app.dwaprova.com.br` é o aplicativo. Quem assina o
site é a empresa; o app é destino de botão, não dono do cabeçalho.

## Divergências do handoff — precisam de decisão do Gabriel

Estas cinco contrariam o handoff. Nenhuma foi decidida sozinha, mas todas estão
implementadas no protótipo e viram diff no PR.

| # | Handoff diz | Protótipo faz | Motivo |
|---|---|---|---|
| 1 | "Nunito Sans, e só ela" (L129) | Nunito Sans | O `.pen` define `font: Inter` e **270 nós de texto** usam `$font`. Um dos dois documentos está errado. |
| 2 | Título grande 32px (L131) | H1 até 76px no desktop | 32px é a escala do app em aparelho de 390px. Numa dobra de 1280px vira legenda. O piso de 14px foi mantido em tudo. |
| 3 | Uma página, cinco seções | Quatro rotas, home sem rolagem | Pedido do Pablo: ênfase na dobra grande com vídeo, sem rolamento. As seções viraram `/como-funciona`, `/colaboradores`, `/duvidas`. |
| 4 | Trabalho da landing é fazer baixar o app | CTA único aponta para WhatsApp | "Começar agora" foi removido. A landing deixou de mandar tráfego ao aplicativo. |
| 5 | Nada fora de `packages/site/` | `.gitignore` e este doc | `.superpowers/` precisou ser ignorado; a spec segue a convenção da spec de arquitetura. |

**Sobre a #1:** a hipótese é que `Inter` seja o default do Pencil e não uma escolha. Como
`$font` é variável, corrigir lá é uma linha e o app inteiro acompanha. Enquanto não houver
decisão, o protótipo segue o handoff.

## Decisões de produto

**Atribuição de corretor.** O frame `26` do `.pen` estabelece que link com código de
corretor prende o cliente àquele corretor. A landing **repassa a query string inteira**
adiante (`?corretor=ANA123` entra no link do app e no texto do WhatsApp) e **não** resolve
o código para nome — isso exigiria API, que o handoff proíbe.

**Valores.** Toda cifra é parcela mensal estimada, nunca preço total, no formato do `.pen`:
`R$ 620` em 26px/700 seguido de `por mês, parcela estimada` em 14px `ink-mute`. Nunca
prometer "sem entrada" de forma geral.

**Números de credibilidade.** Só afirmação verificável. Nenhuma métrica inventada de
volume ("300+ famílias") entra sem dado confirmado pela DW.

## Especificação visual

### Tokens

Todos vêm do `untitled.pen` (paleta warm) e batem com o handoff.

| Token | Hex | Uso |
|---|---|---|
| `navy` / `navy-deep` | `#12284C` / `#0B1B33` | fundo da dobra |
| `ink` / `ink-soft` / `ink-mute` | `#14213A` / `#5E6577` / `#8B909E` | texto |
| `bg-warm` / `surface` / `divider` | `#F4F1EC` / `#FFFFFF` / `#E0DBD1` | fundo, cards, réguas |
| `green-dark` / `green-soft` | `#157A45` / `#E4F4EC` | positivo |
| `warn-soft` / `warn-text` | `#FFF3DF` / `#7A5510` | selo "Em obras" |
| `ph-warm` | `#DFDAD0` | placeholder de imagem |
| degradê | `linear-gradient(120deg,#97D700,#2E9D45)` | CTA e numerais |

### Tipografia

Nunito Sans. Escala do handoff: 32 / 30 / 17 / 15 / 14. **Nada abaixo de 14px** — regra
dura, verificada a cada build. Títulos em 700, corpo em 400 e 600.

`font-variant-numeric: tabular-nums` em todo valor monetário. Os `R$` se repetem em lista
no app e precisam alinhar coluna a coluna.

### Componentes reaproveitados do `.pen`

Botão primário, campo e card de imóvel seguem `C2 · Botao`, `C2 · Campo` e `C2 · Imóvel`.
Alvo de toque mínimo de 48px, incluindo as setas do carrossel.

**Correção necessária no `.pen`:** `C2 · Imóvel` especifica `padding: [0, 14, 18, 14]` com
foto de raio 20 dentro de card de raio 22. O topo zerado faz a foto escapar pelos cantos
curvos em CSS. O protótipo usa recuo uniforme de 14px e raio interno de 12px.

## A dobra

### Mídia

Camada única, três modos decididos no carregamento:

| Condição | Mídia |
|---|---|
| Tela larga, sem `prefers-reduced-motion`, sem `save-data`/2G | vídeo |
| Mobile, conexão econômica ou 2G | três imagens em ciclo |
| `prefers-reduced-motion: reduce` | primeira imagem, congelada |

Fonte do vídeo controlada pela constante `FONTE` (`'youtube'` ou `'arquivo'`). O embed usa
`youtube-nocookie` e o `src` só é preenchido por script quando o cliente merece vídeo —
`preload="none"` garante que mobile não pague o byte. Em `file://` o embed é pulado, porque
o YouTube recusa origem não-HTTP.

**Cobertura:** o iframe é dimensionado em `cqw`/`cqh` (unidades do container), não em
`vw`/`vh`. Quando o herói é mais alto que a janela, unidade de janela deixa área descoberta.
Verificado em dez proporções, de 1920×1080 a 360×640.

### Contraste sobre mídia

Luminância de vídeo muda a cada frame, então contraste não pode depender da filmagem.
Duas camadas garantem por construção:

- **Teto de brilho** `brightness(.62) saturate(.92)` na mídia
- **Faixa própria sob a navbar**, degradê de 150px, compondo ~95% de cobertura

| Texto | Antes | Depois |
|---|---|---|
| logo | 5,34:1 | 17,72:1 |
| links da nav | **3,59:1** ✗ | 11,93:1 |
| subtítulo | **3,49:1** ✗ | 11,58:1 |
| kicker | **3,39:1** ✗ | 11,25:1 |

Pior caso no corpo da dobra: 5,50:1. Todos acima dos 4,5:1 exigidos.

### Movimento

O frame `02 · Abertura` do `.pen` manda trocar imagem e frase a cada ~4s sem toque do
usuário. Implementado: três frases em ciclo de 4s, crossfade de 1,2s, deriva lenta de escala.

**Pilha de empreendimentos.** Três cards giram a cada 3,8s. O card de trás é o próximo
empreendimento, não decoração. Setas de 48px e contador `n / 3` permitem troca manual, e o
clique reinicia a contagem para não trocar por cima da intenção do usuário.

O card que sai recebe `z-index` alto durante a saída. Sem isso ele cai atrás do card branco
opaco que veio à frente e a animação acontece escondida.

**Parceiras.** Uma vaga centralizada na base, com as marcas entrando e saindo em laço de
3,4s. A duração da espera é casada com a da transição — se a troca acontece antes de a
saída terminar, o elemento salta.

Toda animação restrita a `transform` e `opacity`, como o doc de arquitetura exige.

### Acessibilidade

`prefers-reduced-motion` **reduz movimento, não remove função**: nada avança sozinho e nada
se desloca, mas as setas continuam operando e a troca acontece por esmaecimento.

Override `?motion=1` força movimento completo para revisão de design, e `?motion=0` força o
contrário. Necessário porque Windows com animações desligadas (`MinAnimate = 0`) reporta
`reduce`, e o revisor não conseguiria ver a animação na própria máquina.

## Estrutura de rotas

```
packages/site/app/(marketing)/
  page.tsx              home: dobra única, sem rolagem acima de 820×760
  como-funciona/
  colaboradores/        Diego, Will e as construtoras afiliadas
  duvidas/
  public/
    video/dobra.{webm,mp4}
    parceiros/bsn-construcoes.png
```

A regra de tela única vale acima de 820px de largura e 760px de altura. Abaixo disso a
página rola: em 360×640 não cabe navbar + título + botão + credenciais + parceiras + card
sem quebrar o piso de 14px ou o alvo de 48px. Espremer seria trocar acessibilidade por
estética, com um público que não pode pagar essa conta.

## Definição de pronto

Herda a do handoff, com dois acréscimos:

- [ ] `bun x nx run site:build`, `site:tsc` e `biome check` passam
- [ ] Responsivo de 360px a 1920px, testado em celular real
- [ ] Lighthouse performance e acessibilidade acima de 90 no mobile
- [ ] Contraste mínimo 4,5:1 em todo texto, **incluindo sobre o pior frame do vídeo**
- [ ] `<title>`, `meta description` e Open Graph em cada rota
- [ ] **Testado nos dois estados de `prefers-reduced-motion`**
- [ ] Nenhum dado de demonstração remanescente (ver pendências)

## Método de verificação

Duas lições que custaram retrabalho e viram regra do projeto.

**Conferir animação por leitura de código não funciona.** Três verificações por `grep`
deram positivo com a marcação correta e o comportamento quebrado. O que resolveu foi Chrome
headless medindo `getBoundingClientRect` e lendo o estado do DOM em dois instantes.

**`prefers-reduced-motion` precisa ser testado nos dois estados**, porque a máquina de quem
desenvolve pode estar em qualquer um e o bug se disfarça de "ainda não implementei".

Cuidados do harness: `--dump-dom` captura logo após o load, então a medição precisa ser
síncrona; com `--virtual-time-budget` o Chrome trava esperando a rede do YouTube; e o
servidor do companion responde 404 em `/files/` quando há query string.

## Fora de escopo

Catálogo de imóveis na landing, back-end, captura de e-mail, deploy. A landing não lista
imóveis: o card da dobra é amostra do que o app mostra, não catálogo.

## Pendências

As pendências da DW estão em `docs/pendencias-dw-landing.md`. Nenhuma linha de código as
resolve, e a landing não pode ir ao ar com dado de demonstração no lugar delas.
