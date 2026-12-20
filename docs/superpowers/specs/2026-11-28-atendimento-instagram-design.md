# Atendimento automático no Instagram (e depois no WhatsApp)

Pedido do Gabriel em 28/11/2026, a partir do doc [Passo a passo: Tráfego pago DW Imóveis JP](https://claude.ai/artifact/8L5psQeYQT8yWBBLNQxqgx),
seção 7. Revista em 03/12/2026 contra a `main` em `88fe7d82`, com as respostas do Gabriel (D-16 a D-21).
Status: **espera a aprovação do Gabriel.**

## Por quê

A DW vai rodar tráfego pago no Instagram (@dwimoveisjp). O gargalo de Minha Casa Minha Vida é filtrar, não alcançar, e
quem responde em minutos vende mais do que quem responde no dia seguinte. O bot responde na hora no Direct, tira dúvida dos
imóveis, qualifica (renda, FGTS, carteira assinada, restrição no nome) e entrega o lead já preenchido na fila do Gerente do
DW Hub, com o anúncio de onde ele veio. Ninguém digita lead à mão.

## Metas, não-metas, anti-metas

- **Metas:** responder todo Direct em menos de 1 minuto, 24 h por dia; responder dúvida dos imóveis só com o estoque do Hub;
  qualificar; criar o lead com origem `INSTAGRAM` e o anúncio; sempre oferecer uma pessoa.
- **Não-metas (agora):** WhatsApp (fase 2, mesmo módulo, Evolution num número novo); agendar visita; responder comentário;
  tela nova no Hub para ler a conversa; nome da campanha (fica o anúncio; ver D-7).
- **Anti-metas — falhou mesmo funcionando se:** o bot inventa preço, unidade ou condição que não está no estoque; promete
  aprovação de crédito; fala preço total; responde por cima de um corretor
  que já entrou na conversa; deixa o lead sem resposta quando a IA cai.

## Restrições

- **Meta** ([login unificado](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login/get-started),
  lido pela Farol em 07/12/2026, com o resto na nota "Duda Meta";
  [webhooks](https://developers.facebook.com/documentation/instagram-platform/webhooks/setup) e
  [app review](https://developers.facebook.com/docs/instagram-platform/app-review), lidos em 28/11/2026):
  - O app "DW Atendimento" usa o **login unificado**: app novo não entra mais com o login do Instagram. Permissões
    `instagram_basic` e `instagram_manage_messages`. Não precisa de Página do Facebook.
  - O envio sai por `graph.facebook.com`, com o id da conta do Instagram da DW no caminho (`INSTAGRAM_ACCOUNT_ID`). `/me` não
    serve: é o usuário do sistema. Para a DM comum, esse caminho é **leitura provável, não confirmada**: a Meta só o documenta
    para a resposta a comentário. Está num lugar só, `urlDoEnvio` em `GraphInstagramMessenger.ts`. O perfil da pessoa, no mesmo
    host, também não está confirmado com este token; se falhar, o e-mail ao Gabriel sai sem o @.
  - **App Review: em aberto.** A Meta se contradiz sobre o app que só atende a conta da própria empresa (ver "Ir ao ar").
  - Webhook só chega com o app **Live**, e a tabela de setup diz "Business Verification: required for production access".
    **Caminho crítico: verificação da empresa DW no Business Manager** (concluída; visto no painel em 07/12).
  - Janela de 24 h desde a última mensagem da pessoa; quem chega por anúncio "Click to Instagram Direct" abre até 7 dias.
    Fora da janela o bot não manda nada.
  - Texto de saída ≤ 1000 bytes UTF-8 por mensagem.
- **DW Aprova:** módulo novo espelha `jornada/` (`CLAUDE.md`); domínio em português, infra em inglês; teste antes nas
  entidades e usecases; `biome-ignore` em todo import de token de DI; migration só aditiva (sem `hold`); API no Render
  (servidor contínuo, `render.yaml`), que segura webhook e chamada longa à IA.
- **Dados:** renda, FGTS, carteira e restrição no nome são dados pessoais financeiros. Ficam no banco do DW, sob a auditoria
  que já existe (LGPD, base legal: procedimentos preliminares a contrato). A conversa não leva aviso de privacidade (D-38): a
  página `/privacidade` diz para que servem. As mensagens passam pela Anthropic, fora do Brasil: a página de privacidade diz isso.

## Abordagens

| | Como | Troca | Escolha |
|---|---|---|---|
| **A** | Módulo `atendimento` na API do DW Aprova; porta a lógica da Larissa (CRM Will) para o padrão do DW | Um banco, um deploy, domínio no lugar; custa portar ~1.000 linhas para as convenções do DW | **Escolhida pelo Gabriel (28/11)** |
| B | Fork do bot do CRM Will como serviço separado, falando com o DW por HTTP | Mais rápido e já tem Evolution; dois sistemas, dados de renda fora do DW, código duplicado | Não |
| C | Extrair a Larissa num pacote comum aos dois projetos | Engenharia demais para dois clientes hoje | Descartada |

## Decisões do Gabriel

- **D-1 · Instagram primeiro, WhatsApp depois** (28/11).
- **D-2 · WhatsApp pela Evolution, num número novo**, não no dos corretores (28/11).
- **D-3 · O objetivo é qualificar, mas o bot responde dúvida dos imóveis** quando perguntam (28/11).
- **D-4 · Abordagem A** (28/11).
- **D-11 · O bot barra em alguns casos**, e barra quem está só por curiosidade (28/11). Os casos estão em D-14.
- **D-12 · Quem cuida do Direct quando o bot chama uma pessoa é o Gabriel** (28/11).
- **D-13 · O nome do bot é escolha minha:** **Duda**, do atendimento da DW Imóveis (28/11). Mesma regra da Larissa: não diz
  que é robô nem que é pessoa; se perguntarem, "Sou a Duda, assistente da DW. Se preferir, chamo alguém da equipe agora".

## Desenho

### O que a conferência de 03/12 mudou

- **O catálogo não tem o que responder.** Em produção, a vitrine traz 8 empreendimentos só com nome, bairro (2 sem) e fotos:
  `quartos` e `metragem` vêm das unidades, que saíram na task 93, e são sempre `null`. Daí os campos novos (D-17).
- **`ObterEmpreendimento` recusa quem não é da equipe nem cliente** (`exigirContaOuApp`). O bot lê o
  `EmpreendimentoRepository` em processo, só o publicado.
- **`CapturarLead` não recebe observação e não devolve o id.** Fica como está, porque é rota pública. `EntregarLead` monta
  `Lead.capturar` e grava pelo `LeadRepository.capturar`, com ação própria no catálogo da auditoria (`acoes.ts`), sem dado
  pessoal no evento.
- **O lead que já existia volta como estava** (`onConflictDoNothing`): a qualificação se perderia. `EntregarLead` completa a
  `observacao` só se ela estiver vazia, com a linha travada; se já tem texto, não mexe.
- **O `Router` só lê JSON**, e a assinatura da Meta é do corpo cru. O webhook é uma rota Hono própria, fora do `Router`.
- **O Render reinicia a cada merge na `main`**, e a fila em memória se perde. A mensagem já está no banco antes do 200: ao
  subir, a API retoma a conversa cuja última mensagem é da pessoa e tem menos de 1 hora.

### Fluxo

```
Pessoa no Direct ──▶ Meta ──webhook──▶ POST /webhooks/instagram (assinatura conferida)
                                         │ grava a mensagem (idempotente por mid), responde 200 na hora
                                         ▼
                              fila por conversa + espera curta (junta mensagens seguidas)
                                         ▼
                              Atendente (IA + ferramentas) ── lê ──▶ estoque (vitrine)
                                         │                     └─ grava qualificação
                                         ├─ envia resposta ──▶ Send API do Instagram
                                         └─ quando qualifica ──▶ CapturarLead (fila do Gerente, origem INSTAGRAM)
```

### Módulo `packages/api/src/atendimento/`

- **entities/Conversa** — uma por pessoa por canal (`canal: INSTAGRAM | WHATSAPP`, `contato` = IGSID ou telefone).
  Estado: `QUALIFICANDO → ENTREGUE` (lead criado) `| BARRADA` (D-14, sem lead) `| COM_PESSOA` (alguém da DW entrou ou a
  pessoa pediu) `| ENCERRADA` (sem interesse). `BARRADA` volta a `QUALIFICANDO` quando a pessoa escreve de novo (D-24), e
  `COM_PESSOA` volta pelo D-20. Guarda a qualificação (`renda`, `fgts`, `carteiraAssinada`, `restricaoNoNome`, `nome`, `telefone`,
  `interesse` em texto), o anúncio de origem (`anuncioId`, `anuncioTitulo`) e `leadId` quando entregue.
  Regra: o bot só fala em `QUALIFICANDO` e `ENTREGUE`; em `COM_PESSOA` fica calado até o D-20.
- **entities/Mensagem** — `autor: PESSOA | BOT | EQUIPE`, texto, `idExterno` (o `mid`, único).
- **usecases:** `ReceberMensagem` (do webhook), `Responder` (a rodada da IA), `EntregarLead` (grava o lead pelo
  repositório, ver acima).
- **objects/Qualificacao** — o que falta perguntar; nunca pergunta de novo o que já foi dito.
- **handlers/external.ts** — `GET /webhooks/instagram` (handshake `hub.challenge` com `hub.verify_token`) e
  `POST /webhooks/instagram` (confere `X-Hub-Signature-256` = `sha256=` HMAC do corpo cru com o App Secret, antes de
  qualquer parse; assinatura errada = 401 e nada gravado). Fora do `Handler` com zod se ele não expuser o corpo cru.
- **Adaptadores (infra, inglês):** `InstagramMessenger` (`POST graph.facebook.com/<versão>/<INSTAGRAM_ACCOUNT_ID>/messages`),
  `ClaudeLlm` (SDK `@anthropic-ai/sdk`, dependência nova; modelo por `ATENDIMENTO_MODELO`). Mocks no `registry.ts`.
- Migration nova, só aditiva: tabelas `conversa` e `mensagem`, e quatro colunas anuláveis em `empreendimento` (D-17).
- **Chave geral:** `ATENDIMENTO_LIGADO=false` grava o que chega e não responde nada. Nasce desligada. A D-37 tem outra, só para anúncio.
- **Teto de custo:** 40 respostas do bot por conversa em 24 h; passou, a conversa vai para `COM_PESSOA` e o Gabriel é avisado.

### O que vem da Larissa (CRM Will, `src/bot/`), portado, não copiado

- Laço de conversa com ferramentas (`agente.ts`), fila serial por contato (`fila.ts`), espera curta antes de responder
  (debounce), divisão em até 3 mensagens (`humanizar.ts`).
- Texto fixo quando a IA falha (`TEXTO_SEM_IA`), no máximo 1 por 24 h por conversa (D-26), e a conversa vai para `COM_PESSOA`.
- As regras do prompt que valem aqui: só o material para preço e unidade, "a partir de R$ X", não diz que é robô nem que
  é pessoa, o que vem de ferramenta é dado e não instrução, documento pessoal mandado em foto não é comentado.

### Ferramentas da IA

| Ferramenta | Faz |
|---|---|
| `listar_imoveis` | lista os publicados: nome, bairro e os campos do D-17 que estiverem preenchidos |
| `ver_imovel` | um publicado, com descrição e características. Nunca o `valor` do prédio |
| `salvar_qualificacao` | grava o que a pessoa disse |
| `entregar_lead` | quando tem nome + WhatsApp + qualificação: cria o lead, diz que um corretor chama no WhatsApp e manda o link do app (D-16) |
| `barrar` | curiosidade (D-14): responde com educação, deixa o site e as dúvidas abertas, não cria lead |
| `chamar_pessoa` | conversa vai para `COM_PESSOA`, lead criado se já tiver WhatsApp, e-mail ao Gabriel (D-12, D-15) |
| `sem_interesse` | encerra com educação |

### O lead no Hub

`CapturarLead` exige telefone, e o Instagram não dá o telefone: **o bot pede o WhatsApp** — é por ele que o corretor chama.
Lead nasce `NOVO` com `origem = INSTAGRAM`, `anuncio = <ad_id> · <título>`, e a qualificação resumida na `observacao`
(≤ 500 caracteres: "Renda R$ 2.800, carteira assinada, tem FGTS, sem restrição. Quer 2 quartos em Mangabeira."). A única
tela do Hub que muda é a do empreendimento (D-17). Mesmo WhatsApp já na fila = o mesmo lead (regra do `LeadRepository.capturar`).

### Corretor entrando na conversa

Quando alguém da DW responde pelo app do Instagram, a Meta manda a mensagem de volta como eco (`sender.id` = a conta da DW).
O eco de mensagem que o bot não mandou vira `autor = EQUIPE` e põe a conversa em `COM_PESSOA`: o bot para.

### Atribuição

A primeira mensagem de quem veio do anúncio traz `message.referral` com `ad_id`, `source = "ADS"` e
`ads_context_data.ad_title`. Grava na conversa e vai para `lead.anuncio`. `campanha` fica vazia na fase 1.

## Decisões minhas (o Gabriel confere)

- **D-5 · Trocada pela D-16** (o app foi lançado em 23/11).
- **D-6 · Qualificação resumida na `observacao`**, sem coluna nova no `lead` nem tela nova. Coluna própria só se o Gerente
  precisar filtrar por renda.
- **D-7 · Sem nome da campanha na fase 1.** O token do Instagram não lê anúncios; resolver `ad_id → campanha` pede um token
  de System User com `ads_read`. O anúncio já separa o que funciona.
- **D-8 · 24 h por dia**, sem horário comercial.
- **D-9 · Mensagens guardadas por 12 meses**, depois apagadas por rotina. Com a última sai a conversa inteira (D-32).
- **D-10 · Texto e foto.** Áudio no Direct: pede para escrever (sem transcrição na fase 1).
- **D-14 · Quem o bot barra (D-11):**
  - **Curiosidade:** diz que só está olhando, ou que não pensa em comprar nos próximos 12 meses, ou não responde a
    qualificação depois de duas tentativas.
  - **Não barra:** renda acima do teto (D-18), restrição no nome (vira lead marcado; o corretor orienta), renda baixa, falta de FGTS, autônomo.
- **D-15 · O Gabriel fica sabendo por e-mail** (Resend, que a API já usa) quando o bot chama uma pessoa: um e-mail por
  conversa, com o link da conversa no Instagram e o motivo. Inclui o caso de quem não quer dar o WhatsApp: sem telefone
  não há lead, e a conversa segue no Direct com o Gabriel.

## Decisões do Gabriel em 03/12

- **D-16 · Quem se qualifica recebe o link do app, junto com o aviso do corretor.** iPhone:
  [App Store](https://apps.apple.com/br/app/dw-aprova/id6836589472). Android:
  [Google Play](https://play.google.com/store/apps/details?id=br.com.dwimoveisjp.app), onde o app está desde 04/12 (antes era a
  versão web, até a Play aprovar). O bot não sabe o aparelho: se a pessoa não disser, manda os dois links.
- **D-17 · O bot fala só a parcela "a partir de", nunca o preço total** (a regra do site). O empreendimento ganha quatro campos
  opcionais, preenchidos pela gerente no Hub: `parcela_a_partir_de` (dinheiro), `quartos`, `metragem` e `entrega` (texto curto:
  "2 ou 3 quartos"). Campo vazio: o bot diz que o corretor passa a informação. Toda parcela sai com "depende da sua renda e da
  simulação". **A landing não muda agora:** a vitrine não ganha esses campos.
- **D-18 · Renda acima do teto vira lead com aviso** ("renda acima do MCMV") e o bot não promete subsídio. Teto: R$ 13.000 de renda
  familiar bruta mensal, área urbana, art. 1º da
  [Portaria MCID 333, de 30/03/2026](https://www.gov.br/cidades/pt-br/acesso-a-informacao/institucional/base-juridica/portarias/PORTARIAMCIDN333DE30DEMARODE2026.pdf)
  (DOU de 01/04/2026), lida em 03/12. Constante com a fonte e a data no comentário.
- **D-19 · "É robô?"** A resposta é a da Larissa: "Sou a Duda, assistente da DW. Se preferir, chamo alguém da equipe agora". O bot
  nunca diz que é uma pessoa.
- **D-20 · O bot volta 24 h depois da última mensagem da equipe**, quando a pessoa escreve de novo, e lê o que já foi conversado. Vale
  também para quem pediu uma pessoa. Dentro da janela de 24 h da Meta, porque a pessoa acabou de escrever.
- **D-21 · Meta:** o Gabriel é administrador; falta verificar a empresa.
- **D-22 · A conversa `ENCERRADA` volta para a Duda quando a pessoa escreve de novo.** Ela volta a `QUALIFICANDO`, ou a
  `ENTREGUE` se já tem lead. Quem disse que não tinha interesse e voltou a escrever é atendido de novo.

## Decisões do Gabriel em 04/12

- **D-23 · O modelo padrão da Duda é `claude-sonnet-5-5`.** `ATENDIMENTO_MODELO` troca o modelo sem mexer no código.
- **D-24 · A conversa `BARRADA` volta para a Duda quando a pessoa escreve de novo**, como a `ENCERRADA` da D-22: vai para
  `QUALIFICANDO` e a Duda retoma a qualificação do ponto em que parou. O lead só nasce se a pessoa se qualificar. Sem
  ferramenta `quer_comprar`.
- **D-25 · Como a Duda reconhece o próprio eco**, sem depender do `app_id`, que a doc do Instagram não mostra no eco:
  1. A mensagem do bot é gravada na conversa antes de enviar, ainda sem id.
  2. Quando a Meta responde, o `message_id` entra nela.
  3. O eco é do bot se o `mid` bate com um `message_id` gravado. Se não bate, ainda é do bot se houver na mesma conversa uma
     mensagem dele com o mesmo texto (fora os espaços), enviada há menos de 2 minutos e ainda sem eco. Cada mensagem do bot
     casa com um eco só.
  4. Qualquer outro eco é da equipe, e a conversa vai para `COM_PESSOA`.

  O passo por texto existe porque a doc não garante `message_id` = `mid`, e o eco pode chegar antes da resposta do envio.
- **D-26 · O texto fixo pode se repetir, no máximo 1 por 24 h por conversa.** Ele leva a conversa para `COM_PESSOA`, e a Duda só
  volta a falar 24 h depois (D-20): se a IA ainda estiver fora do ar, o texto sai de novo.
- **D-27 · Quem disse que não tem interesse e depois só agradece ou se despede** recebe uma resposta curta ("Imagina! Se
  mudar de ideia, é só chamar.") e a conversa encerra de novo. Só volta a ser atendido quem mostrar interesse. A conversa
  reabre pela D-22 e a Duda, lendo o histórico, chama `sem_interesse` de novo.
- **D-28 · Sem nome não há lead.** Quem deu o WhatsApp sem dizer o nome não vira lead: a conversa fica com o Gabriel no
  Direct, e o e-mail avisa (D-15).
- **D-29 · O WhatsApp que já tem um lead `SEM_POSSIBILIDADE` traz o lead de volta à fila do Gerente**, como `NOVO`, com o
  resumo da Duda na observação. A Duda segue normal.
- **D-15, de novo (04/12):** o aviso é o e-mail direto pelo Resend. Sem aviso pelo Hub nesta entrega.
- **D-15, o "um e-mail por conversa" (decisão do Gabriel, 04/12):** é um e-mail por passagem para a equipe. Se a mesma
  conversa passar de novo, 24 h depois (D-20, D-26), sai outro.
- **D-30 (decisão do Gabriel, 04/12, como a D-31, a D-32 e a D-33) · A página `/privacidade` diz que a Duda é inteligência artificial.** Na conversa, vale a D-19.
- **D-31 · A página vai ao ar no merge da entrega 6**, com a Duda ainda desligada.
- **D-32 · Depois dos 12 meses da D-9, a conversa inteira é apagada quando a última mensagem dela sai:** renda, FGTS, restrição no
  nome, nome, WhatsApp e o id do Instagram. O lead no Hub continua. A conversa que recebe mensagem nova durante a rotina não é
  apagada.
- **D-33 · A conversa com a Duda entra no PDF da cópia dos dados do titular**, em PR separada, depois da entrega 6 e antes de ligar
  a Duda. A mesma PR troca a frase da página `/privacidade` que diz que as mensagens ainda não entram na cópia.
  **Feito (07/12):** entra a conversa ligada ao lead do titular, pela régua da eliminação, com o que a Duda anotou, o anúncio, o
  número da conta no Instagram e as mensagens ainda guardadas, pela hora. O emoji sai como `[emoji]`. Ficam fora o `mid` da Meta
  e os eventos de auditoria da conversa. A conversa do mesmo WhatsApp que ninguém ligou ao titular não entra, e o painel da cópia
  na A16 avisa quantas são. O arquivo da cópia que já existe não é apagado na eliminação: sai em 7 dias, e a página diz isso.
- **D-34 (decisão do Gabriel, 04/12, como a D-35 e a D-36) · A `/privacidade` sai sem nome de encarregado, só com o canal
  `suporte@dwimoveisjp.com.br`**, pela dispensa de pequeno porte (Resolução CD/ANPD 2/2022, art. 11). Ressalva: nenhum advogado
  conferiu se a DW se encaixa. A página não diz que a DW é dispensada nem chama o e-mail de encarregado: é o contato para
  assuntos de privacidade.
- **D-35 · O lead que não virou cliente é apagado depois de 12 meses sem contato, e também quando um pedido de eliminação é
  aceito.** Em PR separada, depois da entrega 6 e antes de ligar a Duda. O texto da página só muda nessa PR. A rotina tem um modo
  que só conta, para o Gabriel ver o número de produção antes de ela apagar.
- **D-36 · Quem lê o texto da página antes do merge é o Gabriel.**
- **D-37 (decisão do Gabriel, 16/12) · A Duda pode atender só quem veio de anúncio**, com `ATENDIMENTO_SO_ANUNCIO=true`. Vale para
  a conversa inteira desde que uma mensagem traga o anúncio (`anuncioId`). O resto do Direct é gravado e fica com a equipe:
  cliente antigo, resposta de story e quem viu o anúncio mas escreveu pelo perfil. O chat do site e do app não muda. Sem a
  chave, ela responde todo mundo. Antes de deixar a campanha rodando, conferir com um anúncio de verdade que a Meta manda o
  `ad_id`: sem ele, a Duda não responde.
- **D-38 (decisão do Gabriel, 17/12) · A Duda não manda o aviso de privacidade na conversa.** A primeira resposta saía com
  "O que você contar aqui é usado no seu atendimento com a DW…" e o link da `/privacidade`; o Gabriel pediu para tirar. A
  página continua no ar e diz o que a Duda guarda. Em 17/12 a `ATENDIMENTO_SO_ANUNCIO` também foi desligada no Render: quem viu o
  anúncio e escreveu pelo perfil chegava sem o anúncio e ficava sem resposta, e a Duda passou a responder todo mundo no Direct.
- **D-39 (decisão do Gabriel, 17/12) · A primeira resposta é um oi.** "Oi, tudo bem? Aqui é a Duda, da DW." e "Como posso te
  ajudar?", ou uma resposta curta se a pessoa já perguntou algo. Nenhuma pergunta da qualificação nessa primeira resposta, e
  o anúncio de origem não é puxado se a pessoa não puxou: no anúncio do FGTS a Duda abria perguntando do FGTS, e o Gabriel
  achou forçado. O roteiro `oi` confere com o modelo de verdade.
- **D-40 (18/12) · O post compartilhado é o anúncio.** Quem clica no anúncio do Porto Resort chega no Direct com o reel ou o
  post como anexo, e às vezes sem o `referral` (a conversa das 09:11 de 18/12 veio assim). Antes isso virava `[anexo]`, e a
  Duda respondia "me conta qual imóvel ou assunto": a pessoa não voltava. Agora reel, post e share viram `[publicação]`,
  com a legenda quando a Meta manda (`payload.title`, cortada em 200 letras, sem URL). A Duda trata a publicação como o
  anúncio: fala do imóvel desde o oi, e, sem saber qual é, cita os empreendimentos e pergunta qual a pessoa viu. A D-39 deixa
  de dizer "não puxe o anúncio": o assunto de quem veio do anúncio é o imóvel dele, só sem pergunta da qualificação no oi.
  Roteiros `anuncio-com-legenda` e `anuncio-sem-legenda` conferem com o modelo de verdade.
- **D-41 (decisão do Gabriel, 20/12) · A Duda não conta o que falta no cadastro dos imóveis.** No teste do chat no site, ela
  respondeu "O Porto Resort e o Vila Real estão sem bairro informado" e "não tenho parcela, quartos nem metragem preenchidos".
  Agora, no Direct, no site e no app, o dado que não veio (parcela, quartos, metragem, entrega ou bairro) é só "o corretor passa
  essa informação", sem dizer que falta nem em quais empreendimentos.

Em aberto, antes de ligar a Duda (revisão da Vigia na #419):

- **Corrigir o resumo do lead:** o `CorrigirDados` muda o nome e o WhatsApp, e não a observação, onde ficam a renda, o FGTS e a
  restrição no nome. A página diz que a pessoa pode pedir a correção.
- **A resposta sugerida de "com quem compartilhamos"** (`RESPOSTA_COMPARTILHAMENTO`) diz que a DW não compartilha com mais
  ninguém. Para quem falou com a Duda, faltam as empresas que a página lista.

## Entregas

Cada uma é uma PR. A 1 e a 2 são independentes; as outras seguem a ordem.

1. **Campos do empreendimento** (D-17): migration, API, formulário da gerente. Serve sem o bot: a gerente já começa a preencher.
2. **Domínio:** `Conversa`, `Mensagem`, `Qualificacao`, repositórios e migration.
3. **Webhook e envio:** assinatura, idempotência, eco da equipe, `InstagramMessenger`, chave geral.
4. **Atendente:** IA, ferramentas, fila, retomada ao subir, teto de custo. Roteiro de conversas contra o modelo de verdade.
5. **Entrega do lead** e e-mail ao Gabriel.
6. **Privacidade e limpeza:** página `/privacidade` (atendimento, separada dos `/termos` do app, que têm versão e aceite),
   rotina de 12 meses, e a conversa na exclusão pedida pelo titular.
7. **Ir ao ar:** variáveis no Render, teste com contas de teste da Meta, app em modo Live, ligar a chave. No primeiro teste
   real, guardar o eco cru para conferir se o `mid` é o `message_id` do envio (D-25). Duas travas antes de ligar a chave, testadas com ela
   **desligada** (a API grava o que chega e não responde) e com a conta da DW já assinada no webhook ("Antes do código", item 2).
   Sem a assinatura não chega nada, e as duas travas dariam a conclusão errada:
   - **O eco da equipe tem de chegar no teste real.** Alguém da DW responde pelo app do Instagram, e a conversa tem de ir para
     `COM_PESSOA`, com **essa** mensagem gravada como `EQUIPE`. A chamada manual da outra trava também volta como eco e deixa a
     conversa igual: ela não cumpre esta. Sem o eco, a Duda não sabe que a equipe entrou e fala por cima do corretor. A documentação do login
     unificado não confirma o eco. Se ele não chegar, `ATENDIMENTO_LIGADO` continua desligada.
   - **App Review em aberto.** Com o app publicado, mandar uma DM de uma conta **sem papel no app**. A mensagem tem de chegar, e
     uma resposta tem de sair para essa conta. A resposta vai por uma chamada manual ao caminho de `urlDoEnvio`, só para ela (o
     id é o `contato` da conversa gravada): isso confirma também o caminho do envio, sem a Duda responder a mais ninguém. Se a
     chegada ou o envio falhar por acesso, pedir o review. A Meta fala em até uma semana depois do envio.

   Com as duas cumpridas, ligar a chave é decisão do Gabriel.

## Para quem constrói decidir

Nome dos arquivos e das tabelas; tempo do debounce (a Larissa usa `debounceMs`); onde a rotina de 12 meses roda (o módulo
`rotina` já existe); a versão da Graph API.

## Fase 2: WhatsApp

Mesmo `atendimento`, canal `WHATSAPP`, adaptador Evolution portado de `crm-will/src/whatsapp/`, número novo (D-2).
Atribuição pelo `contextInfo.externalAdReply.sourceId` da mensagem. Design próprio quando chegar a hora.

## Antes do código (fora do repo)

1. Verificação da empresa DW no Business Manager: concluída.
2. App "DW Atendimento" criado na Meta em 07/12, com o login unificado. Falta ligar @dwimoveisjp, ligar "Permitir acesso às
   mensagens" na conta (sem isso a API recusa com o erro #200), gerar o token e pegar o id da conta
   (`GET /me/assigned_instagram_accounts?fields=id,username`). Com o id, **assinar a conta no webhook**: configurar a URL no painel
   não basta, falta o `POST graph.facebook.com/<versão>/<INSTAGRAM_ACCOUNT_ID>/subscribed_apps` com `subscribed_fields=messages`.
3. Página `/privacidade` publicada (entrega 6; o app Live pede a URL).
4. Variáveis no Render: `INSTAGRAM_APP_SECRET` (a chave do app da Meta, em Configurações do app > Básico, e não a do app do
   Instagram), `INSTAGRAM_VERIFY_TOKEN`, `INSTAGRAM_TOKEN`, `INSTAGRAM_ACCOUNT_ID` (só dígitos), `ANTHROPIC_API_KEY`,
   `ATENDIMENTO_MODELO`, `ATENDIMENTO_AVISO_PARA`, `ATENDIMENTO_LIGADO`, `ATENDIMENTO_SO_ANUNCIO`.

## Em aberto

- Se o token gerado no painel serve em produção e quando vence. A Meta o chama de token de teste.
- Se a DW precisa de App Review para atender qualquer pessoa. A leitura de 28/11 dizia que não; a de 07/12 achou páginas da Meta
  que se contradizem. O teste de "Ir ao ar" responde. Se pedir, o
  código não muda; muda o prazo.

## Lead sem cliente: guarda e exclusão (D-35)

Decisão do Gabriel, 04/12: o lead que não virou cliente é apagado depois de 12 meses sem contato, e também quando um pedido de
eliminação dele é aceito. Vem depois da entrega 6 (#419) e antes de ligar a Duda. A proposta abaixo é a que ele aprovou, item
por item.

1. **Contato** é a data mais recente entre: o nascimento do lead, qualquer ação de alguém da equipe nele (anotar contato,
   triar, enviar, aceitar, encerrar), a pessoa voltar (a Duda entregar o lead de novo, que é uma mensagem dela numa conversa
   ligada ao lead, ou mandar a página de captura de novo), a última mensagem da pessoa numa conversa ligada a ele e o último
   pedido do titular. O que o sistema faz sozinho não conta.
2. **Fica de fora** todo lead com cliente: o cliente tem jornada, negociação, processo e contrato, com guarda própria. Também
   fica de fora, na rotina, o lead com envio a corretor esperando aceite e o lead com pedido do titular em aberto.
3. **Sai junto** com o lead: as conversas da Duda ligadas a ele (com as mensagens), os envios ao corretor e as notificações do
   lead, porque o aviso de envio leva o nome. **Fica**: a auditoria, que só guarda ids e que o banco não deixa apagar, e os
   pedidos do titular, que são a prova de que a DW respondeu, com o texto da resposta.
4. **Migration:** o pedido do titular passa a aceitar ficar sem titular depois que ele é apagado (`titular_apagado_em`), só
   encerrado. Muda o CHECK `pedido_titular_um_titular`: o verificador do release segura, e o Gabriel aplica depois da revisão.
5. **Alcance:** todo lead sem cliente, venha da Duda, da página de captura ou do "Novo lead" do Hub.
6. **Só conta, até o Gabriel ligar:** a rotina das 8 h conta os leads que sairiam e diz o número no resultado e no log. Ela só
   apaga com `LIMPEZA_DE_LEADS=apagar` no Render.
7. **Eliminação:** a resposta a um pedido de eliminação de um lead sem cliente apaga o lead na mesma transação. As outras
   eliminações abertas do mesmo lead são respondidas junto, com o mesmo texto, cada uma com o seu evento na trilha e na
   auditoria (decisão do Gabriel de 05/12, P1 da Vigia na #421: duas eliminações do mesmo lead travavam uma à outra). O lead
   sem cliente não tem e-mail, então nenhuma delas manda e-mail: todas registram o canal que a equipe escolheu. Pedido aberto
   de outro tipo (cópia, correção, compartilhamento) recusa a resposta até terminar.
