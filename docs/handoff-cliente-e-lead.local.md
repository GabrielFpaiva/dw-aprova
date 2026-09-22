# Cliente e Lead — handoff

**Branch:** `feat/cliente-e-lead` · **Task:** `API · Cliente e Lead` (86e34a8t5)
**Spec:** `docs/superpowers/specs/2026-09-08-cliente-e-lead-design.md`
**Plano:** `docs/superpowers/plans/2026-09-08-cliente-e-lead.md`

O que este documento tem que a spec e o plano não têm: as decisões tomadas durante a
execução, o que ficou de fora de propósito, e as três perguntas que não eram de código — as
três já respondidas pelo produto, e registradas aqui com a resposta no lugar da pergunta.

**Se você vai construir o app do cliente, leia antes de tudo a seção "REQUISITO DA TASK DO
APP".** É a única coisa aqui que é trabalho seu e ainda não está feita.

## O que entrou

Dois agregados novos — `cliente` e `lead` — com entidades, repositórios, oito usecases,
rotas HTTP e as tabelas. Mais o conserto de uma dívida: `jornada.cliente_id` era um uuid
solto, sem tabela por trás, e `IniciarJornada` recebia um `clienteId` que nada no sistema
gerava. Agora existe `IdentificarCliente`, que troca CPF por cliente, e a FK existe.

336 testes passando. Os de entidade, repositório e usecase rodam em modo `integration`
contra Postgres de verdade; os de middleware HTTP não tocam banco.

## ✅ A migration `0007` em produção — precondição verificada, pode subir

**A migration não aplicaria se `jornada` tivesse linha, e não existe backfill possível.** A
tabela `cliente` nasce vazia na mesma migration, então toda jornada existente viraria órfã.
E não daria para inventar os pais a partir dos filhos: `cliente.cpf` é `NOT NULL UNIQUE` e
`jornada` não carrega CPF. Inventar CPF placeholder também não seria saída: envenenaria a
chave única de que o `IdentificarCliente` depende.

A pergunta foi respondida pelo produto, e a resposta é a boa: **o banco de produção não tem
nenhuma linha em `jornada`.** A FK aplica sem incidente e não há decisão pendente aqui.

Fica registrado assim, e não apagado, porque isto é uma **precondição** e não uma verdade
permanente. Se a `0007` for aplicada depois de tráfego real ter entrado, a conta muda e a
consulta volta a valer:

```sql
select count(*) from jornada;
```

Diferente de zero, só há duas saídas honestas: truncar `jornada`, se for dado de teste, ou
decidir conscientemente o que fazer com cada linha. O ponto é que isso foi **conferido**, e
não presumido.

Dois detalhes para quem faz o deploy: o `ALTER TABLE ... ADD CONSTRAINT` final pega
`ACCESS EXCLUSIVE` em `jornada` enquanto valida — irrelevante no tamanho de hoje, não
irrelevante depois (o padrão então é `NOT VALID` + `VALIDATE CONSTRAINT`). E confirme que o
migrator do Drizzle envolve o arquivo em transação: um apply parcial deixaria `cliente` e
`lead` criadas com `jornada` sem o vínculo, e o `_journal.json` sem registro.

## 🔴 A feature está inerte para o corretor, e isso não é bug desta branch

`codigoCorretor` é aceito e validado pelo `IdentificarCliente`, mas **não é resolvido para
um usuário** — resolver código de corretor é da task de equipe, que não existe. Consequência
em cadeia:

- todo `cliente` criado pela API nasce com `corretor_id = NULL`;
- `escopoDe(CORRETOR)` devolve `CARTEIRA`, que não casa com ninguém;
- `GET /clientes` e `GET /leads` devolvem `[]` para qualquer corretor;
- desde a correção de escopo, o corretor também não abre, avança, libera nem encerra lead.

**Só `ADMIN_GERAL` enxerga e opera qualquer coisa hoje.** Isso é coerente — as duas
listagens já eram escopadas antes; o que a correção fez foi as escritas passarem a
concordar com a listagem que já vinha vazia. Mas significa que **a atribuição de carteira é
dependência de lançamento do papel de corretor**, não um detalhe.

Documente `codigoCorretor` como *aceito e hoje ignorado* para quem for construir o app, ou
o time vai integrar contra um campo que não faz nada.

## 🔑 O token do app, que mudou o contrato de `GET /jornada`

**Metade resolvida nesta branch — leia a outra metade logo abaixo.** `IdentificarCliente`
era público e devolvia um `clienteId` estável, e `ObterJornada` — público desde antes —
aceitava `clienteId` na query. Como CPF no Brasil é dado praticamente público, isso fazia do
CPF de qualquer pessoa a chave da jornada dela.

`POST /clientes/identificacao` agora devolve `{ clienteId, token, expiraEm }`, e
`GET /jornada` não aceita mais `clienteId` na entrada: lê quem é do
`Authorization: Bearer <token>`. Chamada sem token responde `NAO_AUTENTICADO`.

Para quem for construir o app:

| Coisa | Valor |
|---|---|
| Onde o token viaja | `Authorization: Bearer`, o mesmo header da sessão do Hub |
| Validade | 30 min, ajustável em `CLIENTE_TOKEN_TTL_SEGUNDOS` |
| Como renovar | chamando `POST /clientes/identificacao` de novo com o CPF |
| O que ele **não** é | sessão: não tem papel e não abre rota nenhuma do Hub |

Duas coisas seguram a troca de identidade nos dois sentidos: o `aud` do JWT (`cliente`), e o
segredo próprio `CLIENTE_TOKEN_SECRET` — não o `AUTH_JWT_SECRET`, que também assina a chave
`anon` do Supabase, e essa vai no front. **Em produção o `CLIENTE_TOKEN_SECRET` precisa ser
gerado; sem ele a identificação sobe 500,** de propósito: falhar calado aqui seria emitir
token sem assinatura de verdade.

## 🔴 REQUISITO DA TASK DO APP: hoje o CPF sozinho abre a jornada de qualquer um

**Prova de identidade além do CPF é requisito do onboarding do app do cliente, não desta
branch.** Decidido pelo produto: o token curto fica exatamente como está aqui, e a prova de
verdade — **um código enviado por SMS ou e-mail antes de o token ser emitido** — pertence à
task `App do cliente · Onboarding até criar a conta`, porque quem constrói o app é quem
desenha essa primeira tela.

Dito sem suavizar, porque é o que a task precisa saber: **saber o CPF de uma pessoa hoje é
suficiente** para chamar `POST /clientes/identificacao`, receber um token e ler a jornada
dela em `GET /jornada`. O que isso entrega a quem tem só o CPF:

- o **`estado`** da jornada — incluindo `BLOQUEADO_CORRETOR`, que significa que a análise de
  crédito barrou a pessoa, e `RECUSADA`, que significa que a pré-aprovação foi negada;
- o **`tipoRenda`**;
- **quantos documentos** ela enviou.

O token não fecha isso, e não deveria: ele prova que quem chama passou pela porta da
identificação, e a porta abre com CPF. O que fechou foi o `clienteId` na URL — a metade
"qualquer um lê a jornada de qualquer um sabendo o id dela". A metade "CPF não é segredo"
continua aberta.

**Face-ID e documento não cobrem este buraco.** As duas etapas são reais, mas são *estados
dentro* da jornada: elas barram **avançar**, não **ler**, e o token é emitido antes de
qualquer uma delas. Contar com elas aqui é ler errado a máquina de estados.

A exposição é limitada, e vale dizer o tamanho dela: não dá para ler documento, ver a foto,
nem avançar a jornada de ninguém. E **ninguém está em risco hoje**, porque `packages/app`
ainda não existe e nada trafega por aqui. Mas **isto tem que estar fechado antes de o app
subir**, e quem fecha é quem constrói o app — não é dívida que a API resolve sozinha depois.

## 🟢 Rate limit na rota pública de escrita — decidido e implementado

`POST /clientes/identificacao` é a única rota pública de **escrita** da API. CPFs válidos se
geram trivialmente, pelo algoritmo publicado dos dígitos verificadores, então sem limite
nenhum dava para encher a tabela `cliente` de fora. O produto decidiu limitar por IP agora.

- **Onde:** `criarRateLimit`, em `packages/api/src/shared/http/middlewares/RateLimit.ts`,
  aplicado **só nessa rota** pela opção `middlewares` do `Router`. `GET /jornada` também é
  pública, mas já exige o token curto, e o resto do Hub exige sessão — um limite global
  castigaria o corretor trabalhando pelo que um anônimo fez.
- **Como identifica o chamador:** o endereço que o **nosso** proxy anexou no
  `x-forwarded-for`, lido da direita para a esquerda, com `RATE_LIMIT_PROXIES_CONFIAVEIS`
  saltos confiáveis. Lista curta demais para a topologia cai para o endereço do socket,
  **nunca** para o item da esquerda, que é o que o próprio chamador escreve.
- **Configuração:** `RATE_LIMIT_MAX_REQUISICOES` (10), `RATE_LIMIT_JANELA_SEGUNDOS` (60),
  `RATE_LIMIT_PROXIES_CONFIAVEIS` (default 1 no código, **0** no `.env.example`, porque em
  desenvolvimento o `bun run dev` é um `Bun.serve` sem proxy nenhum na frente),
  `RATE_LIMIT_MAX_CHAVES` (10000). Recusa com `429` e `Retry-After`.
- **Como conferir a topologia:** no boot a API registra no log a configuração resolvida, e na
  primeira requisição registra o `x-forwarded-for` cru com a chave que ele virou. Duas linhas
  de log respondem "quantos proxies estão na frente?" sem ninguém precisar adivinhar.
- **O que ele segura:** uma origem só martelando a rota.
- **O que ele não segura:** atacante distribuído — botnet, pool de proxies residenciais, um
  `/64` de IPv6 — que troca de endereço a cada chamada. Limite por IP é atrito, não
  autenticação. O que fecha de verdade a criação de linha durável por anônimo é a prova de
  posse da seção acima.

Duas limitações a declarar, e não a esconder:

- **O contador vive no processo.** Duas instâncias da API são dois orçamentos independentes,
  e reinício zera todo mundo: o limite efetivo é `limite × instâncias`. Aceitável no tamanho
  de hoje; só some com contador compartilhado. Redis não entrou de propósito.
- **`RATE_LIMIT_PROXIES_CONFIAVEIS` maior que a topologia real INVERTE o limite.** Uma versão
  anterior desta seção dizia que ele "vira enfeite". Estava errado, e errado na direção que
  importa: não é que ele pare de proteger, é que ele passa a proteger o atacante e a punir o
  usuário. Reproduzido com topologia real de 1 proxy, `n = 2` e limite 2:

  ```
  ATACANTE (manda x-forwarded-for próprio, rotaciona o prefixo):
    req 1..5 → 200 200 200 200 200      (nenhum limite)
  USUÁRIOS LEGÍTIMOS DISTINTOS (não mandam xff; o proxy anexa o IP real de cada um):
    usuário 1..5 → 200 200 429 429 429  (cinco IPs distintos num balde só)
  ```

  Os dois ramos disparam ao mesmo tempo, em populações opostas: quem manda o próprio
  `x-forwarded-for` alonga a lista e é lido pelo que escreveu; quem não manda deixa a lista
  curta, cai no endereço do socket, que atrás de um proxy é o mesmo para todos. Errar para
  baixo é o oposto e é seguro: todo mundo num balde só, 429 cedo demais, ninguém solto.

  **Quem faz o deploy no Render tem que conferir quantos proxies ficam na frente da API** — e
  agora dá para conferir pelas duas linhas de log acima, em vez de lembrar.

## Decisões de modelagem — fechadas na revisão

Estavam abertas no corpo do PR; ficam registradas aqui como resolvidas.

- **Uma pessoa só.** Mantido. `cliente` nasce no CPF e nunca troca de registro; `lead` é o
  acompanhamento comercial de um bloqueio, apontando para ele. Tabelas separadas duplicariam
  CPF e nome, e fariam "recuperar um lead" virar cópia de dado entre tabelas.
- **`IdentificarCliente` segue separado do `IniciarJornada`.** O app faz duas chamadas:
  identifica, guarda o token, e só então inicia a jornada. Juntar mudaria o contrato do
  agregado `jornada`, e a ida-e-volta a mais não paga isso.
- **`RECUPERADO` só pela `liberar()`.** Mantido, e agora com o `CHECK` do banco por baixo.
- **O rastro na linha do `lead`** até `EventoAuditoria` existir. Mantido.

## 🟡 Decisões em aberto — ninguém decidiu ainda

Três coisas ficaram sem dono depois do merge do PR #24. Nenhuma trava nada hoje. Estão aqui
como observação, não como recomendação: quem tem o contexto para decidir é o time, não quem
escreveu isto.

### 1. `lock_timeout` no pool do banco — exposição criada por um conserto desta branch

O review encontrou um bug real: duas ações simultâneas no mesmo lead apagavam o rastro da
liberação — motivo, autor e data. O conserto foi travar a linha do lead na leitura, com
`FOR UPDATE` (commit `55ec3e5`).

O efeito colateral é que `packages/api/src/shared/db/drizzle/client.ts` não define
`lock_timeout` nem `statement_timeout`. Com o lock no caminho quente, uma transação que
travar segurando o lock faz as outras transições daquele lead esperarem indefinidamente, em
vez de falharem rápido.

As transações são curtas, então a janela é estreita. Mas a exposição é **nova**, criada por
esse conserto, e não existia antes dele.

O que pesa dos dois lados: definir um timeout global afeta todo o app, inclusive o
`empreendimento`/`unidade` que entrou pela `main` de outra pessoa — por isso não foi mexido
aqui. Quem for mexer em configuração de banco decide se vale, e com qual valor.

### 2. Prova de posse antes de emitir o token do app

Já está descrita em detalhe na seção **"REQUISITO DA TASK DO APP"** acima. Repetida aqui só
para a lista de decisões abertas ficar completa: a decisão é da task
`App do cliente · Onboarding até criar a conta` (ClickUp `86e34a903`), porque quem desenha a
primeira tela é quem tem o contexto.

**Pendente de registrar no ClickUp:** o comentário nessa task não foi postado porque a cota
diária de escrita da API do ClickUp estourou em 2026-09-09 (o bloqueio é global no token e
dura cerca de 24 h). Quem for postar pode partir do texto da seção acima.

### 3. Vercel — `Deployment was blocked` no PR #24

Registrado só para ninguém reinvestigar do zero. O check da Vercel ficou vermelho com
`Deployment was blocked`, que **não é erro de build**. Evidência de que não vem deste
trabalho: a rodada não tocou nenhum arquivo de `packages/site`, que é o que a Vercel publica
(`rootDirectory: packages/site`), e no commit anterior o mesmo check estava verde com
`Deployment has completed`.

É questão de plano/acesso da conta, e está sendo tratada fora do repositório.

## Achados reais que ficaram sem conserto, de propósito

| O quê | Por que ficou |
|---|---|
| `lead_estado_idx` não serve consulta nenhuma do código | Inofensivo, só não é o índice de que o código precisa |
| Todas as suítes truncam as mesmas quatro tabelas | Só é seguro porque o `bun test` roda os arquivos em série |
| `ObterJornada` só atende o cliente, nunca o Hub | Não existe rota do Hub para ler jornada; quando existir, o escopo do corretor entra ali |

### Consertados depois da primeira revisão

- **Rate limit em `POST /clientes/identificacao`** — saiu da lista acima e virou a seção
  "Rate limit na rota pública de escrita", que diz o que ele segura e o que não segura.
- **`CHECK` de rastro em `RECUPERADO`** — constraint `lead_recuperado_exige_rastro`, que
  nasce junto com a tabela `lead` na `0007`. A entidade já garantia; o banco passou a
  garantir também, porque a API fala com ele pela service role e um `UPDATE` fora do domínio
  passava batido.
- **Paginação em `ListarClientes` e `ListarLeads`** — `limite` (default 50, teto 200) e
  `offset`, com `ORDER BY created_at DESC, id ASC` nos dois repositórios. A ordem é parte do
  conserto: sem `ORDER BY` o Postgres não promete ordem nenhuma, e a página 2 podia repetir
  ou pular quem estava na 1.
- **`escopoDe` enumera os cinco papéis** e cai num guard `never`. Papel novo agora quebra a
  compilação em vez de estrear com a lista vazia.
- **`LiberarContinuacao` falha** quando o cliente não tem jornada para destravar:
  `JORNADA_NAO_ENCONTRADA`, 409, e a transação inteira volta atrás. A primeira revisão tinha
  decidido o contrário — só logar um aviso e liberar o lead assim mesmo, para não deixar o
  corretor sem saída. Estava errado: `RECUPERADO` é terminal, então o lead liberado no vazio
  nunca mais poderia ser liberado, e o cliente ficava travado para sempre sem volta possível.
  Falhar não grava nada, e a operação pode ser repetida depois que a inconsistência de dados
  for corrigida.
- **`FOR UPDATE` no `findById` com escopo** — a leitura de quem vai gravar trava a linha do
  lead. Sem ela, em READ COMMITTED, duas transições simultâneas liam o mesmo estado velho e a
  segunda gravação apagava a primeira: um `RegistrarContato` atrasado sobrescrevia o
  `RECUPERADO` com `CONTATO_PENDENTE` e zerava motivo, autor e data — a jornada destravada, o
  lead não recuperado, e o rastro perdido. O `CHECK` não pega isso, porque só vale para linha
  que *está* em `RECUPERADO`. `findByIdNoEscopo`, que é leitura pura, continua sem travar.
- **Comentário de `Lead.ts`** alinhado com o que a entidade faz.
- **Fallback de `insertOrFind`** lança `BaseError`, não `Error` cru com o CPF na mensagem.

## Duas mudanças no agregado `jornada`, que é de outra pessoa

Ambas sinalizadas no corpo do commit:

- **`4138a47`** — abre `BLOQUEADO_CORRETOR → PODE_CONTINUAR` e adiciona
  `liberadaPeloCorretor()`, com guarda de estado de origem. Sem isso a liberação manual não
  destravaria nada e a tela B03 mentiria para o corretor.
- **`83aaaf6`** — põe a guarda espelhada em `serasaLiberou()`. A aresta nova não era privada
  de quem a pediu: `serasaLiberou()` também pousa em `PODE_CONTINUAR`, então um callback
  tardio do Serasa desbloquearia uma jornada sem lead, sem motivo e sem autor.

Mais `8510fe9`, que semeia um `cliente` em três testes da `jornada` — a FK nova os quebrou,
porque inseriam jornada com `clienteId` inventado. Nenhuma asserção foi enfraquecida.

## Sobre o rastro de auditoria

Enquanto `EventoAuditoria` não existe, motivo, autor e data da liberação moram na própria
linha do `lead`. Continua **resistente a adulteração, não à prova dela** — o `CHECK` da
`CHECK` da `0007` garante que `RECUPERADO` tenha as três colunas preenchidas, e é isso: ele
não impede regravar o motivo, e `liberadoEm` segue sendo o relógio do servidor. O que ele
fecha é o buraco de virar `RECUPERADO` **sem** rastro nenhum, que era alcançável por
`UPDATE` fora do domínio. Rastro de verdade é o `EventoAuditoria`, que é de outra task.
