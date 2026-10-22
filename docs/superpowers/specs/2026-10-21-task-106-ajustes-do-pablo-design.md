# Task 106 · Ajustes do Pablo de 21/10 (app, Hub e site)

Supertask [106 no ClickUp](https://app.clickup.com/t/86e3uew8p), subtasks 106.1 a 106.13. **O O QUÊ é a descrição do
ClickUp** (pedidos do Pablo e decisões do Gabriel de 21/10) e não é reescrito aqui: esta spec acrescenta o ONDE
(inventário, impacto cruzado), os critérios com sítio, a matriz de estados de cada ação, as decisões que a tarefa deixou
abertas e a divisão em entregas. Base: `main` em `ff80448e` (#316); o ClickUp diz `0796410d` (#317), e a #316 que entrou
depois não toca nenhum arquivo desta tarefa (conferido com `git diff 0796410d ff80448e`).

## As cinco linhas

1. **Papéis:** cliente (app: 106.1, 106.2, 106.3, 106.11); corretor (106.4, 106.9, 106.13, 106.5); correspondente
   (106.5, 106.9, 106.13); Gerente (106.9, 106.13); FINANCEIRO (106.9, 106.13); quem aceita convite (106.8); visitante da
   landing (106.6).
2. **Telas:** app 05E `tNssP` e todas as telas com `Botao` primário (grupos `app-*` em `packages/app/fidelity.config.json`),
   05B `t72xN7`, 20.1 `t31Doc`/`oIOwy`; Hub B16 (ficha do cliente), B10 (imóveis em modo de escolha), B07, convite 04
   `NtoS4` (grupo `acesso`), "05 · Acesso sem permissão" `GHKRH` (grupo `acesso`, base da tela nova), navbar e gaveta;
   landing Fecho (L01.9, L02.9, L03.6 ×2, L05.4 ×2, grupo `landing`).
3. **Módulos e máquinas:** `shared/http/middlewares/Authentication.ts`, `shared/types/Handler.ts`, `shared/http/Router.ts`
   (106.9); `cliente` (`DeclararEstadoCivil`, `EstadoCivil`), `jornada` (`ObterJornada`, `EnviarParaAnalise`), `documento`
   (`Exigencias`, `AcessoAoDocumento`), `lead` (`DelegarTriagem`, `TriarLead`) — **nenhuma transição nova** em
   `Jornada.ts`, `Lead.ts` ou `Negociacao.ts`.
4. **Fora do lugar óbvio:** auditoria (`declarar_estado_civil` com autor cliente, lido pela A12 `leituraDaAuditoria`);
   a tabela `acesso_negado` (só de acréscimo, sem leitor) para a conta desativada; o helper `exigirContaOuApp` do estoque,
   que recusa no `handle` de três usecases `publico`; os `fetch` crus de `/equipe/me` e o `buscarArquivo` no site; os
   comentários e o e2e que hoje descrevem a conta desativada como 401; os e2e que fixam o
   convite e o "Sair"; os alvos da régua do app (todos os botões) e da landing (Fecho); o `PODE_INDEXAR` que cita o CRECI
   de exemplo; configuração do Supabase (106.12) e região do Render (106.10), que não são código. **Nenhuma migration**
   nas entregas desta onda (a 106.5 pode precisar; ver a seção dela). Nenhuma flag nova.
5. **Repos e contratos:** um repo só. Contratos API ↔ site/app que mudam: `403 CONTA_DESATIVADA` (106.9, o site o lê
   pelo código do erro); `GET /jornada` ganha `estadoCivil` e a rota nova `PUT /cliente/estado-civil` (106.3, o app lê
   `'estadoCivil' in jornada` como sinal de presença); a leitura da B16 (`DetalheDoCliente`) ganha `interesseVivoUnico`
   (106.4, o site lê `'interesseVivoUnico' in`). Os dois lados vão na mesma PR em cada caso.

## O que a tarefa diz e o código não confirma

- **106.3** cita a recusa `ESTADO_CIVIL_NAO_DECLARADO` no envio ao banco. Ela está só na spec da task 105
  (`2026-10-19-task-105-levas-e-aprovacao-dos-documentos-design.md:51,77,113,150`), não no código. A 106.3 não depende
  dela: o que a move é o `certidaoDo` de `documento/objects/Exigencias.ts:30-35`, que existe.
- **106.4**: a B05 já leva o interesse (`InteressesConectada.tsx:234-236`, `destinoDaNovaNegociacao(alvo.clienteId,
  alvo.id)`), e a B07 já marca sozinha o primeiro interesse disponível quando a URL não traz nenhum
  (`novaNegociacao.ts:80-88`, `unidadeMarcada`; teste `novaNegociacao.test.ts:96`). O texto literal (a ficha passa o id
  no ramo `UNIDADE_ESCOLHIDA`) não muda nada visível com um interesse só. Ver a decisão D-1.
- **106.5**: o `POST /jornada/analise` (`EnviarParaAnalise.ts`) não chama triagem, correspondente nem notificação, e o
  correspondente **não lê** documento sem negociação atribuída (`AcessoAoDocumento.ts`, `doCorrespondente`). Ver a seção
  da 106.5.
- **106.12**: o `redirectTo` do build de produção está certo. Baixado de `https://www.dwimoveisjp.com.br/dwhub/recuperar-senha`
  em 21/10: `resetPasswordForEmail(e,{redirectTo:"https://www.dwimoveisjp.com.br/dwhub/recuperar-senha"})`. A causa não
  está no código do site (ver a seção da 106.12).

## Decisões

| # | Decisão | Decidido por |
|---|---|---|
| D-1 | **106.4:** a mudança é o caminho **antes da escolha**. O "Iniciar negociação" da B16 com a etapa `SEM_NEGOCIACAO`, `INTERESSE_RECEBIDO` ou `VISITA_AGENDADA` (`ANTES_DA_ESCOLHA`, `negociacaoDoCliente.ts:5-9`) leva hoje a `/dwhub/imoveis?cliente=X&abrir=1` (`:29`), e a B10 lista todos os empreendimentos sem nada preparado: o link de cada cartão só liga depois de escolher a preferência de andar (`Imoveis.tsx:123`), e o clique é a própria escrita (`POST /negociacoes/direta`, `ImoveisConectada.tsx:113-129`). **Quem decide "um só interesse vivo" é a API** (regra na API): a leitura da B16 (`DetalheDoCliente`) ganha `interesseVivoUnico: { id, empreendimentoId, preferenciaAndar } \| null`, não nulo só quando o cliente tem exatamente um interesse fora dos terminais da API e com `empreendimentoId` (o legado sem empreendimento não conta). Com ele, o destino leva `&empreendimento=<id>`, e a B10 em modo de escolha abre com esse cartão **primeiro** e com a preferência de andar já preenchida pela do interesse; a escrita só sai no clique, como hoje. Com zero ou dois ou mais, nada muda. O ramo `UNIDADE_ESCOLHIDA` passa também o `interesseId` (ao pé da letra do ClickUp; sem efeito visível hoje). A task de tela **confirma primeiro no `bun run dev` ou na story** que a B07 já marca o único interesse e que a B10 não prepara nada; se o que se vê for outro, ela para e a decisão volta à escada. **Revista em 22/10 pelo P.O.** (Gabriel, pelo link: "a negociação nasce direto, sem passar pela lista"; o cliente que tem um interesse só já quer aquele): com o interesse único **com andar**, o "Iniciar negociação" faz o `POST /negociacoes/direta` e leva à B08; **sem andar**, a B10 preparada acima fica como caminho (a direta exige o andar). | advisor; revista: P.O. (o quê), orquestradora com o advisor (o como e o caminho sem andar, `CONTESTÁVEL PELO P.O.`) |
| D-2 | **106.9:** sem o e-mail do Gerente na tela. Nenhuma leitura serve o e-mail de outra pessoa a quem não é Gerente (`MeuPerfil.ts:55` devolve só o próprio), e o desativado não passa de nenhuma rota; criar uma leitura aberta a contas desativadas para isso é uma porta nova. O texto fica o do ClickUp. | advisor · `CONTESTÁVEL PELO P.O.` |
| D-3 | **106.9, desenho na API:** o middleware continua deixando o inativo **anônimo** para rota `publico` (a lista de revisão §1, "Leitura que vira `publico`" (c), conta com isso), e marca no contexto que a conta existe e está desativada (id e papel). O `Handler.autorizar`, numa rota que não é `publico` nem `sistema`, sem `usuario` e com a marca, lança `CONTA_DESATIVADA` (403, novo em `AuthErrors` e em `ERROS_DE_ACESSO`), em vez do `NAO_AUTENTICADO`. O helper `exigirContaOuApp` do estoque (`estoque/usecases/index.ts:98`), que recusa dentro do `handle` de três usecases `publico` que o Hub chama (`ListarEmpreendimentos`, `ObterEmpreendimento`, `ListarUnidades`), lança o mesmo `CONTA_DESATIVADA` com a marca. Perfil inexistente segue 401. O `Router` grava a recusa na tabela `acesso_negado` (`schema/acessoNegado.ts`, só de acréscimo, sem leitor hoje) pelo `registrarAcessoNegado`, com o id e o papel da marca; a linha **não** distingue a conta desativada do papel recusado (a tabela não tem motivo, e dar um pede migration sem leitor que a use). | advisor |
| D-10 | **106.3, quando o cliente pode declarar:** a rota do app aceita com o `estadoCivil` ainda nulo (o caso da 20.1, em qualquer etapa) ou, já declarado, só com a jornada nos estados que ainda aceitam a renda (`IDENTIDADE_CONFIRMADA`, `TIPO_RENDA_ESCOLHIDO`, `DOCUMENTOS_PENDENTES`, os de `InformarRenda.ts:24-28`) **e sem negociação viva do cliente** (emenda da revisão de 21/10: para o cliente de origem Hub a negociação corre junto com a jornada do app em qualquer etapa, e a etapa sozinha deixava o cliente trocar o estado civil com a certidão já aprovada). Fora disso, 409 `ESTADO_CIVIL_JA_DECLARADO`, conferido depois da trava do cliente: com o processo andando, quem troca é o corretor pela B09. Na corrida com o corretor declarando ao mesmo tempo, a trava do cliente serializa e a regra vale sobre o que a segunda leitura vê. O texto do 409 no app é "O seu estado civil já foi registrado. Se precisar mudar, fale com a DW." (o cliente do app pode não ter corretor). | advisor (emenda: orquestradora) · `CONTESTÁVEL PELO P.O.` |
| D-11 | **106.3, a 05B não tem "Continuar":** tocar numa opção de renda já escolhe (`TipoDeRenda.tsx:30-31`). O estado civil entra no topo da 05B como escolha própria; as opções de renda ficam `aria-disabled` (com o texto "Escolha antes o seu estado civil") até ele estar escolhido ou já declarado; o toque na renda manda o `PUT` e depois a renda. O pen da 05B muda junto (C-D9). | advisor · `CONTESTÁVEL PELO P.O.` |
| D-16 | **106.2, onde fica a rolagem no desktop** (revisão de 21/10): no desktop a rolagem fica nos contêineres internos, como no celular (cabeçalho e barra de baixo fixos); a roda do mouse com o ponteiro fora da coluna é repassada ao contêiner que rola. Motivo: levar a rolagem para o documento (`0069d8b4`, `c4159abb`) abriu, rodada após rodada, foco escondido atrás da barra, a lista pulando a cada tecla e a cada Tab, a lista sem espaço numa janela baixa e a barra de altura fixa contra a área de gestos. | advisor · `CONTESTÁVEL PELO P.O.` |
| D-12 | **106.2, o gatilho e o fator:** `@media (min-width: 768px) and (pointer: fine)` — o computador com mouse ou trackpad; ficam de fora o celular deitado e o tablet (ponteiro grosso), inclusive no app nativo. Conteúdo em escala **1,25** e coluna centralizada de **488 px** de largura máxima (390 × 1,25). Revisão de 21/10: o gatilho era `and (min-height: 600px)`, e no app nativo (Capacitor) o teclado encolhe a altura do WebView, a regra desligava a cada foco de campo e a tela pulava entre a coluna e a largura cheia; o tipo de ponteiro não muda com o teclado. | advisor (revisão: orquestradora) · `CONTESTÁVEL PELO P.O.` |
| D-14 | **106.9, a sessão não sobrevive ao aviso** (revisão de 21/10): quando o aviso confirma o 403 `CONTA_DESATIVADA` pela própria leitura, ele guarda o e-mail da sessão para mostrar e encerra a sessão **local** (`signOut({ scope: 'local' })`). Sem isso, a sessão seguia viva no navegador e, numa reativação dias depois, quem abrisse o Hub naquele computador entrava como a pessoa sem senha nem segundo fator. Depois da reativação, a pessoa entra de novo pelo login, que leva o `?destino=` (C-C12). | orquestradora (revisão) · `CONTESTÁVEL PELO P.O.` |
| D-15 | **106.9, a conta antes do segundo fator** (revisão de 21/10): logo depois do `signInWithPassword`, o login lê `/equipe/me` (a API responde `CONTA_DESATIVADA` em aal1 também, C-C6); com esse código, vai direto ao aviso, sem cadastrar nem pedir o TOTP. Mostrar o aviso a quem tem só a senha conta o estado da conta, mas obrigar a cadastrar um fator numa conta desativada é pior. Qualquer outro resultado dessa leitura segue o rumo de hoje. | orquestradora (revisão) · `CONTESTÁVEL PELO P.O.` |
| D-17 | **106.9, o "Sair" do aviso leva o destino** (3ª revisão, 22/10): o "Sair" encerra a sessão local e vai ao login com o `?destino=` que o aviso recebeu, em qualquer estado do aviso. O aviso é tela de entrada: o guard o monta também sobre a sessão que outra pessoa deixou no navegador, e o destino é de quem está no teclado (lista §4, #279); ele é validado (`destinoDepoisDoLogin`) e lido com a sessão de quem entra. Revoga a parte da 2ª revisão que tirava o destino para não deixar na URL o caminho da dona da conta: fica só o caminho, sem dado, como no 401 (`loginComSessaoEncerrada`). | orquestradora (revisão) |
| D-13 | **106.9, de quem é a conta:** a tela do aviso mostra o e-mail **da própria sessão** (lido da sessão do Supabase no navegador, sem a API), para quem está num computador compartilhado saber qual conta é (§4, #279). A D-2 só exclui o e-mail do Gerente. | advisor |
| D-18 | **106.3, leitura que falha com dado na tela, no app:** a releitura que falha não derruba a tela (o "Tentar de novo" do boundary não a reergue), mas também não deixa o dado velho em silêncio: um aviso "Não foi possível ver a situação de agora." com o botão "Tentar de novo" (que relê) sai do estado da leitura e some quando ela volta. Onde a pessoa envia a partir desse dado (vagas da 05C/05D, envios da 05E, linhas da 20.1), a trava vem do estado da leitura de que o envio depende (`lib/estadoDaLeitura.ts`): com a releitura no ar, os envios e o "Continuar" ficam travados **sem aviso** e sem mudar a tela (para não piscar a cada abertura); com a releitura falhada, ou pausada por falta de rede, aparece o aviso e eles ficam travados e marcados como indisponíveis, até a releitura dar certo. No app o texto não manda "atualizar a página": no Android (WebView do Capacitor) não há como. O Hub segue com o texto de antes (emendas das revisões de 22/10; a releitura pausada, decidida pelo consultor). Fica de fora, como ressalva: uma releitura que nunca responde deixa a trava muda até a conexão cair, porque nenhuma leitura do cliente da API do app tem prazo (anterior a esta task; backlog). | orquestradora, com o advisor; releitura pausada: consultor · `CONTESTÁVEL PELO P.O.` |
| D-4 | **106.3:** o estado civil entra como campo **na própria 05B** (`TipoDeRenda.tsx`), sem `TelaId` nem `EstadoJornada` novos: uma tela própria seria mudança de máquina de estados para uma pergunta de um campo. O app manda primeiro `PUT /cliente/estado-civil` e, só se ele der certo, o `POST /jornada/renda` de hoje (os dois são idempotentes). O `GET /jornada` ganha `estadoCivil: EstadoCivil \| null`; o campo na 05B e o pedido na 20.1 só aparecem quando a chave existe na resposta (a API de antes não tem a rota nova). O cliente pode trocar o que declarou enquanto a 05B estiver ao alcance; o corretor continua declarando e trocando pela B09. | advisor · `CONTESTÁVEL PELO P.O.` |
| D-5 | **106.11:** só o botão (`.bg-cta`, `estilos.css:87-89`). A barra de progresso (`.bg-progresso`, `:125-127`) fica com o degradê: o pedido fala de botões. A cor é o token `green-dark` do `@theme` do app (#157a45, o mesmo `--green-dark` do `dwhub-botao` primário, `catalogo.css:605-607`), nunca o hex solto. | advisor · `CONTESTÁVEL PELO P.O.` |
| D-6 | **106.2:** o mecanismo (escala do conteúdo por `font-size` base, `zoom` ou outro) é do implementador; o gatilho, o fator e a largura são os da D-12, e os critérios são fixos (C-B6 a C-B8). Toda regra nova fica dentro da media query da D-12 (o avesso da §9: regra solta muda a captura de 390). | advisor |
| D-7 | **106.12:** não é código nesta onda. A entrega é o diagnóstico com a lista do que conferir no painel do Supabase e o roteiro de reprodução (comentário na subtask), e a correção de um comentário de código que diz "30 minutos" contra a tela e o `config.toml` que dizem 1 hora (`lib/auth/recuperacao-senha.ts:17`). O "mínimo de 10" da tela contra `minimum_password_length = 6` do `config.toml` local não é defeito (o front é mais exigente). | advisor |
| D-8 | **106.10:** a medição é uma task da frente A (curl de fora, frio e quente, três vezes), com os números no diário e no comentário da subtask. A região do Render é decisão do Gabriel. Os candidatos de código (pool com `max` e prazos, `React.lazy` nas rotas do app, `next/image` nos cards) esperam os números. | advisor |
| D-9 | **106.5:** o modelo da proposta (triagem delegada, task 62) fica como hipótese, `CONTESTÁVEL PELO P.O.`, e a pergunta do ClickUp ("adiantar" é a triagem ou a análise de crédito completa?) vai como comentário na subtask. O plano sai quando a frente D (106.3) entrar, que é a que mexe na mesma jornada. | advisor |

## Inventário (o ONDE)

Cada linha veio de um `ts-explorador` sobre `ff80448e`, com o padrão de busca que ele registrou. O grafo falhou em dois
despachos (`rm: Permission denied` em `dw-aprova-ferramentas/grafos/` e um prazo de 120 s); só a 106.9 teve o grafo
(`criarAutenticacao`, profundidade 1). **Os demais consumidores não foram conferidos por grafo**, só por `grep`.

### Site: 106.6, 106.8, 106.13, 106.4

- **CRECI:** `packages/site/lib/conteudo.ts:28` (comentário DEMO), `:29` `CREDENCIAIS`, `:31` `CRECI-PB 0000-J`; único
  consumidor `components/landing/Fecho.tsx:3,18`; teste `components/landing/Fecho.test.tsx:3,30` (lê `c.termo`, não fixa
  o número); comentário do `PODE_INDEXAR` em `lib/site.ts:7` ("Enquanto a página roda com CRECI de exemplo…");
  `docs/pendencias-dw-landing.md:4-5,25` (§1 "Registro do CRECI"). Régua: Fecho em L01.9, L02.9, L03.6 (1440 e 390) e
  L05.4 (1440 e 390), grupo `landing` (`fidelity.config.json:425,453,473,493,529,541`). Os CRECIs de corretor em
  `lib/corretores.ts:38,53` ficam (outra coisa).
- **Convite:** `app/dwhub/convite/[token]/page.tsx:98-99` (estados), `:121-124` (validação com `mesmoEmail`), `:211-243`
  (os dois campos, só com `email` na URL); `mesmoEmail.ts:2` e `mesmoEmail.test.ts`; `aceitar-convite.ts:73-76` (o
  corpo não leva e-mail); API `equipe/usecases/AceitarConvite.ts:29-40` (sem e-mail na entrada), `:99-100,117,125,146`
  (usa `convite.email`). e2e `e2e/api-real/desvios.spec.ts:315-316` preenche os dois rótulos. Nó `NtoS4`.
- **Sair:** `components/hub/Navbar.tsx:165-166,235-236` (gaveta por `navbarEmGaveta`, `data-gaveta`), `:283-308`
  (`MenuDePerfil` dentro de `.dwhub-navbar-acoes`, o mesmo bloco na gaveta); `components/hub/MenuDePerfil.tsx:126-130`
  (`aoSair` → `sair()`), `:163-171` (o item "Sair"/"Saindo…"); `lib/auth/sair.ts:21` (`location.replace`). e2e
  `e2e/sair.spec.ts:72,80-150` (desktop, ordem dos itens), `e2e/storybook/celular.spec.ts:178-198` (390 px, "Sair" à
  vista na gaveta), `e2e/navbar-a-1024.spec.ts`. O "Sair" do `EstadoDaTela.tsx:113-126` e o da ativação do 2FA são
  outros e ficam.
- **Iniciar negociação:** `lib/hub/negociacaoDoCliente.ts:18-31` (`destinoDeAbrirNegociacao`); `components/hub/gerente/
  conectadas/ClienteConectada.tsx:239,496` (a B16, que serve corretor e Gerente; o controle só aparece com `doCorretor`);
  `lib/hub/novaNegociacao.ts:71-74` (`destinoDaNovaNegociacao(clienteId, interesseId?)`), `:80-88` (`unidadeMarcada`);
  `components/hub/corretor/conectadas/NovaNegociacaoConectada.tsx:96`; `app/dwhub/(protegido)/imoveis/page.tsx:13`
  (`abrir`); `components/hub/corretor/conectadas/ImoveisConectada.tsx:39-57,113-165` (modo de escolha,
  `abrirNegociacao(empreendimentoId)` → `POST /negociacoes/direta`); `lib/hub/negociacaoPeloEstoque.ts:45-46` (outra
  `destinoDaNovaNegociacao`, da B10 pela navbar: fica). API `interesse/usecases/ListarInteresses.ts:15-28`,
  `interesse/enums/EstadoInteresse.ts:1-27` (terminais `CONVERTIDO`, `NAO_SELECIONADO`). A leitura da B16:
  `hub/usecases/DetalheDoCliente.ts` (onde entra o `interesseVivoUnico` da task A0); a aba de interesses
  `hub/usecases/InteressesDoCliente.ts:12-27` não traz `empreendimentoId`, e a `contagem.interesses` conta também os
  terminais (`DrizzleLeiturasDoHub.ts:459`): nenhuma das duas serve ao site. `estoque/enums/PreferenciaAndar.ts`;
  `components/hub/corretor/Imoveis.tsx:123` (o link do cartão liga pela preferência). Testes
  `negociacaoDoCliente.test.ts:24,31`, `novaNegociacao.test.ts:83-96`, `filaDeInteresses.test.ts:58`,
  `gerente/Cliente.test.tsx:72`; e2e `navegacao-sem-recarga.spec.ts:141-142` (fixa a URL `abrir=1$` com regex de fim),
  `b07-*.spec.ts`, `percurso-*.spec.ts`, `api-real/desvios.spec.ts:103-107`, `unidade-tomada.spec.ts`.

### App: 106.11, 106.1, 106.2

- **Botão:** `packages/app/src/estilos.css:87-89` (`.bg-cta`, degradê 197°), `:125-127` (`.bg-progresso`, fica);
  `src/ui/Botao.tsx:7` (`primario: 'bg-cta text-surface'`, o padrão), importado por 26 arquivos de `src`; tokens do app no
  `@theme` (`--color-green` #1e9e5a, `--color-green-dark` #157a45). Régua do app: `packages/app/fidelity.config.json`, pen
  `design/dw-aprova-e-hub.pen`, alvos `design/telas-app/` (51 PNGs), 48 ids em cinco grupos; 30 stories com
  `parameters.fidelity`.
- **Comprovante:** `src/telas/Comprovante.tsx:23-68` (`OpcaoGrande` "Enviar foto" `:43`, "Enviar arquivo" `:50`,
  `CartaoDeDocumento … situacao="Enviar" tom="falta"` `:61`); `src/ui/CartaoDeDocumento.tsx:26` (sem `aoTocar` vira
  `div`, mas a seta e o selo parecem de botão); outros consumidores do cartão: `DocumentoDevolvido.tsx:58`,
  `DocumentosDaRenda.tsx:68`, `ResumoDosDocumentos.tsx:47` (ficam); story `Comprovante.stories.tsx` (`Padrao` com
  `tNssP`, `Enviando`, `ComErro`); rota `src/rotas/preaprovacao.tsx:21,178`.
- **Desktop:** `index.html:5` (viewport), `src/main.tsx:38-47` (sem contêiner), `src/estilos.css:64-77` (`html, body,
  #raiz`, sem `font-size`), `src/ui/Tela.tsx:22` (`main` sem largura máxima). Nenhuma media query no app. Quadro das
  stories 390 × 844 (`.storybook/preview.tsx:11`); a régua mede no tamanho do alvo (`scripts/fidelity/run.ts:31`).

### 106.9 conta desativada

- API: `shared/http/middlewares/Authentication.ts:60-90` (`criarAutenticacao`; `:72` `if (!perfil?.ativo) return null`,
  perfil inexistente e inativo no mesmo `null`; `:73` aal2; `:78-81` erro que não é de autenticação vira 500);
  `shared/http/App.ts:28-29` (`app.use('*', authentication)` e depois `identidadeDeCliente`); `shared/types/Handler.ts:154-168`
  (`autorizar`); `shared/http/Router.ts:60-63` (`ERROS_DE_ACESSO`), `:178` (`registrarAcessoNegado`);
  `shared/auth/AuthErrors.ts:1`; `shared/utils/HttpError.ts` (`toHttpResponse`); `shared/types/ExecutionContext.ts:28`,
  `HonoEnv.ts:7`. `GET /equipe/me` (`equipe/handlers/internal.ts:64`, `MeuPerfil.ts`) é a leitura de "quem está
  logado". Desativar e reativar: `PATCH /equipe/:id/ativo` (`DesativarUsuario.ts`, `internal.ts:67`). Grafo de
  `criarAutenticacao`: `Estoque.http.test.ts:8`, `regra/handlers/rotas.test.ts:10`, `Router.aal2.test.ts:11`,
  `Authentication.test.ts:8,28`, `IdentidadeDeCliente.test.ts:7,31`; produção pelo `App.ts:6,28` (o grafo não liga). O
  teste que vira: `Authentication.test.ts:91-98` ("segue anônimo quando o acesso foi desativado"). App do cliente não é
  afetado: o token de cliente não passa pelo `verifyToken` (`Authentication.ts:53-54`, `IdentidadeDeCliente.ts:33-55`).
- Site: `lib/hub/api.ts:94-99` (`tokenDaSessao`), `:120-137` (`encerraASessao` só no 401 → `sairPorSessaoPerdida`);
  `lib/hub/falhas.ts:14-15,22,52-53,62-64` (403 vira "sem permissão" na tela, sem redirecionar);
  `app/dwhub/(protegido)/layout.tsx` (`rumoDoHub`, `useLeituraDoPerfil` `:84`, nova tentativa no erro do perfil);
  `app/dwhub/(protegido)/PortaProvisoria.tsx:61-64` e `app/dwhub/sem-permissao/page.tsx:81-84` (`fetch` cru de
  `/equipe/me`, fora do `chamarApi`); `components/hub/gerente/conectadas/ExigePapel.tsx:35`; `lib/auth/sair.ts:57-62`
  (`avisoDoLogin`, já diz "o seu acesso pode ter sido desativado"); login `app/dwhub/login/page.tsx:86`. Sem
  `middleware.ts`/`proxy.ts`. Nó `GHKRH` ("05 · Acesso sem permissão", grupo `acesso`).

### 106.3 estado civil

- API: `cliente/usecases/DeclararEstadoCivil.ts` (`papeis = [CORRETOR]` `:40`, `findByIdForUpdate`, auditoria
  `registra` com `{ de, para }` `:52-58`, `CLIENTE_NAO_ENCONTRADO`); `cliente/handlers/internal.ts:35` (rota do Hub);
  `cliente/enums/EstadoCivil.ts:5-11`; `Cliente.ts:154` (`declararEstadoCivil`); coluna e enum já existem
  (`schema/cliente.ts:35,68`, migration 0046). Rotas do app: `cliente/handlers/external.ts:9` (`GET /cliente`),
  `jornada/handlers/external.ts:13,21,28,34,40` (modelo: `POST /jornada/renda` com `portaDoApp`,
  `jornada/usecases/InformarRenda.ts`); `shared/http/middlewares/PortaDoApp.ts` (`APP_DO_CLIENTE_ABERTO`, fechado → 404);
  `IdentidadeDeCliente.ts:42` (`ctx.clienteId`). `ObterJornada.ts:27-45` (saída, sem estado civil), `:66` (onde o
  cliente já é lido). Exigências: `documento/objects/Exigencias.ts:30-35,52-59,149-155`; leitores do estado civil:
  `ObterCliente.ts:23,61`, `DetalheDoCliente.ts:29`, `ListarDocumentosDoCliente.ts:179,311,367`,
  `ListarMeusDocumentos.ts:67`, `IniciarEnvioDaLeva.ts:80`, `SinalizarDocumentacaoAnexada.ts:112`.
- App: 05B `src/telas/TipoDeRenda.tsx:30` (`t72xN7`), story `TipoDeRenda.stories.tsx`; rota `src/rotas/preaprovacao.tsx:71-72,82`
  (`api.informarRenda`), `:236`; `src/api/rotasDaApi.ts:45` (`obterJornada`), `:80` (`informarRenda`); `src/api/tipos.ts`
  (`Jornada`); 20.1 `src/telas/MeusDocumentos.tsx` (`t31Doc`, `oIOwy`), rota `src/rotas/compra.tsx:121`; árvore
  `src/rotas/arvore.tsx:64,172,188`.
- Hub (sem mudança de código): B09 lê `leitura.dados.estadoCivil` (`DocumentosConectada.tsx:482`), via
  `ListarDocumentosDoCliente`; `lib/hub/estadoCivil.ts` (rótulos).
- Auditoria: o evento `declarar_estado_civil` passa a ter autor cliente; a A12 lê pelo `leituraDaAuditoria`.

### 106.5 correspondente (para a spec da frente E)

- `jornada/usecases/EnviarParaAnalise.ts` (uma transação: trava o cliente, depois a jornada; grava só a jornada e o evento
  `enviar_para_analise`); nenhuma regra de notificação para ele nem para `delegar_triagem` (`shared/notificacao/regras.ts`).
- `lead/usecases/DelegarTriagem.ts` (só Gerente; `exigirNaFilaDoGerente` `:66`), `TriarLead.ts` (Gerente e
  correspondente delegado; `:78`), `lead/objects/filaDoGerente.ts:23`; colunas `lead.triagem*`
  (`schema/lead.ts:72-81`). `equipe/usecases/EscolherCorrespondente.ts` (menor carga, `FOR SHARE`, `segueNaFila`);
  `conducao/usecases/SinalizarDocumentacaoAnexada.ts:53`.
- O cliente do app nasce com lead: `identificacao/usecases/VerificarCodigo.ts:199-200` (`leads.insertOrFind`).
- C01: `GET /hub/correspondente/triagens` (`hub/handlers/internal.ts:73`, `TriagensDoCorrespondente.ts:39`, régua da
  fila do Gerente). Acesso a documento: `documento/objects/AcessoAoDocumento.ts` (`doCorrespondente`: só com
  negociação atribuída a ele). Conferência do corretor: `jornada/handlers/internal.ts:13-32`,
  `DrizzleLeiturasDaPreAprovacao.ts:22-40`, tela `pre-aprovacoes/page.tsx`.

### 106.12 recuperar senha

- `app/dwhub/recuperar-senha/page.tsx:52-65` (`onAuthStateChange`: `PASSWORD_RECOVERY` → nova senha), `:141`, `:208`,
  `:268`; `lib/auth/recuperacao-senha.ts:17` (comentário "30 minutos"), `:20-28` (`resetPasswordForEmail` com
  `redirectTo: ${URL_SITE}/dwhub/recuperar-senha`), `:39-53` (`updateUser`); `lib/site.ts:2` (`URL_SITE` de
  `NEXT_PUBLIC_SITE_URL`); `lib/auth/cliente.ts:30` (`createClient` sem opções). e2e `e2e/recuperar-senha.spec.ts` não
  cobre a etapa da nova senha. `supabase/config.toml` (local): `site_url`, `additional_redirect_urls`, `otp_expiry = 3600`,
  SMTP comentado. A tela diz "O link chega no e-mail corporativo" (`page.tsx:74`).

### 106.10 lentidão

- `GET /vitrine/empreendimentos`: `estoque/handlers/external.ts:28` (`public, max-age=60`), `estoque/usecases/index.ts:403-441`
  (duas consultas em sequência, sem N+1, sem chamada ao storage por item). `render.yaml:11-15` (`region: virginia`,
  `plan: starter`); Supabase em `sa-east-1` (`docs/ambientes-supabase.md:11,22`), session pooler
  (`:133-137`); `shared/db/drizzle/client.ts:9` (`new Pool` sem `max` nem prazos). App sem `React.lazy`
  (`src/rotas/arvore.tsx:1-30`); site sem `dynamic()`. Landing busca a vitrine no servidor com `revalidate: 300` e
  `AbortSignal.timeout(2500)` (`lib/vitrine.ts:17,89-92`).

## Critérios (checklist aplicada) e matriz

Cada critério aponta para a lista de revisão (`.claude/skills/revisar-pr/SKILL.md`, §n) quando vem dela.

### Frente A · site (106.6, 106.8, 106.13, 106.4; 106.10 e 106.12 sem código de produto)

- **C-A1** · `lib/conteudo.ts:31`: o termo é `CRECI-PB 2067-J`; o comentário DEMO de `:28` sai. Teste que fixa o número
  literal no `Fecho.test.tsx` (o de hoje lê `c.termo` e passaria com qualquer número — §10, "Título promete mais").
- **C-A2** · `lib/site.ts:7`: o comentário do `PODE_INDEXAR` deixa de citar o CRECI de exemplo (os empreendimentos e
  depoimentos de demonstração continuam; a indexação **não** liga nesta task). `docs/pendencias-dw-landing.md` §1 vira
  resolvido com a data e a fonte (Gabriel, 21/10).
- **C-A3** · Régua `landing`, os seis alvos do Fecho: se o nó do pen tem o texto "0000-J", o texto muda por script
  guardado em `ferramentas/pen/` e os seis alvos se exportam de novo; se o pen não tem o texto, a régua segue verde sem
  exportar (§8, "Alvo da régua que consagra artefato").
- **C-A4** · Convite `page.tsx`: os campos `confirmar-email` e `confirmar-email-again`, os estados e a validação saem; com
  `email` na URL, a tela mostra o e-mail como texto (não editável, sem `input`). O texto é **informativo**: vem do
  `?email=` do link, e quem vale é o token (a API cria a conta com o `convite.email`, `AceitarConvite.ts:117,125`; não há
  leitura `GET` do convite para mostrar o e-mail de verdade). `mesmoEmail.ts` e o teste saem se não sobrar uso. A senha e
  os dados do corretor ficam como estão.
- **C-A5** · `e2e/api-real/desvios.spec.ts:315-316` deixa de preencher os dois rótulos e passa a conferir o e-mail como
  texto (§11, "Lista mudada que um e2e fixa"). Procure "Confirmar e-mail" em todo `e2e/`.
- **C-A6** · Nó `NtoS4`: se o pen desenha os dois campos de confirmação, eles saem por script e o alvo se exporta; se não
  desenha, nada no pen.
- **C-A7** · Gaveta da navbar (`data-gaveta`): o "Sair" é um botão direto, à vista na gaveta, que sai num toque (sem
  abrir submenu). Os outros itens do menu de perfil seguem alcançáveis na gaveta. O CSS segue o seletor `[data-gaveta]`
  (`catalogo.css:4565-4640`), **fora** de `@media`, porque a gaveta também aparece acima de 900 px quando a barra não
  cabe. No desktop (barra sem gaveta), o menu do avatar fica idêntico na tela: `e2e/sair.spec.ts` passa sem mudança.
- **C-A8** · O "Sair" da gaveta usa o `sair()` de `lib/auth/sair.ts` (`location.replace`, sem destino — §3, "Caminho até
  o login sem recarregar"; §4, "O Sair do menu não leva destino") e mostra "Saindo…" com o controle em andamento
  (`aria-disabled` + `aria-busy`, nunca `disabled` nativo — §6); o segundo toque não chama `signOut` de novo. O "Sair"
  do menu do desktop, que hoje usa `disabled` nativo (`MenuDePerfil.tsx:166`), passa ao mesmo padrão (outra ocorrência
  da mesma classe; a tela não muda).
- **C-A9** · Foco: ao abrir a gaveta pelo teclado, o "Sair" entra na ordem do Tab; o Esc da gaveta devolve o foco ao
  botão da gaveta (§9, "Gaveta ou menu que some com o foco dentro"), sem regressão. `e2e/storybook/celular.spec.ts:178-198`
  continua achando o "Sair" à vista a 390 px.
- **C-A10** · API, `DetalheDoCliente` (`hub/usecases/`): a saída ganha `interesseVivoUnico` (D-1), derivado no servidor
  de **todos** os interesses do cliente (sem corte de linhas — §2, "Filtro no cliente depois do corte da API"), com os
  terminais da API (o enum `EstadoInteresse` e a lista que a API já usa, não cópia — §2, "Predicado reescrito em vez de
  reusado"). Teste: zero, um, dois vivos; um vivo e um terminal; um vivo sem `empreendimentoId`; teste que percorre os
  seis estados.
- **C-A11** · Site, `destinoDeAbrirNegociacao`: com etapa de `ANTES_DA_ESCOLHA` e `interesseVivoUnico`, o destino é
  `/dwhub/imoveis?cliente=X&abrir=1&empreendimento=<id>`; sem ele (nulo, ou a chave ausente na API de antes), o de hoje.
  Com `UNIDADE_ESCOLHIDA` e `interesseVivoUnico`, `destinoDaNovaNegociacao(clienteId, interesseVivoUnico.id)`. O site não
  recalcula "vivo".
- **C-A12** · B10 com `?empreendimento=` em modo `abrir`: o cartão desse empreendimento vem primeiro e com a preferência
  de andar preenchida pela do interesse (`preferencias[id]`), o link dele já ligado; nada é gravado até o clique. Id que
  não está na lista lida (empreendimento que saiu da venda, id inválido) é ignorado, e a B10 abre como hoje. O
  `?empreendimento=` passa pela régua de uuid do zod (`clienteDaUrl` — §2 "Regra da URL mais frouxa que o schema"); a
  preferência vai na URL como `&andar=<preferenciaAndar>` (já vem na leitura da B16, sem leitura a mais), conferida
  contra os valores de `estoque/enums/PreferenciaAndar.ts`: fora deles, ignorada, e o cartão vem primeiro sem preferência.
- **C-A13** · O que é estado lido da URL na B10 segue a URL e não só a montagem (§3, "Estado lido do endereço só na
  montagem"): trocar de cliente pela navegação sem recarga não deixa o empreendimento do anterior escolhido.
- **C-A14** · e2e que fixam o destino: `navegacao-sem-recarga.spec.ts:141-142` (regex com `$`) ganha o caso de um
  interesse e mantém o de vários; os outros specs que passam pela B16 rodam.
- **C-A15** · `lib/auth/recuperacao-senha.ts:17`: o comentário diz 1 hora, como a tela e o `config.toml` (`otp_expiry =
  3600`).
- **C-A16** · 106.10: a task de medição registra `time_total` de `GET /health`, `GET /vitrine/empreendimentos` (API do
  Render) e da home da landing e do app, três vezes em frio (primeira chamada depois de 15 min parado) e três em quente,
  com hora e de onde se mediu. Sem mudança de código.

**Matriz · "Sair" da gaveta (106.13)**

| Momento | Hoje | Fica |
|---|---|---|
| ao abrir | toque abre o submenu do perfil | a gaveta mostra "Sair" direto |
| durante o envio | "Saindo…" no item do submenu | "Saindo…" no botão da gaveta, `aria-busy`, segundo toque ignorado (C-A8) |
| sucesso | `location.replace('/dwhub/login')` | igual |
| recusa / falha | o `sair()` engole a falha do `signOut` e faz o `replace` assim mesmo (`sair.ts:21-27`) | igual a hoje |
| sessão e rede | sem rede: igual a hoje | igual |
| quando a trava solta | não solta: a página troca | igual |

**Matriz · aceitar convite sem os campos de e-mail (106.8):** igual a hoje em todos os momentos (o pedido e a API não
mudam); muda só o que a tela pede ao abrir (C-A4).

**Matriz · "Iniciar negociação" da B16 (106.4)** — revista em 22/10 pela decisão do P.O. (D-1, "a negociação nasce
direto"): com o interesse único **com andar**, é **escrita** — o botão faz o `POST /negociacoes/direta` (`useAcao`, um POST
no duplo clique, o botão com `carregando`), no sucesso leva à B08 da negociação nova; na recusa (404/409) relê a B16 e
mostra o texto do mapa da B10 (`mensagemDeAbrirNegociacao`, que começa por `textoGeralDaAcao`) no card, com o foco no
botão ou, se a releitura trocou o passo, no título do card; o erro some quando o passo muda; o 500 pós-commit relê e não
convida a repetir. O card diz "Abra a negociação no imóvel que o cliente escolheu.". **Sem andar** (fallback), é a
navegação de antes para a B10 preparada: o empreendimento vem da URL e vale só se está na leitura (C-A12); a ação
seguinte (`POST /negociacoes/direta`) é a de hoje. Com a API de antes (sem a chave), o destino de hoje.

### Frente B · app (106.11, 106.1, 106.2)

- **C-B1** · `estilos.css`: `.bg-cta` vira o verde liso do token `green-dark` (D-5); o degradê sai do botão. `.bg-progresso`
  fica. Nenhum hex novo.
- **C-B2** · Régua do app: os alvos de **toda** tela com `Botao` primário se exportam de novo do pen depois de o `C2 ·
  Botao` do `dw-aprova-e-hub.pen` passar a verde liso, por script guardado em `ferramentas/pen/`. A pré-revisão contou
  ~36 a 38 dos 48 ids; ficam de fora (sem primário): `BFXIr`, `tNssP`, `m4I76`, `b5q7L`, `pTiTg`, `t29Pre`, `c3IGs`,
  `hD8oM`, `t72xN7`, `zr7Nu`, e provavelmente `zi0KG` e `oSDlw` (só secundário). A B1 fecha a lista exata no passo zero
  (cada story com `parameters.fidelity` × `<Botao` sem `variante`) e confere também se alguma instância do botão no pen
  tem cor própria sobrescrita. O script e a lista vão na PR. `bun fidelity --group
  app-entrada|app-explorar|app-compra|app-identidade|app-preaprovacao` sai 0, ou só com falhas de `falhas-conhecidas.md`.
- **C-B3** · Estilo global que muda o que o pen desenha (§8): antes de exportar, rodar a régua item a item contra a
  `main` e conferir que só o botão mudou em cada alvo (diferença fora da caixa do botão, ou num id fora da lista da
  C-B2, é achado).
- **C-B4** · 05E `Comprovante.tsx`: o cartão "Comprovante de residência" deixa de parecer clicável (sem o selo "Enviar",
  sem a seta, sem `aria-label` de ação); o que fica diz o que pedir. "Enviar foto" e "Enviar arquivo" são as duas únicas
  ações da tela, claras embaixo. Os outros consumidores do `CartaoDeDocumento` não mudam (a mudança é na 05E ou numa
  prop nova com padrão igual ao de hoje).
- **C-B5** · Pen `tNssP` muda junto, por script, e o alvo se exporta; a story `Padrao` mede verde. As stories `Enviando`
  e `ComErro` seguem mostrando o andamento e o erro (o "Enviando…" que hoje mora no cartão vai para onde a ação está).
- **C-B6** · Dentro da media query da D-12, o conteúdo do app fica em escala 1,25 (fonte e controles; medido: a altura do
  `Botao` primário e o corpo de texto 1,25 × os de 390 px), numa coluna centralizada de 488 px de largura máxima; sem
  rolagem lateral em 768 × 1024, 1024 × 768, 1280 × 800 e 1440 × 900.
- **C-B7** · A 390 × 844 e no celular deitado (844 × 390), nada muda: a régua dos cinco grupos `app-*` dá o mesmo
  resultado de antes da regra (D-6, D-12, §9).
- **C-B8** · Diálogos e véus (`--color-veu`, `--radius-dialogo`) e o leitor de documento seguem centralizados e
  inteiros a 768 e 1440 px; a barra de baixo (`BarraDeBaixo`) acompanha a coluna, não a janela. Conferido com print a
  768 e 1440 px de três telas (entrada, explorar, uma de pré-aprovação com diálogo).

**Matriz · envio do comprovante (106.1):** igual a hoje em todos os momentos (mesmas ações e mesmas rotas); muda o lugar
do "Enviando…" (C-B5).

### Frente C · conta desativada (106.9)

- **C-C1** · `Authentication.ts`: perfil existente com `ativo = false` → sem `usuario` no contexto e com a marca da conta
  desativada (id); perfil inexistente → sem marca. `Authentication.test.ts:91-98` passa a fixar a marca.
- **C-C2** · `Handler.autorizar`: rota com `papeis` ou sem restrição de papel, mas não `publico`, chamada pelo desativado
  → `CONTA_DESATIVADA` 403 com `{ error: 'CONTA_DESATIVADA' }`; o `handle` não executa. Rota `publico` (vitrine, jornada)
  → anônimo, como hoje. Rota `sistema` → a recusa de hoje. Prove com o middleware de verdade e o `Router`, não com o
  `ctx` montado à mão (§1, "Leitura que vira `publico`").
- **C-C2b** · `exigirContaOuApp` (`estoque/usecases/index.ts:98`): com a marca, `CONTA_DESATIVADA`; sem conta e sem token
  de cliente, o `NAO_AUTENTICADO` de hoje. As três rotas que o usam mapeiam o código (C-C4). `Estoque.http.test.ts:137-145`
  continua valendo para o anônimo. Procure outros `publico` que lançam `NAO_AUTENTICADO` no `handle`
  (`grep -rn "NAO_AUTENTICADO" packages/api/src --include=*.ts` fora de `shared/auth`) e trate cada um igual.
- **C-C3** · `GET /equipe/me` pelo desativado → 403 `CONTA_DESATIVADA` (é a leitura que o site usa para decidir).
- **C-C4** · `CONTA_DESATIVADA` está em `AuthErrors` e em `ERROS_DE_ACESSO`; nenhuma rota o vê cair em 500
  `ERRO_INESPERADO` (§2, "Código novo que a rota não mapeia"): teste no `Router` com uma rota qualquer.
- **C-C5** · O `Router` chama `registrarAcessoNegado` também para `CONTA_DESATIVADA`, com o id e o papel da marca (hoje
  ele sai cedo sem `usuario`, `Router.ts:107-108`). A linha vai à tabela `acesso_negado` (não ao `evento_auditoria`,
  não passa pelo `DADOS_POR_ACAO`); sem migration e sem leitor novo (D-3). Uma falha ao gravar não troca o 403 por 500
  (o mesmo tratamento do `NAO_AUTORIZADO` de hoje).
- **C-C6** · A ordem com o 2FA: o desativado recebe `CONTA_DESATIVADA` com `AUTH_EXIGIR_AAL2` ligado ou desligado, em
  aal1 ou aal2 (`Router.aal2.test.ts`).
- **C-C7** · O app do cliente não muda: `IdentidadeDeCliente.test.ts` e `LeiturasDoApp.http.test.ts` passam sem edição.
- **C-C8** · Site, `lib/hub/api.ts`, nos **dois** caminhos de `fetch` (`chamarApi` `:153` e `buscarArquivo` `:228`): toda
  resposta 403 com código `CONTA_DESATIVADA` leva à tela da conta desativada por `location.replace` (o cache não
  sobrevive — §3), uma vez só mesmo com várias leituras recusando ao mesmo tempo. A trava de "saindo" é **a mesma** do
  401 (`saindoPorSessaoPerdida`, `:92-98`): o primeiro dos dois que chegar decide, e o outro não redireciona por cima.
  **Não age** quando a página atual já é `/dwhub/conta-desativada` (senão a tela que lê `/equipe/me` recarrega sem fim e
  grava uma linha de `acesso_negado` por volta). O `encerraASessao` do 401 fica como está.
- **C-C9** · `PortaProvisoria.tsx:61` e `sem-permissao/page.tsx:81` (os `fetch` crus de `/equipe/me`) levam o 403
  `CONTA_DESATIVADA` à mesma tela, em vez de cair no "falhou" genérico.
- **C-C10** · Layout de `(protegido)`: o erro do perfil por `CONTA_DESATIVADA` não entra na nova tentativa
  (`esperaDaNovaTentativa`): vai à tela. Os outros erros do perfil seguem como hoje.
- **C-C11** · Rota nova `/dwhub/conta-desativada`, **fora** de `(protegido)`, na lista de `lib/hub/rotasDoHub.test.ts`.
  Texto: "Sua conta está desativada. Fale com o gerente para reativar." (D-2, sem o e-mail do Gerente), o e-mail **da
  própria sessão** do Supabase lido no navegador (D-13), e o botão "Sair" com `sair()` sem destino (C-A8 vale aqui). Sem
  navbar de papel (§6, "Navbar sem papel").
- **C-C12** · Ao abrir, a tela lê `/equipe/me` por um `fetch` próprio (como `sem-permissao/page.tsx:74-84`), fora do
  redirecionamento da C-C8: 403 `CONTA_DESATIVADA` → mostra o aviso; 200 (reativada) → vai a `/dwhub` por
  `location.replace`; sem sessão ou 401 → login; outro erro ou sem rede → "Não foi possível conferir a sua conta agora."
  com "Tentar de novo" e "Sair", **sem** afirmar que a conta está desativada (§3, "Leitura opcional cujo erro é para
  sempre": não fica presa; correção de 21/10 na execução, Decidido por: orquestradora). Ninguém fica no aviso só pela URL
  com a conta ativa.
- **C-C16** · O que hoje descreve a conta desativada como 401 passa a dizer a verdade, no mesmo commit: os comentários de
  `lib/hub/api.ts:79-81`, `lib/auth/sair.ts:30-33` (e o texto do `avisoDoLogin`, que segue valendo para sessão revogada),
  `Authentication.ts:46-53`, `EstadoDaTela.tsx:58`; e o caso de `e2e/erros-e-vazio.spec.ts:74-93` ("a conta desativada vai
  ao login…", que simula o 401) é renomeado para sessão revogada ou perfil inexistente (§10, "Título promete mais").
- **C-C13** · Pen: nó novo a partir de `GHKRH`, por script guardado; story com `parameters.fidelity = { pen }` e dado fixo;
  `bun fidelity --group acesso` sai 0. A tela a 390 px sem rolagem lateral.
- **C-C14** · Ordem de deploy (contexto §7): com a API nova e o site velho, o desativado vê o erro de perfil do layout (o
  site velho trata 403 como "sem permissão") em vez de voltar ao login; com o site novo e a API velha, o desativado volta
  ao login com "sessão encerrada", como hoje. Nenhum dos dois deixa passar dado. A PR escreve isso.
- **C-C15** · Desativar e reativar não mudam: `DesativarUsuario` e os testes dele passam sem edição.

**Matriz · qualquer tela do Hub com a conta desativada**

| Momento | Fica |
|---|---|
| ao abrir | login aceita (Supabase), o layout lê `/equipe/me`, 403 `CONTA_DESATIVADA` → `/dwhub/conta-desativada` (C-C10) |
| durante uma escrita em voo quando o Gerente desativa | a escrita que já passou do middleware antes da desativação grava (o perfil é lido sem trava, `Authentication.ts:71`; igual a hoje); a próxima chamada recebe 403 `CONTA_DESATIVADA` e a tela vai ao aviso (C-C8); o diálogo aberto some com a página |
| ao abrir o próprio aviso | a leitura do aviso recebe 403 e **não** redireciona de novo (C-C8, C-C12) |
| tela do estoque do Gerente (`/empreendimentos-admin`, `publico` com recusa no `handle`) | 403 `CONTA_DESATIVADA` pelo `exigirContaOuApp` → o aviso, e não o login (C-C2b) |
| sucesso | não há: nenhuma rota passa |
| recusa | o aviso, uma vez (C-C8) |
| falha depois de gravar | não se aplica (o 403 vem antes do `handle`) |
| sessão e rede | sem sessão no aviso → login; sem rede ao abrir o aviso → "Tentar de novo" (C-C12) |
| reativada | a próxima leitura passa; o aviso, ao abrir, manda a `/dwhub` (C-C12) |

### Frente D · estado civil pelo cliente (106.3, empilhada na B)

- **C-D1** · API `PUT /cliente/estado-civil`, em `cliente/handlers/external.ts`, com `portaDoApp` (fechado → 404) e
  identidade de cliente (`ctx.clienteId`; sem ele → 401 `NAO_AUTENTICADO`). Entrada `{ estadoCivil }` com o mesmo enum
  `EstadoCivil` do Hub; saída `{ estadoCivil }`. Sem corretor.
- **C-D2** · O usecase novo usa a mesma regra da entidade (`Cliente.declararEstadoCivil`), lê o cliente com
  `findByIdForUpdate` na transação, confere a D-10 **depois** da trava (409 `ESTADO_CIVIL_JA_DECLARADO`, mapeado na
  rota), e audita `declarar_estado_civil` com `{ de, para }` e autor o cliente (o autor sai do `ctx.clienteId`,
  `gravar.ts:66`). Com `de === para`, nada é salvo nem auditado e a resposta é a mesma (a 05B manda o `PUT` a cada toque).
  O caminho do corretor grava o igual hoje: fica, anotado como conhecido.
- **C-D3** · A A12 (`leituraDaAuditoria`) mostra o evento com autor cliente com texto (não cru nem "Sistema") — §2,
  "Ação que ganha outro sentido, leitura que fica no antigo".
- **C-D4** · Quem decide pela régua do estado civil lê o cliente com trava (`conferirLevas`, `SinalizarDocumentacaoAnexada`
  já usam `findByIdCompartilhado` — §1, "Régua lida sem trava"); a rota nova não cria leitor novo sem trava.
- **C-D5** · `GET /jornada` traz `estadoCivil: EstadoCivil | null`, lido no mesmo ponto em que a renda é lida
  (`ObterJornada.ts:66`); teste do enum inteiro na saída (§4, "Enum novo chega…").
- **C-D6** · App 05B: a escolha do estado civil no topo (D-11), com as cinco opções e os rótulos de
  `lib/hub/estadoCivil.ts` copiados para o app (um teste compara as listas lendo o enum da API, como o `EMAIL_DA_API` —
  §2, "Front mais frouxo que a API"). Só aparece com a chave `estadoCivil` na jornada (D-4); vem marcada com o declarado.
  Enquanto não há escolha, as opções de renda ficam `aria-disabled` com "Escolha antes o seu estado civil" (não
  `disabled` nativo — §6).
- **C-D7** · Toque numa opção de renda da 05B (D-11): manda `PUT /cliente/estado-civil` e, só com ele certo, o `POST
  /jornada/renda`. Falha do primeiro → erro na tela, nada da renda enviado; falha do segundo → erro na tela, e o toque
  de novo manda os dois (o `PUT` igual não grava — C-D2). Um toque só passa, e trocar o estado civil com a renda em voo
  não passa (as duas ações pela mesma trava, `useAcaoUnica` — §3, "Duas ações da mesma tela em voo").
- **C-D7b** · Os testes que tocam a renda direto passam a escolher o estado civil antes: `src/rotas/montadas.test.tsx:1111,
  1141,1163` e `e2e/preaprovacao.spec.ts:30` (§11, "Lista mudada que um e2e fixa").
- **C-D8** · 20.1 `MeusDocumentos.tsx`: com `estadoCivil` nulo (e a chave presente), um pedido no topo, antes da lista da
  segunda leva, com as cinco opções; ao declarar, a lista relê (`listarMeusDocumentos` e a jornada) e passa a mostrar a
  certidão do estado declarado. Sem a chave, nada aparece.
- **C-D9** · Pen: 05B `t72xN7` com o campo e 20.1 `t31Doc` com o pedido, por script guardado em `ferramentas/pen/`, depois
  da frente B no mesmo `dw-aprova-e-hub.pen`; stories com dado fixo; `bun fidelity --group app-preaprovacao` e
  `--group app-compra` saem 0.
- **C-D10** · Aceite do ClickUp como teste de ponta a ponta da API: cliente novo do app declara `CASADO`; as exigências da
  segunda leva pedem `CERTIDAO_ESTADO_CIVIL`; a leitura da B09 (`ListarDocumentosDoCliente`) devolve `CASADO` sem o
  corretor ter declarado.
- **C-D11** · O corretor continua declarando e trocando: `DeclararEstadoCivil.test.ts` passa sem edição.

**Matriz · declarar o estado civil (05B e 20.1)**

| Momento | Fica |
|---|---|
| ao abrir | o valor de agora vem da jornada; sem a chave, sem campo (D-4) |
| durante o envio | o campo e as opções só leitura; o "Continuar"/"Declarar" em andamento; o segundo toque não passa (C-D7) |
| sucesso | 05B: segue o `GET /jornada` como hoje; 20.1: relê a lista e a jornada, o pedido some (C-D8) |
| recusa | 404 (porta fechada) e 401: o tratamento comum do app; 400: "Escolha o estado civil."; 409 `ESTADO_CIVIL_JA_DECLARADO` (D-10): relê a jornada (na 20.1, também a lista), a escolha volta ao declarado e o texto diz "O seu estado civil já foi registrado. Se precisar mudar, fale com a DW." |
| corrida com o corretor na B09 | a trava do cliente serializa; vale a D-10 sobre o que a segunda vê |
| falha depois de gravar | o PUT igual não grava nem audita (C-D2): repetir não duplica nada; a renda só vai depois do PUT certo; na 20.1, erro incerto relê jornada e lista antes de deixar escolher de novo, e releitura que falha mostra o aviso da D-18 ("Não foi possível ver a situação de agora." com "Tentar de novo"; revisões de 21 e 22/10); o "Estado civil salvo." sai sempre que o PUT gravou, mesmo com a releitura da lista falhando |
| sessão e rede | sem rede: erro na tela; na 05B o campo fica editável (tocar de novo manda o mesmo valor, que não regrava, ou outro, aceito na etapa da renda); na 20.1, a releitura acima |
| ida e volta do valor | o enum gravado volta como o mesmo enum e marca a mesma opção (L-64) |

### Frente E · 106.5 (spec e plano quando a D entrar)

O que a spec da frente E tem de resolver, com o inventário acima:
1. **Acesso aos documentos:** o correspondente só lê documento com negociação atribuída a ele
   (`AcessoAoDocumento.alcanca`). A 106.5 precisa de uma regra nova: "o correspondente com a triagem do lead do cliente
   delegada a ele lê os documentos da pré-aprovação desse cliente, só leitura". É mudança de alcance (contexto §3: "só
   os processos atribuídos") e de LGPD; entra com teste de isolamento.
2. **A delegação automática** precisa de régua própria: o `exigirNaFilaDoGerente` é a régua da ação manual do Gerente, e o
   cliente do app pode já ter corretor. A escolha é a do `EscolherCorrespondente`; sem ninguém disponível, fica com o
   Gerente, como hoje.
3. **O aviso:** não há regra de notificação para `delegar_triagem`; o correspondente não seria avisado.
4. **A pergunta do ClickUp** ("adiantar" é a triagem ou a análise de crédito completa?) foi para o comentário da subtask.
   A spec da E parte da triagem (D-9) e muda se a resposta vier antes do código.
5. A conferência do corretor (task 29) não muda.

### 106.12 · o que conferir (comentário na subtask)

1. Painel do Supabase de produção → Authentication → URL Configuration: **Redirect URLs** inclui
   `https://www.dwimoveisjp.com.br/dwhub/recuperar-senha` (ou `https://www.dwimoveisjp.com.br/**`) — com o `www`, que é o
   host para onde o domínio redireciona. Fora da lista, o Supabase manda o link para o Site URL e a tela de nova senha
   nunca abre.
2. **Site URL** do projeto.
3. **SMTP**: sem SMTP próprio, o remetente padrão do Supabase só entrega a e-mails de membros da organização do projeto
   e com limite baixo por hora. O Resend que o Gabriel trocou em 21/10 (106.7) é da API, não do Supabase Auth.
4. Template e expiração do e-mail de recuperação (a tela promete 1 hora).
5. Reprodução: pedir o link na `/dwhub/recuperar-senha` de produção com uma conta de teste; anotar se o e-mail chega, para
   onde o link leva e o que a tela mostra. Quem faz: Pablo ou Gabriel (é painel de terceiro e conta real).

## Divisão em entregas e recursos

| Frente | Branch (de `docs/task-106-spec`) | Worktree | Subtasks | Recursos | Pen |
|---|---|---|---|---|---|
| A | `fix/task-106-a-site` | `../dw-aprova-106-a` | 106.6, 106.8, 106.13, 106.4 (com a leitura da B16 na API); medição da 106.10; comentário da 106.12 | schema `dw_aprova_106_a` (a task de API da 106.4); e2e na porta **3190**; bateria em fila | `dw-hub.pen` só se C-A3/C-A6 pedirem |
| B | `feat/task-106-b-app` | `../dw-aprova-106-b` | 106.11, 106.1, 106.2 | trava do 5437 para o e2e do app | `dw-aprova-e-hub.pen` (todos os botões, `tNssP`) |
| C | `feat/task-106-c-conta-desativada` | `../dw-aprova-106-c` | 106.9 | schema `dw_aprova_106_c`; e2e na porta **3200**; bateria em fila | `dw-hub.pen` (nó novo de `GHKRH`) |
| D | `feat/task-106-d-estado-civil` (merge da B antes do pen) | `../dw-aprova-106-d` | 106.3 | schema `dw_aprova_106_d`; trava do 5437; bateria em fila | `dw-aprova-e-hub.pen` (`t72xN7`, `t31Doc`) |
| E | depois da D | — | 106.5 | — | — |

- **Ordem de merge** (os dois pens são binários e não fazem merge — L-14): `dw-hub.pen`: **A antes de C** (a C refaz o
  script dela sobre o pen da `main` com a A, se a A mexer no pen); `dw-aprova-e-hub.pen`: **B antes de D**. A D nasce do
  mesmo commit da spec que as outras; **antes de a D2 tocar o pen**, a D faz merge da ponta da B (merge, nunca rebase: os
  links do relatório ficam fixados no SHA), e toda mudança posterior no pen da B (correção de revisão) faz a D rodar de
  novo o `ferramentas/pen/106-d-estado-civil.*` sobre o pen final da B. Toda edição de pen sai de um script guardado em
  `ferramentas/pen/`, que vai na PR.
- **Quatro PRs** (A, B, C, D), cada uma com API e cliente juntos quando há contrato (C e D), pelo sinal de presença.
- **Sem migration** em A–D: sem passo de release do Gabriel antes do merge.
- **Status no ClickUp:** a 106 e as subtasks em `em progresso` desde 21/10; cada PR leva a sua a `review` com o link.
  106.12 e 106.10 ficam em `em progresso` com a linha "em espera do Gabriel" no diário.

## Registro da pré-revisão

`ts-revisor` em modo plano, 21/10, uma rodada sobre `ff80448e` (consumidores **não conferidos por grafo**, só por grep):
4 P1 e 13 P2, todos acolhidos.

| Achado | O que mudou |
|---|---|
| P1 · a B16 não tem leitura sem corte com o empreendimento do interesse vivo | D-1 e C-A10/C-A11: `interesseVivoUnico` derivado na API (`DetalheDoCliente`); task de API na frente A, com schema |
| P1 · a tela do aviso, lendo `/equipe/me` pelo `chamarApi`, recarregaria sem fim | C-C8 não age na própria tela; C-C12 lê por `fetch` próprio; linha nova na matriz |
| P1 · o `PUT` do cliente trocaria o estado civil com o processo andando | D-10 (trava de etapa, 409 `ESTADO_CIVIL_JA_DECLARADO`); C-D2; matriz com a recusa e a corrida |
| P1 · `acesso_negado` é tabela própria, sem catálogo nem leitor; o `Router` sai cedo sem `usuario` | D-3 e C-C5 reescritos; a A12 e o `acoes.ts` saem da frente C |
| P2 · a B10 não tem estado de escolha (o clique é a escrita; o link liga pela preferência) | D-1 e C-A12: o cartão vem primeiro com a preferência preenchida; `SEM_NEGOCIACAO` incluída; legado sem empreendimento fora |
| P2 · `publico` do estoque recusa no `handle` com 401 | D-3 e C-C2b (`exigirContaOuApp`), linha da matriz |
| P2 · e2e e comentários que descrevem a conta desativada como 401 | C-C16; `sem-permissao.spec.ts` no portão da C4 |
| P2 · `buscarArquivo` tem o próprio tratamento de status | C-C8 cita os dois caminhos; trava de "saindo" comum ao 401 |
| P2 · a 05B não tem "Continuar" | D-11, C-D6, C-D7; C-D7b com os testes que tocam a renda |
| P2 · o `PUT` igual gravaria e auditaria a cada toque | C-D2: `de === para` não grava; o caminho do corretor fica anotado |
| P2 · CSS da gaveta "dentro do `@media`" contradiz a gaveta por estreiteza | C-A7: segue `[data-gaveta]`; C-A8 leva também o `disabled` nativo do "Sair" do desktop |
| P2 · o gatilho por largura pega o celular deitado; "maior" sem número | D-12 (gatilho, fator 1,25, 488 px); C-B6/C-B7 com números |
| P2 · B1 e B3 no mesmo `estilos.css` em paralelo | plano B: em série |
| P2 · C-B2 sem a lista dos alvos | C-B2 com a lista de fora e o passo zero que a fecha |
| P2 · o predicado de "vivo" já existe | resolvido pela D-1: o site não recalcula; a API usa o enum dela |
| P2 · o aviso não diz de quem é a conta | D-13, C-C11 |
| P2 · duas células da matriz (o "?" do `sair()`; "nada gravado" na escrita em voo) | matrizes corrigidas com o que o código faz |

Candidatos à lista de revisão (entram no `revisar-pr` com o número da PR, depois de ela existir): "redirecionamento por
código de erro que a própria tela de destino recebe" e "`publico` que recusa no `handle` fura a recusa nova do `Handler`".
