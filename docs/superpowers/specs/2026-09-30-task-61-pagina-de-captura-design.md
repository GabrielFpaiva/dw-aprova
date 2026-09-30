# Task 61 · Landing · Página de captura com UTM que leva ao WhatsApp

Da supertask da reunião de 29/09 (noite), frente D, decisão 3 (`2026-09-29-supertask-reuniao-gerente-design.md`):
o destino de todo anúncio, bio e link de corretor é uma página do site que lê a UTM, pede nome e WhatsApp,
grava o lead e manda a pessoa ao `wa.me` da DW com a mensagem pronta. Usa a rota `POST /leads/captura` da
task 60. **Sem migration.** [ClickUp](https://app.clickup.com/t/86e3gk40d).

## O que muda

### Site

- **`/contato`** (`app/(marketing)/contato/page.tsx`): a capa sangrando das rotas da landing (`.story-hero`)
  com o título à esquerda e o cartão do formulário à direita; no celular, um embaixo do outro, os dois campos
  na primeira tela. Sem a `Barra`: o "Falar conosco" dela vai ao WhatsApp sem deixar o contato. O logo leva à
  home. `noindex` sempre (é destino de anúncio), fora do `sitemap` e da navegação.
- **`lib/captura.ts`** (regra pura, testada em `lib/captura.test.ts`):
  - `utm_source` → `origem`, no enum `OrigemDoLead` da API: `instagram`/`insta`/`ig` → `INSTAGRAM`,
    `facebook`/`fb` → `FACEBOOK`, `whatsapp`/`wa`/`wpp`/`zap` → `WHATSAPP`, `indicacao` → `INDICACAO`,
    `plantao`/`loja` → `PLANTAO_LOJA`, `site` → `SITE` (sem caixa, acento nem espaço). Sem `utm_source`,
    `SITE`; valor desconhecido (`google`, `tiktok`), `OUTRO` — o valor cru fica no `link`.
  - `utm_campaign` → `campanha`, `utm_content` → `anuncio` (aparados; em branco não vão; acima de 120 são
    cortados, para a API não recusar o lead inteiro), `corretor` → `corretor` (acima de 16, o limite da API
    e de todo código, não vai), a URL inteira → `link`. URL acima de 2000 fica só com o caminho, a UTM e o
    corretor; se nem assim couber, vai sem link.
  - WhatsApp: máscara `(83) 9 9876-5432` enquanto se digita; o colado com `+55` aparece sem o DDI; o dígito
    a mais não é cortado calado (a pessoa vê, e a validação recusa). Validação: 10 ou 11 dígitos depois de
    tirar o `55` da frente de 12–13 dígitos — a régua do `TelefoneComDdiSchema` da API.
  - `enviarCaptura`: nunca lança; 201 → `recebido`, 429 → `limite`, 400 → `recusado`, sem resposta em 15 s
    ou sem rede → `rede`, o resto → `falha`. Um texto por resultado, todos com a saída "fale direto pelo
    WhatsApp".
- **`components/captura/FormularioDeCaptura.tsx`**: erro por campo (`aria-invalid` + `aria-describedby`,
  foco no primeiro inválido), falha de envio num `role="alert"`; enquanto envia, `aria-busy`, botão `aria-disabled` (não `disabled`: o foco não cai) e campos só de leitura. Sem `maxLength` no nome:
  quem limita é a validação, depois do `trim`, como a API. Depois do 201 os campos esvaziam e a página vai ao `wa.me` com `location.assign`; se o navegador não
  sair (navegador de dentro do app), fica o "Recebemos seu contato" com o botão para abrir o WhatsApp.
- `styles/captura.css`, só com tokens do `@theme` e a gramática `.story-*`. Campos com 17px (abaixo de 16 o
  Safari do iPhone dá zoom), alvos de 48–54px. Véu uniforme `rgb(11 27 51 / 0.72)` sobre a foto, e não a
  elipse das outras capas (o texto aqui fica à esquerda): branco puro sob o filtro da mídia dá ~9:1 com o
  texto branco e ~5:1 com o kicker lima (conta, não medida por pixel).

### API (refatoração, sem mudança de comportamento)

O `semDdi` saiu do `CapturarLead` para `shared/objects/Telefone.ts`, como `TelefoneComDdiSchema`, para o
teste do site importar a regra da própria API (só depende do Zod) e cruzar as duas com os mesmos números —
o padrão do `EMAIL_DA_API`/`OrigemDoLead` dos outros testes do site, mais forte porque roda o schema de
verdade. O `CapturarLead` usa o schema; os testes dele (`CapturarLead.test.ts`, `Lead.http.test.ts`) não
mudaram.

## Decisões

- **Desligada por padrão: `CAPTURA_LIGADA=true` liga** (variável do servidor, lida no build; sem ela a
  rota é 404). Assim a PR pode entrar na `main` sem pôr a página no ar. Os pré-requisitos para ligar em
  produção:
  1. **LGPD: cumprido pela task 75** (`2026-09-30-task-75-vincular-lead-ao-cliente-design.md`). O lead da
     captura está ao alcance dos pedidos do titular: a busca da A15.1 o acha pelo nome e pelo WhatsApp, o
     `PedidoDoTitular` aponta para ele, a cópia o inclui, a correção e a resposta funcionam, e a eliminação
     segue o caminho do cliente; o vínculo ao cliente do CPF leva os pedidos junto. Os itens abaixo
     continuam pendentes, e a flag segue desligada até eles.
  2. **O número do WhatsApp:** o único do código é o de demonstração, `WHATSAPP = 'https://wa.me/5583900000000'`
     (`lib/conteudo.ts`, "DEMO", pendência 8 de `docs/pendencias-dw-landing.md`). A página usa esse mesmo
     constante (não inventa outro): trocar lá troca a barra, os cards e a captura juntos. **TODO:** o número
     real da DW.
  3. **A política de privacidade** (pendência 9): a página diz para que o nome e o WhatsApp servem, mas não
     há página de política para linkar.
  4. `CORS_ORIGINS` da API com a origem do site (o POST sai do navegador, como as chamadas do Hub).
     Conferir com um POST real a partir da origem de produção antes de ligar a flag: sem o CORS, o
     `fetch` falha e a pessoa vê "Confira sua internet" em toda tentativa.
- **Rota `/contato`**: curta para anúncio e bio (`/contato?utm_source=instagram&utm_campaign=…`).
- **Nada da pessoa no endereço nem na Analytics.** O formulário é `method="post"` e o botão só liga depois
  de hidratar: sem JavaScript, um `<form>` faria GET na própria página com nome e WhatsApp na URL. O link
  "fale direto pelo WhatsApp" funciona sem JavaScript. A mensagem do `wa.me` não leva nome nem telefone
  (fica no histórico e passa pela Meta; a DW já tem os dois no lead, e o WhatsApp de quem escreve
  identifica a conversa). O endereço da página só tem a UTM, que não é dado pessoal.
- **Envio duplo:** um `ref` segura o segundo envio no mesmo quadro (antes de o React desligar o botão), e
  depois do 201 o formulário não envia de novo. A API também devolveria o mesmo lead (um por telefone).
- **Falha não prende a pessoa:** 429, rede e 5xx mantêm o que ela digitou e oferecem a conversa direta,
  com outra mensagem ("Vim pelo site…", e não "Deixei meu contato…", porque o contato não ficou).

## Testes

- `lib/captura.test.ts`: a lista de origens é o enum da API (lido do fonte); o WhatsApp da página e o
  `TelefoneComDdiSchema` da API aceitam e recusam os mesmos números e gravam o mesmo; o nome com o schema da
  API; UTM, cortes e link; máscara; envio por status; a flag.
- `e2e/captura.spec.ts` (o `playwright.config.ts` sobe o `next dev` com `CAPTURA_LIGADA=true`): o POST com a
  origem da UTM e o `wa.me` sem dado da pessoa; sem UTM → `SITE`; WhatsApp incompleto (foco, descrição,
  nada enviado, nada na URL); 429 e nova tentativa; sem rede; envio duplo no mesmo quadro (visto falhar sem
  o `ref`); celular sem rolagem lateral.

## Fica de fora

- Desenho no `.pen`: não há frame de captura em `design/`; a página segue a gramática das rotas da landing,
  sem régua de fidelidade.
- O número real e a política (pendências 8 e 9). O vínculo lead↔cliente e o alcance LGPD vieram com a 75.
- A porta `leadgen` da Meta (decisão 3: "pode virar uma segunda porta depois").
- Evento de conversão (Pixel da Meta, Analytics personalizada): nenhum rastreador de anúncio no site hoje.
- Depois do 201 (revisão da #186, P3): levar o foco ao link "Abrir o WhatsApp" ao montar o aviso, e trocar
  "Abrindo o WhatsApp…" por um texto que valha também quando o navegador do app não sai da página ou o
  bfcache a traz de volta ("Recebemos seu contato. Se o WhatsApp não abriu, toque abaixo."). Entra antes de
  ligar a flag.
