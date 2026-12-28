# Task 130.1 · Esteira de leads no computador

Task: https://app.clickup.com/t/1dfutbf4c4b · Supertask 130: https://app.clickup.com/t/1dfutbf4c4a
Desenho aprovado: anexo `01-esteira.png` da task (esboço; o alvo da régua é o pen).

## Por quê

A gerente precisa saber onde a equipe está travando. Hoje ela lê a lista de leads e soma, e a lista acaba antes da
visita. A esteira mostra, numa tela, em que etapa cada pessoa está e quem passou do prazo.

## O que entra

- Em `/dwhub/leads`, a gerente vê duas abas: **Esteira** (a que abre) e **Lista** (a A02 de hoje, sem mudança).
- Cinco colunas: Triagem, Corretor, Visita, Crédito, Contrato.
- O resumo com "Contratos no mês" (e a meta) e "Parados além do prazo".
- Filtro por corretor e por origem, seletor de mês e o botão "Novo lead", que já existe.

## O que não entra

- Colunas e números de Tráfego (130.6) e Duda (130.5), aba Corretores (130.4), folha do lead (130.3), versão de
  celular (130.2). Aba que ainda não nasceu não aparece.
- Arrastar cartão. Ele anda sozinho, pelo que acontece no Hub.
- Migration. Nada é gravado: a etapa é calculada a cada leitura.
- Mudança para o corretor: em `/dwhub/leads` ele continua vendo a B02.

**Seria um fracasso, mesmo funcionando:** número de coluna que não bate com os cartões, ou cartão vermelho por uma
demora que não é de ninguém (por exemplo, lead aceito há 5 minutos que nasce vencido).

## Decisões do Gabriel

- 22/12: os prazos da tabela "Prazo", abaixo. Triagem e Visita são novos e ficam fixos no código.
- Crédito recusado ou condicionado e desistência pela parcela **saem da esteira**. Já têm a tela de Follow-ups.
- 22/12: quem teve o crédito recusado e **marca outra visita volta para Visita**, e não para Crédito.
- **O cartão não abre nada** até a tela da 130.3 existir: sem link e sem aparência de clicável.
- A etapa é calculada por **uma função em TypeScript**.

## Abordagens

1. **Função pura em TypeScript (escolhida).** Uma consulta traz os fatos de cada pessoa; a função devolve a etapa, o
   texto e o atraso. Contagem e cartões saem do mesmo resultado, cada borda vira um teste curto, e as abas das próximas
   tasks usam a mesma regra. Custo: cada leitura carrega todos os ativos na memória da API. Rever se passarem de alguns
   milhares.
2. **Tudo no SQL.** Aguenta mais volume, mas a regra vira uma consulta longa, difícil de ler e de testar.
3. **Gravar a etapa no lead.** Leitura simples, mas pede migration e mexe em toda ação que move a pessoa; uma esquecida
   deixa o cartão na coluna errada.

## A regra da etapa

**Quem entra:** todo lead, e também o cliente antigo sem lead que tenha visita agendada, visita realizada nos últimos 30
dias, negociação viva ou contrato no mês (aparece sem origem). Sem isso, "Contratos no mês" não bateria com Desempenho. A
visita antiga desmarcada não traz ninguém de volta: encheria a coluna Corretor de vermelhos no primeiro dia.

**Contrato é a lista das vendas do mês escolhido**, separada das outras quatro colunas. Traz um cartão por contrato
assinado no mês, com negociação não cancelada e com vendedor (a régua de Desempenho). Trocar o mês não mexe nas outras.

**Nas outras quatro, cada pessoa aparece no máximo uma vez.** Quem assinou contrato está fora delas, a não ser que tenha
começado de novo: visita, envio ou negociação (ainda viva) criados depois da assinatura. Só esses fatos novos contam. Essa pessoa pode
aparecer em Contrato, pela venda, e em outra coluna, pelo atendimento novo.

A função testa nesta ordem e para no primeiro caso que servir:

| # | Situação | Coluna |
|---|---|---|
| 1 | Assinou contrato e não começou de novo | fora |
| 2 | Follow-up ativo, ou último follow-up encerrado sem interesse, e a pessoa não voltou depois dele | fora |
| 3 | Negociação viva antes do contrato, com ou sem processo, menos a de crédito recusado com visita nova | Crédito |
| 4 | Lead `SEM_POSSIBILIDADE` | fora |
| 5 | Visita agendada; ou visita realizada, sem negociação depois dela; inclusive a visita nova de quem teve o crédito recusado | Visita |
| 6 | Envio dentro do prazo do aceite | Corretor |
| 7 | Tem responsável (`cliente.corretor_id` ou `lead.responsavel_id`) | Corretor |
| 8 | O resto: sem responsável, inclusive com envio recusado ou expirado | Triagem |

- **Voltou depois do follow-up:** a régua `RETOMADO` (negociação ou processo novos), ou uma visita, um envio ou um
  vínculo de lead feitos depois do follow-up (depois do encerramento, se ele já acabou).
- **Follow-up encerrado como `RETOMOU`, ainda sem processo novo:** Crédito, com "Retomou, falta nova análise". Essa
  pessoa já saiu da tela de Follow-ups, então precisa aparecer aqui.
- **Crédito recusado com visita nova:** com a negociação ainda viva, o último processo é `CREDITO_NAO_APROVADO` e a visita
  foi criada depois da recusa (o encerramento do processo). Agendada ou realizada, Visita; desmarcada ou não
  comparecida, Corretor, com "Remarcar a visita". Vale mesmo com o lead `SEM_POSSIBILIDADE`. A visita criada antes da
  recusa não conta. Quando abre um processo novo, volta para Crédito. Entre a visita e o follow-up encerrado como
  `RETOMOU`, vale o que veio por último: o `RETOMOU` registrado depois da visita leva a Crédito, com "Retomou, falta nova
  análise"; a visita criada depois dele decide.
- **Visita desmarcada ou não comparecida:** cai em Corretor, com "Remarcar a visita". Vale a visita mais recente.
- **Negociação cancelada por outro motivo:** cai em Corretor, com "Negociação cancelada". Se houve visita realizada,
  vale o que aconteceu por último: o cancelamento ou o início da visita, e não o dia em que ela foi marcada.
- **Várias visitas:** a agendada vence; sem agendada, a mais recente. Entre as agendadas, primeiro a que já passou e está
  sem resultado, que é a ação pendente; depois, a mais próxima. Se a pessoa voltou depois do contrato, do follow-up ou
  da recusa do crédito, as visitas marcadas depois disso vêm antes. O follow-up encerrado como `RETOMOU` não entra nessa
  escolha.

## Prazo

"Dias" são períodos de 24 h, como nas regras de hoje. Vermelho é **mais** que o prazo.

| Coluna e situação | Conta desde | Prazo |
|---|---|---|
| Triagem | a chegada do lead ou a última volta à fila (envio sem aceite, retorno pela Duda), a mais recente | 1 dia, fixo |
| Corretor, esperando aceite | não conta | nunca fica vermelho |
| Corretor, sem contato (`NOVO` ou `CONTATO_PENDENTE`, sem visita nem negociação) | o mais recente entre `lead.updated_at` e o aceite; sem envio aceito, entre `lead.updated_at` e o vínculo ao cliente | `leadSemContatoDias` (2) |
| Corretor, já em contato (os outros) | o último registro da equipe sobre a pessoa | `clienteSemContatoDias` (7) |
| Visita agendada | o fim da visita, quando passou sem resultado | 2 dias, fixo |
| Visita realizada | o último registro da equipe sobre a pessoa | `clienteSemContatoDias` (7) |
| Crédito | o último movimento do processo; sem processo, da negociação; na retomada, o fim do follow-up | `processoParadoDias` (10) |
| Contrato | não conta | nunca |

Os prazos que já existem vêm de Regras operacionais, lidos na hora. "Último registro" e "último movimento" seguem as
réguas de `Candidatos` (`clientesSemContato`, `processosParados`), com uma diferença: **olhar não conta**. Abrir o lead,
abrir ou baixar um documento gera evento na auditoria, e sem essa exceção a gerente apagaria o vermelho só de investigar.
As rotinas de aviso de hoje ficam como estão. Evento do sistema não conta. O processo `CONFORME`,
que falta assinar, também conta os 10 dias, embora a rotina de hoje não o sinalize.

**Transferir a carteira não zera o prazo.** A pessoa continua esperando, então o corretor novo pode receber cartões já
vermelhos.

Quem já teve visita ou negociação está em contato, mesmo que o estado do lead não tenha andado: marcar visita não mexe no
lead. Sem isso, quem faltou ontem apareceria como "Sem contato há 20 dias".

O aceite entra na conta do "sem contato" porque aceitar o lead de quem tem cliente não mexe em `lead.updated_at`: sem
isso, o lead que esperou três dias na Triagem chegaria ao corretor já vermelho. O vínculo entra pelo mesmo motivo: o lead
da captura ligado hoje a um cliente que já tem corretor chega a ele sem envio.

## O cartão

Nome, uma linha de situação, de onde veio e as iniciais do corretor (na espera do aceite, as de quem recebeu o envio).
A situação vencida fica em vermelho, com a borda esquerda vermelha; o atraso também está escrito, então a cor não é o
único sinal.

| Situação | Texto |
|---|---|
| Triagem | "Chegou há 12 min"; vencido, "Espera há 2 dias"; envio sem aceite, "Bruno recusou" ou "Bruno não respondeu" |
| Esperando aceite | "Espera o aceite, 3 min" |
| Corretor sem contato | "Falar com a pessoa"; vencido, "Sem contato há 3 dias" |
| Corretor em contato | "Combinar a visita", "Remarcar a visita" ou "Negociação cancelada"; vencido, "Sem novidade há 8 dias" |
| Visita agendada | "Sexta, 18/12, às 10h"; passada, "Falta o resultado da visita"; vencida, "Sem retorno há 2 dias" |
| Visita realizada | "Visitou, falta negociar"; vencido, "Sem novidade há 8 dias" |
| Crédito | "Faltam 2 documentos", ou a etapa em palavras ("Em análise na Caixa", "Conforme, falta assinar"); vencido, a etapa e "parado há 12 dias". Não conforme e crédito não aprovado vêm antes dos documentos, como na ficha do cliente |
| Contrato | "Assinou em 14/12" |

A API devolve o **motivo** (um código) e os dados dele (data, quantidade, nome); o site escreve a frase, como nas outras
telas do Hub. "Faltam N documentos" usa a mesma regra de `documentacaoQueFalta`, mas calculada em lote, e não com uma
consulta por pessoa.

**De onde veio:** o anúncio, se houver; senão a campanha; senão o canal. A Duda grava `id · título`: mostra só o
título. Anúncio que é só número não diz nada à gerente: usa a campanha ou o canal. Sem nada, "Origem não informada".

## Totais, filtro e ordem

- **Número grande da coluna:** quem está nela agora, contando o "mais N".
- **Total do mês:** Triagem, leads que chegaram; Corretor, leads aceitos; Visita, visitas com data no mês, fora as
  canceladas; Crédito, processos abertos; Contrato, só "assinados no mês". Mês civil de Fortaleza (`Mes`).
- **O mês** muda os totais, "Contratos no mês" e a coluna Contrato. As outras colunas mostram sempre o agora.
- **Contratos no mês:** o mesmo número da coluna Contrato (sem filtro, o mesmo de Desempenho). A meta é a soma de Desempenho, ou a do corretor filtrado. Com
  filtro de origem a meta some, porque não existe meta por origem.
- **Parados além do prazo:** a soma dos vermelhos de todas as colunas, com o filtro aplicado.
- **Filtro de origem:** o canal (`OrigemDoLead` ou sem origem), como na Lista. Não filtra por anúncio.
- **Filtro de corretor:** o responsável; na espera do aceite, quem recebeu; em Contrato, o vendedor. Vale para tudo.
- **Ordem:** do mais recente para o mais antigo (ordem do Gabriel em 28/12, que tirou "vencidos primeiro" e "quem espera
  há mais tempo"): Triagem, Corretor e Crédito, pela entrada na etapa; Contrato, o mais recente. Visita segue pela data
  mais próxima. O vencido continua em vermelho e no total de parados.

## API

`GET /hub/gerente/esteira`, só `GERENTE` (o corretor, e a gerente no modo corretor, recebem 403).

- Entrada: `mes`, `corretor`, `origem` e, por coluna, quantos cartões trazer (3 de início). Mês no futuro ou malformado
  é 400.
- Saída: o resumo, a lista de corretores para o filtro e, por coluna, `agora`, `noMes`, `parados` e os primeiros
  cartões.
- "mais N" pede mais 20 daquela coluna **na mesma leitura**. Uma leitura só mantém número e cartões de acordo, e a
  releitura automática não fecha o que a gerente abriu.
- A função da etapa fica em `packages/api/src/hub/objects/`, sem banco e com o relógio como argumento. A consulta fica
  em `hub/repositories/`, com as réguas que já existem em vez de cópias.
- Nenhum CPF, telefone ou renda sai nesta leitura.

## Site

- A Lista passa a morar em `/dwhub/leads/lista`. Todo link que hoje leva a gerente à fila (`rotaDosLeads`, avisos) aponta
  para lá, e `/dwhub/leads` com os filtros da A02 na URL redireciona. A origem da esteira usa outro nome na URL (`canal`),
  porque `origem` já é filtro da Lista. Para o corretor nada muda.
- Mês, filtro e colunas abertas ficam na URL, como nas outras listas. Trocar o mês ou o filtro fecha as colunas abertas.
- Relê sozinha a cada 30 s, a régua das outras filas do Hub.
- Estados: esqueleto ao carregar; erro com "Tentar de novo"; coluna vazia com "Ninguém aqui agora"; filtro sem ninguém
  com "Limpar filtros".
- Em tela estreita, as colunas rolam de lado até a 130.2 chegar.
- Componentes do Hub que já existem; só a coluna e o cartão são novos.

## Desenho e régua

Antes do código da tela, ela entra no `design/dw-hub.pen` com os componentes do Hub: a esteira cheia e a vazia. A entrega
fecha com `bun fidelity` saindo com 0. O app Pen e o `pen login` são necessários nessa hora.

## Convivência com as PRs abertas

- **#439 (distribuição):** envio com `enviado_por` nulo funciona como qualquer outro. Esta task não depende dela.
- **#441 (gerente avança etapas):** as etapas forçadas caem nas mesmas regras, porque a função lê o estado final.
- As duas mexem na A02 e em `DrizzleLeiturasDoGerente.ts`. A leitura nova fica em arquivo próprio para reduzir conflito.

## Testes

- A função: um teste por linha das tabelas de etapa e de prazo, com o limite exato (no prazo não é vermelho; um
  milissegundo depois, é).
- A leitura, com banco: agendar uma visita leva de Corretor a Visita; `agora` bate com a soma dos cartões abertos;
  "Parados" bate com os vermelhos; contratos batem com Desempenho; corretor recebe 403.
- O site: textos por motivo, nome do anúncio, "mais N", redirecionamento da Lista e os estados.

## Fica com quem constrói

Nomes de arquivos e tipos, formato da consulta, códigos dos motivos, medidas da coluna e do cartão dentro da escala do
Hub.
