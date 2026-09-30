# Task 58 · API · O Serasa sai do fluxo

Da supertask da reunião de 29/09 (noite), frente B, decisão 2 ("Serasa desligado, não apagado"),
item 1 da ata (`2026-09-29-supertask-reuniao-gerente-design.md`). **Sem migration** (a 0046 é de outra
PR aberta). API e Hub.

## Como é hoje

Na `main` em `d8164e8c`, cinco caminhos chamam o `ConsultarCredito`:

- **"Novo lead" (B01).** `lead/usecases/CadastrarLeadPeloHub.ts:42` exige `consentimento: true`, e
  `:144` roda a análise automática da #158 (`lead/objects/analisarCredito.ts`) depois do commit: com o
  bureau, o lead entra na jornada em `CPF_INFORMADO` e o resultado libera ou bloqueia.
- **"Tentar de novo" (B02).** `lead/usecases/TentarCreditoDoLead.ts:81`, rota `POST /leads/:id/credito`
  (`lead/handlers/internal.ts:56`); no site, o link da linha (`corretor/Leads.tsx:193`) e a "Consulta
  de crédito pendente" na coluna motivo.
- **Passo de crédito do app.** `jornada/usecases/AvaliarCreditoDaJornada.ts:78` (`POST
  /jornada/credito`): consulta e aplica. Sem bureau, devolve a jornada parada em `CPF_INFORMADO`
  (tela `ANALISANDO`) para sempre.
- **Cadastro manual (A14/B14).** `cliente/usecases/CadastrarCliente.ts:119` recusa sem consentimento
  com o bureau ligado, `:137` consulta e `:150` aplica. O site exige a caixa "Confirmo que a pessoa
  autorizou a consulta do CPF" (`dono/NovoCliente.tsx:50`) e diz "consultando o crédito" (`:255`).
- **Reconsulta.** `rotina/usecases/ReconsultarCreditoPendente.ts:110`, rota
  `POST /rotinas/reconsulta-de-credito` (`rotina/handlers/internal.ts:15`), chamada a cada 30 min pelo
  job `dw-reconsulta-de-credito` da migration `0030`.

O resultado entra na jornada pelo `AplicarResultadoDeCredito` (`jornada/usecases/…:103`): `BLOQUEADO`
leva a `BLOQUEADO_CORRETOR` e abre o lead (`:105`).

As travas e as leituras que espelham o crédito:

- `negociacao/objects/exigirCreditoLiberado.ts:16`: jornada em `CPF_INFORMADO` ou `BLOQUEADO_CORRETOR`,
  ou lead vivo, recusa a negociação (`CREDITO_NAO_LIBERADO`).
- `credito_pendente` da B16 (`hub/repositories/DrizzleLeiturasDoHub.ts:327`) e da B07
  (`DrizzleLeiturasDoCorretor.ts:672`, motivo "Crédito não liberado" em `:734`); no site, "O crédito
  do cliente ainda não foi liberado" (`dono/conectadas/ClienteConectada.tsx:189`).
- B02: `creditoPendente` e "Crédito reprovado na consulta" (`DrizzleLeiturasDoCorretor.ts:310`, `:386`);
  a liberação da jornada em `CPF_INFORMADO` só com a consulta esgotada (`LiberarContinuacao.ts:91`), e o
  "Abrir lead" idem (`AbrirLead.ts:93`).

**Produção** nunca teve o bureau configurado: o `SerasaConsultaCreditoProvider` segue
`configurado = false` (`shared/registry.ts`). Lá, o "Novo lead" e o cadastro já não consultavam, e
`consulta_serasa` deve estar vazia. Mesmo assim, a trava lia `CPF_INFORMADO` como crédito pendente.

## O que muda

1. **Nenhum fluxo chama o `ConsultarCredito`.** O módulo `credito`, a tabela `consulta_serasa`, o
   provider e o `AplicarResultadoDeCredito` ficam no código, sem chamador (comentário "sem chamador
   desde a task 58"). As regras de notificação do crédito seguem compilando e não disparam.
2. **"Novo lead".** Sem análise e sem jornada. O `consentimento` fica opcional no schema e é ignorado
   (o site de antes o manda); a saída `credito` fica no contrato, sempre `null`. Sai do evento de
   auditoria (o campo fica opcional no catálogo, para ler os eventos antigos). Sai `analisarCredito`.
3. **"Tentar de novo".** Saem o `TentarCreditoDoLead`, a rota `/leads/:id/credito` (vira 404), os
   códigos `CONSULTA_NAO_PENDENTE`/`BUREAU_NAO_CONFIGURADO` do lead e o link e a mensagem do site.
4. **Passo de crédito do app (Claude).** O `POST /jornada/credito` fica, com o mesmo contrato, e tira a
   jornada de `CPF_INFORMADO` direto para `PODE_CONTINUAR` (`liberadaSemConsulta()`), sem ir ao bureau,
   mesmo configurado. A passagem e o evento dela (`liberar_jornada_sem_consulta`, com `de` e `para`)
   são de um usecase à parte, `LiberarJornadaSemConsulta`, que trava a jornada; o `AvaliarCreditoDaJornada`
   fica `somente-leitura`. A chamada repetida não grava nada: a rota é pública com o token do app, e o
   evento é append-only (review da #177). A trilha só diz "Jornada liberada no app" quando `de` é
   `CPF_INFORMADO` e `para` é outro. A jornada `BLOQUEADO_CORRETOR` de antes não se libera por aqui:
   continua saindo pelo lead (`LiberarContinuacao`), com motivo e autor. O `LiberarContinuacao` passa
   a travar a jornada (lead → jornada; o app trava só a jornada), porque o app virou outro escritor dela.
   Escolhido no lugar de a jornada nascer em `PODE_CONTINUAR` porque não muda `IniciarJornada` nem a
   máquina, e o app que já chama a rota segue igual. Os métodos `serasaLiberou`/`serasaBloqueou` ficam.
5. **Cadastro manual.** Sempre o caminho "sem bureau": cliente `HUB` sem jornada, sem consulta e sem
   lead, `resultado: null` e `leadId: null` (os dois ficam no contrato). Sai `CONSENTIMENTO_OBRIGATORIO`;
   o `consentimento` fica opcional e ignorado. No site, sai a caixa da consulta do CPF (a validação e
   o corpo) e os textos de "consultando o crédito" e "consentimento" do formulário e da espera.
6. **Reconsulta.** A rotina responde tudo zerado sem ir ao bureau nem ler a fila; a rota fica, e o job
   continua respondido com 200. **O job sai à mão** (ou na próxima migration, que não é esta):
   `select cron.unschedule('dw-reconsulta-de-credito');`
7. **As travas e as leituras (Claude).** A jornada em `CPF_INFORMADO` deixa de travar: sai do
   `exigirCreditoLiberado`, do `credito_pendente` da B16 e da B07, e do `creditoPendente` da B02 (o campo
   sai da resposta da B02; `motivoDoBloqueio` fica, sempre `null`). O `LiberarContinuacao` libera a
   jornada em `CPF_INFORMADO` sem conferir a consulta, e o `AbrirLead` abre lead para o cliente do Hub
   nessa jornada, esgotada ou não. **Ficam** a trava do lead vivo e a da jornada `BLOQUEADO_CORRETOR`
   (que sempre tem lead): o lead é o acompanhamento comercial, e a liberação com motivo é decisão do
   corretor, não do bureau. O código `CREDITO_NAO_LIBERADO` e o campo `creditoPendente` da B16 ficam
   com o nome, pelo contrato com o site; os textos passam a falar do lead: "Lead não liberado" na B07 e
   "O lead do cliente ainda não foi liberado. A negociação abre depois da liberação, em Meus leads." na
   B16 e nas recusas da B10 e da B07. O `JORNADA_NAO_BLOQUEADA` do "Abrir lead" (cliente do app que já
   seguiu) diz "Este cliente já seguiu no app e não precisa de lead." (review da #177).

### Dados que já existem em produção

Nada fica travado para sempre, sem migration de dados; tudo se resolve na leitura e na trava:

| Como está | O que acontece |
|---|---|
| Jornada em `CPF_INFORMADO`, sem lead | Negocia; o app segue pelo `POST /jornada/credito` |
| Jornada em `CPF_INFORMADO`, com lead vivo | A B02 oferece "Liberar"; a liberação leva a jornada a `PODE_CONTINUAR` |
| Jornada `BLOQUEADO_CORRETOR` (lead vivo) | Como antes: "Liberar" na B02, sem o motivo do bureau |
| Cliente do Hub sem jornada, com lead vivo | Como antes: "Liberar" na B02 |
| `consulta_serasa` com `FALHOU` pendente | Fica lá; a rotina não a lê mais |

### Ordem do deploy

O site e a API sobem separados, e qualquer um pode chegar primeiro:

- **Site novo, API antiga.** O `POST /leads/cadastro` antigo exige `consentimento: true`: o site novo
  ainda o manda, só por isso (sai numa task seguinte, com a API nova no ar). Na janela, a API antiga
  grava o `consentimento` no evento, e não consulta (o bureau não está configurado em produção). O
  `POST /clientes` antigo só exigia o consentimento com o bureau ligado: o site novo não o manda.
- **API nova, site antigo.** O `consentimento` do site antigo é aceito e ignorado; `credito`,
  `resultado` e `leadId` vêm `null`, que o site antigo lê como "sem bureau"; o `creditoPendente`
  ausente da B02 é falso para ele; o "Tentar de novo" antigo já não aparecia sem bureau.

## Fora

- **A migration do job.** Não entra (a 0046 é de outra PR). Sai à mão com o
  `cron.unschedule` acima, ou na próxima migration.
- **O pen.** A B14 (`dKog9`, `k4ziWm`, `i18btP`) ainda desenha a caixa da consulta do CPF e o
  "Consulta o crédito" da espera; B14.4 (`nWxbY`), B14.6 (`L4JZLu`) e B15 (`TpWaq`) desenham o desfecho
  da consulta, que a tela ligada não mostra mais (ela abre o cliente, `resultado: null`). Os três
  ficam como histórias até a task 36; a régua (`bun fidelity`) não roda neste ambiente.
- **A caixa (`CampoDeConfirmacao`)** fica no código, sem uso, como o módulo `credito`.
- **O sentido do lead** (porta de entrada de todo cliente, fila do Gerente) e a trava do lead vivo:
  task 60. A análise de crédito como etapa do processo: task 65.

## Pronto quando

- `AvaliarCreditoDaJornada.test.ts`: `CPF_INFORMADO` → `PODE_CONTINUAR` com o bureau configurado (e
  bloqueando), sem consulta nem lead; `BLOQUEADO_CORRETOR` fica.
- `CadastrarLeadPeloHub.test.ts`, `CadastrarCliente.test.ts` e `Lead.http.test.ts`: sem consulta, sem
  jornada, com e sem `consentimento`; `POST /leads/:id/credito` responde 404.
- `ReconsultarCreditoPendente.test.ts` e `rotina/handlers/rotas.test.ts`: zerado, sem bureau, 200.
- `IniciarNegociacao`, `AbrirNegociacaoDireta`, `NovaNegociacao`, `DetalheDoCliente`, `LeadsDoCorretor`,
  `LiberarContinuacao` e `AbrirLead`: a jornada em `CPF_INFORMADO` não trava e se libera; o lead vivo
  e a jornada bloqueada seguem travando.
- No site: `cadastroDeLead`, `cadastroDeCliente`, `NovoCliente`, `negociacaoDoCliente`, `novaNegociacao`
  e `e2e/novo-lead.spec.ts` sem a caixa, sem o "Tentar de novo" e sem texto de consulta de crédito.
