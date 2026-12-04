# Duda, entrega 5: o lead na fila e o aviso ao Gabriel — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem a Duda qualifica vira lead na fila do Gerente, e o Gabriel recebe um e-mail quando a conversa passa para uma pessoa.

**Architecture:** um usecase `EntregarLead`, aninhado na transação do `Responder` (`ctx.tx`), cria o lead pelo
`LeadRepository.capturar` e leva a conversa a `ENTREGUE`. O `Responder` o chama quando a IA usou `entregar_lead`, e também
na passagem para a equipe de quem já deu nome e WhatsApp. O e-mail ao Gabriel sai depois do commit, por um serviço que nunca
lança, como o `AvisoDaPreAprovacao`.

**Tech Stack:** Bun, Drizzle, zod, tsyringe-neo, `EmailProvider` (Resend).

**Spec:** `docs/superpowers/specs/2026-11-28-atendimento-instagram-design.md` ("O lead no Hub", "Ferramentas da IA",
"Teto de custo", D-6, D-12, D-14, D-15, D-18).

**Entra depois da #413.** Sem migration.

## Global Constraints

- Lead nasce `NOVO`, sem cliente, com `origem = INSTAGRAM`, `anuncio = "<ad_id> · <título>"` (cortado em 120, o
  `varchar` do `lead.anuncio`), `campanha` vazia (D-7) e a `observacao` = `Qualificacao.resumo()` (≤ 500, com "Renda acima
  do MCMV" pela D-18 e a restrição no nome pela D-14).
- Mesmo WhatsApp já na fila = o mesmo lead (`LeadRepository.capturar`). O lead que já existia não perde nada: a
  `observacao` só é preenchida se estiver vazia (`UPDATE … WHERE observacao IS NULL`).
- Nenhum dado pessoal na auditoria nem no log. O e-mail ao Gabriel leva o nome e o motivo, porque é para ele agir.

## Revisão da Vigia (04/12)

1. **Lead `SEM_POSSIBILIDADE` com o mesmo WhatsApp:** o `capturar` devolve qualquer lead sem cliente com o telefone,
   inclusive o que já saiu da fila. Espera a decisão do Gabriel: o lead volta à fila, ou a conversa passa para a equipe com
   o motivo no e-mail. Teste quando vier: lead da página de captura em `SEM_POSSIBILIDADE` e a Duda entregando a mesma pessoa.
2. **Ordem das travas:** o `EntregarLead` trava a conversa e depois o lead (o `insert`, o `completarObservacao` e o
   `KEY SHARE` da FK em `conversa.lead_id`). O `VincularLeadAoCliente` trava o lead e depois a conversa, no `fundir`. Não
   fecha ciclo: a conversa em `QUALIFICANDO` não tem lead, e o `fundir` só toca conversa que aponta para o lead dele.
   O risco é o lead achado pelo telefone ser fundido e apagado no meio da rodada, e a FK falhar (23503): a transação da
   rodada inteira cairia, sem resposta à pessoa. Por isso o `capturar` lê o lead que já existia com `FOR KEY SHARE`
   (o `fundir` espera a rodada para apagar) e, se ele sumiu enquanto a leitura esperava, insere de novo: a pessoa vira um
   lead novo na fila, e a rodada segue. Teste de corrida: uma transação de fora trava e apaga o lead, a rodada espera, e
   termina com um lead novo, sem 23503. Vale também para a página de captura, que usa o mesmo `capturar`.
4. **Vai o e-mail direto (D-15), sem migration.** Para não perder o aviso num reinício, ao subir a API reenvia para toda
   conversa que a Duda passou para a equipe nas últimas 24 h, com a chave `atendimento/<conversaId>/<comPessoaDesde>`: o
   Resend guarda a chave 24 h e não entrega de novo. Para saber quais, o evento `responder` da passagem guarda o
   `comPessoaDesde` (uma hora, sem dado pessoal); o reenvio só vale se a conversa ainda está nessa passagem. O corpo é o
   mesmo nas duas vezes, sem a hora do envio; e se o Resend responder 409 (a mesma chave com outro corpo, porque o @ do
   Instagram veio numa vez e não na outra), conta como já enviado. O motivo vai por categoria (a pessoa pediu alguém, a IA
   falhou, a Duda não respondeu, teto de 40 respostas), porque o texto livre da IA não pode ir à auditoria.
   Teste: o e-mail que falhou sai no reenvio, e o que já saiu não sai de novo.

Itens 3 e 5, como a Vigia disse: a chave de idempotência é a do item 4, e a pessoa que já é cliente ganha um lead novo na
fila, como na página de captura hoje (de propósito).

## Review Focus

1. A IA chama `entregar_lead` e a gravação falha no meio: o lead não pode existir sem a conversa em `ENTREGUE`, nem o
   contrário (mesma transação). Teste em T1.
2. O mesmo WhatsApp de um lead que já está na fila (veio da página de captura): não duplica e não apaga a observação.
3. O e-mail que falha não desfaz nada nem trava a fila: vai ao log.
4. Duas passagens para a equipe na mesma conversa (D-26 deixa o texto fixo voltar em 24 h): um e-mail por passagem, não
   por mensagem.

---

### Task 1: `EntregarLead`

**Files:** `atendimento/usecases/EntregarLead.ts` (+ teste); `LeadRepository.completarObservacao(id, texto, tx)` (Mock e
Drizzle); ação `entregar_lead` em `acoes.ts` e o título no site.

- Entrada `{ conversaId }`, só com `ctx.tx` (sem ele, `ENTREGA_FORA_DA_RODADA`: o lead e a conversa andam juntos).
  Trava a conversa, exige `QUALIFICANDO` e a qualificação completa, `Lead.capturar`, `leads.capturar`, completa a
  observação do lead que já existia, `conversa.entregue(lead.id)`, salva, audita `{ novo }`.
- Testes: lead novo com origem, anúncio e resumo; WhatsApp já na fila devolve o mesmo lead, com a observação dele mantida ou
  completada; renda acima do teto vai no resumo; incompleta e fora de `QUALIFICANDO` recusam; sem `ctx.tx` recusa.

### Task 2: o `Responder` entrega

- `entregar_lead` deixa de ser só a intenção: a ferramenta segue validando na cópia, e a gravação chama o `EntregarLead`
  na mesma transação, depois dos efeitos. A situação do prompt já trata `ENTREGUE`.
- Na passagem para a equipe (`chamar_pessoa` e o texto fixo: falha da IA, resposta vazia, teto), com nome e WhatsApp
  anotados e sem lead, o lead nasce antes do `chamouPessoa` (spec: "lead criado se já tiver WhatsApp"). A conversa fica em
  `COM_PESSOA` com o `leadId`.
- Testes: a rodada que entrega deixa a conversa em `ENTREGUE` com o lead, e a conversa volta a falar em `ENTREGUE`;
  `chamar_pessoa` com WhatsApp cria o lead, sem WhatsApp não.

### Task 3: o e-mail ao Gabriel (D-15)

**Files:** `atendimento/AvisoAoResponsavel.ts` (+ teste).

- Sai depois do commit de toda rodada que passou a conversa para a equipe, e nunca lança.
- Para: `ATENDIMENTO_AVISO_PARA`. Sem a variável, não envia e avisa no log uma vez.
- Assunto "Duda chamou você no Instagram". Corpo: o motivo (o da ferramenta, ou "a IA falhou", "a Duda não respondeu",
  "passou de 40 respostas em 24 h"), o nome que a pessoa deu e o nome e o @ do Instagram, se tem lead (com o link dele no
  Hub) ou se falta o WhatsApp, e o link da caixa do Direct (`https://www.instagram.com/direct/inbox/`).
- O nome e o @ vêm de `InstagramMessenger.perfil(igsid)`: `GET graph.instagram.com/v27.0/<IGSID>?fields=name,username`
  (Farol, 04/12: as permissões que já temos bastam, e o consentimento nasce da mensagem da pessoa). Só `name` e `username`,
  pedidos na hora do e-mail e não guardados. Se a chamada falha (a pessoa bloqueou a DW, por exemplo), o e-mail sai sem eles.
- Idempotência e reenvio ao subir: ver o item 4 da revisão.
- Testes: sai com cada motivo; sem variável não sai; falha do provedor vai ao log e a rodada segue; a rodada que não passa
  para a equipe não manda nada.

## Em aberto

- ~~O link da conversa no Direct~~: resolvido pelo Farol (04/12). Nenhuma página oficial documenta link de conversa; vai o da
  caixa do Direct, com o nome e o @ no e-mail.
- **Quem tem WhatsApp e não disse o nome:** o lead exige nome. Proposta: o lead nasce com "Sem nome (Instagram)", porque
  o corretor chama pelo WhatsApp de qualquer jeito.
- **O endereço do Gabriel** vem da variável `ATENDIMENTO_AVISO_PARA`, que precisa entrar no Render antes de ligar a Duda.
