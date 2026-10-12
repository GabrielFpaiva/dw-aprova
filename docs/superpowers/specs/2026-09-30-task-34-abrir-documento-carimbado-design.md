# 34 · API · Abrir documento já carimbado pela API — design

> Vem da decisão 7 de `2026-09-29-decisoes-da-supertask.md` ("Fica a aba. Não adotar pdf.js…
> o controle que vale é o carimbo nos bytes que saem da API") e do item 65 do anexo B / N2 (#138),
> que trocou o `iframe` por "Abrir o PDF em outra aba" abaixo de 900 px. Linha 34 do
> `docs/BACKLOG.md`.
>
> **Estado (12/10):** decidida pelo Gabriel (todas as propostas) e implementada. A marca da abertura é
> "Aberto por <nome> (<papel>) · <data hora> · DW Hub · registro <id>", com o papel por extenso e sem
> gênero fixo nas duas marcas. O PDF que não carimba é recusado (409 `DOCUMENTO_NAO_CARIMBAVEL`), e o
> correspondente ganhou "Abrir o PDF em outra aba" no celular. O pen acompanhou: `CrnpO` (o link) e
> `Emr9e` (o rodapé novo).

## Como é hoje

- **Rota:** `GET /documentos/:id/arquivo` → `AbrirArquivoDoDocumento`
  (`documento/handlers/internal.ts:66-74`; `documento/usecases/AbrirArquivoDoDocumento.ts`). Papéis
  Dono, corretor e correspondente (`:52`). Autoriza pelo alcance (`carregarNoAlcance`), baixa os
  bytes do storage fora de transação, e numa transação curta registra `ABERTURA` em
  `evento_documento` e audita `abrir_arquivo_do_documento` (`:94-111`). Devolve **o original, sem
  carimbo**, com o `contentType` do storage (`:114-118`). O id do evento de abertura não é guardado.
- **Download (C07):** `POST /documentos/:id/download` → `BaixarDocumento`
  (`documento/usecases/BaixarDocumento.ts`). Mesma ordem, mas guarda o evento `DOWNLOAD` (`:146-168`)
  e carimba com `Carimbador.carimbar(bytes, contentType, marca)` (`:171-178`), devolvendo sempre PDF
  (imagem vira PDF de uma página).
- **O carimbo:** `Marca { nome, papel, em, registroId }` (`shared/pdf/Carimbador.ts:11-16`). O texto
  do rodapé é fixo em "Baixado por <nome> (<papel>) · <data> · DW Hub · registro <id>"
  (`shared/pdf/PdfLibCarimbador.ts:39-42`), com o papel cru (`CORRESPONDENTE`). `PDFDocument.load`
  sem `ignoreEncryption` (`:144`): PDF protegido por senha falha ao carimbar (não confirmado em teste;
  é o comportamento documentado do pdf-lib).
- **O visualizador** (`site/components/hub/Visualizador.tsx`): `useArquivo` busca a rota e monta um
  `blob:` (`:311-330`). PDF vai num `iframe` com `#toolbar=0`; abaixo de 900 px o CSS troca o `iframe`
  por um aviso e, para quem não baixa (corretor na B09, Dono), o link "Abrir o PDF em outra aba" para
  o mesmo `blob:` (`:133-167`). O comentário aceita o risco "até a decisão do pdf.js" (`:143-145`).
  Imagem vai para `ImagemNoVisualizador`, com zoom e giro (`:169-170`). O rodapé da tela diz "Toda
  abertura vai para a auditoria" (ou, para quem baixa, "Marca d'água com seu nome no arquivo · toda
  abertura e download vão para a auditoria") (`:116-121`).
- **Quem chama:** C03 do correspondente (`correspondente/conectadas/DocumentoConectada.tsx:70`) e o
  diálogo da B09/aba Documentos (`corretor/conectadas/DocumentosConectada.tsx:38`, `DialogoDoDocumento`).
- **O risco:** o PDF aberto (no `iframe` do Firefox/Safari, ou na aba do celular) sai do leitor do
  navegador sem marca e sem `DOWNLOAD` registrado.

## O que muda

### Regra

**Todo PDF que sai de `GET /documentos/:id/arquivo` sai carimbado** com a marca de abertura, que
aponta para o evento `ABERTURA` daquela chamada. **Imagem continua imagem, sem carimbo**: a C03
precisa do zoom e do giro, e virar PDF tiraria isso. O download da C07 não muda.

### API

- `Marca` ganha `acao: 'ABERTURA' | 'DOWNLOAD'` (ou o verbo pronto); `textoDoRodape` passa a
  escrever "Aberto por …" ou "Baixado por …". Proposta de texto no item 1 das perguntas.
- `AbrirArquivoDoDocumento`:
  1. autoriza (igual);
  2. baixa os bytes (igual);
  3. registra `ABERTURA` e a auditoria na transação curta, **guardando o evento** (como
     `BaixarDocumento.ts:146-168`);
  4. se `contentType === 'application/pdf'`: busca o nome em `UsuarioRepository.findById` e carimba
     com `Carimbador` (injeção nova, com o `biome-ignore` do token de DI); senão devolve os bytes como
     estão;
  5. devolve `{ bytes, nomeArquivo, contentType }` — o nome e o tipo não mudam para PDF.
- A ordem registra antes de carimbar, pelo mesmo motivo do download: a marca precisa do id do
  evento. Uma falha ao carimbar deixa uma `ABERTURA` registrada sem arquivo entregue — a mesma janela
  estreita aceita em `BaixarDocumento.ts:66-69`.
- **Falha ao carimbar** (PDF protegido, corrompido): proposta na pergunta 2 — responder
  `409 DOCUMENTO_NAO_CARIMBAVEL`, código novo em `documento/errors`, mapeado na rota; a tela diz "Não
  foi possível abrir este PDF com a marca d'água. Peça ao corretor um novo arquivo." Nunca devolver o
  original sem marca.
- Custo: `PDFDocument.load` + `save` por abertura, em CPU da API (Render, plano starter). A C03 abre o
  arquivo a cada entrada na tela; um PDF de dezenas de páginas custa centenas de ms. Medir com o
  maior PDF real antes de fechar (ver "Pronto quando").
- Sem migration, sem mudança de schema de resposta (continua `resposta: 'arquivo'`).

### Tela

- `Visualizador.tsx`:
  - o comentário de `:133-145` deixa de falar em "decisão do pdf.js" e em original sem carimbo: diz
    que o PDF chega carimbado da API, e que o `toolbar=0` fica só por limpeza visual;
  - o rodapé "Toda abertura vai para a auditoria" vira, para PDF, "O PDF abre com o seu nome no
    rodapé · toda abertura vai para a auditoria"; imagem mantém o texto de hoje. Para quem baixa
    (correspondente) o texto de hoje já diz marca d'água e fica;
  - `mensagemDoArquivo` (`:300-305`) ganha `DOCUMENTO_NAO_CARIMBAVEL`.
- Celular: o link "Abrir o PDF em outra aba" fica, agora sem risco. O aviso do correspondente ("Use
  'Baixar para enviar ao banco'") pode virar o mesmo link; proposta na pergunta 3.
- Pen: o texto da marca aparece em `F8krY6` (C03, `RB0YL`) e `w3h5D` (C07, `EZdkb`), "Marca d'água
  com seu nome no arquivo · toda abertura e download vão para a auditoria". Já é verdade para o
  correspondente depois desta task; **não muda**. Se o rodapé do corretor mudar, a B09 não desenha o
  visualizador (não achei nó), então nada a levar ao pen além do que a task 36 já lista.

## Fora do escopo

- Carimbar imagem na abertura (perderia zoom e giro da C03), ou marca d'água visual por cima da
  imagem no navegador.
- Cache do PDF carimbado (a marca muda a cada abertura, pelo `registroId`).
- pdf.js (decisão 7).
- Mudar o texto do download da C07, fora o papel por extenso se a pergunta 4 disser sim.

## Perguntas em aberto

1. **Texto da marca de abertura.** Proposta: "Aberto por Marina Souza (corretora) · 29/09/2026 14:32
   · DW Hub · registro <id>", no mesmo lugar e fonte do "Baixado por …". A decisão 7 sugeriu "Aberto
   por <nome> · <data> · DW Hub"; o `registro` é o que liga o arquivo vazado ao evento, e fica.
2. **PDF que não carimba:** recusar (proposta, 409 com texto) ou devolver o original com um evento
   `ABERTURA` marcado "sem carimbo"? Recusar mantém a regra "nada sai sem marca"; o custo é o
   correspondente não conseguir ver um PDF protegido por senha que o cliente mandou.
3. **No celular, o correspondente também ganha "Abrir o PDF em outra aba"?** Proposta: sim, ao lado
   de "Baixar para enviar ao banco"; ler no celular deixa de exigir download (que pede finalidade).
4. **Papel na marca por extenso** ("corretora", "correspondente") em vez de `CORRESPONDENTE`? Proposta:
   sim, nas duas marcas, sem gênero fixo ("corretor", "correspondente", "Dono"); é texto que sai para
   fora.

## Pronto quando

- **Usecase** (`AbrirArquivoDoDocumento.test.ts`, antes da implementação, com `MockCarimbador`):
  - PDF sai pelo carimbador, com `registroId` igual ao id do evento `ABERTURA` gravado e o verbo de
    abertura;
  - PNG/JPEG saem sem passar pelo carimbador, byte a byte iguais;
  - carimbador que lança → `DOCUMENTO_NAO_CARIMBAVEL`, e o teste diz o que ficou na auditoria;
  - falha do storage continua sem evento (teste de hoje).
- **`PdfLibCarimbador.test.ts`**: o texto de abertura sai "Aberto por …"; o de download continua
  "Baixado por …".
- **Rota** (`rotas.test.ts` ou o http test do módulo): 409 mapeado.
- **Site**: `Visualizador` com o texto novo (teste de componente) e e2e da B09 a 390 px
  (`e2e/documentos-do-corretor.spec.ts:406` já faz `page.route` da rota) conferindo o link e o texto.
- Medida: tempo de `AbrirArquivoDoDocumento` com um PDF de 20 páginas, local, na descrição da PR.
- O comentário do `Visualizador.tsx` não fala mais em pdf.js.
- `/revisar-pr` sobre o diff.

## Tamanho e dependências

Pequena para média (API pequena; o texto e o erro novo mexem em três telas). Não depende de outra
task. A task 46 (acessibilidade dos diálogos) mexe no mesmo `Visualizador`; sem conflito de regra.
