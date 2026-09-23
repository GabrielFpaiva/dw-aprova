# Documento, acesso que expira e download registrado — design

**Task:** [API · Documento, acesso que expira e download registrado](https://app.clickup.com/t/86e34a8v1)
**Escrito em:** 2026-09-16 · **Branch:** `feat/documento`, saindo de `main`
**Revisado em:** 2026-09-23, depois da entrevista de fluxo
(`docs/fluxo-do-correspondente-2026-09-23.md`). A lista de tipos exigidos era provisória e
agora está fechada; o onboarding encolheu; e o PDF da simulação passou a ser um segundo
caminho de download, deliberadamente diferente do que esta spec desenha. As seções afetadas
dizem, no lugar, o que deixou de valer.

O arquivo do cliente e as garantias de LGPD em volta dele. Três agregados numa spec só porque
respondem à mesma pergunta em três tempos: `Documento` é o que existe, `AcessoDocumento` é
quem ainda pode ver, `DownloadDocumento` é quem já viu e para quê.

Pré-requisitos prontos: o bucket privado com URL assinada (`shared/storage`, entregue em
03/09) e a negociação (PR #28, na `main` desde 16/09), que carrega o `encerradaEm` de onde o
prazo de 30 dias conta — campo que a spec de `Negociacao` já deixou lá com esse nome e esse
propósito escritos no comentário da tabela.

`EventoAuditoria` ainda não existe — é da task `86e34a8w1`. Aqui vale o precedente de
`Usuario e equipe`: tabela append-only própria agora, migrada depois sem encostar em usecase.

Telas: `B09` (corretor anexa documento do WhatsApp), `C03` (correspondente revisa) e `C07`
(correspondente baixa, com LGPD).

## O que esta task cobre

Módulo `packages/api/src/documento/`, migration `0010`, rotas internas para o Hub e uma rota
externa para o app. Nenhuma tela — o Hub não tem rota `/dwhub` e `packages/app` não existe.

Cobre, por decisão de 16/09: a liberação de acesso pelo administrador, o checklist de tipos
exigidos, o contador de documentos da `Jornada` e a fila de correções do corretor.

Não cobre o aviso ativo da devolução, a retenção por prazo de guarda nem os pedidos do
titular. Cada um tem parágrafo próprio em "Fora de escopo".

## 1. Documento

Tabela `documento`:

| Coluna | Observação |
|---|---|
| `id` | também é a chave do objeto no storage |
| `cliente_id` | dono do documento. Não nulo |
| `negociacao_id` | **nulo** no onboarding, antes de existir negociação |
| `tipo` | `TipoDocumento` |
| `origem` | `APP` \| `WHATSAPP` |
| `situacao` | `ENVIANDO` \| `AGUARDANDO_REVISAO` \| `APROVADO` \| `DEVOLVIDO` |
| `nome_arquivo` | o nome do usuário, com acento à vontade |
| `content_type`, `tamanho_bytes` | |
| `tentativa` | 1 na primeira, +1 a cada reenvio depois de devolução |
| `anexado_por` | nulo quando veio do app: quem enviou foi o cliente |
| `revisado_por`, `revisado_em`, `motivo_devolucao` | |
| `enviado_em`, `created_at`, `updated_at` | |

### A segunda leva chega pelos dois caminhos, e `origem` já dá conta

A entrevista de 23/09 decidiu que os documentos da segunda leva chegam **tanto pelo corretor**
(cliente manda por WhatsApp, corretor anexa) **quanto pelo cliente no app**. O enum `origem`
já distingue os dois e a tela mostra de onde veio; nada muda no agregado por causa disso.

O que muda é a dependência: a metade do app espera `packages/app`, que não existe. A metade do
corretor funciona hoje, pela `B09`.

### O documento é do cliente; a negociação é só o relógio

A `B09` lista, na tela de um mesmo cliente, um documento de negociação anterior: *"Certidão de
nascimento · Negociação anterior encerrada em 02/08 · acesso expirou em 01/09 · Pedir ao
admin"*. Quem é dono, portanto, é o cliente. A negociação entra como o vínculo de onde o prazo
conta, e é nulável porque o onboarding acontece antes de qualquer negociação existir.

### A chave no storage é o id, não o nome do arquivo

Já está decidido e comentado em `shared/storage/DocumentoStorage.ts`: o Supabase Storage
recusa chave com caractere fora do ASCII, e `certidão.pdf` quebraria no primeiro dia de uso. A
chave é `documento/<id>`; o nome original vive em `nome_arquivo`, que é dado do agregado.

### Estados

```
ENVIANDO ──► AGUARDANDO_REVISAO ──► APROVADO
                       │
                       └──────────► DEVOLVIDO
```

`APROVADO` e `DEVOLVIDO` são terminais. Documento devolvido **não volta** para revisão: o
corretor anexa um arquivo novo, que nasce com `tentativa` incrementada. O devolvido fica na
tabela porque é ele que sustenta o *"2ª · a 1ª foi devolvida em 19/08"* da `C03`.

`motivo_devolucao` é obrigatório em `DEVOLVIDO`. Sem motivo, a `B09` mostra *"Devolvido"* e o
corretor não tem o que pedir ao cliente.

### "Aguardando envio do cliente" não é estado — é ausência de linha

A `B09` mostra *"Extrato bancário · Aguardando envio do cliente · Anexar"*: um tipo esperado
que ainda não tem arquivo. A tentação é criar a linha vazia no início da negociação e mudar
seu estado quando o arquivo chegar.

Não. O checklist é a diferença entre os tipos exigidos e os documentos vivos, calculada na
leitura. Linha placeholder faria o agregado nascer cheio de documento que não existe, com
`nome_arquivo` nulo, `tamanho_bytes` nulo e uma chave de storage apontando para o vazio — e
todo `ListarDocumentos` teria que filtrar isso para sempre.

O contador *"7 de 9 aprovados pelo correspondente"* sai da mesma conta.

### `ENVIANDO` é estado, e é o preço do upload direto

Ver a seção 5. A linha nasce `ENVIANDO` junto com a URL assinada e vira `AGUARDANDO_REVISAO`
quando o Hub confirma. Linha presa em `ENVIANDO` é upload que o navegador não terminou.

### O único parcial vale só onde há negociação

```
unique (cliente_id, tipo, negociacao_id) where situacao <> 'DEVOLVIDO' and negociacao_id is not null
```

Um documento vivo por tipo, por negociação. Duplo clique no botão anexar reproduz isso no
primeiro dia; a violação vira `DOCUMENTO_JA_ANEXADO`, não 500, pelo mesmo
`ehViolacaoDeUnicidade` com a constraint registrada em `shared/db/UniqueViolation`.

**O recorte `negociacao_id is not null` é a parte que quase passou batido.** O onboarding pede
documentos do *mesmo* tipo, em sequência, e um único sobre `(cliente_id, tipo)` recusaria o
segundo contracheque. Onde não há negociação não há checklist de tipos distintos, e sim uma
sequência; o índice fica de fora dela.

O raciocínio não mudou em 23/09, só os números: eram quatro contracheques para CLT e quatro
extratos para autônomo, e passam a ser **dois contracheques**, com o autônomo não mandando
extrato nenhum no onboarding. Continuam sendo do mesmo tipo, e o recorte continua sendo o que
permite isso.

De quebra, some a necessidade de `nulls not distinct`: o índice nunca vê nulo em
`negociacao_id`.

### `TipoDocumento`

Enum fixo, no molde do que a `Jornada` já faz com `DOCUMENTOS_EXIGIDOS`. **Três momentos com
exigências diferentes**, e não dois — a entrevista de 23/09 partiu a lista do processo em
duas levas:

- **Onboarding** (`origem = APP`, sem negociação): **dois contracheques** para quem tem renda
  formal. Quem tem renda informal **não manda documento nenhum aqui**: declara o valor da
  renda, e o extrato foi para a segunda leva.
- **Primeira leva** (antes da simulação): identidade (`RG_CPF`, e vale CNH), um comprovante de
  residência do mês atual ou de um dos dois anteriores, os dois últimos contracheques quando a
  renda é formal, e o valor da renda declarado.
- **Segunda leva** (depois da simulação, junto com os formulários): `FGTS`,
  `CERTIDAO_NASCIMENTO`, `CERTIDAO_ESTADO_CIVIL` e `EXTRATO_BANCARIO`, este último só para
  renda informal.

**A lista deixou de ser provisória.** A versão de 16/09 avisava que os 9 tipos precisavam ser
fechados com a DW, e que três deles eram suposição do que o MCMV costuma pedir. Foram
fechados:

- **`IMPOSTO_RENDA` sai do enum.** Palavras do Gabriel: "o imposto de renda n precisa de jeito
  maneira". Era suposição e não apareceu em nenhuma das duas levas.
- **`CARTEIRA_TRABALHO` fica, mas sai da checklist obrigatória** e passa a ser "quando
  aplicável" — quem é PJ não tem carteira, e cobrá-la travaria o processo dele.
- **`FGTS` era suposição também** (o docstring de `TipoDocumento.ts` marca os três), mas
  apareceu na segunda leva da reunião de 22/09. Fica confirmado, e por essa via.
- **As duas certidões continuam separadas e são pedidas sempre.** A dúvida era se
  `CERTIDAO_NASCIMENTO` e `CERTIDAO_ESTADO_CIVIL` duplicavam a mesma coisa, com uma ou outra
  valendo conforme o estado civil. Não duplicam: são as duas.

**`TipoRenda` ganha um terceiro caso.** Hoje o enum (`jornada/enums/TipoRenda.ts`) tem `CLT` e
`AUTONOMO`, e quem tem as duas rendas manda os dois conjuntos — contracheque e extrato.

⚠️ O terceiro valor quebra um `if` sem fazer barulho: `Jornada.telaAtual()` (linha 159) compara
com `TipoRenda.AUTONOMO` para desviar à tela de documentos do autônomo, e um valor novo cai no
`else` sem erro. O `tsc` não pega.

⚠️ **`DOCUMENTOS_EXIGIDOS` (`Jornada.ts:7`) e `QUANTIDADE_NO_ONBOARDING`
(`TipoDocumento.ts:36`) são os dois números que precisam cair de 4 para 2, e estão ligados só
por um comentário.** Mudar um e esquecer o outro passa no `tsc` e no lint.

A **validade do comprovante de residência passa a ser conferida pelo Hub**, e isso muda o
agregado: `Documento` não guarda data de emissão, e passa a guardar. Quem anexa preenche. A
versão de 16/09 deixava a conferência com o revisor, na mão.

**Decisão: o Hub recusa o anexo**, no momento em que ele é enviado, quando a data de emissão
cai fora da janela de três meses. Não avisa e deixa passar.

Por quê: o anexo é o **único momento** em que a pessoa que pode resolver — o corretor, com o
cliente do outro lado do WhatsApp — está com o arquivo na mão. Avisar e deixar seguir empurra
o problema para a revisão do correspondente, dias depois, quando pedir outro comprovante
custa uma pendência, uma notificação e um retorno ao cliente que já achava que tinha
terminado. Pior: a primeira leva poderia ser dada como completa com um documento inválido, e
é a completude dela que destrava a atribuição do correspondente e a simulação.

A recusa é do **anexo**, não do processo: nada trava, o corretor manda outro arquivo e segue.
É o mesmo espírito da validação de tamanho e de tipo, que já recusam no envio.

**Alternativa descartada: avisar e registrar.** Seria mais tolerante com o caso de borda —
comprovante emitido no limite da janela, ou data digitada errada por quem anexa — e não
bloquearia ninguém. Perde por deixar entrar leva incompleta disfarçada de completa. Se a
recusa se mostrar rígida demais na prática, o caminho de volta é permitir que o
correspondente aceite manualmente um comprovante fora da janela, e não afrouxar o anexo.

A lista mora em `documento/enums/TipoDocumento.ts` com a função `exigidosPara(negociacao)`, que
passa a receber também a leva e o tipo de renda. Se a DW mudar a exigência, muda um arquivo e
nada mais — em especial, nenhuma migration, porque o checklist não é linha de tabela. Isso
continua valendo, e é o que torna a mudança das levas barata.

Tudo nesta subseção está na task
[`API · Documentos em duas levas`](https://app.clickup.com/t/86e3cunh8).

## 2. AcessoDocumento

### A regra dos 30 dias é calculada, não guardada

Objeto `documento/objects/AcessoAoDocumento.ts`. A matriz inteira:

| Papel | Alcança |
|---|---|
| `ADMIN_GERAL` | sempre |
| `ADMIN_IMOVEIS` | **nunca** |
| `CORRESPONDENTE` | os documentos das negociações atribuídas a ele |
| `CLIENTE` | os seus |
| `CORRETOR` | ver abaixo |

O corretor, que é onde está a regra de LGPD:

1. Negociação aberta → alcança. *"Você vê estes documentos enquanto a negociação estiver
   aberta"*, `B09`.
2. Negociação encerrada há **≤ 30 dias** → alcança. O prazo conta de `negociacao.encerradaEm`.
3. Encerrada há **> 30 dias** → só com concessão viva em `acesso_documento`.
4. **Sem negociação** (documento do onboarding) → alcança enquanto for o dono da carteira do
   cliente. Decidido em 16/09: não há `encerradaEm` de onde contar, e contar 30 dias do upload
   fecharia o acesso no meio de uma análise da Caixa, que passa de dez dias. Reusa o
   `escopoDe()` de `cliente/objects/EscopoDeClientes`, que já responde "de quem é a carteira".

O `ADMIN_IMOVEIS` nunca alcança porque o `docs/dw-hub-infra-backlog.md` é explícito: *"Sem
acesso a clientes, CPF, documentos ou financiamento"*. Ele cuida de estoque.

**Nada disso é persistido, e é de propósito.** O `dw-hub-infra-backlog.md` prevê uma rotina
diária de "expiração de acesso a documento". Com a regra calculada na leitura não há o que
expirar: o prazo ou já passou ou não. A rotina diária sai da lista de `pg_cron`; o que
continua fazendo sentido lá é *avisar* que vai expirar, e isso é `Notificacao`.

### `acesso_documento` guarda só a concessão do administrador

Tabela `acesso_documento`: `id`, `negociacao_id`, `concedido_a`, `concedido_por`, `motivo`
(não nulo), `expira_em`, `created_at`.

Append-only, como a `redistribuicao`: sem `atualizar` e sem `apagar`. Revogar seria editar
linha de auditoria; quem não deve mais alcançar espera a concessão expirar. Nesta entrega, o
prazo da concessão é fixo em 30 dias a partir da aprovação. A leitura pega a concessão viva
de maior `expira_em`.

### A concessão é por negociação, não por documento

A `B09` põe o botão *"Pedir ao admin"* dentro de um documento, mas o que se libera é o acesso
àquele processo. Liberar arquivo por arquivo faria o administrador despachar nove pedidos do
mesmo cliente para responder a uma pergunta só — *"o corretor precisa mexer nesse processo de
novo?"*.

É o ponto mais fácil de contestar do documento. Se a DW quiser granularidade por arquivo, a
tabela ganha `documento_id` nulável e a leitura passa a preferir a concessão específica; nada
mais no desenho muda.

### O pedido reusa `Solicitacao`

Tipo novo `LIBERACAO_DE_ACESSO` em `tipo_solicitacao`. Aprovar grava a concessão em
`acesso_documento` **na mesma transação** da decisão.

A alternativa era uma segunda fila de pedidos, com sua própria tabela, seu próprio estado
pendente-aprovada-recusada e sua própria tela para o administrador. A auditoria do board em
08/09 acabou de desfazer exatamente esse tipo de taxonomia dupla, e a `Solicitacao` já tem
tudo de que este pedido precisa: motivo obrigatório na abertura, motivo obrigatório na recusa,
fila do administrador na tela 34 e `CancelarSolicitacao` pelo solicitante.

**O único parcial de `negociacao_id` onde `PENDENTE` não atrapalha, e vale dizer por quê:**
ele impede duas solicitações abertas na mesma negociação. Troca e cancelamento só existem em
negociação aberta; liberação de acesso só existe em negociação encerrada há mais de 30 dias.
Os domínios não se cruzam, então a restrição nunca recusa um pedido legítimo. Isso vira teste,
não comentário — um teste que abre troca e liberação na mesma negociação e afirma que a
segunda é recusada pela etapa, não pelo índice.

O que muda em `solicitacao`, e é pouco: `AbrirSolicitacao` ganha o ramo do tipo novo, que
exige negociação encerrada e acesso já expirado em vez de unidade disponível;
`AprovarSolicitacao` ganha o ramo que grava a concessão. `unidade_nova_id` continua nulo fora
da troca, como já está.

Na implementação, `solicitacao` declara o port `ConcessoesDeAcesso` e `documento` o implementa.
Assim a decisão da solicitação usa a regra dos 30 dias e grava a concessão sem importar a
entidade, o repositório ou o objeto de acesso do módulo `documento`.

## 3. DownloadDocumento

### Uma tabela, duas ações

As telas dizem *"toda abertura **e** todo download vão para a auditoria"*. São dois eventos
sobre o mesmo objeto, então é uma tabela com `acao`, não duas tabelas:

`evento_documento`: `id`, `documento_id`, `usuario_id`, `acao` (`ABERTURA` | `DOWNLOAD`),
`finalidade`, `descricao`, `em`.

`finalidade` e `descricao` são nulos em `ABERTURA`. Em `DOWNLOAD`, `finalidade` é obrigatória
e `descricao` é obrigatória quando a finalidade é `OUTRO` — as três opções da `C07` são
`ENVIAR_CAIXA`, `ANEXAR_EXIGENCIA` e `OUTRO`.

Port `EventoDocumentoRepository` com `registrar()` e `listarPorDocumento()`, sem `atualizar` e
sem `apagar`, palavra por palavra o precedente do `RedistribuicaoRepository`. A migration
instala `REVOKE UPDATE, DELETE` para as roles de Data API e triggers em `evento_documento` e
`acesso_documento`. Os triggers também barram a role `postgres`, dona das tabelas e usada
pela API, que não é limitada pelo próprio `REVOKE`.

### O carimbo obriga a API a servir os bytes

Decidido em 16/09. A `C07` promete o arquivo marcado com *"Baixado por Rodrigo Caldas · CPF
•••.712.•••-•• · 03/09/2026 09:51 · DW Hub"*. Carimbar é reescrever o arquivo, e reescrever
exige tê-lo — então o download deixa de ser URL assinada que o navegador segue sozinho e passa
pela API.

Três consequências, todas assumidas:

- **`DocumentoStorage` ganha `baixar(path)`**, que devolve os bytes e o content type. A porta
  continua sendo a única coisa que toca arquivo, que é o motivo pelo qual ela existe.
- **Entra `pdf-lib`** em `packages/api`, atrás de um port `shared/pdf/Carimbador` com `Mock` e
  `PdfLibCarimbador`. Port porque o teste do usecase não tem por que renderizar PDF; um teste
  só, o do carimbador de verdade, prova que o rodapé entra e o PDF continua legível.
- **A API passa a mover até 10 MB por download** — o teto que a `B09` anuncia. O comentário do
  `DocumentoStorage` já previu que a transferência pode pesar e diz o que fazer quando pesar:
  CDN na frente, ou outra implementação da porta.

**JPG e PNG viram PDF de uma página** com a imagem e o mesmo rodapé. A `B09` aceita os três
formatos, e foto de documento tirada no celular é o arquivo mais comum vindo do WhatsApp —
deixá-la sair crua abriria o buraco exatamente onde ele mais acontece. O correspondente manda
PDF à Caixa de qualquer jeito.

O CPF mascarado sai de `shared/objects/CPF.ts`, que ganha o método; o formato é o da tela,
`•••.712.•••-••`.

### 🔴 O PDF da simulação sai por outro caminho, e não é esquecimento

Tudo o que esta seção descreve — finalidade declarada, carimbo, PDF servido pela API — vale
para o **documento do cliente**. A entrevista de 23/09 criou um segundo caminho de download
que **não** passa por nada disso.

O corretor precisa mostrar a simulação ao cliente, e por isso alcança o PDF inteiro do
processo: abre ou baixa direto, **sem declarar finalidade e sem carimbo**. Só o registro na
auditoria. Palavras do Gabriel sobre quem alcança: "aberto para quem alcança o processo".

Está escrito aqui, ao lado do ritual, porque a tentação de uniformizar os dois é grande e
quem uniformizar vai achar que está consertando um esquecimento. A diferença tem motivo: o
documento do cliente **sai do ambiente controlado** para ir à Caixa, e é essa saída que o
carimbo registra; a simulação circula entre corretor e cliente o tempo todo, e o ritual ali
atrapalha mais do que protege.

O PDF da simulação não é um `Documento` — é filho do `ProcessoCaixa`. Ver
`2026-09-17-financiamento-caixa-design.md`, seção 7.

### O `Router` ganha uma saída de arquivo

Hoje `createRouter` termina sempre em `c.json(saida)`. Entra `RouteOptions.resposta:
'arquivo'`: quando declarada, a rota lê `{ bytes, nomeArquivo, contentType }` da saída do
usecase e responde com o corpo binário e o `content-disposition`.

O usecase continua puro e validado por Zod — `bytes` é `z.instanceof(Uint8Array)` no
`outputSchema`. A alternativa era devolver base64 dentro do JSON, que infla 10 MB em 13 e põe
a decodificação na mão de cada consumidor.

É a única extensão de `shared/http` desta task, e está declarada na rota, ao lado dela, como o
comentário de `RouteOptions.middlewares` argumenta que o específico de uma rota deve estar.

## 4. Usecases e rotas

Internas, do Hub:

| Usecase | `papeis` | Rota |
|---|---|---|
| `IniciarAnexo` | corretor da carteira, `ADMIN_GERAL` | `POST /documentos` |
| `ConfirmarAnexo` | idem | `POST /documentos/:id/confirmar` |
| `ListarDocumentosDoCliente` | escopo por papel | `GET /clientes/:id/documentos` |
| `ObterDocumento` | escopo por papel | `GET /documentos/:id` |
| `BaixarDocumento` | escopo por papel | `POST /documentos/:id/download` |
| `AprovarDocumento` | `CORRESPONDENTE`, `ADMIN_GERAL` | `POST /documentos/:id/aprovar` |
| `DevolverDocumento` | `CORRESPONDENTE`, `ADMIN_GERAL` | `POST /documentos/:id/devolver` |
| `ListarParaRevisao` | `CORRESPONDENTE`, `ADMIN_GERAL` | `GET /documentos/revisao` |
| `ListarDevolvidosDoCorretor` | `CORRETOR` | `GET /documentos/devolvidos` |
| `ListarEventos` | `ADMIN_GERAL` | `GET /documentos/:id/eventos` |

Externa, do app:

| Usecase | `papeis` | Rota |
|---|---|---|
| `EnviarDocumentoDoOnboarding` | `CLIENTE` | `POST /documentos/onboarding` (externa) |

O app e o Hub compartilham a mesma instância Hono. Se ambos registrassem `POST /documentos`,
o primeiro handler responderia sempre e o segundo não seria alcançado; por isso o onboarding
tem caminho próprio.

`ListarDocumentosDoCliente` é a `B09` inteira: os documentos vivos, o checklist derivado dos
tipos exigidos, a contagem de aprovados e, por documento, se o leitor ainda alcança e por quê.

`BaixarDocumento` é `POST` porque escreve — o evento — e porque carrega corpo, a finalidade.
`GET` com efeito e com corpo seria errado duas vezes.

`ListarEventos` é só do `ADMIN_GERAL`: a `C07` diz que a finalidade declarada fica *"visível ao
administrador"*, e é dele a auditoria.

**`/documentos/revisao` e `/documentos/devolvidos` se registram antes de `/documentos/:id`.** O
Hono casa na ordem de registro, e `:id` engoliria as duas — a fila do correspondente responderia
`DOCUMENTO_NAO_ENCONTRADO` para o uuid `"revisao"`. Vale um teste de rota, não só cuidado ao
escrever o `internal.ts`.

### `ListarDevolvidosDoCorretor` é a "tarefa", e é derivada

A `C03` promete que a correção *"vira tarefa para o corretor"*. `Notificacao` é da task
`86e34a8w1` e não existe, e inventá-la aqui recriaria a taxonomia dupla que a auditoria de
08/09 desfez.

O que entra: **documento em `DEVOLVIDO` cuja negociação é do corretor *é* a tarefa**, lida por
rota própria. A fila fica correta desde o primeiro dia e não precisa ser migrada quando
`Notificacao` nascer — o que falta é o aviso *ativo*, o e-mail e o push, e isso é da outra
task. Registrado em "Fora de escopo" com esse nome.

### O contador da `Jornada`

`Jornada.registrarDocumentoDeRenda()` existe, incrementa o contador e valida o tipo de renda —
e **nenhum usecase o chama**. Os únicos usecases de `jornada` hoje são `IniciarJornada` e
`ObterJornada`, então `documentosEnviados` é um número que ninguém alimenta e que
`ObterJornada` devolve zerado para sempre.

`EnviarDocumentoDoOnboarding` passa a chamá-lo, na mesma transação do insert do documento. É a
única mudança fora do módulo `documento` além das duas de `solicitacao`.

`Jornada.documentoEnviado()` é outra coisa — é o documento de identidade do passo da face, e
continua sem chamador. Fica fora desta task, anotado aqui para quem for procurar o par.

## 5. Upload: URL assinada, em dois passos

`IniciarAnexo` insere a linha em `ENVIANDO` e devolve `{ documentoId, uploadUrl, expiresAt }`.
O Hub envia o arquivo direto ao storage e chama `ConfirmarAnexo`, que confere que o objeto
existe e move para `AGUARDANDO_REVISAO`.

**O custo, dito com clareza: linha presa em `ENVIANDO` quando o navegador falha no meio.** É a
mesma janela que o `AceitarConvite` já documenta desde 09/09, e o dano aqui é menor — uma
linha órfã que nenhuma listagem mostra, contra uma conta órfã no Auth. Limpá-la é uma varredura
de `ENVIANDO` com mais de duas horas, que é o prazo que o Supabase fixa para o token de upload;
isso entra quando houver `pg_cron`, não agora.

> **Feito em 23/09** (`RecolherAnexoAbandonado`, na rotina diária). A implementação corrigiu o
> tamanho do problema descrito acima: **não era só uma linha órfã invisível.** `ENVIANDO` é uma
> situação viva, então a linha segurava a vaga de `documento_tipo_vivo_unico`, e o `IniciarAnexo`
> só reaproveita a linha quando o arquivo novo bate em nome, tipo e tamanho. No retry real — a
> pessoa escaneia de novo — a resposta era `DOCUMENTO_JA_ANEXADO`, e aquele tipo ficava travado.
>
> A varredura marca `ABANDONADO`, situação nova e não-viva, e **não toca no arquivo do Storage**:
> o prazo de guarda é decisão de LGPD ainda em aberto. `ABANDONADO` não reusa `DEVOLVIDO` porque
> devolvido significa que alguém revisou e recusou, carrega revisor e motivo, e a B09 o mostra
> como "Corrigir" — diria ao corretor que recusaram um arquivo que ninguém viu.

A alternativa era a API receber o arquivo por multipart, o que mataria a janela e seria
simétrico ao download. Foi recusada porque exigiria uma **segunda** extensão do `Router` — o
`montarEntrada` lê `c.req.json()` — e porque a URL assinada de upload já existe, já está
testada e é o caminho que o app vai usar de qualquer forma.

O download não teve essa escolha: ele *precisa* passar pela API, por causa do carimbo.

## 6. Erros

`DomainErrors`, lançados pela entidade:

- `TRANSICAO_DE_DOCUMENTO_INVALIDA` — origem e destino no payload
- `MOTIVO_DE_DEVOLUCAO_OBRIGATORIO`
- `FINALIDADE_EXIGE_DESCRICAO`

`ApplicationErrors`, com o status que o handler mapeia:

- `DOCUMENTO_JA_ANEXADO` — 409
- `DOCUMENTO_NAO_ENVIADO` — 409, confirmar anexo cujo objeto não está no storage
- `ACESSO_AO_DOCUMENTO_EXPIRADO` — 403, e é diferente de `NAO_AUTORIZADO`: a `B09` mostra
  *"acesso expirou em 01/09 · Pedir ao admin"*, que é uma tela com saída, não um 403 seco
- `TIPO_NAO_EXIGIDO` — 409, anexar tipo fora do checklist da negociação
- `NEGOCIACAO_NAO_ENCERRADA` — 409, pedir liberação de acesso que ainda vale
- `DOCUMENTO_NAO_ENCONTRADO` — 404

## 7. Testes e validação

Teste antes da implementação nas entidades e nos usecases, como o `CLAUDE.md` manda. Mock e
Drizzle por repositório, com o contrato compartilhado testado nos dois, e os mocks copiando na
escrita e na leitura pelo caminho do `restore`.

Os que merecem ser nomeados:

1. **`AcessoAoDocumento`, a matriz inteira**, com a fronteira exata dos 30 dias: dia 30 alcança,
   dia 31 não. É a regra de LGPD do produto; se um teste desta spec sobreviver a um refactor
   futuro, que seja este.
2. **`Documento`, a máquina de estados**, incluindo que devolvido não volta e que a tentativa
   incrementa a partir do devolvido anterior.
3. **Integração, corrida no anexo:** dois `ConfirmarAnexo` do mesmo tipo na mesma negociação,
   contra o Postgres da 5437. Um vence, o outro recebe `DOCUMENTO_JA_ANEXADO`. Mock não arbitra
   corrida.
4. **Integração, o `REVOKE`:** `UPDATE` e `DELETE` em `evento_documento` pela role da API são
   recusados pelo banco. Sem este teste, o append-only é uma promessa de comentário.
5. **Integração, contracheques repetidos:** o onboarding aceita mais de um documento do mesmo
   tipo sem negociação. É a prova do recorte do índice parcial, e o teste que teria pego o erro
   que esta spec quase cometeu. Eram quatro; passam a ser dois, e o teste tem que afirmar o
   número **literal**, não a constante — afirmar `QUANTIDADE_NO_ONBOARDING` passaria por acaso
   se alguém mudasse a constante sem querer.
6. **O carimbador de verdade:** um PDF e um JPG entram, dois PDFs saem, ambos com o rodapé, e o
   texto original do PDF continua extraível.
7. **Troca e liberação na mesma negociação**, provando que o único parcial de `solicitacao`
   nunca recusa um pedido legítimo — a segunda é recusada pela etapa, não pelo índice.

Migration `0010`: três tabelas, o índice único parcial, `REVOKE` e triggers append-only em
`evento_documento` e `acesso_documento`, o valor novo em `tipo_solicitacao` e RLS ligada em
todas, como as anteriores.

## 8. Ordem de implementação

1. `TipoDocumento` e `AcessoAoDocumento` — o objeto de acesso primeiro, porque é a regra que
   todo o resto consulta e a única que não depende de nada ainda não escrito.
2. `Documento`: entidade, repositórios, migration.
3. Anexo e revisão — `IniciarAnexo`, `ConfirmarAnexo`, `Aprovar`, `Devolver` e as listagens.
4. `evento_documento`, o `Carimbador`, a saída de arquivo no `Router` e `BaixarDocumento`.
5. `EnviarDocumentoDoOnboarding` e o contador da `Jornada`.
6. `LIBERACAO_DE_ACESSO` em `solicitacao` e a concessão.

Os passos 1 a 3 se provam sozinhos e entregam a `B09` e a `C03` inteiras. Se o recorte
precisar encolher no meio do caminho, o corte natural é depois do 4: `C07` com carimbo e
auditoria fecha a promessa de LGPD, e o que sobra — contador e liberação — não bloqueia tela
nenhuma.

## Fora de escopo, registrado

- **Aviso ativo da devolução** — e-mail e push quando o correspondente devolve. A fila do
  corretor existe e está correta; o que falta é alguém avisar sem ele olhar. Task `86e34a8w1`.
- **Rotina diária de expiração** — desnecessária, porque a regra é calculada na leitura. O que
  faz sentido em `pg_cron` é avisar *antes* de expirar, e depende de `Notificacao`.
- **Varredura de `ENVIANDO` órfão** — depende de `pg_cron`, item 10 do backlog de infra.
- **Prazo de guarda e eliminação** — o `dw-hub-infra-backlog.md` registra a decisão consciente
  de não apagar nada até a DW definir a política com quem responde pelo tratamento. Apagar cedo
  quebra o processo: exigência da Caixa obriga a reenviar arquivo.
- **Pedidos do titular** — acesso, correção e eliminação, com prazo de resposta. Mexe em
  `Documento` e em `Cliente`, e o backlog de infra já pede que seja decidido antes.
- **O arquivo que ficou no celular do corretor.** O documento passou pelo WhatsApp e o Hub não
  tem como apagá-lo de lá. O que dá para fazer é registrar a origem, que `origem = WHATSAPP`
  faz, e orientar, que a `C07` faz com *"Apague o arquivo do seu computador depois de enviar à
  Caixa"*. Não é uma pendência técnica: é o limite do que o produto alcança, e está escrito aqui
  para não ser confundido com esquecimento.


## Revisão da PR #30 — 18/09/2026

Os onze apontamentos da revisão foram confirmados e corrigidos:

- **Upload em duas etapas no onboarding:** `POST /documentos/onboarding` cria `ENVIANDO` e
  retorna a URL, sem alterar o contador. Depois do PUT, o cliente chama
  `POST /documentos/onboarding/:id/confirmar`, usando seu token de cliente. A confirmação
  verifica dono, origem, tamanho e MIME reais; grava `AGUARDANDO_REVISAO` e incrementa a
  jornada na mesma transação. Repetir a confirmação não conta duas vezes. O endpoint interno
  de confirmação fica restrito aos anexos de negociação.
- **Concorrência:** confirmação trava documento e jornada com `SELECT FOR UPDATE`.
  Aprovar/devolver trava o documento; aprovar/recusar/cancelar trava a solicitação antes de
  qualquer concessão ou efeito no estoque. Testes contra PostgreSQL verificam um único
  vencedor e ausência de concessões duplicadas.
- **Fila de revisão:** correspondente recebe somente documentos das negociações atribuídas
  a ele; o filtro antecede a paginação. Administrador geral mantém a visão global.
- **Checklist:** recebe os documentos do mais recente para o mais antigo e preserva o primeiro
  documento vivo de cada tipo.
- **Arquivos:** PDF, PNG e JPEG (`image/jpeg` ou `image/jpg`), até 10 MiB. Ambos os schemas de
  início validam a declaração; a confirmação consulta os metadados do objeto real, incluindo
  correspondência com o tamanho declarado. Download limita a leitura a 10 MiB também para
  objetos antigos. A migration `0011` atualiza o bucket `documentos` de instalações Supabase
  existentes; `supabase/config.toml` configura instalações novas. Se o ambiente usa outro
  nome em `SUPABASE_BUCKET_DOCUMENTOS`, aplicar os mesmos limites naquele bucket.
- **Retomada:** repetir o pedido com os mesmos metadados reutiliza a intenção `ENVIANDO`
  e assina outra URL. A URL não permite sobrescrever arquivo já enviado. Documento confirmado
  ou metadados diferentes respondem `DOCUMENTO_JA_ANEXADO`; não criam outra tentativa.
- **Auditoria:** finalidade `OUTRO` exige descrição após remover espaços nas pontas; texto
  em branco é recusado e a descrição gravada já vem normalizada.
- **Carimbo:** quebra linhas conforme a largura visível, preservando nome e id do registro.
  Imagens são centralizadas em A4; PDFs pequenos ganham espaço para o rodapé. Testes verificam
  as coordenadas do texto, além de sua presença nos bytes.

A varredura de intenções órfãs continua no backlog de infraestrutura; a retomada de um
pedido abandonado já funciona sem depender dela.
