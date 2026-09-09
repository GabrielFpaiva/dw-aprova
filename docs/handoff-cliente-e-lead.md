# Cliente e Lead — handoff

**Branch:** `feat/cliente-e-lead` · **Task:** `API · Cliente e Lead` (86e34a8t5)
**Spec:** `docs/superpowers/specs/2026-09-08-cliente-e-lead-design.md`
**Plano:** `docs/superpowers/plans/2026-09-08-cliente-e-lead.md`

O que este documento tem que a spec e o plano não têm: as decisões tomadas durante a
execução, o que ficou de fora de propósito, e as três perguntas que não são de código.

## O que entrou

Dois agregados novos — `cliente` e `lead` — com entidades, repositórios, oito usecases,
rotas HTTP e as tabelas. Mais o conserto de uma dívida: `jornada.cliente_id` era um uuid
solto, sem tabela por trás, e `IniciarJornada` recebia um `clienteId` que nada no sistema
gerava. Agora existe `IdentificarCliente`, que troca CPF por cliente, e a FK existe.

277 testes passando, todos em modo `integration` contra Postgres de verdade.

## ⚠️ Antes de subir a migration `0007` em produção

**A migration não aplica se `jornada` tiver linha, e não existe backfill possível.** A
tabela `cliente` nasce vazia na mesma migration, então toda jornada existente vira órfã. E
não dá para inventar os pais a partir dos filhos: `cliente.cpf` é `NOT NULL UNIQUE` e
`jornada` não carrega CPF.

Rode isto antes:

```sql
select count(*) from jornada;
```

- **Zero** — não é evento, pode subir.
- **Diferente de zero** — só há duas saídas honestas: truncar `jornada` (se for dado de
  teste), ou decidir conscientemente o que fazer. Inventar CPF placeholder **não** é opção:
  envenena a chave única de que o `IdentificarCliente` depende.

Deliberadamente **não** conectei no banco de produção para responder isso. Localmente
`jornada` está com zero linhas e a FK sobe limpa.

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

**Resolvido nesta branch.** `IdentificarCliente` era público e devolvia um `clienteId`
estável, e `ObterJornada` — público desde antes — aceitava `clienteId` na query. Como CPF no
Brasil é dado praticamente público, isso fazia do CPF de qualquer pessoa a chave da jornada
dela.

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

## 🟡 Uma decisão que continua não sendo minha

**Rate limit na rota pública de escrita.** `POST /clientes/identificacao` é a primeira rota
pública de escrita da API. CPFs válidos se geram trivialmente e não há limite por IP — dá
para encher a tabela `cliente` de fora. O token fechou a leitura da jornada alheia; **não
fechou isto**, que é o outro lado do mesmo endereço. A listagem do administrador já não cai
junto, porque agora é paginada. Decidir: limitar por IP, e/ou identificar sem criar linha
até o primeiro passo real da jornada.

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

## Achados reais que ficaram sem conserto, de propósito

| O quê | Por que ficou |
|---|---|
| Sem rate limit em `POST /clientes/identificacao` | Decisão de operação, não de domínio: depende de onde a API vai rodar |
| `lead_estado_idx` não serve consulta nenhuma do código | Inofensivo, só não é o índice de que o código precisa |
| Todas as suítes truncam as mesmas quatro tabelas | Só é seguro porque o `bun test` roda os arquivos em série |
| `ObterJornada` só atende o cliente, nunca o Hub | Não existe rota do Hub para ler jornada; quando existir, o escopo do corretor entra ali |

### Consertados depois da primeira revisão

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
