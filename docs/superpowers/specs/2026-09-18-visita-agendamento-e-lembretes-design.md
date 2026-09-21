# Visita: agendamento e lembretes — design

**Task:** [`API · Visita: agendamento e lembretes`](https://app.clickup.com/t/86e34a8tf)
**Escrito em:** 2026-09-18 · **Branch:** `feat/visita`, saindo de `main`

A spec de 10/09 deixou um aviso escrito no enum do `Interesse`: `VISITA_AGENDADA` é etapa e
não guarda data nenhuma, e quem ler o enum sem o comentário vai supor que guarda. Esta task
é a que tira o enum da mentira — nasce o agregado `Visita`, com data, local e desfecho, e a
etapa passa a ser consequência de um agendamento real.

## O que esta task cobre

`Visita` na API, com rotas internas para o Hub: agendar, reagendar, cancelar, registrar
desfecho e listar. O link do Google Agenda sai montado da API. Os lembretes são **gravados**
numa fila com data de envio; ninguém dispara nada nesta task.

Consumidoras: telas 26 (agendar), 27 (reagendar), `B13` (cancelar) e 22 (histórico de
visitas do cliente) do `docs/dw-hub-wireframe-map.md`. Nenhuma delas existe ainda.

## A fronteira com a task de notificações

`API · Auditoria, notificações e rotinas periódicas` ([86e34a8w1](https://app.clickup.com/t/86e34a8w1), do Pablo) é dona do envio,
do agregado `Notificacao` e do `pg_cron`. Nada disso existe hoje — não há e-mail
transacional, não há serviço de push escolhido, não há cron.

Esta task para na fronteira: a `Visita` sabe **quais** avisos são devidos e **quando**, e
grava isso. Quem lê a fila e envia é a outra task. É o mesmo precedente da `redistribuicao`
em `Usuario e equipe` — tabela própria, trocada depois sem mexer em usecase.

Inventar `Notificacao` aqui recriaria a taxonomia dupla que a auditoria do board desfez em
08/09, e travaria esta entrega numa decisão de terceiro (Expo Push ou FCM) que não é minha.

## Por que sai da `main` com a terceira migration 0010

`feat/documento` e `feat/financiamento-caixa` estão abertas e cada uma tem uma `0010`. A
`Visita` depende só de `interesse`, `cliente`, `unidade` e `usuario`, que já estão na `main`
— não precisa de nada das outras duas.

Sair de branch não mesclada foi o que fez a `feat/usuario-e-equipe` sofrer ao sair de
`feat/cliente-e-lead`, e o preço seria pago de novo se qualquer uma das duas mudar em
review. O preço da escolha oposta é conhecido e mecânico: quem integrar por último renumera
a migration e regenera o snapshot no rebase. A spec do financiamento já registrou esse
mesmo aviso.

## 1. O agregado

Módulo `packages/api/src/visita/`, no molde de `interesse`.

Tabela `visita`: `id`, `interesseId`, `clienteId`, `unidadeId`, `corretorId`, `estado`,
`inicioEm`, `fimEm`, `local`, `observacao`, `criadaEm`, `encerradaEm`, `motivoEncerramento`.

`fimEm` é persistido, e não calculado na leitura: quem agenda informa a duração em minutos
(uma hora, se não informar) e a entidade deriva o fim uma vez. O evento do Google Agenda
precisa dos dois extremos, e derivar na leitura significaria a mesma conta em cada
consumidor. `motivoEncerramento` só é preenchido no cancelamento; `REALIZADA` e
`NAO_COMPARECEU` encerram sem motivo, porque o desfecho já é o motivo.

`local` é texto livre, preenchido pelo corretor. O endereço do empreendimento seria o
padrão óbvio, mas visita começa no estande de vendas mais vezes do que no apartamento, e a
tela 26 é quem sabe disso.

### A visita pende do interesse

`interesseId` é obrigatório e é a âncora: cliente, unidade e corretor são **copiados dele**
no nascimento, não relidos depois. A tela 26 abre de dentro do atendimento do interesse
(tela 25), então não existe visita sem interesse a que ela responda.

A cópia segue o motivo já escrito em `interesse.corretor_id`: se a carteira for
redistribuída, o histórico de quem atendeu não se reescreve para trás. Quem visitou o
imóvel com o cliente foi aquele corretor, e a tela 22 conta isso.

O custo aceito: não dá para agendar visita avulsa, do cliente que ligou direto. Quando essa
porta for pedida, ela entra registrando o interesse antes — não afrouxando a FK.

### Estados

```
AGENDADA ──► REALIZADA
    │
    ├──────► NAO_COMPARECEU
    │
    └──────► CANCELADA
```

Os três destinos são terminais e todos exigem `encerradaEm`, como `Interesse.restore()`
exige do seu par estado-terminal/data. As telas pedem só agendar, reagendar e cancelar, mas
sem desfecho nada distingue visita futura de visita que passou, a tela 22 fica sem o que
contar, e o índice de "visita viva" perde o `where` que o torna parcial.

`REALIZADA` **não** avança o interesse para `UNIDADE_ESCOLHIDA`. Quem escolhe a unidade é o
cliente, e ele pode visitar e não escolher — é justamente para isso que `NAO_SELECIONADO`
existe.

### Índice único parcial: uma visita viva por interesse

```sql
unique (interesse_id) where estado = 'AGENDADA'
```

Parcial pelo mesmo motivo do `interesse_cliente_unidade_ativo_unico`: visita cancelada
precisa continuar na tabela, porque é o histórico de atendimento, e o cliente que desmarcou
uma vez pode remarcar. Sem o `where`, remarcar depois de cancelar seria impossível.

É o índice, e não um `SELECT` no usecase, que arbitra dois corretores agendando no mesmo
interesse ao mesmo tempo — a decisão de `IniciarNegociacao` vale igual aqui.

### `visita_historico`, append-only

Uma linha por remarcação: `visitaId`, `inicioAnterior`, `inicioNovo`, `quem`, `quando`,
`motivo`. Gravada na mesma transação da mudança, como `unidade_historico` exige das
transições de estoque.

Reagendar muda a data **na mesma visita**, e não cria outra. A tela 22 mostra uma visita por
linha; três fantasmas da mesma visita remarcada duas vezes seria um histórico que mente
sobre quantas vezes o cliente foi ao imóvel. A remarcação é um evento da visita, não uma
visita.

### `LinkDoGoogleAgenda`

Value object em `objects/`, montando a URL `calendar.google.com/calendar/render` a partir de
título, início, fim, local e descrição. Não há chamada de API ao Google, como o backlog de
infra já registrou: é URL montada.

Ele mora na API, e não em cada front, porque a formatação de data em UTC que o Google exige
é regra com fuso — reescrita em duas telas, ela diverge em uma delas, e o erro aparece como
evento uma hora deslocado no celular do cliente, não como teste vermelho.

## 2. A fila de lembretes

Tabela `visita_lembrete`: `id`, `visitaId`, `tipo`, `enviarEm`, `estado`, `criadoEm`.

| Tipo | `enviarEm` |
|---|---|
| `CONFIRMACAO` | agora, ao agendar |
| `LEMBRETE_24H` | `inicioEm` menos 24 h |
| `LEMBRETE_2H` | `inicioEm` menos 2 h |
| `AVISO_ALTERACAO` | agora, ao reagendar |
| `AVISO_CANCELAMENTO` | agora, ao cancelar |

`estado` é `PENDENTE` ou `CANCELADO`. **Esta tabela não é append-only** — e é a única do
desenho que não é. Reagendar precisa matar o lembrete que aponta para a data velha, e um
`INSERT` de compensação deixaria a fila com duas linhas contraditórias para a task do Pablo
resolver. O histórico da remarcação é o `visita_historico`; a fila é estado vivo.

Quem consome ainda não existe, então a fila não tem coluna `enviadoEm` nem estado
`ENVIADO`: inventar o vocabulário do consumidor antes de ele nascer é adivinhar. Um estado
novo é `ALTER TYPE`; uma coluna errada é migration de correção mais um usecase que já
gravava nela.

### Lembrete no passado não nasce

Visita marcada para daqui a uma hora não gera `LEMBRETE_24H` nem `LEMBRETE_2H`. A
alternativa — gravar com `enviarEm` vencido — empurra para o consumidor a decisão de
ignorar o atrasado, e o primeiro cron a rodar dispararia um "sua visita é amanhã" sobre uma
visita que já aconteceu.

### O ciclo

- **Agendar** grava `CONFIRMACAO` e os dois lembretes que couberem.
- **Reagendar** cancela os `PENDENTE` da visita e grava `AVISO_ALTERACAO` mais os lembretes
  da data nova.
- **Cancelar** cancela os `PENDENTE` e grava `AVISO_CANCELAMENTO`.
- **Desfecho** não mexe na fila: se chegou ao desfecho, os lembretes ou já passaram ou
  perderam o sentido junto com a data.

Tudo na mesma transação da mudança na `visita`. Lembrete gravado para visita que não foi
salva é aviso que o cliente recebe sobre um compromisso que não existe.

## 3. Regras do agendamento

**Não agenda no passado.** `inicioEm` tem que ser futuro na hora do agendamento, e o mesmo
vale para o reagendamento.

**Não agenda em interesse encerrado.** `CONVERTIDO` ou `NAO_SELECIONADO` recusam:
o primeiro já virou negociação, o segundo é o cliente que não levou a unidade.

**Agendar exige o interesse em `CONTATO_REALIZADO`,** e chama `avancar()`, que leva a
`VISITA_AGENDADA`. É um passo na `ORDEM`, então a regra de `avancar()` continua valendo sem
exceção. Marcar visita com um cliente que ninguém contatou ainda não acontece no mundo real,
e aceitar isso obrigaria `avancar()` a pular etapa — que é exatamente o que faria a barra de
progresso da tela 25 mentir.

Interesse já em `VISITA_AGENDADA` (remarcando depois de um cancelamento) agenda sem avançar:
não há etapa para onde ir, e a etapa correta já é a atual.

Interesse já em `UNIDADE_ESCOLHIDA` também agenda sem avançar, pela mesma razão. Esta spec
não previu esse estado, mas previu o porquê da regra — recusar quem ninguém contatou ainda —
e esse porquê não alcança quem já passou do contato e escolheu a unidade: visitar de novo
antes de fechar é coisa que acontece no mundo real.

**A visita não toca no estoque.** A unidade segue `DISPONIVEL`; quem a bloqueia é
`IniciarNegociacao`. Duas visitas de clientes diferentes à mesma unidade convivem, como os
interesses convivem.

## 4. Usecases e rotas

Só rotas internas. Nenhuma tela do app mostra visita hoje — os exports do app vão de
`Explorar` a `Perfil` e não têm agenda — então uma rota externa nasceria sem consumidor.

| Usecase | Rota | Papéis |
|---|---|---|
| `AgendarVisita` | `POST /visitas` | `CORRETOR`, `ADMIN_GERAL` |
| `ReagendarVisita` | `PATCH /visitas/:id` | `CORRETOR`, `ADMIN_GERAL` |
| `CancelarVisita` | `POST /visitas/:id/cancelar` | `CORRETOR`, `ADMIN_GERAL` |
| `RegistrarDesfecho` | `POST /visitas/:id/desfecho` | `CORRETOR`, `ADMIN_GERAL` |
| `ListarVisitas` | `GET /visitas` | `CORRETOR`, `ADMIN_GERAL` |

O alcance reusa `escopoDe()` de `cliente/objects/EscopoDeClientes`: `CARTEIRA` para o
corretor, `TODOS` para o `ADMIN_GERAL`.

O correspondente fica de fora, e é a única diferença de alcance em relação ao `Interesse`.
Ele alcança o cliente **através da negociação** atribuída a ele, e a visita acontece antes
de haver negociação — o escopo `ATRIBUIDOS` não teria por onde alcançar a visita, e deixá-lo
entrar significaria alcançar por outro caminho.

`ListarVisitas` aceita filtro por cliente, por interesse e por janela de data, ordenando por
`inicioEm` crescente para a agenda do corretor.

## Erros

```ts
export type DomainErrors = 'TRANSICAO_DE_VISITA_INVALIDA' | 'VISITA_CORROMPIDA' | 'VISITA_NO_PASSADO'

export type ApplicationErrors =
  | 'VISITA_NAO_ENCONTRADA'
  | 'VISITA_JA_AGENDADA'
  | 'INTERESSE_SEM_CONTATO'
  | 'INTERESSE_ENCERRADO'
```

`VISITA_JA_AGENDADA` é a tradução da violação do índice parcial, lida por
`ehViolacaoDeUnicidade` como `RegistrarInteresse` faz com `INTERESSE_JA_REGISTRADO`.
Mapeamento HTTP: `404` para não encontrada, `409` para as outras quatro de aplicação e para
a transição inválida, `400` para a visita no passado.

## Testes

Teste antes da implementação na entidade e nos usecases, como o CLAUDE.md exige.

- **Entidade:** máquina de estados, `restore()` recusando terminal sem `encerradaEm` e vivo
  com ela, remarcação registrando o par de datas, recusa de data no passado.
- **`LinkDoGoogleAgenda`:** formato UTC, escape do título e do local, visita de fim de dia
  atravessando a meia-noite.
- **Lembretes:** os três casos de nascimento (visita distante gera dois lembretes, visita em
  menos de 24 h gera um, visita em menos de 2 h gera nenhum), e o cancelamento dos pendentes
  no reagendamento e no cancelamento.
- **Contrato do repositório** rodado contra o Drizzle, como `InteresseRepository.test.ts` —
  o `TestBed` em modo `integration` resolve a implementação real. O `Mock` é exercitado
  pelos testes de usecase, que é onde ele de fato vive; rodar o mesmo arquivo nos dois modos
  provaria contra o mock justamente o que só o banco decide (FK e índice parcial).
- **Contra o Postgres da 5437:** dois agendamentos simultâneos no mesmo interesse, provando
  que o índice parcial arbitra e que o segundo sai como `VISITA_JA_AGENDADA`; e o rollback
  da transação deixando visita e lembretes todos ausentes.
- **Rotas e permissões:** as cinco rotas existem, montam seus usecases e respondem 401 sem
  sessão; corretor de fora da carteira não enxerga nem altera; correspondente recusado no
  agendamento e na listagem — os cinco usecases declaram a mesma lista de papéis, então
  repetir o caso nos outros três testaria o `Handler`, não a visita.

Validação final com `bun run tsc`, `bun run lint` e `bun run test`, com o Postgres de pé, e
os números registrados na task — o critério de pronto da sprint pede evidência.

## Fora de escopo, registrado

- **Disparo dos lembretes**, e-mail, push e `pg_cron` — task [86e34a8w1](https://app.clickup.com/t/86e34a8w1). A fila fica pronta para ela.
- **`Notificacao`** — o agregado é da mesma task. `visita_lembrete` não é ele, e não deve
  virar ele: quando `Notificacao` nascer, a fila é lida e traduzida, não renomeada.
- **Rota externa para o app** — nenhuma tela do app mostra visita. Nasce com a tela.
- **`EventoAuditoria`** — `visita_historico` é append-only e cobre a remarcação. A auditoria
  consultável da tela A12 continua na fila.
- **Visita sem interesse** — depende de decidir como o cliente que ligou direto entra no
  funil, que é pergunta de produto, não de modelagem.
- **Conflito de agenda do corretor** — nada impede duas visitas do mesmo corretor no mesmo
  horário. O Hub não tem tela de agenda, e a regra sem a tela seria adivinhação sobre
  duração real de visita e deslocamento.

## Ordem de implementação

1. Enum, entidade e testes da entidade
2. `LinkDoGoogleAgenda` e seus testes
3. Schema, migration 0010 e RLS
4. Porta do repositório, `Mock`, `Drizzle` e o contrato dos dois
5. A fila de lembretes — porta, implementações e o cálculo das datas
6. `AgendarVisita`, que é quem fecha o ciclo com o `Interesse`
7. Reagendar, cancelar, desfecho e listar
8. Handlers internos, registry e os testes de rota
9. Corridas e rollback contra o Postgres
