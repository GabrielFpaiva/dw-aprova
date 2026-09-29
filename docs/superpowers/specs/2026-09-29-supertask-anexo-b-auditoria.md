# Auditoria do DW Hub — main 423c6e9 (29/09, madrugada)

> Anexo B da supertask `2026-09-29-supertask-reuniao-corretor-correspondente.md`. Levantado em 28–29/09 por outra sessão do Claude (10 agentes só leitura sobre a `main` 423c6e9). Os itens numerados são referenciados pelas frentes da spec (A4, A5, A6, A7, A8, N1–N6).

10 agentes de leitura. Caminhos relativos a `packages/site/` (site) ou `packages/api/src/` (api).
Frentes da spec: **A4** bugs do corretor · **A5** bugs do correspondente · **A6** pendências visíveis ·
**A7** carregamento · **A8** animação. Frentes que não existiam no rascunho e sugiro criar:
**N1** navegação sem recarga · **N2** celular/responsivo · **N3** erros e vazio · **N4** textos ·
**N5** API/infra · **N6** Dono.

Itens marcados ✔ eu conferi no código; o resto foi conferido pelo agente lendo o código.

## Antes do teste (fora do código)

- **HUB_URL no Render** (api `equipe/usecases/ConvidarUsuario.ts:24`): sem ela o link do convite cai em
  `http://localhost:3000`; `docs/ambientes-supabase.md:242-246` diz que falta, e o remetente é
  `onboarding@resend.dev`. Não verificado no Render — o Gabriel confere. [N5]
- Migration 0043 já aplicada em produção (44 migrations).

## P0 — quebra ou faz errado no percurso de amanhã

1. ✔ **N1** · site `components/hub/Tabela.tsx:60` + 28 `window.location.href/assign` (ex.: `lib/hub/pendencias.ts:149`, `dono/conectadas/ClienteConectada.tsx:163,291,298`, `corretor/conectadas/ImoveisConectada.tsx:134,169,206`, `corretor/conectadas/NovaNegociacaoConectada.tsx:64,88,91,115`, `correspondente/Processo.tsx:77`, `correspondente/conectadas/RegistrarRetornoConectada.tsx:61,94`, `CadastrarSimulacaoConectada.tsx:124,135,180`, `DocumentoConectada.tsx:77`, `dono/conectadas/UnidadesConectada.tsx:67`, `NovoClienteConectada.tsx:67`, `FormularioDe*Conectada.tsx:23,32`, `ClientesConectada.tsx:36,69`, `dono/conectadas/ImoveisConectada.tsx:92`, `InteressesConectada.tsx:167`) · linha de tabela e botões principais recarregam a página inteira: splash a cada clique, perfil relido e o cache SWR da #111 apagado · `router.push`/`replace` (ctrl/cmd na linha continua abrindo aba).
2. **A4** · site `corretor/conectadas/NovaNegociacaoConectada.tsx:53,74` (+ api `hub/repositories/DrizzleLeiturasDoCorretor.ts:611-633`) · B07 pré-marca interesse que não está em UNIDADE_ESCOLHIDA; "Confirmar bloqueio" dá 409 e o `throw falha` some calado (também CLIENTE_JA_NEGOCIA, 401, 500) · API marca `disponivel=false` com motivo; B07 mostra mensagem por código.
3. **A4** · site `corretor/conectadas/InteressesConectada.tsx:167` · "Iniciar negociação" da B05 perde qual interesse foi clicado · passar `interesseId` na URL.
4. ✔ **A4** · api `documento/objects/Checklist.ts:34` (+ site `corretor/conectadas/DocumentosConectada.tsx:110`) · DEVOLVIDO não é vivo: a vaga aparece "Pendente · aguardando envio do cliente", sem motivo; "Pendência com você" (`DrizzleLeiturasDoCorretor.ts:742`) e o alerta da B01 (`:153`) não dizem qual documento · B09 traz o último devolvido em aberto por vaga (tipo + motivo).
5. **A4** · api `documento/usecases/IniciarAnexo.ts:252` · contracheque ENVIANDO preso ocupa a vaga (só os outros tipos são abandonados, `:145`) · 2º contracheque falhou: anexar outro arquivo dá DOCUMENTO_JA_ANEXADO até a varredura · abandonar o ENVIANDO de outro arquivo antes de contar.
6. ✔ **N4** · site `corretor/conectadas/DocumentosConectada.tsx:138` (api `documento/usecases/ListarDocumentosDoCliente.ts:68`) · "aprovado por 9923c25f-…" (UUID; aparece no print do teste de ontem) · join com `usuario`, devolver o nome.
7. ✔ **N4** · api `shared/notificacao/email.ts:13` (usa a mesma `HUB_URL`) + site `perfil/Alertas.tsx:55` · link de todo e-mail de notificação vai para `/dwhub/notificacoes`, que não existe (404) · apontar para `/dwhub` e tirar a promessa da central.
8. ✔ **N4** · site `lib/hub/leituraDaAuditoria.ts:112,141` · A12 e abas Histórico mostram enum cru: "em analise", "documentacao enviada", "finalidade: enviar caixa", "processo_caixa" · mapear para os rótulos de `etapas.ts`; nunca mostrar `entidade`. (Único "Caixa" visível que sobrou.)
9. **N6** · site `dono/NovoCliente.tsx:228,239,251,386,391` · Dono cadastrando lê "Entra na sua carteira", "Oferece abrir um lead", "Cliente criado e já na sua carteira" · textos por `doDono`.
10. **N2** · site `components/hub/catalogo.css:798` · `.dwhub-colunas` não quebra: a 390 px a coluna principal fica com 0 px (B14 sem campos; B08, B09, C02–C05 só lateral) · empilhar abaixo de ~900 px.
11. **N2** · site `components/hub/Tabela.tsx:67` + `catalogo.css:482` · a 390 px o nome fica com 0 px e as colunas depois de 372 px somem (Etapa/Ação/WhatsApp em B04, B02, A07) · wrapper `overflow-x: auto` ou cartões no celular.
12. **N2** · site `catalogo.css:1652,1668` · diálogo não rola nem tem `max-height`: a 390×667 o rodapé fica fora (B05 reagendar, A15, C03); a 1366×768 o A16 corta; teclado esconde os botões · `overflow-y` no fundo e `max-height: calc(100dvh - 32px)` com rodapé preso.
13. **N2** · site `catalogo.css:106` + `components/hub/Navbar.tsx:117` · navbar sem versão celular: sino, ação e avatar (Sair) ficam fora da tela a 390 px · menu em gaveta abaixo de ~900 px.
14. **N2** · site `catalogo.css` (nenhum `@media`) · rolagem horizontal nas 84 stories a 390 e 768 px · breakpoints + teste `scrollWidth <= innerWidth` na régua.
15. **N5 (promover de P1)** · site `lib/hub/api.ts:188` · SWR sem `revalidateOnFocus` nem `refreshInterval`, e a escrita só invalida o cache de quem escreveu · com corretor, correspondente e Dono ao mesmo tempo, ninguém vê a ação do outro até navegar depois de 60 s ou dar F5 (simulação, conformidade, correção, cancelamento) · `revalidateOnFocus` + `refreshInterval` ~30 s em negociação, processo, filas e documentos.

## P1 — atrapalha ou confunde

**Regressões da #111 (cache) — eu introduzi**
16. **[fora: já em correção na branch `fix/cache-regressoes-111`, outra sessão, 29/09]** ✔ **N5** · site `lib/hub/api.ts:154` · `estadoDoCache` prefere erro a dado: releitura que falha depois de uma ação que deu certo troca a tela inteira por "Não foi possível carregar" · com dado no cache, manter a tela e avisar discreto.
17. **[fora: já em correção na branch `fix/cache-regressoes-111`, outra sessão, 29/09]** **N5** · site `dono/conectadas/ExigePapel.tsx:40` · toda escrita relê `/equipe/me`; se falhar, o ExigePapel desmonta a tela (diálogo e texto digitado somem) · tirar `/equipe/me` da invalidação global e manter o último perfil.
18. **A7** · site `lib/hub/api.ts:86` + `EstadoDaTela.tsx:85` · escrita dispara `mutate` global e a tela ainda chama `recarregar` (2 GETs); "Tentar de novo" é reload com splash · uma releitura só; retry chama `recarregar()`.

**Corretor [A4]**
19. api `negociacao/usecases/IniciarNegociacao.ts:60-67` · caminho da B07 não confere crédito (só `AbrirNegociacaoDireta` barra) · cliente bloqueado no bureau abre negociação · mesma trava.
20. site `corretor/conectadas/InteressesConectada.tsx:69-72,206` · "Agendar visita" em RECEBIDO; API recusa INTERESSE_SEM_CONTATO; catch único para VISITA_NO_PASSADO, VISITA_JA_AGENDADA etc.; motivo de cancelar <3 letras dá ENTRADA_INVALIDA (`visita/usecases/CancelarVisita.ts:15`) · esconder antes do contato, mapear códigos, exigir 3 letras.
21. site `corretor/conectadas/InteressesConectada.tsx:71,170` · "Atender" avança uma etapa por clique: o 2º marca "visita agendada" sem visita · rótulo por passo, não avançar para VISITA_AGENDADA sem visita; api `interesse/usecases/AvancarInteresse.ts:85` receber estado esperado (duas abas avançam 2).
22. site `lib/hub/negociacaoDoCliente.ts:16` + `corretor/conectadas/ImoveisConectada.tsx:138-161` · B16 oferece "Abrir negociação" sem saber o crédito; erro vem por `window.alert`; FALHOU manda "ver em Leads" e ele não está lá · API diz no detalhe se pode abrir; erros inline com o nome do cliente.
23. site `lib/hub/cadastroDeCliente.ts:111` (api `cliente/usecases/CadastrarCliente.ts:201`) · "CPF já cadastrado com outro corretor" também para cliente sem corretor · API separa "sem corretor".
24. api `hub/repositories/DrizzleLeiturasDoHub.ts:683` + site `corretor/conectadas/ImoveisConectada.tsx:66` · B10 lista empreendimento não publicado e deixa negociar unidade dele · filtrar `publicado` e recusar nos usecases.
25. site `corretor/conectadas/ImoveisConectada.tsx:72-91` · sem empreendimento, B10 fica no esqueleto para sempre · estado vazio.
26. site `corretor/conectadas/DocumentosConectada.tsx:407-433` · anexo: todo erro vira "Tente de novo" (DOCUMENTO_JA_ANEXADO, TIPO_NAO_EXIGIDO…); upload ok com `/confirmar` falho nunca se recupera (PUT não sobrescreve) · mapear códigos; se o objeto já existe, ir direto ao confirmar.
27. site `corretor/Documentos.tsx:322` + `catalogo.css:2741` · "Arraste o arquivo" sem `onDrop`: soltar o PDF abre o arquivo na aba e sai do Hub · tratar drop ou tirar o texto.
28. site `corretor/conectadas/DocumentosConectada.tsx:289-300,269` · documentos de negociação anterior viram linhas "Pendente" duplicadas; selo "já saíram do seu acesso" com negociação aberta · agrupar/esconder, selo só pelas vagas.
29. site `dono/conectadas/ClienteConectada.tsx:169-176` · sem renda o card mostra "Faltam: RENDA, …" e o botão abre o anexo, não o Declarar renda · `nomeDoQueFalta` e abrir o diálogo de renda.
30. site `lib/hub/proximoPasso.ts:45` · passo ignora a `pendencia`: documento da 2ª leva devolvido deixa o card em "Com o correspondente" · considerar a pendência.
31. site `corretor/conectadas/DocumentosConectada.tsx:451` · "0 de 7 aprovados" junto de "documentos completos · Documentação anexada" · separar o que falta para sinalizar do contador de aprovados.
32. site `corretor/conectadas/DocumentosConectada.tsx:355` · "Pedir acesso ao Dono" sem retorno; 2º clique SOLICITACAO_PENDENTE_EXISTE vira genérico · "Pedido enviado" + traduzir. (Com o Dono só leitura, confirmar quem aprova.)
33. api `hub/repositories/DrizzleLeiturasDoCorretor.ts:476` + site `corretor/conectadas/ClientesConectada.tsx:48,51` e `LeadsConectada.tsx:63` · carteira corta em 50 e a busca é local, e compara CPF mascarado · buscar no servidor por nome e dígitos.

**Correspondente [A5]**
34. site `correspondente/RegistrarRetorno.tsx:86-89` + `conectadas/RegistrarRetornoConectada.tsx:57` · "Registrar conformidade" da navbar grava inconformidade sem descrição com o texto "Em conformidade" · mesma trava do botão lateral.
35. api `financiamento/entities/ProcessoCaixa.ts:106-109` · conformidade com correção aberta: CONFORME com inconformidade viva; B08 mostra "Corrigido" e "Registrar contrato"; card esconde o contrato · recusar ou fechar a correção junto.
36. api `shared/notificacao/regras.ts:524` · "Corrigido" (`resolver_pendencia`) não avisa o correspondente: processo parado em INCONFORME · regra de notificação.
37. api `financiamento/objects/leitor/UnpdfLeitorDeSimulacaoCaixa.ts:17` · texto na página 2 recusa o PDF (testado com 1 PDF real) · aceitar página 2 (não verificado com outro PDF).
38. site `correspondente/conectadas/ProcessoConectada.tsx:68` · C02 mensagem fixa "Recarregue" para CORRECAO_EM_ABERTO e PROTOCOLO_JA_USADO · mensagens próprias.

**Dono [N6]**
39. api `hub/repositories/DrizzleLeiturasDoHub.ts:758` + site `dono/conectadas/UnidadesConectada.tsx:85-91` · "Bloquear" oferecido a unidade em negociação (409) e motivo "opcional" que a entidade exige (422), via `window.prompt` · só em DISPONIVEL, motivo obrigatório num diálogo.
40. site `lib/hub/formatar.ts:130` · `decimalDigitado`: "342000.50" vira R$ 34.200.050,00 sem aviso · tratar ponto decimal como a metragem.
41. api `estoque/usecases/index.ts:393-398` · editar valor de unidade vendida/reservada sem antes/depois na auditoria · auditar ou travar.
42. api `estoque/usecases/index.ts:287,312,424` · "Publicar/Ocultar no app" filtra por papel CLIENTE que ninguém tem: botão sem efeito · filtrar por `clienteId` ou tirar a promessa.
43. site `dono/conectadas/EquipeConectada.tsx:124-137` + api `equipe/usecases/DesativarUsuario.ts:132` · desativar em 1 clique; correspondente sai com processos presos · confirmação e destino obrigatório.

**Sessão, erros e vazio [N3]**
44. site `lib/hub/api.ts:85` + `app/dwhub/(protegido)/layout.tsx:119` + `EstadoDaTela.tsx:44` · 401/403 sem tratamento: sessão expirada vira loop de "tente de novo"; usuário desativado fica preso em "Não foi possível carregar o seu perfil" sem Sair · 401 → `signOut` + login; 403 → "sem permissão"; botão Sair no estado sem perfil.
45. site `components/hub/Tabela.tsx:80` (+ `dono/Clientes.tsx:82`, `dono/Financiamentos.tsx:121`, `dono/PedidosDoTitular.tsx:120`, `dono/Imoveis.tsx:115`, `dono/Unidades.tsx:127`, `corretor/Leads.tsx:117`, `corretor/Clientes.tsx:106`, `correspondente/VisaoGeral.tsx:96`) · tabela vazia mostra só o cabeçalho · prop `vazio` com frase.
46. api `shared/http/Router.ts:147` · 500 não é logado (o `onError` do App nunca é alcançado): erro de amanhã sem rastro no Render · `console.error` para ≥500.
47. api `shared/utils/HttpError.ts:22` · ZodError do schema de saída responde 400 ENTRADA_INVALIDA, depois do commit · pessoa repete e duplica · saída inválida = 500 com log.

**Textos [N4]**
48. site `corretor/Documentos.tsx:344` · "O correspondente é avisado assim que você anexar" é falso antes da sinalização (avisa os Donos).
49. site `corretor/NovaNegociacao.tsx:36-42` · promete "correspondente atribuído" e "cliente avisado no app": nenhum acontece.
50. site `correspondente/Disponibilidade.tsx:14,23` + `dono/Equipe.tsx:85` · regra de atribuição descrita errada (fase 1D: na sinalização; só o Dono redistribui).
51. site `app/dwhub/sem-permissao/page.tsx:133,150` · promete tentativas "visíveis ao Dono" (não há leitura) e mailto não confirmado.
52. site `corretor/Interesses.tsx:22-27` × `dono/conectadas/jornada.ts:13-21` × `etapas.ts:21-24` · três nomes por estado do interesse · um mapa só.
53. site `dono/VisaoGeral.tsx:175` × `dono/Cliente.tsx:129` × `corretor/NovaNegociacao.tsx:89` · "Abrir negociação" = ver (D01) e criar (B16/B10) · "Iniciar" para criar, "Ver" para abrir.
54. site `lib/hub/leituraDaAuditoria.ts:79` · ~30 ações sem título ("iniciar pdf da simulacao") · completar o mapa.
55. site `correspondente/RegistrarRetorno.tsx:73` + `conectadas/ProcessoConectada.tsx:119` · feminino fixo ("João é avisada") e "no Hub".
56. api `shared/notificacao/regras.ts:260` · assunto "Solicitação administrativa" → "Solicitação ao Dono".

**Carregamento [A7]**
57. site `app/dwhub/(protegido)/layout.tsx:172` · no F5 tudo em fila (sessão → AAL → perfil → 450 ms → leitura da tela) · montar a tela sob a splash.
58. site `components/hub/Esqueleto.tsx:12-15` + `catalogo.css:3268` · 4 cartões/gap diferente dos 3 indicadores reais: pula quando o dado chega. (Forma de esqueleto por tela: ver anexo.)
59. site `components/hub/TelaHub.tsx:18` + `EstadoDaTela` · TelaHub e navbar remontam do esqueleto ao dado: corpo pisca vazio · uma TelaHub só, troca só o corpo.
60. `manterAoTrocar` sem sinal (`dono/conectadas/ClientesConectada.tsx:74`, `corretor/conectadas/ClientesConectada.tsx:32`, `EquipeConectada.tsx:83`, `FinanciamentosConectada.tsx:43`, `LeadsConectada.tsx:47`, `UnidadesConectada.tsx:47`, `InteressesConectada.tsx:122`) · aba nova com a lista antiga · esmaecer com `recarregando`.
61. Diálogos fecham antes de reler (`corretor/conectadas/NegociacaoConectada.tsx:213`, `DocumentosConectada.tsx:259`, `EquipeConectada.tsx:149,173,190`, `dono/conectadas/NegociacaoConectada.tsx:64`, `LeadsConectada.tsx:93`, `InteressesConectada.tsx:204`) · dado velho por um RTT · `await recarregar()` antes de fechar; no 409 dos diálogos da B08, reler.
62. site `app/dwhub/(protegido)/` sem `loading.tsx` nem sinal nos Link · clique em rota `[id]` espera com a tela parada.
63. site `corretor/Imoveis.tsx:92` + `catalogo.css:1304` + api `EstoquePorEmpreendimento.ts:73` · capa sem placeholder e URL assinada nova a cada leitura (salta e rebaixa); na troca de empreendimento, capa nova sobre unidades antigas (`corretor/conectadas/ImoveisConectada.tsx:183`).
64. site `correspondente/conectadas/DisponibilidadeConectada.tsx:55-89` · interruptor liga-volta-liga · otimista ou `await`.

**Celular e acessibilidade [N2]**
65. site `components/hub/Visualizador.tsx:127` · PDF em iframe `blob:` não aparece no Chrome Android (só 1ª página no iOS) — não medido em aparelho · nova aba ou pdf.js no celular.
66. site `catalogo.css:1503,770` · botões do visualizador 17 px e links de ação 22 px · área de toque de 44 px.
67. site `app/dwhub/tokens.css:17` e `catalogo.css:593` · `--text-muted` 3,09:1 e selo warn 3,1:1 · escurecer.
68. site `components/hub/Campo.tsx:27` · erro/ajuda sem `aria-describedby`, sem foco no primeiro inválido.
69. site `catalogo.css:659` · abas + busca vazam 60 px na A07 a 1280 px; B02 e D04 a 1024 px · `flex-wrap` e busca flexível.

## P2 — acabamento

- **A4** Pós-contrato cai em ACOMPANHAR ("financiamento em andamento") · `lib/hub/proximoPasso.ts:60`. Rótulos do card ≠ B08 ("Contrato assinado" × "Registrar contrato assinado") · `dono/conectadas/ClienteConectada.tsx:215`. "Voltar" da B07 sempre a /interesses e estoque sem `?cliente=` · `NovaNegociacao*.tsx:115,140`. "Ver imóvel" genérico · `ClienteConectada.tsx:333`. Key repetida na fila da B01 · `corretor/conectadas/VisaoGeralConectada.tsx:93`. Filtro divergente B01×B02 · `DrizzleLeiturasDoCorretor.ts:130 vs 290`. Encerrar lead sem tela · api `lead/handlers/internal.ts:40`. "Faltam: Contracheque" sem quantidade · `DrizzleLeiturasDoCorretor.ts:818`. HEIC/JFIF sem aviso, upload sem progresso/cancelar · `corretor/Documentos.tsx:314`, `DocumentosConectada.tsx:407`. Texto "Formal pede dois contracheques" para Informal · `corretor/Documentos.tsx:260,271`. Renda > R$ 21 mi vira 500 · `lib/hub/rendaDeclarada.ts:32`. Contador da aba Documentos conta tudo · api `DrizzleLeiturasDoHub.ts:305`. Selo de acesso sem negociação · `DocumentosConectada.tsx:455`. ENVIANDO aparece "Em revisão" sem negociação · `DocumentosConectada.tsx:113`. Aviso de desistência sem confirmação e reenviável · `corretor/conectadas/NegociacaoConectada.tsx:213`. Nota da troca contraditória · `DialogosDaNegociacao.tsx:139`. Aceite com documento faltando: card diz que trava, B08 deixa · `lib/hub/acoesDaNegociacao.ts:53` (decisão de produto). Cliente com negociação cancelada: aba diz "ainda não tem negociação" · api `DrizzleLeiturasDoHub.ts:330`.
- **A5** Simulação registrável em qualquer etapa pela URL · api `ProcessoCaixa.ts:85`. "Registrar conformidade" sem olhar `acoes` · `correspondente/Processo.tsx:88`. TRANSICAO_DE_PROCESSO_INVALIDA como "confira os valores" · `RegistrarRetornoConectada.tsx:62`, `CadastrarSimulacaoConectada.tsx:138`. "Sem resposta há N dias" eterno · `ProcessoConectada.tsx:35,128`. "Ver todos" de Conformidade não troca de aba · `Processo.tsx:173`. `naEtapaDesdeEm` zera · api `DrizzleLeiturasDoCorrespondente.ts:342`. Tempo médio com rótulo errado · `:470`. Download no Safari (`revokeObjectURL` imediato) · `DocumentoConectada.tsx:44`. Fila/clientes/auditoria em 50 sem aviso · api `DrizzleLeiturasDoHub.ts:269,641,972`.
- **N6** Foto >50 MB vira "Tente de novo"; erros em paralelo se sobrescrevem · `FormularioDeEmpreendimentoConectada.tsx:129`. Convite com falha de e-mail após commit · `EquipeConectada.tsx:175`. Reconvidar desativado · `lib/hub/dono.ts:123`. "Autorizar" acesso (LGPD) em 1 clique e recusa por `window.prompt` · `lib/hub/acoes.ts:11-17`. "Último acesso" = última ação · api `DrizzleLeiturasDoHub.ts:781`. "0 clientes" ao pedir destino · `EquipeConectada.tsx:250`. Aviso de desistência sem "Manter venda" · api `DrizzleLeiturasDoDono.ts:48`. A06 diz "unidade bloqueada" após cancelar · `dono/Negociacao.tsx:52`.
- **N3** Listas fora de tabela sem vazio (B01, B11, bloqueadas, C02 "Ver todos os 0", A12). Códigos faltando em `lib/hub/errosDaNegociacao.ts:9`. Alertas/Disponibilidade usam o mapa da negociação ("Escreva o motivo") · `AlertasConectada.tsx:76`. 404/403 de leitura como falha de carga · `EstadoDaTela.tsx:26`. Liberar lead / registrar contato sem mapa · `LeadsConectada.tsx:45,95`. `JSON.parse` de 502 HTML · `lib/hub/api.ts:84`. Senha do convite >72 · `app/dwhub/convite/[token]/page.tsx:52`. SOLICITACAO_CORROMPIDA vira 500.
- **N4** Cinco nomes para "anexar"; "Não está em conformidade" × "Não conforme" na A07; quatro nomes para devolver documento; alertas ≠ e-mail; "Criada por o correspondente"; "entregue por whatsapp"; `join(' e ')`; "Convidar usuário" × "Convidar pessoa"; "Bloqueada para este cliente" × "Em negociação"; "há 2 d" × "há 2 dias"; placeholders e marca (DW HUB/DW Hub/DW Aprova); "expira em 30 minutos" × `otp_expiry 3600`; "Caixa Econômica" no termo do titular (api `titular/objects/textos.ts:5`, fora do Hub).
- **A6** `temNotificacao: true` fixo em 35 telas: bolinha do sino sempre acesa · passar `false` até a G02.
- **A8** Diálogo sem saída animada · `Dialogo.tsx:94`; diálogos à mão sem animação (`DialogosDaNegociacao.tsx:47`, `DesativarCorretor.tsx:28`, `Visita.tsx:63`, `Leads.tsx:188`, `UnidadeTomada.tsx:33`, `correspondente/Documento.tsx:138`); sublinhado das abas sem transição e conteúdo seco (`catalogo.css:688`, usar `layoutId` como `Navbar.tsx:107`); miniaturas piscam (`dono/Imoveis.tsx:183`); galeria sem prévia por arquivo (`FormularioDeEmpreendimento.tsx:264`); formulários semeados em `useEffect` piscam o esqueleto.
- **N2** Seletor sem teclado · `Seletor.tsx:63`; abas sem padrão ARIA · `Abas.tsx:25`; diálogo sem `aria-describedby` e id fixo · `Dialogo.tsx:106`; body rola por trás do diálogo; diálogo colado nas bordas a 390 px.
- **Correção ao rascunho:** o Hub já respeita `prefers-reduced-motion` (`app/dwhub/(protegido)/layout.tsx:170` com `MotionConfig reducedMotion="user"`; `catalogo.css` 2116, 3386, 3441, 3609).

## Anexo A7 — forma do esqueleto por tela

- A01 Dono (`dono/conectadas/VisaoGeralConectada.tsx`): cabeçalho; 3 indicadores; esq. 2 painéis de pendência; dir. 460 "Pedidos do titular" 3 linhas.
- B01 corretor (`corretor/conectadas/VisaoGeralConectada.tsx`): cabeçalho c/ seletor; 3 indicadores; painel 6 linhas (avatar 40, 2 textos, hora, selo).
- C01 correspondente (`correspondente/conectadas/VisaoGeralConectada.tsx`): cabeçalho c/ seletor; 3 indicadores; tabela 6 col × 8.
- A03 Clientes Dono/correspondente (`dono/conectadas/ClientesConectada.tsx`): abas c/ contagem + busca; tabela 7 col × 8, selo na última. B04 corretor: igual, última col. contato.
- B02 Leads: abas + busca; tabela 6 col c/ link. B11 Interesses: faixa de regra; painel 5 linhas (avatar, 2 textos, hora, 2 links).
- B10 Imóveis corretor: capa 180 px; abas + busca; grade 6 cartões. A09 Imóveis Dono: 3 indicadores; tabela 8 col c/ miniatura 64×44; painel bloqueios. A10 Unidades: cabeçalho de entidade; tabela 7 col.
- A11 Equipe, Financiamentos, A15 Pedidos do titular: 3 indicadores; abas + busca; tabela 6 col (Equipe com avatar 34). A16 Pedido: entidade; esq. histórico 5; dir. 420 2 × 5 pares.
- A12 Auditoria: barra 5 seletores + contagem; painel 8 eventos.
- A04/B16 Cliente: entidade (avatar 56); 7 abas; esq. linha do tempo 7; dir. 400 próximo passo + quem cuida + 5 pares.
- A06 Negociação Dono: entidade; esq. linha do tempo; dir. 420 5 pares. B08 corretor: entidade; abas; esq. linha do tempo; dir. 400 financiamento (embutida sem cabeçalho; `soFinanciamento` só a coluna).
- B07 Nova negociação: faixa amarela; esq. 3 opções; dir. 420 4 passos + 2 botões. B09 Documentos: faixa de prazo; esq. checklist 7 (ícone 36, 2 textos, selo, link); dir. 440 renda.
- Abas Interesses/Visitas/Histórico (`dono/conectadas/AbasDeLeituraConectadas.tsx`): painel 4 linhas; Histórico sem pílula.
- C02 Processo: entidade; abas; esq. linha do tempo; dir. 400 "O que fazer agora" 3 botões + Conformidade 3. C03/C07: esq. a folha que já brilha do Visualizador; dir. 400 decisão + 4 pares. C04: esq. área de envio + campos em pares; dir. 420 simulações. C05: esq. 2 opções + 2 linhas; dir. 420 3 consequências. C06: 3 indicadores; esq. 2 interruptores + 3 linhas; dir. 440 barras.
- G04 Alertas: esq. 6 interruptores; dir. 400 2 rádios. G05 Regras: esq. 2 painéis (4 e 2 campos); dir. 420 4 interruptores.
- Formulário de empreendimento: esq. 4 × 2 campos + galeria 3 imagens 4:3; dir. 420 passos. Unidade: esq. 3 × 2 campos.
- B14 e G06: não leem API. Guard de papel: navbar-fantasma de 64 px (hoje o corpo pula).
