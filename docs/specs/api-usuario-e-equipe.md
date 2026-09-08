# API · Usuario e equipe

**ClickUp:** [86e34a8rj](https://app.clickup.com/t/86e34a8rj) · **Responsável:** Pablo Rocha · **Prioridade:** high
**Escrita em:** 2026-09-08, contra o código em `packages/api`

O agregado de equipe, em cima da tabela `usuario` que já existe. Não depende de
`Empreendimento` nem de `Cliente` — pode rodar em paralelo com as outras duas da sprint.

Telas: A11, C06.

## O que já existe e não se refaz

A tabela `usuario`, o `Papel`, o `PerfilDeAcesso` e o `buscarPerfilNoBanco` saíram na task
`Infra · Supabase Auth, tabela usuario e papéis`, já concluída. O login e o JWT/JWKS são do
Supabase Auth. **Esta task não toca em autenticação** — só no que a equipe faz depois de
autenticada.

## Onde o código mora

`packages/api/src/equipe/`, espelhando `src/jornada/`. O schema de `usuario` já está em
`shared/db/drizzle/schema/usuario.ts`; as colunas novas entram por migration nova.

## Modelo

Colunas a acrescentar em `usuario`:

| Campo | Tipo | Nota |
|---|---|---|
| `codigoCorretor` | varchar unique \| null | só para `CORRETOR`; permanente |
| `ativo` | boolean | default `true` |
| `disponivel` | boolean | só para `CORRESPONDENTE`; controla quem entra no rodízio |

A **carga do correspondente não é coluna.** É contagem derivada de processos de
financiamento atribuídos e ainda abertos. Guardar contador denormalizado aqui cria
divergência com a fonte no primeiro erro de transação.

## O código do corretor

Permanente e único. Vai no link que atribui o lead direto a ele; se mudar, todo link
impresso, todo QR e todo WhatsApp já enviado quebra.

- Gerado uma vez na criação do usuário com papel `CORRETOR`, nunca reemitido.
- Não é o `id`: o `id` é uuid e não cabe num link legível.
- Desativar o corretor **não** libera o código para outra pessoa.
- Formato: curto e sem ambiguidade visual — sem `0/O` nem `1/I/l`.

## Regra da distribuição do correspondente

O correspondente só é atribuído **depois que o imóvel entra em negociação**. O sistema
escolhe entre os `ativo = true` e `disponivel = true` o que tem **menos processos abertos**;
empate é aleatório. Corretor ou administrador pode trocar, e a troca fica na auditoria.

Duas consequências que não podem se perder:

- **A atribuição é disparada pela negociação, não por esta task.** Aqui entra o usecase
  `EscolherCorrespondente`, sem rota HTTP, chamado pelo usecase de negociação com o `ctx`
  recebido. É por isso que a permissão vive no `Handler` e não na rota.
- **Sem correspondente disponível** é estado real, não exceção esquecida. Devolve
  `SEM_CORRESPONDENTE_DISPONIVEL`; a negociação prossegue sem atribuição e entra na fila de
  decisão do administrador. Nunca atribuir a alguém inativo para "não travar".

## Usecases e permissão

| Usecase | `papeis` | Rota |
|---|---|---|
| `ConvidarUsuario` | `ADMIN_GERAL` | `POST /equipe/convites` → 201 |
| `AceitarConvite` | público | `POST /equipe/convites/:token/aceitar` |
| `DesativarUsuario` | `ADMIN_GERAL` | `PATCH /equipe/:id/ativo` |
| `EditarPermissoes` | `ADMIN_GERAL` | `PATCH /equipe/:id/papel` |
| `DefinirDisponibilidade` | `CORRESPONDENTE`, `ADMIN_GERAL` | `PATCH /equipe/:id/disponibilidade` |
| `ListarEquipe` | `ADMIN_GERAL` | `GET /equipe` — inclui carga calculada |
| `RedistribuirProcessos` | `ADMIN_GERAL` | `POST /equipe/redistribuicao` |
| `EscolherCorrespondente` | — (interno) | sem rota |

Regras de autorização que precisam de teste próprio:

- `EditarPermissoes` e `DesativarUsuario` são **exclusivos do `ADMIN_GERAL`**.
  `ADMIN_IMOVEIS` não é administrador de gente.
- Ninguém desativa a si mesmo, e o último `ADMIN_GERAL` ativo não pode ser desativado —
  senão o sistema fica sem quem administre.
- `DefinirDisponibilidade` no próprio registro é permitida ao correspondente; no registro
  de outra pessoa, só `ADMIN_GERAL`. A checagem compara `ctx.usuario.id` com o `:id` da rota.

## Convite

Token de uso único, com validade, guardado com hash — não em claro. Aceitar o convite cria
a senha e configura o 2FA (telas 4 e 2 do mapa de wireframes) e **invalida o token na mesma
transação**. Convite expirado e convite já usado são erros distintos; a tela precisa
distinguir para orientar a pessoa.

## Redistribuição

Individual e em lote, exclusiva do administrador. Cada processo movido gera um registro de
auditoria com origem, destino, quem moveu e quando. Em lote é **uma transação só**: ou todos
os processos trocam de dono ou nenhum troca. Lote parcial deixa a carga inconsistente e não
dá para reconstruir quem estava com o quê.

## Mapa de erros da rota

`USUARIO_NAO_ENCONTRADO` → 404 · `CONVITE_EXPIRADO` → 410 · `CONVITE_JA_UTILIZADO` → 409 ·
`SEM_CORRESPONDENTE_DISPONIVEL` → 409 · `ULTIMO_ADMIN_GERAL` → 409 ·
`NAO_PODE_DESATIVAR_A_SI_MESMO` → 422.

## Testes exigidos

1. Código do corretor é gerado uma vez e sobrevive a edição de perfil e a desativação.
2. Escolha do correspondente pega o de menor carga; com empate, o resultado sai do conjunto
   dos empatados.
3. Correspondente inativo ou indisponível nunca é escolhido.
4. Sem ninguém disponível, devolve `SEM_CORRESPONDENTE_DISPONIVEL` — não lança 500 nem
   atribui a inativo.
5. Convite: aceitar duas vezes falha na segunda; token expirado falha com erro próprio.
6. Não é possível desativar o último `ADMIN_GERAL` ativo, nem a si mesmo.
7. `ADMIN_IMOVEIS` e `CORRETOR` recebem 403 em `EditarPermissoes`.
8. Redistribuição em lote com um processo inválido no meio não move nenhum.
9. Carga listada bate com a contagem real de processos abertos após uma redistribuição.

## Armadilhas do repositório

- `biome check --write` quebra o `tsyringe-neo`; import de repositório injetado leva
  `biome-ignore lint/style/useImportType` inline.
- Postgres local na **5437**, via Supabase CLI.
- Migration nova sempre; não editar migration já aplicada.

## Critério de pronto

`bun run tsc`, `bun run lint` e `bun run test` limpos com a stack local no ar, rotas
exercitadas por teste de handler, e o número de testes novos anotado num comentário da task.
