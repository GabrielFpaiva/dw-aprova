# Fluxo do correspondente — entrevista de 23/09/2026

Entrevista com o Gabriel para fechar o que a reunião de 22/09 deixou em aberto
(`reuniao-correspondente-2026-09-22.md`) e detalhar as tasks do board.

**Como ler:** cada item diz se é **relato** (o correspondente contou) ou **decisão**
(o Gabriel está definindo agora). Os dois pesam diferente: relato descreve o mundo,
decisão pode ser revista.

## Respostas

### 1. A pré-análise é do corretor — o correspondente não entra ainda

> "nessa com dados simples vai pro corretor nem chega no correspondente ainda, so dps
> de pedir os outros dados"

Cliente cadastrado com dados simples vai para o corretor. O correspondente só aparece
depois que o resto dos dados é pedido e entregue.

**Contradiz o código, mas menos do que eu tinha escrito.** O que é automático hoje é só
a **atribuição**: `IniciarNegociacao.ts:91` chama `EscolherCorrespondente`, que sorteia
por menor carga. O `ProcessoCaixa` **não** nasce junto — `AbrirProcessoCaixa.ts:31` é
`[CORRESPONDENTE, ADMIN_GERAL]` e exige a negociação em `INICIADA` ou
`FINANCIAMENTO_EM_ANDAMENTO`. Quem abre o processo é o correspondente, na mão.

Então o que muda com a decisão do item 2 é o gatilho da **atribuição**, de "negociação
abriu" para "corretor sinalizou". A abertura do processo continua sendo ato dele.

### 2. A atribuição acontece quando o corretor sinaliza que está ok

> "pode ser quando o cliente enviar o resto dos documentos pro corretor e o corretor
> sinalizar que ta ok pro correspondente, dai atribui pra um correspondente"

Marcado como **decisão**, não relato — o "pode ser" indica que o Gabriel está
definindo, não repetindo o que ouviu. Confirmar com o correspondente antes de virar
regra.

Consequências, se valer:
- Nasce uma ação que não existe: o corretor declarar que a leva está completa.
- A atribuição sai de "negociação abriu" para "corretor sinalizou".
- A carga da distribuição continua sendo negociação atribuída, e continua certa — ela só
  passa a contar um conjunto menor, porque negociação recém-aberta ainda não tem
  correspondente. `ProcessosDoCorrespondente` não muda de fonte.

**Em aberto, e é a próxima pergunta:** nesse momento o cliente já escolheu unidade? O
`ProcessoCaixa` pendura em `negociacaoId`. Sem negociação, ele não tem onde nascer.

### 3. No momento da atribuição, a unidade já está escolhida e bloqueada

Resposta: "Já escolheu, e a unidade já está bloqueada."

O `ProcessoCaixa` continua pendurado em `negociacaoId` — a âncora do agregado não muda,
e não há migration por causa disto. Muda só o gatilho da atribuição, de "negociação
abriu" para "corretor sinalizou que a leva está completa" (item 2).

Ou seja: a negociação nasce antes, e fica um intervalo entre abrir a negociação e o
correspondente entrar. Hoje esse intervalo não existe — os dois acontecem no mesmo
instante. Quem olhar a fila do correspondente vai deixar de ver negociação recém-aberta,
e os indicadores que contam "meus processos" passam a mostrar menos gente do que a
carteira real do correspondente durante esse intervalo.

### 4. O corretor vê o PDF inteiro da simulação

Resposta: "O PDF inteiro, para abrir ou baixar."

Hoje `ObterProcesso` é do correspondente e do admin. O corretor passa a alcançar o
arquivo da simulação do processo dele.

### 5. O PDF da simulação não segue o ritual do C07

Resposta: "Aberto para quem alcança o processo."

Corretor e correspondente do processo abrem direto. O download é registrado na
auditoria, mas **sem carimbo e sem finalidade declarada** — ao contrário do documento
do cliente, que mantém o ritual do C07. São dois caminhos de download diferentes, e o
código precisa deixar isso explícito para ninguém "uniformizar" depois sem querer.

### 6. A simulação não é o formulário — a sequência tem seis passos

Correção do Gabriel a uma pergunta minha mal feita:

> "mas a simulacao n eh o formulario vc entende isso ne? o cliente aceitando a
> simulacao, o correspondente separa um formulario etc e avisa ao corretor o corretor
> ent imprime o formulario e assina com o cliente, podendo ter a entrevista caso o
> cliente seja informal"

1. Correspondente monta a simulação e devolve.
2. Corretor mostra ao cliente.
3. **Cliente aceita a simulação.**
4. **Correspondente separa o formulário e avisa o corretor.** O formulário é outro
   documento, não a simulação.
5. Corretor imprime e colhe a assinatura com o cliente.
6. **Entrevista, se a renda for informal.**

A **entrevista** não aparece em nenhum documento anterior — nem na ata de 22/09, nem
nas specs. É informação nova.

### 7. Os quatro marcos ficam registrados no Hub

Resposta: todos os quatro.

- cliente aceitou a simulação
- correspondente liberou o formulário e avisou o corretor
- entrevista da renda informal
- formulário assinado recebido em mãos

Nenhum deles existe hoje. O trecho `SIMULACAO → DOCUMENTACAO_ENVIADA` da
`TRANSICOES` (`financiamento/entities/ProcessoCaixa.ts:17`) é um pulo só, e agora tem
quatro marcos dentro.

### 8. O formulário: pendente. O papel assinado: só registro

- **Formulário liberado pelo correspondente:** não se sabe ainda se ele sobe o arquivo
  no Hub ou se o PDF vai por fora. **Pergunta para o correspondente.** Depende também de
  o formulário ser sempre o mesmo modelo ou mudar por caso — se for fixo, mora no Hub e
  ele só libera.
- **Formulário assinado:** o Hub **só registra que chegou**, com data e quem registrou.
  Nada de digitalização. Bate com o resto do fluxo, em que a troca de papel com a Caixa
  acontece fora do Hub.

### 9. A entrevista: o Hub não faz nada, o corretor avisa que foi feita

> "nao o hub n faz nada o corretor apenas avisa que foi feita"

Sem agenda, sem convite, sem lembrete — não encosta no agregado `Visita`. É uma marca
lançada **pelo corretor**, e só para renda informal.

### 10. Nasce a etapa AGUARDANDO_ASSINATURA

Resposta: uma etapa nova, e os outros três marcos ficam como eventos.

A `TRANSICOES` (`financiamento/entities/ProcessoCaixa.ts:17`) passa de

```
SIMULACAO → DOCUMENTACAO_ENVIADA
```

para

```
SIMULACAO → AGUARDANDO_ASSINATURA → DOCUMENTACAO_ENVIADA
```

O que isso arrasta: valor novo no enum de etapa (e na migration, que o tipo é enum no
Postgres), `ACOES_DA_ETAPA` em `DrizzleLeiturasDoCorrespondente.ts:91`, o mapa de
títulos das etapas nas telas do admin e do correspondente, e a régua de fidelidade das
telas que pintam etapa.

A escolha foi essa porque é a única espera que costuma travar de verdade — os outros
três marcos acontecem em sequência rápida.

### 11. Conformidade não é julgamento do correspondente — é o que a Caixa devolve

> "esse final eh a caixa que analisa e vai dizer pro correspondente, quando a caixa
> disser, ele bota, n eh nada ele, esse final"

E, sobre quem fica sabendo:

> "isso so apareceria pro correspondente e ele avisaria somente se fosse um erro que o
> corretor pudesse resolver, se for algo so dele ele resolve e bota la que ta em
> conformidade"

Ou seja: a inconformidade **não** vira pendência do corretor automaticamente. Vira
quando o correspondente julga que é coisa que o corretor resolve.

**Correção:** não existe usecase `CriarPendencia` — eu afirmei que existia e está errado.
"Criar pendência" é `RegistrarRetorno` com `tipo=EXIGENCIA`; o front monta a rota
`financiamentos/:id/retorno?tipo=EXIGENCIA` (`ProcessoConectada.tsx:148`). Não há ação
separada a preservar. O que tem que deixar de disparar sozinho é o `ETAPA_DO_RETORNO`,
que hoje manda toda exigência direto para `PENDENCIA`.

### 12. Só existem dois retornos: conformidade e inconformidade

> "esses 4 tipos que vc criou do cu, n existe, so existe conformidade ou inconformidade
> so isso"

Os quatro de hoje (`TipoRetorno` em `financiamento/enums/index.ts:12`: `EXIGENCIA`,
`APROVACAO`, `RECUSA`, `CONTRATO_EMITIDO`) vieram da spec de 17/09 e não correspondem ao
que a Caixa devolve.

**Conformidade é o fim do processo bancário: aprovado e pronto para assinar.**
Inconformidade volta para correção, e o correspondente reenvia até ficar conforme. Não
existe "recusado" vindo da Caixa — ou conserta, ou o processo morre por desistência.

O que isso arrasta, e é a maior mudança da entrevista:

- `TipoRetorno` cai de quatro valores para dois.
- `EtapaProcesso`: `APROVADO`, `CONTRATO_EMITIDO` e `RECUSADO` deixam de existir como
  três coisas distintas.
- `ETAPA_DO_RETORNO` e `SITUACAO_NO_APP` (`enums/index.ts:28` e `:40`) são reescritos.
- Falta decidir como o processo morre por desistência — hoje só `RECUSADO` encerra além
  do contrato assinado, e ele está saindo.
- Migration de enum no Postgres, não só mudança de TypeScript.

### 13. A assinatura é marcada dos dois lados

O correspondente marca que a Caixa liberou (a conformidade) e o corretor marca que o
cliente assinou. **A unidade só é reservada no segundo** — que é o que o
`RegistrarContratoAssinado` já faz hoje, levando a negociação a `CONTRATO_ASSINADO`.

**Mas o corretor não alcança esse usecase:** `RegistrarContratoAssinado` é
`[CORRESPONDENTE, ADMIN_GERAL]`. Para o corretor marcar a assinatura, muda permissão de
usecase, não só a tela.

**E "Trocar correspondente" não existe como ação.** `Negociacao.atribuirCorrespondente`
(linha 167) é código morto: nada em produção chama, só um fixture de teste, e lá passando
um `CORRETOR_ID`. O que existe é `RedistribuirProcessos`, `[ADMIN_GERAL]`, que redistribui
em lote e é outra coisa. O botão morto da A05 e da A08 precisa de usecase novo, não de
fiação.

### 14. Documentos

- **`CARTEIRA_TRABALHO` fica, como condicional.** > "ficam so quando forem aplicados,
  pq se no contracheque dele ele for pj n teria carteira de trabalho tlgd". Sai da
  checklist obrigatória e vira "quando aplicável".
- **`IMPOSTO_RENDA` sai.** > "ja o imposto de renda n precisa de jeito maneira".
- **Renda formal e informal ao mesmo tempo: manda os dois** — contracheque e extrato.
  `TipoRenda` (hoje `CLT` e `AUTONOMO`) ganha um terceiro caso.
- **A validade do comprovante de residência passa a ser conferida pelo Hub.** Entra data
  de emissão no `Documento`, quem anexa preenche, e o Hub recusa ou avisa fora da janela
  de três meses. É mudança de agregado, não de tela.
- **A segunda leva chega pelos dois caminhos:** pelo corretor (como a primeira) e pelo
  cliente no app. O Hub aceita os dois e mostra de onde veio. A parte do app depende de
  `packages/app`, que não existe.

### 15. As telas do correspondente

- **`window.prompt` do "Registrar envio externo" vira formulário de verdade.** Task
  própria, pequena. O `prompt` não valida data, não cancela direito e some se a aba
  perde o foco.
- **Anexar o arquivo que a Caixa devolveu: não precisa.** Ele guarda por fora e registra
  em texto. O campo desabilitado **sai da tela** em vez de ficar prometendo.
- **Prazo da Caixa não existe.** O subtítulo da C01 mente: troca para "ordenada por
  tempo parado", que é o que a consulta faz.
- **Na C06, dos três interruptores, só um vale:** avisar por e-mail a cada processo
  novo. "Receber fora do horário" e "meta de 15 dias" saem do desenho.

### 16. A etapa comercial passa a ser do corretor também

O botão entra na tela dele. A API já autoriza (`AvancarEtapa.ts:68`, `papeis =
[CORRETOR, ADMIN_GERAL]`); era só a tela que não tinha. O admin continua podendo, para
destravar quando o corretor errar ou sumir.

### 17. As pendências respondidas em 23/09

**O formulário é arquivo no Hub.**

> "vai no hub do correspondente para o corretor dps o corretor so avisa que mostrou a
> simulacao ao cliente enviou por wpp ou sla, dai ja eh fora do hub"

O correspondente sobe o arquivo e o corretor pega no Hub. Depois disso o corretor marca
que mostrou ao cliente, e imprimir, assinar e entregar acontecem fora do Hub.

Resolvido em 23/09: é **um marco só, "cliente aceitou a simulação", e quem marca é o
corretor.** > "so deixe o aceito pq o intervalo eh mto pequeno, o corretor que marca
isso". Mostrar e aceitar acontecem quase juntos, e separar em dois eventos só criaria
estado que ninguém consulta.

**Certidões: as duas, sempre.** `CERTIDAO_NASCIMENTO` e `CERTIDAO_ESTADO_CIVIL` continuam
sendo tipos separados. Não há duplicação a resolver.

**Desistência: o cancelamento continua passando pelo administrador.**

A primeira resposta foi "se ele falar pro corretor que n quer mais o corretor pode
cancelar o processo", o que conflitava com a regra de hoje — cancelar negociação iniciada
não é ato do corretor: ele abre uma solicitação (`AbrirSolicitacao`, `[CORRETOR]`) e o
administrador aprova (`AprovarSolicitacao`, `[ADMIN_GERAL]`), e é a aprovação que devolve
a unidade ao estoque.

Levado de volta a ele, **ficou como está**: o caminho segue sendo solicitação mais
aprovação. O que falta é o **processo bancário morrer junto** com a negociação cancelada.
O detalhe do que isso quebra hoje está no item 18 e no achado 1 do item 19.

**A palavra que substitui "Caixa" é "Banco".**

**O corretor cadastra cliente.** `CadastrarCliente.ts:66` já é `[ADMIN_GERAL, CORRETOR]`,
então a escrita não custa permissão.

**Correção:** eu disse que bastava ligar o botão, e não basta — são três mudanças.
`app/dwhub/(protegido)/clientes/novo/page.tsx:9` é `ExigePapel papeis={['ADMIN_GERAL']}`,
e o corretor cairia em `/dwhub/sem-permissao`. E mesmo alargando o guard,
`NovoClienteConectada.tsx:61` lê `GET /equipe?limite=200` para montar o seletor de
corretor responsável, e `ListarEquipe.ts:45` é `[ADMIN_GERAL]`: 403 na leitura e tela em
erro. É o mesmo defeito da rota de imóveis, guard do front mais estreito que a API num
caso e leitura sem permissão no outro.

Decidido em 23/09: **o cliente nasce na carteira de quem cadastrou.** Sem seletor na tela
do corretor, sem mexer em `ListarEquipe`, e o corretor não passa a enxergar a equipe. O
admin continua com o seletor — é ele quem redistribui de qualquer forma.

**Marcar notificação como lida fica só na G02.** Escolha minha, a pedido dele. A A12 é a
auditoria, que é trilha append-only de evento do sistema, não caixa de entrada de
ninguém; e o docstring de `ListarNotificacoes` já descreve a G02 com abas e contagem, que
é o desenho de quem lê e marca. As duas rotas da API (`PATCH /notificacoes/:id/lida` e
`POST /notificacoes/lidas`) servem a G02 sem sobra.

**A aba Documentos do A05 ganha leitura própria**, em vez de alargar o guard de
`/dwhub/clientes/[id]/documentos`, que continua sendo do corretor.

### 24. O `fgts` sai da `Simulacao`

Decidido em 23/09, depois que a review do Codex apontou que o campo é obrigatório e o PDF do
simulador não o traz.

> "o fgts eh enviado do cliente, n tem nada a ver com a simulacao"

O FGTS é **documento do cliente**, da segunda leva (`TipoDocumento.FGTS`), e não valor da
operação. A ausência no PDF nunca foi lacuna do PDF: era campo que não pertencia à simulação.

O pen desenha um campo "FGTS" na `C04` e uma linha "FGTS" nos painéis da `A08` e da `C02`. **O
desenho está errado**, e corrigi-lo entra no trabalho — senão a régua de fidelidade acusa
divergência para sempre.

Alcança coluna e check no schema (migration), a entidade e o schema do usecase, as duas
leituras do Hub, os dois usecases que declaram o campo, o formulário da `C04`, as linhas da
`A08` e da `C02`, e o `.pen`. `ObterMeuFinanciamento` não expõe o campo, então o app não muda.

## Pendentes — perguntar ao correspondente

O formulário e as certidões foram respondidos em 23/09 — ver item 17. **Sobra um, e ele é
estrutural.**

🔶 **O gatilho da atribuição não foi confirmado com o correspondente.** O item 2 registra
que "o corretor sinaliza que a leva está completa" saiu de um "pode ser" do Gabriel, ou
seja, é **decisão dele, não relato do correspondente**. As specs de financiamento e o mapa
de wireframes já foram reescritos em cima desse gatilho, e as tasks também.

Enquanto a confirmação não vier, tudo o que depende dele é **provisório**: a mudança do
momento da atribuição, o intervalo novo entre abrir negociação e o correspondente entrar,
e a ação nova do corretor de declarar a leva completa. Nenhuma dessas partes deve virar
migration antes da confirmação.

O que **não** depende dele, e pode andar: a etapa `AGUARDANDO_ASSINATURA`, os dois tipos
de retorno, a saída de `CONTRATO_ASSINADO` e as duas levas de documento — essas vieram de
relato, não de suposição.

### 18. Cancelamento e linha clicável, fechados em 23/09

**O cancelamento continua passando pelo administrador.** O corretor abre a solicitação e
o admin aprova, como hoje — a aprovação é o que devolve a unidade ao estoque. O que falta
é o **processo bancário morrer junto** com a negociação cancelada; hoje ele fica vivo.

**Nas quatro tabelas sem tela de detalhe** (equipe, unidades, leads do admin, leads do
corretor), a linha **não** vira clicável, e sai qualquer coisa que sugira clique — cursor,
sublinhado, o que houver. A linha clicável entra só nas cinco que têm destino.

**Os três links quebrados:**

- `/dwhub/imoveis/unidades` (`admin/Imoveis.tsx:93` e `:133`): a tela existe e faz
  sentido. O link é que está malfeito, sem o id do empreendimento. **Conserta.**
- `/dwhub/ajuda/leads` (`corretor/Leads.tsx:108`): não existe seção de ajuda no produto
  nem no mapa de wireframes. **Tira.**
- `#convidar` (`admin/Equipe.tsx:100`): "Convidar usuário" é a tela 62 do mapa e o botão
  de mesmo nome na navbar também está morto. **Tira a âncora falsa**, e o botão entra
  junto com a tela.

### 19. O que a leitura do código devolveu depois das respostas

Quatro achados que nasceram ao aplicar as decisões, não da entrevista:

1. **O cancelamento aprovado deixa o processo bancário vivo.**
   `AprovarSolicitacao.ts:253` chama `negociacao.cancelar()` e `moverUnidade()` sem
   encostar no `ProcessoCaixaRepository`. A fila do correspondente
   (`DrizzleLeiturasDoCorrespondente.ts:119`) e o indicador de maior carga da C06
   (`:389`) filtram por `p.encerrado_em is null` sem olhar o estado da negociação, então
   o processo órfão continua na fila pedindo trabalho que não existe mais.

   ⚠️ **Correção de 23/09, depois da review do Codex.** Eu tinha escrito aqui que isso
   enviesa a distribuição automática. **Não enviesa**, e são duas cargas diferentes:

   - a **da distribuição** é `ProcessosDoCorrespondente.contarAbertosPorCorrespondente`
     (`equipe/repositories/DrizzleProcessosDoCorrespondente.ts:33-36`), que o
     `EscolherCorrespondente:59` consulta. Ela conta linhas de **`negociacao`** com etapa
     fora de `ETAPAS_TERMINAIS` e **nunca toca em `processo_caixa`** — negociação
     cancelada sai da conta sozinha;
   - a **da C06** é a `disponibilidade()` (`DrizzleLeiturasDoCorrespondente.ts:389`), que
     conta `processo_caixa` vivo. É número de painel, não entra em decisão nenhuma.

   O estrago é de fila e de painel. A distribuição está correta.
2. **Ordem de travas invertida.** `AbrirProcessoCaixa.ts:52` documenta que o processo
   trava antes da negociação, mas em `AprovarSolicitacao` a negociação já vem travada por
   `findByIdTravada` antes de o processo ser lido. Encerrar o processo nesse ponto sem
   conferir a ordem arrisca deadlock.
3. **Os dois links de `admin/Imoveis.tsx:93` e `:133` não têm id para receber.** São
   `acao` de `Painel`, não de linha, e o painel lista vários empreendimentos — não existe
   um id ali. Cada linha da tabela já linka para o seu (`:110-112`). Decidido: a ação
   **fica desabilitada** até a tela 56 do mapa existir — a lista de unidades sem
   empreendimento fixo, que é o destino certo dela.
4. **Não há affordance de clique para remover nas quatro tabelas sem destino.**
   `.dwhub-tabela-linha` (`catalogo.css:707`) não tem `cursor: pointer` nem hover; a única
   pista é `.dwhub-celula-link:hover` (`:1224`), que só existe nas cinco com destino. O
   trabalho não é apagar CSS, é condicionar a pista nova ao `href`.

### 20. Decisões de 23/09, depois da reescrita das specs

**Marcar notificação como lida continua auditado.** Não há exceção à regra "toda escrita é
auditada" — `MarcarNotificacaoComoLida.ts:24` e `MarcarTodasComoLidas.ts:19` ficam com
`auditoria = 'registra'`. O ruído na A12 se resolve do outro lado: **a A12 ganha filtro
por tipo de evento**, com o marcar-como-lida escondido por padrão. Três filtros dela já
existem na API (`de`, `ate`, `autorId`, `papel`); falta o de tipo.

Vale separar as duas perguntas que eu tinha juntado numa só, porque elas são diferentes e
as duas têm resposta: **onde mora o controle** de marcar como lida é a G02, não a A12; e
**se o evento de auditoria continua existindo**, sim, continua.

**O processo bancário termina na conformidade.** `CONTRATO_ASSINADO` sai das etapas do
`ProcessoCaixa`. Quem registra a assinatura é o corretor, do lado comercial, onde a
unidade é reservada e o lead fecha. O correspondente registra a conformidade e o processo
encerra ali.

**A etapa se chama `CONFORME`**, no mesmo formato de estado dos vizinhos (`EM_ANALISE`,
`PENDENCIA`, `AGUARDANDO_ASSINATURA`).

### 21. Dois efeitos colaterais que nenhuma task cobria

Achados ao reescrever as specs, e ainda **não registrados no board** — a cota do ClickUp
estourou antes:

1. **O contador de concluídos no mês da C06 zera em silêncio.**
   `DrizzleLeiturasDoCorrespondente.ts:397` conta eventos com
   `dados ->> 'etapa' = 'CONTRATO_EMITIDO'`, e essa etapa está saindo. A consulta não
   quebra: para de achar linha e o número vira zero, sem erro e sem aviso.
2. **`RECUSADO` tem tratamento especial na linha do tempo.**
   `DrizzleLeiturasDoCorrespondente.ts:55` faz
   `etapaAtual === 'RECUSADO' ? 'EM_ANALISE'`, com comentário explicando que recusado não
   é passo da linha. Some junto com a etapa.

### 22. O que o cliente vê no app

**`SituacaoNoApp.CONTRATO` sai.** O cliente deixa de ver esse estado: a assinatura virou
marco comercial e não aparece para ele. `CONFORME` é o último que ele enxerga, traduzido
para `APROVADO`.

**`AGUARDANDO_ASSINATURA` ganha estado próprio: `ASSINATURA_PENDENTE`.** É a única espera
do fluxo em que quem trava é o próprio cliente, então não cai em `EM_ANDAMENTO` junto com
as esperas de terceiro. O nome foge de propósito do nome da etapa — repetir faria o mapa
parecer identidade justamente na chave onde a palavra de escritório mais destoa do que se
diz ao cliente, que é o motivo de o mapa existir.

O enum fecha com quatro valores, contra cinco de antes. `RECUSADO` saiu junto com a recusa
vinda da Caixa.

| Etapa | `SituacaoNoApp` |
|---|---|
| `DOCUMENTOS_RECEBIDOS`, `SIMULACAO`, `DOCUMENTACAO_ENVIADA`, `EM_ANALISE` | `EM_ANDAMENTO` |
| `AGUARDANDO_ASSINATURA` | `ASSINATURA_PENDENTE` |
| `PENDENCIA` | `PENDENCIA` |
| `CONFORME` | `APROVADO` |

Nada quebra hoje: o único consumidor é `ObterMeuFinanciamento.ts:37`, e o app que leria
isso não existe. O que muda é o contrato que ele vai encontrar quando for construído.

### 23. Duas decisões de implementação deixadas para a task

Nenhuma é pergunta para o correspondente, e nenhuma foi tomada aqui de propósito:

1. **Onde mora `RegistrarContratoAssinado`.** Está em `financiamento/usecases/` e recebe
   `ProcessoCaixaRepository` no construtor. Com a assinatura virando comercial, ou ele
   vira usecase de `negociacao`, ou fica onde está com papéis novos e sem essa
   dependência.
2. **Como a `Jornada` lida com o terceiro `TipoRenda`.** `telaAtual()` compara com
   `TipoRenda.AUTONOMO` na linha 159, e um valor novo cai no `else` calado.

## Board — aplicado em 23/09

Tudo o que a cota do conector barrou entrou depois, pela API do ClickUp:

- `86e3cu3de` e `86e3cugk4` — a pré-análise é do corretor; o A14 tem duas caras.
- `86e3cn6vn` — a meta de tempo de análise não vem para a G05. A descrição não a
  prometia, e o bloco existe para ninguém acrescentá-la depois achando que faltou.
- `86e3dbq8w` — filtro por tipo de evento na A12, que é o que resolve o ruído do
  marcar-como-lida sem tirar a auditoria.
- `86e3de9g5` — o nome `CONFORME`, a saída de `CONTRATO_ASSINADO`, o `SituacaoNoApp`
  encolhendo para quatro valores e os dois efeitos colaterais do item 21. A ordem de
  travas e o destino de `RegistrarContratoAssinado` já estavam na task.
- Doc "Plano de execução por sprint" — aviso de aposentadoria no topo. O board é a fonte.
