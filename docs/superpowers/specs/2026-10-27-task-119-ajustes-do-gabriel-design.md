# Task 119 · Ajustes do Gabriel de 27/10 (app do cliente e e-mails) · spec

Tarefa: [119 · Supertask · Ajustes do Gabriel de 27/10 (app do cliente e e-mails)](https://app.clickup.com/t/86e3wj7hg),
subtasks 119.1 a 119.6. Base: `main` em `f5c5b307` (#356). O cartão é a fonte do pedido; esta spec diz onde cada item
encosta, as regras verificáveis e a divisão em entregas.

## Cinco linhas

1. **Papéis:** `CLIENTE` (app, todas as subtasks menos a 119.6 do convite); a equipe do Hub recebe os e-mails do convite e das
   notificações (119.6); `CORRETOR` e `GERENTE` leem o WhatsApp do cliente em análise na B16 (119.5).
2. **Telas:** app 01 Abertura (`vHulV`, `pRSFT`, `w6Bdw`, `qBToN`, grupo `app-entrada`); 20.1 Meus documentos (`t31Doc`,
   `ya6Df`, grupo `app-compra`); 05H (`Wq5C9`) e 05K (`aQA7X`, grupo `app-preaprovacao`); Perfil; Hub B16 pré-aprovação
   (grupo `hub-preaprovacao`); as telas da troca de mascotes (119.3, abaixo).
3. **Módulos e máquinas:** `jornada` (`Jornada.ts`, `TelaId`, `telaNoApp`), `documento` (`ListarMeusDocumentos`,
   `DocumentosNoApp`), `shared/email` e os oito montadores de e-mail; app `lib/carrossel.ts`, `lib/telas.ts`,
   `rotas/compra.tsx`, `rotas/preaprovacao.tsx`.
4. **Fora do lugar óbvio:** o `index.html` do app (metas do iOS); o e-mail de aprovação (texto que fala da 05K); a
   auditoria (ação nova do contato, catálogo `acoes.ts`); a B16 do Hub (telefone); o `.pen` do app, binário, tocado por
   três entregas; variável nova `APP_URL` na API (botão "Abrir o app" dos e-mails do cliente).
5. **Repos:** um só (`dw-aprova`). Contratos API ↔ app que mudam: `GET /meus-documentos` (119.4), `telaAtual` com a tela
   nova e `POST /jornada/contato` e o corpo do `POST /jornada/conta` (119.5); cada um com a tolerância das duas versões
   abaixo. Nenhuma migration.

## Contexto conferido

`contexto.md` conferido em `f5c5b307`: entre `2f3d44b8` e `f5c5b307` entraram a task 118 (#349, #355, #356; migration
0078, a gerente com carteira e o envio a outra gerente) e a landing (#350–#354). Nada em jornada, e-mail ou documentos
do cliente além de `ObterPreAprovacao` (#349) e `notificacao/regras.ts`.

## Decisões

| # | Decisão | Decidido por |
|---|---|---|
| D-1 | Quatro entregas agora (A, B, C, D) e uma quando os arquivos chegarem (E). C e D separadas, apesar do "podem ir juntas" do cartão: não dividem arquivo de código, e a 119.4 entrega sozinha | orquestradora, com o advisor |
| D-2 | **119.5: o passo do contato é uma regra sobre o dado, não um estado novo.** `telaNoApp` devolve a tela nova `DADOS_DE_CONTATO` sempre que o cliente não tem nome ou telefone, em qualquer estado da jornada. Por quê: as contas que já existem (em análise, pendentes, recusadas, liberadas, sem nome) caem no passo na próxima abertura sem migration de dados, e o cliente cadastrado pelo Hub, que já tem os dois, nunca o vê. Um estado novo no começo da máquina não alcançaria quem já passou dele | orquestradora, com o advisor |
| D-3 | **119.5: quem leva `CONTA_LIBERADA → CONTA_CRIADA`.** O botão da 05H continua chamando `POST /jornada/conta`, agora **sem corpo**: com nome e telefone no cadastro, a jornada vai a `CONTA_CRIADA` e o app ao Explorar. O corpo `{ nome, whatsapp }` de hoje continua aceito (o app no ar). Sem isso, a 05H voltaria a si mesma (`TELAS[CONTA_LIBERADA]`). O caminho `liberadaDepoisDaRecusa` é o mesmo (termina em `CONTA_LIBERADA`) | orquestradora, com o advisor |
| D-4 | **119.4: "nunca teve" × "acabou".** Sem negociação nenhuma do cliente: 200 com os documentos da pré-aprovação e `consulta: true`. ~~Com negociação, mas todas canceladas: o 404 `NEGOCIACAO_NAO_ENCONTRADA` de hoje, e o app volta à Minha compra (I4).~~ Mudou pela D-14: só com canceladas, também 200 com a consulta. Com negociação não cancelada: como hoje, com `consulta: false`. O sinal de presença é a chave `consulta` | orquestradora, com o advisor |
| D-5 | **119.4: o que entra na consulta.** Só o que o cliente mandou: os documentos da primeira leva do app (`negociacao_id` nulo, `origem` APP) em `AGUARDANDO_REVISAO`, `APROVADO` ou `DEVOLVIDO`, **por vaga** (o contracheque tem duas: a mesma régua de `montarChecklist(exigencias('PRIMEIRA', …))` que o `primeiraLevaDoApp` usa, restrita à origem APP; a vaga em `FALTA` não aparece), escolhido pela mesma régua (o vivo ocupa a vaga antes de um devolvido mais novo, como
no `primeiraLevaDoApp`; decidido na execução da C1, regra do vizinho conferida), com as vagas da renda do cliente
(`documentosDaConsulta(documentos, renda)`). `ENVIANDO` e `ABANDONADO` ficam de fora, e o filtro vem antes da escolha (um `ENVIANDO` mais novo não esconde o
`APROVADO` anterior); o empate de `created_at` se desfaz pelo maior `id`. A situação usa o enum que o app já conhece (`FALTA`, `EM_REVISAO`, `APROVADO`, `DEVOLVIDO`, `DocumentosNoApp.ts:8-13`): "enviado / em análise" do cartão é `EM_REVISAO` | orquestradora |
| D-6 | **119.1: `black-translucent`**, como o cartão propõe. Com ele o texto da barra do iOS fica branco também sobre as telas claras (bege). A saída do cartão, se não der para ler, é o `default` com `theme-color` por tela. **`CONTESTÁVEL PELO P.O.`**: só um iPhone real mostra; o Gabriel confere pelo ícone | orquestradora |
| D-7 | **119.2: o gesto.** Toque = o dedo sai a menos de 10 px de onde desceu (distância em linha reta, `√(dx² + dy²) < 10`); arrasto = o deslocamento horizontal passa de 40 px e é maior que o vertical; o resto (rolagem, movimento curto) não faz nada. O arrasto e o toque dão a volta nas duas pontas (da última à primeira, e da primeira para trás à última). O toque num pontinho é do pontinho, não da imagem. Depois de toque, arrasto ou pontinho, o relógio recomeça do zero | orquestradora |
| D-8 | **119.6: o botão "Abrir o app"** dos e-mails do cliente abre `https://dw-aprova-app.vercel.app` (decisão do P.O. no painel, gabriel, 27/10, pendência `119-endereco-do-app`). A variável `APP_URL` da API, opcional, sobrescreve o padrão; com valor sem `http(s)`, o e-mail sai sem o botão (nunca um link quebrado). A frase "Abra o aplicativo da DW Imóveis" fica no corpo com ou sem botão | P.O. (gabriel, 27/10) |
| D-9 | **119.6: a logo** é o PNG que o site já publica, `/brand/logo-aprova.png` (512 × 512), pela origem fixa `https://www.dwimoveisjp.com.br` (com `www`: o domínio sem `www`, que o `packages/site/lib/site.ts:2` usa, responde 308 para ele, e um leitor de e-mail que não segue o redirecionamento mostraria só o `alt`; medido na revisão da entrega B), numa constante de `shared/email`. Fixa porque o `HUB_URL` falta no `render.yaml` (`docs/ambientes-supabase.md:258`) e um `localhost` quebraria a imagem em todo e-mail | orquestradora |
| D-10 | **119.6: os textos de aprovação** (APROVADA e LIBERADA) passam a "Abra o aplicativo da DW Imóveis para ver o resultado", na entrega B. A frase vale para o fluxo de hoje (05H → 05K) e para o da 119.5 (05H → Explorar), então B não espera D | orquestradora |
| D-11 | **119.3 espera** a resposta da pendência `119-mascotes-tabela` e os três PNG (`corretor_04`, `correspondente_01`, `aperto`), que só existem na pasta `dw-docs/mascotes` do Gabriel. Entra depois de D, porque as duas mexem na 05H e na 05K (código e pen) | orquestradora |
| D-12 | Fora, porque já é assim e a tarefa não pede: o `POST /meus-documentos` com o imóvel entregue (o GET dá 200 e o POST 404 desde a task 31) | orquestradora |
| D-13 | **119.5: o passo do contato nunca recusa por telefone de outro lead** (pré-revisão, P1). Hoje o `TELEFONE_DE_OUTRO_LEAD` só sai na 05K, no fim; no começo ele trancaria o app (a cliente que deixou o WhatsApp na landing tem um lead de captura sem cliente com o mesmo número, e a guarda `/` sempre a devolve à tela do contato). O passo grava o telefone no cliente sempre; a cópia no lead só quando nenhum outro lead tem o número (como hoje, sem o 409). A gerente acha o lead da captura pela sugestão `mesmoWhatsApp` da A02, que compara com o `cliente.telefone`, agora preenchido. A tela do contato ganha "Sair" (sessão de outra pessoa no aparelho). O `POST /jornada/conta` com corpo (o app no ar) continua com o 409 de hoje | orquestradora, pela proposta da pré-revisão |
| D-14 | ~~a negociação cancelada continua voltando~~ **Mudou: a negociação cancelada também mostra a consulta da pré-aprovação.** Sem negociação não cancelada, o `GET /meus-documentos` devolve 200 com `consulta: true`, tenha o cliente uma negociação cancelada ou não; o 404 sai do GET (o app ainda volta à Minha compra com o 404 da API velha). Com a tela aberta e a negociação cancelada no meio, a releitura troca a lista pela consulta. O `existeDoCliente` sai | P.O. no painel (gabriel, 27/10, pendência `119-documentos-negociacao-cancelada`, opção b) |
| D-15 | Fora, porque é do Supabase Auth: o e-mail de recuperação de senha do Hub (`site/lib/auth/recuperacao-senha.ts:22`) usa o modelo do Supabase (`supabase/config.toml:282-285`), configurado no painel dele. A PR diz que ele fica sem o layout | orquestradora |
| D-16 | **119.2: o dedo segura enquanto está na tela** (pré-revisão): `SEGURAR/SOLTAR por 'dedo'` continua, do `pointerdown` ao `pointerup`/`pointercancel`, para o relógio não trocar a página debaixo do arrasto; o que muda é que o `pointerup` decide o gesto (D-7). A section ganha `touch-action: pan-y` (sem ela o navegador assume o arrasto horizontal e manda `pointercancel`); `pointercancel` solta sem gesto | orquestradora, pela pré-revisão |

## Inventário (resumo; os arquivos com linha estão nas tasks dos planos)

- **119.1:** `packages/app/index.html:5-12` (viewport com `viewport-fit=cover`, `theme-color #F4F1EC`, sem nenhuma meta
  `apple-mobile-web-app-*`); `public/manifest.webmanifest` (`standalone`, `#F4F1EC`); `.topo-seguro` em
  `src/estilos.css:76-78`, usado em 12 lugares (Abertura, Analisando, ConfirmarInteresse, Detalhe, Erro, Explorar,
  MinhaCompra, Perfil, PreAprovacaoEmAnalise, Provisoria, `ui/Tela.tsx`, `ui/InstalarNoCelular.tsx`). O Capacitor não tem
  plugin de safe area nem config de iOS; a origem do `--safe-area-inset-top` no Android não foi conferida em
  `node_modules` (task A1 confere). Nenhum teste fixa o `index.html`.
- **119.2:** `src/lib/carrossel.ts` (77 linhas, `INTERVALO_DO_CARROSSEL_MS = 6000`, `proximoEstado`, `trocaSozinho`,
  `useCarrossel`); o "dedo segura" está em `Abertura.tsx:88-91` (`onPointerDown/Up/Cancel/Leave`); a pausa por foco em
  `:92-95` com `:focus-visible` (`:45-51`); movimento reduzido em `src/lib/movimento.ts`. Testes: `carrossel.test.ts`
  (6), `Abertura.test.tsx` (5), `e2e/abertura.spec.ts` (5, os `runFor` assumem 6 s; o de `:44` prova o dedo segurando).
  Só `Abertura.tsx` usa o carrossel.
- **119.3:** 9 PNG do estilo antigo e `public/assistente-dw.png` (384 × 384); 13 usos em `src/telas` (tabela do cartão);
  o corte da 05B é o `h-21 overflow-hidden` de `TipoDeRenda.tsx:94`.
- **119.4:** `GET /meus-documentos` (`documento/handlers/external.ts:56`, `ListarMeusDocumentos.ts:58-59`,
  `findUltimaNaoCanceladaDoCliente`); a primeira leva em `PrimeiraLevaDoApp.ts:59-60`; o retorno I4 em
  `app/src/rotas/compra.tsx:217-230` e `:323`; a 20.1 em `telas/MeusDocumentos.tsx` (vazio: "Nada para enviar agora. Seu
  corretor avisa se precisar.", `:124-126`). A spec da task 31 diz "Sem negociação ativa, 404"
  (`2026-10-19-task-31-…-design.md:74-78`, `:174-175`).
- **119.5:** `EstadoJornada` (15), `TelaId` (14), `TELAS` em `Jornada.ts:54-72`, `telaNoApp` (`jornada/objects`); quem
  devolve `telaAtual` ao app: `ObterJornada:96`, `AvaliarCreditoDaJornada:83` (pelo `telaNoApp`), `CriarConta:83`,
  `EnviarParaAnalise:84,109`, `InformarRenda:71` (pelo `jornada.telaAtual()`, sem a regra do `telaNoApp`);
  `AplicarResultadoDeCredito:119` é da rotina, não do app. `cliente.nome` e `cliente.telefone` são anuláveis
  (`schema/cliente.ts:48,50`); `CriarConta` grava os dois e a cópia do lead (`TELEFONE_DE_OUTRO_LEAD`). App:
  `lib/telas.ts:8-23` (`PREAPROVACAO_APROVADA` e `CONTA_LIBERADA` → `/conta`), `rotas/preaprovacao.tsx:401-440`
  (`RotaDaConta`, passos 'aprovada' e 'conta'), `telas/CriarConta.tsx`, `telas/PreAprovacaoAprovada.tsx`. Consumidores
  de estado que não mudam: `exigirCreditoLiberado.ts:66-68`, `DrizzleCarteiraDoCorretor.ts:14`,
  `site/lib/hub/preAprovacao.ts:39-43`, `app/src/lib/faixa.ts`. A B16 lê só o nome (`DrizzleLeiturasDaPreAprovacao.ts`,
  `ObterPreAprovacao.ts:93`).
- **119.6:** a porta `EmailProvider` (`shared/email/EmailProvider.ts:17-33`: `para`, `assunto`, `html`; sem `text`); o
  Resend manda `{from, to, subject, html}` (`ResendEmailProvider.ts:35-41`). Oito montadores em cinco arquivos: código de
  acesso (`EnvioDeCodigoPorEmail.ts:15-19`), convite (`ConvidarUsuario.ts:34-38`, `htmlDoConvite`, usado também por
  `ReenviarConvite.ts:82-86`), resumo, notificação e lembrete de visita (`shared/notificacao/email.ts:72-125`), aviso da
  pré-aprovação (`AvisoDaPreAprovacao.ts:8-43`, cinco desfechos) e resposta ao titular (`RespostaAoTitular.ts:111-120`).
  Duas cópias de `escaparHtml` (`email.ts:5-12`, `RespostaAoTitular.ts:56-63`). **O nome do convidado entra cru no HTML
  do convite** (`ConvidarUsuario.ts:35`). Nenhum e-mail tem imagem. Cores: `packages/app/src/estilos.css:5-22`.
  CRECI-PB 2067-J: `packages/site/lib/conteudo.ts:31`.

## Impacto cruzado

- **Papéis:** o cliente vê tudo menos o convite; a equipe vê o layout novo nos e-mails do convite, resumo e
  notificação; o corretor e a gerente ganham o WhatsApp na B16. Nenhuma rota muda de papel.
- **Componentes compartilhados:** `.topo-seguro` (12 telas; a 119.1 não o muda, só o `index.html` e a folga da
  Abertura); `layoutDoEmail` novo (todos os e-mails); `telaNoApp` (todas as respostas do app com `telaAtual`).
- **Outro app:** o Hub (B16, telefone). A landing não muda.
- **Notificações e e-mails:** a 119.6 inteira; o texto da aprovação (D-10).
- **Auditoria:** ação nova `contato_informado` no catálogo (`shared/auditoria/acoes.ts`), sem nome nem telefone nos
  `dados` (lista §7, `DADOS_POR_ACAO.strict()`).
- **Regra legal:** a resposta ao titular muda só de layout; o conteúdo e os links assinados ficam (lista §7).
- **Produção:** nenhuma migration; variável `APP_URL` opcional (D-8); a meta do iOS só se confere no aparelho.
- **Contratos:**
  - `GET /meus-documentos`: app de hoje com a API nova recebe 200 `{ itens, consulta }` sem negociação e mostra a lista
    sem botão de envio, porque os itens da consulta saem com `enviaPeloApp: false` (task C1 prova) — o texto do vazio
    fica o de hoje, aceitável no intervalo do deploy; app novo com a API velha recebe o 404 e volta à Minha compra, como
    hoje.
  - `telaAtual: DADOS_DE_CONTATO`: o app de hoje não conhece a tela e cai no `/explorar` do `rotaDaTela`
    (`lib/telas.ts:27-28`). Para o cliente novo isso não é "como hoje" (revisão rolante do D1): em `CPF_INFORMADO` ele
    sai do `/analisando`, e o crédito não roda até o app atualizar (recarregar a aba resolve: o app não tem service
    worker de cache; o APK de teste precisa ser gerado de novo). A PR diz isso. O app novo com a API velha nunca a recebe.
  - `telefone` novo na leitura da B16: o site só mostra a linha do WhatsApp com `'telefone' in resposta`; com a API
    velha (o site publica antes), a B16 fica como hoje, sem dizer "sem telefone cadastrado".
  - O app de hoje com a API nova, para o cliente sem contato: a faixa "Continue" do Explorar leva a
    `rotaDaTela(DADOS_DE_CONTATO)`, que nele é `/explorar` — fica no Explorar até o app atualizar. O APK de teste
    carrega o `dist/` (`capacitor.config.ts:3`): a PR diz para gerá-lo de novo.
  - `POST /jornada/conta` sem corpo: a API velha recusa com 400. A ordem de publicação é a mesma (o merge publica API e
    app), e a janela é a do deploy do Render; o app novo trata o 400 com o texto genérico e o "Tentar de novo".

## Matriz de estados das ações novas ou mudadas

**Toque e arrasto no carrossel (119.2):** ao abrir, página 1, relógio de 3 s; durante o arrasto, nada troca até o dedo
sair (D-16, C-A4); toque → próxima (C-A5); arrasto → próxima ou anterior (C-A5); `pointercancel` (o navegador rolou a
página) → solta sem gesto (C-A5); depois do gesto, relógio do zero e a troca anunciada (C-A6); foco de teclado segura
(como hoje); movimento reduzido não troca sozinho, mas o gesto troca (C-A6).

**Meus documentos sem negociação (119.4):**

| Momento | Fica |
|---|---|
| ao abrir | a lista da pré-aprovação, só consulta; o pedido do estado civil no topo quando falta (como hoje) — C-C3 |
| erro da leitura | igual a hoje (`estadoDaLeitura`, "Tentar de novo") |
| 404 | não vem mais da API nova (D-14); o da API velha continua voltando à Minha compra (I4) — C-C2 |
| envio | não existe no modo consulta (sem botão de envio, sem link do corretor por item) — C-C3 |
| devolvido | só a devolução em aberto aparece (a que um reenvio já fechou some, como no `primeiraLevaDoApp`); com a jornada numa tela de reenvio (`rotaDaTela(telaAtual)` em `/pre-aprovacao/documentos` ou `/identidade`), "Reenvie pela pré-aprovação." e o botão "Reenviar", que vai a essa rota; em qualquer outro estado (a devolução do correspondente depois da aprovação, a análise ainda pela metade), "Seu corretor vai combinar com você como mandar de novo.", sem botão (revisão da entrega C, P1; decidido por: orquestradora) — C-C3 |
| vazio pelo recorte | a consulta vazia diz "Nenhum documento da pré-aprovação para mostrar." (o vazio pode vir das vagas da renda, não só de não ter mandado) — C-C4 |

**Dados de contato (119.5, `POST /jornada/contato`):**

| Momento | Fica |
|---|---|
| ao abrir | a tela abre para quem não tem nome ou telefone, em qualquer estado (C-D1); vem preenchida com o que o cadastro já tem (nome sem telefone, por exemplo), e o campo que veio do cadastro fica `readOnly`, com "Para mudar, fale com a DW." (a API não o troca; D9); se o `GET /cliente` falhar, abre vazia (leitura opcional) — C-D4 |
| durante o envio | o botão em `carregando`, os campos `readOnly` (nunca `disabled`); o segundo toque não manda de novo — C-D4 |
| sucesso | relê a jornada e vai a `/`, que segue a `telaAtual` (a do estado, agora sem a regra do contato) — C-D4 |
| recusa | só a de formato (400): texto no campo; o telefone de outro lead não recusa (D-13) — C-D2, C-D4 |
| falha depois de gravar | não há (sem efeito externo); repetir com o contato já completo não grava nada (evento `{ repetida: true }`) — C-D2 |
| sessão e rede | "Sair" na tela (D-13, o encerramento de sessão de hoje do Perfil); sessão caída: o 401 do app de hoje (volta ao CPF); sem rede: o texto genérico com "Tentar de novo" |
| ida e volta | o telefone volta ao campo na máscara de hoje (`formatarWhatsapp`), a partir dos dígitos sem DDI que a API guarda — C-D4 |

**Botão da 05H (119.5, `POST /jornada/conta` sem corpo):** sucesso → `CONTA_CRIADA`, relê, Explorar (C-D3); repetido em
`CONTA_CRIADA` → 200 sem mudar (como hoje); estado fora de `CONTA_LIBERADA` → 409 de hoje; sem nome ou telefone → 409
`CONTATO_NAO_INFORMADO` (não acontece pelo app, porque a regra do contato vem antes; existe para a rota não criar conta
sem nome) — C-D3.

## Critérios

### Entrega A · 119.1 e 119.2 (app, Abertura)

- **C-A1** · `packages/app/index.html`: tem `<meta name="apple-mobile-web-app-capable" content="yes">` e
  `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`; um teste lê o arquivo e prova as
  duas. · lista §9
- **C-A2** · 01 Abertura: a logo fica abaixo do `--safe-area-inset-top` com uma folga a mais, de token (o valor do nó
  `vHulV` do pen; se o pen não tiver a folga, ela entra no pen pelo script `pen-119-a-abertura.txt` e o alvo é
  reexportado, com a deriva medida fora da caixa — lista §8). Prova: e2e com `--safe-area-inset-top: 47px` injetado
  mede o topo da logo ≥ 47 px + a folga; a régua `app-entrada` sai 0.
- **C-A3** · Android: a origem do `--safe-area-inset-top` no Capacitor 8 (arquivo em `node_modules/@capacitor/android`)
  vai à spec do plano; nada nela muda, e nenhuma tela além da Abertura muda de layout (régua `app-entrada` e
  `app-explorar` iguais à `main`).
- **C-A4** `[lógica]` · `lib/carrossel.ts`, `proximoEstado`: `INTERVALO_DO_CARROSSEL_MS = 3000`; `SEGURAR`/`SOLTAR`
  `por: 'dedo'` continua (D-16: `TEMPO` entre o down e o up não troca); `TOCAR` → `(pagina + 1) % total`;
  `ARRASTAR { para: 'proxima' | 'anterior' }` → `(pagina ± 1 + total) % total`; `TEMPO` não troca com foco ou dedo
  segurando (como hoje).
- **C-A5** `[lógica]` · `Abertura.tsx` e uma função pura `gestoDoPonteiro(inicio, fim)` em `lib/carrossel.ts`: toque
  (< 10 px em linha reta), arrasto (|dx| > 40 e |dx| > |dy|; dx < 0 = próxima) ou nada (D-7); o `pointerup` solta o
  dedo e manda o gesto; `pointercancel` só solta; a section com `touch-action: pan-y`; o `pointerdown` num pontinho não
  vira gesto da imagem. A troca por gesto é anunciada (o `aria-live` fica `polite` depois de um gesto, até a próxima
  troca sozinha).
- **C-A6** · `useCarrossel`: depois de toque, arrasto ou pontinho, a próxima troca sozinha só vem 3 s depois do gesto
  (o relógio recomeça mesmo quando a página do gesto é a de antes); com movimento reduzido nada troca sozinho, e o gesto
  troca. Prova: teste do hook com relógio falso e o e2e.
- **C-A7** · Testes e texto: `carrossel.test.ts`, `Abertura.test.tsx`, `e2e/abertura.spec.ts` (o caso "dedo segura" vira
  "toque passa" e "arrasto vai e volta"; os `runFor` em 3 s) e o comentário "troca a cada 6 s" de
  `Abertura.stories.tsx:25`.

### Entrega B · 119.6 (API, e-mails)

- **C-B1** · `shared/email/layoutDoEmail.ts` (novo): `layoutDoEmail({ titulo, paragrafos, lista?, acao?, links?, codigo?
  })` → `{ html, texto }` (`lista` para os títulos do resumo; `links: { texto, url }[]` para os dois links da cópia do
  titular). HTML de tabela, estilo inline, largura máxima 600 px, logo (D-9) com `alt="DW Imóveis"`, cores dos tokens
  (verde `#1e9e5a`, navy `#12284c`, bege `#f4f1ec`, texto `#14213a`), botão de ação (link) e rodapé "DW Imóveis · CRECI-PB
  2067-J". `texto` é o mesmo conteúdo em texto puro, com cada URL por extenso. O HTML do código de acesso tem uma
  sequência de 6 dígitos só (o `scripts/api-percurso.ts:130` lê a primeira).
- **C-B2** · `escaparHtml` único em `shared/email` (as duas cópias saem): todo texto, título, item e URL entram
  escapados, sem HTML cru vindo de quem chama; o `href` só aceita `https://` ou `http://` (outro esquema → sem botão ou
  sem o link). Prova: um nome `<b>x</b>"` e uma URL `javascript:` não saem crus em nenhum dos oito montadores; os testes
  do convite que conferem o `href` (`ConvidarUsuario.test.ts:98`, `ReenviarConvite.test.ts:135`) passam a conferir o
  `&amp;` escapado.
- **C-B3** · `EnvioDeEmail` ganha `texto` (obrigatório); o Resend manda `text`; o mock guarda. Os oito montadores passam
  ao layout: código (o código grande, fácil de copiar, sem botão), convite e reenvio ("Aceitar o convite", o nome
  escapado — corrige `ConvidarUsuario.ts:35`; o "Válido até" no fuso `America/Fortaleza`, como `RespostaAoTitular.ts:36-40`), resumo e notificação ("Abrir no DW Hub"), lembrete de visita, os cinco
  desfechos da pré-aprovação ("Abrir o app", D-8) e a resposta ao titular (os links da cópia continuam, escapados).
- **C-B4** · Textos: APROVADA e LIBERADA dizem "Abra o aplicativo da DW Imóveis para ver o resultado." (D-10); os
  assuntos não mudam (os testes que os fixam continuam verdes: `RevisaoDaPreAprovacao.test.ts:156-157,194`,
  `RecusaDaPreAprovacao.test.ts:109,123`, `Revisao.test.ts`, `Rotinas.test.ts:280`, `FollowUpDoDia.test.ts:264,315`,
  `rotinas.test.ts:102`, `email.test.ts:188`, `despacho.test.ts:154`, `EnvioDeCodigoPorEmail.test.ts:13`,
  `LembretesDeVisita.test.ts:363`).

### Entrega C · 119.4 (API + app, Meus documentos)

- **C-C1** `[lógica]` · `ListarMeusDocumentos`: D-4 e D-5. Entrada: `ListarMeusDocumentos.handle`; a regra de quais
  documentos entram numa função pura `documentosDaConsulta(documentos)` em `documento/objects/DocumentosNoApp.ts`. A
  saída ganha `consulta: boolean`; os itens da consulta saem com `enviaPeloApp: false` e `documentoId` do documento.
- **C-C2** · Sem negociação não cancelada → 200 consulta, com ou sem cancelada (D-14, mudou pelo P.O.); os testes de
  `MeusDocumentos.test.ts:90-110` provam os três casos (nunca teve → 200 consulta; só cancelada → 200 consulta; ativa ou
  entregue → 200 sem consulta); o `existeDoCliente` sai do repositório.
- **C-C3** · App, 20.1 (`compra.tsx`, `MeusDocumentos.tsx`): com `consulta === true`, a tela fica, mostra cada documento
  com a situação, sem botão de envio nem link do corretor, e com o subtítulo "Os documentos que você mandou na
  pré-aprovação."; o devolvido da consulta com "Reenvie pela pré-aprovação." e "Reenviar" → a rota da jornada, só quando ela é de reenvio (matriz, linha "devolvido") (o `acaoDoItem` de
  `lib/documentos.ts:54-58`, que hoje devolve `'CORRETOR'` para `enviaPeloApp: false`, ganha o caso da consulta); o
  pedido do estado civil continua quando falta; o 404 continua voltando (I4). Story `Consulta` com o
  nó novo do pen (script `pen-119-c-consulta.txt`) e o alvo na régua `app-compra`.
- **C-C4** · Texto: o vazio da consulta é "Nenhum documento da pré-aprovação para mostrar."; o texto que descreve o 404 muda na spec
  da task 31 (`:74-78`, `:174-175`: "Sem negociação não cancelada: 200 com a consulta da pré-aprovação"; o 404 fica só no POST) e
  nos comentários da I4 (`compra.tsx:52,217`, `navegacao.ts:95-96`).

### Entrega D · 119.5 (API + app + Hub, contato no começo)

- **C-D1** `[lógica]` · `telaNoApp(jornada, identidadeLigada, contato: { nome, telefone })`: sem nome ou sem telefone →
  `TelaId.DADOS_DE_CONTATO` (`'05K-dados-de-contato'`), antes de qualquer outra regra e em todo estado (nulo, vazio ou
  só espaços contam como ausente: o legado pode ter vazio); com os dois, a de hoje. No `CriarConta`, o estado vem antes do
  contato: `CONTA_CRIADA` repete com 200 e estado errado dá `TRANSICAO_INVALIDA`, com ou sem contato. As cinco respostas do app com `telaAtual` passam a usá-la: `ObterJornada`, `AvaliarCreditoDaJornada`,
  `CriarConta`, `EnviarParaAnalise` (as duas saídas; ele passa a carregar o cliente também no caminho repetido,
  `:76-84`) e `InformarRenda`. O app importa o `TelaId` da API (`app/src/lib/telas.ts:1,8`, `Record<TelaId, string>`):
  a mesma task põe `[DADOS_DE_CONTATO]: '/contato'` e o caso no `telas.test.ts`, para o commit compilar. Prova: tabela
  estado × (nome, telefone) no teste.
- **C-D2** · `POST /jornada/contato` (novo, `portaDoApp`, usecase `InformarContatoDaJornada` com `name =
  'contato_informado'` — o `InformarContato` da `identificacao` já existe com `informar_contato`, e a ação auditada é o
  `name`): `{ nome: z.string().trim().min(2).max(120), whatsapp: TelefoneComDdiSchema }`, em qualquer estado; na
  transação, cliente `findByIdForUpdate` e lead `findByClienteIdForUpdate` (as travas do `CriarConta`); ~~grava `cliente.informarDados` sempre~~ **mudou na revisão (D6, D8; decidido por: orquestradora): só preenche o que falta.** Com o contato completo, não grava nada; com ele parcial, grava só o campo ausente (o presente fica, mesmo que o corpo traga outro). O "sempre" da D-13 vale para o telefone que falta: vai ao cliente mesmo que outro lead tenha o número; a cópia no lead só quando nenhum outro lead o tem (D-13, nunca 409). Audita `contato_informado` com `dados: { repetida }` (`true` quando não gravou nada; no catálogo `acoes.ts`); na A12 (`site/lib/hub/leituraDaAuditoria.ts`), a gravação é "Contato completado no app" e a repetida "Dados de contato conferidos no app (nada mudou)"; devolve `{ estado, telaAtual }` pela regra do C-D1.
- **C-D3** · `POST /jornada/conta`: o corpo é tudo ou nada (`z.union([z.object({}).strict(), z.object({ nome, whatsapp
  })])`; `{ nome }` sozinho → 400). Sem corpo, em `CONTA_LIBERADA` e com o contato no cadastro → `contaCriada()`; sem o
  contato → 409 `CONTATO_NAO_INFORMADO` (mapeado na rota e no `erros.ts` do app). Com corpo, igual a hoje (o 409
  `TELEFONE_DE_OUTRO_LEAD` fica para o app no ar).
- **C-D4** · App: `lib/telas.ts` mapeia `DADOS_DE_CONTATO` → `/contato`; a rota nova mostra a tela da 05K (componente
  `CriarConta` renomeado `DadosDeContato`, título "Seus dados de contato", apoio de hoje "Confira o seu nome e o seu
  WhatsApp. O e-mail você já confirmou.", botão "Continuar", e "Sair"), preenchida pelo `GET /cliente`, e chama `POST
  /jornada/contato`; a faixa do Explorar (`lib/faixa.ts:39-41`) com `DADOS_DE_CONTATO` diz "Complete seus dados" e leva a
  `/contato`; nenhum botão que vai a `/` depois do código promete outra tela (o "Ver apartamentos" da 06 e o apoio dos
  e2e: conferir o texto); a 05H diz "Seus documentos foram aprovados. Agora é só escolher o seu apartamento.", o botão é "Ver
  apartamentos" e chama `criarConta()` sem corpo; a `RotaDaConta` perde o passo 'conta'. Pen: `aQA7X` e `Wq5C9` pelo
  script `pen-119-d-contato.txt`, régua `app-preaprovacao`.

**C-D5 entra como task própria (D5), não como critério de outra:** B16 · `ObterPreAprovacao` devolve `telefone`
(anulável) e a B16 mostra o WhatsApp do cliente com o `BotaoWhatsApp` de hoje (`components/hub/corretor/Clientes.tsx:93`),
"sem telefone cadastrado" quando nulo e nada quando a chave não vem (API velha); grupo da régua `hub-preaprovacao`
(nós `y2F4k`, `RhGrt` em `design/dw-hub.pen`, script `pen-119-d-b16.txt`, deriva medida fora da caixa).

### Entrega E · 119.3 (app, mascotes) — espera

Critérios quando a pendência e os arquivos chegarem: a tabela do cartão (ou a resposta), os três PNG novos exportados a
2× do tamanho desenhado, a 05B inteira (sai o `h-21 overflow-hidden`), os 10 arquivos antigos apagados, pen e alvos das 13
telas. Plano escrito depois de D, com a base dela.

## Entregas, frentes e ordem

| Frente | Branch | Recursos | Depende de |
|---|---|---|---|
| A | `fix/task-119-a-abertura` | app e2e base `APP_E2E_PORTA_BASE=3320`; sem banco | nada |
| B | `feat/task-119-b-emails` | schema `dw_aprova_119_b` (+ `_1`, `_2` por executor) | nada |
| C | `feat/task-119-c-meus-documentos` | schema `dw_aprova_119_c`; app e2e 3330 | nada |
| D | `feat/task-119-d-contato` | schema `dw_aprova_119_d` (+ `_1`, `_2`); app e2e 3340 | nada (empilha sobre B só se a B tocar `CriarConta.ts`: não toca) |
| E | `feat/task-119-e-mascotes` | app e2e 3350 | D (05H e 05K), a pendência e os PNG |

- Todas partem de `docs/task-119-spec` (esta spec e os planos), que parte de `f5c5b307`.
- **`design/dw-aprova-e-hub.pen`** (binário) é tocado por A, C, D e E. Cada frente guarda o script em
  `<pasta do método>/projetos/dw-aprova/ferramentas/pen/pen-119-<frente>-*.txt`; a ordem de merge é A → C → D → E, e a
  que entra depois de outra faz merge da `main` e **reaplica o seu script** sobre o `.pen` da `main`, reexporta os seus
  alvos e roda a régua. Cada PR escreve isso.
- Arquivo quente B × D: nenhum (o texto da aprovação ficou em B, D-10). C × D: `montadas.test.tsx` (casos diferentes; o
  merge é de texto).

## Checklist aplicada (lista de revisão → critério)

| Seção da lista | Item | Critério |
|---|---|---|
| §1 Transação | travas `FOR UPDATE` no mesmo caminho (cliente → lead) | C-D2 |
| §1 | e-mail depois do commit (os montadores não mudam quando enviam) | C-B3 |
| §2 A mesma regra em dois lugares | front tão estrito quanto o Zod (nome 2–120, WhatsApp 10–11 dígitos sem DDI) | C-D4 |
| §2 | agrupar por tipo o que tem vagas | D-5, C-C1 |
| §3 Estado assíncrono | campo editável com o envio em voo (`readOnly`) | C-D4 |
| §4 Instrução que o usuário não segue | passo obrigatório com recusa sem saída | D-13, C-D2, C-D4 |
| §4 | campo novo na resposta com o site à frente da API | C-D5, Contratos |
| §4 | estado vazio que muda de sentido | C-C4 |
| §6 Acessibilidade | pausa pelo `:focus-visible`, não pelo foco do toque | C-A5 (como hoje) |
| §7 Auditoria | campo e ação novos no catálogo (`DADOS_POR_ACAO.strict()`), nome da ação = `Handler.name` | C-D2 |
| §8 Régua | alvo reexportado com a deriva medida fora da caixa | C-A2, C-C3, C-D4, C-D5 |
| §9 Celular | meta e safe area provados em teste, aparelho com o humano | C-A1, C-A2 |
| §10 Teste que não prova | arrasto provado com toque emulado, nunca com o mouse | C-A7 |
| §11 | e2e que fixa o fluxo mudado (apoio dos e2e da pré-aprovação e identidade) | D5 do plano |

## O que espera o humano

- **Gabriel:** a pendência `119-mascotes-tabela` e os três PNG (119.3); o iPhone real pelo ícone (119.1, D-6), depois do
  merge da A (se a barra não mudar, remover e pôr o ícone de novo: o iOS pode ler a meta só ao adicionar); conferir se o `HUB_URL` está lá (`docs/ambientes-supabase.md:258` diz que falta; sem ele os links do
  convite e do Hub já apontam para `localhost` hoje); a caixa de teste no Gmail e no Outlook (119.6), com o Resend de
  produção; gerar o APK de teste de novo depois da D; o merge de cada PR.
