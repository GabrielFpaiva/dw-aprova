# Cadastro manual de cliente — A14 no Hub e `POST /clientes`

> Desenhado e implementado em 2026-09-22. Task:
> [Hub · Implementar tela de criar novo cliente](https://app.clickup.com/t/86e3an9t9).
> Telas: `A14` e os estados `A14.1` a `A14.4` em `design/dw-hub.pen` (commit `8d26cfa`), item 17 de
> `docs/dw-hub-wireframe-map.md`.
> Reusa o `Campo`, os estilos de formulário e a navbar por papel que vieram no PR #43, já na `main`.
> Os alvos da régua de fidelidade e o grupo `admin` vieram no PR #44, também já na `main`.

## O problema

O botão `Novo cliente` já existia na A03 e não fazia nada. Do lado da API, a única porta para criar
cliente era o `IdentificarCliente`, que é do app: público, só CPF, devolve o cliente existente sem
erro e emite o token da jornada. Nada disso serve para alguém da equipe cadastrar uma pessoa que
chegou por fora — por telefone, por indicação, na loja.

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Onde a criação mora | **usecase novo `CadastrarCliente`** (`POST /clientes`), e não no `IdentificarCliente` | o do app não pode dar erro em CPF repetido (diria de fora quem é cliente) nem entregar o token da jornada a quem está no Hub |
| CPF repetido | **409 `CLIENTE_JA_CADASTRADO`**, decidido pelo `insertOrFind` | é o estado A14.1; a corrida entre dois cadastros é arbitrada pelo índice único, não por um `if` |
| O cartão do cliente existente | a tela busca o id com **`GET /hub/admin/clientes/por-cpf`** e o resto com a leitura da A04 | a alternativa era devolver dados dentro do corpo do erro, o que mudaria o formato de erro de toda a API |
| Campos obrigatórios | **os cinco** | o A14 diz "Todos os campos são obrigatórios" |
| Quem cadastra | **administrador geral e corretor**, e o corretor só na própria carteira | trocar o dono de um cliente é redistribuição, ação de administrador. A tela desenhada é a do administrador |
| De onde o cliente veio | coluna **`cliente.origem`** (`APP` · `HUB`) | "sem jornada" não distingue o cadastro manual de quem só digitou o CPF no app e parou |
| Lead do cliente manual | **o `AbrirLead` passa a aceitar cliente `HUB` sem jornada** | é o "Abrir um lead" do A14.3; decisão do usuário em 22/09, depois de ver que a regra antiga recusaria |

## A API

**`CadastrarCliente`** (`POST /clientes`, 201): nome, CPF, telefone, e-mail e corretor. CPF e
telefone entram com ou sem máscara e são gravados só com dígitos; o e-mail vai para minúsculas. O
corretor tem de estar **ativo** e ser **corretor** (`CORRETOR_INVALIDO`, 422); o corretor que cadastra
para outro recebe `CORRETOR_DE_OUTRA_CARTEIRA` (403). Auditado como `cadastrar_cliente`, com o
corretor em `dados` e **sem** CPF, nome, telefone ou e-mail — o cliente já está em `cliente_id`.

**`ClientePorCpf`** (`GET /hub/admin/clientes/por-cpf?cpf=`): devolve só o id, e só para o
administrador geral — dizer se um CPF é cliente é informação sobre a pessoa. Registrada antes de
`/hub/admin/clientes/:id`, senão "por-cpf" seria lido como um id.

**`cliente.origem`** (migration 0018): `APP` por padrão, então todo cliente de antes é do app;
`HUB` no cadastro manual. `Cliente.restore` aceita a origem ausente pelo mesmo motivo.

**O lead do cliente do Hub:**

- `AbrirLead`: cliente `HUB` **sem jornada** abre lead. Cliente com jornada — inclusive um `HUB` que
  depois entrou no app — continua precisando estar `BLOQUEADO_CORRETOR`.
- `LiberarContinuacao`: lead de cliente `HUB` sem jornada é liberado sem destravar nada. Para o
  cliente do app, jornada ausente continua sendo inconsistência (`JORNADA_NAO_ENCONTRADA`), porque o
  lead dele nasce de uma jornada bloqueada. Sem esta parte, o lead do cliente manual nunca sairia da
  fila.

## A tela

`NovoCliente` (apresentação) + `NovoClienteConectada` (dados), em `/dwhub/clientes/novo`, com
`ExigePapel` de administrador geral. O botão `Novo cliente` da A03 leva para lá.

| Estado | Quando |
|---|---|
| `formulario` | abertura |
| `invalido` | a validação do navegador achou pendência — nada é enviado |
| `criando` | `POST /clientes` em curso; campos desabilitados |
| `cpf-existente` | 409: busca o id pelo CPF e monta o cartão com a leitura da A04 |
| `criado` | 201: "Abrir um lead", "Registrar um interesse", "Abrir cliente", "Cadastrar outro" |

A validação (`lib/hub/cadastroDeCliente.ts`) é função pura e testada: dígito verificador do CPF,
telefone com DDD, e-mail com domínio, e as máscaras enquanto se digita. Onde o pen escreveu a
mensagem, é a dele ("CPF incompleto. Confira os 11 dígitos.", "Falta o domínio depois do @.").

**Correção junto:** `chamarApi` lia o código de erro em `corpo.code`, e a API manda em
`corpo.error` — todo `ErroDaApi` chegava com código nulo. Sem isso a tela não distinguiria "CPF já
cadastrado" de uma falha qualquer. Nenhuma tela lia esse campo ainda, então nada mais muda.

## Fidelidade

Uma story por frame, medida contra o pen: A14 0,9964 · A14.1 0,9965 · A14.2 0,9967 · A14.3 0,9964 ·
A14.4 0,9967, com o mínimo em 0,85 e nenhuma região reprovando. Os cinco nós entraram no grupo
`admin` do `fidelity.config.json`.

**Uma divergência proposital:** o pen escreve "Ana Paula Santos · **cadastrada** agora"; a tela diz
"· cadastro feito agora", porque o sistema não sabe o gênero do cliente.

## Onde a consulta de crédito encaixa

A spec `2026-09-22-consulta-de-credito-design.md` (PR #46) chegou com esta task já em andamento e
põe o `CadastrarCliente` como a porta do Hub do fluxo de crédito. As três tasks se dividem assim:

| Task | O que faz |
|---|---|
| 86e3an9t9 (esta) | a tela A14 com os cinco estados e o `CadastrarCliente` **sem** crédito |
| [86e3cu3de](https://app.clickup.com/t/86e3cu3de) | o módulo `credito/`, o Serasa e o encaixe dentro do `CadastrarCliente` |
| [86e3cugk4](https://app.clickup.com/t/86e3cugk4) | os estados que a consulta acrescenta ao A14 |

**A emenda está marcada no código**, no `handle` do `CadastrarCliente`: o cliente já gravado, dentro
da mesma transação, antes do `auditar`. O comentário traz a sequência (`IniciarJornada` →
`ConsultarCredito` → `AplicarResultadoDeCredito`) e o que muda na entrada (consentimento), na saída
(resultado e `leadId`) e no lead.

**Duas diferenças conhecidas em relação àquela spec**, para quem for implementá-la:

- **CPF repetido:** aqui responde 409, porque a A14.1 mostra o cliente existente num cartão e o
  botão "Abrir cliente". A spec do crédito diz "devolve o existente sem criar segundo" — o efeito é o
  mesmo, muda quem decide o que a tela faz.
- **Jornada:** o cadastro manual hoje **não** cria jornada. Com o crédito, passa a criar
  (`CPF_INFORMADO`), e é isso que faz o lead nascer do bloqueio.

**A regra do lead não precisa ser desfeita depois.** Ela só vale para cliente `HUB` **sem** jornada.
Quando a consulta entrar, o cliente manual passa a ter jornada e a regra do app volta a valer
sozinha; o botão "Abrir um lead" do A14.3 sai junto com o desenho novo dos desfechos.

## Observações para o time decidir

- **A fila "Leads para recuperar" (A02) passa a misturar dois casos:** quem foi bloqueado na
  simulação e quem foi cadastrado à mão. O nome da tela fala em recuperar; talvez caiba um filtro ou
  outro nome.
- **"Registrar um interesse" (A14.3) não tem rota no Hub:** registrar interesse existe só na porta do
  app, com o token do cliente. Por ora o botão leva para a página do cliente.
- **O corretor pode cadastrar pela API**, na própria carteira, mas não há tela para isso: a B04 não
  tem o fluxo desenhado.
- **Quem cadastra escolhe qualquer corretor ativo**, sem rodízio nem carga — diferente da
  distribuição automática do correspondente.
