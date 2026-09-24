# Hub sem admin: o corretor opera, o dono cuida da casa

**Data:** 2026-09-23
**Status:** decidida. Revisada em 23/09 com as respostas do P.O. e com a review do Codex no PR.
Próximo passo: o plano de implementação da fase 1.

## Por quê

As telas do admin (A01–A16) ficaram poluídas. Boa parte do dia a dia do corretor passava por uma
aprovação do admin (troca de unidade, cancelamento), e o admin repetia as telas de operação do
corretor e do correspondente. A mudança tira essa camada: quem está com o cliente decide.

**A regra-mãe (P.O., 23/09):** tudo o que o admin fazia sobre um cliente, o corretor passa a
fazer. Some o pedido de permissão do corretor ao admin. A única diferença entre o corretor e o
antigo admin é o alcance: o corretor só enxerga e só age sobre os clientes dele.

**Sucesso:** o corretor faz o trabalho dele sem abrir solicitação; não existe fila de aprovação
no dia a dia; o dono enxerga a casa inteira, mas não opera o dia a dia de ninguém.

## Decisões

| # | Decisão | Origem |
|---|---|---|
| 1 | O corretor faz tudo o que o admin fazia sobre cliente, **restrito à própria carteira**. Não vê cliente de outro corretor. | Gabriel + P.O. |
| 2 | Some o pedido de permissão do corretor ao admin. Troca de unidade e cancelamento são ação direta dele. | P.O. |
| 3 | **Exceção à regra 1: aprovar e devolver documento é só do correspondente bancário**, inclusive o documento que o corretor anexou e o que o cliente enviou pelo app. O corretor anexa; não aprova. | P.O. — substitui a decisão 3 da primeira versão desta spec |
| 4 | O correspondente pede correção ao corretor por um campo próprio (já desenhado no pen), em qualquer etapa. | P.O. |
| 5 | **Cliente sempre tem corretor.** Quem entra pelo app sem código de corretor é distribuído automaticamente, por menor carga, como já acontece com o correspondente. Não existe "lead sem corretor". | P.O. |
| 6 | O corretor sinaliza que a documentação obrigatória está **anexada**. Nesse ato o correspondente é atribuído e o processo nasce. O correspondente recebe os documentos, aprova ou devolve, envia ao banco e responde se está conforme, com pendência ou para reenviar. | P.O. |
| 7 | O corretor cancela a negociação direto em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`, com motivo. O processo no banco é encerrado na mesma transação e o correspondente é avisado. | P.O. |
| 7a | **Depois do contrato assinado, o corretor não cancela** — desfazer contrato assinado no banco não é gesto de corretor. Ele **avisa o Dono** ("cliente quer desistir", com motivo), e o Dono cancela direto na negociação. É aviso, não solicitação: não há fila, estado nem aprovação. | P.O. |
| 8 | Troca de unidade sem limite de valor, de empreendimento ou de número de trocas: é alinhada entre corretor e cliente. **Trocar de unidade não aprova o crédito para ela** — a análise do banco continua valendo para a unidade nova. Motivo obrigatório, registrado na auditoria. | P.O. |
| 9 | Abrir o processo e registrar o contrato assinado: corretor e correspondente. O contrato é registrado depois de `CONFORME` (fluxo do correspondente, item 20). | Gabriel |
| 10 | As tarefas que não são de cliente nenhum ficam com um perfil novo, **Dono**: equipe, redistribuição, G05, auditoria, LGPD e estoque. A regra-mãe vale para o que é sobre cliente; corretor não convida nem desativa colega. | Gabriel + P.O. |
| 11 | **O Dono vê todos os clientes**, só leitura: lista, detalhe do cliente e da negociação, documentos (auditado). Ele não opera; as únicas ações dele sobre cliente são a 7a e a 12. | P.O. |
| 12 | **Acesso ao documento depois do prazo fica como a LGPD pede:** o prazo é editável na G05, e passado ele o corretor pede e o Dono libera. É a única solicitação que sobra no sistema. | P.O. |
| 13 | O admin de imóveis some; o **estoque vai para o Dono**. | Gabriel |
| 14 | O corretor tem o **WhatsApp do cliente** à mão. | Gabriel |

### Adotadas por padrão em 23/09

Sugestões levantadas na revisão da spec que o P.O. não contestou. Mudar qualquer uma é decisão
nova, não detalhe de implementação.

**Dono**
- Um ou mais Donos. Dono convida Dono; o sistema recusa desativar ou rebaixar o último.
- Uma pessoa não é Dono e corretor ao mesmo tempo. Quem vende usa conta de corretor, com outro
  e-mail (o usuário tem um papel só e o e-mail é único).
- O Dono não cadastra cliente. A14 é do corretor, e o cliente nasce na carteira de quem cadastrou.
- Quando um corretor sai, desativar exige escolher o corretor de destino, e a carteira inteira
  (clientes, negociações, visitas) muda de uma vez, com auditoria. Negociação com processo aberto
  mantém o correspondente. É também assim que o Dono destrava a negociação parada de um corretor
  ausente: redistribui, e o corretor novo age.
- O aviso "cliente quer desistir" (7a) chega aos donos ativos e abre a negociação. Na fase 1, antes
  de existir o Dono, chega aos `ADMIN_GERAL`.
- O Dono recebe, como recurso, os avisos que hoje caem nos admins quando o responsável está
  inativo: retorno do banco, processo parado, cliente sem contato.

**Prazo de acesso (task do Pablo)**
- O prazo de acesso ao documento depois do fim da negociação é um valor único da imobiliária,
  entre 1 e 365 dias, editado pelo Dono na G05.
- A B09 mostra a data real em que o acesso daquela negociação termina, não "30 dias" fixo, e,
  depois do pedido, "pedido enviado ao Dono em dd/mm".
- O pedido de liberação avisa os donos ativos e aparece na visão geral deles. O Dono pode abrir o
  documento antes de liberar, porque vê todos os clientes (decisão 11).
- A liberação dura o prazo vigente no momento em que é concedida.
- Liberações pendentes na virada da fase 2 passam ao Dono sem travar a migração: não prendem
  unidade.

**Pedidos do titular (task do Pablo)**
- Sem notificação de pedido novo, como o P.O. já tinha decidido (3.3 e 8.3). A visão geral do Dono
  mostra os pedidos que vencem em até 3 dias.
- O Dono responde como encarregado de dados. O papel continua um só (P.O. 1.2).
- Na correção de dados, o aviso vai ao correspondente **e ao corretor**, que usa telefone e e-mail
  do cliente.
- Eliminação com negociação ou processo vivo: o Dono recusa. Se o titular desistir da compra, o
  corretor cancela a negociação e depois o Dono elimina.
- A A16 mostra a situação do titular (etapa da negociação, processo no banco, contrato, corretor,
  correspondente) e leva ao detalhe do cliente, que o Dono enxerga (decisão 11). É o que ele usa
  para justificar uma recusa.
- Havendo mais de um Dono, qualquer um atende qualquer pedido; o histórico registra o autor.

**Consulta de crédito (task do Pablo)**
- Bloqueio e reconsulta resolvida avisam o corretor responsável (o cliente sempre tem um).
- O corretor vê só o desfecho: liberado, bloqueado ou pendente. Nada do bureau vai para a tela.
- `consulta_serasa` fica enquanto a jornada estiver viva; na eliminação, o CPF é anonimizado; o
  pedido de acesso inclui as consultas.
- A janela de reuso da consulta (30 dias) é editável na G05. É outra regra, não o prazo de acesso.
- O corretor liberar à mão um cliente bloqueado (`LiberarContinuacao`) continua sem aprovação,
  com motivo obrigatório.

## Sem pergunta em aberto

Tudo o que a revisão levantou está decidido acima.

**O Dono é o admin de hoje, não uma promoção.** O admin é um cargo especificado, e já vê todos os
clientes. A mudança não mexe em quem ele é: dá liberdade ao corretor e tira do admin o que era
operação e aprovação. Por isso a migração só leva `ADMIN_GERAL` a `DONO` (ver "Migração de dados").

## O que isto substitui

A entrevista do correspondente de 23/09 (`docs/fluxo-do-correspondente-2026-09-23.md`) foi feita
antes desta mudança. Prevalece o que está aqui:

| Item | O que a entrevista registrou | O que vale agora |
|---|---|---|
| 1 | Quem abre o processo é o correspondente, na mão. | O processo nasce quando o corretor sinaliza a documentação anexada (decisão 6). |
| 2 | Atribuição do correspondente quando o corretor sinaliza: **provisória**. | Confirmada. Pode virar código e migration. |
| 11 | Inconformidade vira pendência do corretor quando o correspondente julga que ele resolve. | Continua, e ganha o campo de pedido de correção (decisão 4). |
| 13 | "Trocar correspondente" fica como botão morto na A05/A08. | Sai com as telas. A redistribuição é do Dono. |
| 16 | O admin continua podendo avançar a etapa comercial para destravar. | Sem admin. O Dono redistribui a carteira e o corretor novo age. |
| 17, 18 | O cancelamento continua passando pelo administrador. | Direto pelo corretor até o financiamento; depois do contrato, aviso ao Dono, que cancela (decisões 7 e 7a). O processo no banco morre junto, como os itens já pediam. |
| 17 | O admin continua com o seletor de corretor na A14. | A14 é só do corretor. |
| 17 | A aba Documentos da A05 ganha leitura própria. | Perde o objeto: a A05 sai. |

E a primeira versão desta spec (commits `c771787` a `2674e75`), nos pontos: a revisão de documento
passava ao corretor e a C03 virava leitura; o Dono tinha a fila "Leads sem corretor" e não via
cliente; o contrato aparecia em `AGUARDANDO_ASSINATURA`; o corretor cancelava em qualquer etapa.

## Papéis

Antes: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `ADMIN_IMOVEIS`, `ADMIN_GERAL`.
Depois: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `DONO`.

| Papel | Faz |
|---|---|
| Corretor | Tudo o que o admin fazia sobre cliente, na própria carteira: leads, clientes (inclusive cadastrar), interesses, visitas, negociações, anexar documento, troca de unidade, cancelamento até o financiamento, aviso ao Dono depois do contrato, sinalizar documentação anexada, registrar o contrato assinado, liberar continuação de bloqueado, pedir acesso ao documento depois do prazo. **Não aprova documento.** |
| Correspondente | Como hoje: processos atribuídos, **revisão de documento**, simulação, retorno do banco, pedido de correção ao corretor, registrar contrato. Continua com as leituras de clientes e financiamentos que usa hoje (A03 e A07 na visão dele). |
| Dono | **Vê todos os clientes, só leitura.** Equipe (convidar, desativar, editar papel), redistribuição de carteira quando um corretor sai, redistribuição de processos entre correspondentes, G05, auditoria, pedidos do titular (LGPD), estoque, liberação de acesso depois do prazo, cancelamento de negociação com contrato assinado. Não opera o dia a dia. |

## O que muda no domínio (`packages/api`)

**Papel** (`shared/auth/Papel.ts`): sai `ADMIN_GERAL` e `ADMIN_IMOVEIS`, entra `DONO`.
`PAPEIS_INTERNOS` passa a ser `CORRETOR, CORRESPONDENTE, DONO`.

**A varredura da regra-mãe.** 29 usecases têm hoje `papeis` com `CORRETOR` e `ADMIN_GERAL`
(lead, cliente, interesse, visita, negociação, documento). O `ADMIN_GERAL` sai e fica o
`CORRETOR`, que já é filtrado pela carteira. 18 têm `CORRESPONDENTE` e `ADMIN_GERAL`: o
`ADMIN_GERAL` sai. Os quatro `switch` exaustivos de escopo (`EscopoDeClientes.ts:18-40`,
`EscopoDeNegociacoes.ts:18-36`, `AcessoAoDocumento.ts:67-91`, `carregarProcesso.ts:25-29`)
ganham o caso `DONO` com o **alcance total que o `ADMIN_GERAL` tem hoje** (decisão 11). Ver não é
agir: o que impede o Dono de operar é a lista `papeis` de cada escrita, que não o inclui. As
leituras (`ListarClientes`, `ObterCliente`, `ObterNegociacao`, `ListarDocumentosDoCliente`,
`ObterDocumento`, `BaixarDocumento`, `ListarEventos`) trocam `ADMIN_GERAL` por `DONO`, e o
download pelo Dono segue auditado como o do admin.

**Solicitação:** `TROCA_DE_UNIDADE` e `CANCELAMENTO` deixam de ser solicitação e viram ação
direta do corretor. `AprovarSolicitacao` já executa as duas (`moverUnidade`,
`cancelarNegociacao()`); esse código muda de lugar para dois usecases do corretor, com a mesma
auditoria. `AbrirSolicitacao` passa a aceitar só `LIBERACAO_DE_ACESSO`. **O enum
`TipoSolicitacao` mantém os três valores:** há linhas decididas no banco, e `Solicitacao.restore`
valida contra `Object.values(TipoSolicitacao)` — tirar um valor faz qualquer linha antiga estourar
`SOLICITACAO_CORROMPIDA`. O que muda é o input. `AprovarSolicitacao` e `RecusarSolicitacao` passam
a `[Papel.DONO]`.

**Cancelamento:** um usecase só, `CancelarNegociacao`, com `papeis = [CORRETOR, DONO]`. O corretor
cancela em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`, na carteira dele; o Dono cancela só em
`CONTRATO_ASSINADO` (decisão 7a) — nas outras etapas é trabalho do corretor. Nasce o usecase
`AvisarDesistencia` (corretor, só em `CONTRATO_ASSINADO`, motivo obrigatório): grava auditoria e
dispara o aviso aos donos, sem criar solicitação.

**Documento:** `AprovarDocumento`, `DevolverDocumento` e `ListarParaRevisao` passam de
`[CORRESPONDENTE, ADMIN_GERAL]` para `[CORRESPONDENTE]`. **Documentos do onboarding:** são gravados com `negociacaoId: null`
(`EnviarDocumentoDoOnboarding.ts:70`), e hoje só o admin os revisa — o correspondente nem os
alcança (`AcessoAoDocumento.ts:79`) e `findPorSituacao` filtra por negociação
(`DrizzleDocumentoRepository.ts:114`). Sem ajuste, eles ficam fora de toda fila. O ajuste:
- `AcessoAoDocumento` deixa o correspondente alcançar o documento sem negociação do **cliente**
  de uma negociação atribuída a ele;
- `ListarParaRevisao` do correspondente seleciona por negociação atribuída **ou** por cliente
  dessas negociações com `negociacaoId` nulo;
- antes da sinalização (decisão 6) ainda não há correspondente, e o documento espera — é o
  desenho, não um buraco: é a sinalização que entrega a leva. Até a 1D, o `ADMIN_GERAL` continua
  revisando o documento que ainda não tem correspondente; a 1D fecha isso.

**Comportamento esperado (24/09):** o correspondente alcança o documento do onboarding pela
negociação **ativa** do cliente, o mesmo recorte de `EscopoDeClientes`. Quando a negociação
encerra, ele deixa de alcançar esse documento. O documento da negociação ele continua alcançando
depois do fim, como já era.

**Um dono só no onboarding (revisão do #69, 24/09):** do lado do corretor, o documento do
onboarding é do corretor da negociação **ativa** do cliente, nas três pontas: acesso, aviso da
correção e fila de correções. Se a carteira está com outro corretor, esse outro deixa de alcançar.
Sem negociação ativa, o corretor não é avisado da correção, porque não há onde reanexar (anexar
exige negociação), e a devolução entra na fila dele quando a negociação nascer. Até lá, o corretor
da carteira só lê.

**Pedido de correção (decisão 4, fechada em 24/09):**
- **Pedido de correção = devolver na C03.** É o campo "Motivo da correção", com o documento em
  revisão, em qualquer etapa do processo. `DevolverDocumento` já existe; o que falta é o aviso ao
  corretor e a pendência que fecha quando ele reanexa.
- **Documento já aprovado que a Caixa recusa = retorno do banco** (inconformidade,
  `RegistrarRetorno`). Não há ação de correção para documento aprovado.

**Financiamento:**
- `AbrirProcessoCaixa` e `RegistrarContratoAssinado` passam a `[CORRETOR, CORRESPONDENTE]`. **Não
  basta a lista:** `AvancarEtapa.peloFinanciamento` (`AvancarEtapa.ts:90`) recusa quem não é
  correspondente ou admin. Com o corretor aceito, `RegistrarContratoAssinado` sempre daria
  `NAO_AUTORIZADO` e `AbrirProcessoCaixa` também, com a negociação em `INICIADA`.
- Cancelar a negociação encerra o `ProcessoCaixa` vivo como desistência, na mesma transação, e
  avisa o correspondente. Respeitar a ordem de travas documentada em `AbrirProcessoCaixa.ts:52`
  (processo antes da negociação).
- `RedistribuirProcessos` passa a `[DONO]`.

**Equipe:** tudo que é `[ADMIN_GERAL]` em `equipe/` passa a `[DONO]`. `ULTIMO_ADMIN_GERAL` vira
"último Dono" (`DesativarUsuario.ts:41-46`, `EditarPermissoes.ts:51`,
`DrizzleUsuarioRepository.ts:77-81`, `MockUsuarioRepository.ts:62`, `equipe/errors/index.ts:26`,
`equipe/handlers/internal.ts:53,56`). O SQL cru de `DrizzleLeiturasDoHub.ts:1055,1066,1090`
(aba de administradores e convites) não é pego pelo tipo e precisa ser trocado à mão. Nascem dois
usecases:
- **`TransferirCarteira`** (`[DONO]`): move clientes, negociações ativas e visitas futuras de um
  corretor para outro, na mesma transação, com auditoria de origem e destino. `Cliente.atribuirCorretor`
  recusa trocar um corretor existente (`CLIENTE_JA_TEM_CORRETOR`, `Cliente.ts:99-104`), então a
  entidade ganha um método próprio de transferência, que exige o corretor de origem. Negociação com
  processo aberto mantém o correspondente. `DesativarUsuario` de um corretor com carteira não vazia
  **exige** o destino e chama a transferência na mesma transação; sem destino, recusa. Assim
  nenhuma carteira fica presa a uma conta inativa.
- **Distribuir o cliente do app** sem código de corretor, por menor carga, no momento em que a
  jornada cria o cliente.

**Estoque e configurações:** `ADMIN_IMOVEIS` em `estoque/` e em `hub/`
(`EstoquePorEmpreendimento:51`, `UnidadesDoEmpreendimento:47`) passa a `[DONO]`. G05 e auditoria,
`[DONO]`. A G04 **não** é do Dono: é a preferência de alertas de cada pessoa, e segue com
`PAPEIS_INTERNOS`.

**Leitura do Hub (`hub/usecases`):**
- **Ficam, com `[DONO]` no lugar de `ADMIN_GERAL`:** `CarteiraDeClientes`, `DetalheDoCliente`,
  `DetalheDaNegociacao` e `ClientePorCpf` (decisão 11). `CarteiraDeClientes` continua servindo
  também o correspondente, como hoje.
- **Fica só com `CORRESPONDENTE`:** `FilaDeProcessos`, a tela de financiamentos dele.
- **Ficam para o Dono:** `EquipeComCarga`, `TrilhaDeAuditoria` e uma visão geral nova, pequena, no
  lugar de `VisaoGeralAdmin`.
- **Saem:** `ListaDeNegociacoes`, `DetalheDoProcesso` na versão do admin (o processo aparece dentro
  da negociação) e `FilaDeLeads` do admin, porque não existe lead sem corretor.

**Notificações** (`shared/notificacao/regras.ts`): o helper `administradoresAtivos` vira donos
ativos, o que já reencaminha os recursos de `responsavelOuAdministradores`. `DOCUMENTO_PARA_REVISAR`
continua indo ao correspondente. `SOLICITACAO_ADMINISTRATIVA` fica restrita à liberação de
acesso. Nasce o aviso de desistência (7a), para os donos ativos, e o de cancelamento, para o
correspondente do processo encerrado. Com o cliente sempre com corretor, os recursos "sem corretor"
(`regras.ts:164, 213`) só disparam para corretor inativo.

**Cliente:** o `CadastrarCliente` do Hub já exige telefone. Quem entra pelo onboarding do app pode
estar sem (`Cliente.telefone` nasce nulo). O botão de WhatsApp aparece só quando há telefone; sem
ele, a tela mostra "sem telefone cadastrado".

## Migração de dados

Uma migration Drizzle, gerada **depois** que G05, prazo de acesso e pedidos do titular entrarem em
main (as três trazem migrations, e duas delas são `0023`):
1. `usuario.papel` e `convite.papel` (convites pendentes): `ADMIN_GERAL` → `DONO`. Sem o
   convite, quem aceitar depois nasce com papel que não existe e fica trancado fora.
   **`ADMIN_IMOVEIS` não vira Dono automaticamente:** nem todo mundo com esse papel tem o cargo de
   admin, e o Dono vê todos os clientes. A migração falha de propósito se ainda houver usuário
   ativo ou convite pendente `ADMIN_IMOVEIS`; antes da fase 2, o admin decide pessoa a pessoa —
   editar para `DONO` quem tem o cargo, desativar ou reconvidar com outro papel quem não tem.
2. O mesmo no `app_metadata` do Supabase Auth, por script idempotente. **A ordem importa:**
   `verifyToken.ts:76-77` recusa token com papel desconhecido. Se o código novo sair antes do
   script, todo admin logado vira anônimo; se o script rodar antes, o código antigo recusa `DONO`.
   Saída: na fase 2, o `verifyToken` aceita `ADMIN_GERAL` como `DONO` durante a transição, e uma
   PR posterior tira a tolerância. `ADMIN_IMOVEIS` não entra na tolerância: pelo item 1, não sobra
   nenhum ativo quando a migração roda. O `render.yaml` só roda `drizzle-kit migrate` no
   `preDeployCommand`; o script do Auth precisa de lugar próprio.
3. Se ainda houver solicitação `PENDENTE` de `TROCA_DE_UNIDADE` ou `CANCELAMENTO`, a migração
   falha de propósito: o admin decide essas antes da fase 2 (a troca pré-bloqueia unidade, e
   cancelar por SQL deixaria apartamento preso).

`acesso_negado` e a auditoria são append-only e guardam o papel da época: ficam como estão.

## Telas

**Corretor (B01–B13):**
- Botão de WhatsApp (`https://wa.me/55<telefone>`) no cabeçalho do cliente, no cabeçalho da
  negociação e na linha da lista de clientes.
- A negociação ganha "Trocar unidade" e "Cancelar negociação" diretos, com motivo obrigatório, no
  lugar do "Pedir ao admin". Em `CONTRATO_ASSINADO`, "Cancelar" dá lugar a "Avisar o Dono que o
  cliente quer desistir", também com motivo. Os três diálogos entram no pen antes do código.
- "Documentação anexada" sinaliza a leva completa e abre o processo; "Registrar contrato assinado"
  aparece depois de `CONFORME`. O menu do corretor não tem Financiamentos (`Navbar.tsx:25`), então
  as duas ações ficam dentro da B08.
- O corretor vê o pedido de correção do correspondente junto do documento.
- A14 (criar cliente) vira do corretor, com ele como responsável e sem seletor. **O estado A14.1
  (CPF já cadastrado) precisa de leitura com alcance:** hoje o 409 leva `NovoClienteConectada` a
  `/hub/admin/clientes/por-cpf` e `/hub/admin/clientes/:id` (`NovoClienteConectada.tsx:108-110`),
  que são só do admin — o corretor tomaria 403, e abrir essas leituras a ele exporia clientes de
  outros corretores. A resposta do 409 passa a dizer se o CPF é da carteira de quem cadastra: se
  for, traz o id e o cartão leva ao cliente dele; se não, a tela diz "CPF já cadastrado com outro
  corretor", sem nenhum dado. Isso entra na fase 1.
  *Custo aceito (review interna da 1C):* com o bureau ligado, dois corretores que cadastram o mesmo
  CPF ao mesmo tempo passam os dois pela consulta de crédito antes de o cadastro decidir quem
  fica. Quem perde a corrida recebe `CLIENTE_FORA_DA_CARTEIRA` e já pagou a consulta, que fica
  registrada no contexto dele sem resultado devolvido. Não é vazamento — nada do cliente nem do
  bureau volta a ele —, é o custo de uma consulta a mais numa corrida rara.
- Textos "Pedir ao admin" e "ao administrador" saem (`DocumentosConectada.tsx:93`, login, convite,
  sem-permissão, `RegistrarRetorno.tsx:80`, `Leads.tsx:200`).

**Correspondente:** C03 continua sendo a tela de revisão, com o campo de pedido de correção. As
telas de clientes e financiamentos dele (componentes da A03 e da A07) ficam.

**Dono:** visão geral nova (equipe, liberações pendentes, avisos de desistência, pedidos LGPD
vencendo); A03 (clientes, todos) e A04 (cliente), só leitura; A06 (negociação), só leitura, com
"Cancelar negociação" apenas em `CONTRATO_ASSINADO`; A11 (equipe, com a transferência de carteira na
desativação); A12 (auditoria); A09/A10/A13 (estoque); A15/A16 (LGPD); G05; a fila de liberações de
acesso.

**Saem:** A02 do admin, A05 (lista de negociações), A07 e A08 na versão do admin, e a fila de
solicitações de troca e cancelamento. O processo aparece dentro da A06.

Navbar do Dono: `Visão geral · Clientes · Equipe · Imóveis`, com auditoria, configurações e LGPD
no menu do perfil. A raiz do Hub (`(protegido)/page.tsx:16`) precisa mandar o Dono para a visão geral, ou ele
cai na `PortaProvisoria`. `lib/papeis.ts:15-20` e `sem-permissao/mapaPapeis.ts:10-15` ganham `DONO`
já na fase 2, não na 3 — sem isso a tela mostra "DONO" cru.

Tudo passa pelo `dw-hub.pen` antes do código, como manda a régua de fidelidade.

## Fases

Cada fase é uma PR que funciona sozinha.

1. **Corretor direto + WhatsApp.** Troca de unidade e cancelamento diretos (com o encerramento do
   processo); o aviso de desistência depois do contrato; `AvancarEtapa.peloFinanciamento` aceitando
   o corretor; sinalizar documentação anexada; a fila de revisão do correspondente com os
   documentos do onboarding; pedido de correção do correspondente; A14 do corretor com o 409 com
   alcance; botão de WhatsApp. O admin ainda existe e faz o papel do Dono (recebe o aviso de
   desistência e cancela em `CONTRATO_ASSINADO`). O corretor já está nas listas `papeis` dos
   usecases de cliente; **tirar o `ADMIN_GERAL` delas é da fase 2**, junto com o `DONO`, quando o
   `tsc` obriga a varredura inteira de uma vez — fazer na fase 1 seria mexer duas vezes nas mesmas
   linhas.

   A fase 1 se divide em planos que entram em sequência: **1A** troca, cancelamento e aviso de
   desistência (`docs/superpowers/plans/2026-09-24-hub-sem-admin-fase-1a.md`); **1B** fila de
   revisão com os documentos do onboarding e pedido de correção; **1C** A14 com o 409 com alcance;
   **1D** `AvancarEtapa.peloFinanciamento` e "documentação anexada"; **1E** telas e WhatsApp,
   depois do pen.

   **Solicitações antigas pendentes:** a troca e o cancelamento diretos recusam quando
   `findPendenteDaNegociacao` acha solicitação `PENDENTE` da mesma negociação, com a mensagem "há um
   pedido antigo esperando o admin". Sem isso, o admin aprova a antiga depois e desfaz a escolha do
   corretor, ou age sobre a unidade já trocada (`AprovarSolicitacao.ts:229-251`). O admin zera a
   fila antiga durante a fase 1; a migração da fase 2 recusa se sobrar alguma.
2. **Dono.** Papel `DONO`, a varredura da regra-mãe (sai o `ADMIN_GERAL` dos usecases de
   cliente), migração de dados, convites e Auth, permissões de `equipe/`,
   `estoque/`, G05, auditoria e LGPD, redistribuição de carteira, distribuição do cliente do app,
   notificações, telas do Dono, remoção das telas e leituras órfãs.
3. **Limpeza.** Pen, `dw-hub-wireframe-map.md`, specs antigas que citam o admin, pasta
   `components/hub/admin/` para `hub/dono/`.

## Testes

- Cada usecase que muda de papel ganha o teste do papel novo e o de recusa do papel que saiu,
  contra o Postgres da 5437, como os atuais.
- Troca de unidade e cancelamento diretos: os testes de corrida passam para os usecases novos. Os
  moldes são `documento/usecases/Decisoes.corrida.test.ts:105` e
  `financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts` (cancelamento contra abrir processo).
- Cancelar com processo vivo encerra o processo e avisa o correspondente.
- Corretor não cancela em `CONTRATO_ASSINADO`, e o aviso de desistência chega aos donos (aos
  admins, na fase 1); o Dono cancela só nessa etapa.
- Troca ou cancelamento direto com solicitação antiga pendente na mesma negociação é recusado.
- Corretor não age sobre cliente de outro corretor; corretor não aprova documento.
- Documento do onboarding de cliente com negociação atribuída aparece na fila do correspondente.
- A14: CPF da própria carteira devolve o id; CPF de outro corretor não devolve dado nenhum.
- Dono lê cliente, negociação e documento de qualquer carteira, e toda escrita de operação o
  recusa, menos o cancelamento em `CONTRATO_ASSINADO` e a liberação de acesso.
- Desativar corretor sem destino é recusado; com destino, a carteira muda inteira.
- Migração: parte de usuários e convites `ADMIN_GERAL` e confere `DONO`; recusa quando há troca
  ou cancelamento pendente, e quando sobra usuário ativo ou convite `ADMIN_IMOVEIS`.
- `bun fidelity --group corretor` e `--group dono` verdes no fim das fases 1 e 2.

## Notas de implementação (levantadas ao ler o código, 23/09)

- O alcance por carteira do corretor **já existe**: `carregarNoAlcance` (documento),
  `carregarNegociacaoNoAlcance` (negociação) e `carregarProcessoDoCliente` (financiamento) aceitam
  `CORRETOR`.
- A troca direta reaproveita o que `AbrirSolicitacao` + `AprovarSolicitacao` já fazem, na mesma
  transação: `exigirEtapaQueAdmiteTroca`, `exigirSemFinanciamentoVivo`, unidade nova `DISPONIVEL`
  → `entrarEmNegociacao`, a atual → `cancelarNegociacao`, `negociacao.trocarUnidade`. O
  cancelamento direto: `negociacao.cancelar(motivo)` + `moverUnidade(atual, cancelarNegociacao)`.
  Travar a negociação com `findByIdTravada`.
- O motivo da troca não tem onde ficar: a negociação só guarda `motivo_encerramento`, e a auditoria
  de `aprovar_solicitacao` grava só `{tipo, estado}` (`shared/auditoria/acoes.ts:33`). Os usecases
  novos entram em `DADOS_POR_ACAO` com unidade de/para e motivo, e ganham rótulo em
  `AuditoriaConectada.tsx:41`.
- A entidade aceita cancelar em qualquer etapa ativa, inclusive `CONTRATO_ASSINADO`
  (`Negociacao.ts:146-157`). A restrição da decisão 7 fica no usecase do corretor.
- Comentários que registram a regra antiga: `Negociacao.ts:145` ("nunca direto pelo corretor") e
  `AvancarEtapa.ts:61`.
- B08 (`NegociacaoConectada.tsx`) está com `podePedir={false}` porque o pen nunca desenhou o
  diálogo de motivo/unidade nova.
- O `CadastrarCliente` hoje descarta calado o `consentimento` que a tela nova já manda
  (`CadastrarCliente.ts:21-28`). É da consulta de crédito, não desta spec.

## Impacto no trabalho em andamento

- **Pablo — G05 e prazo de acesso** (`feat/prazo-de-acesso-editavel`): continuam. As permissões
  ficam em `ADMIN_GERAL` até a fase 2. O teste novo de cancelamento via solicitação
  (`SolicitacaoUsecases.test.ts:170-184`) passa para o usecase de cancelamento direto na fase 1.
  O WIP mexe no bloco de cancelamento de `AprovarSolicitacao.ts:250-266`, que a fase 1 move: quem
  entrar por último reescreve com `prazosVigentes(tx)` e `cancelar(motivo, prazo)`.
- **Pablo — pedidos do titular** (`feat/pedidos-do-titular`): continua. O papel fica numa
  constante única (`titular/papeis.ts`, `QUEM_ATENDE_O_TITULAR`), para a fase 2 trocar uma linha. A
  entrada da A15 vai no menu do perfil. A A16 ganha os vínculos do titular (decisões adotadas).
- **Pablo — consulta de crédito** (`feat/consulta-de-credito`): a API segue. A spec dela troca
  "admin" por "corretor", tira o `corretorId` do input e deixa de falar em lead sem responsável. O
  lead de bloqueado é aberto pela entidade e pelo repositório, não pelo usecase `AbrirLead`, cujos
  papéis barram o app e a rotina.
- **Gabriel — A14:** desenhar já a versão do corretor, sem seletor.
- **Cauet — financiamento:** abrir processo e registrar contrato aceitam o corretor, com a correção
  de `AvancarEtapa.peloFinanciamento`.
- **Ordem de merge:** G05, prazo e pedidos do titular entram antes da migration da fase 2. Entre
  G05 e pedidos do titular, a última renumera a `0023` e regenera o snapshot com o drizzle-kit.

## Fora do escopo

- Visibilidade entre corretores (continua cada um com a sua carteira).
- Mudanças no app do cliente.
- Política de retenção de documentos.
