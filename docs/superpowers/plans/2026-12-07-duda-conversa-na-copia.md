# A conversa da Duda na cópia dos dados (D-33)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o `dados.pdf` da cópia do titular traz a conversa com a Duda, e a `/privacidade` diz isso.

**Architecture:** a conversa é mais uma seção de `DadosDoTitular`: uma consulta a mais na transação `repeatable read` de
`DrizzleLeiturasDaCopia`, e uma seção a mais em `PdfLibMontadorDaCopia`. A régua de "conversa do titular" é a do
`ConversaRepository.apagarDoTitular`: o lead da conversa. O painel da cópia na A16 avisa da conversa do mesmo WhatsApp que
ninguém ligou ao titular, com a contagem que a eliminação já usa.

**Tech Stack:** Bun, Drizzle/Postgres, pdf-lib, Next.

**Spec:** `docs/superpowers/specs/2026-11-28-atendimento-instagram-design.md` (D-33, D-9, D-32, D-36)

## Global Constraints

- Branch nova a partir da `main`, só **depois que a #421 entrar** (`git fetch` e conferir).
- Sem migration e sem dependência nova. Não mexer no `GraphInstagramMessenger` (a Meta mudou o login; a Farol pesquisa).
- A página só afirma o que o código faz, muda de versão e de data, e o Gabriel lê o trecho antes do merge (D-36).
- Nada de outro titular na cópia. Nunca o `mid` da Meta, o `eco_mid` nem o id do lead.
- Teste antes do código, pelo `t.sh` no schema `duda_2`. Commits em inglês, sem atribuição.

## Review Focus

1. Mensagem com emoji: hoje cada emoji vira `?` no PDF, e "tenho 👍" viraria "tenho ?", que parece pergunta. (Task 2)
2. Conversa do mesmo WhatsApp que ninguém ligou ao titular: fica fora da cópia, e quem atende precisa saber. (Task 3)
3. Lead que virou cliente, pedido feito ainda como lead: a cópia é lida pelo cliente e tem de trazer a conversa. (Task 1)
4. A ordem das mensagens: pela hora, que o PDF imprime, e, no empate (as partes do bot no mesmo milissegundo), pela ordem gravada. O eco que chega atrasado sai pela hora dele. (Task 1)
5. Conversa longa (5 mil mensagens): o PDF sai, sem estourar o tempo. (Task 2)

---

### Task 1: ler a conversa do titular

**Files:**
- Modify: `packages/api/src/titular/repositories/LeiturasDaCopia.ts`, `DrizzleLeiturasDaCopia.ts`
- Modify: `packages/api/src/titular/usecases/montarCopia.ts` (`secoesComDado`)
- Test: `LeiturasDaCopia.test.ts`, `GerarCopiaDosDados.test.ts`

**Interfaces — Produces:**

```ts
// em DadosDoTitular, depois de `lead`
conversas: {
	canal: string
	/** O número da conta no Instagram (IGSID), ou o telefone no WhatsApp. */
	contato: string
	estado: string
	desde: Date
	anuncio: string | null // id e título, como no lead: "123 · Reserva do Vale"
	nome: string | null
	telefone: string | null
	rendaCentavos: number | null
	carteiraAssinada: boolean | null
	fgts: boolean | null
	restricaoNoNome: boolean | null
	interesse: string | null
	mensagens: { autor: string; texto: string; em: Date }[]
}[]
```

- [ ] **Testes** em `LeiturasDaCopia.test.ts`. O `titularCompleto(marca)` ganha uma conversa com a marca no texto, no contato e
  no interesse, e o teste do vazamento passa a cobri-la sem mudança. Casos novos:
  - do cliente: traz os campos e as mensagens de PESSOA, BOT e EQUIPE; duas conversas saem na ordem em que começaram;
  - do lead sem cliente: a conversa dele, e não a de outro lead nem a que não tem lead, mesmo com o mesmo telefone;
  - pedido do lead que já ganhou cliente: a conversa vem;
  - mensagens com o mesmo `em` saem na ordem gravada, e a atrasada sai pela hora dela;
  - `false` em `fgts` continua `false`, e não `null`;
  - `JSON.stringify(dados)` não contém o `idExterno` nem o `ecoMid` semeados.
- [ ] Rodar e ver falhar por falta de `conversas`.
- [ ] **Implementar** um método privado `conversasDo(leitor, doTitular)` usado por `ler` (`l.cliente_id = …`) e `lerDoLead`
  (`l.id = …`): uma consulta às conversas (`order by v.created_at, v.id`) e uma às mensagens (`order by m.em, m.ordem`), agrupadas por
  conversa com um `Map`. `filter` por conversa seria quadrático.
- [ ] `secoesComDado` conta `conversas`. Conta também `followUps`, que o PDF mostra e a lista esqueceu. Teste em
  `GerarCopiaDosDados.test.ts`: titular com conversa tem uma seção a mais.
- [ ] Rodar os dois arquivos, ver passar. Commit: `feat: the data copy reads the conversations with Duda`.

### Task 2: a seção no PDF

**Files:**
- Modify: `packages/api/src/titular/objects/PdfLibMontadorDaCopia.ts`
- Test: `PdfLibMontadorDaCopia.test.ts`

**Consumes:** `DadosDoTitular['conversas']` da Task 1.

- [ ] **Testes:**
  - `SECOES` ganha `'Conversas com a Duda'` depois de `'Acompanhamento comercial'`; vazia, diz "Nada registrado.";
  - a conversa cheia mostra `Instagram`, `Número da conta no Instagram: …`, `Renda da família: R$ 4.800,00`,
    `Carteira assinada: Sim`, `FGTS: Não`, `Restrição no nome: Não`, `O que procura: …`, `Anúncio: …`;
  - cada mensagem é `<data e hora> · <quem>: <texto>`, com quem = `Você`, `Duda (assistente automática)` ou `Equipe da DW`;
  - todo `AutorMensagem`, `Canal` e `EstadoConversa` tem rótulo (laço sobre o enum, como o da etapa do processo);
  - `'tenho 👍🏽'` sai `'tenho [emoji]'`; uma família com ZWJ, uma bandeira e `1️⃣` viram um `[emoji]` cada; `a` + til combinante
    sai `ã`; letra de outro alfabeto continua `?`. O caso de hoje, `'quer varanda ?'`, passa a `'quer varanda [emoji]'`;
  - 5 mil mensagens de 200 letras: o PDF abre, e a última mensagem está nele;
  - a nota do fim contém `[emoji]` e diz que o registro interno de cada resposta automática fica fora.
- [ ] Ver falhar.
- [ ] **Implementar.** Estados: `QUALIFICANDO` "Em atendimento pela Duda", `ENTREGUE` "Passada a um corretor", `BARRADA`
  "Encerrada pela Duda sem passar a um corretor", `COM_PESSOA` "Com a equipe", `ENCERRADA` "Encerrada, sem interesse".
  O emoji se resolve em `Folha.desenhavel`, que serve a todas as seções: `normalize('NFC')`, `Intl.Segmenter` por grafema, e o
  grafema que a fonte não desenha vira `[emoji]` se casa com `/\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u`;
  senão, `?` por caractere, como hoje.
- [ ] **Rótulos que ficam falsos para quem veio pela Duda:** `CAPTURA` diz "Pela página de contato do site", e o lead da Duda
  também cai ali. Viram neutros: `'Primeiro contato, sem CPF (nome e WhatsApp)'`, `'Nome deixado no primeiro contato'` e
  `'WhatsApp deixado no primeiro contato'`. Ajustar o teste da task 75.
- [ ] Gerar um PDF de exemplo no scratchpad, com dado inventado, e **olhar** as páginas.
- [ ] Commit: `feat: the data copy PDF shows the conversations with Duda`.

### Task 3: o painel da cópia na A16

**Files:**
- Modify: `packages/api/src/hub/repositories/DrizzleLeiturasDoTitular.ts`, `LeiturasDoHub.ts` (comentário)
- Modify: `packages/site/components/hub/gerente/ColunaDoPedido.tsx`, `conectadas/PedidoDoTitularConectada.tsx`
- Test: `packages/api/src/hub/usecases/PedidosDoTitular.test.ts`, teste da `CopiaDosDados` ao lado do componente

**Interfaces — Produces:** `CopiaDosDados` ganha `conversasSoltas?: number`.

- [ ] **Testes da API:** `conversasDaDuda` vem contado em `ELIMINACAO` e `COPIA`, e `null` em `CORRECAO` e `COMPARTILHAMENTO`.
- [ ] **Testes do site:**
  - `SECOES` cita "conversas com a Duda" e "follow-up mensal";
  - com 1 solta: "1 conversa com o mesmo WhatsApp não está ligada a este titular e não entra na cópia. Confira se é dele antes
    de responder."; com 3, no plural; com 0 ou sem o campo, nada;
  - o diálogo de resposta de um pedido `COPIA` **não** recebe `conversas`: ele diria que a resposta apaga a conversa.
- [ ] Ver falhar, implementar, ver passar.
- [ ] Commit: `feat: the copy panel warns about conversations left out`.

### Task 4: a página, a spec e a lista de revisão

**Files:**
- Modify: `packages/site/components/privacidade/Privacidade.tsx`, `packages/site/lib/privacidade.test.ts`
- Modify: a spec (D-33 feita, com o que entra e o que fica fora), `.claude/skills/revisar-pr/SKILL.md` se houver achado novo

- [ ] **Teste:** troca o "ainda não entram na cópia" por: a página diz que a cópia traz a conversa ligada ao cadastro, as
  mensagens que ainda estão guardadas e o prazo do arquivo, lido de `GUARDA_DA_COPIA_DIAS` no arquivo do enum, como o teste já
  faz com `PRAZO_EM_DIAS`.
- [ ] **Texto proposto** (versão `2026-12.3`, com a data do dia em que for escrito), no lugar do último parágrafo de "Seus direitos":

  > A cópia traz o cadastro que a equipe usa, com o resumo do que você contou, e a conversa ligada a ele: as mensagens que ainda
  > estão guardadas, o que a Duda anotou, o anúncio e o número da sua conta no Instagram. No arquivo, os emojis aparecem como
  > [emoji].
  >
  > O arquivo da cópia fica no sistema da DW por 7 dias. Depois disso, uma rotina diária o apaga, mesmo que a conversa já tenha
  > sido apagada antes.

- [ ] Commit: `feat: the privacy page says the conversation is in the data copy`.

### Task 5: fechar

- [ ] API inteira, site como no CI, `tsc` e lint. Provas do vermelho por `cp`: régua do titular trocada pelo telefone, `order by
  em`, conversa fora do `lerDoLead`, emoji de volta a `?`, `conversas` passado ao diálogo da `COPIA`.
- [ ] `/revisar-pr`, PR com o trecho da página para o Gabriel, Vigia, e `maestri ask "DW Aprova 2"`.

## O que fica fora

- **Cópia de quem conversou e não tem cadastro.** O Hub só registra pedido de cliente ou lead. A página já diz que esses a equipe
  responde por onde a pessoa pediu.
- **Os eventos de auditoria da conversa.** São um por mensagem e só têm códigos internos. O texto e a situação já estão na seção.
- **O emoji desenhado.** Pediria uma fonte e uma dependência novas.
- **Apagar a cópia viva quando a conversa é eliminada.** Quem pede a cópia e depois a exclusão perderia o arquivo antes de baixar.
  Ela sai em 7 dias, e a página passa a dizer isso.
