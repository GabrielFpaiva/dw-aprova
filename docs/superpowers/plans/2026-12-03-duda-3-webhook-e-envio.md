# Duda 3 · Webhook e envio — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** a mensagem do Direct chega por `POST /webhooks/instagram`, com a assinatura conferida, e é gravada uma vez só. O eco
da equipe cala o bot, e o anúncio de origem fica na conversa. O envio pela Send API sai em partes de até 1000 bytes. Com
`ATENDIMENTO_LIGADO=false`, tudo é gravado e nada é respondido. Sem IA.

**Architecture:** uma rota Hono própria, montada pelo `createApp` antes dos middlewares e fora do `Router`, que lê o corpo
cru, confere o HMAC e passa cada evento ao usecase `ReceberMensagem`. O envio é o usecase `EnviarMensagem`, que a entrega 4
chama, sobre a porta `InstagramMessenger`, com `GraphInstagramMessenger` no `real` e `MockInstagramMessenger` no resto.

**Tech Stack:** Hono, `node:crypto` (`createHmac`, `timingSafeEqual`), zod, Drizzle, `bun test`.

**Spec:** `docs/superpowers/specs/2026-11-28-atendimento-instagram-design.md` (entrega 3) e a nota "Duda Meta", parte 2.

## Global Constraints

- Empilhada na #411; a PR entra depois dela. Nenhuma migration nova: as colunas da 0082 bastam.
- Testes de dentro de `packages/api`, no schema `duda_2`.
- `biome-ignore lint/style/useImportType` em todo import de token de DI nos usecases.
- Variáveis: `INSTAGRAM_APP_SECRET`, `INSTAGRAM_VERIFY_TOKEN`, `INSTAGRAM_TOKEN`, `ATENDIMENTO_LIGADO`. Sem elas, a API sobe igual
  (o Render ainda não as tem): o POST responde 503, o GET responde 403, e o envio falha só na hora de enviar.
- Graph API `v27.0` (nota "Duda Meta"), em constante.
- Nada do conteúdo da mensagem em log nem em evento de auditoria: nem texto, nem IGSID, nem URL de anexo.

## Review Focus

- Assinatura de tamanho errado, ausente ou sem o `sha256=`: 401, sem exceção do `timingSafeEqual`, e nada gravado.
- O eco da própria mensagem do bot não pode virar `EQUIPE`, senão a primeira resposta cala o bot. Ele pode chegar antes de o
  envio gravar o `message_id`, e o `message_id` da Send API pode não ser o `mid` do eco (Farol, 03/12: nenhum dos dois está
  confirmado, e o `app_id` no eco também não).
- Um lote com um evento que falha: responde 500, a Meta reenvia o lote, e o que já foi gravado não duplica (pelo `mid`).
- Texto com acento e emoji perto de 1000 bytes: nenhuma parte passa de 1000 bytes, nenhum caractere é cortado ao meio, e as
  partes juntas dão o texto original.
- Foto mandada no Direct (pode ser documento pessoal): grava "[foto]" e nunca a URL.

---

### Task 1: partes da mensagem (`objects/partesDaMensagem.ts`)

**Produces:** `LIMITE_DA_MENSAGEM_EM_BYTES = 1000`; `partesDaMensagem(texto: string, limite = 1000): string[]`. Corta no espaço
(quebra de linha antes de espaço); a palavra maior que o limite é cortada por ponto de código; as partes saem aparadas e sem
nenhuma vazia.

- [ ] Testes: 1000 "a" dá uma parte; 1001 "a" dá duas; 600 "é" (1200 bytes) dá duas, cada uma com até 1000 bytes; 400 "😀"
  (1600 bytes) não corta emoji; um texto de palavras com 2500 bytes corta só em espaço, e as partes juntas por espaço dão o
  original normalizado; texto em branco dá `[]`.

### Task 2: evento do webhook e assinatura (`objects/eventosDoWebhook.ts`, `objects/assinaturaDaMeta.ts`)

O `timestamp` de `messaging[]` vem em milissegundos (13 dígitos no exemplo da nota), e o teste usa o payload da nota.

**Produces:**
- `assinaturaValida(corpo: Uint8Array, cabecalho: string | undefined, segredo: string): boolean`: HMAC-SHA256 do corpo com
  o segredo; compara com `timingSafeEqual` só depois de conferir o prefixo `sha256=` e o tamanho.
- `interface EventoDoInstagram { contato: string; mid: string; texto: string; em: Date; eco: boolean; anuncio: { id: string;
  titulo: string | null } | null }`.
- `eventosDoWebhook(corpo: unknown): EventoDoInstagram[]`, com zod. `object` diferente de `instagram` dá `[]`. Lê cada
  `entry[].messaging[]` sozinho: sem `message` (leitura, reação) ou sem `mid` é ignorado. No eco (`is_echo`), o contato é o
  `recipient.id`; fora dele, o `sender.id`. `em` vem do `timestamp` (ms). Os anexos viram texto ("[foto]", "[áudio]",
  "[vídeo]", "[anexo]"), sem a URL. Sem texto e sem anexo, é ignorado. O `anuncio` vem só de `message.referral` com
  `source = "ADS"` e `ad_id` (`ads_context_data.ad_title` é o título). O `messaging[].referral` do link ig.me fica de fora.

- [ ] Testes: o exemplo da nota (corrigido para JSON válido); um eco; foto sem texto; referral de anúncio × referral de link;
  um lote com dois `entry`, um deles sem `message`; assinatura certa, errada, sem prefixo, com outro tamanho e ausente.

### Task 3: `ReceberMensagem` e o que muda no domínio

**Files:** `usecases/ReceberMensagem.ts` e `.test.ts`; `Conversa.veioDoAnuncio(id, titulo)` (grava só se a conversa ainda
não tem anúncio; o `save` passa a atualizar o anúncio); no `MensagemRepository`, no mock e no Drizzle,
`doBotEntre(conversaId, texto, de: Date, ate: Date, tx?): Promise<boolean>`, `confirmarEnvio(id, mid, tx?)` (só onde `id_externo` é
nulo), `apagar(ids: string[], tx?)` e `ultimaDaPessoa(conversaId, tx?): Promise<Date | null>`; `atendimento/ligado.ts` com `atendimentoLigado(): boolean` (`ATENDIMENTO_LIGADO === 'true'`); ação
`receber_mensagem` em `acoes.ts` (`{ autor, nova, estado }`) e o título dela em `packages/site/lib/hub/leituraDaAuditoria.ts`.

**Produces:** `ReceberMensagem` (`publico`, `registra`), com entrada = `EventoDoInstagram` e saída `{ conversaId: string;
responder: boolean }`. Uma transação por evento:
1. Abre a conversa se ela não existe (`abrirSeAusente`) e a lê travada (`findByContatoForUpdate`).
2. **Pessoa:** `registrar` a mensagem `PESSOA`. Se já existia, para (nada muda). Senão: `veioDoAnuncio`,
   `pessoaEscreveu(em)`, `save`.
3. **Eco:** se o `mid` já está gravado, para. Se há mensagem `BOT` com o mesmo texto e `em` entre `eco.em − 5 min` e `eco.em + 1 min`
   (contado sempre pelo `em` do eco, a hora da Meta, nunca por `Date.now()`: a Meta reentrega o lote horas depois de um 500, e
   a janela fechada dos dois lados impede o eco atrasado da equipe de casar com uma mensagem do bot gravada depois dele), é o
   eco do bot: não grava nada nem muda o estado. Isso vale com ou sem
   o `message_id` gravado e com textos repetidos (o bot pode repetir "Me passa seu WhatsApp?"). Senão, `registrar` como
   `EQUIPE`, `equipeEscreveu(em)` e `save`. O limite: a equipe que manda, em 5 minutos, o mesmo texto do bot não cala o
   bot. É raro, e o dano é o bot seguir falando.
4. Audita sempre (`nova: false` no repetido, como o `capturar_lead`). A entidade `conversa` fica fora das categorias
   da trilha (`CATEGORIAS_DA_TRILHA`): aparece só em "Todas" na A12, porque a conversa não tem tela no Hub (não-meta da
   spec). Se a A12 encher, a decisão volta.
5. `responder = nova && autor PESSOA && conversa.botFala && atendimentoLigado()`. A entrega 4 liga a fila aqui.

- [ ] Testes (integração, `duda_2`): a primeira mensagem abre a conversa com o anúncio; a mesma mensagem de novo dá `nova:
  false` e uma linha só; o eco desconhecido põe a conversa em `COM_PESSOA` com autor `EQUIPE`; o eco com o texto de uma
  mensagem `BOT` de 1 minuto atrás (pendente ou com outro `message_id`) não grava e não cala o bot; o mesmo texto 6 minutos
  depois vira `EQUIPE`; o mesmo payload de eco reentregue horas depois (o relógio adiantado) continua sendo do bot; o eco da
  equipe cujo `em` é 2 minutos anterior a uma mensagem do bot com o mesmo texto vira `EQUIPE`; a pessoa que escreve 24 h depois do eco volta ao bot (D-20);
  `responder` é falso com a chave desligada e verdadeiro com ela ligada; o referral numa conversa que já tem anúncio não o
  troca.

### Task 4: envio (`InstagramMessenger` e `EnviarMensagem`)

**Files:** `repositories/InstagramMessenger.ts` (porta: `send(recipientId: string, text: string): Promise<string>`, que
devolve o `message_id`), `GraphInstagramMessenger.ts`, `MockInstagramMessenger.ts` (guarda o que enviou e devolve um `mid`
inventado; pode ser posto para falhar); `usecases/EnviarMensagem.ts` e `.test.ts`; `registry.ts`; ação `enviar_mensagem`
(`{ partes }`) em `acoes.ts` e no site.

**Produces:**
- `GraphInstagramMessenger.send`: `POST https://graph.instagram.com/v27.0/me/messages` com `Authorization: Bearer
  INSTAGRAM_TOKEN`, corpo `{ recipient: { id }, message: { text } }`, prazo de 10 s (`AbortSignal.timeout`). Recusa texto acima
  de 1000 bytes antes da rede. Erro vira `BaseError('FALHA_NO_ENVIO', { status })`, sem token e sem texto.
- `EnviarMensagem` (`publico`, `registra`), entrada `{ conversaId, texto }`, saída `{ enviadas: number }`. `publico` só
  porque quem chama é o processo da API, sem sessão. Ele manda DM como a DW, então **nunca entra em rota**: não há
  `handlers` para ele, e um teste confere que nenhum arquivo de `handlers/` o importa.
  1. Recusa com `ATENDIMENTO_DESLIGADO` se a chave está desligada.
  2. Numa transação: lê a conversa travada, recusa `BOT_CALADO` se `!botFala` e `FORA_DA_JANELA` se a última mensagem da pessoa
     tem mais de 24 h. Grava cada parte como `BOT` sem `mid`, audita e faz o commit.
  3. Fora da transação, envia parte a parte e `confirmarEnvio` com o `message_id` devolvido. Se uma falha, para, apaga as
     partes seguintes (nunca saíram, e a IA leria o que a pessoa não recebeu) e lança `FALHA_NO_ENVIO`. A que falhou fica:
     com o prazo estourado, ela pode ter saído.
- `shortcut:` a janela de 7 dias de quem vem do anúncio não entra; o bot responde em segundos, e a de 24 h basta até a
  entrega 4 ter algo que espere mais.

- [ ] Testes: com a chave desligada não grava nem envia; em `COM_PESSOA` recusa; fora da janela recusa; um texto de 2500 bytes
  sai em 3 partes, na ordem, cada uma com o `mid` do mock; a falha na segunda parte deixa a primeira confirmada, a segunda
  sem `mid` e a terceira apagada, sem envio; nenhum arquivo de `handlers/` importa `EnviarMensagem`; o `Graph*` com `fetch` falso manda URL, cabeçalho e corpo certos e recusa texto de 1001 bytes sem chamar o `fetch`.

### Task 5: a rota (`handlers/external.ts`)

**Files:** `atendimento/handlers/external.ts` e `webhook.http.test.ts`; `shared/http/App.ts` (opção `rotasCruas?: ((app:
Hono<HonoEnv>) => void)[]`, montadas antes do CORS e da autenticação); `src/index.ts`.

**Produces:** `webhookDoInstagram(app)`:
- `GET /webhooks/instagram`: com `hub.mode=subscribe` e `hub.verify_token` igual a `INSTAGRAM_VERIFY_TOKEN` (comparação em tempo
  constante), 200 com o `hub.challenge` em texto puro; senão 403.
- `POST /webhooks/instagram`: sem `INSTAGRAM_APP_SECRET`, 503. `bodyLimit` de 1 MB (`hono/body-limit`), 413 acima: a rota é
  anônima e lê o corpo na memória antes do HMAC. Lê `arrayBuffer()` e confere a assinatura antes de qualquer
  parse: errada é 401, sem gravar nada. JSON inválido com a assinatura certa é 400. Executa `ReceberMensagem` evento a
  evento. Tudo certo: 200 `EVENT_RECEIVED`. Um evento que lança: 500, e a Meta reenvia.
- Log da falha só com o código e `erroParaOLog`, sem o corpo.

- [ ] Testes HTTP (app de verdade, registry `integration`, `duda_2`): handshake certo e errado; POST assinado grava e responde
  200; assinatura errada dá 401 e nenhuma linha em `mensagem`; corpo acima de 1 MB dá 413; o mesmo corpo duas vezes dá uma linha só; sem segredo dá 503.

## Fora desta PR

IA, fila, debounce, retomada ao subir e teto de custo (entrega 4); `EntregarLead` e o e-mail (entrega 5); a assinatura da
conta em `subscribed_apps` e as variáveis no Render (entrega 7).
