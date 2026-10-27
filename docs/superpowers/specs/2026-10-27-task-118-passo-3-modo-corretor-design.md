# Task 118 · Passo 3: o modo corretor da gerente

Tarefa: [118 · API + Hub · Gerente que também vende (ser a própria corretora)](https://app.clickup.com/t/86e3vgfjt), passo 3.
Os passos 1 e 2 estão na `main` (#349, spec `2026-10-27-task-118-gerente-corretora-design.md`); a 0078 foi aplicada em
produção em 27/10. Frente `dw-aprova-118-b`, branch `feat/task-118-b-modo-corretor`, de `origin/main` `50274cbc` (#353).
Plano: `docs/superpowers/plans/2026-10-27-task-118-passo-3-modo-corretor.md`.

## Cinco linhas

1. **Papéis:** GERENTE (ganha o modo corretor: as telas e as ações do corretor, só sobre a carteira dela); CORRETOR,
   CORRESPONDENTE e FINANCEIRO (nada muda: o pedido do modo é ignorado para eles).
2. **Telas:** nenhuma tela nova. No modo, a gerente usa as telas B como estão (B01 visão geral, B02 leads, B05 interesses,
   B08 negociação, B09 documentos, B10 nova negociação, a fila de pré-aprovações, renda e estado civil). O menu do avatar
   (G · Menu do perfil, `cjkut`; D02, `Vnnm7`) ganha um item que entra e sai do modo. Régua: nenhum nó medido muda (D-6).
3. **Módulos:** `shared/http/middlewares/Authentication.ts` (o papel efetivo), `shared/auth/AuthenticatedUser.ts`,
   `equipe/usecases/MeuPerfil.ts` (`GET /equipe/me`), `followup/repositories/regras.ts` (dono do follow-up),
   `jornada/repositories/DrizzleLeiturasDaPreAprovacao.ts` (quem confere); no site, `lib/hub/api.ts`, `lib/hub/perfil.ts`,
   `lib/hub/modo.ts` (novo), `components/hub/MenuDePerfil.tsx`, `lib/auth/sair.ts`, `lib/auth/login.ts`, o layout de
   `(protegido)`. Nenhuma máquina de estado muda.
4. **Fora do lugar óbvio:** auditoria (o `autor_papel` das ações no modo é `CORRETOR`, D-3); avisos (os follow-ups dos
   clientes dela passam a ser dela, e a rotina das 8 h a avisa, D-4); CORS (o cabeçalho novo passa pelo preflight: o `cors`
   do Hono sem `allowHeaders` devolve os cabeçalhos pedidos, `hono/dist/middleware/cors/index.js:60-69`). Sem migration,
   sem flag nova.
5. **Repos e contratos:** um repo. Contratos que mudam: o cabeçalho `X-Hub-Modo: corretor` (site → API, em toda chamada
   no modo) e o `GET /equipe/me`, que ganha `podeAtuarComoCorretor` e `noModoCorretor` e passa a devolver em `papel` o papel
   efetivo. Sinal de presença: o campo `podeAtuarComoCorretor` (site novo com API velha: o item do menu não aparece e o
   cabeçalho nunca é mandado; site velho com API nova: ninguém manda o cabeçalho, nada muda).

## O pedido e a decisão

O cartão deixa a forma do passo 3 para o Gabriel e o Cauet: "um modo corretora no Hub da gerente, reaproveitando as telas
B filtradas pelo id dela, ou as ações de corretor dentro das telas D". **Decidido pelo Gabriel em 27/10: modo corretor**
(pendência `118-telas-da-gerente-corretora` da #349 resolvida).

## Decisões

- **D-1 · O modo é um papel efetivo, decidido no middleware.** `Authentication.ts:86` já troca o papel do token pelo do
  banco em toda requisição. Com o papel do banco `GERENTE`, a conta ativa e o cabeçalho `X-Hub-Modo: corretor`, o
  `usuario` do contexto sai com `papel: CORRETOR` e `papelReal: GERENTE`; o id é o dela. Tudo o que decide pelo papel do
  contexto acompanha sem mudança: o `papeis` dos 34 usecases só de corretor (`Handler.ts:168`), os escopos
  (`EscopoDeClientes`, `EscopoDeNegociacoes`, `alcancaFinanceiro`, `carregarProcesso`, `AcessoAoDocumento`), os recortes
  `papel === CORRETOR ? id : undefined` e o dono da criação (`CadastrarCliente.ts:117`, `CadastrarLeadPeloHub.ts:97`).
  Cabeçalho de quem não é GERENTE, de conta desativada ou com outro valor: ignorado. Não há escalada: o modo estreita a
  gerente à carteira dela; o que ela ganha (conferir documento da pré-aprovação, aceite da simulação, contrato…) é o que o
  corretor faz na carteira dele, que é o pedido. Alternativas descartadas: mudar cada usecase para aceitar GERENTE e filtrar
  pela carteira (34 usecases e os escopos, com o risco de esquecer um) ou ações de corretor nas telas D (recusada pelo
  Gabriel). Decidido por: advisor.
- **D-2 · O site sabe do modo pelo `GET /equipe/me`.** O site não guarda papel: o layout lê `/equipe/me` e escolhe tela,
  navbar e guarda (`ExigePapel`) pelo `papel` da resposta. Com o `MeuPerfil` devolvendo o papel efetivo, as telas B abrem
  sozinhas. O `MeuPerfil` hoje relê o papel do banco (`MeuPerfil.ts:47-57`): passa a usar `ctx.usuario.papel` para `papel`
  e a mandar `podeAtuarComoCorretor` (papel real GERENTE) e `noModoCorretor`. O item do menu aparece pelo
  `podeAtuarComoCorretor`, nunca só pelo que o navegador guardou. Decidido por: advisor.
- **D-3 · A auditoria grava o papel em que ela agiu (`CORRETOR`).** `gravar.ts:64` grava `ctx.usuario.papel`; o
  `autor_id` continua sendo ela e o nome sai do banco. Gravar o papel real exigiria tratar a anotação, que tem CHECK
  (`0049`, só CORRETOR e CORRESPONDENTE), numa migration `hold`. Leitores que veem o papel e seguem certos: A12 (mostra o
  papel da ação), `HistoricoDosDocumentos.ts:156` (anexo "do corretor"), `DrizzleTrilhaDosDocumentos.ts:43` (só cai no
  papel do banco quando a linha não tem papel). Também: o acesso negado grava CORRETOR (`Router.ts:108-118,182`); o filtro
  de papel da A12 (`DrizzleLeiturasDoHub.ts:1362`) por "Gerente" não mostra o que ela fez no modo (o filtro por autor
  mostra); a cópia do titular (`DrizzleLeiturasDaCopia.ts:98,285`) diz "Corretor <nome dela>". **CONTESTÁVEL PELO P.O.**
  Decidido por: advisor.
- **D-4 · O follow-up do cliente dela é dela.** `DONO_DO_FOLLOW_UP` (`followup/repositories/regras.ts:17-22`) só aceita
  dono `CORRETOR` ativo; com a gerente em `corretor_id`, o follow-up fica "do Gerente" e não aparece na B01 dela. Passa a
  aceitar `GERENTE` ativo **só como responsável** (`cliente.corretor_id`); o de origem continua só `CORRETOR`. Efeito no
  modo gerente: nenhum (o GERENTE lista todos, `ListarFollowUps.ts:67`); a rotina das 8 h avisa a dona, e não mais todas
  as gerentes. Decidido por: advisor.
  - **Revisto em 27/10, na revisão da branch (P2-3).** Aceitar a gerente também como de origem mudava o dono de hoje: a
    corretora que passou a carteira (`TransferirCarteira` muda `corretor_id`, não `corretor_origem_id`) e depois foi
    promovida a gerente tirava o follow-up do corretor que ficou com o cliente, e ele não registrava mais o contato
    (`RegistrarContatoDoFollowUp.ts:60`). Por isso o de origem ficou só corretor. O preço: o cliente que ela cadastra no
    modo e depois passa a um corretor vai com o follow-up para ele, e não fica com ela como seria com um corretor de
    origem. **CONTESTÁVEL PELO P.O.** Decidido por: orquestradora.
- **D-5 · Ela confere a pré-aprovação dos clientes dela.** Muda uma decisão da #349 ("a pré-aprovação cujo dono é uma
  gerente segue pedindo Atribuir corretor"), tomada porque ela não tinha tela; o modo é a tela. `sem_corretor_que_confira` e
  `ehCorretor` (`DrizzleLeiturasDaPreAprovacao.ts:32-33`, `:52-57`) passam a usar o mesmo predicado: `CORRETOR` ou `GERENTE`
  ativo (hoje nenhum dos dois confere `ativo`; pré-revisão, item 7). No modo
  gerente, o cartão do cliente dela não pede mais "Atribuir corretor" e fica só de leitura (`podeRevisar` exige papel
  CORRETOR, `ObterPreAprovacao.ts:109`); no modo corretor ela confere. Decidido por: advisor (L-26: decisão que muda ganha
  linha nova).
- **D-6 · Sem desenho novo no pen.** O que muda na tela é um item a mais no menu do avatar, como o "Financeiro" e as
  "Metas" (`menuDoPerfil.ts:44-63`, "O pen não desenha o item"). A navbar que muda é a do corretor, que já existe. A régua
  passa o menu nas stories por `itens`, sem o contexto do perfil: o item novo não aparece nelas. Decidido por: orquestradora.
- **D-7 · O modo mora no navegador (`localStorage`), e sai no login e no "Sair".** Chave `dwhub.modo`, valor `corretor`.
  Trocar de modo grava a chave e recarrega em `/dwhub` com `location.replace` (como o `sair.ts:10-14`): o cache das leituras
  (SWR, chave = caminho) não pode servir a tela de um modo no outro, e o Voltar do navegador não pode restaurar do bfcache a
  tela do outro modo (pré-revisão, item 5). Outra aba do mesmo navegador recarrega ao ver a chave mudar (evento `storage`).
  `entrar()` apaga a chave **na primeira linha**, antes do `signInWithPassword` e da leitura do perfil (senão o login guarda no
  cache um perfil CORRETOR lido com o cabeçalho, pré-revisão, item 1); `sair()` e a tela da conta desativada
  (`conta-desativada/page.tsx:47`, que encerra a sessão sem o `sair()`) também. Decidido por: advisor.
- **D-9 · Pedido "ao Gerente" feito por ela no modo.** `AbrirSolicitacao`, `AvisarDesistencia` e `PedirLiberacaoDeAcesso`
  avisam as gerentes ativas e a derivação tira quem agiu (`regras.ts:438-466`): com uma gerente só, ninguém é avisado, e ela
  decide o pedido no modo gerente (`AprovarSolicitacao.ts:180-193`). Fica assim: o pedido aparece na fila do Gerente
  (`ListarSolicitacoes`, GERENTE vê todos), e quem pediu e quem decide são a mesma pessoa, como numa imobiliária de uma
  gerente só. Nenhum aviso novo. **CONTESTÁVEL PELO P.O.** Decidido por: orquestradora (pré-revisão, item 4).
  - **Revisto em 27/10, na revisão da branch (2ª passada).** As telas dizem que o Gerente foi avisado ("Aviso enviado. O
    Gerente decide o cancelamento.", "Pedido de acesso enviado ao Gerente.", o anexo com correspondente inativo), e com
    uma gerente só ninguém era. Agora o aviso a inclui (`incluiAutor` pelo `daGerenteNoModo` em `regras.ts`, quando o
    contexto tem `papelReal`): ela o recebe no sino e no e-mail, e decide no modo gerente. Decidido por: orquestradora.
- **D-8 · O texto.** Item no modo gerente: "Atender como corretor" (ícone `BriefcaseBusiness`). Item no modo corretor:
  "Voltar ao modo gerente" (ícone `LayoutDashboard`; o `ShieldUser` já é o do titular). No modo, a navbar e o menu são
  os do corretor; o item de volta é o sinal de que ela está no modo. **CONTESTÁVEL PELO P.O.** (um selo fixo na navbar seria
  desenho novo). Decidido por: orquestradora.

## Inventário

### API (origin/main `50274cbc`)

- `shared/auth/verifyToken.ts:55-88` — o papel do token (`payload.papel ?? app_metadata.papel`, `papelVigente`).
- `shared/http/middlewares/Authentication.ts:78-87` — relê o perfil no banco a cada requisição; `usuario: { ...doToken,
  papel: perfil.papel }` (`:86`); conta desativada leva a marca (`:83`); `AUTH_EXIGIR_AAL2` (`:84`) olha o papel do banco.
- `shared/auth/AuthenticatedUser.ts:3-13` — `{ id, email, papel, aal? }`.
- `shared/types/Handler.ts:154-171` — o 403 `NAO_AUTORIZADO` pelo `papeis`; `Router.ts:181-183` grava o acesso negado com o
  papel do contexto.
- `shared/auditoria/gravar.ts:64,131` — `autor_papel` = papel do contexto (D-3). `anotacao/usecases/AnotarEtapa.ts:84` idem.
- Usecases só de corretor (34; inventário do explorador, 27/10): `conducao` (AvisarDesistencia, SinalizarDocumentacaoAnexada,
  TrocarUnidade), `documento` (ListarDevolvidosDoCorretor, PedirLiberacaoDeAcesso), `financiamento` (AbrirProcessoCaixa,
  IniciarAssinado, IniciarPdfDaSimulacao, LerPdfDaSimulacao, ListarPendencias, RegistrarAceiteDaSimulacao,
  RegistrarAssinadoRecebido, RegistrarContratoAssinado, RegistrarEntrevistaDaRendaInformal, RegistrarSimulacao,
  ResolverPendencia), `hub` (CarteiraDoCorretor, InteressesDoCorretor, LeadsDoCorretor, NegociacaoDoCorretor,
  VisaoGeralCorretor), `interesse` (AvancarInteresse, EncerrarInteresse), `jornada` (ConferirDocumentoDaPreAprovacao,
  DevolverDocumentoDaPreAprovacao), `lead` (AbrirLead, AceitarLead, EncerrarSemPossibilidade, LiberarContinuacao,
  RecusarLead, RegistrarContato), `solicitacao` (AbrirSolicitacao, CancelarSolicitacao), `anotacao` (AnotarEtapa). Todos
  passam a servir a gerente no modo sem mudança (D-1).
- Leituras do papel **no banco** que não acompanham o contexto:
  - mudam: `followup/repositories/regras.ts:19,21` (D-4); `jornada/repositories/DrizzleLeiturasDaPreAprovacao.ts:32-33,52-57`
    (D-5); `equipe/usecases/MeuPerfil.ts:47-57` (D-2).
  - ficam, e por quê: `lead/usecases/AceitarLead.ts:72` (ela nunca tem envio aguardando: o envio a ela nasce aceito, D-2 da
    #349, e outra gerente não envia a ela); `meta/usecases/DefinirMeta.ts:63` e `DrizzleLeiturasDoGerente.ts:471,478` (meta
    é de corretor; fora do passo 3); `DrizzleLeiturasDoGerente.ts:249-275,357` (listas de corretores do Gerente: o modo não
    as usa); `shared/notificacao/email.ts:33-34` (o link do e-mail dela vai às telas do Gerente, que ela abre no modo gerente
    — fora); `equipe/usecases/TransferirCarteira.ts:67`, `CorretorDoLink.ts:64`, `AceitarConvite.ts:170` (destino, link e
    convite: outra pessoa).

### Site (origin/main `50274cbc`)

- `lib/hub/perfil.ts:8-13` — `Perfil { id, nome, papel }`; `usePerfil` (`:130`); `guardarPerfilDoLogin` (`:76`).
- `app/dwhub/(protegido)/layout.tsx:85,167` — lê `/equipe/me` e publica o `PerfilDoHubContext` (componente cliente).
- `components/hub/gerente/conectadas/ExigePapel.tsx:30-44` — guarda pelo `perfil.papel`; fora do papel, `sem-permissao`.
- Páginas que escolhem pelo papel (raiz, clientes, clientes/[id], imoveis, imoveis/[id], leads, negociacoes/[id],
  pre-aprovacoes, financiamentos/[id]/simulacao): no modo, todas escolhem o ramo do corretor sem mudança.
- `lib/hub/api.ts:259-282` (`chamarApi`, cabeçalhos em `:279-282`), `:358-361` (`buscarArquivo`), `:227`
  (`lerPerfilSemCache`) — os três lugares que montam cabeçalhos (`useLeitura` e `leitorComVazio` passam por `chamarApi`).
- `components/hub/MenuDePerfil.tsx:41-45` (`ItemDoMenuDePerfil`: rótulo, href, ícone), `:116-163` (lista do papel),
  `:218-232` (render); `components/hub/menuDoPerfil.ts:79` (`itensDoMenuDePerfil`).
- `lib/auth/sair.ts` (`sair`), `lib/auth/login.ts:77` (`entrar`).
- `app/dwhub/sem-permissao/page.tsx:136-139` — "Voltar para a visão geral" leva a `/dwhub`, onde o menu está.

## Critérios

- **C-1** `[lógica]` · `Authentication.ts`: papel do banco GERENTE, ativa, cabeçalho `X-Hub-Modo: corretor` (sem diferença
  de caixa no nome; valor exato) → `usuario.papel = CORRETOR`, `papelReal = GERENTE`, mesmo id e e-mail; sem o cabeçalho, ou
  com outro valor → como hoje, sem `papelReal`; papel do banco CORRETOR, CORRESPONDENTE ou FINANCEIRO com o cabeçalho → como
  hoje; conta desativada com o cabeçalho → a marca `contaDesativada` com o papel do banco; `AUTH_EXIGIR_AAL2` decide pelo
  papel do banco, como hoje. Função: o `criarAutenticacao` (a regra num `papelEfetivo(papelDoBanco, cabecalho)` puro).
- **C-2** · `AuthenticatedUser` ganha `papelReal?: PapelInterno`, presente só no modo.
- **C-3** · `GET /equipe/me`: `papel` = papel do contexto (CORRETOR no modo); `podeAtuarComoCorretor` = papel real GERENTE;
  `noModoCorretor` = `papelReal` presente. Teste HTTP com o cabeçalho e sem ele.
- **C-4** · no modo, uma rota só de corretor responde (ex.: `GET /hub/corretor/visao-geral` 200) e uma só de gerente
  recusa (`GET /hub/admin/equipe` 403); sem o modo, o contrário. Teste HTTP.
- **C-5** `[lógica]` · `DONO_DO_FOLLOW_UP`: dono de origem ou responsável ativo com papel CORRETOR ou GERENTE; inativo,
  CORRESPONDENTE e FINANCEIRO continuam fora (follow-up "do Gerente"). Integração contra o Postgres: o follow-up de cliente da
  gerente sai na lista dela no modo (`donoId` = ela), na fila do dia da B01 e no aviso da rotina das 8 h (só ela). Função:
  `DONO_DO_FOLLOW_UP`.
- **C-6** `[lógica]` · pré-aprovação: `sem_corretor_que_confira` = cliente sem corretor ou com dono que não é CORRETOR nem
  GERENTE ativo; `ehCorretor` = CORRETOR ou GERENTE. Integração: cliente da gerente na fila sai sem "Atribuir corretor" e,
  no modo, `podeRevisar` verdadeiro para ela. Funções: `DrizzleLeiturasDaPreAprovacao.fila`, `.ehCorretor`.
- **C-7** · auditoria no modo grava `autor_papel = CORRETOR` e `autor_id` = ela (D-3): um teste de integração de uma ação
  auditada no modo.
- **C-8** · `lib/hub/modo.ts`: `lerModo()`, `entrarNoModoCorretor()`, `sairDoModoCorretor()`, `limparModo()`,
  `cabecalhosDoModo()` (`{ 'X-Hub-Modo': 'corretor' }` ou `{}`); todo acesso ao `localStorage` em `try/catch` (navegador sem
  armazenamento: modo desligado, sem erro).
- **C-9** · os três lugares de `lib/hub/api.ts` mandam `cabecalhosDoModo()`. Teste: `chamarApi` com o modo ligado manda o
  cabeçalho; desligado, não.
- **C-10** · `Perfil` ganha `podeAtuarComoCorretor?: boolean` e `noModoCorretor?: boolean` (opcionais: a API velha não os
  manda).
- **C-11** · menu do avatar: com `podeAtuarComoCorretor` e fora do modo, o item "Atender como corretor"; no modo
  (`noModoCorretor`), "Voltar ao modo gerente"; sem o campo, nenhum. É um `<button>` com o mesmo estilo dos itens
  (`dwhub-perfil-item`), acima do "Sair"; ao escolher, troca a chave e vai a `/dwhub` com `location.replace` (D-7). Funciona na gaveta
  do celular (o menu da gaveta é o mesmo componente). Testes do componente com o contexto do perfil.
- **C-12** · descompasso: chave presente e `noModoCorretor !== true` (API velha, papel que deixou de ser GERENTE, conta
  trocada) → o layout apaga a chave e recarrega uma vez. Outra aba muda a chave → esta recarrega (evento `storage` no
  layout). Função: `acaoDoModo(chave, perfil)`.
- **C-12b** · tela 05 (`sem-permissao`) no modo (`noModoCorretor`): além de "Voltar para a visão geral", "Voltar ao modo
  gerente", que apaga a chave e reabre a tela recusada: o `ExigePapel` passa a mandar `&destino=` (validado por
  `destinoDaBusca`), porque troca o endereço por `replace` e o `location.href` seria a própria recusa (achado na T4,
  27/10) — é onde caem os links de e-mail dela e os avisos do sino que levam a telas do Gerente. O texto "fale com o Gerente" não aparece para ela no modo.
- **C-12c** · `EstadoDaTela` (as 38 telas que o usam): no modo (`noModoCorretor` do contexto do layout), a falha 404 ou
  403 oferece "Voltar ao modo gerente", que apaga a chave e reabre a página (`voltarAoModoGerente`); fora do modo, ou na
  falha passageira, não. Achado da revisão da branch (P2-1): a C-12b só cobria página só do Gerente.
- **C-13** · `entrar()` apaga a chave antes de qualquer chamada (teste: com a chave gravada, a leitura do perfil do login sai
  sem `X-Hub-Modo`); `sair()` e a conta desativada apagam. Teste de cada um.
- **C-14** · e2e com API simulada: a gerente abre o menu, escolhe "Atender como corretor", a navbar passa a ser a do
  corretor e a chamada seguinte leva o cabeçalho; "Voltar ao modo gerente" volta à navbar do gerente.
- **C-15** · texto: `docs/BACKLOG.md` (118 ✅ depois do merge), o `CLAUDE.md`/`contexto.md` não descrevem o modo e passam a
  descrever numa linha (papéis: "a gerente pode atender como corretor; o papel efetivo vem do cabeçalho `X-Hub-Modo`").

### Matriz de estados

| Ação | Momento | Comportamento | C-n |
|---|---|---|---|
| Atender como corretor (menu) | ao abrir | o item só existe com `podeAtuarComoCorretor` da API | C-3, C-11 |
| | durante | não chama a API: grava a chave e recarrega; um segundo toque recarrega de novo, sem efeito | C-11 |
| | sucesso | `/dwhub` abre a B01 dela (o layout lê `/equipe/me` com o cabeçalho) | C-3, C-11 |
| | sem armazenamento | a chave não grava: recarrega no modo gerente (sem erro); o item continua lá | C-8 |
| Voltar ao modo gerente | sucesso | apaga a chave e vai a `/dwhub`, a visão do Gerente | C-11 |
| No modo, página só do Gerente (favorito, link de e-mail, sino) | ao abrir | `sem-permissao` com "Voltar ao modo gerente", que reabre o mesmo endereço no modo gerente | C-12b |
| Trocar de modo e apertar Voltar | volta | `location.replace`: a tela do outro modo não está no histórico | C-11 |
| Duas abas | a outra aba troca | esta recarrega ao ver a chave mudar | C-12 |
| Chave sem confirmação da API | ao abrir | o layout apaga a chave e recarrega uma vez (API velha, ou o papel dela mudou) | C-12 |
| Papel dela muda para CORRETOR ou é desativada no meio | próxima requisição | o middleware ignora o cabeçalho (papel do banco não é GERENTE); a conta desativada vai ao aviso, como hoje | C-1, C-12 |
| Ação no modo (qualquer usecase de corretor) | todos | os do corretor hoje, sobre a carteira dela | C-4 |
| Sessão cai no modo | 401 | o login apaga a chave ao entrar de novo | C-13 |
| No modo, link de gerente para página dos dois papéis (cliente, negociação de outro corretor) | ao abrir | a tela do corretor lê 404/403; o `EstadoDaTela` mostra "Voltar ao modo gerente", que reabre a mesma página (revisão da branch, P2-1) | C-12c |
| Voltar do navegador para uma página do outro modo restaurada do bfcache | volta | o `pageshow` com `persisted` e a chave diferente da carga recarrega (revisão, P2-2; não medido: o `next dev` serve `no-store`) | C-12 |

## Produção

- Sem migration e sem flag. API e site podem entrar em qualquer ordem: o site só oferece o modo com `podeAtuarComoCorretor`.
- Depois do deploy, a gerente com carteira passa a ver os próprios follow-ups no modo, e a rotina das 8 h a avisa (D-4).

## Pré-revisão do plano

`ts-revisor` em modo plano, 27/10 (67 chamadas): 0 P1, 5 P2, 5 menores, todos tratados: P2 1 → D-7 e C-13 (a chave sai na
primeira linha do `entrar()`, e na conta desativada); 2 → C-12 (`noModoCorretor !== true`); 3 → C-12b; 4 → D-9; 5 → D-7 e
matriz (`location.replace`); menores 6 → `Files:` da T2; 7 → D-5 (mesmo predicado, com `ativo`); 8 → D-4 (origem) e C-5
(rotina e fila do dia); 9 → D-3; 10 → plano (banco). Achado novo para a lista do `revisar-pr`, depois da PR ter número:
pedido "ao Gerente" feito pela própria gerente num papel efetivo (D-9). Consumidores não conferidos por grafo (sem grafo
nesta máquina); conferidos por grep.
