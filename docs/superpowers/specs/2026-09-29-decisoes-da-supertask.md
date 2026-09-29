# Decisões pendentes da supertask de 29/09

> Pedido do Gabriel, 29/09: "verifica o geral do repo e registra o que foi tomado; em caso de
> correções, siga o bom senso e a lógica". Para cada item: o que estava em aberto, o que o repo já
> dizia, a decisão, o porquê e o que foi feito (commit na branch `fix/decisoes-pendentes`) ou o que
> fica para depois. Onde um item batia com algo já decidido numa spec, a spec venceu, e está dito.
>
> Referências de linha são da `origin/main` em `75037b8` (PR #141), antes desta branch.

## Resumo

| # | Item | Decisão | Situação |
|---|---|---|---|
| 1 | Em que etapas entra simulação nova | Só em `DOCUMENTOS_RECEBIDOS` e `SIMULACAO`, antes do aceite | ✅ `2ca9c323` |
| 2 | "CPF já cadastrado" para cliente sem corretor | A API não separa; a tela manda falar com o Dono | ✅ sem mudança (a 1C já decidiu) |
| 3 | Corretor negocia pré-lançamento? | Não: só empreendimento publicado está à venda | ✅ `f803cd5a` |
| 4 | Painel Financiamento da B08 depois do contrato | O processo em conformidade segue no painel, com o PDF | ✅ `42b79b5e` |
| 5 | Índice de `evento_auditoria` por entidade | Entra, com a migration abaixo | ⏸ depois (exige migration) |
| 6 | Aba Histórico da C02 | Escopo decidido abaixo; é a task 19 do backlog | ⏸ depois (task) |
| 7 | PDF da B09 no celular do corretor abre em aba | Fica a aba; pdf.js não resolve; o caminho é abrir já carimbado | ⏸ depois (task) |
| 8 | "Último acesso" na Equipe | Vira "Última atividade" | ✅ `138cb7ee` |
| 9 | Aviso de desistência sem "Manter venda" | Não entra agora: a spec diz que é aviso sem estado | ⏸ depois (task, com o Gabriel) |
| 10 | `RegistrarInteresse` do app sem conferir `publicado` | Confere | ✅ `84038c24` |
| 11 | Itens 35, 42 e A6 | Já decididos e entregues | só registro |
| 12 | Resposta ao titular sobre com quem compartilhamos | Nomeia o banco: a sugestão traz "[nome do banco]" e o envio com ele é recusado | ✅ `5ffce82f` |
| — | B07 pré-marcando interesse não pronto | Já corrigido na #133 | só registro |

## 1. Em que etapas uma simulação nova pode ser registrada

**Em aberto.** `ProcessoCaixa.registrarSimulacao` aceitava qualquer etapa viva
(`financiamento/entities/ProcessoCaixa.ts:85-86`): pela URL da C04, o correspondente registrava
simulação em `AGUARDANDO_ASSINATURA`, `EM_ANALISE`, `INCONFORME`… O A5 sugeriu recusar a partir de
`DOCUMENTACAO_ENVIADA` e pensar no `INCONFORME`.

**O que o repo já dizia.**
- A tela do correspondente só oferece `CADASTRAR_SIMULACAO` em `DOCUMENTOS_RECEBIDOS` e `SIMULACAO`,
  com o comentário "simulação é registrada antes do aceite"
  (`hub/repositories/DrizzleLeiturasDoCorrespondente.ts:151,157-158`).
- A spec do Hub do correspondente: "Em `SIMULACAO` sobra refazer a simulação"
  (`2026-09-22-hub-correspondente-design.md:50,66`).
- A spec da simulação por PDF deixava o item em aberto até a etapa `AGUARDANDO_ASSINATURA` existir
  ("Quem criar a etapa decide", `2026-09-24-simulacao-pdf-caixa-design.md:47,62-65`) e lembrava que
  HUBC:72 e HUBC:193-194 não oferecem simulação nessa etapa (`:134-136`). A etapa existe desde a #93.

**Decisão.** Simulação nova só em `DOCUMENTOS_RECEBIDOS` e `SIMULACAO`. Recusada em
`AGUARDANDO_ASSINATURA` em diante, **inclusive em `INCONFORME`**.

**Por quê.** O aceite é do cliente sobre uma simulação: é em cima dela que ele assina o formulário
e que o correspondente envia ao banco. Uma simulação nova depois do aceite troca os números (parcela,
entrada) que o corretor e o app mostram sem novo aceite e sem voltar a etapa, e o processo seguiria
"aguardando assinatura" de um papel que já não bate. No `INCONFORME` vale o mesmo: a inconformidade é
do dossiê enviado, e o que se corrige é documento. Se o banco mudar as condições na análise, o certo é
voltar à simulação com novo aceite, e essa transição não existe no modelo (`TRANSICOES`,
`ProcessoCaixa.ts:17-26`). Quando aparecer um caso real, ela entra junto da task 03 (marcos de
`AGUARDANDO_ASSINATURA`), que já vai mexer nessa parte da máquina.

**Implementado** em `2ca9c323` (*a new simulation is registered only before the client accepts one*):
- `ProcessoCaixa.aceitaSimulacao` e `registrarSimulacao` recusando fora das duas etapas com
  `TRANSICAO_DE_PROCESSO_INVALIDA` (teste da entidade para as oito etapas);
- `IniciarPdfDaSimulacao` com a mesma trava, antes de o arquivo subir (antes só olhava se o processo
  estava vivo);
- teste de usecase: o "Salvar" que chega depois do aceite (outra aba) é recusado e a simulação aceita
  segue a vigente;
- a C04 diz por quê no passo do PDF ("depois do aceite do cliente não entra simulação nova"), em vez
  de "Tente de novo";
- a spec da simulação por PDF aponta para cá no item 4.

## 2. "CPF já cadastrado" para o cliente que ainda não tem corretor

**Em aberto.** Anexo B, item 23: o 409 `CLIENTE_FORA_DA_CARTEIRA` vale para o cliente de outro
corretor e para o que ainda não tem corretor. O A4 já trocou o texto para "CPF já cadastrado fora da
sua carteira. Fale com o Dono." (`site/lib/hub/cadastroDeCliente.ts:114`). Faltava decidir se a API
separa o "sem corretor".

**O que o repo já dizia.**
- Hub sem admin, decisão 5: "Cliente sempre tem corretor… Não existe 'lead sem corretor'"
  (`2026-09-23-hub-sem-admin-design.md:28`).
- Fase 1C: o 409 fora da carteira não diz nada do cliente, "nem de quem é"
  (`2026-09-23-hub-sem-admin-design.md:281-291`; `cliente/usecases/CadastrarCliente.ts:189-209`), e há
  teste que fixa o caso sem corretor (`CadastrarCliente.test.ts:261`).
- O cliente sem corretor só existe quando não havia corretor ativo, e ganha um na próxima vez que abre
  o app (`cliente/usecases/IdentificarCliente.ts:37-40`).

**Decisão.** A API **não** separa. A tela fica como o A4 deixou: "fora da sua carteira. Fale com o
Dono."

**Por quê.** Separar diria a quem digita um CPF se aquela pessoa tem corretor, o que a 1C decidiu não
dizer. E o passo seguinte natural ("então fica comigo") seria pior: um corretor que digita CPFs
ganharia clientes sem corretor e, com eles, os documentos do onboarding, sem ninguém decidir. Quem
redistribui cliente é o Dono (decisão 10), e ele vê todos os clientes (decisão 11). O caso é raro
pela decisão 5.

**Fica para depois (se aparecer):** o Dono não tem hoje uma ação de "dar corretor a este cliente"
(só a transferência da carteira inteira, `POST /equipe/:id/carteira`). Se o "fale com o Dono" virar
rotina, é essa ação que falta, na A04 do Dono.

## 3. O corretor pode negociar unidade de empreendimento não publicado?

**Em aberto.** Anexo B, item 24: a B10 lista empreendimento não publicado e deixa negociar unidade
dele.

**O que o repo já dizia.**
- `publicado` é o que o app do cliente mostra (#141, item 42; `estoque/usecases/index.ts:63-66`;
  `docs/specs/api-empreendimento-e-unidade.md:102-104`).
- O Dono chama o não publicado de **"Pré-lançamento"** (`site/components/hub/dono/Imoveis.tsx:15`,
  `Unidades.tsx:92`), e o formulário diz "Em pré-lançamento, até você publicar"
  (`FormularioDeEmpreendimento.tsx:128`).
- A troca de unidade da B08 já só oferecia empreendimento publicado
  (`corretor/conectadas/NegociacaoConectada.tsx:327`), pelo plano da fase 1E. A B10 e os usecases não.

**Decisão.** O corretor só negocia o que está publicado. Pré-lançamento fica fora da B10 e é recusado
nos usecases que escolhem unidade para um cliente.

**Por quê.** O empreendimento nasce não publicado e o Dono vai cadastrando unidades e valores; é a
publicação o gesto que diz "está valendo". Deixar o corretor bloquear unidade com valor ainda em
rascunho é o erro caro. A troca da B08 já seguia essa regra, e a B10 destoava dela. Um pré-lançamento
vendido só pela equipe, fora do app, é uma terceira situação ("à venda no Hub, fora do app"), que pede
uma coluna nova: fica para quando o Gabriel quiser, e a decisão aqui não a impede.

**Implementado** em `f803cd5a` (*the broker sells only published developments…*):
- `UnidadeRepository.findAVenda` (a unidade só se o empreendimento está publicado), usado por
  `RegistrarInteresseDoCorretor`, `IniciarNegociacao` (a unidade de um interesse antigo cujo
  empreendimento o Dono ocultou depois também não é bloqueada) e `TrocarUnidade` (pela URL passava);
  `AbrirNegociacaoDireta` passa pelos dois primeiros. Resposta: `UNIDADE_INDISPONIVEL`, como a unidade
  fora do estoque;
- B10: `GET /hub/admin/imoveis` devolve ao corretor só o publicado, nos cartões e nos indicadores, e
  `GET /hub/admin/imoveis/:id` de um pré-lançamento responde 404 a ele. O Dono segue vendo tudo;
- B07: o interesse em unidade de empreendimento oculto sai indisponível com o motivo "Fora de venda";
- o formulário do Dono diz que o pré-lançamento fica "fora do app e da venda", e a B10 vazia diz
  "Nenhum empreendimento à venda ainda. Quem cadastra e publica é o Dono." (antes mandava cadastrar
  o que podia já estar cadastrado; achado da revisão desta branch);
- o `seed-demo-correspondente` publica o empreendimento de demonstração.

Negociações já abertas em empreendimento que o Dono oculta depois seguem normalmente: ocultar não
desfaz bloqueio.

## 4. O painel Financiamento da B08 depois do contrato assinado

**Em aberto.** Achado 7 do E2E do percurso: depois do "Registrar contrato assinado" o painel mostrava
só "Contrato assinado." e o corretor perdia o correspondente, a parcela e o "Ver PDF"/"Baixar PDF" da
simulação.

**O que o repo já dizia.** A leitura tirava o processo `CONFORME` do painel quando a negociação
passava de `CONTRATO_ASSINADO` (`hub/repositories/DrizzleLeiturasDoCorretor.ts:757-762`), com teste
fixando "some depois dele" (`NegociacaoDoCorretor.test.ts:207`) e o E2E do percurso esperando o texto
(`e2e/percurso-da-reuniao.spec.ts:350`). O motivo registrado era só não mostrar o botão de contrato de
novo (`site/lib/hub/acoesDaNegociacao.ts:26-29`), e os botões já dependem da etapa da negociação.

**Decisão.** O processo em conformidade segue no painel depois do contrato e da entrega. Só a
negociação cancelada o tira.

**Por quê.** O PDF da simulação é o documento que o corretor mostra e reenvia ao cliente (spec da
simulação por PDF; fluxo do correspondente, item 4), e a dúvida do cliente sobre parcela não acaba
no contrato. Os botões do financiamento já estão presos à etapa da negociação (`acoesDaNegociacao`:
nada de contrato, sinalização, troca ou cancelamento depois do contrato), então o painel com dados não
reabre ação nenhuma.

**Implementado** em `42b79b5e`:
- a leitura (B08 do corretor e A06 do Dono, que usam a mesma consulta) mantém o `CONFORME` fora da
  negociação cancelada;
- `proximoPasso` só manda anexar ou reanexar antes do contrato: com o processo agora na leitura, um
  documento faltando depois do contrato trocaria o "Registrar entrega" por "Anexar documentos";
- testes: API (contrato, entrega e cancelada), `acoesDaNegociacao` (nenhum botão volta) e
  `proximoPasso` (com e sem o processo na leitura);
- o passo 14 do percurso passa a conferir correspondente, parcela e "Ver PDF" depois do contrato.

## 5. Índice de `evento_auditoria` por entidade

**Em aberto.** A C02 lê a trilha do processo por `entidade = 'processo_caixa' and entidade_id = …` e
não há índice que sirva: `evento_auditoria` só tem `(cliente_id, em)`, `(em)` e o parcial dos sinais
(`shared/db/drizzle/schema/auditoria.ts:43-54`). O próprio código registra o custo
(`hub/repositories/DrizzleLeiturasDoCorrespondente.ts:65-66`, review da #131).

**Conferido** no banco local: o `EXPLAIN` da consulta de `etapasDoProcesso` dá `Seq Scan on
evento_auditoria`; com o índice abaixo, criado dentro de uma transação desfeita com `rollback`, vira
`Index Scan Backward using evento_auditoria_entidade_idx`, e o `min(em)` do tempo de análise da C06
vira `Index Only Scan`.

**Decisão.** Entra o índice `(entidade, entidade_id, em)`. **Não foi criado aqui:** exige migration, e
migration nesta supertask passa pelo Gabriel.

**Migration proposta** (a `0044`, gerada pelo `drizzle-kit generate` a partir do schema):

```ts
// shared/db/drizzle/schema/auditoria.ts, no array de índices
/** A trilha de uma entidade (C02, C06, A06): sem ele, cada leitura varre a tabela. */
index('evento_auditoria_entidade_idx').on(table.entidade, table.entidadeId, table.em),
```

```sql
CREATE INDEX IF NOT EXISTS "evento_auditoria_entidade_idx"
  ON "evento_auditoria" USING btree ("entidade", "entidade_id", "em");
```

Notas para quem aplicar:
- o trigger append-only da tabela barra `UPDATE`/`DELETE`, não `CREATE INDEX`;
- o `drizzle-kit migrate` roda em transação, então não dá `CONCURRENTLY` por ele. A tabela ainda é
  pequena e o lock de escrita dura pouco; se crescer antes de a migration sair, aplicar à mão no
  pooler com `CREATE INDEX CONCURRENTLY` e deixar a migration com `IF NOT EXISTS` (como acima), para o
  `preDeployCommand` do Render passar por ela sem erro;
- nenhum código muda junto: as consultas já têm a forma que o índice atende.

## 6. Aba Histórico da C02

**Em aberto.** A #134 (A6) escondeu a aba (`site/components/hub/correspondente/Processo.tsx:43-47`)
até existir a leitura dos eventos do processo. É a task 19 do backlog (`docs/BACKLOG.md:71`), e a
spec da supertask pedia "a aba lê os eventos do processo" (`2026-09-29-supertask-…:172`).

**Decisão de escopo** (a task 19 nasce com ele):
- **Recorte:** os eventos cuja entidade é o processo, as simulações dele, os retornos dele e os
  documentos da negociação dele. **Fora:** cadastro do cliente, jornada e crédito (bureau), interesses
  e visitas, outras negociações, pedidos do titular, acessos a documento pedidos por outros
  corretores. É o mesmo princípio do recorte da negociação (`DrizzleLeiturasDasAbas.ts:124-146`),
  mais apertado: o correspondente trabalha o processo, não o cliente.
- **Quem vê:** o correspondente com o processo atribuído (o mesmo alcance da C02). Depois de uma
  redistribuição, o novo correspondente vê a trilha inteira do processo, inclusive o que o anterior
  fez: é o mesmo processo, e ele precisa saber o que já foi pedido ao banco.
- **O que cada linha mostra:** quando, quem (nome e papel) e o título da ação com a etapa, pelos
  rótulos da auditoria (`lib/hub/leituraDaAuditoria.ts`). **Nada de `dados` crus:** os motivos e as
  descrições livres (devolução, inconformidade) já aparecem nas abas Documentos e Retornos, com o
  contexto delas.
- **Leitura só:** abrir a aba não grava evento (a C02 já é `somente-leitura`).
- **Depende de:** nada para funcionar; convém entrar depois do índice do item 5, porque é mais uma
  leitura por entidade.

## 7. PDF da B09 no celular do corretor abre em outra aba

**Em aberto.** Abaixo de 900 px o visualizador troca o `iframe` por "Abrir o PDF em outra aba"
(N2, #138), e o leitor do navegador baixa e imprime o original sem carimbo e sem evento `DOWNLOAD`. O
comentário diz que é o mesmo risco aceito na #102 "até a decisão do pdf.js"
(`site/components/hub/Visualizador.tsx:133-145`).

**O que o repo já dizia.** Abertura e download são eventos distintos, e só o download sai carimbado
(`2026-09-16-documento-design.md:291-330`); o download carimbado é do correspondente (C07). No
desktop, o `iframe` do Firefox e do Safari já deixa salvar o original: foi o risco aceito na #102. A
abertura em aba registra `ABERTURA` como qualquer outra (`documento/usecases/ObterDocumento.ts`).

**Decisão.** Fica a aba. **Não** adotar pdf.js por este motivo.

**Por quê.** Os bytes já estão no aparelho em qualquer caminho: o visualizador baixa o arquivo pela
API (`/documentos/:id/arquivo`) e monta um `blob:`. O pdf.js só esconde o botão de salvar; não impede
print de tela nem o arquivo em memória, e custa uma dependência pesada (worker de ~1 MB) para parecer
controle. O controle que vale é o **carimbo nos bytes que saem da API**: um PDF aberto já com "Aberto
por <nome> · <data> · DW Hub" é rastreável aonde for, no celular e no desktop, com o `Carimbador` que
já existe.

**Fica para depois (task):** "Abrir documento já carimbado" — a rota do arquivo devolve o PDF
carimbado com a marca de abertura (imagem continua imagem, sem carimbo, para o zoom e o giro da C03),
sem migration. Pede o ok do Gabriel no texto da marca e custa CPU na API a cada abertura. Com ela, o
comentário do `Visualizador.tsx` deixa de falar em "decisão do pdf.js".

## 8. "Último acesso" na Equipe (A11)

**Em aberto.** A coluna "Último acesso" mostra o último evento da auditoria de que a pessoa é autora
(`hub/repositories/DrizzleLeiturasDoHub.ts:789`), não o último login.

**Decisão.** Renomear para **"Última atividade"**, na tela e no contrato da API
(`ultimaAtividadeEm`).

**Por quê.** É o que o dado é, e é o que serve ao Dono: saber se a pessoa está usando o Hub. O
`auth.users.last_sign_in_at` do Supabase mente de outro jeito (a sessão se renova por semanas sem
login novo), exigiria ler o schema `auth` ou a API admin a cada abertura da A11, e não existe no
banco local dos testes.

**Implementado** em `138cb7ee`: o campo e o rótulo, com teste da leitura. **Pen:** o nó da A11 ainda
diz "Último acesso"; atualizar o texto lá (a régua de fidelidade não roda nesta máquina).

## 9. Aviso de desistência sem "Manter venda"

**Em aberto.** O aviso de desistência só sai da visão geral do Dono quando a negociação deixa
`CONTRATO_ASSINADO` (`hub/repositories/DrizzleLeiturasDoDono.ts:48`). Se o Dono conversa com o cliente
e a venda segue, o aviso fica lá até a entrega.

**O que o repo já dizia.** Decisão 7a do Hub sem admin: "É aviso, não solicitação: não há fila,
estado nem aprovação" (`2026-09-23-hub-sem-admin-design.md:31`). E os diálogos novos da negociação
"entram no pen antes do código" (mesma spec, seção Telas).

**Decisão.** **Não entra agora.** Segue a spec: um "Manter venda" é uma decisão registrada sobre o
aviso, o que a 7a recusou de propósito, e o controle não existe no pen.

**Fica para depois (task, com o Gabriel):** se ele quiser, cabe sem migration: um usecase do Dono,
`ManterVenda`, que só grava auditoria (`manter_venda` na negociação, com motivo), e a consulta da A01
passa a esconder o aviso mais antigo que o último `manter_venda` da mesma negociação. Um aviso novo do
corretor depois disso volta a aparecer. Antes, o diálogo no pen.

## 10. `RegistrarInteresse` do app não conferia `publicado`

**Em aberto.** Achado do N6, ligado ao item 42: o `Tenho interesse` do app aceitava qualquer unidade
disponível (`interesse/usecases/RegistrarInteresse.ts:76`), inclusive de empreendimento oculto do app.

**Decisão.** Confere. É correção, não decisão de produto: o app não mostra o oculto (#141), então a
API não pode aceitar interesse nele.

**Implementado** em `84038c24`: `UnidadeRepository.findAVenda` (Mock e Drizzle) e o
`RegistrarInteresse` usando-o, com teste de usecase e um de integração contra o Postgres (o join com
`empreendimento`).

## 11. Já decididos, só registro

- **Item 35 (conformidade com correção aberta):** o Gabriel decidiu recusar. Entregue na #131:
  `ProcessoCaixa.registrarRetorno` recusa `CONFORMIDADE` com `CORRECAO_EM_ABERTO`
  (`financiamento/entities/ProcessoCaixa.ts:100-116`).
- **Item 42 (publicar/ocultar no app):** decidido manter o controle e fazer o filtro valer. Entregue
  na #141: o app lê o estoque com o token de cliente e vê só o publicado
  (`estoque/usecases/index.ts:63-71`, `EstoqueUsecases.test.ts:239`). Os itens 3 e 10 acima partem
  daí.
- **A6 (pendências visíveis):** a tabela da spec (`2026-09-29-supertask-…:158-172`) foi aceita e
  entregue na #134. O `historico-do-processo` ficou escondido, e o escopo dele é o item 6 acima.
- **B07 pré-marcando interesse que não está pronto, com `INTERESSE_NAO_ESTA_PRONTO` calado** (achado
  da revisão do A6): já corrigido na #133 (`fb54f599`). A API marca indisponível, com o motivo, o
  interesse fora de `UNIDADE_ESCOLHIDA`; a B07 só pré-marca opção disponível
  (`site/lib/hub/novaNegociacao.ts:51-59`) e o erro tem texto
  (`mensagemDaNovaNegociacao`). Conferido nos testes de `NovaNegociacao.test.ts` e
  `novaNegociacao.test.ts`; nada a fazer.

## 12. Resposta ao titular nomeia o banco

**Em aberto.** P2 do N4 no anexo B: a resposta sugerida de "com quem compartilhamos" (A16, pedido
`COMPARTILHAMENTO`) dizia "a Caixa Econômica Federal", fixo, como no P.O. 2.1
(`2026-09-23-pedidos-do-titular-design.md:169`). O financiamento não é sempre na Caixa, e a
sugestão afirmava um banco que podia não ser o do titular. A primeira correção (`53f4cfb3`, branch
`fix/textos-48-a-56`) trocou por "o banco que analisa o crédito do seu financiamento", que não erra
mas também não responde: a LGPD, art. 18, VII, dá ao titular o direito de saber **com quem** os dados
foram compartilhados, e "o banco" não é um nome.

**O que o repo já dizia.** A A16 abre o diálogo "Enviar resposta" com o texto sugerido num campo
editável (`PedidoDoTitularConectada.tsx`, `setTexto(d.respostaSugerida)`), e o que o Dono deixar ali
é o que sai (`ResponderPedido`, texto de 1 a 5000 caracteres). O Dono edita antes de enviar; não
existe envio automático da sugestão.

**Decisão.** A sugestão traz um lugar explícito para o nome, `[nome do banco]`
(`titular/objects/textos.ts`, `MARCADOR_DO_BANCO`), e o **envio** da resposta é recusado na API
enquanto o marcador estiver no texto, em qualquer caixa de letra: `ResponderPedido` lança
`RESPOSTA_SEM_NOME_DO_BANCO` (422) antes de abrir transação, e nada muda no pedido nem sai e-mail.
A A16 mostra no diálogo: _Troque "[nome do banco]" pelo banco que analisa o crédito deste titular
antes de enviar._

**Por quê.** Nenhum banco fixo serve (a Caixa pode estar errada), e a leitura do pedido não tem hoje
um banco confiável para preencher sozinha: o processo mais recente é da Caixa por construção
(`ProcessoCaixa`), mas a relação com outro banco, ou com mais de um, não está no modelo. Deixar o
genérico cumpre a letra do texto e falha a do direito. O marcador põe a pergunta na frente de quem
sabe a resposta, e a trava no envio (não só na tela) impede que ele chegue ao titular por descuido,
por qualquer cliente da API. O reenvio (`ReenviarResposta`) manda o texto já gravado, que passou
pela trava; a recusa (`RecusarPedido`) começa com o texto vazio e não herda a sugestão.

**Implementado** em `5ffce82f` (API: marcador, `faltaNomearOBanco`, erro e rota, com teste de
`textos` e de `ResponderPedido`) e em `41c6f9ff` (A16: mensagem do erro, com teste).

**Fica para depois:** se o processo passar a registrar o banco (hoje é sempre a Caixa), a leitura
do detalhe pode preencher o nome na sugestão, e o marcador fica só para o pedido sem processo.
