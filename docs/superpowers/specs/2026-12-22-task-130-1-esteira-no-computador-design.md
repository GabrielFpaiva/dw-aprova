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

**Quem entra:** todo lead, e também o cliente antigo sem lead que tenha visita, negociação viva ou contrato no mês
(aparece sem origem). Sem isso, "Contratos no mês" não bateria com Desempenho.

A função testa nesta ordem e para no primeiro caso que servir:

| # | Situação | Coluna |
|---|---|---|
| 1 | Contrato assinado no mês escolhido, negociação não cancelada, com vendedor (a régua de Desempenho) | Contrato |
| 2 | Follow-up ativo e não retomado (`RETOMADO`), ou último follow-up encerrado sem interesse e não retomado | fora |
| 3 | Negociação viva cujo último processo é `CREDITO_NAO_APROVADO` | fora |
| 4 | Negociação viva antes do contrato, com ou sem processo | Crédito |
| 5 | Contrato assinado em outro mês, sem negociação nova | fora |
| 6 | Lead `SEM_POSSIBILIDADE` | fora |
| 7 | Visita agendada; ou visita realizada, sem negociação depois dela | Visita |
| 8 | Envio dentro do prazo do aceite | Corretor |
| 9 | Tem responsável (`cliente.corretor_id` ou `lead.responsavel_id`) | Corretor |
| 10 | O resto: sem responsável, inclusive com envio recusado ou expirado | Triagem |

- **Visita desmarcada ou não comparecida:** cai em Corretor, com "Remarcar a visita". Vale a visita mais recente.
- **Negociação cancelada por outro motivo:** cai em Corretor, com "Negociação cancelada".
- **Várias visitas:** a agendada vence; sem agendada, a mais recente.
- **Contrato de quem comprou duas vezes no mês:** um cartão por contrato, como Desempenho conta. É a única exceção a "um
  cartão por pessoa".

## Prazo

"Dias" são períodos de 24 h, como nas regras de hoje. Vermelho é **mais** que o prazo.

| Coluna e situação | Conta desde | Prazo |
|---|---|---|
| Triagem | a chegada do lead ou a última volta à fila (envio sem aceite, retorno pela Duda, saída do corretor), a mais recente | 1 dia, fixo |
| Corretor, esperando aceite | não conta | nunca fica vermelho |
| Corretor, sem contato (`NOVO`, `CONTATO_PENDENTE`) | `lead.updated_at` ou o aceite, o mais recente | `leadSemContatoDias` (2) |
| Corretor, já em contato | o último registro da equipe sobre a pessoa | `clienteSemContatoDias` (7) |
| Visita agendada | o fim da visita, quando passou sem resultado | 2 dias, fixo |
| Visita realizada | o último registro da equipe sobre a pessoa | `clienteSemContatoDias` (7) |
| Crédito | o último movimento do processo; sem processo, da negociação | `processoParadoDias` (10) |
| Contrato | não conta | nunca |

Os prazos que já existem vêm de Regras operacionais, lidos na hora. "Último registro" e "último movimento" seguem as
réguas de `Candidatos` (`clientesSemContato`, `processosParados`): evento do sistema não conta. O processo `CONFORME`,
que falta assinar, também conta os 10 dias, embora a rotina de hoje não o sinalize.

O aceite entra na conta do "sem contato" porque aceitar o lead de quem tem cliente não mexe em `lead.updated_at`: sem
isso, o lead que esperou três dias na Triagem chegaria ao corretor já vermelho.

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
| Crédito | "Faltam 2 documentos", ou a etapa em palavras ("Em análise na Caixa", "Conforme, falta assinar"); vencido, a etapa e "parado há 12 dias" |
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
- **Contratos no mês:** o mesmo número da coluna Contrato. A meta é a soma de Desempenho, ou a do corretor filtrado. Com
  filtro de origem a meta some, porque não existe meta por origem.
- **Parados além do prazo:** a soma dos vermelhos de todas as colunas, com o filtro aplicado.
- **Filtro de corretor:** o responsável; na espera do aceite, quem recebeu; em Contrato, o vendedor. Vale para tudo.
- **Ordem:** vencidos primeiro, do maior atraso para o menor. Depois: Triagem e Corretor, quem espera há mais tempo;
  Visita, a data mais próxima; Crédito, o mais parado; Contrato, o mais recente.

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
  para lá, e `/dwhub/leads` com os filtros da A02 na URL redireciona. Para o corretor nada muda.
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
