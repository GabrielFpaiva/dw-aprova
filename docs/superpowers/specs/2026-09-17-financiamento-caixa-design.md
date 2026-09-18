# Financiamento Caixa — design

**Task:** [`API · Financiamento Caixa: processo, simulação e retorno`](https://app.clickup.com/t/86e34a8ug) — `86e34a8ug`
**Escrito em:** 2026-09-17 · **Branch:** `feat/financiamento-caixa`, saindo de `main`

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
DOCUMENTOS_RECEBIDOS ──► SIMULACAO ──► DOCUMENTACAO_ENVIADA ──► EM_ANALISE ──► APROVADO ──► CONTRATO_EMITIDO ──► CONTRATO_ASSINADO

EM_ANALISE  ⇄  PENDENCIA          PENDENCIA ──► APROVADO          EM_ANALISE, PENDENCIA ──► RECUSADO
```

Nove etapas: as oito do fluxo da task mais `RECUSADO`, que o fluxo não lista porque descreve
o caminho feliz — mas "recusa" é um dos quatro tipos de retorno, e sem etapa para ele a
recusa ficaria registrada num filho enquanto a raiz continuasse dizendo `EM_ANALISE`.

`PENDENCIA` é a única etapa que volta: exigência resolvida devolve o processo para
`EM_ANALISE`. Ela também pode ir direto para `APROVADO`, porque a Caixa às vezes aprova junto
com a resposta da exigência — é o que o fluxo original escreve, `Pendência → Aprovado`.

`CONTRATO_ASSINADO` e `RECUSADO` são terminais. A tabela de transições mora na entidade, como
em `Jornada`, e o teste caminha por ela inteira.

### O processo nasce por um usecase próprio

`AbrirProcessoCaixa(negociacaoId)`, chamado pelo correspondente ou pelo administrador. Nem
`IniciarNegociacao` nem `AvancarEtapa` sabem que o financiamento existe — a dependência
aponta de `financiamento` para `negociacao`, num sentido só, como a de `cliente`.

A alternativa era o processo nascer junto com a negociação. Ela enche a fila do
correspondente de processos que ainda não são trabalho: entre iniciar a negociação e receber
os documentos do cliente passam dias, e a fila é o instrumento de priorização dele.

### Um processo vivo por negociação

Índice único parcial `processo_caixa_negociacao_vivo_unico` em `negociacao_id`, onde a etapa
não está em `ETAPAS_ENCERRADAS_PROCESSO` (`CONTRATO_ASSINADO`, `RECUSADO`). É o índice que
arbitra dois cliques em `Abrir processo`, não o `SELECT` que os precede — mesma decisão que
`IniciarNegociacao` tomou e provou contra o Postgres.

Parcial, e não total, porque uma recusa não deve impedir reabrir o processo: a DW consegue
tentar outro enquadramento com a mesma negociação, e travar aí deixaria a venda sem saída
dentro do Hub.

### `protocolo` é único quando existe

Índice único parcial em `protocolo`, `where protocolo is not null`. O número do processo na
Caixa identifica um processo lá fora; dois processos do Hub com o mesmo protocolo significam
que alguém colou no lugar errado, e o erro só apareceria quando a Caixa respondesse sobre o
processo do outro cliente.

## 2. `Simulacao`

Tabela `simulacao`, filha do processo, **append-only**: `id`, `processoId`, `valorUnidade`,
`rendaConsiderada`, `entrada`, `subsidio`, `fgts`, `valorFinanciado`, `prazoMeses`,
`parcelaEstimada`, `registradaPor`, `registradaEm`.

A vigente é a mais recente por `registradaEm`. Corrigir é cadastrar outra, e com isso a tela
43 (histórico de simulações) sai de graça — não existe estado "simulação antiga" para manter
sincronizado com nada.

### A entidade não fecha a conta

Valida sanidade por campo: valores não negativos, `prazoMeses` entre 1 e 420,
`valorFinanciado` e `parcelaEstimada` maiores que zero.

Não afirma que `valorUnidade − entrada − subsidio − fgts = valorFinanciado`. O número vem do
simulador da Caixa, que embute taxas, seguro e arredondamento que o Hub não conhece. Uma
regra dessas recusaria simulações legítimas, e o correspondente ficaria sem como registrar o
que a Caixa de fato respondeu — que é a única coisa que este agregado existe para guardar.

Todos os valores em `numeric(12, 2)`, igual a `unidade.valor`.

## 3. `RetornoCaixa`, e a pendência

Tabela `retorno_caixa`, também filha e também append-only: `id`, `processoId`, `tipo`,
`descricao`, `recebidoEm`, `registradoPor`, `resolvidoEm`, `resolvidoPor`.

`TipoRetorno`: `EXIGENCIA`, `APROVACAO`, `RECUSA`, `CONTRATO_EMITIDO`.

### A pendência do corretor é o retorno em aberto

Não existe entidade `Pendencia`. Um retorno de exigência nasce com `resolvidoEm` nulo, e a
fila de pendências do corretor é uma leitura: exigências sem `resolvidoEm` nos processos das
negociações dele.

Uma tabela de pendências guardaria, em duas linhas, o mesmo fato — e as duas divergiriam
exatamente no caso que interessa, o da exigência resolvida com a pendência esquecida aberta.

`resolvidoEm` e `resolvidoPor` só existem para `EXIGENCIA`; a entidade recusa resolver
qualquer outro tipo, e o `check` no banco garante o mesmo.

### O retorno move a etapa

| Tipo | Etapa depois |
|---|---|
| `EXIGENCIA` | `PENDENCIA` |
| `APROVACAO` | `APROVADO` |
| `CONTRATO_EMITIDO` | `CONTRATO_EMITIDO` |
| `RECUSA` | `RECUSADO` |

A transição é decidida pela entidade e persistida na mesma transação do `INSERT` do retorno.
Registrar um retorno que a etapa atual não admite falha inteiro — não grava o filho e deixa
a raiz parada.

### `CONTRATO_ASSINADO` não é retorno

A Caixa emite o contrato; quem assina é o cliente. Por isso a última etapa tem usecase
próprio, `RegistrarContratoAssinado`, e não um quinto tipo de retorno. O tipo existiria só
para carregar um efeito colateral que não é da Caixa.

## 4. Os dois empurrões na negociação

O processo empurra a negociação em dois pontos, e em nenhum outro:

- **`AbrirProcessoCaixa`** leva a negociação de `INICIADA` para `FINANCIAMENTO_EM_ANDAMENTO`.
- **`RegistrarContratoAssinado`** leva a negociação para `CONTRATO_ASSINADO`, o que reserva a
  unidade pelo mapa `MOVIMENTO_DE_UNIDADE`.

Os dois chamam o `AvancarEtapa` que já existe. A regra de qual etapa move qual unidade mora
em `@negociacao/enums`, e reimplementá-la aqui seria a duplicação que diverge em silêncio:
`CONTRATO_ASSINADO` reservar a unidade é conhecimento da negociação, não do financiamento.

`CONTRATO_ASSINADO` existe nos dois fluxos e agora tem uma fonte só — a bancária. A negociação
não avança para lá por conta própria: quem move a etapa comercial nesse ponto é o processo.

### Para baixo não há empurrão nenhum

Recusa da Caixa leva o processo a `RECUSADO` e **para**. A negociação continua onde está, com
a unidade bloqueada, até alguém abrir uma `Solicitacao` de cancelamento ou de troca — fluxo
que já existe e que já exige decisão do administrador.

Cancelar automaticamente daria ao correspondente o poder de encerrar uma venda, que o desenho
tirou dele de propósito, e um retorno registrado por engano soltaria o apartamento para outro
corretor antes de qualquer um perceber.

### E a troca de unidade espera o processo morrer

A troca é uma das duas saídas acima, mas só depois que o processo encerra. Com processo vivo,
`AbrirSolicitacao` e `AprovarSolicitacao` recusam `TROCA_DE_UNIDADE` com
`TROCA_COM_FINANCIAMENTO_VIVO`.

O protocolo, a simulação e o contrato emitido são do imóvel antigo: reapontar
`negociacao.unidade_id` por baixo deixaria `RegistrarContratoAssinado` reservando o apartamento
novo como se o contrato da Caixa fosse dele — e o índice único do processo vivo ainda impediria
abrir um limpo para o novo. Depois da recusa da Caixa o processo está encerrado, sai do índice, e
a troca volta a passar: é o caminho que a seção acima descreve.

A checagem é cobrada duas vezes pelo mesmo motivo de `exigirEtapaQueAdmiteTroca` — o processo
pode nascer entre o pedido do corretor e a decisão do administrador.

## 5. A carga do correspondente continua sendo a negociação

A task pede para decidir se `ProcessosDoCorrespondente` passa a contar processos agora que
`ProcessoCaixa` existe. **Não passa.**

O que cria trabalho para o correspondente é a atribuição, e ela acontece na negociação, antes
de existir processo. Contar processos daria carga zero a quem acabou de receber cinco
negociações e ainda não abriu nenhuma — e o distribuidor, que escolhe o de menor carga,
mandaria a sexta para ele.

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

A etapa bancária tem nove valores e vocabulário de escritório. O app recebe uma `SituacaoNoApp`
com cinco: `EM_ANDAMENTO`, `PENDENCIA`, `APROVADO`, `CONTRATO`, `RECUSADO`. O mapa
`SITUACAO_NO_APP` mora no domínio.

Quem decide o que o cliente enxerga é o back; o front escolhe a palavra. Sem isso, cada etapa
interna nova vaza direto para a tela — e "Documentação enviada" vira vocabulário de app sem
ninguém ter decidido que viraria.

Um teste afirma que **toda** etapa tem tradução, com a lista literal dos nove valores. Afirmar
`Object.values(EtapaProcesso).every(...)` passaria por acaso: uma etapa nova sem tradução
quebraria em runtime, não no teste.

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
| `RegistrarContratoAssinado` | correspondente, admin | `C02` |
| `ListarProcessos` | correspondente (os seus), admin (todos) | `C01`, `A07` |
| `ObterProcesso` | correspondente, admin | `C02`, `A08` |
| `ListarPendencias` | corretor (as suas), admin | tela 40 |

Externa, no app: `ObterMeuFinanciamento`.

`AvancarEtapaBancaria` cobre só as transições que ninguém mais provoca — hoje,
`DOCUMENTACAO_ENVIADA → EM_ANALISE`. As outras têm dono: simulação, envio, retorno e contrato.
Um usecase genérico de "mudar etapa para qualquer valor" devolveria à UI a decisão de quando
cada etapa é legal, que é o que a tabela de transições existe para impedir.

`ObterProcesso` devolve o processo, a simulação vigente, o histórico de simulações e os
retornos em ordem. Uma chamada, porque `C02` mostra as quatro coisas juntas.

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

- Entidade e enums: a tabela de transições inteira, incluindo a volta de `PENDENCIA` e as duas
  entradas de `RECUSADO`. `restore` recusa processo corrompido — etapa desconhecida, terminal
  sem `encerradoEm`, `enviadoEm` sem `protocolo`.
- `Simulacao`: cada regra de sanidade com o valor que a viola.
- `SITUACAO_NO_APP`: os nove valores literais.
- Contrato dos três repositórios, rodando contra `Mock*` e contra `Drizzle*`.
- Constraints contra o Postgres da 5437, no molde de `comercial.constraints.test.ts`: os dois
  índices únicos parciais e o `check` de `resolvido_em`.
- Corrida: `AbrirProcessoCaixa.corrida.test.ts`, duas aberturas simultâneas na mesma
  negociação, uma vencendo — contra o Postgres, não contra mock.
- Os dois empurrões: `AbrirProcessoCaixa` deixa a negociação em `FINANCIAMENTO_EM_ANDAMENTO`;
  `RegistrarContratoAssinado` deixa a unidade reservada.

Fechamento: `bun run tsc`, `bun run lint` e `bun run test` limpos, com o Postgres de pé.

## 11. Fora de escopo, registrado

- **Checklist de documentos (tela 39) e anexar arquivo da Caixa (tela 51).** Dependem de
  `Documento`, que está sendo construído na `feat/documento`. O financiamento fecha sem as
  duas; quando o agregado entrar, o checklist é uma leitura sobre `documento` filtrada pela
  negociação do processo, e não muda nada aqui.
- **Auditoria.** `EventoAuditoria` é da task `86e34a8w1`. Os retornos e as simulações já são
  append-only com autor e data, então a auditoria vai ler daqui em vez de exigir tabela nova.
- **Notificação de retorno da Caixa e de processo parado.** `docs/dw-hub-infra-backlog.md`
  lista as duas como alerta por e-mail e trabalho periódico. Precisam de `Notificacao`.
- **Reabrir processo depois de recusa.** O índice parcial permite, mas não há usecase: é
  abrir outro processo na mesma negociação, e a fila do correspondente mostra o vivo.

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
