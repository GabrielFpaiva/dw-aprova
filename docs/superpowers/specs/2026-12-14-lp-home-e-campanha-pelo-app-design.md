# LP: a home e o `/seu-apartamento` levam a baixar o app

Modo: entrega rápida
Tarefa no painel: [LP · Melhorar a home e o /seu-apartamento](https://app.clickup.com/t/1dfutbf3m92)

## O pedido

Revisão do Gabriel (11/12): não refazer, **melhorar** as duas páginas. O objetivo das duas é levar a pessoa a baixar
o app: ver logo que existe um app bom para ela e querer instalar. Mais bonita, mais fácil, menos informação, animação
caprichada, botões de instalar fáceis de achar. Público com muita gente mais velha: letra grande, contraste alto,
botão grande; a animação não pode atrapalhar a leitura nem esconder o botão.

## Decisões

1. **O app aparece na primeira tela das duas páginas**, com as telas reais do desenho do app (`design/telas-app`,
   exports do pen) dentro de uma moldura de celular, e o botão de instalar como ação principal. O WhatsApp continua,
   como segunda ação. **Revisto em 14/12, a pedido do Pablo** ("ficou horrível os dois celulares"): o hero da home
   volta a ser só a foto, o título e os dois botões ("Baixar o app grátis" é o principal), e as telas do app ficam na
   seção `#baixar`, logo abaixo. Os celulares continuam no `/seu-apartamento`.
2. **Um botão "Baixar o app" que abre a loja do aparelho**: iPhone/iPad → App Store, Android → Google Play. No
   computador (e sem JavaScript) ele desce até a seção `#baixar`, que tem os três caminhos (Play, App Store, web).
   No computador não há loja para abrir em um toque; a seção mostra as duas lojas e a versão web.
3. **A barra fixa da home troca "Falar conosco" por "Baixar o app"** (`Barra acao="app"`). A barra está sempre à
   vista, então o botão de instalar fica a um toque em qualquer ponto da home. As outras rotas seguem com o WhatsApp.
4. **O `/seu-apartamento` deixa de travar o app atrás do formulário.** A trava (`lerLiberado`/`gravarLiberado`) veio
   da spec de 23/10; o próprio Gabriel abriu a seção do app na home em 04/12 (`71081db83`), e a tarefa pede os botões
   de instalar nas duas páginas ("hoje só tem o formulário e o WhatsApp, sem botão de instalar"). **O formulário fica
   onde está** (à direita do hero no computador, logo depois do texto no celular): o aviso de cookies mora nele, e
   sem o "Aceitar" não há `PageView` nem `Lead` (pré-revisão, P1). O app toma a coluna da esquerda: o título passa a
   falar do app, os botões das lojas vêm logo abaixo, e os celulares entram no lugar da foto.
5. **Menos informação.** Home: saem "Por que a DW" (repete o hero) e "Depoimentos" (ainda são os de exemplo,
   `PROVISÓRIO` desde 06/10). Ficam 7 seções de 9: hero, app, empreendimentos, passos, quem atende, dúvidas, fecho.
   Campanha: saem a faixa "Seu apê, com a DW" e os três passos do contato, e a seção do app passa a mostrar o que o
   app faz. `CONTESTÁVEL PELO P.O.` (os depoimentos voltam quando houver os reais).
6. **Régua do pen.** Empreendimentos, passos, quem atende, dúvidas e fecho não mudam: continuam medidos. O hero já
   estava fora da régua (07/10) e a seção do app nunca teve nó no pen (04/12). Os nós de "Por que a DW" e
   "Depoimentos" saem do grupo `landing` junto com as seções.
7. **Animação** com o kit que já existe (`html.js-motion`, `Escalona`, `--mv-saida`): os celulares da seção do app
   entram em cascata. **Botão de loja nunca anima nem
   nasce escondido.** Com movimento reduzido ou `?motion=0`, tudo parado no lugar.
8. **Acessibilidade para o público mais velho:** botões de loja com 64 px de altura e rótulo de 18 px; textos novos
   com no mínimo 18 px no corpo; contraste AA; o nome acessível dos botões das lojas não muda ("Baixar na Google
   Play", "Baixar na App Store", "Usar versão web").
9. **O vídeo de lançamento não abre mais sozinho** (pré-revisão, P1): na primeira visita ele cobria a página e o
   botão de instalar. Abre só pelo "Assistir ao vídeo"; a marca de "já visto" (`dw-video-visto`) sai junto.
   `CONTESTÁVEL PELO P.O.` (era decisão de 23/10).
10. **Nenhum movimento contínuo:** nada flutua em laço (WCAG 2.2.2); o botão do hero deixa o `Magnetico` (andava
   atrás do cursor).
11. **Defeito em produção corrigido junto:** no `/seu-apartamento` a frase "Deixe seu contato no formulário para
   liberar o acesso…" aparece duas vezes (a página e o `AcessoDoApp` escrevem a mesma linha). Some com a trava.

## Pré-revisão (Opus, 14/12)

5 P1 aceitos: consumidores fora da tabela (Fecho.test, `app/app/route.ts`); `linkDoBotao` montado sobre o
`linkDoAparelho`; formulário e aviso de cookies ficam na primeira tela da campanha; vídeo sem abrir sozinho; sem
movimento contínuo e sem `Magnetico`. P2 aceitos: botão da barra de 52 px (a barra do celular tem 64, por isso não 64);
na campanha, nada abaixo de 16 px no que a página mostra; `#baixar` nas duas páginas com `scroll-margin-top`; título,
descrição e OG da campanha falando do app. Fica como dívida: medir o toque na loja no Pixel (precisa de consentimento e
do texto de privacidade novo).

## Critério de pronto

- Home e campanha, no celular (390) e no computador (1440): a primeira tela mostra um botão de instalar, e a da
  campanha mostra também o app (celular com a tela); nenhuma rolagem horizontal.
- O botão "Baixar o app" leva à loja do aparelho (iPhone, Android) e a `#baixar` no computador.
- No `/seu-apartamento` os três links aparecem sem deixar contato; o formulário, o consentimento e o `Lead`
  continuam como antes (`e2e/campanha.spec.ts`).
- Com `?motion=0` e com movimento reduzido, nada fica escondido (o teste "rolada até o fim, nada do kit fica
  escondido" continua verde).
- Régua `landing` em código 0, ou só com falhas já listadas.
- Aprovação final: o Gabriel aprova as duas páginas publicadas (fora do alcance do método).

## Consumidores do que muda

| O que muda | Quem usa |
|---|---|
| `lib/acessoAoApp.ts` (sai `lerLiberado`/`gravarLiberado`, entra `linkDoBotao`) | `CapturaDaCampanha`, `AcessoDoApp`, `lib/acessoAoApp.test.ts` |
| `AcessoAoApp.tsx` (`AcessoLiberado` vira `BotoesDasLojas` em `components/app`) | `AcessoDoApp`, `AcessoAoApp.test.tsx`, `Home.stories.tsx` |
| `Hero.tsx` | `app/(marketing)/page.tsx`, `Hero.test.tsx`, `Home.stories.tsx`, `e2e/landing.spec.ts` |
| `PorQue.tsx`, `Depoimentos.tsx`, `HOME.porQue`, `HOME.depoimentos` (saem) | `page.tsx`, `Home.stories.tsx`, `lib/home.test.ts`, `fidelity.config.json`, `e2e/landing.spec.ts`, `styles/landing.css` (`.lp-casa > .lp-porque`) |
| `linkDoAparelho`, `linksDoAcesso` (ficam) | `app/app/route.ts` (link da bio do Instagram) e o teste dele, `LinkDoApp` ("Baixar o app e ver todos", que no computador continua abrindo a versão web: ali a pessoa quer ver a lista, não escolher loja) |
| `Depoimentos`, `HOME.depoimentos` | `components/landing/Fecho.test.tsx` |
| `VideoDeLancamento` (sem abrir sozinho), `lib/videoDeLancamento.ts` | `VideoDeLancamento.test.tsx`, `e2e/acesso-ao-app-na-campanha.spec.ts`, `e2e/campanha.spec.ts` (`dw-video-visto`) |
| Ordem das seções da home | `e2e/landing.spec.ts:65-77` (`.lp-passos + section`), `.lp-casa > .lp-porque` (o efeito de passar por cima do hero vai para a seção do app) |
| `Barra` (prop `acao`) | todas as rotas da landing (padrão continua `whatsapp`) |
| `/seu-apartamento` | `e2e/campanha.spec.ts`, `e2e/acesso-ao-app-na-campanha.spec.ts`, `styles/campanha.css` |

## Plano

### Task 1 — base do app: links, botões das lojas, celular e vitrine
- Agente: orquestradora (tela) · Modelo: opus
- Skill: frontend-design
- Files: `lib/acessoAoApp.ts`, `lib/acessoAoApp.test.ts`, `lib/app.ts` (novo, textos e telas), `public/app/*.png`
  (novo), `components/app/{BotoesDasLojas,BotaoDoApp,Celular,VitrineDoApp,icones}.tsx` (novos),
  `components/app/BotoesDasLojas.test.tsx` (novo), `styles/app.css` (novo, importado no `globals.css`)
- Critérios: `linkDoBotao` (iPhone → ios, Android → android, resto → `#baixar`) com teste antes; ordem das lojas pelo
  aparelho; nomes acessíveis de sempre; botões ≥ 64 px; celular com `alt` que descreve a tela.
- Portão: `bun test lib/acessoAoApp.test.ts components/app`

### Task 2 — home
- Agente: orquestradora (tela) · Modelo: opus
- Files: `app/(marketing)/page.tsx`, `components/landing/{Hero,AcessoAoApp}.tsx`, `components/hero/Barra.tsx`,
  `lib/home.ts`, `styles/landing.css`, testes (`Hero.test.tsx`, `AcessoAoApp.test.tsx`, `lib/home.test.ts`),
  `Home.stories.tsx`, `fidelity.config.json`, `e2e/landing.spec.ts`; apaga `PorQue.tsx` e `Depoimentos.tsx`.
- Critérios: decisões 1, 2, 3, 5, 6, 7, 8.
- Portão: `bun x nx run site:test`, `bun x tsc --noEmit`, e2e `landing.spec.ts`, régua `landing`.

### Task 3 — `/seu-apartamento`
- Agente: orquestradora (tela) · Modelo: opus
- Files: `app/(campanhas)/seu-apartamento/page.tsx`, `components/campanha/AcessoDoApp.tsx`,
  `components/captura/CapturaDaCampanha.tsx`, `styles/campanha.css`, `e2e/campanha.spec.ts`,
  `e2e/acesso-ao-app-na-campanha.spec.ts`
- Critérios: decisões 1, 2, 4, 5, 7, 8, 9.
- Portão: e2e `campanha.spec.ts` e `acesso-ao-app-na-campanha.spec.ts`, `site:test`, `tsc`.

### Task 4 — prova visual e entrega
- Prints antes/depois (390 e 1440, as duas páginas) e vídeo curto da abertura; `/revisar-pr`; PR com a seção da
  dívida; ClickUp em `review` com o link.
