# B09 · Anexar documento em modal — design

> Desenhado em 2026-09-28, a partir do pedido do Gabriel: "na parte de adicionar os documentos do
> cliente para o corretor, ao invés de ficar no lado, ao clicar em anexar abrir um modal exatamente
> como está, e avisar quando for carregado". Branch `feat/b09-anexar-em-modal`, saindo da `main`
> depois da #109 (documentos dentro da aba do cliente).
>
> **Implementada** na mesma branch, com as propostas das três perguntas em aberto. Falta só o pen:
> os frames B09.1 e B09.2 e a `UpAcZ` sem a coluna lateral, para a régua voltar a medir a B09.

## Como é hoje

A B09 (`components/hub/corretor/Documentos.tsx`, nó `UpAcZ`) tem duas colunas (`Colunas`,
lateral de 440):

- **à esquerda**, o painel "Documentos do processo", com uma linha por tipo exigido e a ação da
  linha ("Abrir", "Anexar", "Pedir acesso ao Dono");
- **à direita, sempre visível**, o painel "Anexar novo documento": área de envio ("Arraste o
  arquivo ou clique para escolher", "PDF, JPG ou PNG · até N MB"), o campo "Tipo do documento"
  (só leitura: "o tipo vem da linha"), a nota "O correspondente é avisado assim que você anexar" e
  o botão "Anexar ao processo".

Quatro caminhos levam a esse painel, e nenhum abre nada: só rolam a página e focam o formulário.

| Onde | Controle | Hoje |
|---|---|---|
| B09, linha do checklist | "Anexar" | `setTipoEscolhido(tipo)`: troca o tipo do painel lateral, sem rolar nem focar |
| B09, navbar | "Anexar documento" | `irParaOAnexo()`: rola até `#anexar-documento` e foca |
| B16, próximo passo do cliente | "Anexar documentos" | troca para a aba Documentos e chama `irParaOAnexo()` 300 ms depois |
| B08, painel do financiamento | "Anexar documentos" | abre a B09 (ou a aba, dentro do cliente) |

**O que falta, do ponto de vista de quem usa:**
- A linha "Anexar" muda um campo que está em outra coluna; em tela estreita o painel fica abaixo
  da lista, e o corretor não vê o que mudou.
- Quando o envio termina, o arquivo some da área de envio e a lista recarrega. Não há nenhuma
  confirmação de que deu certo: o único sinal é o selo da linha passar a "Em revisão", se o
  corretor achar a linha.

## O que muda

1. **O formulário sai da coluna lateral e vira um modal.** O conteúdo é o mesmo, na mesma ordem e
   com os mesmos textos: área de envio, "Tipo do documento", a nota do correspondente e
   "Anexar ao processo". A lista de documentos passa a ocupar a largura toda.
2. **Todo "Anexar" abre o modal**, já com o tipo da linha.
3. **Quando o envio termina, o modal fecha e um aviso de sucesso aparece**: "RG e CPF anexado. O
   correspondente foi avisado." A linha já aparece recarregada, em "Em revisão".

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Casca do modal | **o `Dialogo` do Hub** (`components/hub/Dialogo.tsx`): ícone `Paperclip`, título "Anexar novo documento", subtítulo "Arquivo recebido pelo WhatsApp", rodapé "Cancelar" + "Anexar ao processo" | é a casca de todos os diálogos do Hub (troca de unidade, cancelamento, convite); o título e o subtítulo são os do painel de hoje |
| Corpo do modal | **o corpo do painel atual, sem mudança**: área de envio, "Tipo do documento", nota do correspondente | "exatamente como está"; o botão "Anexar ao processo" passa a ser o primário do rodapé do `Dialogo` |
| Tipo, vindo da linha | **preenchido e só leitura**, como hoje | o tipo é o da linha em que o corretor clicou; trocar ali seria anexar no lugar errado |
| Tipo, vindo da navbar ou do B16/B08 | **o modal abre com a escolha do tipo** (`CampoDeEscolha`), listando só os tipos que aceitam anexo agora (situação `PENDENTE` ou `CORRIGIR`, ou envio anterior não concluído); com um só tipo, ele já vem escolhido | sem linha não há tipo, e hoje o painel mostra "Comprovante de residência" por padrão, mesmo quando esse já está aprovado. **Em aberto: confirmar com o Gabriel** |
| Nenhum tipo aceita anexo | **"Anexar documento" da navbar fica desabilitado**, com a dica "Todos os documentos já foram enviados" | abrir um modal sem o que escolher é um beco sem saída (lista do `revisar-pr`, seção 4) |
| Sem negociação ativa | **os controles "Anexar" ficam desabilitados**, com a dica de hoje ("Sem negociação ativa, não há onde anexar."); o modal não chega a abrir | hoje o botão do painel desliga com essa dica; o modal não pode abrir para depois recusar |
| Durante o envio | **"Anexando…" com o anel girando no primário (`Botao carregando`), e Cancelar e Esc ficam desligados** até o envio terminar ou falhar; o modal só fecha depois que a lista recarregou, para a linha já aparecer em "Em revisão" | o envio tem três passos (iniciar, PUT no storage, confirmar); fechar no meio deixaria o documento em `ENVIANDO` e a tela sem saber o resultado |
| Erro | **dentro do modal, no `erro` do `Dialogo`**, com as mensagens de hoje (limite de MB, falha genérica); o modal continua aberto, com o arquivo escolhido | o corretor tenta de novo sem escolher o arquivo outra vez |
| Sucesso | **o modal fecha e um aviso flutuante de sucesso aparece por 5 s**: "`<Tipo>` anexado. O correspondente foi avisado." | é o "avisar quando for carregado" do pedido; o texto repete a promessa da nota do modal, agora cumprida |
| Onde vive o aviso | **uma variante de sucesso do aviso flutuante** (`dwhub-erro-flutuante` ganha um irmão `dwhub-aviso-flutuante[data-tom="green"]`, com `role="status"`), em token (`--green-soft`, `--green-dark`) | o Hub já tem o aviso flutuante de erro (B08, D03, a disponibilidade e as telas de processo e documento do correspondente); falta o de sucesso, e ele serve às outras telas depois |
| Foco | **o foco entra no próprio diálogo ao abrir (o primeiro Tab cai na área de envio), Tab e Shift+Tab ficam dentro dele, Esc cancela, e ao fechar o foco volta para o controle que abriu** | o `aria-modal` promete isso (lista do `revisar-pr`, seção 6, #107). No diálogo e não no campo: um campo focado acende o anel de `:focus-visible` nas capturas da régua. Vale para toda `Dialogo` do Hub, que ganhou também Esc e a entrada animada |
| Dentro da aba do cliente (B16) | **o mesmo modal** | a aba usa `CorpoDosDocumentos`, o mesmo corpo da página; o `setTimeout(irParaOAnexo, 300)` do B16 dá lugar a abrir a aba já com o modal aberto |
| `irParaOAnexo()` | **sai**, junto com o `id="anexar-documento"` | não há mais formulário na página para onde rolar |

## Depois da #98 (documentos em duas levas)

A #98 pôs o painel "Renda do cliente" na coluna lateral, acima do anexo. A coluna continua, só com a
renda; o anexo sai dela para o modal, como acima. As linhas passaram a ter chave própria (a leva
pode pedir dois contracheques): o "Anexar" da linha abre o modal com o tipo daquela linha, e a
escolha pela navbar lista cada tipo uma vez só.

## Arquivos

- `components/hub/corretor/Documentos.tsx`:
  - o painel lateral sai do `Colunas` e a lista fica com a largura toda;
  - entra o componente `AnexarDocumento`, com o `Dialogo` e o corpo de hoje;
  - novas props: `anexo` (aberto, tipo fixo ou lista de tipos) e `aoAbrirAnexo(tipo?)`;
  - a navbar passa `aoAbrirAnexo` no lugar de `irParaOAnexo`.
- `components/hub/corretor/conectadas/DocumentosConectada.tsx`:
  - estado do modal (aberto, tipo);
  - o `anexar()` de hoje, que no sucesso fecha o modal e dispara o aviso;
  - o foco de volta ao controle que abriu.
- `components/hub/dono/conectadas/ClienteConectada.tsx`: "Anexar documentos" do próximo passo abre a
  aba com o modal aberto (prop nova do `DocumentosConectada`, `abrirAnexo`).
- `components/hub/AvisoFlutuante.tsx` (novo) e `catalogo.css`:
  - a variante de sucesso, com `role="status"`;
  - some sozinha em 5 s;
  - o timer é reiniciado se outro aviso chegar.
- `components/hub/corretor/Documentos.stories.tsx`: a story atual perde a coluna lateral, e entram
  duas novas, "Anexar (modal)" e "Anexado (aviso)", com dado fixo.

## O pen e a régua

A B09 (`UpAcZ`) está no grupo `corretor` da régua de fidelidade, e o desenho muda: a coluna lateral
some e surge um modal. **Antes do código, o pen precisa de dois frames novos**, clonados da B09:
- **B09.1 · Anexar documento:** o modal por cima da lista, com o corpo do painel de hoje;
- **B09.2 · Documento anexado:** a lista com o aviso de sucesso embaixo.

A própria `UpAcZ` passa a ser a lista na largura toda. Os três nós entram no grupo `corretor` do
`fidelity.config.json`, e a task fecha com `bun fidelity --group corretor` saindo com código 0.
Exportar os alvos exige o app Pen aberto.

## Testes

- **E2E**, em `e2e/documentos-do-corretor.spec.ts`, com `/equipe/me`, a leitura da B09, `POST
  /documentos`, o PUT do storage e a confirmação mockados:
  1. "Anexar" numa linha abre o modal com o tipo da linha, só leitura.
  2. "Anexar documento" da navbar abre com a escolha do tipo, só com os tipos que aceitam anexo.
  3. Escolher o arquivo e "Anexar ao processo" fecha o modal, mostra "RG e CPF anexado. O
     correspondente foi avisado." e a linha em "Em revisão".
  4. Falha no envio deixa o modal aberto, com o erro e o arquivo.
  5. Arquivo acima do limite: erro no modal, sem chamar a API.
  6. Enquanto envia, Esc e Cancelar não fecham.
  7. Foco: abre na área de envio, Tab não sai do modal, e ao fechar volta para o "Anexar" da linha.
  8. Na aba Documentos do cliente (B16), "Anexar documentos" abre a aba com o modal aberto.
- **Unitário**: a lista de tipos que aceitam anexo (função pura, ao lado da leitura), incluindo o
  envio anterior não concluído.
- Antes de abrir a PR: `/revisar-pr` sobre o diff.

## Fora de escopo

- Arrastar e soltar de verdade na área de envio: hoje o texto diz "Arraste", mas só o clique
  funciona. Continua igual; vira task própria se o Gabriel quiser.
- Anexar mais de um arquivo por vez.
- O aviso de sucesso nas outras telas: a variante nasce aqui, e cada tela adota quando for mexida.

## Efeito

O modal entra com o fundo em fade e o cartão subindo 12 px com uma mola curta (a mesma da `TelaHub`);
o aviso de sucesso sobe de baixo com a mesma mola e sai descendo. As stories rodam com
`MotionConfig skipAnimations`, então a régua mede o estado final. Com "reduzir movimento" ligado no
sistema, o `MotionConfig reducedMotion="user"` do Hub corta os deslocamentos.

## Fora desta entrega, por decisão de desenho

O botão desligado continua com a mesma cara do ligado. Esmaecer todo `Botao` desligado mudava ~20
telas do corretor contra o pen (a navbar desenha "Novo cliente", "Atualizar etapa" e "Iniciar
negociação" em cor cheia mesmo desligados). Fica para a PR da varredura de feedback de clique, com a
decisão do Gabriel.

## Em aberto

As três perguntas abaixo foram implementadas com a proposta; mudar é trocar pouca coisa.



1. **Tipo, vindo da navbar:** escolher no modal (proposta acima) ou abrir direto com o primeiro
   tipo pendente?
2. **Texto do aviso:** "`<Tipo>` anexado. O correspondente foi avisado." — confirmar.
3. **Frames no pen (B09.1 e B09.2):** quem desenha, e se o modal segue o `rH3fM` (casca dos
   diálogos) como proposto.
