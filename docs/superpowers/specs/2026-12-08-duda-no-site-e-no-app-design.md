# Duda no site e no app

**Pedido do Gabriel (08/12/2026):** um chat da Duda no site e no app para responder na hora; com mais dúvidas, a pessoa vai para o WhatsApp.
**Escolha dele:** no app, só dúvidas gerais. O processo da pessoa (etapa, documento que falta) fica fora e vai para o corretor.

## Caminhos

1. **Reaproveitar `conversa` e `mensagem` com dois canais, `SITE` e `APP` (escolhido).** Histórico no servidor, teto por conversa, guarda de 12 meses, cópia e exclusão do titular já funcionam. Custa uma migration no CHECK do canal.
2. Chat sem gravar nada, com o histórico vindo do navegador. Menor, mas não dá para ver o que as pessoas perguntam, e quem chama escreve a fala da Duda.

## Decisões (de quem construiu, salvo indicação)

- **C-1 · Chave própria, `CHAT_LIGADO`.** Nasce desligada e não depende do `ATENDIMENTO_LIGADO`. `GET /chat` diz se está ligado, e a janela só aparece com ele.
- **C-2 · A resposta volta na mesma requisição.** Sem a fila de 8 s, sem Send API, sem eco, sem e-mail ao responsável.
- **C-3 · Passar ao WhatsApp não cala a Duda.** `chamar_pessoa` faz a tela mostrar o botão do WhatsApp; a conversa continua aberta. A IA fora do ar e os tetos também mostram o botão.
- **C-4 · Não há qualificação.** A Duda não pergunta renda, FGTS nem restrição. No site, quem quer que a DW chame dá nome e WhatsApp, e nasce o lead de origem `SITE`. No app não nasce lead: a pessoa já tem cadastro ou vai direto ao WhatsApp.
- **C-5 · Ela só sabe o que a DW publicou:** os imóveis publicados e as dúvidas de `/duvidas`, que passam a morar na API e o site importa. Uma fonte só.
- **C-6 · A pessoa é uma sessão anônima.** O servidor sorteia 32 bytes, o aparelho guarda, e o banco guarda só o SHA-256, em `contato`. Não há rota que leia a conversa. O CPF e o cadastro do app não vão para a conversa nem para a IA.
- **C-7 · No chat ela diz que é automática.** A janela avisa antes da primeira mensagem, com o link da privacidade. A D-19 segue valendo no Instagram.
- **C-8 · Tetos de custo:** 1.000 caracteres por mensagem, limite por IP, 40 respostas por conversa em 24 h e `CHAT_MENSAGENS_POR_DIA` (padrão 300) somando site e app. Passou do teto do dia, a API responde `CHAT_NO_LIMITE`, nada é gravado e a IA não é chamada. Na tela, qualquer falha mostra o botão do WhatsApp.
- **C-9 · Um WhatsApp só, e a foto dela (Gabriel, 21/12/2026).** Sai o link fixo "Falar com uma pessoa no WhatsApp" do pé. O botão "Continuar no WhatsApp" vira um link pequeno, com o ícone e a palavra "WhatsApp", embaixo da fala em que a Duda chama alguém ou não consegue responder. O leitor de tela continua ouvindo "Continuar no WhatsApp". A foto da Duda, um círculo de 32 px com o rosto da ilustração, fica ao lado da primeira fala de cada grupo de falas dela, para a pessoa ver que quem responde é a assistente. A tela recém-aberta, sem conversa, fica sem WhatsApp à vista.

## Entregas

1. API: canais, rota, regras e tetos.
2. Site: a janela, e a `/privacidade` falando do chat. O Gabriel lê o texto antes do merge.
3. App: a tela, com o aviso e o aceite antes da primeira mensagem (a Apple pede permissão para mandar dado a IA de terceiro). O app leva o `dist/` dentro dele: precisa de versão nova nas lojas e de rever as fichas de privacidade.
4. Ligar `CHAT_LIGADO`, com o ok do Gabriel.
