---
name: revisar-pr
description: Revisa uma PR ou o diff da branch atual com o olhar do Codex, pela lista do que ele já pegou neste repo (P1/P2). Use antes de abrir PR, quando o Codex não estiver disponível, ou quando pedirem "revisa", "review", "faz o papel do Codex".
---

# Revisar PR com o olhar do Codex

O Codex (`chatgpt-codex-connector`) revisava toda PR deste repo e pegava bug de verdade: nas 7 PRs
de 28/09 (#97, #101, #102, #103, #105, #106, #107) foram 22 achados — e a varredura de feedback
de clique do mesmo dia somou mais seis, e quase todos foram
corrigidos. Quando ele não está disponível, esta é a lista para fazer o mesmo trabalho à mão. Cada
item diz **o que procurar** e **onde já aconteceu**, para você ver o padrão no código.

## Quando rodar: 10 minutos de Codex, depois esta skill

Modelo de trabalho combinado pelo Pablo em 30/09, com o Codex e o Strix sem cota:

1. **Depois de cada push numa PR, vigie a PR** atrás de review do Codex: reviews, comentários de
   linha e da conversa, pela API do GitHub (`/pulls/N/reviews`, `/pulls/N/comments`,
   `/issues/N/comments`). Anote a hora do push.
2. **Se o Codex revisar em até 10 minutos, trate os achados dele.** Esta skill fica como complemento.
3. **Se em 10 minutos ele não revisou**, ou respondeu "You have reached your Codex usage limits",
   rode esta skill no diff da PR e corrija o que procede, como em "Como rodar" abaixo. Publique a
   revisão como comentário na PR, com cada achado ligado ao commit que o corrigiu ou com a
   justificativa de ficar.
4. **Nunca escreva "@codex" em comentário.** Os comentários saem pela conta de quem pediu, e a
   menção dispara uma review que gasta a cota do P.O. Quem chama o Codex é o P.O.
5. Uma segunda leitura com o `/code-review` (bugs de correção) complementa esta lista. Cada achado
   dela é só candidato até ser reproduzido.

Por que existe: em 30/09 as PRs #193, #194 e #197 receberam só o aviso de cota do Codex. O lote não
podia parar esperando por ele, e mergear sem revisão nenhuma não era opção.

## Como rodar

1. Pegue o diff: `git diff origin/main...HEAD` (ou o da PR). Leia cada arquivo inteiro onde o diff
   mexe em regra, não só as linhas do diff: metade dos achados estava na interação com o código ao
   lado.
2. Passe a lista abaixo **por seção que o diff toca** (API, tela, CSS, teste). Para cada suspeita,
   **reproduza antes de afirmar**: um teste, um E2E ou o caminho concreto de dados. O Codex só
   reportava o que conseguia descrever como cenário ("se X, então Y quebra").
3. Classifique como ele:
   - **P1**: quebra regra de negócio, auditoria, segurança ou deixa o usuário sem saída.
   - **P2**: comportamento errado num caso real, mas contornável.
   - Estilo e gosto não entram.
4. Corrija o que procede, com teste que falharia sem a correção, num commit
   `fix: address the review of #N`. O que fica como está leva uma linha de justificativa no próprio
   thread (ver #101, "dois reenvios simultâneos": fica, porque a DW tem um Dono só).

## A lista

### 1. Transação, concorrência e efeito externo (API)

- **Efeito externo depois do commit que já invalidou algo.** Se o usecase troca uma credencial
  (token, link) e *depois* manda o e-mail, uma falha no envio deixa o link antigo morto e o novo
  sem destinatário. Envie dentro da transação (com timeout) ou só invalide depois da entrega.
  *#101, `ReenviarConvite`.*
- **Trava de linha pela metade.** `FOR UPDATE` num caminho só não serializa nada: todo caminho que
  lê e grava a mesma linha precisa da mesma trava. O repositório tinha `findByTokenHashParaAtualizar`,
  o comentário dizia que o aceite usava, e o aceite não usava. *#101, `AceitarConvite`.*
- **Duas requisições iguais ao mesmo tempo.** A trava as enfileira, mas as duas executam. Veja se
  a segunda precisa ser deduplicada ou se o efeito duplo é aceitável (e diga por quê). *#101.*
- **Etapa esperada conferida sem trava.** O `de` que recusa a aba velha só vale com a linha travada
  até o commit: lida sem `FOR UPDATE`, as duas abas passam a checagem e a última gravação
  sobrescreve a primeira ("escolheu a unidade" × "agendar visita"). Todo caminho que muda a etapa
  lê pela leitura travada (`findByIdTravado`). Confira a ordem das travas: quem também escreve na
  linha de outro (o `encerrarConcorrentes`) e trava a sua primeiro fecha um deadlock com o vizinho;
  ali serialize pelo recurso comum (a unidade, o índice) e trave o seu depois, conferindo de novo.
  *#133, `AvancarInteresse`, `AgendarVisita` e `IniciarNegociacao`.*
  O comentário que justifica a ordem ("a mesma do `CancelarNegociacao`") se confere no código do
  vizinho citado: o `CancelarNegociacao` trava o processo antes da negociação, não o contrário, e o
  argumento contra o deadlock era outro (o financeiro nunca trava o processo). Conte também a FK: o
  `INSERT` na filha toma KEY SHARE na linha mãe. *#184, `carregarFinanceiro`.*
- **Liberar mais do que o necessário.** Para abrir uma vaga, abandone um (o mais antigo), não todos
  os que estão no caminho: o outro envio ainda pode terminar, e o confirmar dele falharia. *#133,
  contracheque em `IniciarAnexo`.*
- **Atalho que pula as regras do caminho normal.** Um usecase novo que chega ao mesmo estado por
  outro caminho (abrir negociação direto) tem que validar tudo o que o caminho longo valida:
  elegibilidade de crédito, jornada bloqueada, lead aberto. *#97, `AbrirNegociacaoDireta` ×
  `LiberarContinuacao`.*
- **Volta de etapa que separa o que antes andava junto.** Quando uma ação volta o processo para uma etapa
  sem o dado que essa etapa pressupõe, a ação seguinte da etapa passa a valer sobre o dado velho. O
  "Refazer simulação" voltava a `SIMULACAO` sem a simulação nova (ela entra depois, pela C04), e a B08
  oferece o aceite pela etapa: o corretor aceitava de novo os números que o banco tinha mudado. Antes, a
  simulação nova e a volta eram uma escrita só. Ao separar, a ação seguinte confere o que falta (aqui, a
  ordem dos eventos na trilha, e não relógios de tabelas diferentes). *#215, `RegistrarAceiteDaSimulacao`.*
- **Porta nova que cria o estado que a trava lê como "liberado".** Uma trava que deduz o crédito de
  um sinal indireto ("sem jornada = nada a esperar") vale só enquanto só o caminho antigo cria esse
  estado. O "Novo lead" da B01 cria cliente do Hub sem jornada e sem consulta: o
  `exigirCreditoLiberado` o deixava negociar na hora, sem crédito e sem liberar o lead. Ao abrir uma
  porta de criação, procure as travas (e as leituras que as espelham, como o `credito_pendente`) que
  leem o estado que ela produz. *Task 18, `CadastrarLeadPeloHub` × `exigirCreditoLiberado`.*
- **Trava que confere a existência de algo que outro caminho cria sem a mesma trava.** "Sem lead
  vivo, negocia" lido num `SELECT` simples, e o `AbrirLead` criando o lead sem travar nada em comum:
  as duas transações veem "nada" e as duas confirmam. Os dois caminhos travam o mesmo recurso (a
  linha do cliente, `findByIdForUpdate`) e cada um confere o outro depois da trava (o `AbrirLead`
  recusa cliente que já negocia). Teste determinista: um lado numa transação aberta de fora, o outro
  começa no meio. *#151, `exigirCreditoLiberado` × `AbrirLead`.*
- **Efeito novo de um resultado só no caminho que motivou.** Quando o resultado de algo assíncrono
  passa a mexer em outro agregado (o crédito aprovado libera o lead), ponha o efeito onde o resultado
  é aplicado para todos os chamadores (cadastro, "Tentar de novo" e a rotina que reconsulta), e
  confira o que cada um tem para gravar: a rotina não tem sessão, e a liberação exige autor
  (`responsavelId` = quem declarou a autorização). *Task 18, `AplicarResultadoDeCredito`.*
- **Efeito automático que pula e deixa beco.** Quando o efeito automático pula um caso (o crédito
  aprovado não libera o lead encerrado), siga o caso até o fim: reaberto, o lead não se liberava (a
  jornada já saíra do bloqueio, e `liberadaPeloCorretor` recusava) e a trava de negociação o segurava.
  Todo "pula" precisa de uma saída manual que aceite o estado que ficou (`jornadaJaLiberada`). E todo
  caminho que aplica o resultado (o app também, sem sessão) passa quem responde pelo efeito.
  *#158, `LiberarContinuacao` e `AvaliarCreditoDaJornada`.*
- **Trava "nenhum outro aberto" que conta o irmão do mesmo tipo.** A eliminação de um lead recusava a resposta com outro
  pedido dele em aberto, e a segunda eliminação da mesma pessoa contava como "outro": as duas se recusavam, e a única saída
  era recusar uma, sem motivo que servisse. Quando a trava exige "nenhum outro", teste dois iguais. Aqui a decisão foi
  responder junto as outras eliminações (D-35). *Vigia na #421, `ResponderPedido.apagarOLead`.*
- **Ação que trava a sua linha e depois as irmãs.** A resposta travava o seu pedido e só então os outros do lead: duas
  respostas ao mesmo tempo, uma em cada eliminação, davam 40P01. Quem vai mexer em todas as irmãs trava todas primeiro, numa
  ordem fixa, e só depois lê a sua com trava. *#421, `ResponderPedido.travarOLead`.*
- **Leitura sem trava antes de gravar outro agregado.** Quem lê o lead a partir do cliente para mudá-lo
  (o crédito aprovado) trava a linha (`findByClienteIdForUpdate`), na ordem jornada → lead, senão um
  "Encerrar" simultâneo some. *#158, `AplicarResultadoDeCredito`.*
- **Estado deixado para trás pelo atalho.** O que o fluxo normal encerrava (visita `AGENDADA`,
  lembretes pendentes) continua vivo se o atalho pular a etapa: aparece na fila e dispara
  notificação obsoleta. Encerre na mesma transação ou recuse até resolver. *#97.*

- **Quem passa adiante só vê o que já está gravado.** A saída de alguém (correspondente, corretor)
  trava a linha dele e leva o que encontra; a escolha que atribui trabalho novo a essa pessoa lê a
  fila sem trava e grava depois. Uma saída que termina no meio deixa o trabalho novo com a conta
  inativa. Quem escolhe trava o escolhido para leitura (`findByIdCompartilhado`) e reconfere, como a
  `EscolherCorretor`. *Telas do Dono, `EscolherCorrespondente` × `DesativarUsuario` (item 43).*
- **FK conta como trava.** Gravar uma coluna que referencia `usuario` toma `FOR KEY SHARE` na linha
  dele; um usecase que trava o usuário antes e o lead depois inverte a ordem de quem trava o lead e
  grava o FK. A triagem travava o lead e gravava `triada_por`; a saída do correspondente travava o
  usuário e devolvia as triagens (UPDATE no lead): deadlock. Quem grava o FK lê o usuário com
  `findByIdCompartilhado` antes do lead, na ordem da saída. *#187, `TriarLead` × `DesativarUsuario`
  e `EditarPermissoes`.* A notificação também é FK: o que `derivarNotificacoes` grava depois do
  `auditar` pede `KEY SHARE` no destinatário, depois de toda trava que o usecase já segura. Travar a
  pré-análise mesmo quando nada mudava fez o reenvio de documento (trava a `pre_analise`, avisa o
  correspondente) cruzar com a saída dele (segura o `usuario` `FOR UPDATE`, atualiza a `pre_analise`).
  Quem segura `usuario` para mudar coluna que não é chave usa `FOR NO KEY UPDATE`, que não bloqueia
  o `KEY SHARE` de FK e continua conflitando com o `FOR SHARE` de quem confere "ativo". *Task 106.5,
  `ConfirmarDocumentoDoOnboarding` × `DesativarUsuario`.* Ao enfraquecer uma trava, troque também as
  mais fortes que a mesma transação pede depois na mesma linha: o `travarGerentesAtivos` ficou em
  `FOR UPDATE`, e a saída de um Gerente subia de modo depois do `NO KEY UPDATE`, com um `KEY SHARE` de
  aviso entrando no meio. *Task 106.5, 3ª rodada.*
- **O trigger da carteira é uma trava escondida.** `exigir_corretor_ativo` e `exigir_responsavel_ativo`
  (migrations 0038, 0055 e 0078) fazem `SELECT … FROM usuario … FOR SHARE` em todo `INSERT`/`UPDATE` de
  `corretor_id` e `responsavel_id`. Quem trava o cliente antes de gravar o dono inverte a ordem usuário → cliente
  da saída de carteira (`TransferirCarteira`, `DesativarUsuario` com destino) e dá 40P01. Trave a linha do usuário
  que vai em `corretor_id` (`findByIdCompartilhado`) antes do cliente. Vale para o `RegistrarInteresseDoCorretor`
  da gerente (novo) e, pelo `exigirCreditoLiberado`, para o `IniciarNegociacao` e o `AbrirNegociacaoDireta`
  (antigos). *#349 (task 118), `RegistrarInteresseDoCorretor`, `IniciarNegociacao`, `AbrirNegociacaoDireta`.*
- **O inventário de "quem trava o cliente" esquece o helper.** A spec listava os caminhos que travam o
  cliente (`DeclararRenda`, `AbrirLead`, `CorrigirDados`) e concluía que nenhum travava negociação
  depois — mas o `exigirCreditoLiberado`, chamado por `IniciarNegociacao` e `AbrirNegociacaoDireta`,
  trava o cliente `FOR UPDATE` e então espera o índice único da negociação viva e a unidade. O
  cancelamento pela parcela segurava essas duas e só no fim, pelo FK do `INSERT` do follow-up, pedia
  KEY SHARE no cliente: deadlock. Ao inventariar travas de uma linha, procure por `travar(`,
  `.for(` e `ForUpdate` também nos helpers compostos, não só nos usecases; e quem vai gravar FK para
  uma linha que outros travam primeiro toma a trava dela (`FOR KEY SHARE`) no começo. Prove com
  corrida: um lado num portão depois das próprias travas, o outro numa transação de fora que trava
  a mãe e esbarra no que o primeiro segura. *#191, `CancelarNegociacao` × `exigirCreditoLiberado`.*
- **Escrita que a lista não mostra mais.** Toda lista tem uma régua (a fila do Gerente: não encerrado,
  sem negociação viva); a escrita que vem de uma linha dela (delegar a triagem) confere a mesma régua
  com a linha travada, ou a tela velha grava num registro que já saiu da lista — e o que ela grava
  (a delegação) fica onde ninguém o vê. Recuse com 409 que a tela trata como linha velha (relê e
  fecha). *#187, `DelegarTriagem` e `TriarLead` × `NA_FILA_DO_GERENTE` (`exigirNaFilaDoGerente`).*
- **Leitura que vira `publico`.** O `Handler` deixa de barrar e a decisão passa ao `handle`: confira
  (a) a mesma classe em outra rota (`/empreendimentos-admin` usa o mesmo usecase), (b) quem obtém a
  credencial nova (o token de cliente sai do `IdentificarCliente` para qualquer CPF válido: é quase
  anônimo), (c) a conta da equipe desativada ou sem perfil, que o middleware deixa anônima, e (d) o
  filtro por id conhecido (`/:id/unidades` do oculto). Prove com os dois middlewares de identidade de
  verdade, não com o `ctx` montado à mão. *Telas do Dono, estoque do app (item 42).*
- **Log de erro com dado pessoal.** Logar `error.stack` não é neutro: o `DrizzleQueryError` põe na
  mensagem `params: ...`, os valores da query (CPF, e-mail, nome de quem se grava), e o erro do `pg`
  ecoa o valor recusado entre aspas. Todo log de erro passa por `erroParaOLog` (`shared/log/`), que
  tira os dois e mascara CPF e e-mail. E o `stack` do `ZodError` do Zod 4 é só "ZodError": quem quer
  saber o campo lê `issues`. *Erros, vazio e sessão, log de 5xx no `Router`.*
  Vale fora do `Router` também: `console.error('...', { erro })` imprime o objeto inteiro, com a
  `cause`, e a causa do erro do Resend cita o destinatário. O `onError` do App, o despacho das
  notificações, as rotinas e o convite logavam o erro cru; e o resumo diário logava o e-mail de quem
  recebe no lugar do id. Procure `console.error` com `erro` sem `erroParaOLog` e campo com e-mail no
  objeto do log. *Task 49.*
- **Checar alcance antes da trava e usar o valor depois.** O que foi lido antes de esperar a trava pode
  ter mudado — reler depois de travar. O `IniciarNegociacao` conferia o interesse do corretor antigo sem
  trava, esperava o cliente travado pelo aceite do envio, e abria a negociação em nome de quem já não era
  o responsável. O mesmo vale para o `FOR UPDATE OF lead` com join no cliente: a linha travada volta
  relida, a do join não — uma consulta nova depois da trava. E o relógio: a hora lida antes das travas
  gasta o prazo de quem esperou (o envio nascia com parte dos 5 minutos gastos, o aceite passava depois
  do prazo). *#189, `IniciarNegociacao`, `AbrirNegociacaoDireta`, `DrizzleLeadRepository.findById`,
  `EnviarLead`, `AceitarLead`.*
- **Trava forte num pai que outro caminho referencia por FK.** `FOR UPDATE` no cliente conflita com o
  `KEY SHARE` que a FK de um filho novo (a visita) pede; se quem trava o pai depois escreve no irmão que o
  outro já travou (o interesse), é deadlock. Quem reescreve o pai sem mudar a chave trava com
  `FOR NO KEY UPDATE`, que ainda serializa com o `FOR UPDATE` dos outros caminhos. *#189, `AceitarLead` ×
  `AgendarVisita`.*
- **`UPDATE` em lote nos filhos de outro agregado, com o pai já travado.** Mover as linhas que apontam para
  um registro (os pedidos do titular do lead, os envios) é travar cada uma delas: se outro caminho trava o
  filho e depois o pai (a correção do contato trava o pedido e depois o lead), quem trava o pai e depois faz o
  `UPDATE ... where lead_id` fecha o círculo. Trave os filhos antes do pai (`select ... for update`), na ordem
  do outro caminho, e prove com a transação de fora segurando o filho. *Task 75, `VincularLeadAoCliente` ×
  `CorrigirDados` (`travarDoLead`).*
- **Régua conferida no começo da passada e o relógio que anda dentro dela.** A pausa automática ("perdeu 2 seguidos") era
  conferida antes do laço dos leads; o segundo envio, criado no meio da passada anterior, vencia alguns milissegundos depois
  da conferência, e um lead mais adiante no mesmo laço ia ao corretor que já tinha perdido os dois, e esperava 5 minutos à
  toa. A régua que tira alguém da escolha vale também onde se escolhe, no relógio de cada passo (`perdeuSeguidos` nos
  `candidatos`). Prove com um `Relogio` que anda entre as leituras da mesma passada. *Revisão antes de abrir a PR da
  esteira automática, `RodarDistribuicao`.*
- **`SKIP LOCKED` lido como "não existe".** A passada travava os corretores com `FOR SHARE SKIP LOCKED` e contava quem
  voltava: o corretor de linha travada por outra transação (a pausa da gerente, a desativação) sumia da lista, e a passada
  lia "acabaram os corretores" e devolvia o lead à gerente com 1 de 3 tentativas. O que o `SKIP LOCKED` pula é "agora não",
  nunca "ninguém": leia a lista sem trava, trave depois, e marque quem ficou de fora como travado (espera a próxima
  passada). Prove com uma transação de fora segurando a linha (`FOR NO KEY UPDATE`). *Review do Gabriel na #439, item 6,
  `DistribuicaoRepository.candidatos`.*
- **Fusão que apaga um lado leva o estado dele em cascata.** O vínculo com fusão passava os envios do lead da captura ao
  lead do cliente e apagava o da captura; a passagem dele na distribuição ia junto pelo `ON DELETE CASCADE`, e o lead
  saía da distribuição sem envio, sem devolução e sem aviso. Antes de apagar o lado que some, liste toda tabela com FK em
  cascata para ele e decida o que passa ao lado que fica. *Review do Gabriel na #439, item 5,
  `VincularLeadAoCliente` → `DistribuicaoRepository.passarAoLead`.*
- **Fusão que apaga um lado deixa a trilha no id que sumiu.** Passar as linhas com FK ao lado que fica não basta: os
  eventos da auditoria do lado que some ficam com o id dele (a trilha não se reescreve), e toda leitura que pergunta
  "a gerente tirou este envio?", "ela moveu este lead?", "já houve contato?" por `entidade_id = <lead>` perde o que
  aconteceu antes da fusão (o aceite dizia `ENVIO_EXPIRADO`, o lead movido por ela voltava à distribuição, o contato
  feito não encerrava a cobrança). E a linha de estado do lado que fica, reaberta pela fusão, apaga o que ela provava
  (o `DEVOLVIDO` da N1). Siga a fusão na leitura pelo evento do vínculo, que guarda o id absorvido
  (`leadsDaFusao`, recursivo), e procure com `grep entidade_id = ` todo leitor da regra, nos dois lados da fusão.
  *Revisão 2 da #439 (N4–N6), `naoDavaParaAceitar`, `retiradoPelaGerente`, `matricular`, `cobranca`.*
- **"O último" desempatado por uuid aleatório.** Ordenar pela hora e desempatar pelo id põe dois
  registros do mesmo milissegundo em ordem ao acaso: o mais velho passa por último. Ordem de nascimento
  é do banco (identidade). *#189, `envio_de_lead.ordem`.*

- **Rede dentro da transação.** O avesso do primeiro item: mandar o e-mail com a transação aberta segura a
  conexão e as travas enquanto o provedor demora (sem prazo, para sempre), e o e-mail entregue antes de um
  rollback leva um código que nunca verifica. Grave, faça o commit, entregue depois com prazo (`entregarCodigo`),
  e diga o que acontece quando a entrega falha. *#269, `enviarCodigoDoDesafio`.*
- **Rede "depois do commit" com a transação de quem chama.** O `withTransaction` reusa o `ctx.tx`: no usecase aninhado, o
  fim do callback não é o commit, e o envio logo abaixo sai antes dele; um rollback apaga a linha do que já foi à pessoa.
  Usecase que fala com a rede depois de gravar recusa rodar com `ctx.tx` (`ENVIO_DENTRO_DE_TRANSACAO`). *Codex na #412,
  `EnviarMensagem`; o `Responder` tinha o mesmo.*
- **Auditoria que diz "feito" gravada antes do efeito externo.** O evento entra na transação, o envio vem depois e pode
  falhar: a A12 dizia "Duda respondeu" de uma mensagem que nunca saiu. O título diz que é a tentativa, e a entrega fica
  onde o resultado é gravado (o `id_externo` da mensagem). *Codex na #412, `enviar_mensagem`.*
- **Formato desconhecido descartado em silêncio.** O webhook respondia 200 à mensagem que não sabia ler, sem gravar nem logar:
  no teste real, igual a "não chegou". Quem descarta o que não entende deixa uma linha por pedido, montada de uma lista fechada
  de nomes, e nunca com valor ou nome de campo vindo do corpo. *Vigia na #423, `webhookDoInstagram`.*
- **Ferramenta da IA que muda o estado e a IA cala.** O laço executa `barrar` ou `sem_interesse` na última volta e acaba sem
  texto: a conversa fecha, e a pessoa não recebe nada. A última volta é só para responder (`tool_choice: none`), e rodada
  sem texto não grava a mudança de estado: a equipe assume, com o texto fixo. *Codex na #413, `Responder`.*
- **Teto de custo contado pelo que ficou gravado.** A rodada que desiste e a que o provedor recusou pagam a IA e não deixam
  linha: 45 rodadas, 45 chamadas, 0 no teto. Conte a chamada que custa, no momento em que ela vai sair. *Vigia na #413,
  `Responder.cabeNoTeto`.*
- **Erro de depois do envio lido como falha do envio.** O mesmo `try` em volta de mandar e de gravar o id: o `UNIQUE` na
  gravação apagava as partes seguintes de uma mensagem que tinha saído. Um `try` para cada passo. E o efeito que depende da
  entrega ("já perguntei") só se grava depois dela. *Vigia na #413, `despachar` e `contarTentativa`.*
- **Dois avisos do mesmo fato, em qualquer ordem.** O eco chega antes da resposta do envio e é lido como de outra pessoa. O
  segundo aviso, quando vem com o mesmo id, desfaz o que o primeiro causou e reaplica o que chegou de verdade depois.
  *Vigia na #413, `despachar.confirmar`.*
- **Linha achada por um índice e usada depois, sem trava, enquanto outro caminho a apaga.** O `capturar` achava o lead pelo
  telefone (`onConflictDoNothing` e depois um `select`), e a fusão (`fundir`) o apagava antes de a conversa gravar a FK: 23503
  e a rodada inteira no chão. Quem lê para depois referenciar trava a linha (`FOR NO KEY UPDATE`), e, se ela sumiu enquanto a
  leitura esperava, tenta de novo. Prove com uma transação de fora que trava e apaga. *Vigia no plano da entrega 5,
  `DrizzleLeadRepository.capturar`.*
- **Orçamento conferido em linhas diferentes.** A trava de linha não serializa quem conta "quantos deste CPF"
  e grava cada um no seu registro novo: cinco pedidos leem a mesma contagem e passam todos. Trave a chave comum
  (`pg_advisory_xact_lock` pelo hash) antes de contar. *#269, envios do código.*
- **Janela contada pela hora do último evento.** Um contador acumulado numa linha com só a hora do último
  envio dá essa hora a todos os anteriores, e a janela de uma hora vira "uma hora desde o último". Cada evento
  com a sua hora, numa linha própria. *#269, `envio_do_codigo`.*
- **Cota reservada e não devolvida.** O teto que conta antes de saber se a coisa nasce (o cliente que já
  existia, a transação que desfez) gasta vaga à toa. Não reserve para o que já existe, e devolva no `finally`
  o que não se usou. *#269, `VerificarCodigo` × `LimiteDeIdentificacao`.*
- **Revogação que não alcança o token já emitido.** Revogar a sessão no banco não derruba um JWT que só
  confere assinatura e `sub`. O token leva a sessão (`sid`) e quem identifica confere que ela está viva.
  *#269, `verificarClienteDaSessao`.*
- **Tabela que só cresce.** Toda renovação que grava uma linha nova precisa de quem apague a vencida.
  *#269, `apagarVencidasDoCliente`.*
- **Consentimento conferido só na porta, e não onde a credencial sai.** O `IdentificarCliente` exigia o aceite
  vigente dos termos, mas o `VerificarCodigo` emitia o token para o desafio aberto com a versão velha ou sem aceite
  (os de antes da 0074), e o reenvio estendia o prazo. A condição que libera a credencial é conferida no passo que
  a emite, depois de travar a linha e antes de contar tentativa. *Codex na #272, `VerificarCodigo` →
  `TERMOS_DESATUALIZADOS`.*
- **Régua lida sem trava na transação que decide por ela.** O `conferirLevas` lia a renda e o estado civil com
  `findById`: com a declaração em voo (`FOR UPDATE`, ainda sem commit), a análise conferia a leva da renda velha e
  passava sem o extrato que a nova pede. Quem decide pelo perfil o lê com trava: `findByIdCompartilhado` (`FOR
  SHARE`) espera quem reescreve e não segura o filho novo da FK, que pede só `KEY SHARE`. Procure todo caminho
  que decide pela mesma régua: a sinalização (`SinalizarDocumentacaoAnexada`) tinha o mesmo, e abria o processo sem
  os contracheques da renda nova. *Codex na #297, `conferirLevas`; a sinalização, na revisão da mesma PR.*
- **Apagar o pai quando a última filha sai, sem travar o pai.** A rotina conta as mensagens, vê zero e apaga a conversa;
  a mensagem que o webhook gravou e ainda não confirmou não entra na conta, e o `ON DELETE CASCADE` a leva junto. Trave o
  pai antes de contar, com a mesma trava de quem grava a filha. E quem esperava essa trava acorda sem o pai: abre outro,
  em vez de falhar. Teste os dois lados da corrida. *D-32 na #419, `ApagarMensagensAntigas` × `ReceberMensagem`.*

- **Direção tirada da linha do banco, e não da tela.** O "Avançar para…" mandava só o destino; a API comparava com a
  etapa gravada, e a tela velha (C02 aberta em "Análise de crédito", o processo já em "Documentação enviada") pedia um
  avanço que virava volta e apagava aceite, formulário, assinado, envio e protocolo. Toda ação que muda de estado por
  "ir para X" manda o estado que a tela mostrava (`de`) e a intenção (`direcao`), e a API confere os dois depois da
  trava (409 `ETAPA_MUDOU`), em cada entidade irmã (lead, negociação, processo). *Revisão da #441, `ForcarEtapa`.*
- **Atalho que salta o passo e deixa um dado que nunca se completa.** O avanço forçado pulava o envio ao banco sem
  nada gravado, e nenhuma tela completava o protocolo depois. Liste o que cada passo pulado grava e decida, com quem
  decide o produto, o que o atalho grava sozinho e o que fica para depois; o que fica para depois precisa de caminho
  de escrita (com auditoria) e de ação na tela. Confira os `CHECK`s que o dado incompleto fere, e o caminho indireto
  (a negociação que avança até o contrato). Na #441 o Gabriel decidiu: a data é a de agora, o protocolo é opcional e
  se completa por `RegistrarProtocoloDoEnvio`, e o banco não se pede: é a Caixa (segunda revisão). *Revisão da #441.*
- **Campo deixado nulo que outra leitura usa.** O envio forçado ficava sem banco, e a resposta de "com quem
  compartilhamos" da LGPD (`bancosDoTitular`) lê os bancos dos envios: com outro processo enviado, ela citava só o
  banco dele e dizia "não compartilhamos com mais ninguém". Antes de deixar um campo nulo num atalho, procure quem o
  lê (grep da coluna) e teste a leitura com dois registros, um com o campo e outro sem. Se o atalho sempre grava o
  campo, o `CHECK` que o exige fica. *Segunda revisão da #441, `ProcessoCaixa.forcarEtapa`.*
- **Atribuição de tela velha que troca o que outra pessoa fez.** Duas atribuições seguidas da mesma C02 "sem
  correspondente" davam 200, e a segunda trocava a primeira. A escrita que parte do que a tela viu manda o valor
  esperado (`correspondenteEsperadoId: null`), e a API o confere depois da trava (`for update`), com 409 próprio
  (`CORRESPONDENTE_MUDOU`), como o "Enviar lead" (#192, `responsavelEsperadoId`). *Segunda revisão da #441,
  `RedistribuirProcessos`.*
- **Volta que esquece a regra que o desfazer normal dispara.** O "Refazer simulação" obriga simulação nova antes do
  aceite (#215); a volta forçada à simulação não, e a simulação antiga passava. E sair de "Não está em conformidade"
  com correção aberta a escondia, e a conformidade seguia recusando. Para cada atalho de volta, procure as regras que
  olham "a última ação foi X" ou "há Y aberto" e decida se o atalho conta como X ou se recusa com Y aberto.
  *Revisão da #441, `ultimaAcaoEntre` e `CORRECAO_EM_ABERTO`.*
- **Marca derivada de evento, sem recorte nem desfazer.** "Feito por fora" vinha do evento de avanço filtrado por
  cliente: passava a outra negociação dele e ficava depois da volta. A marca que sai da auditoria filtra pela
  entidade (`entidade_id`), não pelo cliente, e ignora o evento que um evento posterior desfez. *Revisão da #441,
  jornada da A06.*

### 2. A mesma regra em dois lugares

- **Front mais frouxo que a API.** Validação do formulário tem que bater com o schema zod
  (tamanho máximo, formato). Senão o usuário manda o que já se sabe que vai falhar e recebe a
  mensagem genérica. *#101, nome ≤ 120 e e-mail ≤ 160.* Vale para a busca: o texto colado com mais
  do que o `max(100)` do schema ia à API e a tela inteira caía no erro; quem manda corta
  (`textoDaBusca`). *Task 20.*
  Formato também: uma regex "tem @ e ponto" aceita `a..b@x.com` e `a@x.c`, que o `z.email()` recusa.
  O site não tem Zod; a regra do Zod é copiada (`EMAIL_DA_API`) e um teste compara as duas lendo a
  regex do pacote instalado na API. *#151, e-mail do novo lead e da B14.*
- **Código novo que a rota não mapeia.** Quando um usecase passa a lançar um código (ou um código
  passa a sair de outro usecase, pela trava que eles compartilham), confira o `erros` de **toda**
  rota que chega a ele: o código fora do mapa vira 500 `ERRO_INESPERADO`. `/negociacoes/direta`
  mapeava `CREDITO_NAO_LIBERADO`, e `/negociacoes`, que usa a mesma trava, não. *#151.*
- **A régua compartilhada que um leitor não usa.** Quando a ordem de "qual registro conta" vira constante
  (`ORDEM_DO_PROCESSO_QUE_CONTA`, com o desempate pelo id), procure **todo** leitor da mesma regra, não só
  os dois do achado: o `order by ... limit 1` escrito à mão no terceiro volta a escolher como o Postgres
  quiser no empate, e o painel discorda da situação na mesma tela. `grep` pela ordem antiga nos
  leitores da mesma regra (o "mais recente" de outra pergunta não precisa dela). *Segundo
  review da #192, `financiamentoEPendencia` da B08.*
- **Limite técnico no lugar do limite vigente.** Valor configurável pelo Dono (G05,
  `RegrasOperacionais`) vale sobre o teto fixo do código. A API aceitava, o storage recusava
  depois. *#105, tamanho da imagem × limite do bucket.* O mesmo vale para o **tipo**: a lista de tipos
  que a API e o `accept` da tela aceitam tem de caber no `allowed_mime_types` do bucket de destino
  (`supabase/config.toml` e a migration que o define em produção). O WebP passava na API e no diálogo, e
  o bucket `documentos` recusava o PUT. *Review da #220, print da análise de crédito.*
- **Limite do banco só na tela.** Coluna `integer` (32 bits), `varchar(n)`: se a tela recusa acima
  do limite, o schema zod da API recusa também, ou a chamada direta (ou a outra tela que manda o
  mesmo campo) vira um 500 do Postgres. *Varredura do corretor, renda em `DeclararRenda` e
  `CadastrarCliente` × `renda_valor_centavos`.*
- **Arraste que pula o `accept`.** `onDrop` entrega qualquer arquivo; o `accept` do `<input>` só
  filtra o seletor. Formato e tamanho se conferem no handler comum aos dois caminhos, antes da API,
  senão o `ENTRADA_INVALIDA` volta como "Tente de novo". *Varredura do corretor, área de envio da B09.*
- **Filtro que tira mais do que a duplicata.** Esconder o que outra linha já mostra vale só para o
  que tem essa outra linha: o documento da negociação anterior sai quando o checklist atual tem vaga
  do tipo; carteira de trabalho e imposto de renda não têm, e sumiam da B09. *#133,
  `foraDasVagasVisiveis` (na API desde a task 54, em `documento/objects/Checklist.ts`).*
- **Motivo transitório na frente do permanente.** Com vários bloqueios, diga primeiro o que não se
  resolve esperando (unidade vendida, em outra negociação) e depois o que se resolve (crédito
  pendente); senão o corretor espera uma liberação que não destrava nada. *#133, B07
  `novaNegociacao`.*
- **O aviso conta uma coisa, a trava deixou passar outra.** O aviso da carteira dizia "N clientes", mas a
  recusa da carteira vazia conta também os leads da captura: a carteira só com leads passava e o aviso dizia
  "0 clientes". O número do texto tem que cobrir tudo que a trava aceita como "não vazio". *#264.*
- **Contagem que não é a da lista.** O número de uma aba conta o que a lista da aba mostra, pela
  mesma regra, e não pelas linhas da tabela. Na B09 isso são os documentos vivos e mais as
  devoluções ainda sem reenvio, que o checklist põe de volta na vaga (`devolucoesEmAberto`). O
  `count(*)` contava o devolvido já reenviado e o upload abandonado; a primeira correção tirou todo
  devolvido e deixou o número um abaixo da lista. Antes de contar, leia o usecase da lista.
  *#149, contagens da B08 e da D05.*
  Ler não basta: **derive**. "Vivos + devoluções abertas" em SQL ainda divergia da B09 quando a
  devolução não cabia em vaga (contracheque do onboarding devolvido com as duas vagas cheias) e
  quando o filtro de quem lê (o corretor não vê a negociação anterior) morava só no site. A conta
  certa é `documentosNaLista(checklistDoCliente(...))`, a mesma função que monta a lista, com o
  mesmo leitor. E dois números da mesma coisa na mesma tela saem da mesma lista: a etapa
  "Documentos recebidos · 8 arquivos anexados" da C02 contava todo arquivo fora do `ENVIANDO`
  (devolvido já reenviado, upload abandonado) com a aba dizendo 7. *Task 54, B16, B08 e C02.*
  "Todos" é a lista sem filtro, não a soma das abas: a A11 somava corretores, correspondentes,
  gerentes e desativados, e o `FINANCEIRO`, que não tem aba, aparecia na lista sem contar. Conte o
  mesmo conjunto que a lista lê (`count(*)` de `pessoas`). *#184, A11.*
- **Consulta que admite o que o schema de saída recusa.** Filtro por exclusão (`situacao <>
  'ENVIANDO'`) deixa passar o estado novo (`ABANDONADO`), e o `outputSchema` do usecase, que só
  conhece três situações, derruba a tela inteira com `SAIDA_INVALIDA`. Filtre pela lista positiva
  que o schema aceita. *Task 54, lista da C02 com um contracheque abandonado numa vaga livre.*
- **Decisão aplicada num caminho e esquecida no irmão.** A regra "o cliente que já tem corretor segue com
  ele no follow-up" entrou no vínculo sem fusão (`vincularAoCliente` tira o corretor de origem que não é o
  do cliente) e não na fusão, que mantinha a origem do lead do cliente inteira: o cliente transferido de Y
  para Z, com o lead ainda dizendo Y, mandava o follow-up a Y mesmo com a captura do link de Z. Quando uma
  decisão vale para "o cliente", procure todo caminho que chega ao mesmo estado e ponha a regra num helper
  que os dois chamam (`semOutroCorretorDeOrigem`). *#197, `Lead.fundir` × `vincularAoCliente`.*
- **Fim de sessão que só um dos caminhos encerra.** O "Sair" desligava o push do sino e a sessão que caía só
  esvaziava a caixa: com o push ainda "com sessão", o ouvinte em primeiro plano e a releitura no `visibilitychange`
  enchiam a caixa de novo na tela de abertura. Todo fim de sessão (Sair, `SESSAO_INVALIDA`, conta trocada) passa pelo
  mesmo método (`Push.encerrar`), que desliga a entrada até a próxima sessão. *Codex na #340, `sessaoCaiu.ts`.*
- **Predicado reescrito em vez de reusado.** Se já existe a definição (`LEAD_ABERTO`), use-a. A
  cópia esqueceu dois estados ativos e o cliente apareceu como novo e em andamento ao mesmo tempo.
  *#97, `DrizzleLeiturasDoCorretor`.*
- **Ajuda do campo que diz outra regra.** O texto de ajuda é a regra para quem digita: se ele diz
  menos (ou mais) do que a validação aceita, a pessoa obedece ao texto e grava o dado errado. "Hoje
  ou um dia antes" num campo que aceita qualquer dia passado leva a registrar hoje um envio de
  três dias atrás. *Diálogo de envio da C02.*
- **Limite nativo que conta antes da normalização.** `maxLength` no `<input>` corta o valor bruto,
  antes do `trim` que a validação e a API fazem: 200 caracteres colados com espaços nas pontas
  perdiam o fim, calados. Se o limite é do valor normalizado, quem conta é a validação. *#129,
  protocolo do envio na C02.* Vale também para máscara: `maxLength={10}` num campo de data mascarado
  corta o colado antes da máscara (" 29/09/2026 " virava "29/09/20"); quem limita é a máscara. *#129,
  data do envio na C02.*
- **Input que filtra caracteres: "." vira separador decimal ou some?** O `onChange` que tira tudo
  menos dígitos e vírgula (`replace(/[^\d,]/g, '')`) apaga o ponto de quem digita "2.5", e a
  validação lê "25": 2,5% virou 25% sem erro nenhum. Confira o que o filtro faz com cada separador
  antes de a validação ver o texto, e teste o campo com "2.5". *#188, comissão da G05.*
- **Ano de 4 dígitos que o `Date` remapeia.** `Date.UTC`/`new Date(ano, …)` tratam 0–99 como
  1900–1999: "29/09/0026" passava como 1926, e a checagem de dia e mês não pega (bate). Data digitada
  confere o ano de volta ou tem faixa (o envio ao banco recusa antes de 2000). *#129, data do envio
  na C02.*
- **Recusa nova, dado velho.** Quando a PR passa a recusar uma combinação de estados (conformidade
  com correção aberta → `CORRECAO_EM_ABERTO`), as linhas gravadas antes continuam nela. Toda
  leitura e toda notificação que deduz "tem tarefa" da combinação filtra pelo estado, como a
  leitura que já filtrava: a B08 mostrava "Corrigido" no lugar de "Registrar contrato" num processo
  CONFORME, e marcá-lo avisaria "pronto para reenviar" de um processo encerrado. *Varredura do
  correspondente, 29/09.*
- **Uma trava que some muda o que pode coexistir.** O avesso da recusa nova: ao remover um bloqueio
  (o lead vivo segurava a negociação), procure toda leitura que contava com a exclusão mútua — filas,
  contadores, botões. Com todo cliente nascendo com lead `NOVO` e negociando assim mesmo, o "Lead sem
  contato" da fila do dia do corretor (que só olhava o estado do lead) nunca saía, contava no
  "vencendo hoje" e levava à B02, onde a linha estava escondida pela negociação; e o "Liberar" da B02
  seguia oferecido a quem não tinha o que liberar, e dava 409 com "Avise o Gerente". Filtre como a
  lista de destino filtra, e ofereça a ação só onde o usecase tem o que fazer. *#183, fila do dia e
  `podeLiberar`.*
- **Item que uma fila deixa para outra que não age sobre ele.** "Fica de fora daqui, a outra tela
  acompanha" só vale se a outra oferece ação para aquele caso. Ao tirar o "Liberar" do lead sem
  jornada, o `EM_AVALIACAO` sem jornada ficou na B02 sem ação nenhuma (nem "Registrar", nem link) e
  seguia excluído do "Cliente novo" da fila do dia: o corretor só o achava na carteira. Ao mexer no que
  uma tela oferece, releia quem a usa como destino, e teste o caso que cai entre as duas. *Re-review da
  #183, `LEAD_QUE_A_B02_RESOLVE`.*
- **Caixa trocada num rótulo que tem sigla.** `toLowerCase()` no rótulo inteiro dá "rg e cpf", e
  baixar só a inicial dá "fGTS". Rótulo que começa por sigla fica como está; teste com um rótulo que
  é só sigla. *#173, `leituraDaAuditoria`.*
- **Mesmo campo, formato diferente por ação.** Ao trocar o enum cru pelo rótulo numa leitura
  genérica (a trilha de auditoria), confira o campo em **todas** as ações do `DADOS_POR_ACAO`, não
  só nas que motivaram: `motivo` é texto livre na devolução e enum (`MotivoRecusa`) na recusa do
  pedido do titular, e "PROCESSO_NA_CAIXA" seguiu na A12. *Textos P0, `leituraDaAuditoria`.*
- **Ação que ganha outro sentido, leitura que fica no antigo.** Quando uma ação auditada passa a
  cobrir outro caso (a desativação do correspondente leva processos, não carteira) ou a gravar dado
  novo (o antes e depois da unidade), a linha da A12 (`leituraDaAuditoria`) tem de acompanhar: dizia
  "carteira para Rodrigo" de quem não tem carteira, e o valor anterior só existia no banco. *Telas do
  Dono (itens 41 e 43).*
- **Lista nova ao lado da antiga.** Mudar o menu de um papel numa cópia (`dono/navbar.ts`) deixa
  quem lê a original (`AREAS_DO_DONO` do `Navbar.tsx`) com o menu velho: a B14 do Dono ficou sem
  Leads. Procure todo uso da constante e mude a fonte. *#157.*
- **Papel novo numa lista que quer dizer outra coisa.** Pôr o papel em `PAPEIS_INTERNOS` dá a ele
  tudo o que lê a lista como "equipe": o `vistoPeloApp` do estoque deixava o `FINANCEIRO`, que opera
  só o módulo dele, ver empreendimento oculto e unidade indisponível. Procure todo uso da lista e
  decida por uso. E toda leitura que junta "o que nasceu da negociação" à mão (o recorte do
  `historico` em `DrizzleLeiturasDasAbas`) ganha a entidade nova. *#184, estoque e histórico da B08.*
  E o papel que passa a se **dar** (convite, troca de papel) herda as travas de saída de quem troca:
  a troca do corretor já exigia a carteira vazia, mas o correspondente com processo aberto trocava de
  papel e deixava os processos presos a quem não os alcança (o `FINANCEIRO` não alcança negociação
  nenhuma). Toda saída de um papel (desativar, trocar) confere o trabalho que ele carrega. *Task 69,
  `EditarPermissoes` × `PROCESSOS_NAO_VAZIOS`.*
  E o tipo de aviso que a API abre a um papel novo: o site tem listas com o papel fixo por tipo
  (`SO_PARA` em `alertas.ts`, `DONO_DO_TIPO` em `notificacoes.ts`). O `LEAD_ENVIADO` passou a ir à
  gerente, e a G04 dela escondia o interruptor do e-mail de um aviso que ela recebia, e o filtro "quem
  age" a punha como corretor. Procure o tipo no site quando o destinatário muda. *#356, task 118.*
- **Regra da URL mais frouxa que o schema.** O id lido da URL passa por `z.uuid()` na API, que recusa
  versão fora de 1–8 e variante fora de 8–b; a regex 8-4-4-4-12 da tela mandava o id e a tela ia ao
  erro. Compare com a regex do zod instalado na API, como a `EMAIL_DA_API`. *#157.*
- **Fila nova fora de `LEITURAS_VIVAS`.** Tela que lista o que outro papel muda (a A02 do Dono, que o
  corretor mexe) entra em `lib/hub/api.ts`, senão só relê com F5. *#157.*
- **Redutor que deduz pelo índice.** "Todo passo antes do último alcançado está feito" é falso
  quando um passo pode ser pulado. Use o `alcancou` de cada passo. *#97, jornada do cliente.*
- **Escolha que antecede uma ação com critério aproximado.** O diálogo que escolhe o item antes de
  abrir a tela da ação filtra pelo que o usecase dessa ação aceita, não por um rótulo de resumo. O
  "Iniciar negociação" da B10 oferecia cliente com interesse recebido ou visita agendada (etapa da
  carteira, que ainda só reflete o interesse mais recente), e o `IniciarNegociacao` só aceita
  `UNIDADE_ESCOLHIDA`: a B07 abria e o confirmar falhava. E o contrário: o "Nova simulação" tirava o
  processo com troca pendente, que a C02 e a API aceitam. *Pendências visíveis (A6, 29/09).*
- **Filtro no cliente depois do corte da API.** Leitura com `limit 50` filtrada na tela esconde opção
  sem aviso: a aba "sem negociação" da carteira vem com os 50 mais recentes, clientes sem interesse
  inclusive, e quem tem interesse cai fora. Leia uma fonte sem corte ou recortada pelo critério, e,
  quando o corte for inevitável, compare com a `contagem` e avise quantos ficaram de fora.
  *Pendências visíveis (A6, 29/09).*
- **Deduplicação pelo que a tela guarda, com limite.** A caixa do sino mostra 20 avisos e deduplicava só por eles:
  com 21 na bandeja, o que saía da lista voltava como novo a cada releitura. O "já visto" é uma memória à parte, com
  teto próprio e maior (`LIMITE_DE_VISTOS`), que não esquece o que o corte de exibição tirou. *Codex na #340,
  `lib/avisos.ts`.*
- **Corte na ordem em que o lote chegou.** O corte em 20 ficava com os primeiros do lote, e a bandeja do navegador vem
  da notificação mais velha para a mais nova (`getNotifications`, ordem de criação): com 21, o mais novo ficava de fora
  e, marcado como visto, nunca voltava. Ordenar só o lote também não basta: o lote velho que a bandeja demorou a
  entregar passava na frente do aviso novo que chegou no meio e já estava na caixa. **Ordene o conjunto inteiro (o que
  estava e o que chegou), não só o lote**, por uma comparação só, com desempate fixo; o item sem a chave de ordem (a
  bandeja do Android, sem hora) ganha a hora em que foi achado, gravada nele; e vai para os vistos só o que ficou ou é
  mais velho que o mais velho que ficou. Uma função pura por onde passa todo caminho de entrada (`juntarNaCaixa`), e um
  teste de propriedade com sequências sorteadas de semente fixa. *Codex na #340 (segunda e terceira revisões),
  `lib/avisos.ts`.*

- **Agrupar por tipo o que tem mais de uma vaga.** O contracheque da renda formal tem duas vagas (e o
  onboarding pede quatro): chave, agrupamento ou contador por `tipo` junta documentos diferentes numa
  linha só, e o estado de um vaza para o outro (a correção de um fazia do anexo do outro um
  "Reanexado"). A B09 já separa as linhas pela chave (`chaveDaLinha`); toda leitura nova por documento
  agrupa por documento ou por vaga, com o pareamento de `devolucoesEmAberto` (`vagasDoHistorico`), e
  testa com dois contracheques. *#150, histórico dos documentos.*
- **A tela promete o aviso pela regra, esquecendo quem lê.** A B09 dizia "o Gerente foi avisado" com o
  correspondente inativo, pela mesma régua do `responsavelOuGerentes`, mas o Gerente também anexa por
  ela, e o `derivar` tira o autor dos destinatários: com um Gerente só, o aviso não ia a ninguém. A
  leitura que diz "quem foi avisado" aplica a regra inteira, filtro do autor incluso, para quem lê
  (`avisoDoAnexo`, com `NINGUEM`). *Review da task 48.*
- **Usecase aninhado que avisa por conta própria.** O "Avançar para…" da negociação chamava o `AbrirProcessoCaixa.execute`,
  cujo evento também gerava o aviso da gerente ("abriu o processo"), e o corretor e o correspondente recebiam dois avisos
  pela mesma ação. Quem chama outro usecase dentro da sua ação confere os avisos que o evento de dentro deriva; o de dentro
  entra por uma porta interna que marca o evento (`peloForcar`), e a regra o cala. O contrário também: o efeito que o atalho
  reproduz (abrir o financeiro) leva o aviso do caminho normal ("Venda pronta para o financeiro"). *Revisão antes da PR de
  `feat/gerente-avanca-etapas`, `ForcarEtapa` × `avisoDaGerente` e `financeiroPeloForcar`.*
- **Aviso cujo próximo passo é do próprio autor.** O aviso da pré-análise órfã vai aos Gerentes, e só
  um Gerente desativa o correspondente ou troca o papel dele: o filtro do autor no `derivar` apagava o
  único destinatário com um Gerente só, e as órfãs ficavam sem ninguém sabendo. Aviso que pede uma ação
  ao papel de quem agiu inclui o autor, de forma explícita na regra. Junto: o teste do aviso usava como
  autor um papel que a ação recusa, e por isso passava. *Task 106.5, E8.*
  O mesmo vale para o **papel efetivo**: a gerente no modo corretor (`papelReal`) que avisa a desistência ou pede
  acesso "ao Gerente" é ela mesma o Gerente, o filtro do autor a tirava, e com uma gerente só a tela dizia "o
  Gerente foi avisado" sem ninguém avisado. Ação feita sob outro papel confere se o aviso volta a quem agiu
  (`daGerenteNoModo`). *#355, task 118 passo 3.*

- **Contador limitado pelo valor que outro papel muda.** Se o teto da contagem depende de algo que outra
  tela troca (a renda que o Hub declara), a confirmação que chega no meio da troca usa o teto errado e o
  registro gravado deixa de contar: o contracheque confirmado com a renda informal ficava fora, e a volta
  para formal pedia um terceiro. Limite pelo teto fixo e deixe a regra de agora só para "está completo?".
  *#270, `registrarDocumentoDeRenda`.*
- **"O mais recente" gravado por ordem de chegada.** O `registrarAceiteDosTermos` sobrescrevia sem condição: o
  desafio antigo verificado por último apagava o aceite mais novo, e o contrato do repositório dizia "o aceite
  mais recente". Quem promete "o mais recente" compara o instante na escrita (`where … is null or … < novo`), no
  Drizzle e no mock. *Codex na #272, `DrizzleClienteRepository.registrarAceiteDosTermos`.*
- **Trava nova no registro, esquecida na URL de envio.** O arquivo que sobe em dois passos (a URL assinada, depois o
  registro com a chave) confere no passo 1 tudo o que o registro vai recusar. A análise de crédito ganhou a trava da
  primeira leva aprovada, a URL do print não: o print subia, a análise recusava, e cada tentativa deixava outra cópia
  sem dono no bucket. *Review da task 105, `IniciarPrintDaAnalise`.*
- **Exigência de uma etapa contada antes dela.** O que a escrita só cobra numa etapa (a segunda leva, no envio ao
  banco) não entra na etiqueta nem na contagem das telas antes dela: a carteira punha todo cliente de renda formal em
  "Documentos" no lugar de "Simulação pronta". E o contrário: onde a escrita cobra do corretor, o próximo passo dele
  não diz "com o correspondente". *Review da task 105, `EXIGENCIAS_DO_PERFIL` e `documentacaoQueFalta`.*
- **A contagem em SQL com outra régua de "chegou".** A carteira contava `situacao <> 'DEVOLVIDO'`, só da
  negociação; o `oQueFalta` e o próximo passo contam `AGUARDANDO_REVISAO` e `APROVADO`, com os do onboarding. O
  envio em curso tirava o cliente de "Documentos", e a identidade que veio da Didit o deixava lá. O SQL copia a
  régua do domínio inteira, situações e escopo, com um teste para cada borda. *Codex na #297, `carteiraDe`.*
- **Rótulo pela etapa, e não pelo que falta.** O card do B16 dizia "Anexar a segunda leva" para toda falta na
  assinatura, e a renda trocada ali abre vaga na primeira. O texto que nomeia o que falta deriva do que falta
  (`faltaSoASegundaLeva`, pela `levaDo` da API), não da etapa em que a falta aparece. *Codex na #297,
  `proximoPasso`.*
- **Lista de opções tirada da leitura que a aba recortou.** Os destinos da carteira saíam de `pessoas`, a lista
  da aba; quando o destino é de outro papel que a origem (a carteira da gerente vai a corretor), a aba
  Administradores abria os diálogos vazios. Leia as opções de uma leitura própria, não da que a aba filtrou.
  *#349 (task 118), tela Equipe, diálogos de destino da carteira.*
- **Ação ou texto de corretor sobre algo cujo `corretor_id` pode ser de outro papel.** Com a gerente carregando
  carteira, o painel de desempenho oferecia "Definir meta" (que `DefinirMeta` recusa a quem não é corretor) e a
  pré-aprovação dizia "Revise" sem botões. Confira o papel do dono, não só a presença do `corretor_id`.
  *#349 (task 118), painel de desempenho e pré-aprovação.*
- **O mesmo alvo com dois destinos (e-mail e sino).** `caminhoNoHub` (`shared/notificacao/email.ts`) e
  `destinoDaNotificacao` (`site/lib/hub/notificacoes.ts`) são cópias: corrigir um pede o outro, com o mesmo
  teste de papel nos dois. *#349 (task 118), aviso de documento.*
- **Régua de "contato" que lê um lado só da conversa.** A guarda de 12 meses do lead contava só a mensagem da pessoa, e a
  equipe respondendo pelo Direct (autor `EQUIPE`) não segurava o lead: o lead que a equipe atendia sairia. Quando a regra
  diz "contato" ou "ação de alguém", liste cada autor que a tabela guarda e decida um por um (aqui, a Duda é o sistema e não
  conta). *Revisão antes de abrir a #421, `ultimoContatoDoLead`.*
  O mesmo vale para a lista de ações: a cobrança do primeiro contato só contava `registrar_contato` e
  `encerrar_sem_possibilidade`, e o corretor que liberou a continuação, abriu negociação ou agendou visita era cobrado
  com 1 h e a gerente avisada com 3 h. Passe por `DADOS_POR_ACAO` e pergunte, ação por ação, "isto quer dizer que alguém
  falou com a pessoa?"; olhe também as que gravam no cliente, e não no lead. *Review do Gabriel na #439, item 2,
  `ACOES_DE_CONTATO_NO_LEAD` e `ACOES_DE_CONTATO_NO_CLIENTE`.*
- **Marca derivada do "último evento" que conta os eventos do sistema.** O "por fora" da A02 era "o último evento do lead
  é o avanço da gerente": o envio, a devolução e a cobrança da distribuição automática, que entraram na outra branch,
  apagavam a marca sem ninguém mexer no lead. Quando uma leitura pergunta "o que veio depois", diga quais eventos contam
  (`ACOES_DA_DISTRIBUICAO_NO_LEAD` ficam de fora) e teste com um evento de rotina gravado depois. *Junção da #439 com a
  #441, `por_fora` em `DrizzleLeiturasDoGerente`.*
- **Contagem de falhas que conta o que não dava para fazer.** A pausa automática ("perdeu 2 seguidos") contava o envio
  vencido de um lead que já tinha virado negociação ou sido encerrado: o corretor era pausado por não aceitar o que a API
  recusaria. Toda régua de "não respondeu" separa o que ele podia ter feito; o envio encerrado por outra pessoa (a gerente
  que tirou o lead) também não é falha dele. *Review do Gabriel na #439, item 3, `perdeuSeguidos`.*

- **Aviso genérico que toma a vaga do próprio.** A gerente agindo no lugar de alguém gerava `ACAO_DA_GERENTE`; com a
  regra de um aviso por pessoa e o genérico na frente, a inconformidade chegava ao corretor como "registrou a
  conformidade" e a devolução sem documento nem motivo. O aviso próprio da ação vem primeiro e guarda tipo, texto e
  destino; o genérico só vai a quem a ação não avisa. Teste o conteúdo que chega a cada pessoa, não só quantos.
  *Revisão da #441, `derivarNotificacoes`.*
- **Papel novo liberado na escrita e esquecido na leitura e na página.** A gerente podia aprovar documento pela API,
  mas a C03 só abria para o correspondente e a leitura dela recusava; e atribuir correspondente ao processo sem
  origem não tinha tela (a redistribuição só era chamada por `origemId`). Quando um papel ganha uma ação, percorra o
  caminho inteiro pela tela: a página (`ExigePapel`), a leitura que ela chama, o menu e o botão que leva até ali.
  Faça o percurso completo do papel novo no caso sem o papel antigo (sem correspondente). *Revisão da #441.*
- **Leitura que oferece o que o usecase recusa.** A C02 da gerente oferecia sete destinos com a correção aberta e o
  "Registrar aceite" depois da volta à simulação; os dois davam 409. A leitura que monta botões usa a mesma função
  que o usecase confere (`simulacaoPedeNova`, a lista de correções abertas), e quando tira o botão diz por quê
  (`bloqueio`). Procure as recusas do usecase (`throw new BaseError`) e confira que cada uma tem o espelho na leitura,
  nas telas irmãs (C02, A06). *Segunda revisão da #441.*

- **Lista de trabalho presa ao sinal das métricas.** A leitura da aba Duda partia de "a Duda respondeu ao menos uma vez", que
  serve para contar conversas, e a lista de quem espera a equipe saía dela: o envio que a Meta recusa apaga a mensagem, o
  chamado fica, e a pessoa sumia da lista com a gerente avisada. Quem espera alguém é lido pelo próprio chamado; o critério
  dos números não decide quem aparece. *Codex na #448, `conversasDaDuda`.*
- **Chave que liga e desliga, conferida só pelo valor de agora.** A retomada ao subir a API respondia a mensagem escrita com
  a chave desligada, se ela já tivesse sido religada. Toda rotina que olha para trás confere desde quando a chave está
  ligada, e gravar o mesmo valor não mexe nessa hora. *Codex na #448, `Atendente.retomar` e `ligadaDesde`.*

### 3. Estado assíncrono na tela

- **Releitura que falha dentro do catch deixa o diálogo bloqueado.** A recusa terminal do DELETE
  (403/404/409) relê a tela dentro do `catch`; se esse GET falha, ele lança por fora e pula o fechamento,
  mantendo `enviando: true`, com Voltar e Esc bloqueados. Trate a falha da releitura também, feche o
  diálogo depois da tentativa e preserve o motivo da recusa no aviso, sem dizer que atualizou se o GET
  falhou. Prove os três códigos com a releitura recusada. *#226, `ProcessoConectada` e
  `DocumentosConectada` (`encerrarCancelamentoRecusado`).*
- **Callback real que esconde a falha da releitura.** `useLeitura.recarregar` usa `relerSemRepetir`,
  que resolve mesmo se o GET falhar; `mutate()` do SWR sem dado também devolve o cache anterior no erro.
  Um `catch` testado só com uma promessa rejeitada não prova o caminho da tela. Quando o aviso depende
  da atualização, use o GET como dado de `mutate` com `throwOnError` e retorne um resultado explícito,
  como `recarregarComResultado`; uma releitura global resolvida não comprova este caminho. Teste com
  o SWR real e dado antigo no cache, conferindo o aviso no erro e o cache atualizado no sucesso.
  *Novo feedback da #226, `relerComResultado` × cancelamento recusado.*
- **DELETE confirmado seguido de GET que falha.** O resultado da escrita já vale, mas o cache ainda
  mostra a linha e oferece a mesma ação. Retire o pedido do cache só depois do DELETE confirmado,
  espere a tentativa de releitura e avise quando ela falhar; não mande repetir a escrita que já deu
  certo. Confira o caminho de sucesso além do `catch`, com SWR real, outro pedido preservado no cache
  e DELETE recusado sem remoção local. *Segundo review da #226, `cancelarPedidoEAtualizar`.*
- **Resposta velha sobrescreve a nova.** Toda edição do campo invalida a busca em voo (ref/id da
  requisição), inclusive quando o valor fica incompleto; e redigitar o mesmo valor busca de novo.
  *#105, CEP no ViaCEP.*
- **Ordem de chegada ≠ ordem escolhida.** Envios em paralelo que gravam no estado um a um ficam na
  ordem da rede. Se a ordem importa (a primeira imagem é a capa), aplique tudo de uma vez, na
  ordem da escolha. *#105, galeria.*
- **Erro limpo no campo errado.** Mexer no campo A tira o erro de A; só tira o de B se o erro de B
  for causado por A (duplicata). *#105, bloco × número; #129, protocolo × data do envio.*
- **Mensagem manda agir numa linha que a tela não mostra.** Depois de um 409 que diz "use
  Reenviar na linha da pessoa", recarregue a leitura, ou a linha não existe na tela. *#101,
  `EMAIL_JA_CONVIDADO`.*
- **Menu que abre antes de o conteúdo chegar.** Quando o item fixo sai de um menu (o "Sair" foi para
  fora do menu do avatar), o que sobra pode vir de uma leitura tardia: até ela responder, e para sempre
  se ela falhar, o toque abre uma caixa vazia e o botão diz `aria-expanded="true"` sobre nada. Tire os
  itens de um dado que a tela já tem (o papel do layout) ou só abra quando houver item; o botão nunca diz
  "aberto" sem menu à vista. *#322, `MenuDePerfil` na gaveta.*

- **Diálogo que sobrevive à ação que o abriu.** Quando o erro diz que a tela está velha e ela
  relê por trás, um modal aberto sobre ela manda "conferir" o que ele mesmo cobre, e o botão dele só
  falha de novo. Condicione o diálogo à ação ainda estar na leitura (`acoes.includes(...)`): se ela
  sumiu, feche e deixe o erro sobre a tela relida. *Diálogo de envio da C02, envio já registrado em
  outra aba.* A condição pela leitura não basta sozinha: há erro terminal que não tira a ação
  (negociação encerrada) ou nem troca a leitura (404, e o SWR guarda a anterior). Esses fecham o
  diálogo pelo código do erro. *#129, `NEGOCIACAO_ENCERRADA` e `PROCESSO_NAO_ENCONTRADO`.*
  **A lista filtrada não é a fila.** "Sumiu da lista relida" só quer dizer "saiu da fila" quando a lista
  é a fila inteira. Com filtro (aba, corretor, busca, triagem), o registro sai da lista sem sair da fila,
  e o diálogo fechava com "saiu da fila ou já foi enviado", as duas coisas falsas. Guarde a linha ao
  abrir; ela segura o diálogo quando o registro só saiu do recorte, e quem decide é a recusa da API.
  Feche pela leitura só quando o registro está nela e já não pode, ou quando ela é a fila inteira. *#192,
  "Enviar lead" da A02 com `?triagem=NAO_TRIADO` (`linhaDoEnvioAberto`).* E "fila inteira" é sem filtro
  **e** sem o corte de linhas da API: a lista de 50 numa fila de 73 também não é a fila (`linhas ===
  contagem`). *Segundo review da #192, `aListaEAFila`.*
- **Diálogo aberto sobre uma linha guardada precisa que a ação leve o estado esperado.** A linha guardada
  envelhece: o registro que saiu do recorte pode ter mudado justamente no que o diálogo mostra (o
  responsável), e a ação parte de uma premissa falsa — a API aceita (redistribui calada) ou recusa com
  um código que o diálogo não trata (`JA_E_O_RESPONSAVEL` com o diálogo aberto e contradito). A ação
  leva o que a tela mostrou (`responsavelEsperadoId`, opcional para o site de antes, com "ausente" ≠
  `null`), a API confere depois das travas e recusa com um código de linha velha (`RESPONSAVEL_MUDOU`),
  e o diálogo fecha e relê. A linha guardada também se renova a cada leitura em que o registro aparece
  (`envioComLinhaAtual`): é a última vista, não a da abertura. *Segundo review da #192, "Enviar lead"
  da A02 com `?atribuicao=SEM_CORRETOR`.*
  Duas armadilhas da escolha derivada da leitura viva (30 s). Sem congelar, a releitura troca o alvo
  com o diálogo aberto (o primeiro disponível muda) e a ação vai a quem não foi escolhido; congele o alvo
  ao abrir e deixe a API recusar. Congelado, zere o estado quando o dado que abriu o diálogo some da
  leitura (ou muda de id): senão, quando ele volta, o diálogo reabre sozinho com o alvo velho. *Task
  106.5, B16.2 (atribuir a pré-análise órfã).*
- **Campo editável com o envio em voo.** Enquanto a API trabalha, o que se digita não é o que foi
  enviado, e o erro dela ("protocolo já usado") aparece ao lado de outro valor. Campos `readOnly`
  enquanto salva (não `disabled`, que tira o foco de dentro do diálogo). *#129, diálogo de envio.*

- **Ação que chama a API sem retorno e sem trava.** Todo clique que espera a API usa `useAcao`
  (ou uma ref): o controle gira (`Botao carregando`, `LinkDeAcao`), o segundo clique não passa e a
  falha aparece (`ErroFlutuante`). Trava em estado não basta: dois cliques no mesmo tick passam.
  *Varredura de 28/09: a C02 avançava duas etapas com duplo clique.*
- **Lista velha à vista com ação ligada.** Com `manterAoTrocar`, a lista anterior fica na tela
  enquanto a nova lê; uma ação nela age sobre o que já não foi escolhido. Ações esperam
  `recarregando` acabar. *Varredura de 28/09, B10.*
- **Releitura periódica por tela, não por caminho.** Intervalo e ouvinte de foco dentro do hook de
  leitura multiplicam as requisições pelo número de telas que montam o mesmo caminho, e o
  `mutate` do SWR não deduplica. A última releitura fica no módulo, por caminho: na B16 a aba
  Negociação monta a negociação duas vezes e relia duas a cada 30 s e duas a cada foco.
  *Releitura entre usuários (N5, `useReleituraSozinha`).*
- **Marca de estado da chave guardada numa ref do hook.** O que vale para o caminho (o SWR divide
  `isValidating` entre todas as telas que montam a chave) não pode viver numa `useRef` de quem
  disparou: a outra montagem vê o `isValidating`, não vê a marca e age como se fosse outra coisa. A
  marca fica no módulo, por caminho, com assinatura (`useSyncExternalStore`) para quem lê re-renderizar
  quando ela muda, e sai no fim (sucesso ou erro). *#127: a releitura sozinha apagava a barra do topo
  só na tela que a disparou; na B16 a outra montagem da negociação acendia a barra a cada 30 s e a cada
  foco (`relendoSozinhos`, em `lib/hub/api.ts`).*
- **Diálogo que fecha com a próxima tela a caminho.** Confirmou e a navegação está em voo (`indo`):
  o diálogo vai `bloqueado` (Cancelar desliga, Esc não faz nada), ou a pessoa fecha, segue na tela e
  o `router.push` a leva embora depois. Girar só o primário não trava o resto do rodapé. *#134,
  `DialogoDeEscolha`.*
- **A correção de um padrão de diálogo esquece o diálogo antigo da mesma tela.** Conte todos os
  diálogos da tela, não só os que o diff criou: o `disabled` nativo durante o envio saiu do desfecho
  e do encerrar interesse da B05, mas o `Visita.tsx` (o terceiro diálogo da tela) ficou com ele e
  com o secundário clicável — e a mesma correção passou a esperar a releitura com esse diálogo
  aberto, então um "Voltar" na espera deixava o `fechar()` atrasado fechar o diálogo seguinte. *#276.*
  Aconteceu de novo na #280: a correção do foco chegou ao desfecho e ao encerrar, não à `Visita`; o
  fechamento no 500 pós-commit chegou ao encerrar lead, não à liberação (B03). Quem despacha a
  correção escreve a lista dos diálogos da tela, e quem corrige devolve a tabela diálogo × correção.
  *#280.*
- **Diálogo que abre sozinho sobre outra camada.** O que sobe por leitura, e não por clique, encontra a tela como ela
  estiver: com o menu ☰ aberto o corpo está `inert`, e a folha aparecia por cima sem responder ao toque, enquanto um
  Esc fechava os dois. Ele espera toda camada aberta (`[aria-expanded="true"]`, outro diálogo), e a condição olha o
  diálogo que está à vista, não o estado que o abriu. *Task 130.7, `useFolhaDoEnvio`.*
- **Diálogo que sobe no lugar do que acabou de fechar.** Com dois envios, a folha do segundo nascia com o Aceitar no mesmo
  ponto da tela, e o segundo toque aceitava um lead que ninguém leu. A trava do pedido em voo não pega: ele já voltou.
  Quem sobe sozinho ignora o toque por um instante; o teste usa dois registros e 500–700 ms entre os toques. *#442.* Vale igual para a
  linha de lista que sobe quando a de cima sai: o painel do computador tinha o mesmo defeito (`useAssentado`).
- **Conferência de um registro pela busca por nome.** "Ana" casa com Mariana e Juliana, e a lista vem de 10 em 10: o
  registro certo fica na segunda página e a tela afirma que ele não existe. Confira pelo id. *#442, `comoOEnvioAcabou`.*
- **Desfecho afirmado sem conferir.** "O prazo acabou, e o lead voltou ao Gerente" saía do relógio da tela com o lead já
  na fila do corretor (aceito em outro aparelho, ou com a resposta perdida na rede). Antes de dizer como acabou, pergunte
  à API por aquele registro; sem resposta, use um texto que não afirme. *Task 130.7, `comoOEnvioAcabou`.*
- **Diálogo que fecha antes da releitura.** Fechar e só então reler deixa a linha velha à vista, com
  a ação ligada, por uma ida à API: a unidade bloqueada seguia com "Bloquear", o pedido decidido com
  "Autorizar acesso", e o segundo clique voltava 409. Depois da escrita, `await leitura.recarregar()`
  e só então fecha (a releitura é a da escrita, não um GET a mais). Confira também o que chega pela
  `main` no merge: o padrão vale para diálogo novo. *Carregamento com a forma da tela (A7): bloqueio
  da A10, desativação sem destino da A11 e decisão de acesso da D01, vindos do #141.*
- **Busca com espera que usa a URL do render em que foi agendada.** O `setTimeout` da digitação fecha
  sobre os filtros daquele render: a aba trocada nos 300 ms some quando a busca chega à URL. Leia os
  filtros de agora (ref) na hora de gravar. E a URL guarda a busca aparada: o campo que se sincroniza
  com ela perde o espaço que a pessoa acabou de digitar ("Ana " + "Paula" vira "AnaPaula"); só troque
  o texto do campo quando a URL disser outra busca. *Task 53, A02 do Dono (`LeadsConectada`).*
- **`window.prompt` cancelado que segue em frente.** `null` é desistir; `?.trim()` transforma o
  cancelar em "sem motivo" e a ação acontece. *Varredura de 28/09, bloquear unidade na A10.*

- **Destino com leitura velha depois de escrever.** Sem recarregar a página, o cache do SWR
  sobrevive à troca de tela: quem escreve e navega relê antes, pela chave do `useLeitura` do destino
  (`relerLeituras`), ou o destino abre com o que tinha. *Navegação sem recarga, interesse → cliente.*
- **Caminho até o login sem recarregar.** Quando a sessão acaba (Sair, perfil que falha na "sem
  permissão"), o login começa com `window.location.replace`, nunca pelo router: o cache vai junto, e
  quem entra depois na mesma aba vê o perfil (`/equipe/me`) e as telas de quem saiu. *Navegação sem
  recarga, `sem-permissao/page.tsx`.*
- **O que fica no aparelho depois da sessão e é importado pela próxima.** Limpar o estado do app no "Sair" não basta
  quando a fonte está fora dele: a bandeja de notificações do sistema guardava o aviso de visita da cliente que saiu, e
  o `iniciar()` de quem entrou no mesmo aparelho o lia como novo. A sessão nova não confia no que achou: o que já passou
  pela caixa fica lembrado (por hash, sem o texto), o fim da sessão marca a bandeja como de outra sessão e a primeira
  leitura seguinte descarta em vez de importar, e a limpeza da bandeja (`removeAllDeliveredNotifications`, `close()`
  no navegador) é só reforço, porque pode falhar. *Codex na #340, `Push.lerBandeja`.*
- **Campo que escreve na URL e não a segue.** A busca que guarda o texto num `useState` e o empurra
  para a URL devolve o texto antigo quando outro limpa a URL (o "Clientes" da navbar na própria tela,
  o Voltar): a busca não sai nunca. O campo segue a URL quando a mudança não é dele, e a escrita dele
  que ainda está a caminho não conta como mudança de outro (`useBuscaNaUrl`). *Task 20.*
- **Estado lido do endereço só na montagem.** Um link que muda só a query na mesma rota não remonta a
  tela: o `useState(() => searchParams…)` fica com o valor da chegada, e o controle não faz nada. Troque
  o estado direto (`aoClicar`) ou siga o endereço. *Navegação sem recarga, "Ver todos" da C02.*
- **"Veio do Hub" decidido pela página inteira.** Ter havido uma troca de tela no client não diz que
  o passo anterior *desta* tela é do Hub: aberta direto, ida a outra tela e Voltar do navegador, e o
  que há antes dela é o que havia antes da página. Compare com a primeira tela da página. *Navegação
  sem recarga, Voltar da G06.*

- **Releitura depois do 409 que só troca a base.** Recarregar o que o outro gravou e manter o que
  esta pessoa digitou vale para os campos que ela mudou; os que ela não mudou passam a ser os
  gravados. Mantido o texto velho num campo intocado, ele parece mudado contra a leitura nova, e o
  Salvar seguinte devolve o valor velho por cima do outro. *#188, comissão na G05
  (`formularioDepoisDoConflito`).*

- **Laço de quadros que compara a posição que escreveu com a que lê.** O navegador arredonda o
  `scrollLeft`; numa tela de 120 Hz um passo de 32 px/s fica abaixo de meio pixel, e o que o laço
  escreve pode voltar como 0. Se outro código salta a posição (a emenda de um laço), a diferença
  simples lê o salto como "alguém rolou" e a animação trava. Compare no laço (módulo o período) e
  teste com o relógio do `requestAnimationFrame` simulado a 120/144 Hz: o Chromium sem cabeça pinta
  a 60 e nunca mostra o defeito. *Landing (A9), `CarrosselImoveis` × `distanciaNoLaco`.*
- **Cópia do DOM pareada por índice depois de mexer nela.** `cloneNode` não leva rolagem nem o
  estado das animações (elas recomeçam do zero). Quem copia a rolagem pareando
  `querySelectorAll('*')` por índice tem que parear antes de trocar qualquer nó da cópia: trocar o
  `<video>` por canvas tirou dois `<source>` e tudo depois dele caiu dois nós adiante. *#148,
  `lib/saida.ts`.*
- **Animação que retoma sobre a rolagem de outra pessoa.** Uma espera fixa depois do `touchend` não
  cobre a inércia do iOS numa varrida forte: escrever o `scrollLeft` no meio dela corta a inércia e
  dá tranco. Toda rolagem que não foi do laço (dedo, inércia, roda, setas) adia a volta. *Landing
  (A9), carrossel da home.*
- **Prazo contado no relógio do aparelho: usar o `agora` do servidor como base.** O aparelho adiantado 5
  minutos nunca via o envio de 5 minutos; atrasado, o "Aguardando" ficava depois do fim. A leitura traz o
  `agora` dela, e a tela conta o tempo que passou desde a chegada pelo relógio monotônico
  (`performance.now()`), não pelo `Date` do aparelho. *#189, `agoraPeloServidor` na A02 e na B02.*
- **Regra de hora decidida no render de uma tela que não relê sozinha.** O `agora` que nasce no render só
  muda quando algo renderiza de novo. A B05 decide pela hora se a linha oferece Cancelar ou Registrar
  desfecho, a leitura dela não é viva, e a tela aberta antes da visita seguia com Cancelar depois do início
  (a API aceita o cancelamento). Toda regra que vira pela hora marca um render para a próxima virada
  (`proximoInicioDeVisita` e um `setTimeout` com o teto de 2^31 − 1 ms), e o teste avança o relógio da
  página (`page.clock.fastForward`) sem releitura nem clique. *Review do Codex na #276, `InteressesConectada`.*
- **Recusa que diz que o papel de quem está logado mudou, e só a tela relê.** A escrita não relê o perfil
  (`releAposEscrita` deixa `/equipe/me` de fora), e é ele que diz ao `ExigePapel` quem está na tela. Quando a
  API recusa porque a pessoa já não tem o papel (outro Gerente o trocou com a tela aberta), reler só a
  leitura da tela a deixa nela com o papel velho. A recusa relê o perfil também (`usePerfil().recarregar`),
  e o `ExigePapel` a leva para a "sem permissão". *Review do Codex na #276, `DisponibilidadeConectada` ×
  `DISPONIBILIDADE_NAO_SE_APLICA`.*

- **Leitura opcional cujo erro é para sempre.** A leitura à parte que só acrescenta um painel e trata
  a falha como "sem painel" (a rota que a API de antes do deploy não tem) fica no erro de vez: o
  `useLeitura` não repete no erro e a leitura viva só relê com dado na tela. Faça a falha virar o
  vazio (`vazioNaFalha`), e a releitura segue até a rota responder. *#187, triagens da C01.*
  O mesmo vale para a leitura que não tem tela de erro nenhuma: o sino da navbar que falhava na primeira
  leitura virava um sino apagado, sem "Tentar de novo", e ficava assim até um F5 — o lead de 5 minutos
  passava sem aviso. Ela relê sem dado (`releSemDado`). *#227, `SinoConectado`.*
- **Recorte anterior no lugar do erro do recorte novo.** Com o `keepPreviousData` do SWR, o dado da aba
  ou do limite anterior chega como se fosse do caminho novo, e o `estadoDoCache` esconde o erro quando há
  dado: o "Ver mais" que falhava deixava os 50 de antes como se fossem os 100, sem o botão para tentar
  de novo. O `manterAoTrocar` guarda o anterior à parte (`anterior`), e o erro do recorte novo vale.
  *#227, G02.*
- **Releitura que falha com dado em cache (app, TanStack Query).** Cinco voltas da mesma classe na 106-D,
  cada uma aberta pela correção da anterior; leia as cinco antes de mexer numa tela que escreve a partir
  de uma leitura:
  1. `if (x.error) throw` com dado em cache derruba a tela, e o "Tentar de novo" do boundary não a reergue
     (sem `QueryErrorResetBoundary`, remontar dá o mesmo erro sem ir à API).
  2. Trocar por `if (x.error && !x.data) throw` troca o erro por dado velho **em silêncio**: onde a pessoa
     envia a partir desse dado (vagas de documento), ela manda o mesmo arquivo de novo e a API o põe na vaga
     seguinte. Precisa de aviso e de trava, não só "o dado fica".
  3. A trava que começa quando a releitura **falha** deixa aberta a janela da própria releitura (o retry de
     rede leva 3 s ou mais): o sinal de "não sei a situação" começa quando a escrita termina. E um aviso
     derivado de `error` com dado aparece numa releitura de montagem que ninguém pediu.
  4. Releitura "no ar" é `fetchStatus !== 'idle'`, não `isFetching`: sem rede, o TanStack pausa a query
     (`isFetching` false, `error` null), a tela se solta, e a mutation feita com ela solta também pausa e
     volta junto com a rede — a escrita repetida.
  5. Estado que ganha uma segunda origem (a pausa além do erro) invalida toda regra "enquanto X, o aviso
     fica": reveja cada uma para a origem nova.
  O estado da tela sai de uma função só (`lib/estadoDaLeitura.ts`: livre, ocupado, sem situação), nunca de
  estado local. *#321, 05C/05E e 20.1.*

- **"Voltar" que empilha.** O botão de voltar, o "Agora não" e a saída de um passo encerrado que fazem `navigate`
  com push deixam a tela anterior na pilha: o Voltar do aparelho reabria o detalhe, o diálogo ou a análise, que
  chamava o crédito de novo. Passo encerrado sai com `replace`, e voltar é `history.back()`, com saída por
  `replace` para quem abriu o link direto. *Codex na #284, app do cliente.* O mesmo vale para a porta de entrada:
  com sessão ativa, as rotas de quem ainda não entrou (CPF, código) vão para a tela da jornada com `replace`, ou o
  Voltar depois de entrar cai de novo no código. *Review da #285, `soSemSessao`.*
- **Duas ações da mesma tela em voo ao mesmo tempo.** A trava de cada botão (`useAcaoUnica`) não impede o outro:
  com o "Entrar" a caminho, o "Reenviar" trocava o código que estava sendo verificado. Ações que mexem no mesmo
  recurso (o desafio) passam pela mesma trava, e a tela deixa a outra sem ação (`aria-disabled`) enquanto uma está
  em voo. *Review da #285, tela do código.*
- **Releitura depois de recusa ou de 500 pós-commit que não confere se releu.** O `recarregar` passa pelo
  `relerSemRepetir`, que engole a falha: o botão voltava a ligar sobre a tela velha, com "Confira a tela" mandando
  conferir o que não foi relido. Depois de recusa ou de `aAcaoPodeTerAcontecido`, a releitura que decide se o
  primário volta usa `recarregarComResultado()`; com `false`, o primário fica fora e o texto ganha "Atualize a
  página para ver a situação de agora." (`textoSemReleitura`). Procure a classe em todas as ações da tela e nas
  irmãs que chamam a mesma rota. *Review da #322, B16 "Iniciar negociação" e B10.*
- **Pós-commit que trava o primário sem dar saída.** "O primário não religa no 500 pós-commit" não basta: a tela
  precisa levar a pessoa ao que provavelmente aconteceu. Na B10, a trava `emVoo` (que vale para todos os cartões) ficava
  ligada para sempre e os outros links ficavam mudos, sem aviso. Quando a escrita provavelmente aconteceu e o resultado
  aparece em outra tela, siga o caminho do sucesso (relê e navega, com o texto que não convida a repetir); quando a
  tela mostra o resultado, relê e deixe a leitura decidir o botão. *Review da #322, B10.*
- **Ação de escrita que confia numa leitura que pode ter ficado velha.** O botão que age sozinho porque a leitura disse
  "só há um" (o interesse único da B16) manda à API o id que justificou a ação, e a API confere na transação que ainda é
  assim (409 próprio se não for); sem isso, outra aba muda o dado e a ação abre o alvo errado sem confirmação.
  *Codex na #332, `AbrirNegociacaoDireta`.*
- **Retorno antecipado de estado (vazio, espera) que descarta o erro da ação.** A releitura legítima depois da recusa
  pode levar a tela a um estado que retorna antes do `ErroFlutuante` (a B10 vazia, o card da pré-aprovação): o texto
  da recusa some. E o texto mantido de propósito durante um estado precisa sair quando o estado termina, porque a
  identidade do passo que limpa o erro não vê esse estado. *Codex e review da #332.*
- **Leitura opcional que chega no meio da animação.** O texto animado montado de duas leituras (a frase e o nome
  do cadastro) começava com o que tinha e trocava o começo quando a outra chegava: o "Olá!" virava "Olá, Ana!" no
  meio da digitação, e quem tem nome via primeiro a saudação sem ele. A animação espera a leitura opcional assentar
  (`isPending` falso, com dado ou com erro) e só guarda o lugar até lá; a que falha cai no texto sem ela. *Codex na
  #333, saudação do Explorar (`aguardando`).*
- **"Desta abertura" calculado na montagem da tela.** O valor que a regra diz ser da abertura do app (a frase da
  faixa do dia), sorteado no `useState` da rota, usa a hora em que a pessoa chega à tela: quem abre às 11h58 e passa
  pela entrada ou por outra aba até o meio-dia ganha a frase da tarde. O que é da abertura se calcula no `main.tsx`,
  ao subir o app, e a tela só reaproveita. *Codex na #333, `fraseDestaAbertura`.*
- **Escolha não conferida contra as opções depois de uma releitura.** No diálogo de envio, um 500 pós-commit com
  a própria gerente escolhida relia, tirava-a das opções, e o `escolhido` continuava armado no primário; o mesmo
  com `CORRETOR_INVALIDO`. O primário desliga quando `escolhido ∉ opcoes`. *#349 (task 118), diálogo "Enviar lead".*
- **Diálogo que não se recupera da recusa de tela velha.** O "Avançar para…" relia a tela no `ETAPA_MUDOU` e deixava o
  diálogo aberto com o `de` velho: o segundo clique dava 409 de novo. A recusa que diz "a tela mudou" fecha o diálogo
  e mostra o texto fora dele (`erroForaDoDialogo` no `ErroFlutuante`); só a recusa que o diálogo ainda resolve fica
  nele. *Segunda revisão da #441, `useForcarEtapa`.*
- **Controle que mostra a resposta velha enquanto a nova chega.** O filtro trocado muda a URL, mas o painel, os chips
  e o "Filtrar (n)" liam o `recorte` da resposta anterior: até a releitura chegar, a tela desmarcava o que a pessoa
  acabou de marcar. Enquanto o dado na tela é de outro caminho (`useLeitura` diz), o controle mostra o que está na URL;
  o eco da resposta só decide quando chega a do pedido atual. *#429 (task 125-A7-fix), `recorteNaTela`.*
- **A tela de falha sem o controle que falhou.** A troca de ordem que falha mostrava a tela de erro da A02 sem o botão da
  ordem: o foco caía no `body`. A tela de falha de uma lista monta os controles da barra que a levaram até ali, e o
  foco volta ao que a pessoa usou. *#429 (task 125-A7-fix).*

### 4. Instrução que o usuário não consegue seguir

- **Mensagem pede um controle que não existe naquela tela.** "Baixe para ver" num visualizador
  sem botão de baixar. Condicione o texto à presença do controle. *#107, B09.*
- **Tela da ata identificada pelo nome do componente.** A mesma ação ("Iniciar negociação") mora em
  várias telas (B16, B05, B10): confira pelo código da tela e pelo `ExigePapel` da rota qual é a da
  ata, e mude todas as que a ata cobre. A primeira mudança da #173 pegou a B05 no lugar da B16.
  *#173.*
- **Quem lê a mensagem decidido pela pasta do componente.** O texto de uma ação diz a quem pedir
  ("Peça ao Gerente…"); confira quem a lê pelo `papeis` do usecase da rota e pela condição que mostra
  o controle, não pela pasta (`gerente/conectadas/`) nem pelo nome de uma flag. `ClienteConectada`
  serve Gerente e corretor; o "Contrato assinado" só aparece ao corretor, e uma correção passou o
  texto "para o Gerente" ali: o corretor seria mandado conferir valores que só o Gerente muda, em
  laço. *#277, A25.*
- **Flag em dois lados com ordem obrigatória de ligar.** A PR documenta a ordem e também o **sintoma
  de cada ordem errada** e como desfazer. Com `AUTH_EXIGIR_AAL2=true` na API e o
  `NEXT_PUBLIC_EXIGIR_2FA` desligado no site, todo papel interno entra, o `/equipe/me` volta 401, o
  site manda ao login com "sessão encerrada" e o laço se repete sem caminho para ativar o fator;
  desfaz desligando a flag da API. *#279.*
- **Botão que leva a um destino que não resolve.** O aviso diz "falta documento", o botão abre a
  B09, e a B09 não oferece anexar para aquela negociação. Leve o contexto (negociação, tipo) e
  garanta a ação no destino. *#103.*
- **Etapa terminal nova precisa de saída.** Ao criar um estado que encerra um processo sem encerrar a
  negociação, confira que a tela oferece recomeçar: o "nulo" que liberava a ação nunca volta, porque
  a leitura segue trazendo o encerrado para mostrar o resultado (a B08 só sinalizava a documentação
  com `financiamento === null`, e o processo não aprovado ficava nela para sempre). E confira que o
  "próximo passo" não cai no caso genérico: o card da B16 dizia que o correspondente estava cuidando
  de um processo encerrado. *#185, crédito não aprovado.*
- **Tipo que sai da regra deixa a devolução órfã.** Quando um tipo deixa de ter vaga, a devolução em
  aberto dele perde a linha da B09, mas a fila do dia continua mandando corrigir (`findDevolvidosEmAberto`).
  Siga todo leitor do estado que a vaga mostrava. *#174, FGTS e certidões opcionais (`foraDasVagas`).*
- **Tela cobra o que a regra deixou de exigir.** Quando um campo vira opcional, procure todo lugar
  que o marca como faltando, não só a validação do "Salvar": a leitura do PDF pintava de vermelho
  "Preencha" e listava em "Complete: …" os campos que a entidade já aceitava vazios. *#116, C04.*
- **Flag local que esconde um controle depois do 404 de um arquivo que pode voltar.** Um booleano
  que só zera ao remontar (o `assinadoIndisponivel` da C02) serve quando o marco é único. O formulário
  da B08 se libera de novo, e o texto manda pedir isso, mas o botão nunca voltava: amarre a flag à
  versão do dado que a releitura traz (o `formularioEm`) ou zere-a quando a leitura muda. *#276, B08.*
- **Falha depois do commit que manda "tente de novo".** Erro que o usecase só descobre depois do
  `handle` (`SAIDA_INVALIDA`, `AUDITORIA_NAO_REGISTRADA`) chega com a escrita já gravada. Como 500
  genérico, a tela dizia "Tente de novo" e a pessoa duplicava a ação: a resposta leva o código, a tela
  manda conferir antes de repetir e relê as leituras. *Erros, vazio e sessão.*
- **Saída forçada sem dizer por quê.** Quando a tela tira a pessoa sozinha (401 → login), o destino
  explica: a conta desativada entrava, caía e voltava ao login em silêncio a cada tentativa.
  *Erros, vazio e sessão, `LOGIN_COM_SESSAO_ENCERRADA`.*
- **Texto de uma ação no mapa de erros de todas.** `mensagemDoErro` serve a B08, a B16 e o Dono; um
  código que várias rotas respondem (`TRANSICAO_DE_UNIDADE_INVALIDA` vem também do cancelamento e das
  decisões de pedido) não pode ganhar ali o texto de uma ação só, e o texto comum não pode mandar
  usar um controle que aquela ação não tem ("Escolha outra" no diálogo da entrega). Texto de uma ação
  fica num mapeador dela (`mensagemDoErroDaEntrega`) que cai no comum. *Entrega do imóvel da B08
  (task 12): o cancelamento do Dono diria "a entrega não pode ser registrada. Avise o Dono".*
- **Recusa que manda usar o controle que a mesma condição esconde.** "Libere o lead" com o Liberar
  escondido pela consulta pendente. Melhor: a condição passa a aceitar a ação (o bureau desligado
  libera sem consulta) e a leitura mostra o controle; a tela relê na recusa. *#158, B02.*
- **Controle escondido que o texto ainda cita.** Ao esconder um controle até ele existir, procure o
  que dependia dele: a contagem "eventos no período" da A12 ficou sem dizer qual período quando o
  seletor saiu (o recorte padrão da API vira rótulo fixo, "Últimos 7 dias"), e a G04 e a C06
  prometiam "notificação no Hub" com o sino escondido. *#134.*
- **Opção escolhida que sai da lista de opções.** Quando as opções vêm da leitura (quem agiu no
  período, os empreendimentos da fila), trocar outro filtro tira a escolhida delas, e o rótulo caía no
  "Todas as pessoas" com o filtro valendo. Diga que ela está escolhida sem resultado. E o link que
  conta o recorte ("Ver todos os 2") não pode levar a uma tela sem ele (a fila inteira tinha 9).
  *Task 20, A12 e C01.*
- **Campo novo na resposta com o site à frente da API.** Vercel e Render sobem em momentos
  diferentes: a tela nova lê, por um tempo, a API de antes. Lista nova (as opções de um filtro) é
  lida com `?? []` (`opcoesDaLeitura`), ou a tela quebra inteira no `.map`. *Task 20.* E o eco do que
  a API aplicou (`recorte`) vale pelo valor, não pela presença: mostre o filtro da URL como escolhido
  só quando o eco diz o mesmo valor, senão "Todas". *#192, `recorteNaTela` e `creditoNaTela`.* E opção
  nova num seletor que já existia é filtro novo: o "aceito", "expirado" e "recusado" da atribuição iam à API
  de antes, que os descartava, e o seletor voltava a "Toda atribuição" sem filtrar. A opção entra pelo mesmo
  sinal de suporte do filtro novo (`atribuicoesDaFila(comOrigemECredito)`). *#197.* Quando a API de
  antes **recusa** o valor com 400 (em vez de descartar calada), o site não o manda antes de saber que
  ela o aceita: a opção só aparece com o sinal na resposta, e um valor que já está na URL espera a
  primeira leitura — o primeiro pedido vai sem ele, e o filtro só vale quando a resposta traz o sinal.
  *#281, `financeiroConhecido` com `?aba=FINANCEIRO` e `'FINANCEIRO' in contagem`.*
- **Enum novo chega na cópia do titular e nos rótulos de todas as telas.** Valor novo de enum (etapa,
  situação, resultado) passa por todo mapa de rótulo: o PDF da cópia do titular (`etapaDoProcesso`,
  que devolve o valor cru), a A16, a A05, a G04. E lookup sem fallback quebra a tela antiga: com a API
  à frente, `SITUACAO_NA_FILA[p.situacao].tom` é `undefined.tom` e a C01 cai inteira. Leia por uma
  função com selo neutro (`situacaoNaFila`, `etapaBancaria`, `situacaoDaNegociacao`) e teste um valor
  desconhecido; na API, um teste que percorre o enum inteiro. *#185, `CREDITO_NAO_APROVADO` e
  `CANCELADO` crus no PDF da cópia.*
- **Campo novo no pedido com o site à frente da API.** O contrário do item acima: o site manda um
  campo que a API de antes não conhece, o Zod dela descarta calado, e o cadastro sai "salvo" com o
  campo nulo. Campo novo que a tela exige vai numa PR do site depois da API no ar (ou com checagem de
  versão). *#174, estado civil da A14 (a parte do site foi para a #175).*
- **Filtro novo que muda o sentido do estado vazio.** Quando uma leitura passa a esconder parte
  do que existe (só o publicado, só o da carteira), releia os textos de vazio e de 404 dela: "nenhum
  empreendimento no estoque, quem cadastra é o Dono" mandava cadastrar o que já estava cadastrado,
  só não publicado. *Decisões de 29/09 (branch `fix/decisoes-pendentes`), B10.*
- **Link para rota inexistente.** Todo destino `/dwhub…` literal é cruzado com `app/` por
  `lib/hub/rotasDoHub.test.ts`; tela que ainda não existe entra com a ação desabilitada. *#106.*
- **Link do Hub montado fora do site.** O `rotasDoHub.test.ts` só lê `packages/site`: o link que a
  API escreve (e-mail de notificação) escapa dele, e foi assim que `/dwhub/notificacoes` saiu 404.
  Cruze com `app/dwhub` **e** com o `ExigePapel` da página, pelo papel de quem recebe: rota certa
  para o papel errado cai em `/dwhub/sem-permissao`. *Textos P0, `caminhoNoHub` (`email.test.ts`).*
  E a rota certa para o papel só serve se o aviso aponta para ela: a regra que não devolve `alvo` fica
  com a entidade do evento, e o `processo_caixa` (a C02, do correspondente) mandava o corretor a
  `/dwhub`. Aviso a quem não abre a entidade do evento leva `alvo`. *Task 43, `retornoDaCaixa`.*
  Com **papel efetivo** (a gerente no modo corretor), o link gravado para o papel real abre no papel de agora: na
  página só do Gerente cai na recusa, e na página dos dois papéis (cliente, negociação) cai num 404 "pode ter sido
  removido", sem saída. A recusa e o 404/403 da tela oferecem a volta ao papel real na mesma página, e a recusa leva
  o `?destino=` (o `ExigePapel` troca o endereço por `replace`). *#355, task 118 passo 3.*
- **"Tente de novo" no erro que se repete.** Um `catch` que trocou o texto único por um mapa precisa
  mapear também o código que a recusa permanente usa: na C03, o documento que passou a outro
  correspondente volta 404 `DOCUMENTO_NAO_ENCONTRADO` (`carregarNoAlcance`), e o novo mapa caía no
  "Tente de novo", que repete o 404. *Review da task 48, `decisaoDoDocumento.ts`.*
- **Destino depois do login.** Rota nova de entrada (login, 2FA, sessão que caiu) leva o `?destino=` e
  volta a ele por `destinoDepoisDoLogin` (`lib/auth/destino.ts`), que só aceita caminho do Hub do
  próprio site: o destino vem da URL, e um link com `?destino=//outro.site` seria redirecionamento
  aberto. O "Sair" do menu não leva destino. *Task 43.*
- **Saída de uma tela de entrada que traz `?destino=`.** O "Sair" de uma tela de entrada (o "Não é
  você? Sair" da ativação do 2FA) é o caminho de **outra pessoa** até o login, e o destino é de quem
  está no teclado: leve-o (`sair(comDestino('/dwhub/login', destino))`). O "Sair do menu sem destino"
  vale para quem encerra o próprio trabalho. *#279.*
- **Tela de entrada que monta sobre a sessão que ficou no navegador.** Uma tela que age na conta da
  sessão guardada (ativar o 2FA, trocar a senha) mostra de quem é a conta e oferece sair antes de
  agir: num computador compartilhado, a próxima pessoa cadastraria o próprio celular na conta de
  outra. *#279, `/dwhub/ativar-duas-etapas`.*
- **Aviso que o guard abre também é tela de entrada.** A tela para onde o guard desvia qualquer recusa
  (o aviso de conta desativada, a "sem permissão") monta também sobre a sessão que outra pessoa deixou no
  navegador. O "Sair" dela leva o `?destino=` de quem está no teclado, como o da ativação do 2FA; tirar
  o destino "para não expor o caminho da dona" deixa a próxima pessoa sem volta, e o caminho, sem dado,
  já fica na URL do 401. *#320, `ContaDesativada` (D-17).*
- **Desvio que perde o `?destino=`.** A tela que intercepta (o aviso, o login depois de uma sessão
  encerrada) recebe o destino e o passa adiante em cada saída: reativada → o destino, sem sessão → o
  login com o destino. Um `location.replace('/dwhub')` sem ele joga a pessoa na página inicial depois
  de reativada. *#320, 1ª revisão.*
- **O segundo fator antes de saber se a conta pode entrar.** O rumo de entrada decidido só pelo nível da
  sessão (`aal1` → código ou ativação) pedia o TOTP, e até o cadastrava, numa conta desativada. A conta
  se confere antes do 2FA, no login e no `rumoDoHub` que as telas de entrada usam. *#320, D-15.*
- **Texto em volta que afirma o que a leitura não confirmou.** O título do estado de falha dizia "Não foi
  possível conferir a sua conta agora.", mas o painel lateral fixo seguia dizendo "Com a conta
  desativada, nenhuma tela do Hub abre." e o ícone era o da conta desativada. Painel, ícone e subtítulo
  fixos também mudam por estado: o que só a resposta confirma aparece só no estado da resposta. Visto no
  print do relatório, não no diff. *#320, `ContaDesativada` (C-C12).*
- **Texto de vazio que esquece o recorte de quem lê.** O "ainda não tem" vale para quem não tem nada, não
  para quem tem algo que a leitura escondeu deste leitor. A B16 tirava a negociação do corretor antigo
  (`negociacaoId` nulo, a B08 dele daria 404) e a aba dizia "Este cliente ainda não tem negociação." a um
  cliente com o imóvel entregue: a troca de carteira não leva a encerrada. Liste cada motivo do nulo e
  dê a cada um o seu texto (`negociacaoDeOutroCorretor`, `negociacaoCancelada`). *Review da task 44.*
- **Pasta em `public/` com o nome de uma rota.** A Vercel serve o diretório estático no lugar da
  página, e o redirect de diretório manda a pessoa para o `*.vercel.app`: as fotos em
  `public/colaboradores/` tiravam `/colaboradores` do domínio da DW. `lib/site.test.ts` cruza
  `public/` com `ROTAS_PUBLICAS`. *#124.*
- **Promessa de canal que o dado não sustenta.** A 17 dizia "um corretor fala com você pelo WhatsApp", mas o
  cliente que nasce no app só tem e-mail: o corretor não teria para onde mandar. Antes de prometer um canal num
  texto (WhatsApp, ligação, SMS), confira que o cadastro de quem lê tem o dado. *Review da #273, 17 · Confirmar
  interesse.*
- **Automação que trava a mão de quem manda.** A distribuição automática segurava o lead 5 minutos a cada tentativa, e o
  "Enviar" da gerente recusava com `ENVIO_EM_ANDAMENTO` (45 recusas em 15 minutos): ela não tinha como agir no lead. Toda
  rotina que ocupa um recurso precisa de uma saída na hora para quem tem a palavra final, e quem perde o recurso recebe o
  motivo (`ENVIO_RETIRADO`, não "o prazo acabou"). Confira os dois lados da corrida (aceite × envio dela). *Review do
  Gabriel na #439, item 1, `EnviarLead.retirarDaDistribuicao`.*

- **Aviso que diz quem foi avisado sem saber.** "O corretor e o correspondente foram avisados" no processo sem
  correspondente, e no lead. A tela diz só quem a API de fato avisa: a leitura manda a lista (`avisados`, pela mesma
  função que a notificação usa, sem o autor e sem inativos), e o texto sai dela; sem ninguém, não promete nada.
  *Revisão da #441, `DialogoDeForcarEtapa` e os avisos da C02.*
- **Recusa que manda fazer o que a tela não oferece.** "Há correção aberta: marque-a como feita", mas a C02 da gerente
  não tinha o "Corrigido" e a A06 era só leitura. Todo texto de erro que pede uma ação aponta um botão que existe na
  tela de quem lê, com o nome do botão; se não existe, o botão entra junto com o texto. *Segunda revisão da #441.*

### 5. CSS e layout

- **Altura mínima fixa dentro de diálogo com `overflow: hidden`.** Em tela baixa (< ~800 px) o
  conteúdo é cortado e a rolagem calcula errado. Dentro do diálogo, `min-height: 0` e a área de
  rolagem fica com o que sobra. *#107.*
- **Diálogo mais alto que a janela.** O `.dwhub-fundo-escurecido` é `fixed` e não rola: com o
  `padding-top` do pen (107 px na C02) numa janela baixa (768 px com zoom 200%), o rodapé com os
  botões fica fora de alcance. A regra é compartilhada (`max-height` no cartão, corpo com rolagem,
  cabeçalho e rodapé presos, no `catalogo.css`), não um `topo` por diálogo. *#129, resolvido na
  frente N2 (`fix/hub-celular`).*
- **Item de flex que encolhe.** Zoom que aumenta `width` num filho de flex é desfeito pelo
  `flex-shrink: 1` padrão. `flex-shrink: 0` no item e `margin-inline: auto` para centrar, senão a
  sobra vai para fora da rolagem. *#102.*
- **Contraste medido num layout e prometido em outro.** O comentário do véu dizia "acima de 4,5:1"
  pelo centro da elipse, mas no celular o texto centrado vai de ponta a ponta e as pontas caíam no
  trecho que já abria: 4,25:1 no quadro branco. Meça nas pontas das linhas, em cada largura, com a
  mídia trocada por branco sob o `--teto` (pixels da captura, `pngjs`). *Landing (A9), `.scrim`.*
- **Imagem que não decodifica.** `<img>` sem `onError` deixa uma prévia em branco sem explicação. *#102.*
- **Pista visual no seletor base.** Cursor/hover de clique entra num seletor condicionado ao
  destino (`[data-clicavel]`), nunca na classe de todas as linhas. *#106, `Tabela`.*
- **Barra presa sobre a rolagem sem reservar a altura dela.** Levar a rolagem para o documento e prender a barra
  de baixo (`sticky`/`fixed`) põe o foco do teclado atrás dela: o navegador rola o alvo até o pé da janela, que a
  barra cobre (o "Sair" do Perfil ficou inteiro atrás da barra a 1366×560). E o remédio tem o seu defeito: o
  `scroll-padding` no contêiner vale também para o que fica preso dentro dele (a busca, os links da barra), e a
  cada tecla ou Tab o navegador rola a lista tentando mostrá-los. A correção que troca o contêiner de rolagem muda o
  que fica fixo e o que o foco alcança: antes de mexer, meça foco, teclado (o `scrollY` antes e depois de cada Tab e
  tecla) e janela baixa. *#319 (task 106-B), 2ª e 3ª rodadas; voltou à rolagem interna com a roda repassada da margem.*
- **`sizes` de foto `fill` + `object-fit: cover` pela largura da caixa.** Numa caixa retrato (100svh) ou de altura fixa,
  o `cover` desenha a foto com `altura × proporção`, mais larga que a caixa: o `sizes` em `vw` (ou pela largura da
  coluna) pede um candidato pequeno e a foto sai mais borrada que a crua (hero 1,98 → 1,14 px de foto por px CSS; o
  `/duvidas` abaixo de 1). Derive o `sizes` da largura **desenhada** (`max(caixa, altura × proporção)`, com a
  ampliação do zoom), faixa por faixa do CSS (quebra, teto do contêiner, vãos), e confira `naturalWidth / largura
  desenhada` contra o DPR a 820, 1024 e no celular — e o teste mede a foto desenhada, não o `getBoundingClientRect` da
  caixa. O inverso também é achado: `sizes` pelo teto do layout desde a quebra baixa o candidato 3× maior no tablet.
  *Review da task 106.10 (`tamanhosDaFoto`, `TAMANHOS_DO_PASSO`).*
- **Caractere como forma.** O "●" da triagem vinha da fonte de reserva: 12 px na caixa do pen, 6 no Chrome, e a linha
  saía 1 px mais baixa que o desenho. Ponto, seta ou marca com tamanho medido é forma em CSS (`::before` com
  `width`/`height`), como no pen, não glifo. *#429 (task 125-BC-fix7), `.dwhub-triagem-ponto`.*
- **Coluna que sobra com `min-width: 0` e conteúdo que não quebra.** A coluna do nome é `flex: 1; min-width: 0`, e a
  parte `nowrap` (o CPF mascarado) passa da célula quando outra coluna entra: a 901 px, a caixa do "Selecionar" tirou
  40 px e o CPF foi parar embaixo da Situação. Meça a coluna flexível com toda coluna opcional ligada, na largura
  mínima da faixa; o conteúdo inteiro é o piso dela (`min-width: min-content`) e o cartão rola. *#429 (task 125-D).*
- **Teto por `min-resolution` no `sizes`.** O navegador que não lê `resolution` cai na última faixa em qualquer densidade,
  e ela pode pedir a foto inteira (a 3x, `414px` → 1242 → o 1920 w). O comentário diz quanto a última faixa pede na pior
  densidade, não só "cai no X px". *Review da task 106.10, `TETO_DO_HERO_NO_CELULAR`.*
- **Comentário com premissa numérica que decide configuração.** "Não os 60 s do padrão" quando o padrão do Next 16 é
  14 400 s faz a conta de cota sair 1 440× errada. Número que justifica uma configuração cita a fonte (arquivo:linha
  da dependência ou a medida). *Review da task 106.10, `next.config.ts`.*

### 6. Acessibilidade

- **Diálogo cuja ação tira da página o botão que o abriu.** O `useFocoDoDialogo` devolve o foco a
  quem estava ativo na abertura; quando a escrita, relida antes de fechar, remove esse botão (o
  "Encerrar" com `podeEncerrar` falso, o "Liberar" do lead recuperado, a ação da linha que troca de
  chave), o `focus()` age sobre um nó solto e o teclado volta ao começo da página. Quem abre passa
  `focoDeRetorno` (a região da lista, com `tabIndex={-1}`); sem ele, o `Dialogo` cai no primeiro
  focável da tela, não no `body`. *#280, B02 e B05.*
- **Modal sem foco.** `aria-modal` promete: foco vai para dentro ao abrir, Tab/Shift+Tab ficam
  dentro, e ao fechar o foco volta para quem abriu. *#107, `Visualizador`.* Vale também para o diálogo
  feito à mão (com `FundoDoDialogo` + `CartaoDoDialogo`, sem o `Dialogo`): ele usa o `useFocoDoDialogo`
  (Esc = o secundário, `bloqueado` com a ação em andamento) e o `useIdsDoDialogo`, nunca um id fixo no
  título. *Task 46: seis diálogos estavam sem nada disso.*
  Duas armadilhas da mesma task. Um grupo de radio é uma parada só do Tab, no marcado: a trava que
  conhece só o primeiro nó da lista deixa o Shift+Tab sair pelo radio marcado (`paradasDoTab`). E o
  Esc fecha o diálogo; ligado a um secundário que navega ("Ver estoque completo" da B12), ele tira a
  pessoa da tela. Quando o secundário não é "fechar", o Esc ganha um `aoFechar` próprio. *Review da
  task 46.*
- **Linha clicável.** Não duplique alvo de foco: o `<a>` do nome já dá Tab, Enter e "abrir em nova
  aba". Clique num `<a>`/`<button>` dentro da linha não pode navegar pela linha. *#106.*

- **Pausa pelo foco numa região com `tabIndex`.** O toque e o clique também dão foco a ela: a
  pausa "com foco de teclado" virava pausa até tocar fora, e o carrossel parava no primeiro toque.
  Pause pelo `:focus-visible`, e deixe o toque com a pausa própria, que acaba sozinha. *Landing
  (A9), `CarrosselImoveis`.*
  O `:focus-visible` é de quem recebeu o foco: com filho focável (o card virou link), olhar só a
  região (`currentTarget`) deixa o card com foco de teclado sair andando da tela. Leia o `target`.
  *#148, `CarrosselImoveis`.*

- **Foco pedido debaixo da splash.** A tela que monta coberta (`inert`, `visibility: hidden`) não
  recebe foco: o diálogo aberto pelo endereço (`?registrar=1` da A15) chamava `focus()` ali, e quando
  a splash saía o foco estava no `body`. O que pega foco ao montar espera a cobertura sair
  (`useCoberto`), e o teclado de documento (Esc) não age enquanto ela está. *Carregamento com a forma
  da tela (A7), `Dialogo`.*
- **Controle em andamento com `disabled`.** O botão que desliga no meio da ação perde o foco, e
  quem usa teclado cai no começo da página. Em andamento é `aria-disabled` + `aria-busy` e o
  clique ignorado; `disabled` fica para o que não pode ser feito. *Varredura de 28/09.*
- **Andamento somado ao `desabilitado` de quem chama.** `desabilitado: !escolhido || indo` liga o
  `disabled` nativo durante a ação e desfaz o que o `carregando` do `Botao` garante. O andamento vai
  só no `carregando`; o `desabilitado` fica para o que não pode ser feito ("nada escolhido").
  *#134, `DialogoDeEscolha`.*
- **Foco programático num contêiner sem `preventScroll`.** O `focus()` padrão rola a página até o destino: devolver o
  foco a uma lista alta ou meio fora da tela faz a página pular sem a pessoa pedir (a 390 px, a lista da G02 subia
  422 px depois de "Marcar todas como lidas"). Todo `focus()` que não vem de um gesto sobre o próprio alvo leva
  `{ preventScroll: true }`. *Task 100, `Dialogo`; #316, `GuardaDoFoco`.*
- **`role="status"` num componente de toda tela.** A navbar está em todas as telas: um
  `role="status"` nela (o anúncio de uma busca) faz o `getByRole('status')` de cada tela achar dois
  e o aviso da tela ("Documento anexado.") ficar ambíguo. O anúncio da navbar é `aria-live`, sem
  o papel. *Task 22, `BuscaGlobal`.*
  O mesmo vale para dois `AvisoFlutuante` na mesma tela: cada um monta a região `role="status"`
  mesmo vazio. O merge da #191 juntou ao do registro do financeiro (#190) o do cancelamento na A06,
  e o `getByRole('status')` do aviso do follow-up achou dois. Um aviso por vez é um
  `AvisoFlutuante` só, com o texto de quem avisou. *#191, `gerente/NegociacaoConectada`.*
- **Navbar sem papel.** Estado de carregando ou de erro antes do perfil chegar não desenha a
  navbar: sem papel, ela cai no menu do administrador. *Varredura de 28/09, `ExigePapel`.*
- **Navbar do esqueleto diferente da tela pronta.** A tela conectada monta uma navbar própria para
  o `EstadoDaTela` (carregando e erro). Quem muda a área ativa ou a ação da tela pronta muda essa
  também, ou o menu pisca na área errada enquanto lê e fica errado se a leitura falha. *#172,
  `DisponibilidadeConectada`.*
- **Foco num pedaço que some sem clique.** O Esc que fecha a gaveta devolve o foco ao botão, mas a
  barra que vira gaveta sozinha (a janela estreitou) também esconde o menu e as ações: o foco de
  teclado caía no `body`. Quando a troca é automática, quem tinha o foco e saiu de vista passa o foco
  adiante (ao botão da gaveta, ou ao item da tela ao sair dela). *#233, `Navbar` com `data-gaveta`.*
- **Pedaço que o layout desmonta, em vez de esconder.** A guarda do #233 (`getClientRects`) só pega o
  que o CSS escondeu: um botão que o React **desmonta** conforme o layout (`naGaveta ? A : B`) leva o
  foco ao `body` antes de o efeito rodar, e o `activeElement` já não está na barra. Os dois mantêm-se
  montados e o CSS escolhe qual aparece. *#322, os dois "Sair" do `MenuDePerfil`.*
- **Formulário de senha nova sem campo de usuário.** Tirar o campo de e-mail de um formulário com
  `new-password` deixa o gerenciador de senhas sem saber de qual conta é a senha: ele a salva sem
  usuário, ou com o campo anterior (WhatsApp, CPF). Um `<input type="email" autoComplete="username"
  value={email} readOnly hidden />` dentro do `<form>` resolve sem campo visível. *#322, convite.*
- **Tela fora do menu com área ativa.** `ativa` põe `aria-current="page"` no item: a tela que não é
  dele (a central de notificações) não destaca nenhum (`NavbarProps.ativa`). A Auditoria destaca a
  Visão geral só porque o pen a desenha assim. *#227, G02.*
- **Link repetido numa lista de grupos.** Na lista cliente → documentos, o link de cada item com o
  nome do tipo ("Contracheque") se repete entre clientes, e a linha que agrupa é um `div` sem nome:
  na lista de links do leitor de tela os dois soam iguais e levam a clientes diferentes (WCAG 2.4.4).
  O grupo ganha nome acessível (`article`/`section` com `aria-label`, ou `ul/li`, como
  `corretor/Documentos.tsx`), ou o link leva o nome do pai (`Abrir ${e.nome}`, `gerente/Imoveis.tsx`).
  *Task 106.5, C01 "Pré-análises".*

### 7. Auditoria e documento

- **Evento que repete a etapa e é contado como chegada.** "Conformes no mês" (A07) e "concluídos no mês" (C06) contam
  eventos com `dados.etapa = CONFORME`; completar o protocolo (e registrar o contrato) gravava a etapa de novo, e o
  processo conforme há 40 dias contava outra vez. Evento que não muda a etapa não grava `etapa`; e a contagem de
  chegada usa a primeira vez (`min(em)` por `entidade_id`). Ao gravar `etapa` num evento novo, procure os leitores
  (`dados ->> 'etapa'`, o "desde quando" da C02, o tempo de análise). *Segunda revisão da #441.*

- **Entidade nova fora da categoria da auditoria.** Gravar uma ação de documento com entidade
  `documento_personalizado` não a põe no filtro DOCUMENTOS da A12: a categoria precisa incluir essa
  entidade em `CATEGORIAS_DA_TRILHA`. Teste a query filtrada de verdade, a lista e o total, com pedido,
  cancelamento e documento comum, excluindo os eventos de outros assuntos. *#226.*
- **Caminho que contorna o download auditado.** O leitor nativo de PDF do navegador tem botão de
  baixar/imprimir que usa o arquivo original: sai sem carimbo e sem evento `DOWNLOAD`. `#toolbar=0`
  só esconde no Chrome/Edge. Prévia carimbada ou pdf.js fecha de vez (decisão pendente). *#102.*
- **Outra leitura de `evento_auditoria` por entidade.** A tabela só tem índice por `(cliente_id, em)`
  e por `em`: filtrar por `entidade`/`entidade_id` é seq scan e cresce com o histórico. Antes de
  somar uma consulta à trilha numa leitura de tela, derive o valor da leitura que já existe
  (`etapasDoProcesso` devolve etapas e "na etapa desde" da mesma leitura). Índice novo é migration:
  fala com o Gabriel. *#131, C02.*
  O mesmo vale fora da trilha: uma consulta somada a um leitor que outro caminho também chama
  (`detalheDoCliente`, que o cabeçalho de cada negociação chama só pela jornada) é paga, em série, por
  quem a descarta. Junte-a à consulta que já percorre as mesmas linhas (a contagem virou o `length` de
  um `json_agg`). *#322, `DrizzleLeiturasDoHub`.*

- **Relógio do banco vs relógio da aplicação no pareamento.** `defaultNow()` (o `em` de
  `evento_auditoria`, o `created_at` sem valor) é o relógio do Postgres, e na transação é a hora do
  começo dela; `new Date()` é o da aplicação. Pareamento que compara instantes (devolvido antes do
  reenvio, abandonado antes do anexo novo) lê os dois lados do mesmo relógio: o `save` do documento
  grava `created_at`, `revisado_em` e `updated_at` com `new Date()` justamente para isso. Prove com
  `setSystemTime` deslocando a aplicação. *#150, `vagasDoHistorico` com o `em` da trilha.*
- **Papel de hoje classificando evento antigo.** O papel muda (`EditarPermissoes`), e o evento de
  auditoria guarda o da época em `autor_papel` (e o `acesso_negado` também). Decisão sobre o passado
  (esse acesso foi de corretor?) lê o papel do evento, nunca o `usuario.papel` do join; o de hoje é só
  plano B para linha sem o gravado, e documentado. O nome é o contrário: o de hoje, com a cópia do
  evento de reserva. *#150, `DrizzleTrilhaDosDocumentos`.*
- **Dado restrito que entra num evento lido por outro papel.** O `dados` do evento vai inteiro para
  todo histórico que o recorta (`DrizzleLeiturasDasAbas.historico`, que o corretor lê na B08 e na
  B16). Campo novo num evento que só um papel pode ver (a comissão do contrato, só do Gerente) sai
  do histórico dos outros papéis no servidor, e o site diz a linha sem ele. Procure todo leitor de
  `evento_auditoria.dados` e os papéis de cada um. *#188, `historicoPara`.*

- **Autor do evento antes da prova de posse.** O usecase público que põe `clienteId` no evento faz o cliente
  autor dele (`autorDe`). Pedir o código pelo CPF de outra pessoa não é ser ela: o evento leva `semPosse` e o
  autor é o sistema. *#269, `IdentificarCliente`.*

- **Campo novo nos `dados` de uma escrita auditada sem o catálogo.** O `gravar.ts` valida os `dados` de cada ação
  com `DADOS_POR_ACAO[acao].strict()` (`shared/auditoria/acoes.ts`), e o `Handler.auditar` tipa por ele: a chave nova
  derruba a ação inteira com 500, dentro da transação, em vez de ser descartada. O grafo não liga o usecase ao
  catálogo (a ligação é pelo nome da ação): procure o nome da ação em `acoes.ts`. *#316, `marcar_todas_como_lidas`
  com `tipos` (pegou na pré-revisão do plano).*
- **Texto público que promete uma exclusão que o código não faz.** "Fica guardado até você pedir a exclusão" valia para a
  conversa, mas o lead continuava com o nome, o WhatsApp e o resumo. Para cada dado que a página de privacidade cita, siga
  onde ele está gravado (a cópia no outro agregado também) e quem apaga cada um. *Vigia na #419, `Privacidade`.*
- **Duas páginas públicas que respondem diferente à mesma pessoa.** "Se você já é cliente, o cadastro fica" negava a
  `/excluir-conta`, o link do Google Play. Quem muda o texto de uma exclusão lê as outras: `/privacidade`, `/excluir-conta`,
  `/termos`, a captura e o Perfil do app. *Vigia na #421, `Privacidade`.*
- **Lista de "seções com dado" escrita à mão ao lado da lista que o PDF desenha.** A contagem da cópia esqueceu o follow-up
  mensal, que o PDF mostrava: a auditoria e o histórico diziam uma seção a menos. Seção nova entra nas duas, com um teste que
  conta cada uma. *PR da D-33, `secoesComDado`.*
- **Troca que muda o sentido do texto.** A fonte do PDF não desenha emoji, e cada um virava `?`: "tenho 👍" saía "tenho ?", que
  parece pergunta. O que se troca numa mensagem da pessoa vira uma marca que não se confunde com o texto (`[emoji]`), um por
  desenho, e a página de privacidade diz como ela aparece. *PR da D-33, `Folha.desenhavel`.*
- **Exclusão que procura só pelo vínculo e não diz o que deixou.** O dado da pessoa que ninguém ligou ao cadastro fica, e
  quem respondeu não vê. Apagar por um sinal fraco (o telefone) é pior: mostre antes do envio quantos saem e quantos
  parecem ser dela e ficam. *Vigia na #419, `apagarDoTitular`.*

### 8. Stories e régua de fidelidade

- **Controle condicionado ao callback some da story.** Se a visibilidade de um botão depende de
  `aoX` existir, a story sem `aoX` perde o botão e a régua reprova calada. Separe "mostrar" de
  "o que fazer" (`baixar` presente × `aoBaixar`). *#107, C03.*
- **Controle interativo sem `data-slot`.** A régua conta como "cru" todo interativo fora do
  catálogo (`catalogSelector: [data-slot]`). *#106, botão do `Painel`.*

- **Estilo global que muda o que o pen desenha.** Esmaecer todo botão desligado mudou ~20 telas: a
  navbar do pen tem ação desligada em cor cheia. Antes de um estilo no seletor base, rode a régua
  item a item contra a `main`; hover e cursor não aparecem na captura, cor aparece.
  *Varredura de 28/09.*
- **Alvo reexportado deriva fora do que mudou.** Reexportar os alvos depois de mudar um componente do pen, por
  outro caminho de renderização (o CLI headless contra o export antigo), troca o antialias de todo o texto, não só o
  do componente: tiles perto do limite passam a reprovar e entram na allowlist com a causa errada no `why`. Antes de
  exportar, compare o PNG novo com o da `main` fora da caixa do componente mudado, e diga a deriva no `why`. *#319
  (task 106-B), `qBToN` (180,120).* Aconteceu de novo na #348 (task 104), em três alvos de uma vez (`RbIGx`, `qzOpN`,
  `ANxCt`; ~45 mil px só na navbar do `RbIGx`): o caminho que a spec escolhe para exportar é o que deriva. Meça o diff
  fora da caixa antes de tirar uma allowlist e escreva a deriva na spec e na PR, não só no diário.
- **Alvo da régua montado de uma story sem papel, numa tela que filtra por papel.** A story da G04 lista todos os tipos
  de alerta de todos os papéis; o pen redesenhado a partir dela (`ANxCt`) mostra uma combinação que nenhum papel vê
  (o Gerente só recebia "Lead enviado" depois da #356, de outra gerente; o corretor lê outro texto na "Desistência avisada"). A régua passa porque mede a
  story. Antes de redesenhar o pen a partir de uma story, confira o papel que ela representa. *Passada aberta da #348.*
- **Export que lê uma fonte diferente da que a pessoa vê.** O export pelo MCP do app exportava o documento aberto no
  app, não o `.pen` pedido, e gravou um alvo velho dizendo "✓" (18/10). O export pela CLI lê o `.pen` salvo em disco:
  com o app aberto e uma edição não salva, o "✓" sai com o desenho antigo. Diga de onde o export lê, avise quando a
  outra fonte está aberta, e o `✓` só com o arquivo novo gravado. *#347, `scripts/fidelity/pen.ts`.*

### 9. Celular e telas estreitas

O pen desenha o Hub a 1440 px; o que muda abaixo disso mora no bloco "Celular e telas estreitas" do
fim do `catalogo.css` e é medido por `bun run test:e2e:celular` (Storybook estático, 390 e 768 px).

- **Snapshot novo que consagra uma barra ilegível.** Antes de exportar um alvo mobile, confira
  nome do arquivo e ações sem sobreposição, inclusive no ponto de toque. Controles desativados de
  PDF não devem comprimir o download; os ativos de imagem precisam de área de toque suficiente.
  Prove em 390 e 768 px com caixas e hit testing, pois a régua aceita um layout ruim quando o
  próprio alvo contém o erro. *#239, C03/B09, barra do `Visualizador`.*
- **Alvo da régua que consagra artefato do desenho.** O nó do logo da 01 apontava para uma imagem fora do
  repositório, e o PNG exportado gravou o xadrez de imagem quebrada; os cards tinham o ícone de placeholder ligado
  sobre a foto carregada. Com esse alvo, a régua obrigaria o app a reproduzir o defeito. Antes de exportar, confira
  imagens que o pen não acha e estados que o app só mostra no erro (placeholder, sem foto). *Codex na #273,
  `vHulV`, `m4I76`, `y8fQz`.*

- **Coluna fixa nova que corta ações entre o celular e o desktop largo.** Some larguras, gaps,
  padding e espaço para a coluna flexível; teste também 901, 1024 e 1085 px. Um painel com
  `overflow: hidden` não dá rolagem à pessoa, mesmo que o Playwright consiga rolar esse painel
  automaticamente para clicar. Verifique o recorte antes do clique, ofereça rolagem acessível por
  teclado onde faltar espaço e preserve os cartões abaixo de 900 px. *#235, `Equipe`.*
- **Apontamento baseado no contrato anterior à main.** Depois de integrar a base, confira a regra
  atual e os testes antes de aplicar uma restrição antiga. A task 92 tornou o WhatsApp contato de
  todo perfil, inclusive corretor promovido; CRECI e CPF continuam dados do corretor. Restringir o
  WhatsApp a `CORRETOR` quebraria o contrato novo. Prove a troca real de papel e documente no thread
  por que o apontamento ficou superado. *#235, `EquipeComCarga` × `ListarEquipe`.*

- **Gaveta ou menu que some com o foco dentro.** Fechar pelo Esc esconde o controle que tinha o
  foco, e o foco cai no `body`: o próximo Tab continua do meio da página. Devolva o foco ao botão
  que abriu; o Esc de um diálogo aberto por cima é do diálogo, e o de um submenu (perfil) fecha só
  ele. *Revisão da N2 de 29/09, gaveta da `Navbar`.*
- **Esc de um controle dentro da gaveta que fecha a gaveta junto.** A gaveta ouve o Esc no
  `document`; um controle dentro dela que também usa o Esc (fechar a lista de um combobox, limpar
  um campo) faz as duas coisas de uma vez, e a pessoa perde a gaveta e o que digitou. Quem usou o
  Esc marca `preventDefault`, e a gaveta ignora `defaultPrevented`. *Task 22, busca global na
  gaveta da `Navbar`.*
- **Saída de celular que contorna o caminho auditado.** O substituto do que não roda no celular
  (o `iframe` do PDF) não pode abrir o arquivo original numa aba: o leitor do navegador baixa sem
  carimbo e sem `DOWNLOAD`, e o Chrome do Android baixa direto. Quem tem o download carimbado é
  mandado a ele. *Revisão da N2 de 29/09, `Visualizador` (ver a seção 7).*
- **Estado de página preso em JS.** Trava de rolagem atrás do diálogo por `html:has(...)` no CSS se
  desfaz sozinha (diálogo desmontado sem fechar, dois abertos); um `body.style.overflow` num
  `useEffect` fica preso no primeiro caminho que esquece de limpar. *N2 de 29/09.*
- **Regra de celular fora da media query.** Tudo que muda o layout abaixo de 900 px vai no bloco
  final, dentro do `@media`: uma regra solta muda a captura da régua a 1440 px. Rolagem só onde a
  janela é estreita ou baixa: `overflow` no corpo do diálogo troca o antialiasing do texto.
  *N2 de 29/09.*
- **Media query pela altura no WebView do Capacitor.** No app nativo o teclado encolhe o WebView
  (`SystemBars.java`): uma regra de layout presa à altura (`min-height: 600px`) liga e desliga a cada foco de
  campo, e a tela pula entre dois layouts. Gatilho de layout de computador vai pelo tipo de ponteiro
  (`pointer: fine`), que o teclado não muda. *#319 (task 106-B), D-12.*
- **Área de toque que cresce sobre o vizinho.** O `::before` de 44 px centrado no link do WhatsApp subia sobre o nome
  do cliente, que é outro link e vem antes no DOM: o toque na metade de baixo do nome abria a conversa. A área cresce
  para o lado onde não há controle, sem `z-index`, e o teste toca o vizinho e confere o que abriu. *#429 (task
  125-BC-fix7b).*
- **Dado do cadastro sem teto num espaço medido.** As frases da saudação foram cortadas em 22 caracteres para caber
  no título ao lado do mascote, e o nome que entra junto não tinha limite: a API aceita 120, e uma palavra comprida
  sem espaço não quebra, passa por baixo do mascote ou some no `overflow-hidden` do topo. Todo dado do cadastro que
  entra num espaço de largura fixa ganha teto no código (`primeiroNome` corta em 14, com "…") e quebra onde precisar
  (`wrap-anywhere`). Prove com o maior valor que a API aceita, em 320 px. *Codex na #333, saudação do Explorar.*
- **Linha que cabe por poucos pixels no Mac e quebra no Linux.** O mesmo texto sai mais largo no Linux: as quatro abas de
  leads mediam 247 px no Mac e 258 no CI, e o interruptor da Duda caía de linha a 360 px com 9 px de folga medida. Linha
  que precisa caber se resolve com item que cede (`flex: 1 1 0`), não com respiro acertado à medida. Prove com o
  navegador do Linux: a imagem `mcr.microsoft.com/playwright` da versão do repo, `run-server` e
  `PW_TEST_CONNECT_WS_ENDPOINT` (no Mac, `--platform linux/arm64`). *CI da #449, `.dwhub-abas-de-leads`.*

### 10. Teste que não prova o que diz

- **Sonda de escrita que qualquer um recusa.** O teste de isolamento contava como "ok" todo status fora de 2xx, e
  mandava as escritas a um estado terminal (documento já aprovado, negociação entregue): sem a checagem de alcance,
  a transição inválida recusava com 409 do mesmo jeito. Na escrita, só vale a recusa de quem não alcança (401, 403,
  404), ou o alvo é um estado em que o dono conseguiria agir. *Review da task 102, `isolamento.spec.ts`.*
- **A espera que resolve no aviso anterior.** Esperar o texto antes da ação pega o aviso de mesmo texto que ainda
  está na tela (o segundo contracheque depois do primeiro): o passo fica verde sem aviso nenhum da ação nova. Espere
  o anterior sumir antes de agir. *Review da task 102, `comAviso`.*
- **O falso que ignora o dado que o teste diz provar.** O Supabase de mentira descartava a senha da conta criada e
  conferia a senha única do percurso, que era a mesma que o teste digitava: "criar a senha e entrar" passava sem a
  senha chegar. O falso guarda o que recebe, e o teste usa um valor que só o caminho testado conhece. *Review da task
  102, `supabase-local.ts`.*

- **Título promete mais do que o corpo testa.** "`%` e `_` são letras" com uma asserção só de `%`:
  tirar o escape do `_` deixava o teste verde. Cada caso do título tem a sua asserção, e cada uma
  passa pela prova do vermelho. *Varredura do corretor, busca da B04.*

- **`not.toBeNull()` sobre `x?.campo` passa sem a linha.** `expect((await passagemDo(id))?.cobrancaEncerradaEm)
  .not.toBeNull()` é verde quando a passagem nem existe (`undefined` não é `null`): o teste do contato antes da fusão
  passava com a passagem sumida em cascata. Afirme o valor (`toBeInstanceOf(Date)`) ou a linha antes do campo. *Revisão 2
  da #439, N5.*
- **Reintroduza o bug e veja o teste falhar.** O teste de rotas aceitava literal em segmento
  dinâmico (`[empreendimentoId]` casa com `unidades`) e passaria com o link quebrado de volta. Todo
  teste de regressão: volte o bug, rode, confirme o vermelho, desfaça. *#106.*
- **O papel que ganha acesso, testado como "não foi recusado pelo papel".** Quando a #343 abriu ao Gerente as ações do
  corretor, os testes viraram `expect(code).not.toBe('NAO_AUTORIZADO')`: qualquer outro erro passava, inclusive a volta
  do escopo da carteira, que a mesma mudança tinha trocado. Quando um papel ganha acesso, o teste confere o sucesso e o
  efeito (o registro existe, a leitura traz o dado de outra carteira), e o vermelho é voltar o escopo, não só o `papeis`.
  *Revisão rolante da #348 (task 104).*
- **Corrida decidida pelo relógio da infraestrutura.** O teste de duas chamadas simultâneas falhava em todo commit
  desde 29/09: a segunda esperava ~80 ms pela conexão nova do pool frio e chegava depois do vencedor. Aquecer o pool no
  `beforeAll` não basta (o `pg.Pool` fecha conexão ociosa em 10 s); aqueça logo antes da corrida, ou segure um lado
  numa transação aberta de fora. *#348 (task 104), `IniciarNegociacao.corrida`.*
- **Sonda de recurso que confere presença e não identidade.** "Qualquer resposta HTTP na porta do Supabase" contava o
  Supabase de outro projeto como o deste, e os testes gravariam no bucket dele. A sonda pede algo que só este projeto
  tem (o bucket dele, com a chave dele), e o teste dela usa um servidor falso em porta aleatória. *Passada aberta da
  #348, `tests/support/recursos.ts`.*

- **O auxiliar que monta o caso completo esconde o caso real.** Quando a regra passa a pedir mais (a segunda leva), e o
  auxiliar de teste passa a criar tudo, o estado intermediário que as pessoas vivem (só a primeira leva, antes do
  aceite) deixa de ser testado, e o defeito dele fica verde. O teste de cada etapa monta o que a etapa tem de verdade.
  *Review da task 105, `comNegociacao` da B04.*
- **"Relê antes de navegar" provado por um contador.** A tela de destino lê a mesma rota ao montar, então `leituras > 0`
  passa sem a releitura. Anote a URL da página em cada GET (ou atrase o GET) e afirme que a primeira leitura saiu da
  tela de origem. *Review da #322, B10 no 500 pós-commit.*
- **Harness de corrida que imita a escrita concorrente pela metade.** O `comSaidaDeCarteira` fazia só `update
  cliente`; a saída real (`CarteiraDoCorretor.transferir`) muda negociação, interesse, visita e lead, e o teste
  exigia um resultado exato que era um estado impossível (negociação aberta em nome do corretor antigo). Chame a
  escrita real. *#349 (task 118), `IniciarNegociacao.corrida`.*
- **Módulo que decide pelo ambiente ao ser importado.** O `react-dom/client` olha se há `document` uma vez só: importado
  no topo de um teste, antes do happy-dom, ele para de ouvir o `input` em todo arquivo que roda depois. A ordem dos
  arquivos no `bun test` é a do disco, então passava no Mac e caía no CI às vezes. Import desses vai no `preload`, e se
  prova rodando as duas ordens e com `--randomize --seed`. *#408, `packages/app/tests/setup.ts`.*
- **Um teste que estraga o servidor para os seguintes.** No `next dev`, o pedido cancelado enquanto o otimizador gera a
  imagem prende aquela imagem até reiniciar. O teste que acabava no meio do `aquecerCapas` passava, e 11 outros, em 390 px,
  estouravam os 30 s. Quando muitos testes caem juntos no `goto`, procure o que o anterior deixou no servidor, e não no
  teste que caiu. *#408, `packages/site/e2e/prepararImagens.ts`.*
- **Pré-condição engolida pelo capturador de erro.** `expect(await alguemEsperandoTrava()).toBe(true)` dentro de
  `codigoDe(db.transaction(...))` vira string, e `not.toContain('40P01')` passa sem corrida. Confira o resultado
  exato de cada lado. *#349 (task 118), corridas da gerente.*
- **`toHaveCount(0)` com um nome que não existe mais.** A B02 trocou "Enviados pelo Gerente" por "Enviados para você", e
  os e2e que afirmavam "a região sumiu" continuaram verdes com o nome velho, enquanto os que procuravam a região caíam no
  CI. Ao mudar um texto, `grep` o texto velho em `e2e/` e nos testes, e prefira afirmar a presença antes da ausência.
  *Review do Gabriel na #439, `envio-do-lead.spec.ts`.*

### 11. Script local, banco e segredo

- **Bateria que trunca a 5437 sem a trava.** Toda semente que roda `TRUNCATE` no banco local passa pela trava
  `/tmp/dw-aprova-5437.lock` (`packages/app/e2e/rodar.ts`), com um nome só no README: senão duas baterias apagam
  os dados uma da outra no meio da rodada. *Review da task 102, `test:api-real`.*

- **Trava de banco que confere só o `hostname`.** O `pg` lê a URL com o `pg-connection-string`,
  que deixa `?host=`/`?hostaddr=` da query valerem sobre a autoridade: `new URL(u).hostname` diz
  `127.0.0.1` e o `TRUNCATE` vai para o remoto. Confira todo host que o driver usa. *E2E do
  percurso, `scripts/percurso/bancoLocal.ts` (o `tests/setup.ts` tem a mesma brecha).*
- **Segredo com `??=` num processo que assina token.** O `nx` e o `bun` na raiz carregam o `.env`
  da raiz (o remoto); um script local que herda `AUTH_JWT_SECRET` e emite sessão para quem pede
  (senha fixa, refresh sem senha) emite JWT que o remoto aceita. Segredo e destino externo de
  script local são impostos (`=`), nunca padrão. *E2E do percurso, `scripts/percurso/ambiente.ts`.*
- **Spec com config própria que a config padrão também pega.** `testDir: './e2e'` sem `testIgnore`
  roda no `test-e2e` do CI o spec que precisa de API e banco semeados. Confira com
  `playwright test --list`. *E2E do percurso.*
- **Lista mudada que um e2e fixa.** O CI não roda o e2e: o Financeiro entrou no menu do avatar do
  Gerente com o unitário atualizado, e o `sair.spec.ts`, que fixa os itens na ordem, ficou vermelho
  na integração. Quem muda um menu, uma navbar ou um texto procura o texto antigo em `e2e/` e roda
  os specs que o citam. *#190, `menuDoPerfil`.* Aconteceu de novo na #197: o "Metas e desempenho" da 73
  no menu (`sair.spec.ts`) e o selo do envio da 76 no lugar do "Aguardando … · até" (`envio-do-lead.spec.ts`).
- **`when` do journal fora de ordem entre migrations geradas em paralelo.** O drizzle só aplica
  migration com `when` maior que o último `created_at` aplicado, e pula a do meio sem erro: a 0051
  gerada antes da 0050 de outra branch sai com `when` menor, e o banco que já tem a 0050 nunca
  recebe a 0051. Confira que o `when` é estritamente crescente na ordem do `_journal.json`, e que
  dois snapshots não têm o mesmo `prevId` depois do merge (é colisão do `drizzle-kit generate`: o
  próximo `generate` parte do snapshot errado). *#181, `0051_dados_do_corretor_no_convite`.*
- **CHECK novo com backfill: o backfill tem de respeitar o CHECK para todo dado legal de hoje.** A
  migration que cria o `CHECK` e depois preenche a coluna nova a partir de dado antigo aborta em
  produção quando algum dado que o sistema aceitava viola o `CHECK`: a 0057 punha o valor da unidade
  como VGV sob `vgv > 0`, e a unidade de valor 0 (que o cadastro aceitava) derrubaria a migration
  inteira. O `WHERE` do backfill filtra pelo mesmo predicado do `CHECK`, com teste de migration para o
  caso, e a linha em `docs/migrations-pendentes.md` traz a consulta que conta esses dados antes de
  aplicar. *#188, `0057_vgv_e_comissao`.*
- **Backfill que roda antes do deploy e a API de antes segue escrevendo.** A migration que vai à mão
  antes da API nova preenche a coluna dos dados de hoje, mas a API de antes continua criando linhas
  sem ela até o Render trocar: essas ficam sem valor para sempre. O backfill tem de ser reexecutável
  (só onde a coluna é nula) e o procedimento diz para rodá-lo de novo depois do deploy, com a
  consulta que confere. *#188, `0057_vgv_e_comissao`.*
- **Idempotência pelo nome num banco com vários schemas.** `IF NOT EXISTS (SELECT 1 FROM pg_constraint
  WHERE conname = …)` e `pg_type WHERE typname = …` acham a constraint ou o tipo de **outro** schema do
  mesmo database: no banco de teste (um schema por worktree) a 0058 falhava ("type motivo_follow_up does not
  exist") e as FKs e os `CHECK`s da 0050–0061 não nasciam no schema novo, e o teste do `CHECK` da venda
  passava a falhar. Em produção (um schema só) não muda nada, mas a conferência é pela tabela (`conrelid =
  '"tabela"'::regclass`) ou pelo schema (`typnamespace`). *#197, 0062 (as de antes já estavam na `main`).*
- **Script que monta o container à mão.** `scripts/seed-demo-correspondente.ts` lista os registries
  um a um: o usecase que ganha dependência de outro domínio (o `RegistrarRetorno` pedindo o
  `FinanceiroRepository`) quebra o script, e tarde: sem o registry, o tsyringe constrói a classe
  abstrata do token e só a primeira chamada cai (`daNegociacao is not a function`). O script nem está
  no `include` do `tsconfig`, e o `execute` não tipa pelo schema zod: um `tipo: 'EXIGENCIA'` fora do
  `TipoRetorno` ficou lá até o zod recusar. Quem muda o construtor ou o input de um usecase procura
  os scripts que o chamam (`grep -rl <Usecase> scripts`). *#184.*
- **Regra de processo removida leva junto a proteção que dava sem querer.** Antes de apagar uma regra
  do `CLAUDE.md`, liste os casos que ela cobria além do motivo escrito nela, e confira cada um contra a
  configuração real do repo (métodos de merge, proteção de branch: `gh api repos/<dono>/<repo>` e
  `…/branches/main/protection`). "Último commit de cada push do Gabriel" existia pelo deploy de branch,
  que a task 39 tirou, mas também garantia a ponta da `main` sob "Rebase and merge", "Squash" e push
  direto, que o repo aceita sem proteção. *#275.*
- **README que manda subir a API pela raiz.** O `bun run dev` da raiz passa pelo `nx`, que injeta o `.env` da raiz
  (o banco remoto). Todo README ou passo a passo novo que sobe a API, roda migration ou teste manda de dentro de
  `packages/api`, com a URL local. *Review da #274, README do app.*
- **Procedimento manual que contorna o caminho automatizado perde as travas dele.** O texto mandava
  `drizzle-kit migrate` direto (sem o classificador e sem os prazos de lock do release), com `sslmode=require` sem
  CA, conferindo só a contagem do `/version` e sem dizer como voltar ao auto-deploy desligado. O caminho de exceção
  reusa os módulos do caminho normal (ou herda cada trava dele por escrito) e diz como sair do modo. *Codex na
  #283, `scripts/release/manual.ts`.*
- **Código de saída que diz "pode" num modo de ensaio.** O `manual.ts` saía com 0 no `DRY_RUN` mesmo com a
  migration da PR pendente, e o `CLAUDE.md` punha "DRY_RUN" e "saída 0" na mesma frase: quem gateia pelo código de
  saída mesclaria antes da migration. Quando a saída é o sinal de uma decisão, ela vale o mesmo em todo modo.
  *Review da #283.*
- **Modo de ensaio que só entende uma grafia.** `DRY_RUN === 'true'` lê `DRY_RUN=1` e `TRUE` como "aplique". Enquanto a
  retida parava sempre, o estrago era pequeno; com um código que a libera, quem pediu o plano aplicaria um `DROP`. A
  variável que separa ensaio de produção recusa o valor que não conhece. *#422, `parseManualConfig`.*
- **Trava aberta num roteiro feito para o caso leve.** O passo a passo da migração à mão supunha migration que só
  acrescenta: aplica antes do merge, e a API antiga segue no ar. Com a retida liberada por ele, um `DROP COLUMN` quebraria
  essa API até o deploy. Quem abre uma trava relê o roteiro inteiro com o caso novo, inclusive as mensagens ("Nada foi
  aplicado" saía depois do `apply`). *Vigia na #422, `docs/release-pipeline.md` e `summarizeManual`.*
- **Aprovação conferida num arquivo que é relido na hora de usar.** O código vale para o SQL lido antes, e o drizzle relê
  o `.sql`: trocado no meio, o SQL novo entrava e a conferência, que também relia, dava certo. Guarde o hash do que foi
  aprovado e compare com ele depois. *Vigia na #422, `manualMigrate`.*
- **Trava de recurso compartilhado solta só no caminho feliz.** O wrapper do e2e soltava a trava do 5437 no fim e
  no Ctrl+C, mas um agente encerrado por tempo (`SIGTERM`) a deixaria presa, e todos os outros esperariam para
  sempre. Quem toma uma trava entre processos a solta em todo sinal de encerramento, e o teste usa uma trava de
  mentira, nunca a de verdade. *Review da #285, `packages/app/e2e/rodar.ts`.*
- **Trava solta em todo sinal, mas sem prazo.** A rodada que não termina (teste preso, servidor que não responde)
  segura a trava sem sinal nenhum chegar: em 20/10 o e2e da 31-F ficou 18 minutos com a trava do 5437 e a fila
  inteira parou até o coordenador encerrar. Quem toma uma trava compartilhada põe um prazo no próprio processo, que
  encerra o filho e solta a trava, com teste de um comando que não termina. *#308, `packages/app/e2e/rodar.ts`.*
- **Prazo que mata o shim e deixa o neto.** No Windows, uma CLI instalada pelo npm (`pen`, `playwright`) é um `.cmd`:
  `Bun.spawn` passa por `cmd.exe`, e `proc.kill()` derruba só ele, enquanto o `node.exe` neto segue vivo segurando os
  pipes (e o `await` dos pipes nunca termina). Quem encerra no prazo mata a árvore (`taskkill /PID <pid> /T /F`), com
  teste de um `cmd /c node …` que não termina e a busca do neto depois. *#347, `scripts/fidelity/pen.ts` (`rodarCli`);
  a conferir no `packages/app/e2e/rodar.ts`.*
- **Porta configurável que cai numa porta fixa interceptada.** A porta do e2e passou a vir de variável, e a 3101 é a
  da API de mentira que ~60 specs interceptam com `page.route('http://localhost:3101/**')`: com o site nela, a rota
  captura a navegação do próprio site. A porta configurável recusa as portas fixas que os testes interceptam.
  *#347, `packages/site/e2e/portas.ts`.*
- **Código de saída que decide um lote cujo resultado é por item.** A CLI do pen sai 0 com um id inexistente e pode
  sair ≠ 0 depois de gravar parte do lote; lançar pelo código antes de ler cada item perdia os prontos e o relatório
  por item. O resultado sai por item (a linha do item e o arquivo novo), o código só decide quando nenhum item deu
  certo, e o motivo de cada item não cita a falha de outro. *#347, `exportarPelaCli`.*
- **Migration renumerada só pelo nome.** Duas branches com a 0086: a que entra depois vira 0087, mas o `drizzle-kit
  migrate` aplica só o que tem `when` maior que o da última aplicada, e pula em silêncio a de `when` menor. Refaça o
  `when` (maior que o da anterior), o snapshot sobre o da anterior (`prevId` = `id` dela) e confira que o `generate`
  não gera diferença; prove num Postgres do zero e num banco que já tem só a outra. `journal.test.ts` guarda a ordem.
  *Junção da #439 com a #441, `0087_distribuicao_automatica`.*

## Responder na PR

- Uma linha por thread, em português: "Corrigido em `<sha>`: o que mudou" ou "Fica como está:
  por quê". Resolva o thread que foi corrigido.
- Não assine como gerado por IA. O servidor acrescenta um rodapé "Generated by Claude Code" a tudo
  que é postado: em comentário da conversa (issue comment), edite e tire; resposta de review não
  dá para editar pela ferramenta, então prefira responder por comentário da conversa citando o
  thread.
