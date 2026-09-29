# 52 · Segurança · Emissão do token de cliente — design

> Veio do "Fora desta PR" da #141 (N6, item 42): "Risco aceito: o token de cliente sai para qualquer
> CPF válido, então o catálogo publicado, com preço, pode ser raspado" (`docs/BACKLOG.md:172`). O
> mesmo risco, pelo lado da jornada, já estava registrado em `docs/estado-do-projeto.md:227-241`
> ("Saber um CPF é o bastante para ler a jornada de alguém") e como requisito da task 29 do backlog
> (App · Onboarding até criar a conta, ClickUp `86e34a903`: prova de posse antes do token).
>
> **Proposta, não implementada.** Dono sugerido: Gabriel (API e app).
> Referências de linha da `origin/main` em `dd3dd749`.

## Como é hoje

### A porta

`POST /clientes/identificacao` (`api/src/cliente/handlers/external.ts:24-27`) chama
`IdentificarCliente` (`cliente/usecases/IdentificarCliente.ts`):

- `publico = true`; entrada `{ cpf, codigoCorretor? }` (`:11-15`);
- CPF conhecido: devolve o token dele (e dá corretor, se não tinha, `:68-86`);
- CPF desconhecido: **cria o cliente** (`insertOrFind`), com corretor pelo link ou por menor carga
  (`:88-107`);
- toda chamada **grava auditoria** (`:78-84,99-106`);
- a resposta é a mesma para os dois casos, de propósito, para não dizer de fora quem é cliente (`:43-45`).

O token (`shared/auth/tokenDeCliente.ts`): HS256 com `CLIENTE_TOKEN_SECRET`, `sub` = `clienteId`,
`aud` = `cliente`, validade de 30 min (`:21,42-45`), sem papel. O comentário do próprio arquivo diz o
furo: "o CPF prova quem a pessoa diz ser" (`:9-12`) — e CPF é dado praticamente público.

### O limite que já existe

A rota tem um limite por IP, em memória (`shared/http/middlewares/RateLimit.ts`, instância só desta
rota em `external.ts:5-21`): 10 requisições por 60 s por chamador (`RATE_LIMIT_MAX_REQUISICOES`,
`RATE_LIMIT_JANELA_SEGUNDOS`), com o `x-forwarded-for` lido atrás de `RATE_LIMIT_PROXIES_CONFIAVEIS`
proxies (`render.yaml:42`). O próprio arquivo diz o que ele não faz (`RateLimit.ts:9-19,31-35`): não
segura atacante distribuído, é por instância e zera no reinício, e não substitui prova de posse.

### O que o token abre

Tudo que aceita `clienteId` do token (rotas de `handlers/external.ts`):

| Rota | O quê | Risco com o CPF de outra pessoa |
|---|---|---|
| `GET /jornada` | estado, tela, tipo de renda, contagem de documentos | ler se ela foi reprovada no bureau (`BLOQUEADO_CORRETOR`) ou recusada (`estado-do-projeto.md:227-233`) |
| `POST /jornada/credito` | consulta de crédito, se a jornada está em `CPF_INFORMADO` | disparar consulta ao bureau em nome de outro (custo e LGPD). **Não confirmado** se sobra jornada em `CPF_INFORMADO`: a jornada nasce no cadastro do Hub (`CadastrarCliente`), e `IniciarJornada` não tem rota externa |
| `GET /negociacao`, `GET /financiamento` | etapa, unidade, valor; o processo | ler a compra de outra pessoa |
| `POST /documentos/onboarding` (+ confirmar) | subir documento no onboarding | pôr arquivo no processo de outra pessoa |
| `POST /interesses` | registrar interesse | criar interesse (e aviso `INTERESSE_NOVO` ao corretor) em nome de outro |
| `POST /dispositivos` | registrar push | receber push de outra pessoa (**não confirmado** o que o push leva) |
| `GET /empreendimentos…` | catálogo publicado, com preço | o risco aceito na #141 |

E, sem ler nada de ninguém, **a criação**: CPF válido se gera com o algoritmo dos dígitos, então um
laço cria clientes falsos, cada um **na carteira de um corretor** (menor carga) e com uma linha de
auditoria. Com `POST /interesses`, cada falso ainda avisa o corretor.

### Quem chama hoje

**Ninguém em produção**: `packages/app` não existe (`BACKLOG.md:144`), e nem o site chama a rota
(conferido: nenhum `identificacao` em `packages/site`). A superfície está aberta sem nenhum usuário
legítimo.

## O que muda

Três camadas, da mais barata à definitiva.

### Camada 1 — fechar enquanto não há app (agora)

Variável `APP_DO_CLIENTE_ABERTO` (padrão `false`). Com ela desligada, as rotas **de escrita** do app
(`POST /clientes/identificacao`, `/jornada/credito`, `/documentos/onboarding*`, `/interesses`,
`/dispositivos*`) respondem **404 `ROTA_NAO_ENCONTRADA`**, como rota que não existe, sem chegar ao
usecase. As leituras seguem (sem token novo, não há o que ler). Implementação: um middleware
`appDoClienteAberto` no `RouteRegistrar` de cada `external.ts`, lido do ambiente no boot. Nos testes,
`true`. No Render, sem a variável: fechado.

Não quebra nada: não há cliente da API do app. É o que fecha, hoje, a criação em massa e a leitura
por CPF.

### Camada 2 — atrito que vale também com o app (junto do app)

- **Limite por CPF**, além do por IP: no máximo 5 identificações por CPF por hora (memória, como o
  `RateLimit`; a chave é um hash do CPF, nunca o CPF no mapa nem no log). Não segura enumeração de
  muitos CPFs, mas segura o ataque a uma pessoa.
- **Teto global de clientes novos pelo app**: acima de N por hora (proposta: 100), a criação responde
  **429 `IDENTIFICACAO_EM_EXCESSO`** e loga um alarme (`[api] alarme …`, sem CPF). Identificar CPF já
  conhecido segue. É o que transforma um laço distribuído em incidente visível, em vez de milhares de
  clientes na carteira dos corretores.
- **Cliente criado pelo app sem prova de posse não entra na carteira** até a camada 3: fica com
  `corretor_id` nulo e é atribuído na verificação (o `atribuirCorretorSeVazio` já existe). Hoje a
  decisão 5 diz "cliente sempre tem corretor"; isto a refina para "cliente **verificado** sempre tem
  corretor" (pergunta 3).
- **Auditoria:** a identificação de CPF já conhecido deixa de gravar evento a cada chamada (ou grava
  uma vez por janela). Hoje um laço enche a `evento_auditoria`, que é append-only. **Não confirmado**
  se algum requisito LGPD pede o registro de cada tentativa; se pedir, fica.

### Camada 3 — prova de posse antes do token (o requisito da task 29)

O token passa a sair só depois de um código enviado a um contato:

1. `POST /clientes/identificacao { cpf, codigoCorretor? }` → **não devolve token**. Responde sempre
   `202 { desafioId, destino }`:
   - CPF com telefone ou e-mail no cadastro (o corretor cadastrou): o código vai para **esse** contato,
     e `destino` é mascarado ("SMS para (85) *****-4321");
   - CPF sem contato ou desconhecido: `destino: null`, e o app pede um contato.
   A resposta não diz se o CPF é cliente além do que o mascarado já diz a quem tem o celular.
2. `POST /clientes/identificacao/contato { desafioId, telefone | email }` (só quando `destino: null`):
   envia o código ao contato informado.
3. `POST /clientes/identificacao/codigo { desafioId, codigo }` → `{ clienteId, token, expiraEm }`.
   Só aqui o cliente desconhecido é **criado** e ganha corretor.

Regras: código de 6 dígitos, validade 10 min, 5 tentativas por desafio, 3 envios por CPF por hora;
desafio guardado com o código em hash. **Banco:** tabela nova `desafio_de_identificacao`
(`id`, `cpf_hash`, `destino`, `codigo_hash`, `tentativas`, `expira_em`, `verificado_em`, `criado_em`),
migration à mão pelo pooler depois do deploy de uma API que ainda não a usa, como toda migration desta
fase. Envio: o e-mail já existe (`EmailProvider`); SMS é serviço novo (custo; pergunta 1).

Para o CPF com contato no cadastro, isto **prova posse de verdade** (o contato foi dado ao corretor).
Para o CPF novo, prova posse do contato, não do CPF: fecha a criação em massa (cada cliente custa um
celular ou e-mail que recebe código) e a leitura de quem já é cliente (o código vai ao contato dele),
mas não impede alguém de se cadastrar com o CPF de outro que nunca foi cliente. Isso só fecha com
verificação de identidade (o face ID da jornada), que já vem depois no fluxo.

### O catálogo

O catálogo publicado é o que a imobiliária quer mostrar; raspar é ver o que o app mostra. Proposta:
**aceitar** o risco, como a #141 fez, e com a camada 3 o token deixa de ser grátis. Se o Gabriel
quiser o catálogo sem atrito nenhum (vitrine antes do CPF), a leitura do estoque passa a aceitar
anônimo com o filtro de publicado (`estoque/usecases/index.ts:62-80`) e sai do token (pergunta 2).

### Impacto no app (task 29)

- O onboarding ganha dois passos entre o CPF e a jornada: "Enviamos um código para …" e o campo do
  código; e, para CPF sem contato, a pergunta do celular ou e-mail antes.
- O app trata `202` com `desafioId`, reenvio com espera, código errado (`CODIGO_INVALIDO`, 422),
  expirado (`DESAFIO_EXPIRADO`, 410) e excesso (`IDENTIFICACAO_EM_EXCESSO`, 429).
- O token continua de 30 min; renovar sem novo código pede um refresh token ou a sessão de verdade
  ("quando existir conta", `tokenDeCliente.ts:14-16`). Fica para a task da conta do cliente.
- Texto voltado ao cliente em português, sem nome de banco.

## Fora do escopo

- Conta do cliente com senha (Better Auth, spec de arquitetura) e refresh token.
- CAPTCHA/Turnstile ou Play Integrity no app: atrito contra robô, não prova de posse; só se a camada 2
  não bastar (pergunta 4).
- Contador compartilhado (Redis) para o limite valer entre instâncias: uma instância no Render hoje
  (`RateLimit.ts:31-35`).
- Limite na verificação de token nos middlewares globais (`RateLimit.ts:26-28`).

## Perguntas em aberto

1. **SMS ou só e-mail no começo?** Proposta: e-mail primeiro (já temos o provedor), SMS quando houver
   orçamento; o cadastro do corretor passa a pedir e-mail ou celular do cliente.
2. **Catálogo sem token?** Proposta: não agora; com a camada 3 o token deixa de ser grátis, e o
   catálogo aberto pode vir depois como decisão de marketing.
3. **Cliente do app sem verificação fica fora da carteira?** Proposta: sim, até a camada 3 existir; é
   emenda à decisão 5 do Hub sem admin, do P.O.
4. **A camada 1 entra já, sozinha?** Proposta: sim, como PR pequena e independente: fecha o risco sem
   custo enquanto o app não existe. As camadas 2 e 3 entram com a task 29.

## Pronto quando

- **Camada 1:** teste HTTP com os middlewares reais: com `APP_DO_CLIENTE_ABERTO` desligado, as cinco
  rotas de escrita do app dão 404 e nenhuma linha de `cliente` nem de auditoria nasce; ligado, o
  comportamento de hoje. O `render.yaml` documenta a variável (desligada).
- **Camada 2:** teste do limite por CPF (a sexta identificação do mesmo CPF na hora dá 429, outro CPF
  passa) e do teto global, sem o CPF no log; teste de usecase: cliente novo pelo app nasce sem corretor
  e ganha na verificação.
- **Camada 3:** testes de usecase primeiro (entidade `DesafioDeIdentificacao`: expira, esgota
  tentativas, verifica uma vez só), contrato do repositório Mock e Drizzle, constraints no Postgres
  local, e HTTP: sem código não há token; código certo dá o mesmo token de hoje; CPF conhecido manda o
  código ao contato do cadastro e nunca ao que o chamador informa.
- `docs/estado-do-projeto.md` e o `BACKLOG.md` deixam de listar o risco como aberto quando a camada 3
  entrar (ou registram a camada 1 como a contenção atual).

## Tamanho e dependências

**Média** (camadas 1 e 2); a camada 3 é **grande** e é parte da task 29 (App · Onboarding). A camada 1
não depende de nada e pode sair antes de todas. A 49 convém antes (o alarme da camada 2 usa o log
filtrado).
