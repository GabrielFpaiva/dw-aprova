# Task 29, frente 1 — código antes do token

Data: 15/10/2026. Task: [29 · App do cliente · Onboarding até criar a conta](https://app.clickup.com/t/86e34a903).
Herda a camada 3 da task 52 (`2026-09-30-task-52-emissao-do-token-de-cliente-design.md`).

## Por que

Hoje quem sabe o CPF de alguém chama `POST /clientes/identificacao`, recebe o token do app e lê a
jornada da pessoa (estado, tipo de renda, quantos documentos mandou). A camada 1 da 52 fecha as rotas
enquanto o app não existe (`APP_DO_CLIENTE_ABERTO=false`), e a camada 2 limita por CPF e por hora. O que
falta é a prova de posse: o token só sai depois de um código mandado a um contato. O app não sobe sem
isto.

## A task 29 em frentes

A 29 junta quatro frentes. Cada uma tem spec, plano e PR próprios, nesta ordem:

1. **Código antes do token** (esta spec).
2. Documentos do onboarding: 4 contracheques viram 2, e o informal não manda extrato na entrada.
3. `packages/app`: Vite + React + TanStack Router + Capacitor, com as telas do onboarding do pen.
4. Prova de vida (face): falta escolher fornecedor e SDK.

## Decisões (Gabriel, 15/10)

1. **Canal:** e-mail agora. A API nasce com o canal como campo, para o SMS entrar depois sem mudar o
   contrato.
2. **CPF cadastrado sem e-mail:** o app não aceita um e-mail informado na hora. Mostra o WhatsApp geral
   da DW, e o corretor cadastra o e-mail no Hub.
3. **Renovação:** refresh token de 30 dias, com rotação, guardado no Secure Storage do Capacitor. O
   token curto de 30 minutos (`shared/auth/tokenDeCliente.ts`) fica como está.
4. **Cliente do app sem corretor até verificar** (pergunta 3 da 52). Emenda à decisão 5: "cliente
   verificado sempre tem corretor". Na prática, o cliente só nasce na verificação, e é ali que ganha o
   corretor do link. Sem link, fica sem corretor até o Gerente atribuir (task 63), como já é hoje.
5. **"Editar contato" no Hub entra nesta frente.** Sem ele, a decisão 2 não tem onde acontecer: hoje o
   e-mail de um cliente que já existe só muda pelo pedido de correção do titular (`titular/usecases/CorrigirDados.ts`).
6. **O botão "Desconectar o app" no Hub fica para uma task própria.** Sem app no ar, não há sessão para
   derrubar. A revogação automática (o e-mail mudou) entra agora.

## Fluxo e contrato

1. `POST /clientes/identificacao { cpf, codigoCorretor? }` → **nunca devolve token**. Sempre `202`:
   - CPF com e-mail no cadastro: `{ desafioId, situacao: 'CODIGO_ENVIADO', destino: 'j***@gmail.com' }`,
     e o código vai para esse e-mail.
   - CPF cadastrado sem e-mail: `{ situacao: 'FALE_COM_A_DW' }`, sem desafio e sem envio.
   - CPF desconhecido: `{ desafioId, situacao: 'INFORME_CONTATO' }`.
2. `POST /clientes/identificacao/contato { desafioId, email }`: só para o desafio de CPF desconhecido.
   Guarda o e-mail no desafio e manda o código. Desafio de CPF conhecido recusa sempre
   (`DESAFIO_INVALIDO`): o código nunca vai para um contato que o chamador escolheu.
3. `POST /clientes/identificacao/codigo { desafioId, codigo, cpf }` (o `cpf` de novo, porque o desafio
   guarda só o hash; tem que bater com ele) →
   `{ clienteId, token, expiraEm, refreshToken, refreshExpiraEm }`. Na mesma transação: o desafio fica
   verificado. Para CPF desconhecido, o cliente nasce com o e-mail do desafio, o lead (task 60) e o
   corretor do link (`CorretorDoLink`). Para CPF conhecido, o corretor do link só entra se o cliente não
   tiver um (`atribuirCorretorSeVazio`, como hoje).
4. `POST /clientes/identificacao/reenviar { desafioId }`: código novo no mesmo desafio. O código antigo
   deixa de valer, e o reenvio conta no limite de envios.
5. `POST /clientes/sessao/renovar { refreshToken }` → `{ token, expiraEm, refreshToken, refreshExpiraEm }`.
   O refresh token antigo deixa de valer (rotação).

As cinco rotas ficam atrás do `portaDoApp` (camada 1) e do rate limit por IP que a identificação já
tem.

**Regras.** Código de 6 dígitos, válido por 10 minutos. São 5 tentativas por desafio e 3 envios por CPF
por hora, contando o primeiro envio e os reenvios. O código e o refresh token ficam guardados só em
hash (sha256), nunca em claro, nem no banco nem no log. O `LimiteDeIdentificacao` da camada 2 continua
valendo na rota 1 (5 identificações por CPF por hora). O teto de clientes novos por hora passa a contar
na rota 3, que é onde o cliente nasce.

**O que a resposta revela.** Para quem digita o CPF, `situacao` diz se existe cadastro e se ele tem
e-mail. Isso não tem como evitar: o CPF desconhecido segue outro caminho. A spec da 52 já aceitava o
mesmo vazamento no destino mascarado. Para não revelar mais nada:

- o `FALE_COM_A_DW` mostra o WhatsApp geral da DW, nunca o nome nem o telefone do corretor;
- o e-mail mascarado mostra só a primeira letra e o domínio;
- o código errado, o desafio expirado e o excesso respondem igual para CPF conhecido e desconhecido.

## Domínio

Agregado novo `packages/api/src/identificacao/`, com a estrutura da `jornada`.

- **`DesafioDeIdentificacao`** (entidade): `id`, `cpfHash`, `clienteId` (nulo para CPF desconhecido),
  `canal` (`EMAIL`), `destino`, `codigoHash`, `tentativas`, `envios`, `expiraEm`, `verificadoEm`,
  `criadoEm`. Os métodos são `verificar(codigo, agora)`, `reenviar(codigoHash, agora)` e
  `informarContato(email)`. As regras da seção anterior moram nela, e ela é testada antes de tudo.
- **`SessaoDoApp`** (entidade): `id`, `clienteId`, `refreshHash`, `expiraEm`, `revogadaEm`,
  `substituidaPor`, `criadaEm`. Renovar cria a sessão seguinte e marca a anterior como substituída. Se
  um refresh token já substituído for usado de novo, **todas as sessões do cliente caem**: é o sinal de
  token roubado, porque o dono legítimo já está com o seguinte.
- **`EnvioDeCodigo`** (token abstrato), com `EnvioDeCodigoPorEmail` usando o `EmailProvider`. O canal
  SMS será outra implementação, escolhida pelo `canal` do desafio.
- **Migration** com as tabelas `desafio_de_identificacao` e `sessao_do_app`. Só cria tabelas e
  índices, então o release do Actions aplica sozinha. Índice em `desafio_de_identificacao(cpf_hash, criado_em)`
  para contar os envios por hora, e índice único em `sessao_do_app(refresh_hash)`.
- **`IdentificarCliente`** deixa de emitir token e de criar cliente: passa a abrir o desafio. A
  criação, o lead e o corretor vão para o usecase da rota 3 (`VerificarCodigo`), que reaproveita o
  `insertOrFind` e o resto do código que existe hoje.

## Editar contato no Hub

- **API:** `PATCH /clientes/:id/contato { email?, telefone? }`, usecase `EditarContatoDoCliente`.
  Pode o corretor do cliente e o Gerente. Grava evento na auditoria com os campos que mudaram, mas sem
  os valores (dado pessoal). Se o e-mail mudou, as sessões do app daquele cliente caem na mesma
  transação. O e-mail é validado pelo `EmailSchema` que já existe, e o telefone pelo objeto `Telefone`.
- **Hub:** ação "Editar contato" no detalhe do cliente, nas telas do Gerente e do corretor, num diálogo
  com os dois campos. Desenho no `dw-hub.pen` antes, e a régua (`bun fidelity --group`) fecha a tela.
- **Correção do titular:** `CorrigirDados` também passa a derrubar as sessões quando o e-mail muda.

## Erros

| Código | HTTP | Quando | O que o app faz |
|---|---|---|---|
| `CODIGO_INVALIDO` | 422 | código errado, com `tentativasRestantes` | pede de novo |
| `DESAFIO_EXPIRADO` | 410 | venceu, esgotou as tentativas ou já foi verificado | volta para o CPF |
| `DESAFIO_INVALIDO` | 404 | o desafio não existe, ou contato informado para CPF conhecido | volta para o CPF |
| `IDENTIFICACAO_EM_EXCESSO` | 429 | os limites da camada 2 ou os 3 envios por hora | espera |
| `SESSAO_INVALIDA` | 401 | refresh token vencido, revogado ou reaproveitado | volta para o CPF |

## Testes

Todos de dentro de `packages/api` (`bun test`), com o Postgres na 5437. Nunca `bun run test` da raiz.

- **Entidades:** o desafio expira, esgota as tentativas, verifica uma vez só, e o reenvio invalida o
  código anterior. Na sessão: a rotação funciona, e o refresh substituído usado de novo revoga todas.
- **Repositórios:** o mesmo contrato para o Mock e o Drizzle. Contra o Postgres, o índice único do
  refresh hash e a contagem de envios por hora.
- **Usecases contra o Postgres:**
  - o cliente desconhecido só nasce na verificação, com e-mail, lead e o corretor do link;
  - o CPF conhecido nunca aceita contato do chamador;
  - o CPF sem e-mail não abre desafio nem envia nada;
  - editar o e-mail no Hub e a correção do titular derrubam as sessões.
- **HTTP com os middlewares reais**, que é o aceite da 29:
  - `POST /clientes/identificacao` não devolve token em nenhum dos três casos;
  - só o código certo devolve token, e esse token abre o `GET /jornada` como o de hoje;
  - o refresh renova, e o refresh antigo usado de novo dá 401 e derruba o novo.
- **Prova do vermelho:** sem a checagem do código no `VerificarCodigo`, o teste de HTTP falha.
- **Hub:** o unitário do diálogo, a story com `parameters.fidelity` e a régua do grupo.

## Fora desta frente

- SMS (o canal fica como campo; o envio, para quando houver fornecedor).
- O botão "Desconectar o app" no Hub.
- O app (frente 3) e os documentos de 4 para 2 (frente 2).
- Abrir o `APP_DO_CLIENTE_ABERTO` em produção: só quando o app subir.
- O limite contado entre instâncias (Redis). O Render tem uma instância hoje (`RateLimit.ts`).

## Pronto quando

- Os testes acima passam, e o vermelho foi provado.
- A migration passa no verificador do release como só aditiva.
- O `BACKLOG.md` e o `docs/estado-do-projeto.md` registram a camada 3 como entregue, e o risco da #141
  como fechado para quando o app abrir.
