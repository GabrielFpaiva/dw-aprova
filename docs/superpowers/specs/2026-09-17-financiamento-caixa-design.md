# Financiamento Caixa — design

**Task:** [`API · Financiamento Caixa: processo, simulação e retorno`](https://app.clickup.com/t/86e34a8ug) — `86e34a8ug`
**Escrito em:** 2026-09-17 · **Branch:** `feat/financiamento-caixa`, saindo de `main`
**Revisado em:** 2026-09-23, depois da entrevista de fluxo com o correspondente
(`docs/fluxo-do-correspondente-2026-09-23.md`). O que o correspondente descreveu derrubou
parte do modelo de retorno e de etapas desenhado aqui; as seções afetadas foram reescritas
e dizem, no lugar, o que deixou de valer.

O lado bancário da venda, operado pelo correspondente. A premissa que organiza tudo: **a
troca de arquivos com a Caixa acontece fora do Hub**. O correspondente baixa o documento,
manda pelo canal da Caixa e volta para registrar o que aconteceu. Aqui fica o registro —
protocolo, datas, simulação e retorno —, não a integração.

A task entrou na sprint em 11/09 com o Cauet e passou para o Gabriel em 17/09.

## O que esta task cobre

`ProcessoCaixa`, `Simulacao` e `RetornoCaixa` na API, com rotas internas para o Hub e uma
rota externa para o app. Nenhuma tela: as consumidoras são a `A07`, a `A08` e da `C01` à
`C05`, mais as telas 37 a 45 do `docs/dw-hub-wireframe-map.md`.

Não cobre `Documento`, `Notificacao` nem `EventoAuditoria` — cada um tem parágrafo em "Fora
de escopo", com o que fica devendo.

## 1. `ProcessoCaixa`

Módulo `packages/api/src/financiamento/`, no molde de `negociacao`.

Tabela `processo_caixa`: `id`, `negociacaoId`, `etapa`, `protocolo`, `enviadoEm`,
`abertoPor`, `criadoEm`, `atualizadoEm`, `encerradoEm`.

### O processo não guarda `correspondenteId`

Quem tem correspondente é a negociação. Copiar o id para cá criaria duas respostas para "de
quem é este processo", e elas divergiriam na primeira redistribuição que esquecesse de
atualizar as duas tabelas — com o sintoma aparecendo como processo sumido da fila de quem o
recebeu.

A fila do correspondente (`C01`) é um `join` por `negociacao.correspondente_id`. Trocar o
correspondente continua sendo um `UPDATE` numa tabela só.

### Etapas

```
DOCUMENTOS_RECEBIDOS ──► SIMULACAO ──► AGUARDANDO_ASSINATURA ──► DOCUMENTACAO_ENVIADA ──► EM_ANALISE ──► CONFORME

EM_ANALISE  ⇄  PENDENCIA
```

**`AGUARDANDO_ASSINATURA` nasce entre `SIMULACAO` e `DOCUMENTACAO_ENVIADA`.** A versão de
17/09 tinha um pulo direto entre as duas, e o pulo escondia quatro coisas que acontecem no
meio — ver a seção 3.1. É a única dessas esperas que trava de verdade: o cliente assina em
papel e o papel volta fisicamente ao correspondente, o que leva dias. As outras três se
sucedem rápido e ficam como evento, não como etapa.

**`APROVADO`, `CONTRATO_EMITIDO` e `RECUSADO` deixam de ser três etapas distintas.** Isto
valia enquanto o retorno tinha quatro tipos; a entrevista de 23/09 mostrou que a Caixa
devolve dois — conformidade e inconformidade —, e que **conformidade já é o fim do processo
bancário: aprovado e pronto para assinar**. O caminho `APROVADO → CONTRATO_EMITIDO →
CONTRATO_ASSINADO` descrevia três paradas que ninguém opera separadamente.

**Não existe recusa vinda da Caixa.** A justificativa original do `RECUSADO` — "sem etapa
para ele a recusa ficaria registrada num filho enquanto a raiz dissesse `EM_ANALISE`" —
caiu junto com o tipo de retorno que a sustentava. Inconformidade volta para correção e o
correspondente reenvia até ficar conforme. O que encerra um processo sem conformidade é a
desistência do cliente, e ela chega pelo cancelamento da negociação (seção 4).

`PENDENCIA` continua sendo a etapa que volta: exigência resolvida devolve o processo para
`EM_ANALISE`. O que muda é **quem a provoca** — ver a seção 3.2.

**A etapa de fim chama `CONFORME`**, e é a última do processo bancário. Decidido em 23/09.

**`CONTRATO_ASSINADO` também sai das etapas do processo.** A assinatura passa a ser marco
puramente comercial, registrado pelo corretor na negociação — que é onde a unidade é
reservada e o lead fecha. O processo bancário encolhe e para de duplicar o que o lado
comercial já sabe. Ver "A assinatura é do lado comercial", adiante.

`ETAPAS_ENCERRADAS_PROCESSO` passa a ter um valor só: `CONFORME`. O outro jeito de um
processo parar de estar vivo é a negociação ser cancelada, e aí quem encerra é o cancelamento
(seção 4), não uma etapa própria.

🔴 **Do jeito que o modelo está, "encerrado sem etapa própria" não existe.** É o achado da
review do Codex na PR #54, e não é detalhe de implementação — é o desenho acima que não
fecha.

Duas travas, e as duas usam a **etapa**, não o `encerrado_em`:

1. `ProcessoCaixa.restore()` (`financiamento/entities/ProcessoCaixa.ts:48`) exige
   `ETAPAS_ENCERRADAS_PROCESSO.has(etapa) !== (encerradoEm !== null)` ser falso, ou seja:
   `encerrado_em` preenchido **se e somente se** a etapa é terminal. Um processo cancelado em
   `EM_ANALISE` com `encerrado_em` preenchido é `PROCESSO_CORROMPIDO` e não volta do banco.
2. O índice `processo_caixa_negociacao_vivo_unico` é parcial **sobre a lista de etapas**
   (`shared/db/drizzle/schema/financiamento.ts:33`), não sobre `encerrado_em`. Mesmo se a
   linha pudesse existir, ela continuaria ocupando a vaga de processo vivo — e travando
   justamente a reabertura e a troca de unidade que a seção seguinte promete destravar.

**Decisão: nasce uma segunda etapa terminal, `CANCELADO`**, e o cancelamento da negociação
leva o processo até ela. `ETAPAS_ENCERRADAS_PROCESSO` fica com dois valores, `CONFORME` e
`CANCELADO`, e os dois invariantes acima continuam valendo sem tocar em nenhum deles.

Por quê, e não é só o caminho mais curto: o motivo do encerramento fica **legível na própria
linha**. A linha do tempo da C02, o indicador da C06 e a auditoria já pintam estado a partir
da etapa; com `encerrado_em` sozinho, todos eles teriam de cruzar a negociação para descobrir
se o processo fechou por conformidade ou por cancelamento.

**Alternativa descartada: mover a fonte da verdade para `encerrado_em`**, com `restore` e
índice parcial olhando a coluna. É conceitualmente mais limpo — encerramento é um fato de
data, não de etapa — mas muda migration, índice e invariante na mesma tacada, e apaga da
linha o motivo do encerramento. Se algum dia aparecer um terceiro jeito de encerrar, vale
reabrir: a partir daí a lista de etapas terminais começa a virar lista de motivos, e a coluna
passa a pagar melhor.

Descartado de saída: apagar o processo cancelado. A trilha é append-only e o histórico
bancário é o que sustenta uma eventual disputa.

Isto é escolha de implementação, e quem construir a task
[`API · Conformidade e inconformidade`](https://app.clickup.com/t/86e3de9g5) pode rever com
motivo.

A tabela de transições mora na entidade, como em `Jornada`, e o teste caminha por ela
inteira. Isso não muda.

### O processo nasce por um usecase próprio

`AbrirProcessoCaixa(negociacaoId)`, chamado pelo correspondente ou pelo administrador. Nem
`IniciarNegociacao` nem `AvancarEtapa` sabem que o financiamento existe — a dependência
aponta de `financiamento` para `negociacao`, num sentido só, como a de `cliente`.

A alternativa era o processo nascer junto com a negociação. Ela enche a fila do
correspondente de processos que ainda não são trabalho: entre iniciar a negociação e receber
os documentos do cliente passam dias, e a fila é o instrumento de priorização dele.

A entrevista de 23/09 confirmou o desenho e mexeu no vizinho. O que é automático hoje é a
**atribuição** do correspondente, feita por `EscolherCorrespondente` a partir de
`IniciarNegociacao.ts:91`, e ela passa a ter outro gatilho: não mais "a negociação abriu", e
sim "o corretor sinalizou que a leva de documentos está completa". A abertura do processo
continua sendo ato do correspondente.

Consequência de fila: passa a existir um intervalo entre abrir a negociação e o
correspondente entrar, que hoje não existe porque as duas coisas acontecem no mesmo
instante. Nasce também uma ação que o modelo não tem — o corretor declarar a leva completa.

🔶 **E aí o processo passa a nascer junto com a atribuição.** Escrever "a abertura continua
sendo ato do correspondente" ao lado do gatilho novo deixa um buraco: toda fila dele parte de
`processo_caixa` (`DrizzleLeiturasDoCorrespondente.ts:119`), e o site **nunca chama
`POST /processos-caixa`** — as quatro chamadas de
`packages/site/components/hub/correspondente/conectadas/` usam id de processo que já existe.
Negociação atribuída sem processo não aparece em tela nenhuma, e o fluxo para logo depois de
o corretor sinalizar.

**Decisão: a ação do corretor que declara a leva completa abre o processo na mesma
transação**, junto com a atribuição. O correspondente encontra o processo já aberto na fila.

Por quê: o motivo de a abertura ser manual continua escrito acima — evitar encher a fila de
processo que ainda não é trabalho, porque entre iniciar a negociação e os documentos
chegarem passam dias. **O gatilho novo elimina esse motivo**, porque a atribuição passa a
acontecer exatamente quando os documentos chegaram. O que era "ainda não é trabalho" vira "é
trabalho agora", e a abertura manual vira um clique cerimonial que só atrasa.

**Alternativa descartada: uma fila de negociações atribuídas sem processo**, com ação de
abrir. Preserva o ato do correspondente, mas cria leitura nova, tela nova e um segundo lugar
onde ele precisa olhar, tudo para representar um estado que duraria minutos.

Isto depende do gatilho novo, que ainda **não foi confirmado com o correspondente** — se ele
cair, o motivo da abertura manual volta a valer e esta decisão cai junto.

`AbrirProcessoCaixa` passa então a ser chamado pelo usecase do corretor, e não só por rota
própria. Os `papeis` dele precisam acomodar isso, ou o usecase novo o invoca internamente —
detalhe de implementação, e o segundo caminho evita alargar permissão de rota pública.

### Um processo vivo por negociação

Índice único parcial `processo_caixa_negociacao_vivo_unico` em `negociacao_id`, onde a etapa
não está em `ETAPAS_ENCERRADAS_PROCESSO`. É o índice que arbitra dois cliques em `Abrir
processo`, não o `SELECT` que os precede — mesma decisão que `IniciarNegociacao` tomou e
provou contra o Postgres.

Parcial, e não total, porque um processo encerrado não deve impedir reabrir: a DW consegue
tentar outro enquadramento com a mesma negociação, e travar aí deixaria a venda sem saída
dentro do Hub. O motivo original citava a recusa da Caixa como o caso que exigia isso; a
recusa saiu, mas o motivo continua de pé pelo cancelamento e pela desistência.

⚠️ **`ETAPAS_ENCERRADAS_PROCESSO` está escrito em dois lugares** e os dois precisam mudar
juntos quando as etapas mudarem: o `Set` em `financiamento/enums/index.ts` e o array de
`shared/db/drizzle/schema/financiamento.ts:33`, que monta o SQL do índice parcial. Nenhuma
ferramenta liga um ao outro — mexer só no primeiro passa no `tsc` e deixa o índice cobrindo
etapa errada.

### `protocolo` é único quando existe

Índice único parcial em `protocolo`, `where protocolo is not null`. O número do processo na
Caixa identifica um processo lá fora; dois processos do Hub com o mesmo protocolo significam
que alguém colou no lugar errado, e o erro só apareceria quando a Caixa respondesse sobre o
processo do outro cliente.

## 2. `Simulacao`

Tabela `simulacao`, filha do processo, **append-only**: `id`, `processoId`, `valorUnidade`,
`rendaConsiderada`, `entrada`, `subsidio`, `valorFinanciado`, `prazoMeses`,
`parcelaEstimada`, `registradaPor`, `registradaEm`.

🔴 **`fgts` saiu da simulação em 23/09.** Palavras do Gabriel: *"o fgts eh enviado do cliente,
n tem nada a ver com a simulacao"*. O FGTS é **documento do cliente**, da segunda leva
(`TipoDocumento.FGTS`), e não valor da operação. O PDF do simulador não traz o campo porque
ele não pertence ali — não era lacuna do PDF, era campo que nunca deveria ter existido aqui.

O pen desenha um campo "FGTS" na `C04` e uma linha "FGTS" nos painéis da `A08` e da `C02`.
**O desenho está errado**, e corrigi-lo faz parte do trabalho — senão a régua de fidelidade
acusa divergência para sempre.

O que a remoção alcança, e é migration:

- `shared/db/drizzle/schema/financiamento.ts:79` (a coluna) e `:92` (o check, que cobra
  `fgts >= 0`);
- `financiamento/entities/Simulacao.ts:8` e `:31`, e `financiamento/usecases/schemas.ts:11`;
- as duas leituras do Hub — `DrizzleLeiturasDoCorrespondente.ts:230/236/250`,
  `DrizzleLeiturasDoHub.ts:882/917`, `LeiturasDoHub.ts:259/622` — e os dois usecases que
  declaram o campo, `ProcessoDoCorrespondente.ts:49` e `DetalheDoProcesso.ts:37`;
- o formulário da `C04` e as linhas da `A08` e da `C02` no site;
- o `.pen`.

`ObterMeuFinanciamento` não expõe o campo, então o app do cliente não muda.

A vigente é a mais recente por `registradaEm`. Corrigir é cadastrar outra, e com isso a tela
43 (histórico de simulações) sai de graça — não existe estado "simulação antiga" para manter
sincronizado com nada.

### A entidade não fecha a conta

Valida sanidade por campo: valores não negativos, `prazoMeses` entre 1 e 420,
`valorFinanciado` e `parcelaEstimada` maiores que zero.

Não afirma que `valorUnidade − entrada − subsidio = valorFinanciado`. O número vem do
simulador da Caixa, que embute taxas, seguro e arredondamento que o Hub não conhece. Uma
regra dessas recusaria simulações legítimas, e o correspondente ficaria sem como registrar o
que a Caixa de fato respondeu — que é a única coisa que este agregado existe para guardar.

Todos os valores em `numeric(12, 2)`, igual a `unidade.valor`.

Com o `fgts` fora, o PDF do simulador passa a cobrir todos os campos que a `Simulacao`
guarda, e a task [`API · Simulação a partir do PDF da Caixa`](https://app.clickup.com/t/86e3cunj1)
deixa de ter campo sem origem.

## 3. `RetornoCaixa`, e a pendência

Tabela `retorno_caixa`, também filha e também append-only: `id`, `processoId`, `tipo`,
`descricao`, `recebidoEm`, `registradoPor`, `resolvidoEm`, `resolvidoPor`.

`TipoRetorno`: **conformidade e inconformidade**. São dois.

A versão de 17/09 tinha quatro — `EXIGENCIA`, `APROVACAO`, `RECUSA`, `CONTRATO_EMITIDO` — e
eles não correspondem ao que a Caixa devolve. Palavras do Gabriel na entrevista de 23/09:
"só existe conformidade ou inconformidade". Conformidade encerra a análise com o processo
aprovado e pronto para assinar; inconformidade devolve para correção.

Os nomes exatos dos dois valores do enum, e o que fazer com as linhas de `retorno_caixa` já
gravadas com os quatro antigos, estão na task
[`API · Conformidade e inconformidade`](https://app.clickup.com/t/86e3de9g5). É migration de
enum no Postgres, não só troca de TypeScript.

### 3.1 O que acontece dentro de `AGUARDANDO_ASSINATURA`

A sequência real, contada pelo correspondente e fechada na entrevista de 23/09:

1. O correspondente monta a simulação no simulador da Caixa e sobe o PDF.
2. O corretor mostra ao cliente, e **marca que o cliente aceitou**. Mostrar e aceitar
   acontecem quase juntos; são um marco só, e quem lança é o corretor.
3. O correspondente **sobe o formulário no Hub** e avisa o corretor. O formulário é outro
   documento, não a simulação — confundir os dois foi o erro que a entrevista corrigiu.
4. O corretor baixa, imprime e colhe a assinatura. Daí em diante é fora do Hub.
5. **Entrevista**, só quando a renda é informal. O Hub não agenda nada: o corretor apenas
   marca que foi feita. Não encosta no agregado `Visita`.
6. O papel assinado volta fisicamente ao correspondente, que **registra que chegou**. Sem
   digitalização, no mesmo espírito do resto do módulo — a troca de papel acontece fora.

Quatro marcos, portanto: aceite do cliente (corretor), formulário liberado (correspondente),
entrevista (corretor, só renda informal) e assinado recebido (correspondente). O aceite é o
que destrava o correspondente a subir o formulário.

Nenhum dos quatro existe hoje. Estão na task
[`API · Etapa pós-simulação`](https://app.clickup.com/t/86e3cunjb).

**O assinado sozinho não destrava o envio.** Sair de `AGUARDANDO_ASSINATURA` exige **duas**
coisas: o papel assinado registrado (marco 6) **e a segunda leva completa**. Isso não é
decisão nova — `docs/reuniao-correspondente-2026-09-22.md` já manda que a segunda leva
(extrato do FGTS, certidões e, para renda informal, extrato de conta) chegue junto com os
formulários e esteja completa antes de qualquer coisa ir para a Caixa.

**Onde a completude é conferida:** no `RegistrarEnvioACaixa`, que é o único ponto por onde o
processo sai para o banco. Ele pergunta à checklist do módulo `documento` se a segunda leva
fechou para aquela negociação, e recusa quando não fechou. Não em `AvancarEtapaBancaria`, que
só carimba a transição, nem no front, que não é fonte de verdade.

Isso amarra esta task à [`API · Documentos em duas levas`](https://app.clickup.com/t/86e3cunh8):
é a checklist de lá que sabe o que a leva exige por tipo de renda, e é ela que precisa expor
uma leitura de "fechou ou não" para o financiamento consumir.

### 3.2 A inconformidade não vira pendência sozinha

Hoje `ETAPA_DO_RETORNO` manda toda exigência direto para `PENDENCIA`, e a pendência é do
corretor. A entrevista mostrou que não é assim que funciona: a inconformidade chega ao
correspondente, e **ele decide** se é coisa que o corretor resolve. Quando é dele mesmo, ele
resolve e registra a conformidade sem que o corretor fique sabendo.

Então o automatismo tem que sair: registrar uma inconformidade não pode, por si só, abrir
pendência para o corretor. Abrir a pendência passa a ser ato explícito de quem registrou.

Vale dizer o que **não** muda: não existe usecase `CriarPendencia`, e não é preciso criar um.
"Criar pendência" já é `RegistrarRetorno` com o tipo de inconformidade — o front monta
`financiamentos/:id/retorno?tipo=EXIGENCIA` em `ProcessoConectada.tsx:148`. O que muda é o
mapa de etapa, não a existência da ação.

🔴 **Hoje não há como o registro dizer qual dos dois casos é.** O input do
`RegistrarRetorno` tem `tipo`, `descricao` e `recebidoEm`, e a etapa sai sempre de
`ETAPA_DO_RETORNO`. Com o enum colapsado em dois valores, "inconformidade que eu resolvo" e
"inconformidade que vira pendência do corretor" gravam exatamente a mesma linha — some a
informação que a regra acima precisa.

Tirar o automatismo sem pôr nada no lugar troca um erro por outro: hoje toda inconformidade
abre pendência; depois, nenhuma abriria.

**Decisão: um campo explícito no input do `RegistrarRetorno`**, no espírito de "exige ação do
corretor", gravado na linha de `retorno_caixa`. Quando vier verdadeiro, a etapa vai para
`PENDENCIA` e a exigência entra na fila do corretor; quando vier falso, o retorno fica
registrado e o processo segue com o correspondente.

Por quê: registrar o que a Caixa devolveu é **um ato só**, e quem decide o encaminhamento é a
mesma pessoa no mesmo momento. O campo também deixa a decisão auditável — dá para perguntar
depois quantas inconformidades o correspondente resolveu sozinho, que é a pergunta que mede
se a regra nova está sendo usada.

**Alternativa descartada: dois usecases separados.** Deixaria a diferença visível na rota e
no nome do evento de auditoria, o que é uma vantagem real, mas duplicaria a validação do
retorno e o ciclo de `resolvidoEm` sobre a mesma tabela filha append-only. Dois caminhos de
escrita para a mesma linha é o tipo de par que diverge na primeira manutenção.

Escolha de implementação, revisível por quem pegar a task
[`API · Conformidade e inconformidade`](https://app.clickup.com/t/86e3de9g5).

### A pendência do corretor é o retorno em aberto

Não existe entidade `Pendencia`. Um retorno de exigência nasce com `resolvidoEm` nulo, e a
fila de pendências do corretor é uma leitura: exigências sem `resolvidoEm` nos processos das
negociações dele.

Uma tabela de pendências guardaria, em duas linhas, o mesmo fato — e as duas divergiriam
exatamente no caso que interessa, o da exigência resolvida com a pendência esquecida aberta.

`resolvidoEm` e `resolvidoPor` só existem para a inconformidade; a entidade recusa resolver
conformidade, e o `check` no banco garante o mesmo. A regra é a mesma de antes, com o nome
do tipo trocado.

### O retorno move a etapa

| Tipo | Etapa depois |
|---|---|
| conformidade | `CONFORME`, que encerra o processo |
| inconformidade | `PENDENCIA`, **mas só quando quem registra abre a pendência** (3.2) |

A tabela de quatro linhas da versão de 17/09 caiu com os quatro tipos.

A transição é decidida pela entidade e persistida na mesma transação do `INSERT` do retorno.
Registrar um retorno que a etapa atual não admite falha inteiro — não grava o filho e deixa
a raiz parada. Isso continua valendo.

### A assinatura é do lado comercial

A Caixa libera, o cliente assina. São dois registros com donos diferentes, em módulos
diferentes:

- o **correspondente** marca a conformidade, que é a Caixa dizendo que está tudo certo. Isso
  leva o processo a `CONFORME` e **encerra o processo bancário**. Acaba aqui o que este
  módulo tem a dizer;
- o **corretor** marca que o cliente assinou, **na negociação**. É esse registro que reserva
  a unidade e fecha o lead.

Decidido em 23/09: `CONTRATO_ASSINADO` não é etapa do processo bancário. A versão anterior
desta spec punha a assinatura aqui dentro e o processo acompanhava o cliente até depois de a
Caixa ter saído de cena — duplicando, em duas máquinas de estado, um fato que a negociação já
guarda. O motivo de a assinatura não ser um tipo de retorno continua o mesmo de 17/09: ela
carrega um efeito colateral que não é da Caixa. A conclusão de 23/09 foi mais longe — se o
efeito é comercial e o dono é comercial, o registro também é.

🔴 **`RegistrarContratoAssinado` está do lado errado, e fechado para quem passa a usá-lo.**
Hoje ele mora em `financiamento/usecases/RegistrarContratoAssinado.ts`, é
`[CORRESPONDENTE, ADMIN_GERAL]` (`:22`) e recebe `ProcessoCaixaRepository`,
`NegociacaoRepository` e `AvancarEtapa` no construtor. Com a decisão, ele precisa alcançar o
corretor e deixar de depender do processo. Se vira usecase de `negociacao` ou fica onde está
com `papeis` e dependências novas é escolha de implementação, e está na task
[`API · Conformidade e inconformidade`](https://app.clickup.com/t/86e3de9g5).

## 4. O empurrão na negociação, e o de volta

O processo empurra a negociação em **um** ponto, e em nenhum outro:

- **`AbrirProcessoCaixa`** leva a negociação de `INICIADA` para `FINANCIAMENTO_EM_ANDAMENTO`.

Ele chama o `AvancarEtapa` que já existe. A regra de qual etapa move qual unidade mora em
`@negociacao/enums`, e reimplementá-la aqui seria a duplicação que diverge em silêncio.

**Eram dois até 23/09.** `RegistrarContratoAssinado` era o segundo, levando a negociação a
`CONTRATO_ASSINADO` e reservando a unidade pelo `MOVIMENTO_DE_UNIDADE`. Com a assinatura
virando marco comercial, `CONTRATO_ASSINADO` deixa de ter fonte bancária: a negociação chega
lá por ato do corretor, e o financiamento não participa. Some, junto, a leitura antiga de que
"`CONTRATO_ASSINADO` existe nos dois fluxos e tem uma fonte só, a bancária" — agora existe num
fluxo só, o comercial, que é onde sempre esteve o efeito.

### Para baixo o empurrão é o contrário: a negociação encerra o processo

A versão de 17/09 dizia que para baixo não havia empurrão nenhum, porque a recusa da Caixa
levava o processo a `RECUSADO` e parava ali. Sem recusa, sobra um caminho só para o processo
morrer sem conformidade: **o cliente desiste, e a negociação é cancelada**.

O cancelamento continua sendo pedido pelo corretor e aprovado pelo administrador — confirmado
na entrevista de 23/09, e pelo mesmo motivo de sempre: é a aprovação que devolve a unidade ao
estoque, e dar esse poder a quem está na ponta solta apartamento por engano.

🔴 **Falta o processo bancário morrer junto, e hoje ele não morre.**
`AprovarSolicitacao.ts:253` chama `negociacao.cancelar()` e `moverUnidade()` sem encostar no
`ProcessoCaixaRepository` — o repositório só aparece no ramo da troca, em
`exigirSemFinanciamentoVivo`, que **recusa** trocar com processo vivo em vez de encerrá-lo.

O estrago não é cosmético, mas é menor do que a primeira versão desta seção dizia. A fila
do correspondente (`DrizzleLeiturasDoCorrespondente.ts:119`) e o indicador de maior carga
da C06 (`:389`) filtram por `p.encerrado_em is null` sem olhar o estado da negociação. O
processo órfão fica na fila pedindo trabalho que não existe mais, e infla um número de
painel.

**A distribuição automática não é afetada, e a versão anterior errava ao dizer que era.**
São duas contas diferentes: a do distribuidor é
`ProcessosDoCorrespondente.contarAbertosPorCorrespondente`
(`equipe/repositories/DrizzleProcessosDoCorrespondente.ts:33-36`), consultada pelo
`EscolherCorrespondente:59`, e ela conta **`negociacao`** com etapa fora de
`ETAPAS_TERMINAIS`, sem nunca juntar `processo_caixa` — negociação cancelada é excluída
por definição. A da C06 é a `disponibilidade()` (`:389`), que conta processo vivo e não
entra em decisão nenhuma.

⚠️ **Ao consertar o encerramento em cascata, não encoste em `EscolherCorrespondente` nem em
`DrizzleProcessosDoCorrespondente`.** Eles estão certos. O conserto é encerrar o processo, e
com isso a fila e o indicador da C06 param de vê-lo — as duas leituras que filtram por
`encerrado_em`. Mexer no distribuidor "para consertar a carga" quebraria uma conta que
funciona.

⚠️ Ao consertar, conferir a ordem das travas. `AbrirProcessoCaixa.ts:52` documenta que o
processo trava antes da negociação; em `AprovarSolicitacao` a negociação já chega travada por
`findByIdTravada`. Encerrar o processo ali sem cuidar disso inverte a ordem e arrisca
deadlock.

O raciocínio de 17/09 que continua de pé: cancelar automaticamente a partir do lado bancário
daria ao correspondente o poder de encerrar uma venda, que o desenho tirou dele de propósito.
O empurrão vai no sentido contrário — a negociação cancelada encerra o processo, e não o
processo encerra a negociação.

### E a troca de unidade espera o processo morrer

A troca é uma das duas saídas acima, mas só depois que o processo encerra. Com processo vivo,
`AbrirSolicitacao` e `AprovarSolicitacao` recusam `TROCA_DE_UNIDADE` com
`TROCA_COM_FINANCIAMENTO_VIVO`.

O protocolo, a simulação e o formulário são do imóvel antigo: reapontar
`negociacao.unidade_id` por baixo deixaria `RegistrarContratoAssinado` reservando o apartamento
novo como se o contrato da Caixa fosse dele — e o índice único do processo vivo ainda impediria
abrir um limpo para o novo.

A saída que a versão de 17/09 descrevia era a recusa da Caixa encerrar o processo e liberar a
troca. Sem recusa, essa saída sumiu: hoje, processo vivo e troca pedida ficam num impasse que
só o cancelamento desfaz. Entra na mesma task do encerramento em cascata.

A checagem é cobrada duas vezes pelo mesmo motivo de `exigirEtapaQueAdmiteTroca` — o processo
pode nascer entre o pedido do corretor e a decisão do administrador.

## 5. A carga do correspondente continua sendo a negociação

A task pede para decidir se `ProcessosDoCorrespondente` passa a contar processos agora que
`ProcessoCaixa` existe. **Não passa.**

O que cria trabalho para o correspondente é a atribuição, e ela acontece na negociação, antes
de existir processo. Contar processos daria carga zero a quem acabou de receber cinco
negociações e ainda não abriu nenhuma — e o distribuidor, que escolhe o de menor carga,
mandaria a sexta para ele.

A entrevista de 23/09 não derruba a decisão, mas move o chão dela: a atribuição deixa de
acontecer quando a negociação abre e passa a acontecer quando o corretor sinaliza a leva
completa. "Negociação atribuída" continua sendo a medida certa de trabalho — só passa a
contar um conjunto menor, porque negociação recém-aberta ainda não tem correspondente.

O que precisa de conferência ao mexer nisso é o outro lado, e **não é a carga da
distribuição**: essa já exclui negociação terminal. É o indicador da C06, que conta
processo vivo e por isso soma o órfão de negociação cancelada (seção 4).

Os ids de `transferir()` também são de negociação, e é isso que a redistribuição em lote move.
Trocar a contagem sem trocar a transferência partiria o par: contaria uma coisa e moveria
outra.

Nada muda em `packages/api/src/equipe/`. O comentário de `DrizzleProcessosDoCorrespondente`
que diz "quando `ProcessoCaixa` nascer, é este arquivo que troca de tabela" passa a apontar
para esta seção, com o motivo de não ter trocado.

## 6. O que o app do cliente vê

Rota externa `GET /financiamento`, singular, no molde do `GET /negociacao`: o cliente tem no
máximo um processo vivo, e isso é a soma de dois índices únicos parciais — o de
`negociacao.cliente_id`, que já existe, e o de `processo_caixa.negociacao_id`, que nasce aqui.

Cinco campos, os mesmos que a task lista: `situacao`, `valorUnidade`, `entrada` (quando
houver), `parcelaEstimada` e `atualizadoEm`.

### A situação é reduzida no back

A etapa bancária tem vocabulário de escritório, e o app recebe uma `SituacaoNoApp` reduzida.
O mapa `SITUACAO_NO_APP` mora no domínio.

Quem decide o que o cliente enxerga é o back; o front escolhe a palavra. Sem isso, cada etapa
interna nova vaza direto para a tela — e "Documentação enviada" vira vocabulário de app sem
ninguém ter decidido que viraria. Este raciocínio não mudou, e é o mais importante da seção.

O conteúdo do mapa, sim, muda dos dois lados, e as duas pontas estão fechadas desde 23/09.

⚠️ **`SituacaoNoApp` encolheu de cinco valores para quatro, e dois dos que ficaram mudaram de
origem.** Quem for construir o app vai comparar com a versão de 17/09 e achar que faltou coisa;
não faltou.

| Etapa do processo | `SituacaoNoApp` |
|---|---|
| `DOCUMENTOS_RECEBIDOS`, `SIMULACAO`, `DOCUMENTACAO_ENVIADA`, `EM_ANALISE` | `EM_ANDAMENTO` |
| `AGUARDANDO_ASSINATURA` | `ASSINATURA_PENDENTE` |
| `PENDENCIA` | `PENDENCIA` |
| `CONFORME` | `APROVADO` |

**Saíram dois valores.** `RECUSADO` ficou sem origem, porque não há recusa vinda da Caixa.
`CONTRATO` **sai também**: a assinatura é marco comercial desde 23/09 e o cliente não a vê no
acompanhamento do financiamento. O app deixa de ter um estado "contrato" — quem quiser mostrar
isso ao cliente vai buscar na negociação, e é outra decisão, de outro módulo.

**Entrou um.** `ASSINATURA_PENDENTE`, para `AGUARDANDO_ASSINATURA`. Ele não cai em
`EM_ANDAMENTO` porque é **a única espera do fluxo em que quem trava é o próprio cliente** —
`EM_ANDAMENTO` diz "estamos trabalhando nisso", e aqui ninguém está: o papel está com ele.

O nome segue o vizinho `PENDENCIA`, que é o outro estado em que a bola não está com a DW, e
foge de propósito do nome da etapa (`AGUARDANDO_ASSINATURA`). Repetir o nome da etapa faria o
mapa parecer identidade justamente na chave em que o vocabulário de escritório mais destoa do
que se diz a um cliente — que é o motivo de o mapa existir.

**`CONFORME` traduz para `APROVADO`.** Sai da própria frase do Gabriel: conformidade é
"aprovado e pronto para assinar". Uma ressalva que fica para quem escrever a tela, não para
quem escrever o enum: "conforme" e "aprovado" não são a mesma promessa, e prometer aprovação a
quem ainda pode tropeçar na assinatura é o tipo de texto que gera ligação para a corretora. O
mapa está certo; a palavra na tela é escolha do front, como esta seção já estabelece.

Um teste afirma que **toda** etapa tem tradução, com a lista literal dos valores. Afirmar
`Object.values(EtapaProcesso).every(...)` passaria por acaso: uma etapa nova sem tradução
quebraria em runtime, não no teste. Ao acrescentar `AGUARDANDO_ASSINATURA`, é esse teste
literal que tem que ser editado à mão — se ele não precisar de edição, ele não está
afirmando o que devia.

`valorUnidade`, `entrada` e `parcelaEstimada` saem da simulação vigente. Sem simulação
cadastrada, os três voltam nulos e `situacao` é `EM_ANDAMENTO` — a tela do app já tem o estado
"ainda não temos números para te mostrar".

## 7. Usecases e rotas

Internas, no Hub:

| Usecase | Papéis | Tela |
|---|---|---|
| `AbrirProcessoCaixa` | correspondente, admin | `C01` |
| `RegistrarSimulacao` | correspondente | `C04`, tela 42 |
| `RegistrarEnvioACaixa` | correspondente | tela 41 |
| `AvancarEtapaBancaria` | correspondente | tela 45 |
| `RegistrarRetorno` | correspondente | `C05`, tela 44 |
| `ResolverPendencia` | corretor, correspondente | tela 40 |
| `RegistrarContratoAssinado` | **corretor**, e admin como destravamento — o correspondente **sai** | tela comercial da negociação, não a `C02` |
| `ListarProcessos` | correspondente (os seus), admin (todos) | `C01`, `A07` |
| `ObterProcesso` | correspondente, admin — **passa a incluir o corretor do processo** | `C02`, `A08` |
| `ListarPendencias` | corretor (as suas), admin | tela 40 |

⚠️ **O correspondente sai do `RegistrarContratoAssinado`, não é acréscimo de papel.** A
versão anterior desta tabela mantinha `correspondente` e apenas somava `corretor`, o que
contradiz a decisão de 23/09: quem registra que o cliente assinou é o corretor, e esse
registro reserva a unidade pelo `MOVIMENTO_DE_UNIDADE`. Seguir a tabela antiga deixaria o
correspondente fazer uma mudança de estado comercial que o desenho tirou dele de propósito
— o mesmo motivo pelo qual ele não cancela negociação. O admin fica, como em toda ação
comercial, para destravar quando o corretor erra ou some.

A tela também muda: a assinatura deixa de ser ação da `C02`, que é do correspondente, e
passa para a tela de negociação do corretor.

Os quatro marcos da seção 3.1 não têm usecase nenhum hoje. O que o corretor precisa alcançar,
e não alcança: ver a simulação (por `ObterProcesso`), marcar o aceite do cliente, marcar a
entrevista e registrar a assinatura.

Externa, no app: `ObterMeuFinanciamento`.

`AvancarEtapaBancaria` cobre só as transições que ninguém mais provoca — hoje,
`DOCUMENTACAO_ENVIADA → EM_ANALISE`. As outras têm dono: simulação, envio, retorno e contrato.
Um usecase genérico de "mudar etapa para qualquer valor" devolveria à UI a decisão de quando
cada etapa é legal, que é o que a tabela de transições existe para impedir. O princípio vale
para as etapas novas: quem move para `AGUARDANDO_ASSINATURA` é o aceite do cliente, e quem
sai de lá é o registro do assinado — não um botão de "avançar".

`ObterProcesso` devolve o processo, a simulação vigente, o histórico de simulações e os
retornos em ordem. Uma chamada, porque `C02` mostra as quatro coisas juntas.

### O PDF da simulação sai por outro caminho que o documento do cliente

O corretor precisa do PDF inteiro para mostrar ao cliente, e ele abre ou baixa direto, sem
declarar finalidade e sem carimbo — só o registro na auditoria. É **deliberadamente diferente**
do documento do cliente, que mantém o ritual do `C07` (finalidade declarada, PDF carimbado com
quem baixou).

Estão escritos aqui lado a lado porque a tentação de uniformizar os dois é grande, e quem
uniformizar vai achar que está consertando esquecimento. O documento do cliente sai do
ambiente controlado para ir à Caixa; a simulação circula entre corretor e cliente o tempo
todo, e o ritual ali atrapalha mais do que protege.

#### Onde o arquivo mora

**Decisão: o PDF é atributo da própria `simulacao`**, em colunas dela — chave do objeto no
storage, nome original do arquivo e tipo. Mesmo bucket privado e mesmo esquema de URL
assinada que o módulo `documento` usa, sem o agregado `Documento` no meio. O upload segue o
padrão de dois passos que o `documento` já provou: a rota devolve a URL assinada, o navegador
envia, e uma segunda chamada confirma que o objeto chegou.

Por quê: o PDF é **um por simulação**, nasce e morre com ela, e não é revisado por ninguém.
`Documento` existe para o que tem ciclo de revisão — checklist, aprovação, devolução com
motivo, acesso que expira em 30 dias e o download carimbado do `C07`. Nada disso se aplica
aqui, e a decisão de 23/09 tirou explicitamente o ritual do `C07` deste arquivo. Pendurá-lo
em `Documento` arrastaria essa máquina inteira para depois desligá-la campo a campo.

**Alternativa descartada: tratar o PDF como um `Documento` de tipo novo.** Reusaria upload,
storage e download já prontos, que é economia real. Mas herdaria checklist e expiração, e o
documento do cliente e a simulação passariam a compartilhar a tabela justamente onde as
regras de acesso divergem — o par que a seção acima existe para manter separado.

A `simulacao` é filha append-only: as colunas do arquivo são gravadas no nascimento e não
mudam depois, como o resto dela. Simulação nova é linha nova, com o seu próprio PDF.

## 8. Repositórios

Três portos, cada um com `Mock*` e `Drizzle*`, e a suíte de contrato rodando contra os dois —
precedente de `DocumentoRepository`:

- `ProcessoCaixaRepository` — `findById`, `findVivoDaNegociacao`, `findAtivoDoCliente`,
  `listar` (fila, com filtro de etapa e de correspondente), `salvar`.
- `SimulacaoRepository` — `anexar`, `listarDoProcesso`, `vigenteDoProcesso`.
- `RetornoCaixaRepository` — `anexar`, `listarDoProcesso`, `marcarResolvido`,
  `listarExigenciasAbertasDoCorretor`.

Os filhos são append-only: os portos não expõem `atualizar` nem `remover`. `marcarResolvido`
é a única escrita sobre linha existente, e ela só carimba `resolvido_em` e `resolvido_por`.

Todo usecase que escreve na raiz e num filho roda dentro de uma `Transaction` — o
`withTransaction` que já existe.

## 9. Erros

```ts
type DomainErrors =
	| 'TRANSICAO_DE_PROCESSO_INVALIDA'
	| 'PROCESSO_CORROMPIDO'
	| 'SIMULACAO_INVALIDA'
	| 'RETORNO_NAO_ADMITE_RESOLUCAO'

type ApplicationErrors =
	| 'PROCESSO_NAO_ENCONTRADO'
	| 'PROCESSO_JA_ABERTO'
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'NEGOCIACAO_ENCERRADA'
	| 'PROTOCOLO_JA_USADO'
	| 'RETORNO_NAO_ENCONTRADO'
	| 'PENDENCIA_JA_RESOLVIDA'
```

`PROCESSO_JA_ABERTO` e `PROTOCOLO_JA_USADO` nascem da violação do índice único, traduzida no
repositório Drizzle — não de um `SELECT` antes do `INSERT`. O erro do `pg` vem em `.cause` do
`DrizzleQueryError`, não na superfície.

HTTP: `404` para os `NAO_ENCONTRADO`, `409` para `PROCESSO_JA_ABERTO`, `PROTOCOLO_JA_USADO` e
`PENDENCIA_JA_RESOLVIDA`, `422` para os de domínio.

## 10. Testes e validação

- Entidade e enums: a tabela de transições inteira, incluindo a volta de `PENDENCIA` e a
  passagem por `AGUARDANDO_ASSINATURA`. `restore` recusa processo corrompido — etapa
  desconhecida, terminal sem `encerradoEm`, `enviadoEm` sem `protocolo`.
- `Simulacao`: cada regra de sanidade com o valor que a viola.
- `SITUACAO_NO_APP`: todos os valores, escritos literalmente, um por um.
- Contrato dos três repositórios, rodando contra `Mock*` e contra `Drizzle*`.
- Constraints contra o Postgres da 5437, no molde de `comercial.constraints.test.ts`: os dois
  índices únicos parciais e o `check` de `resolvido_em`.
- Corrida: `AbrirProcessoCaixa.corrida.test.ts`, duas aberturas simultâneas na mesma
  negociação, uma vencendo — contra o Postgres, não contra mock.
- O empurrão para cima: `AbrirProcessoCaixa` deixa a negociação em
  `FINANCIAMENTO_EM_ANDAMENTO`. É o único — desde 23/09 a assinatura é comercial, e o teste
  que afirmava `RegistrarContratoAssinado` reservando a unidade a partir daqui muda de
  módulo junto com o usecase.
- A conformidade encerra: registrar conformidade leva o processo a `CONFORME`, marca
  `encerradoEm` e tira o processo da fila do correspondente. Sem passar por nenhuma etapa
  intermediária, que é o que as três etapas removidas descreviam.
- O empurrão de volta: cancelamento aprovado encerra o processo vivo, e o processo encerrado
  some da fila do correspondente **e da conta de carga**. Contra o Postgres — é uma consulta
  com `join`, e mock não prova nada aqui.

Fechamento: `bun run tsc` e `bun run lint`, e a bateria **de dentro de `packages/api`, com
`bun test`**, com o Postgres da 5437 de pé.

🔴 **Não rode `bun run test` da raiz.** A versão de 17/09 desta seção mandava fazer isso. O
`nx` injeta o `.env` da raiz em toda task, e esse `.env` aponta para o Supabase **remoto**; a
bateria começa cada teste com `TRUNCATE ... CASCADE`. Em 21/09/2026 foi exatamente assim que
o banco remoto foi truncado. `tests/setup.ts` hoje recusa `DATABASE_URL` que não seja local,
mas a trava é a última linha de defesa, não o hábito.

## 11. Fora de escopo, registrado

- **Checklist de documentos (tela 39) e anexar arquivo da Caixa (tela 51).** Dependem de
  `Documento`, que está sendo construído na `feat/documento`. O financiamento fecha sem as
  duas; quando o agregado entrar, o checklist é uma leitura sobre `documento` filtrada pela
  negociação do processo, e não muda nada aqui.
- **Auditoria.** `EventoAuditoria` é da task `86e34a8w1`. Os retornos e as simulações já são
  append-only com autor e data, então a auditoria vai ler daqui em vez de exigir tabela nova.
- **Notificação de retorno da Caixa e de processo parado.** `docs/dw-hub-infra-backlog.md`
  lista as duas como alerta por e-mail e trabalho periódico. Precisam de `Notificacao`.
- **Reabrir processo depois de encerrado.** O índice parcial permite, mas não há usecase: é
  abrir outro processo na mesma negociação, e a fila do correspondente mostra o vivo. O texto
  de 17/09 falava em "depois de recusa", caso que deixou de existir; a possibilidade continua,
  agora pela via do cancelamento.
- **O formulário e os quatro marcos** da seção 3.1. Nenhum existe, e todos estão na task
  [`API · Etapa pós-simulação`](https://app.clickup.com/t/86e3cunjb). O formulário é arquivo
  guardado no Hub e usa o mesmo upload em duas etapas do `Documento`; o assinado é só registro.
- **O gatilho novo da atribuição** — "o corretor sinalizou que a leva está completa" — e a
  ação do corretor que o dispara. Nascem fora daqui, na negociação.

## 12. Ordem de implementação

1. `EtapaProcesso`, `TipoRetorno`, `SituacaoNoApp` e as tabelas de transição.
2. Entidade `ProcessoCaixa`, com `restore` e as transições.
3. `Simulacao` e `RetornoCaixa`, com as regras de sanidade e de resolução.
4. Schema e migration — **a próxima livre**, não `0011` fixo: a `feat/documento` está com a
   `0010` numa branch não mesclada, e quem mesclar depois renumera no rebase.
5. Os três repositórios, com a suíte de contrato.
6. `AbrirProcessoCaixa`, com a corrida e o empurrão na negociação.
7. `RegistrarSimulacao`, `RegistrarEnvioACaixa`, `AvancarEtapaBancaria`.
8. `RegistrarRetorno` e `ResolverPendencia`.
9. `RegistrarContratoAssinado`, com a unidade reservada.
10. As leituras internas e a rota externa do app.
11. Fechamento: validação e a seção da sprint em `docs/sprint-atual.md`.
