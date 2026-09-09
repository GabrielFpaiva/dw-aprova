# API · Empreendimento e Unidade

**ClickUp:** [86e34a8r2](https://app.clickup.com/t/86e34a8r2) · **Responsável:** Gabriel · **Prioridade:** urgent · **Estimativa:** 24h
**Escrita em:** 2026-09-08, contra o código em `packages/api`

O estoque, que todo o resto referencia — cliente, interesse, negociação e financiamento
apontam para uma unidade. **É a primeira task de domínio da sprint; nada depende de menos
coisas e mais coisas dependem dela.**

Telas: A09, A10, B10.

Segue o molde da `Jornada`, com os defeitos dela já corrigidos — ver
`API · Dívida técnica da Jornada` (86e35yk9g), que roda antes desta.

## Onde o código mora

`packages/api/src/estoque/`, espelhando `src/jornada/`: `entities/`, `usecases/`,
`repositories/`, `handlers/`, `errors/`, `enums/`. Schema Drizzle em
`shared/db/drizzle/schema/`, uma migration nova por tabela.

## Modelo

**`Empreendimento`** — raiz de agregado.

| Campo | Tipo | Nota |
|---|---|---|
| `id` | uuid | |
| `nome` | varchar | |
| `endereco` | objeto de valor | logradouro, número, bairro, cidade, UF, CEP |
| `descricao` | text | |
| `caracteristicas` | text[] | lazer, portaria, etc. |
| `galeria` | jsonb | chaves do bucket do Storage, **não** URLs — a URL assinada é gerada na leitura |
| `publicado` | boolean | default `false` |

**`Unidade`** — raiz de agregado própria, referencia `empreendimentoId`. Não é entidade
filha: o volume é grande e as transições de estado são independentes por unidade.

| Campo | Tipo | Nota |
|---|---|---|
| `id` | uuid | |
| `empreendimentoId` | uuid FK | |
| `bloco`, `numero`, `andar` | varchar / int | |
| `planta` | varchar | |
| `quartos`, `metragem` | int / numeric | |
| `valor` | numeric(12,2) | é dinheiro exibido; numeric, não inteiro de centavos |
| `estado` | enum | abaixo |
| `motivoBloqueio` | text \| null | obrigatório quando `BLOQUEADA` |

Único composto: `(empreendimentoId, bloco, numero)`. Duas unidades com o mesmo número no
mesmo bloco é erro de cadastro, não estado válido.

## Máquina de estados da `Unidade`

```
DISPONIVEL ──► EM_NEGOCIACAO ──► RESERVADA ──► VENDIDA
     ▲               │                │
     └───────────────┴────────────────┘   (cancelamento volta para DISPONIVEL)

DISPONIVEL ◄──► BLOQUEADA        (só admin; exige motivo)
```

Regras que a **entidade** precisa impor, não o banco:

- `VENDIDA` é terminal. Nenhuma transição sai dela.
- `BLOQUEADA` só entra a partir de `DISPONIVEL` e só volta para `DISPONIVEL`. Não se
  bloqueia unidade em negociação — cancela primeiro.
- Entrar em `BLOQUEADA` **exige** `motivoBloqueio` não vazio; sair limpa o campo.
- Transição inválida lança `TRANSICAO_DE_UNIDADE_INVALIDA` com origem e destino no payload.

**`EM_NEGOCIACAO` não é acionável por esta task.** Quem move a unidade para lá é o usecase
de iniciar negociação, na task `API · Negociação e solicitações administrativas`. Aqui
entra apenas o método do agregado e o teste dele.

O **índice único parcial de uma negociação ativa por unidade**, citado na descrição
original da task, mora na tabela `negociacao` — sai com aquela task, não com esta. Não
antecipar.

## Histórico

Tabela `unidade_historico`, append-only: `unidadeId`, `de`, `para`, `motivo`, `usuarioId`,
`criadoEm`. Gravada **na mesma transação** da mudança de estado, dentro do
`withTransaction` do usecase. Sem update, sem delete — mesmo compromisso da auditoria.

## Usecases e permissão

A permissão vai no `papeis` do `Handler`, nunca na rota — o `Handler` também é chamado por
job e por outro usecase, onde não existe requisição HTTP para checar nada.

| Usecase | `papeis` | Rota |
|---|---|---|
| `CriarEmpreendimento` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `POST /empreendimentos` → 201 |
| `EditarEmpreendimento` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `PUT /empreendimentos/:id` |
| `PublicarEmpreendimento` / `OcultarEmpreendimento` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `PATCH /empreendimentos/:id/publicacao` |
| `ListarEmpreendimentos` | — (só autenticado) | `GET /empreendimentos` |
| `ObterEmpreendimento` | — | `GET /empreendimentos/:id` |
| `CriarUnidade` / `EditarUnidade` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `POST` / `PUT /unidades` |
| `ListarUnidades` | — | `GET /empreendimentos/:id/unidades` |
| `BloquearUnidade` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `PATCH /unidades/:id/bloqueio` |
| `LiberarUnidade` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `PATCH /unidades/:id/bloqueio` |
| `ObterHistoricoDaUnidade` | `ADMIN_GERAL`, `ADMIN_IMOVEIS` | `GET /unidades/:id/historico` |

**Leitura pelo app do cliente:** `ListarEmpreendimentos` e `ListarUnidades` só devolvem
`publicado = true` e unidade `DISPONIVEL` quando `ctx.usuario.papel === CLIENTE`. O filtro
fica no usecase via `ExecutionContext`, não em policy SQL — mesma decisão registrada em
`API · Cliente e Lead`.

**`ADMIN_IMOVEIS` é o teste da separação.** Esse perfil enxerga estoque e nada de cliente,
CPF, documento ou financiamento. Se ele chegar em dado de pessoa por aqui, o recorte de
papéis está errado.

## Mapa de erros da rota

`TRANSICAO_DE_UNIDADE_INVALIDA` → 409 · `UNIDADE_NAO_ENCONTRADA` /
`EMPREENDIMENTO_NAO_ENCONTRADO` → 404 · `UNIDADE_DUPLICADA` → 409 ·
`MOTIVO_DE_BLOQUEIO_OBRIGATORIO` → 422.

O que não estiver mapeado vira 500 de propósito.

## Testes exigidos

1. Cada transição válida da máquina de estados, e ao menos uma inválida por estado de origem.
2. `VENDIDA` recusa toda saída.
3. Bloquear sem motivo falha; liberar limpa o motivo.
4. `restore()` recusa linha com estado inválido ou `BLOQUEADA` sem motivo.
   **Não repetir o defeito da `Jornada`.**
5. Histórico gravado na mesma transação: forçar erro depois da mudança de estado e provar
   que nem o estado nem o histórico persistiram.
6. Unidade duplicada em `(empreendimento, bloco, numero)` é recusada.
7. Permissão: `CORRETOR` não cria nem bloqueia unidade; `CLIENTE` não vê empreendimento
   oculto nem unidade não-disponível.
8. Repositório mock guarda **cópia**, não referência.

## Armadilhas do repositório

- `biome check --write` reescreve import de valor como `import type` e quebra o
  `tsyringe-neo` em runtime (`TypeInfo not known for "Object"`). Import de repositório
  injetado leva `biome-ignore lint/style/useImportType` inline, como em `IniciarJornada.ts`.
- Postgres local na **5437**, via Supabase CLI. `supabase seed buckets --local` antes de
  mexer em galeria.
- Migration nova sempre; não editar migration já aplicada.

## Critério de pronto

`bun run tsc`, `bun run lint` e `bun run test` limpos com a stack local no ar, rotas
exercitadas por teste de handler, e o número de testes novos anotado num comentário da task.


### Chaves de galeria

A galeria aceita exclusivamente `galeria/<identificador>.<extensão>`, com identificador
ASCII alfanumérico, hífen ou underscore e extensão jpg, jpeg, png, webp ou avif.
Esse namespace é reservado a imagens de imóveis administradas pelos papéis de estoque;
arquivos pessoais devem permanecer nos namespaces de documentos. O provisionamento
das imagens deve verificar o conteúdo e usar identificadores únicos. Chaves antigas
fora desse formato não são assinadas nem devolvidas nas leituras. Imagens ausentes
são omitidas das URLs; as chaves válidas permanecem disponíveis para correção.
