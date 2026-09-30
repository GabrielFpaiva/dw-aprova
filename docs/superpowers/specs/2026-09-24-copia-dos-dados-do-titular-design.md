# Pedidos do titular — entrega 2: cópia dos dados

> Desenhado em 2026-09-24. Task: [LGPD · Pedidos do titular](https://app.clickup.com/t/86e34a927).
> Continua a entrega 1 (`2026-09-23-pedidos-do-titular-design.md`, PR #63, já na
> `integracao/2026-09-24`). Respostas do P.O. que esta entrega cumpre: 4.1–4.4.
> Desenho do armazenamento aprovado pela orquestração (`dw-aprova-e1`) em 24/09.

## O problema

Na entrega 1, um pedido `COPIA` entra na fila, tem prazo e pode ser respondido — mas a resposta é
um texto escrito à mão. O titular pediu os dados dele, e o Hub não tem como juntá-los nem entregá-los.

O P.O. decidiu (4.1–4.4): **tudo**, inclusive quem acessou os documentos; **dois formatos**, um PDF
legível e um `.zip` com os arquivos; entrega por **link de validade curta** ao contato cadastrado,
**nunca anexo no WhatsApp**; os documentos saem **com marca d'água**.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde a cópia mora | **bucket privado próprio** (`SUPABASE_BUCKET_COPIAS`, padrão `copias-titular`), separado de `documentos` | aprovado pela orquestração; a cópia tem outro ciclo de vida (morre em dias) e não pode se misturar com o original, que é guardado por tempo indeterminado |
| Como sai | **só URL assinada** de validade curta, gerada a cada envio | o arquivo nunca tem URL pública; o link que vazar morre sozinho |
| Quanto tempo | o **arquivo fica 7 dias**; cada **link vale 72 h** | 72 h cobre um fim de semana; 7 dias deixam reenviar o link sem regerar a cópia (a orquestração pediu: reenvio gera URL nova, não arquivo novo, enquanto ele não expirou). *Aprovar os números.* |
| Quem apaga | **rotina diária** (`RodarRotinaDiaria`) remove do bucket o que passou de 7 dias e registra no histórico | apagar a **cópia** não contraria a guarda indeterminada: o original continua onde está |
| Dois arquivos | **`dados.pdf`** (leitura) e **`documentos.zip`** (os arquivos carimbados), cada um com o próprio link | é o "os dois" da 4.2; o PDF abre no celular sem descompactar nada |
| Marca d'água | o **`Carimbador`** da C07, com `nome: "Cópia do titular"`, `papel: "Pedido do titular"` e `registroId` = id do pedido | 4.4; o ponteiro do rodapé leva ao pedido que gerou a cópia, como o da C07 leva ao download |
| Zip | dependência nova **`fflate`** (MIT, sem dependências, só JS) | a API não tem biblioteca de zip; `fflate` compacta em memória sem tocar em disco. *Aprovar a dependência.* |
| PDF legível | **`pdf-lib`**, que a API já usa no carimbo | nada novo; um renderizador de texto simples (título, seções, pares rótulo-valor, tabelas curtas) |
| Onde se gera | **fora da transação** do pedido; e-mail **só depois do commit**, no molde da resposta da entrega 1 | aprovado pela orquestração; gerar e subir arquivo leva segundos e não pode prender conexão |
| Log e auditoria | **nunca** com conteúdo da cópia — só contagens (quantas seções, quantos arquivos) e o id do pedido | aprovado pela orquestração |
| Titular sem e-mail | o Hub **mostra o link** na A16 para quem atende copiar e mandar ao **telefone cadastrado** — o link, não o arquivo; registra o canal, como `SEM_EMAIL` na entrega 1 | 4.3 proíbe anexo no WhatsApp, não o link; sem isto, titular sem e-mail ficaria sem cópia. *Aprovar.* |
| Evento de sistema | `evento_pedido_titular.autor_id` passa a **aceitar nulo**, só para eventos da rotina (`COPIA_EXPIRADA`) | a expiração não tem pessoa por trás; inventar um usuário "sistema" seria pior |

## O que entra na cópia (4.1: "tudo")

O PDF tem uma seção por assunto, na ordem em que o titular viveu o processo. Cada seção diz
"nada registrado" quando vazia — seção sumida pareceria dado escondido.

| Seção | De onde vem | O que mostra |
|---|---|---|
| Cadastro | `cliente` | nome, **CPF inteiro** (é dele), e-mail, telefone, endereço, origem, renda declarada (tipo e valor, spec 2026-09-28), estado civil declarado (task 57), desde quando |
| Jornada no app | `jornada` | estado, tipo de renda, documentos enviados |
| Acompanhamento comercial | `lead` | estado, datas, motivo da liberação, origem e observação do "Novo lead" (task 18) |
| Interesses | `interesse` + unidade | imóvel (empreendimento · bloco · número), estado, datas, observação |
| Visitas | `visita` + `visita_historico` | data, local, desfecho, remarcações |
| Negociações | `negociacao` + `anotacao_da_negociacao` | imóvel, etapa, datas, corretor e correspondente (nome); as etapas personalizadas da linha do tempo, com autor e data (task 67) |
| Financiamento | `processo_caixa`, `simulacao`, `retorno_caixa` | etapa, protocolo, simulações (valores), retornos (tipo, descrição) |
| Documentos | `documento` | tipo, situação, origem, datas, nome original do arquivo |
| Quem acessou os documentos | `evento_documento`, `acesso_documento` | quem abriu e baixou, quando, com que finalidade; quem teve acesso concedido e até quando |
| Registro de ações | `evento_auditoria` onde `cliente_id` é o titular | a ação por extenso, quem fez (nome e papel) e quando — **sem** `dados` |
| Aparelhos | `dispositivo` | plataforma e data de registro — **sem** o token |
| Pedidos do titular | `pedido_titular` + histórico | tipo, datas, respostas enviadas — **sem** comentários internos |

**Fora da cópia, e por quê** (dito numa nota no fim do PDF): as notificações internas da equipe
(são mensagens entre funcionários, e o que elas registram já está em "Registro de ações"); os
comentários internos do pedido; os tokens de aparelho.

**Consultas ao Serasa** entram quando a task de consulta de crédito chegar à integração (a spec
dela já diz que o pedido de acesso inclui as consultas). Esta entrega deixa a seção pronta para
receber, e a lista de seções é um array, não um `if` por fonte.

O `.zip` leva os **arquivos dos documentos** que existem no storage (situação diferente de
`ENVIANDO` e `ABANDONADO`), cada um carimbado, com nome `NN-tipo-nome-original.pdf`.

## O fluxo

```
Pedido COPIA em EM_ANALISE
  └─ "Gerar cópia" (GerarCopiaDosDados)
       1. lê os dados (transação só de leitura)
       2. monta dados.pdf, baixa e carimba cada documento, monta documentos.zip   ← fora de transação
       3. sobe os dois ao bucket de cópias: copia/{pedidoId}/{geracaoId}.pdf|.zip  ← fora de transação
       4. transação curta: pedido.registrarCopia(chaves, expiraEm = agora + 7 dias) + COPIA_GERADA + auditoria
  └─ "Enviar resposta" (ResponderPedido, da entrega 1)
       · pedido COPIA exige cópia gerada e não expirada (COPIA_NAO_GERADA / COPIA_EXPIRADA)
       · o texto da resposta fica no histórico SEM os links
       · depois do commit: duas URLs assinadas de 72 h, anexadas ao e-mail abaixo do texto
  └─ "Reenviar link" (ReenviarLinkDaCopia), em RESPONDIDO
       · arquivo não expirou: URLs novas, e-mail de novo, LINK_REENVIADO
       · arquivo expirou: gera de novo (passos 1–4) e envia
Rotina diária
  └─ ExpirarCopias: copia_expira_em < agora → remove os dois objetos, limpa as chaves, COPIA_EXPIRADA
```

Se o upload do passo 3 der certo e a transação do passo 4 falhar, sobram objetos sem pedido: a
rotina também varre o prefixo `copia/` e remove o que não aparece em nenhum pedido e tem mais de
um dia.

## O modelo

`pedido_titular` ganha:

| Coluna | Observação |
|---|---|
| `copia_chave_pdf`, `copia_chave_zip` | as chaves no bucket de cópias; nulas quando não há cópia viva |
| `copia_gerada_em`, `copia_expira_em` | nulas junto com as chaves |

CHECK: as quatro são todas nulas ou todas preenchidas; só `tipo = COPIA` tem cópia.

`evento_pedido_titular.tipo` ganha `COPIA_GERADA`, `LINK_REENVIADO`, `LINK_COPIADO` e `COPIA_EXPIRADA`;
`autor_id` passa a aceitar nulo (só a rotina grava sem autor). `dados` de `COPIA_GERADA`:
`{ secoes, arquivos, bytes }` — contagens, nada de conteúdo.

## A API

| Usecase | Rota | Papéis |
|---|---|---|
| `GerarCopiaDosDados` | `POST /titular/pedidos/:id/copia` | `QUEM_ATENDE_O_TITULAR` |
| `ReenviarLinkDaCopia` | `POST /titular/pedidos/:id/copia/reenvio` | `QUEM_ATENDE_O_TITULAR` |
| `ExpirarCopias` | — (dentro de `RodarRotinaDiaria`) | `sistema` |

`ResponderPedido` passa a exigir a cópia viva em pedido `COPIA` e a anexar os links no e-mail. O
detalhe da A16 ganha `copia: { geradaEm, expiraEm, arquivos, bytes } | null`. As URLs para copiar
(titular sem e-mail) saem de `RegistrarLinkCopiado` (`POST /titular/pedidos/:id/copia/links`), que
as gera no momento e grava `LINK_COPIADO` — o detalhe nunca as devolve.

**Portas novas** (em `shared/`): `CopiaStorage` (`subir`, `urlAssinada`, `remover`, `listar`) com
`SupabaseCopiaStorage` e `MockCopiaStorage`; `MontadorDaCopia` (`pdf(dados)`, `zip(arquivos)`) com
a implementação `pdf-lib` + `fflate` e um mock. A leitura dos dados é
`LeiturasDaCopia.dadosDoTitular(clienteId)` — SQL direto, como as leituras do `hub/`.

**Erros:** `COPIA_NAO_GERADA` (409), `COPIA_EXPIRADA` (409), `COPIA_EM_PEDIDO_DE_OUTRO_TIPO` (409),
`COPIA_GRANDE_DEMAIS` (422, se o `.zip` passar de `MAXIMO_DA_COPIA_BYTES`, 50 MB).

**Auditoria:** `gerar_copia_do_titular` `{ secoes, arquivos }`, `reenviar_link_da_copia` `{}`,
`expirar_copia_do_titular` `{}` (autor `SISTEMA`).

## As telas

Pedido `COPIA`: a coluna esquerda da A16 ganha o painel **"Cópia dos dados"** — o que entra (as
seções), o estado (não gerada · gerada em DD/MM, expira em DD/MM · expirada), o botão "Gerar cópia"
e, no titular sem e-mail, os dois links com "Copiar". Em `RESPONDIDO`, "Reenviar link" no
cabeçalho. **O desenho vem do pen antes do código** — peço a vez no pen depois da aprovação desta spec.

## Testes

- Entidade: `registrarCopia` só em `COPIA` e `EM_ANALISE`; `COPIA_GERADA` sem conteúdo; expiração;
  reenvio de link não regera arquivo vivo e regera o expirado.
- `MontadorDaCopia` real (sem banco): o PDF abre no `pdf-lib`, tem as seções e "nada registrado"
  nas vazias; o zip abre no `fflate` com os nomes esperados.
- Usecases com `MockCopiaStorage` e `MockMontadorDaCopia`: ordem (subir antes do commit, e-mail
  depois), nada de conteúdo em auditoria/histórico, links só no e-mail, `COPIA_EXPIRADA`.
- `LeiturasDaCopia` no Postgres de teste: cada seção lê do dono certo e **não vaza de outro
  cliente** (um segundo titular semeado, cujo nada pode aparecer).
- `SupabaseCopiaStorage` entra na lista de ambiente (sem Supabase local), coberto pelo port e pelo
  mock, como pediu a orquestração.

## Fora de escopo

- Eliminação — entrega 3, esperando o P.O. (6.1, 7.1).
- Consultas ao Serasa — quando a task de crédito chegar.
- Portabilidade em formato estruturado (JSON/CSV) — o P.O. escolheu PDF e `.zip` (4.2).

## Aprovado pela orquestração (24/09)

1. **`fflate`**, pela API de streaming (`Zip` + `ZipDeflate`): cada documento é baixado, carimbado
   e alimentado no zip um por vez, e o zip sobe ao bucket como `ReadableStream` — o `FileBody` do
   storage-js aceita stream, e o `SupabaseDocumentoStorage` já sobe por `fetch` direto, onde
   `duplex: 'half'` resolve. Em memória fica **um documento por vez** (até os 10 MiB do teto de
   leitura), nunca o zip inteiro: um zip montado em memória com vários documentos derrubaria a
   instância do Render. Mesmo assim há teto total, `MAXIMO_DA_COPIA_BYTES`, com erro
   próprio `COPIA_GRANDE_DEMAIS` (422), como proteção se o stream não for honrado. **O teto
   acompanha o limite global de upload do projeto Supabase** e mora numa constante só: começou
   em 200 MB e desceu para **50 MB** (orquestração, 24/09), porque acima do limite global o zip
   morreria no upload com um `FALHA_NO_ARMAZENAMENTO` genérico em vez do erro que a tela explica.
   Se o limite do projeto subir (a mesma pergunta que está com o Pablo para o teto do #64), a
   constante sobe junto.
2. **`GUARDA_DA_COPIA_DIAS = 7`** e **`VALIDADE_DO_LINK_HORAS = 72`**, em constantes nomeadas.
3. **Titular sem e-mail:** a A16 mostra os links **só com a cópia viva**, e cada "Copiar" grava o
   evento `LINK_COPIADO` (autor, canal = telefone cadastrado, **sem a URL**) — usecase
   `RegistrarLinkCopiado`, que também gera as URLs naquele momento (o detalhe não as devolve prontas).
4. **`autor_id` nulo** com CHECK gerado pelo drizzle-kit: `autor_id is not null or tipo =
   'COPIA_EXPIRADA'`. O trigger append-only continua valendo.

## O que a implementação mudou (24/09)

- **Teto de 50 MB, não 200.** O `MAXIMO_DA_COPIA_BYTES` acompanha o limite global de upload do
  projeto Supabase (ver a seção de cima); acima dele o zip morreria no upload com erro genérico.
- **Assinar o link mora dentro do `entregarResposta`.** O storage fora do ar deixa a resposta
  `PENDENTE` para o reenvio, em vez de virar 500 de uma resposta já gravada. O `ReenviarResposta`
  de um pedido de cópia leva links novos, e exige a cópia viva (`COPIA_EXPIRADA`, 409, manda para o
  "Reenviar link").
- **"Reenviar link" só em `RESPONDIDO` e só com e-mail** (`TITULAR_SEM_EMAIL`, 422). O titular sem
  e-mail com a cópia vencida gera de novo pelo painel e copia os links outra vez.
- **Auditoria:** `reenviar_link_da_copia` leva `{ regerada }` (se a cópia vencida foi gerada de
  novo antes do envio), em vez de `{}`.
- **A rotina não depende do Supabase para nascer.** O `SupabaseCopiaStorage` lê o env no uso: sem
  bucket configurado, cada cópia conta como falha e o resto da rotina diária segue.
- **Varredura de órfãos:** `VarrerCopiasOrfas` (`somente-leitura`, sem auditoria) lista
  `copia/{pedidoId}/` e remove o que não é a cópia atual do pedido e tem mais de um dia. Roda
  depois da expiração, na mesma rotina.
- **Detalhe da A16:** `copia` traz também `expirada` e `secoes`; uma cópia já apagada pela rotina
  continua aparecendo, como expirada, a partir do último `COPIA_GERADA`.
- **Telas:** três frames novos no pen, `A16.9` a `A16.11`, no grupo `titular` do fidelity.

## No rebase final, depois do crédito (#65) entrar

- **Seção "Consultas de crédito" no `dados.pdf`.** Quando `consulta_serasa` estiver na base, a
  cópia ganha a seção com a data, o desfecho (`LIBERADO`, `BLOQUEADO`, `FALHOU`) e quem pediu —
  **nunca o payload do bureau**, que a tabela nem guarda. É o que a spec de consulta de crédito já
  promete ("o pedido de acesso inclui as consultas"), e a lista de seções já é um array para isso.
  Entra com teste de leitura no `LeiturasDaCopia.test.ts` (inclusive o de não vazar de outro
  titular) e com o título na lista do teste do montador.

## O que a review do #67 mudou (24/09)

- **Uma migration só, com cast.** O CHECK do autor compara `tipo::text = 'COPIA_EXPIRADA'`: o
  `drizzle-kit migrate` do deploy sobe todas as pendentes numa transação só, e o rótulo novo sem
  cast daria `55P04`. Separar em duas migrations não resolvia. No rebase final, as migrations desta
  branch são apagadas e geradas de novo (os `when` precisam ser maiores que os da integração).
- **Recusa e cópia.** Recusar um pedido de cópia descarta a cópia (o bucket é limpo depois do
  commit) e a recusa sai sem links; o `ReenviarResposta` só exige a cópia viva de pedido
  `RESPONDIDO`. Copiar links só em `EM_ANALISE` e `RESPONDIDO`.
- **Documento que não sai não derruba a cópia.** Sumido do storage, protegido por senha ou
  corrompido: fica fora do zip, e o `dados.pdf` ganha o bloco "Documentos que não entraram no
  documentos.zip", com o motivo e sem conteúdo. Por isso o zip sobe **antes** do PDF. Histórico e
  auditoria levam `faltaram` (contagem).
- **Resposta com cópia perto de expirar.** Faltando menos de 72 h, a resposta gera a cópia de novo
  antes de sair — o link não aponta para arquivo que a rotina vai apagar.
- `COPIA_GRANDE_DEMAIS` chega intacto do stream ao usecase; a varredura pagina a listagem do
  bucket; as leituras da cópia rodam numa transação só de leitura (`repeatable read`).
- **Pendência de deploy:** validar em staging o upload em streaming contra o Supabase Storage.

## Rebase final (24/09): consultas de crédito

Com o crédito (#65) na integração, o `dados.pdf` passou a ter **13 seções**: "Consultas de crédito"
entra antes de "Financiamento", com a data, o desfecho ("Crédito liberado para seguir", "Crédito
com restrição", "Consulta não concluída") e quem pediu — "Reconsulta automática do Hub" quando não
há autor. `consulta_serasa` não tem `cliente_id` (nasce antes do cliente): a leitura liga pelo CPF,
único em `cliente`. O `erro` fica de fora, e nada do bureau entra — a tabela não guarda. A migration
da cópia virou a `0033_copia_dos_dados`, gerada de novo em cima das da integração.
