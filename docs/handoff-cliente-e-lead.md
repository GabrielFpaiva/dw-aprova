# Cliente e Lead — handoff

**Branch:** `worktree-feat+cliente-e-lead` · **Task:** `API · Cliente e Lead` (86e34a8t5)
**Spec:** `docs/superpowers/specs/2026-09-08-cliente-e-lead-design.md`
**Plano:** `docs/superpowers/plans/2026-09-08-cliente-e-lead.md`

O que este documento tem que a spec e o plano não têm: as decisões tomadas durante a
execução, o que ficou de fora de propósito, e as três perguntas que não são de código.

## O que entrou

Dois agregados novos — `cliente` e `lead` — com entidades, repositórios, oito usecases,
rotas HTTP e as tabelas. Mais o conserto de uma dívida: `jornada.cliente_id` era um uuid
solto, sem tabela por trás, e `IniciarJornada` recebia um `clienteId` que nada no sistema
gerava. Agora existe `IdentificarCliente`, que troca CPF por cliente, e a FK existe.

224 testes passando, todos em modo `integration` contra Postgres de verdade.

## ⚠️ Antes de subir a migration `0004` em produção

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

## 🟡 Duas decisões que não são minhas

**Rate limit na rota pública de escrita.** `POST /clientes/identificacao` é a primeira rota
pública de escrita da API. CPFs válidos se geram trivialmente, e não há rate limit nem
paginação — dá para encher a tabela `cliente` de fora, e ela cai sem paginação na lista do
administrador. Decidir: limitar por IP, e/ou identificar sem criar linha até o primeiro
passo real da jornada.

**CPF virando autenticador.** `IdentificarCliente` é público e devolve um `clienteId`
estável. `ObterJornada` — que já era público antes desta branch — aceita `clienteId` sem
sessão. Antes, ninguém conseguia obter um `clienteId` válido; agora qualquer um com um CPF
consegue, e no Brasil CPF é dado praticamente público. O raio hoje é pequeno porque não há
rota que crie jornada, mas isso é cronologia, não desenho. Nenhuma das duas metades é culpa
desta branch; a composição é. Decidir antes do app existir: amarrar `clienteId` a uma sessão
ou a um token curto emitido pela identificação.

## Achados reais que ficaram sem conserto, de propósito

| O quê | Por que ficou |
|---|---|
| Sem `CHECK` no banco garantindo que `RECUPERADO` tenha motivo, autor e data | Exigiria migration nova; a entidade já garante, e a decisão de endurecer o banco é sua |
| Sem paginação em `findMany` de nenhum dos dois agregados | Fora do escopo da task; vira problema junto com o rate limit |
| `lead_estado_idx` não serve consulta nenhuma do código | Inofensivo, só não é o índice de que o código precisa |
| `escopoDe` usa `default:` em vez de enumerar os papéis | Falha fechada — papel novo cai em `NENHUM`; um guard `never` faria falhar em compilação |
| `LiberarContinuacao` completa só a metade do lead, em silêncio, se o cliente não tiver jornada | Estado praticamente inalcançável; falta só um log |
| Comentário em `Lead.ts` ainda diz "RECUPERADO sai de qualquer etapa não terminal" | A spec foi corrigida, o comentário da entidade não; uma linha |
| Fallback de `insertOrFind` lança `Error` cru, não `BaseError` | Inalcançável em READ COMMITTED; só importa se alguém abrir transação em REPEATABLE READ |
| Todas as suítes truncam as mesmas quatro tabelas | Só é seguro porque o `bun test` roda os arquivos em série |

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
linha do `lead`. É **resistente a adulteração, não à prova dela**: a entidade não deixa
liberar duas vezes nem apaga o motivo, mas as três colunas entram no `set` do `save`, a API
fala com o banco pela service role, e `liberadoEm` é o relógio do servidor. Rastro de
verdade é o `EventoAuditoria`, que é de outra task. A spec já foi corrigida para não
prometer mais do que entrega.
