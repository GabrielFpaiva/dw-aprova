# 49 · API · Log de erro sem dado pessoal no middleware — design

> Veio do "Fora desta PR" da #137 (N3): "`App.onError` ainda faz `console.error` cru para falha de
> middleware, sem o filtro de dado pessoal do Router", registrado em `docs/BACKLOG.md:165`. A #137
> criou o `erroParaOLog` no Router e já o exportou pensando nisto (`Router.ts:164-166`).
>
> **Proposta, não implementada.** Dono sugerido: Gabriel (API).
> Referências de linha da `origin/main` em `dd3dd749`.

## Como é hoje

### O Router loga o 5xx filtrado

`api/src/shared/http/Router.ts`:

- `logarErroDoServidor` (`:178-194`) loga só 5xx, com método, **rota declarada** (`c.req.routePath`,
  sem o id real), usecase, código e a stack filtrada;
- `erroParaOLog` (`:167-175`) descreve o erro e até quatro níveis de `cause`, e passa tudo por
  `semDadoPessoal` (`:120-126`: e-mail vira `[e-mail]`, CPF/CNPJ vira `[documento]`);
- `mensagemSegura` (`:128-151`) tira o que a biblioteca copia da entrada: os `params` do
  `DrizzleQueryError`, o valor entre aspas do erro do `pg`, a mensagem do `ZodError`.

Testado em `Router.test.ts:337-400` (não loga corpo, loga a rota declarada, não loga 4xx).

### O `onError` do App loga cru

`api/src/shared/http/App.ts:35-38`:

```ts
app.onError((error, c) => {
	console.error(error)
	return c.json({ error: 'ERRO_INESPERADO' }, 500)
})
```

O que chega aqui é o que **não** passa pelo Router, que devolve a própria resposta de erro
(`Router.test.ts:337`). Na prática, os dois middlewares globais:

- `authentication` (`middlewares/Authentication.ts:58-63`) relança toda falha que não seja
  `NAO_AUTENTICADO`: banco fora do ar ao buscar o perfil (`buscarPerfilNoBanco`), segredo ausente;
- `identidadeDeCliente` (`middlewares/IdentidadeDeCliente.ts:44-48`) relança o mesmo (segredo
  `CLIENTE_TOKEN_SECRET` ausente, `tokenDeCliente.ts:33-40`);
- o `cors` e o `RateLimit` (este é da rota, mas roda antes do handler): **não confirmado** se algum
  lança.

`console.error(error)` imprime o objeto inteiro: num `DrizzleQueryError` vêm a query **e os
`params`**; num erro do `pg`, o valor recusado entre aspas; e a `cause` inteira. Na busca do perfil o
parâmetro é o id do usuário (uuid, não é CPF), mas qualquer middleware novo que toque o banco herda o
vazamento, e o Render guarda o log. Também falta contexto: não diz método nem rota, então um 500 de
middleware não se distingue de outro.

### Outros `console.error` com o erro cru (vizinhos)

Conferido por `grep` em `api/src` (fora de testes):

| Onde | O que loga |
|---|---|
| `shared/notificacao/despacho.ts:60,165,210` | `{ ids, erro }`, `{ notificacaoId, erro }`, `{ erro }` — o erro inteiro |
| `shared/notificacao/despacho.ts:98` | `{ para: grupo.para, erro }` — **`para` é o e-mail** do membro da equipe (`:15,75`) |
| `rotina/usecases/RodarLembretes.ts:101`, `RodarRotinaDiaria.ts:183`, `EnviarLembreteDeVisita.ts:147` | `{ …, erro }` cru |

Já fazem certo, só com o código: `ReconsultarCreditoPendente.ts:124-130` (comentário: "o
`DrizzleQueryError` leva o CPF nos parâmetros"), `titular/usecases/entregarResposta.ts:91`,
`montarCopia.ts:137`, `RespostaAoTitular.ts:123`, todos com `codigoDoErro` (`titular/objects/codigoDoErro.ts`).

## O que muda

### 1. O filtro sai do Router para um módulo de log

`erroParaOLog`, `semDadoPessoal`, `mensagemSegura` e `descreverErro` vão para
`api/src/shared/log/erroParaOLog.ts` (infra, nome em inglês na pasta, funções como estão). O Router
importa de lá; `semDadoPessoal` continua exportado (o Router e os testes usam). Nenhum comportamento
muda no Router.

### 2. O `onError` do App usa o mesmo filtro

```ts
app.onError((error, c) => {
	const codigo = error instanceof BaseError ? error.code : 'ERRO_INESPERADO'
	console.error(`[api] 500 ${c.req.method} (middleware) ${codigo}\n${erroParaOLog(error)}`)
	return c.json({ error: 'ERRO_INESPERADO' }, 500)
})
```

- **Sem o caminho real** (`c.req.path` pode levar um id; a query nunca entra). A rota declarada
  (`c.req.routePath`) dentro de um `app.use('*')` é o padrão do middleware, provavelmente `/*` (**não
  confirmado**): se o teste mostrar que é isso, fica "(middleware)" no lugar dela, como acima.
- Mesmo formato de linha do Router (`[api] <status> <método> …`), para uma busca só no log do Render.
- Resposta igual à de hoje: `500 { error: 'ERRO_INESPERADO' }`.

### 3. Os vizinhos (ver pergunta 1)

Proposta: na mesma PR, os `console.error` da tabela acima passam a levar `erroParaOLog(erro)` no lugar
do `erro`, e o `despacho.ts:98` troca `para` pelo `destinatarioId` (o id, que já está na linha). São
cinco linhas e fecham o mesmo risco.

### Banco, tela, auditoria

Nada. Sem migration, sem texto de tela.

## Fora do escopo

- Log estruturado (JSON, nível, correlação por requisição). Vale uma task de observabilidade.
- Enviar o erro a um serviço (Sentry etc.).
- Limite de taxa na verificação do token (anotado em `RateLimit.ts:26-28`, é da 52).

## Perguntas em aberto

1. **Os vizinhos de notificação e rotinas entram?** Proposta: sim, na mesma PR. O e-mail em
   `despacho.ts:98` é o mesmo tipo de vazamento que a task quer fechar, e é o único com dado pessoal
   certo hoje.
2. **Onde mora o filtro?** Proposta: `shared/log/`. Alternativa: deixar no Router e importar dele no
   App (o comentário de `Router.ts:164-166` já prevê isso). Para os vizinhos de notificação, importar
   do Router seria estranho.

## Pronto quando

- **Teste do App** (novo `App.test.ts` em `shared/http/`, no molde de `Router.test.ts:337-400`): um
  `createApp` com um middleware que lança um erro com `cause` contendo CPF e e-mail, e um
  `DrizzleQueryError` falso com `params`:
  - responde 500 `ERRO_INESPERADO`;
  - loga uma vez, com método e "(middleware)";
  - o log não tem o CPF, o e-mail, os `params` nem o caminho com o id.
  Voltar o `console.error(error)` faz o teste falhar.
- Os testes de `Router.test.ts` seguem verdes depois da mudança de arquivo.
- Se os vizinhos entrarem: teste do `despacho` com o provedor de e-mail falhando confere que o log não
  tem o e-mail do destinatário.
- `revisar-pr`: acrescentar em "log" (ou na seção de segurança) "erro cru no `console.error`: passa por
  `erroParaOLog`", com esta PR.

## Tamanho e dependências

**Pequena.** Um arquivo movido, o `onError` e (se a pergunta 1 for sim) cinco linhas. Sem dependência.
