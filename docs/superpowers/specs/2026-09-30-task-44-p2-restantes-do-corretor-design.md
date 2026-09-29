# 44 · Hub · P2 restantes do corretor — design

> Origem: "P2 que ficaram de fora em 29/09" (`docs/BACKLOG.md:160`), da PR #133 (varredura do
> corretor, frente A4 do anexo B, `2026-09-29-supertask-anexo-b-auditoria.md:112`). Task 44 no
> ClickUp. O quinto P2 da mesma linha, "aceite com documento faltando", é decisão de produto e virou
> a task 45.
>
> **Proposta, não implementada.** Dono sugerido: sem dono no ClickUp. Quatro itens independentes;
> cabem numa PR com um commit por item, ou em duas (1 e 4 juntos, que mexem na B08 e na B16; 2 e 3
> juntos, que mexem na B02 e na B09).

## 1. Aviso de desistência sem confirmação, e reenviável

### Como é hoje

- Na B08, com a negociação em `CONTRATO_ASSINADO`, o corretor vê "Avisar o Dono que o cliente quer
  desistir" (`corretor/Negociacao.tsx:155-157`; `acoesDaNegociacao.ts:54`).
- O botão abre o diálogo `AvisarDesistencia` (`components/hub/DialogosDaNegociacao.tsx:216-243`),
  com motivo obrigatório e a nota "O Dono é avisado e decide o cancelamento. Nada muda na negociação
  agora." Há portanto um passo de confirmação antes do envio. O que o achado chama de "sem
  confirmação" é o **depois**, e é o que se confirma no código:
  - `enviar` (`corretor/conectadas/NegociacaoConectada.tsx:266-282`) relê a B08 e fecha o diálogo,
    sem aviso de sucesso;
  - a #145 deu o aviso verde às ações do financiamento (`avisoDaAcaoDoFinanciamento`,
    `NegociacaoConectada.tsx:208-209`), e não a este `enviar`, que serve à troca, ao cancelamento
    e ao aviso.
- Depois de enviar, **nada muda na tela**: o botão continua lá. Um segundo clique manda outro aviso.
- A API aceita quantos vierem: `AvisarDesistencia` só confere a etapa
  (`conducao/usecases/AvisarDesistencia.ts:43-63`), grava um evento `avisar_desistencia`, e a regra
  `desistenciaAvisada` notifica **todos os Donos ativos** a cada um
  (`shared/notificacao/regras.ts:313-327`).
- A A01 do Dono mostra só o aviso mais recente de cada negociação (`distinct on (n.id)`,
  `hub/repositories/DrizzleLeiturasDoDono.ts:40-51`), mas as notificações e os e-mails se repetem.
- A decisão 7a é "aviso, não solicitação: não há fila, estado nem aprovação"
  (`2026-09-23-hub-sem-admin-design.md:31`; decisões da supertask, item 9).

### O que muda

- **Confirmação depois do envio:** aviso verde (`AvisoFlutuante`, o mesmo da entrega) com
  _"Aviso enviado. O Dono decide o cancelamento."_ Vale também para a troca e o cancelamento, que
  passam pelo mesmo `enviar` e também fecham calados. Os textos estão na pergunta 1.
- **A B08 sabe que já avisou.** A leitura da negociação do corretor (`negociacaoDoCorretor`,
  `DrizzleLeiturasDoHub.ts:950-953`) ganha `desistenciaAvisada: { em: Date; por: string } | null`:
  o último `avisar_desistencia` da negociação na auditoria, de qualquer autor. Não é estado da
  negociação, é leitura da trilha, e a 7a continua valendo.
- **Na tela**, com `desistenciaAvisada`:
  - uma `Nota` de tom `warn` acima do botão: _"Você avisou o Dono em 29/09 às 10h."_ (ou "Ana
    avisou…", se foi outro corretor antes de uma transferência de carteira);
  - o botão passa a "Avisar de novo".
- **No diálogo** aberto por "Avisar de novo", a nota diz: _"O Dono já foi avisado em 29/09. Um novo
  aviso manda outra notificação a ele."_
- **API:** sem trava. Reavisar é legítimo (motivo novo, Dono que não respondeu), e travar criaria o
  estado que a 7a recusou. Ver a pergunta 2.
- Quando a 35 ("Manter venda") entrar, `desistenciaAvisada` passa a considerar só o aviso mais novo
  que o último `manter_venda`.

## 2. Encerrar lead sem tela

### Como é hoje

- A API tem `POST /leads/:id/encerramento` (`lead/handlers/internal.ts:40-42`), usecase
  `EncerrarSemPossibilidade` (`lead/usecases/EncerrarSemPossibilidade.ts`), só para o corretor, sem
  motivo. A transição vale de `NOVO`, `CONTATO_PENDENTE`, `CONTATO_REALIZADO` e `EM_AVALIACAO`
  (`lead/entities/Lead.ts:16-30`), e "Reabrir" volta de `SEM_POSSIBILIDADE` para `CONTATO_PENDENTE`.
- A B02 (`corretor/Leads.tsx:130-160`) mostra por linha "Registrar"/"Reabrir" e "Liberar". Nenhum
  controle chama o encerramento. O estado "Sem possibilidade" aparece como aba e selo, e só se chega
  a ele pela API.
- O pen tem "Sem possibilidade" (aba e selo) e nenhum "Encerrar".

### O que muda

- **Pen primeiro:** na B02, a ação "Encerrar" na coluna AÇÕES, e o diálogo de confirmação.
- **Leitura:** `LeadsDoCorretor` (`hub/usecases/LeadsDoCorretor.ts:20-30`) ganha `podeEncerrar`, ao
  lado do `podeLiberar`, calculado pela mesma tabela de transições. A tela não repete a máquina de
  estados.
- **Tela:**
  - "Encerrar" (`LinkDeAcao`) nas linhas com `podeEncerrar`;
  - o clique abre o `Dialogo`: título _"Encerrar o lead de {nome}?"_, texto _"Ele sai da fila de
    contato como 'Sem possibilidade'. Você pode reabrir depois."_, primário "Encerrar" e
    "Cancelar";
  - no sucesso, aviso verde _"Lead encerrado."_ e a linha vai para a aba "Sem possibilidade";
  - erro pelo `useAcao`: `TRANSICAO_INVALIDA` diz _"Este lead mudou de situação. A lista foi
    atualizada."_ e relê.
- **API:** o usecase não muda. O motivo fica na pergunta 3.

## 3. HEIC/JFIF sem aviso, e upload sem progresso nem cancelar

### Como é hoje

- O campo do modal de anexo aceita `accept=".pdf,.jpg,.jpeg,.png"`
  (`corretor/Documentos.tsx:337`) e diz "PDF, JPG ou PNG · até N MB" (`:346`).
- A API aceita `application/pdf`, `image/png`, `image/jpeg`, `image/jpg`
  (`shared/storage/LimitesDocumento.ts:14`) e confere o tipo gravado no storage contra o declarado
  (`documento/usecases/verificarArquivoEnviado.ts:21-28`).
- A tela confere o formato por `arquivo.type` (`lib/hub/anexo.ts:97-114`), **só ao clicar "Anexar ao
  processo"** (`DocumentosConectada.tsx:431-435`). A escolha do arquivo não confere nada.
- **HEIC** (foto do iPhone, `image/heic`): se chega ao campo (pelo arraste, ou por um seletor que
  ignore o `accept`), a tela só recusa no clique, com a mensagem genérica "O arquivo não foi aceito.
  Envie um PDF, JPG ou PNG." (`anexo.ts:78`). Nada diz que é o formato do iPhone nem como sair
  dele. Se o iOS converte o HEIC para JPEG sozinho ao respeitar o `accept`, **não foi confirmado**.
- **JFIF** (JPEG salvo pelo Windows/navegador com a extensão `.jfif`): o seletor de arquivos esconde
  o arquivo, porque a extensão não está no `accept`. O corretor não acha a foto que tem. O
  `arquivo.type` que o navegador dá a um `.jfif` (`image/jpeg`, `image/pjpeg` ou vazio) **não foi
  confirmado** em todos os navegadores.
- **O envio** é um `fetch` PUT para a URL assinada (`DocumentosConectada.tsx:452-455`, pelo
  `enviarAnexo` de `lib/hub/anexo.ts:64`). O `fetch` não dá progresso de upload. A decisão da B09
  foi desligar Cancelar e Esc durante o envio
  (`2026-09-28-b09-anexar-em-modal-design.md`, linha "Durante o envio"). Com arquivo grande e
  4G, o modal fica em "Anexando…" sem dizer quanto falta e sem saída.

### O que muda

- **Conferir na escolha, não no clique:** `aoEscolherArquivo` chama `erroDoArquivo` e mostra o erro
  no modal na hora. O "Anexar ao processo" fica desabilitado com arquivo inválido.
- **Mensagens por formato**, em `anexo.ts`, com teste:
  - HEIC/HEIF (tipo `image/heic`/`image/heif` ou extensão `.heic`/`.heif`): _"Foto em HEIC, o
    formato do iPhone, não é aceita. Peça ao cliente para mandar como JPG, ou tire uma captura de
    tela da foto e anexe a captura."_
  - Outro formato: a mensagem de hoje.
- **JFIF:**
  - o `accept` ganha `.jfif` (e `image/jpeg`), e o texto passa a "PDF, JPG ou PNG";
  - `tipoDoArquivo(arquivo)` normaliza para `image/jpeg` quando a extensão é `.jfif` e o tipo vem
    vazio ou `image/pjpeg`;
  - esse tipo normalizado vai no `contentType` do `POST /documentos` **e** no `Content-Type` do PUT,
    para o `verificarArquivoEnviado` achar os dois iguais. Sem mudança na API.
- **Progresso e cancelar:**
  - o passo `subir` de `enviarAnexo` troca o `fetch` por `XMLHttpRequest`, que tem
    `upload.onprogress` e `abort()`. É a única forma no navegador de ter progresso de upload.
  - o modal mostra, no lugar do texto da área de envio, _"Enviando… 42%"_ com uma barra (token
    `--navy`), e o primário segue "Anexando…";
  - **durante o PUT**, "Cancelar" volta a funcionar como _"Cancelar envio"_: aborta o PUT e fecha
    sem erro. O documento fica em `ENVIANDO` e a rotina `RecolherAnexoAbandonado`
    (`rotina/usecases/RecolherAnexoAbandonado.ts`) o recolhe;
  - **durante a confirmação** (`POST /documentos/:id/confirmar`), segue desligado, como a B09
    decidiu: fechar ali deixaria a tela sem saber o resultado;
  - revisa a decisão "Durante o envio" da spec da B09, que ganha uma linha apontando para cá.
- **Pen:** a barra de progresso num frame da B09.1.

## 4. Cliente com negociação cancelada: a aba diz "ainda não tem negociação"

### Como é hoje

- O detalhe do cliente (A04/B16) pega a negociação "que conta": a mais recente **não cancelada**
  (`hub/repositories/DrizzleLeiturasDoHub.ts:316-340`, `n.etapa <> 'CANCELADA'`).
- Sem ela, as abas Negociação e Financiamento dizem _"Este cliente ainda não tem negociação
  aberta."_ (`dono/conectadas/ClienteConectada.tsx:331,346`), para o corretor e para o Dono.
- Para o cliente cuja única negociação foi cancelada, o texto é falso: ele teve, e ela está na
  trilha, na A05 e na B08 (`/dwhub/negociacoes/:id` abre a cancelada para o corretor dono dela,
  `DrizzleLeiturasDoCorretor.ts:705-710`, que não olha a etapa).

### O que muda

- **Leitura:** `detalheDoCliente` ganha `negociacaoCancelada: { id: string; unidade: string;
  canceladaEm: Date } | null`, só quando não há negociação ativa: a mais recente em `CANCELADA`,
  com `encerrada_em` (`shared/db/drizzle/schema/negociacao.ts:72`). Schema em
  `DetalheDoCliente.ts`.
- **Tela** (as duas abas, para corretor e Dono):
  - com `negociacaoCancelada`: _"A negociação de {unidade} foi cancelada em {data}."_ e o link
    "Ver negociação cancelada", para a B08 (corretor) ou a A06 (Dono), rota que já existe;
  - sem nada: o texto de hoje, trocando "aberta" por nada, _"Este cliente ainda não tem
    negociação."_. Ver a pergunta 4.
- O motivo do cancelamento não aparece na aba: está na B08/A06 da negociação cancelada.

## Fora do escopo

- "Manter venda" (task 35), que mexe no mesmo aviso de desistência.
- Converter HEIC no navegador (uma biblioteca de conversão pesa e não é padrão do Hub).
- Arrastar mais de um arquivo; o anexo do onboarding no app do cliente.
- O motivo do encerramento do lead gravado na API, se a pergunta 3 disser que não.
- Os outros P2 da A4 já entregues na #133 (rótulos do card, "Voltar" da B07, contracheque sem
  quantidade etc.).

## Perguntas em aberto (para o Gabriel)

1. **Textos de sucesso da B08.** Proposta:
   - aviso: _"Aviso enviado. O Dono decide o cancelamento."_;
   - troca: _"Unidade trocada."_;
   - cancelamento: _"Negociação cancelada."_
2. **Travar o reaviso na API?** Proposta: não (decisão 7a). A tela mostra que já avisou e o diálogo
   diz que o Dono recebe outra notificação. Se o Dono reclamar de repetição, uma trava de 24 h
   (`DESISTENCIA_JA_AVISADA`, 409) cabe sem migration, lendo a trilha.
3. **Encerrar lead pede motivo?** A API não aceita motivo hoje. Proposta: sem motivo agora. O lead
   encerrado se reabre, e a decisão é "sem possibilidade no momento" (`Lead.ts:13-14`). Se o Dono
   quiser o motivo na trilha, entra `motivo` opcional no schema, gravado em `dados` da auditoria,
   sem migration.
4. **Texto da aba vazia.** Proposta: _"Este cliente ainda não tem negociação."_ para quem nunca
   teve, e o texto do cancelamento para quem teve. Confirmar.
5. **"Cancelar envio" durante o PUT** muda uma decisão da B09. Proposta: sim, só no PUT, pelos
   motivos acima.

## Pronto quando

**1. Desistência**
- Teste de integração da leitura: sem aviso, `desistenciaAvisada` é `null`; com dois avisos, vem o
  mais recente com o nome do autor.
- Teste do componente da B08: com `desistenciaAvisada`, a nota e o "Avisar de novo".
- E2E (`page.route`): avisar mostra o aviso verde, e a B08 relida mostra a nota.

**2. Lead**
- Teste da leitura: `podeEncerrar` verdadeiro nos quatro estados de origem e falso em `RECUPERADO` e
  `SEM_POSSIBILIDADE`.
- E2E: "Encerrar" abre o diálogo, confirmar chama `POST /leads/:id/encerramento`, mostra "Lead
  encerrado." e a linha sai da aba ativa. Um 409 mostra o texto e relê.

**3. Anexo**
- Teste de `anexo.ts`:
  - HEIC por tipo e por extensão dá a mensagem própria;
  - `.jfif` com tipo vazio vira `image/jpeg`;
  - PNG passa.
- Teste do `enviarAnexo` com um `subir` falso: o progresso chega em ordem; `abort` no PUT não chama
  o `confirmar` e não mostra erro.
- E2E: escolher um `.heic` mostra o erro na hora, com o primário desabilitado; um `.jfif` anexa, e o
  PUT e o `POST /documentos` levam `image/jpeg`; durante o PUT (rota com atraso), "Cancelar envio"
  fecha o modal, e a confirmação não é chamada.
- Story da B09.1 com a barra de progresso; `bun fidelity --group corretor` com código 0.

**4. Aba da cancelada**
- Teste de integração: cliente só com negociação cancelada tem `negociacaoCancelada` com a unidade e
  a data. Com uma ativa depois da cancelada, `null`.
- E2E: a aba Negociação da B16 mostra o texto e o link, e o link abre a B08 da cancelada.

`/revisar-pr` antes de abrir.

## Tamanho e dependências

**Média.** Nenhuma migration.
- O item 2 e a barra do item 3 dependem do desenho no pen.
- O item 1 conversa com a 35: se a 35 entrar antes, `desistenciaAvisada` já nasce respeitando o
  `manter_venda`.
- O item 3 revisa uma decisão da spec da B09.
