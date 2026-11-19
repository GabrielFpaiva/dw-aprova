# DW Aprova — estado do projeto

**Escrito em:** 2026-09-09, a partir de `main` em `cd59109`.
**Atualizado em:** 2026-09-23, a partir de `main` em `f0e185e`.
**Atualização parcial de 2026-10-20**: o que a task 31 entregou no app (seção 1, parágrafo da task 31) e o que a
frente 4 da task 29 pôs no código (seção 2, o agregado `identidade` na seção 3 e a seção 5).
**Atualização parcial de 2026-10-19**, a partir de `main` em `4e669d39`: só o que a frente 3 da task 29 mudou (o
`packages/app`, o deploy da API e a seção 5 sobre o app). O resto segue como estava em 23/09.
**Regra deste documento:** só entra o que foi verificado rodando comando ou lendo arquivo.
O que não deu para verificar está marcado como **não verificado**, não omitido.

**O que a atualização de 23/09 cobriu, e o que não cobriu.** Foram reconferidos lendo o
repositório: as seções 1 a 4 (onde as coisas estão, arquitetura, o que está implementado,
banco). A bateria de testes **não foi executada**, e a contagem de casos está marcada como
não verificada.

⚠️ **A seção 5 (problemas conhecidos) é de 09/09 e não foi reconferida item a item.** Vários
dos problemas descritos lá já foram resolvidos desde então — a task de equipe existe,
`CadastrarCliente` existe, o corretor tem carteira própria no Hub. Ao usar aquela seção,
confira contra o código antes de agir: ela descreve o estado de 09/09, não o de hoje.

---

## 1. Onde as coisas estão

| Coisa | Onde |
|---|---|
| Repositório | `GabrielFpaiva/dw-aprova`, privado |
| Clone local | `~/Desktop/cauet/dw-aprova-workspace/dw-aprova` — **não verificado**, é o caminho da máquina de quem escreveu em 09/09 |
| Branch principal | `main`, em `f0e185e` (23/09) |
| Board | ClickUp, GPC Tech > DW Aprova (pasta `901711177302`) |
| API em produção | Render, serviço `dw-aprova-z2lo` (`https://dw-aprova-z2lo.onrender.com`). **O Render publica a `main` sozinho a cada merge e não aplica migration.** `GET /version` mostra o commit no ar e quantas migrations o banco tem. A migration entra em produção **antes** do merge da PR que a usa (incidente de 19/10, no `BACKLOG.md`) |
| Site em produção | Vercel, só a `main` publica (`packages/site/vercel.json`) |
| App em produção | Vercel, `https://dw-aprova-app.vercel.app`, só a `main` publica (`packages/app/vercel.json`, com a CSP). Conferido em 19/10: responde 200 com a CSP do `vercel.json`. A API em produção estava em `4e669d39` com 73 migrations (`GET /version`). As rotas do app seguem fechadas (`APP_DO_CLIENTE_ABERTO=false`) |

O time são três pessoas: **Cauet Nunes** (o usuário), **Gabriel Fernandes** e **Pablo Rocha**.

### Armadilhas de ambiente desta máquina

Três coisas que parecem bug de código e não são:

```bash
# bun não está no PATH padrão. Sem isso, todo teste falha com
# "Cannot find package 'reflect-metadata'".
export PATH="$HOME/.bun/bin:$PATH"

# docker não está no PATH padrão (symlink quebrado de instalação por DMG).
# Sem isso, `supabase start` falha com LegacyDockerLifecycleInspectError
# MESMO com o Docker Desktop rodando.
export PATH="/Applications/Docker.app/Contents/Resources/bin:$PATH"

# psql, se precisar
export PATH="/opt/homebrew/opt/postgresql@15/bin:$PATH"
```

O lint só é válido rodado da **raiz do repositório**: `bun run lint`. Um `biome check`
escopado numa subpasta não é o mesmo check, e `assist/source/organizeImports` é diagnóstico
de **erro** que reprova o CI.

---

## 2. Arquitetura

Monorepo **Bun + Nx**. Três packages hoje:

```
packages/api     Bun + Hono + Drizzle, organizado por agregado
packages/site    Next (App Router) — landing pública E o Hub em /dwhub
packages/app     Vite + React + TanStack — o app do cliente (task 29, frente 3)
```

Em 09/09 o `packages/site` era só a landing. Hoje ele carrega o Hub inteiro: **25 páginas**
sob `/dwhub` e **28 telas conectadas** em `components/hub`, divididas em acesso,
administrador, corretor e correspondente.

**`packages/app` existe desde a #274 (16/10).** É o app do cliente: a entrada pelo CPF com o código do e-mail (#285),
a análise, o explorar, o detalhe e o registro de interesse (#284), sobre o esqueleto da #274 (sessão com uma
renovação por vez, cliente da API, guarda pela jornada, Storybook com a régua do app, Capacitor). Publicado na Vercel
em `https://dw-aprova-app.vercel.app`; o APK de teste é gerado à mão (`packages/app/README.md`, "APK de teste").
Como rodar, testar e publicar: `packages/app/README.md`. Sem `APP_DO_CLIENTE_ABERTO=true` as rotas de escrita do app
respondem 404, então ninguém usa o app em produção ainda.

**Task 31 (20/10).** O app ganhou as abas **Minha compra** (19 vazia, 19.1 interesse enviado, 20 negociação com o
corretor, os números e a linha do tempo) e **Perfil** (22, com o "Sair"), na barra de baixo `zr7Nu`; e **Meus
documentos** (20.1), pela lista que a API manda (`GET /meus-documentos`), com o envio da segunda leva pelo envio de
arquivo da 29 e a identidade devolvida voltando pelo corretor. O "Sair" tira o aparelho do push, encerra a sessão na API
(`POST /clientes/sessao/encerrar`) e apaga o cofre, e não deixa uma renovação no meio gravar o refresh de volta. O push
de visita (Android) está no código **desligado**: só liga com o APK gerado com `VITE_PUSH=true` e o Firebase do
Gabriel (task 30; `packages/app/README.md`, "Push de visita (Android)"). A Minha compra e a lista de documentos leem a
última negociação não cancelada, inclusive a do imóvel entregue (#305).

**Task 29, frente 4 (20/10): identidade pela Didit, pré-aprovação e conta.** Depois do código do e-mail, o cliente
confirma a identidade na 04A (documento e rosto pela Didit, em modal no app; a câmera no APK) e espera a decisão; com
ela, declara a renda, manda contracheques, extrato e comprovante pelo envio de arquivo e "Manda para a análise". O
corretor confere ou devolve cada documento no bloco "Pré-aprovação do app" do Hub; a pré-aprovação aprovada leva à
conta sem senha, e a recusada é ação explícita, com liberação depois da conversa. Enquanto a pré-aprovação não sai, a
negociação do cliente do app fica travada (`CREDITO_NAO_LIBERADO` com `motivo: 'PRE_APROVACAO'`). **Desligado em
produção** até o Gabriel pôr as três variáveis `DIDIT_*` no Render: sem elas o app fica no explorar com a faixa "Em
breve". **Desde 17/11 a Didit sai** (ficou paga): a identidade é conferida no celular, de graça, e liga com
`IDENTIDADE_NO_CELULAR=true` (`docs/identidade-no-celular.md`).

### Como um agregado é organizado

O molde é `packages/api/src/jornada/`. Cada agregado tem:

```
entities/       regra de negócio, com o .test.ts ao lado
objects/        value objects
enums/          estados e listas fechadas
errors/         DomainErrors e ApplicationErrors
usecases/       um arquivo por caso de uso, estendendo Handler
repositories/   token abstrato + Mock* + Drizzle*
handlers/       external.ts (app do cliente) e internal.ts (Hub)
registry.ts     wiring mock / integration / real
```

**Observação, não crítica:** `estoque` foge desse molde — todos os seus usecases moram num
`usecases/index.ts` único de ~400 linhas, em vez de um arquivo por caso de uso. Os outros três
agregados seguem o molde. Quem for mexer lá decide se vale alinhar.

### Autorização

Mora **no usecase, em um lugar só** — nunca em policy SQL. O `Handler` declara `papeis` (ou
`publico`), e isso vale tanto para HTTP quanto para job. RLS está ligada em toda tabela
(`.enableRLS()` sem policy) apenas como barreira contra credencial vazada, não como fonte da
verdade.

Papéis: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `ADMIN_IMOVEIS`, `ADMIN_GERAL`.

### Duas armadilhas do código que nenhuma ferramenta pega

**1. Import de token de DI.** `tsyringe-neo` injeta pelo tipo do construtor, o que depende de
`emitDecoratorMetadata` gerar `design:paramtypes` em runtime. A regra `useImportType` do Biome
converteria o import em `import type`, o metadata viraria `Object`, e a injeção quebraria com
`TypeInfo not known for "Object"`. **Nem `tsc` nem `bun run lint` pegam isso** — só quebra ao
subir a API. Por isso todo import de token carrega:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
```

**2. Modo de teste.** Todo teste com `TestBed` roda em `'integration'`, nunca em `'mock'`.
Motivo: `registerAll` usa `registerSingleton` e `TestBed.reset()` retorna cedo quando o modo é
mock — o repositório é o mesmo objeto em todos os `it` e o `Map` nunca é limpo, então o estado
vaza e os testes passam a depender da ordem. Sempre `tables: TABELAS` e `semearCorretores()`
de `@test/support`.

---

## 3. O que está implementado

Em 09/09: **341 testes, 0 falhas, 33 arquivos**, rodando `bun test` em `packages/api`.

Em 23/09 há **148 arquivos de teste** na API e **11** em `packages/site`, contados por
`find`. O **número de casos não foi verificado** — a última contagem registrada é a de
21/09, com 1147 na API (ver `sprint-atual.md`), e a bateria não foi executada nesta
atualização.

### Agregados

Eram 4 em 09/09. Hoje são **15**, mais o lado de leitura do Hub.

| Agregado | Estado |
|---|---|
| `jornada` | Máquina de estados do onboarding. Usecases: `IniciarJornada`, `ObterJornada` |
| `cliente` | A pessoa, do CPF em diante. `IdentificarCliente`, `ListarClientes`, `ObterCliente`, `CadastrarCliente` |
| `lead` | Acompanhamento de quem o Serasa bloqueou. `AbrirLead`, `RegistrarContato`, `LiberarContinuacao`, `EncerrarSemPossibilidade`, `ListarLeads` |
| `estoque` | Empreendimento e Unidade. Usecases (todos em `usecases/index.ts`): criar/editar/publicar empreendimento, criar/editar/listar unidade, bloquear/liberar unidade, histórico |
| `equipe` | Convite, papéis, código do corretor, redistribuição individual e em lote |
| `interesse` | "Tenho interesse", que não bloqueia unidade |
| `negociacao` | Etapa comercial, início com bloqueio de unidade, avanço |
| `solicitacao` | Troca e cancelamento pedidos pelo corretor, aprovados pelo administrador |
| `financiamento` | `ProcessoCaixa`, `Simulacao` e `RetornoCaixa` — **o agregado que a entrevista de 23/09 mais mexe**, ver `fluxo-do-correspondente-2026-09-23.md` |
| `documento` | Upload em duas etapas, revisão, acesso que expira, download carimbado |
| `visita` | Agendamento, reagendamento, cancelamento, desfecho e fila de lembretes |
| `notificacao` | Fila do Hub e e-mail por preferência, com marcar como lida |
| `rotina` | Rotinas periódicas por `pg_cron` |
| `titular` | Pedidos do titular (LGPD): fila com prazo de 15 dias e pausa, histórico append-only, correção com aviso ao correspondente e ao corretor, resposta por e-mail. Entrega 2: cópia dos dados em `dados.pdf` + `documentos.zip` carimbados, num bucket privado próprio, com link de 72 h só no e-mail e guarda de 7 dias apagada pela rotina diária. A entrega 3 (eliminação) espera o P.O. |
| `identidade` | Confirmação de identidade do app pela Didit (task 29, frente 4): `AbrirSessaoDeIdentidade`, `ConsultarSessaoDeIdentidade`, `ReceberAvisoDaDidit` e `AplicarDecisaoDaIdentidade` (a decisão entra na `Jornada` por `identidadeDecidida`, e o `Approved` grava o `RG_CPF` em PDF), mais `ConferirSessoesDeIdentidade` na rotina diária (consulta a sessão sem decisão há mais de uma hora e apaga a sessão e o User na Didit). A porta `ProvaDeVidaProvider` tem o adaptador da Didit, o Mock (só no e2e) e o `NaoConfigurada` (sem as variáveis). Tabela `prova_de_vida` (`0075`) |
| `hub` | Só leitura: um usecase por tela do Hub |

O molde continua sendo `packages/api/src/jornada/`. A observação de 09/09 sobre `estoque`
fugir do molde — todos os usecases num `usecases/index.ts` de ~400 linhas — **não foi
reconferida** nesta atualização.

### Banco

**19 migrations**, `0000` a `0018`, em `src/shared/db/drizzle/migrations` (eram 8 em
09/09). Além de `usuario`, `jornada`, `cliente`, `lead` e as de estoque, entraram as de
equipe, interesse, negociação, solicitação, financiamento, documento, visita, auditoria,
notificação e rotina. **O schema é definido só pelas migrations do Drizzle** —
`supabase/migrations` fica vazio de propósito e nada se cria pelo Studio.

Postgres local na porta **5437** (5432 e 5433 são de outros projetos). Ambiente local é o
Supabase CLI: `bun run stack:up`.

### Rotas

```
Públicas (app do cliente):
  POST /clientes/identificacao      CPF → { clienteId, token, expiraEm }   [rate limited]
  GET  /jornada                     identidade vem do Bearer token
  GET  /empreendimentos
  GET  /empreendimentos/:id
  GET  /empreendimentos/:id/unidades

Hub (exigem sessão):
  GET   /clientes                   paginada, escopada por papel
  GET   /clientes/:id
  GET   /leads                      paginada, escopada por papel
  POST  /leads
  PATCH /leads/:id/contato
  POST  /leads/:id/liberacao
  POST  /leads/:id/encerramento
  + as rotas de empreendimento/unidade em /empreendimentos-admin e /unidades
```

---

## 4. Decisões que já foram tomadas — não reabrir sem motivo

- **Uma pessoa só.** `cliente` nasce no CPF e nunca troca de registro. `lead` é o
  acompanhamento comercial de um bloqueio, apontando para o cliente. Tabelas separadas
  duplicariam CPF e fariam "recuperar um lead" virar cópia de dado entre tabelas.
- **`IdentificarCliente` é separado do `IniciarJornada`.** O app faz duas chamadas. Juntar
  mudaria o contrato do agregado `jornada`.
- **`RECUPERADO` só pela `liberar()`,** que exige motivo. O `registrarContato()` recusa esse
  destino — é o que impede recuperar lead sem rastro. Há `CHECK` no banco por baixo
  (`lead_recuperado_exige_rastro`).
- **De `SEM_POSSIBILIDADE` o lead é retomado primeiro, liberado depois.** Dois cliques, e é
  querido.
- **O escopo de visibilidade vale para leitura E escrita.** Um corretor não alcança lead de
  outro nem para ler nem para mutar; fora do escopo responde o mesmo que não existe, para o
  erro não revelar que o lead existe.
- **O rastro da liberação mora na linha do `lead`** até `EventoAuditoria` existir. É
  resistente a adulteração, **não à prova dela** — a API fala com o banco pela service role.

---

## 5. Problemas conhecidos e pendências

### 🔴 A feature está inerte para o papel CORRETOR

> **Desatualizado, mantido como registro.** A task de equipe entrou depois de 09/09, e o
> agregado `equipe` existe, com código de corretor, convite, papéis e redistribuição. O
> encadeamento abaixo descrevia o estado daquela data; confira no código antes de usar.

`codigoCorretor` é aceito e validado pelo `IdentificarCliente`, mas **não é resolvido para um
usuário** — resolver código de corretor é da task de equipe, que não existe. Em cadeia:

- todo `cliente` criado pela API nasce com `corretor_id = NULL`;
- `escopoDe(CORRETOR)` devolve `CARTEIRA`, que não casa com ninguém;
- `GET /clientes` e `GET /leads` devolvem `[]` para qualquer corretor;
- o corretor também não abre, avança, libera nem encerra lead.

**Só `ADMIN_GERAL` opera qualquer coisa hoje.** Atribuição de carteira é **dependência de
lançamento** do papel de corretor, não detalhe.

### 🔴 Saber um CPF é o bastante para ler a jornada de alguém

`POST /clientes/identificacao` recebe só o CPF e devolve um token; com ele, `GET /jornada`
responde o estado daquela pessoa — inclusive `BLOQUEADO_CORRETOR` (reprovado no Serasa) e
`RECUSADA`, além de `tipoRenda` e contagem de documentos.

**Por que o face ID não cobre isso:** face ID e conferência de documentos são estados *dentro*
da jornada. Eles controlam **avançar**, não **ler**. O token é emitido antes de qualquer um
deles, então quem chama a API direto não encontra nenhum no caminho.

Não vaza: os documentos, a foto, nem a capacidade de avançar a jornada de alguém.

Ninguém está exposto hoje: o `packages/app` já existe, mas a porta segue fechada (`APP_DO_CLIENTE_ABERTO=false`, ver
"Contenção atual" abaixo). A decisão está registrada como
requisito da task **`App do cliente · Onboarding até criar a conta`** (ClickUp `86e34a903`).

**Código antes do token (task 29, frente 1, #269, em produção desde 16/10):** a camada 3 existe na API.
`POST /clientes/identificacao` responde 202 sem token e manda um código de 6 dígitos ao e-mail; o token
só sai em `POST /clientes/identificacao/codigo`, com refresh de 30 dias (`/clientes/sessao/renovar`).
Completam o fluxo `/clientes/identificacao/contato` e `/reenviar`. O cliente do app fica sem corretor
até verificar, e trocar o e-mail revoga as sessões do app. Código e refresh só em hash (HMAC com pepper).

**Documentos da entrada (task 29, frente 2, #270, 16/10):** o onboarding do app segue a régua da primeira
leva do Hub (`documentosDeRendaNaEntrada`, em `documento/objects/Exigencias.ts`): 2 contracheques para a renda
formal e para as duas rendas, nenhum para a informal, que passa direto a "documentos completos" e vai explorar os
imóveis. O extrato do informal fica na segunda leva. O passo em que o cliente escolhe a renda no app ainda não tem
endpoint: vai com as telas do app (frente 3).

**Frente 3, o app (task 29, entregue em 19/10):** a PR A (#272) trouxe o aceite dos termos, a migration `0074`, a
jornada que nasce na verificação do código e a página `/termos` do site; a B (#273) o desenho das telas no pen; a C
(#274) o esqueleto do `packages/app`; a D (#285) a entrada; a E (#284) o explorar e o interesse, com o e2e na #287; a
F o passo a passo do APK e o registro. A linha da 29 no `BACKLOG.md` tem o detalhe, o que fica fora e o incidente da `0074` (19/10).
Para abrir aos clientes falta só ligar o `APP_DO_CLIENTE_ABERTO=true` no Render, decisão do Gabriel: os termos
(versão `2026-10`) foram aprovados pela DW em 19/10, e o `CORS_ORIGINS` já tem o domínio do app e `https://localhost`.

**Frente 4 (task 29, no código em 20/10):** a identidade pela Didit e a pré-aprovação, nas PRs #290 (spec e plano),
#294 e #306 (desenho), #292 (identidade na API, `0075_prova_de_vida`), #299 (pré-aprovação na API,
`0076_conferido_pelo_corretor`), #300 (adaptador da Didit e rotina), #301 (identidade no app) e #293 (envio de
arquivo), #314 (F2, pré-aprovação no app), #312 (G, Hub) e #313 (H, termos `2026-11` e este registro). Rotas novas:
`POST`/`GET /identidade/sessao` e `POST /jornada/renda`, `/jornada/analise` e `/jornada/conta` (app, atrás da porta),
`POST /webhooks/didit` (assinatura HMAC, fora da porta) e, no Hub, `GET /pre-aprovacoes`, `GET /pre-aprovacoes/:clienteId`,
`POST /pre-aprovacoes/:clienteId/recusa` e `/liberacao` e `POST /pre-aprovacoes/documentos/:id/conferencia` e
`/devolucao`. Os termos passam a `2026-11` (biometria e Didit); a identificação e o código aceitam ainda a `2026-10`,
para o app instalado antes da troca seguir entrando, e só a 04A exige a vigente (P17). O que liga: `DIDIT_API_KEY`,
`DIDIT_WORKFLOW_ID` e `DIDIT_WEBHOOK_SECRET` no Render, com `APP_DO_CLIENTE_ABERTO=true`. Desde 17/11, no lugar da
Didit, `IDENTIDADE_NO_CELULAR=true` e os termos `2026-12` (`docs/identidade-no-celular.md`).

**Contenção atual (task 52, camadas 1 e 2):** sem `APP_DO_CLIENTE_ABERTO=true`, as rotas de escrita do app,
a identificação inclusive, respondem 404 (`shared/http/middlewares/PortaDoApp.ts`). Sem token novo, a
leitura fecha junto. A porta continua fechada até o app existir; com a frente 1 o risco acima está
coberto para quando ela abrir.

### 🟡 Três decisões sem dono

As três estavam no `docs/handoff-cliente-e-lead.md`, apagado em 23/09 depois que a task
fechou. Ficam descritas aqui, que é onde ainda importam — o arquivo está no histórico do git
para quem quiser o contexto longo:

1. **`lock_timeout` no pool do banco** — o pool não define timeout. Com o `FOR UPDATE`
   introduzido no conserto do lost update, transação travada segurando o lock faz as outras
   esperarem em vez de falharem rápido. Exposição nova. Mexer afeta o app inteiro, inclusive
   `estoque`.
2. **Prova de posse antes do token** — a de cima.
3. **Vercel `Deployment was blocked`** — não é erro de build; a Vercel publica `packages/site`
   e o trabalho recente não tocou nada lá. É plano/acesso da conta, tratado fora do repo.

### ✅ Registrado no ClickUp em 23/09

O requisito de segurança do onboarding — saber o CPF de alguém basta para abrir a jornada
dela — **entrou na task `86e34a903`** em 23/09, como item de "O que fazer" e linha de aceite.
Ficou pendente desde 09/09, quando a cota diária de escrita da API do ClickUp estourou.

### Menores, documentados e deliberadamente não consertados

- `lead_estado_idx` não serve consulta nenhuma do código.
- Todas as suítes de integração truncam as mesmas tabelas — só é seguro porque `bun test` roda
  os arquivos em série.
- `ObterJornada` só atende o cliente, nunca o Hub.

---

## 6. Estado do board — **NÃO VERIFICADO**

Não consegui ler o ClickUp em 2026-09-09: a cota da API estava esgotada e o bloqueio derruba
leitura junto com escrita. **O que segue é o que se sabia antes, e precisa ser reconferido.**

- `API · Cliente e Lead` (`86e34a8t5`) — confirmado `concluído`, movido para "Sprint Atual".
- Tasks de Cauet que se sabia pendentes: `API · Financiamento Caixa`,
  `Hub · Visão do corretor (10 telas)`, e as regras/telas/testes do fluxo Caixa.
- Task do app: `App do cliente · Onboarding até criar a conta` (`86e34a903`), de Gabriel.

**Primeira coisa a fazer numa sessão nova: reconferir o board.** A cota deve ter voltado.

---

## 7. Branches e PRs

**PR aberto:**
- **#25** `docs: registrar as três decisões que ficaram em aberto` — só documentação.

**Branches remotas sem PR** (não investigadas):
`feat/video-e-fotos-dos-empreendimentos`, `fix/divida-tecnica-da-jornada`,
`fix/video-e-fotos-revisados`.

---

## 8. O que fazer a seguir

Em ordem, e a primeira não é código:

1. **Reconferir o board no ClickUp.** O estado da seção 6 é de ontem e a cota estava
   bloqueada. Sem isso, qualquer escolha de próxima task é chute.
2. ~~**Mergear o PR #25**~~ — de 09/09 e há muito resolvido; o repositório está na #54 e na
   #55 em 23/09.
3. **Postar o comentário na task `86e34a903`** sobre a prova de posse, com o texto que já está
   no handoff. A cota do ClickUp deve ter voltado.
4. **Escolher a próxima task pelo board**, não por este documento. Pelo que se sabia, as de
   Cauet eram o financiamento Caixa e as 10 telas do corretor — mas veja o item 1.

### Se a próxima for backend, o caminho já está pavimentado

Espelhe `packages/api/src/cliente/` ou `src/lead/`: entidade com teste antes, repositório
abstrato + Mock + Drizzle, um usecase por arquivo estendendo `Handler`, `registry.ts` com os
três modos, e `handlers/internal.ts` para as rotas do Hub. As duas armadilhas da seção 2 valem
sempre.

### Convenções que o CI cobra

- Domínio em **português** (`Cliente`, `EstadoLead`, `liberar()`); infraestrutura em **inglês**
  (`Handler`, `AggregateRoot`, `TestBed`). Texto de usuário sempre em português.
- **Commits em inglês.** Nunca o trailer `Co-Authored-By` — há hook que bloqueia.
- Teste antes da implementação, nas entidades e nos usecases.
- Biome: tabs, aspas simples, sem ponto e vírgula, trailing commas, largura 110.
