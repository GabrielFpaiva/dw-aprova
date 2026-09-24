## Global Constraints

- Papéis depois: `CLIENTE`, `CORRETOR`, `CORRESPONDENTE`, `DONO`. `PAPEIS_INTERNOS` = `CORRETOR, CORRESPONDENTE, DONO`.
- "Ver não é agir": o Dono tem alcance total nos escopos (o que o `ADMIN_GERAL` tem hoje), e o que o impede de operar é a lista `papeis` de cada escrita, que não o inclui.
- O Dono escreve só: equipe, redistribuição de processos, G05, auditoria (leitura), pedidos do titular, estoque, aprovar/recusar solicitação (liberação de acesso), cancelar negociação em `CONTRATO_ASSINADO` (`CancelarNegociacao`, regra já existente).
- Revisão de documento (`AprovarDocumento`, `DevolverDocumento`, `ListarParaRevisao`) é só `[CORRESPONDENTE]`.
- `ADMIN_IMOVEIS` **não** vira Dono. A migration falha se houver usuário ativo ou convite pendente (`aceito_em is null and expira_em > now()`) com esse papel.
- A migration falha se houver solicitação `PENDENTE` de `TROCA_DE_UNIDADE` ou `CANCELAMENTO`.
- `acesso_negado` e `evento_auditoria` são append-only e guardam o papel da época: não se tocam.
- O enum `TipoSolicitacao` mantém os três valores.
- Testes da API rodam de dentro de `packages/api` (`bun test`), nunca da raiz — o `.env` da raiz aponta para o Supabase remoto (ver `CLAUDE.md`). Migration local: `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts`.
- Import de token de DI mantém o `// biome-ignore lint/style/useImportType`. `biome check --write` só nos caminhos tocados.
- Commits em inglês, sem trailer `Co-Authored-By`.

## Review Focus

1. **Admin logado antes do deploy** — token com `app_metadata.papel = 'ADMIN_GERAL'` precisa continuar autenticando; o papel efetivo vem do banco, já `DONO`. Teste na Task 1.
2. **Token com `ADMIN_IMOVEIS`** — recusado como papel desconhecido (401), nunca promovido. Teste na Task 1.
3. **Linha antiga com papel que sumiu** — usuário inativo ou convite expirado com `ADMIN_IMOVEIS` não pode derrubar a lista da equipe nem o login de ninguém. Teste na Task 2 (migration deixa a linha) e na Task 6 (`ListarEquipe` com essa linha).
4. **Dono tenta operar** — escrita de cliente (ex.: `AbrirLead`, `CadastrarCliente`, `IniciarNegociacao`) responde `NAO_AUTORIZADO`; o cancelamento em `CONTRATO_ASSINADO` continua passando. Testes nas Tasks 4 e 6.
5. **Migration rodada duas vezes / sem schema `auth`** — idempotente, e não quebra num Postgres sem `auth.users`. Teste na Task 2.

