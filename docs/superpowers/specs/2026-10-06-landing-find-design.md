# Landing no ritmo do FIND — design

Data: 2026-10-06 · Branch: `feat/landing-find` · Referência: https://www.findrealestate.com/

## Objetivo

Refazer a landing pública (`packages/site/app/(marketing)`) usando a estrutura e o ritmo visual
do FIND (página longa, muito branco, títulos grandes em dois tons, fotos grandes), mas com a
identidade da DW: azul-marinho, verde, logo e Nunito.

Sucesso: a home nova e as três páginas internas estão no `design/dw-hub.pen`, aprovadas pelo
Gabriel, implementadas com `bun fidelity --group landing` verde, e no ar pela `main`.

## Decisões travadas

| Decisão | Escolha |
|---|---|
| O que trazer do FIND | Visual **e** estrutura (home longa) |
| Identidade | Cores, logo e fonte da DW continuam |
| Rotas internas | `/como-funciona`, `/colaboradores`, `/duvidas`, `/contato` **continuam**; a home mostra a versão curta e o "ver mais" leva à rota |
| Conteúdo | Tudo de exemplo por enquanto; sobe para produção assim mesmo |
| Indexação | Continua desligada (`NEXT_PUBLIC_INDEXAR` sem setar), porque o conteúdo é inventado |
| Texto dos botões | Branco |
| Fundo do botão | Gradiente `#1e9e5a → #157a45`, em negrito com 18px (texto grande: 3,4–5,4:1) |
| Processo | Desenho no `.pen` primeiro, depois código medido pela régua de fidelidade |

Isso desfaz a "divergência 3" (home numa tela só, sem rolagem). O comentário de `app/(marketing)/page.tsx`
e os testes que afirmam a home sem rolagem saem junto.

## Estrutura da home

De cima para baixo, com a seção do FIND usada como modelo:

1. **Navbar** fixa, fundo branco. Logo, links para as rotas (como hoje, com a animação de troca de
   página), pílula "Falar conosco". O menu **não** rola até seções da home: a home chega às rotas
   pelos "ver mais" das seções.
2. **Hero** (*Find What Moves You*), igual ao do FIND em comportamento:
   - abre num **céu com nuvens** (azul e pêssego, gerado por IA) com "Sua casa *começa aqui*" em
     dois tons, subtítulo e pílula do CTA; um **prédio real recortado** (foto de empreendimento sem
     fundo) aparece da metade para cima, saindo das nuvens;
   - ao rolar, o hero **fica preso** (sticky): o prédio sobe e cresce, nuvens passam na frente,
     título e subtítulo somem;
   - no fim, o prédio vira o logo: o **logo DW** (marca, sem texto) com o prédio por dentro
     (máscara pelo formato do logo), sozinho no céu; aí a página solta e segue para a seção 3;
   - com movimento reduzido, nada fica preso: mostra o estado inicial, sem animação;
   - o prédio é sempre foto real (gerar prédio por IA seria anunciar imóvel que não existe), e
     nenhuma marca de construtora pode ficar legível.
3. **Por que a DW** (*Why FIND*). Rótulo pequeno à esquerda e, à direita, um parágrafo em dois tons
   com 28–32px ("Você escolhe a casa. *A gente acompanha o caminho até a chave.*"). Depois, foto
   larga (`capa-pergolado-e-fachada.jpg`; o poster do vídeo mostra "Porto Resort" legível).
4. **Empreendimentos** (*Homes in Williamsburg*). Grade de cards brancos com foto, parcela,
   quartos, bairro e selos. Uma grade só, sem separar por bairro (são 3 empreendimentos). Cada card
   abre o WhatsApp sobre aquele imóvel, como hoje. Os dados continuam vindo de `buscarImoveis()`.
   O carrossel automático sai.
5. **Do CPF à chave** (*Real Estate, Rewired*). Título em dois tons à esquerda e passos 01/02/03 à
   direita, cada um com a frase em dois tons. Termina em "Ver como funciona →" (`/como-funciona`).
6. **Quem atende você** (*Don't Rent Your Career*). `/colaboradores` é a página dos corretores
   (Diego e William) para o cliente, não recrutamento: a seção mostra a foto dos dois, uma frase e
   "Conheça →" (`/colaboradores`).
7. **Depoimentos**. Carrossel com exemplos marcados como provisórios no código.
8. **Dúvidas**. 4 perguntas abertas e "Ver todas →" (`/duvidas`).
9. **Faixa final** azul-marinho com o CTA do WhatsApp, e o rodapé com credenciais (Caixa, CRECI).

A faixa de chevrons do FIND (*This isn't just about real estate*) fica de fora, porque repete as
seções 3 e 5.

## Linguagem visual

- **Fundo branco puro.** O bege (`bg-warm`) fica em no máximo duas faixas. Divisórias em linha fina.
- **Escala de texto nova**, em tokens do `globals.css` (sem valor arbitrário do Tailwind):
  display 96–112px (celular: 56px), seção 48–56px, parágrafo em dois tons 28–32px. Nunito 800 nos
  títulos, com tracking negativo.
- **Dois tons:** `navy` (#12284c) e depois `ink-mute` (#8b909e).
- **Verde só na ação**: a pílula usa o gradiente novo. O lima (#97d700) fica em detalhes sem texto
  por cima (número dos passos, sublinhado do menu).
- **Cards brancos** com borda fina, cantos de 12px, foto em cima, sem sombra pesada.
- **Respiro:** cerca de 160px entre seções e margem lateral larga no desktop.
- **Movimento:** a foto do hero sobe com a rolagem e as seções aparecem de leve ao entrar na tela.
  Tudo desliga com `prefers-reduced-motion` via `useMovimento`.
- As páginas internas ganham a mesma linguagem. O conteúdo delas não muda.

## Desenho (Pencil)

- Página "Landing" nova no `design/dw-hub.pen`.
- Primeira leva: a home em 1440px e em 390px. **Gate:** o Gabriel aprova no Pen antes da segunda leva.
- Segunda leva: `/como-funciona`, `/colaboradores` e `/duvidas`, em 1440px e 390px.
- Lembrar: o Pen só grava no Save manual, e o Insert incremental precisa dos filhos inline.

## Código

- Um componente por seção em `packages/site/components/landing/`.
- `app/(marketing)/page.tsx` passa a compor as seções. `Barra` é reaproveitada e restilizada para
  fundo branco; links e transição de rota não mudam.
- Tokens novos no `app/globals.css`, que segue como fonte única: escala de texto, gradiente do
  botão, espaçamento de seção.
- Conteúdo de exemplo (textos de seção, depoimentos, perguntas curtas) em `lib/conteudo.ts`, com
  comentário `PROVISÓRIO` em cada bloco inventado.
- Componentes que saem da home: `Capa` e `CarrosselImoveis`. Antes de apagar, conferir se outra
  rota ou story os usa.

## Régua e testes

- Grupo `landing` no `fidelity.config.json`, com uma story por seção, dado fixo e
  `parameters.fidelity = { pen }`. A entrega fecha com `bun fidelity --group landing` verde.
- `e2e/landing.spec.ts`:
  - **saem** os testes do carrossel automático e "a home cabe inteira, com a faixa, sem rolagem";
  - **ficam** "cada card abre o WhatsApp já falando daquele imóvel", "sem botão flutuante" e as
    transições entre rotas;
  - **entram** os links "ver mais" que levam à rota certa e o hero sem movimento com `reduce`.
- `e2e/movimento-reduzido.spec.ts` continua verde.
- `tsc`, `lint` e os testes do site verdes antes da PR.

## Entrega

Uma PR de `feat/landing-find` para a `main`, com o preview da Vercel. Antes de abrir, `/revisar-pr`
sobre o diff. O último commit do push tem autor e committer Gabriel, porque é a regra do Vercel Hobby.
O Gabriel confere o preview e mescla.

## Fora de escopo

- Conteúdo real (CRECI, empreendimentos, depoimentos, fotos). Entra depois, só trocando dados.
- Ligar a indexação.
- Página de listagem de imóveis ou filtro por bairro.
- Mudanças no Hub (`/dwhub`).
- Trocar fonte ou cores da marca.

## Riscos

- **Produção com dado inventado.** CRECI "0000-J" e empreendimentos fictícios ficam visíveis para
  quem acessar o link. A indexação desligada evita que o Google publique, mas não impede quem
  recebe o link de ver.
- **Peso do hero.** Foto grande com parallax e vídeo na seção 3 podem piorar o LCP. Manter a regra
  atual de vídeo só em tela larga sem economia de dados, e priorizar a imagem do hero.

## Revisão de 06/10 (tarde): menos branco

O Gabriel achou o resultado branco demais e a barra branca ruim. Decidido:

1. **Barra transparente sobre a imagem do topo**, como no FIND: logo, links e pílula direto sobre o
   céu (home, texto escuro) ou sobre a foto (internas, texto branco). Depois que a imagem do topo sai
   da tela, a barra ganha fundo branco translúcido com desfoque e texto escuro.
2. **Rotas internas abrem com a foto de capa em tela cheia** atrás do título (com véu escuro para o
   contraste), na tipografia nova: título display em dois tons (branco e branco esmaecido), kicker e
   frase. A foto continua `background-image` de `.story-hero-media` (aquecimento de capas).
3. **Home com mais imagem:** "Por que a DW" e "Quem atende" com a foto sangrando de ponta a ponta,
   texto sobre a foto com véu; as demais seções continuam como estão.

Contraste sobre foto: texto branco ≥ 4,5:1 contra o véu medido, segundo tom ≥ 3:1 (texto grande).
