# API · Cliente e Lead

**ClickUp:** [86e34a8t5](https://app.clickup.com/t/86e34a8t5) · **Responsável:** Cauet nunes · **Prioridade:** high
**Escrita em:** 2026-09-08, contra o código em `packages/api`

Quem chega e quem vira cliente.

Telas: A02, A03, A04, B02, B03, B04.

> **Status:** a task está marcada `em progresso` desde 04/09, mas nenhuma implementação
> aparece em nenhuma branch inspecionada. Confirmar com o Cauet se existe trabalho local
> antes de começar do zero — esta spec descreve o alvo, não desfaz o que já exista.

## Ordem

Depende de `API · Empreendimento e Unidade` para referenciar unidade, e de
`API · Usuario e equipe` para o código do corretor que atribui o lead. Começar pelo
`Lead`, que não precisa de nenhuma das duas.

## `Lead` — quem foi bloqueado na simulação e ainda pode voltar

```
NOVO ──► CONTATO_PENDENTE ──► CONTATO_REALIZADO ──► EM_AVALIACAO ──► RECUPERADO
  │              │                     │                  │
  └──────────────┴─────────────────────┴──────────────────┘
                              ▼
                  SEM_POSSIBILIDADE_NO_MOMENTO
```

`RECUPERADO` e `SEM_POSSIBILIDADE_NO_MOMENTO` são saídas. `SEM_POSSIBILIDADE_NO_MOMENTO`
não é terminal: o nome diz "no momento", e a pessoa volta para `NOVO` quando procura de
novo. `RECUPERADO` é terminal — dali nasce o `Cliente`.

**Liberação manual pelo corretor:** não precisa de aprovação, mas **exige motivo** e gera
auditoria imutável.

### O defeito que a revisão do wireframe já apontou

Registrado em `Dados: casos-limite que o wireframe expôs` (86e34d7yz):

- **Lead liberado continua na fila.** A liberação precisa mudar o estado **e** tirar o lead
  da fila **na mesma transação**. Liberar duas vezes gera dois eventos de auditoria
  contraditórios sobre o mesmo lead. O botão `Liberar` some porque o estado mudou, não
  porque a tela escondeu.
- **Contagem de filtro que não fecha com o total.** Os contadores das abas saem da **mesma
  consulta** que a lista. Todo estado do fluxo precisa de bucket, inclusive as duas saídas —
  foi a falta de um estado que fez a soma não bater três vezes no desenho.

## `Cliente` — carteira e jornada única

Um cliente, uma `Jornada`. O agregado `Jornada` já existe (15 estados, `GET /jornada`); esta
task **liga** o `Cliente` a ele, não reimplementa.

- **Cliente em dois estágios ao mesmo tempo é bug.** A fila do dia do corretor deriva do
  estágio real da jornada, nunca de uma lista própria mantida em paralelo. Se a fila for
  materializada por performance, ela é cache derivado e tem que ser reconstruível.
- CPF é dado pessoal sensível: guardar normalizado, indexar por hash quando servir só para
  busca exata, e nunca cair em log.

## Escopo de visibilidade — a decisão central desta task

| Perfil | Enxerga |
|---|---|
| `CORRETOR` | só a própria carteira |
| `CORRESPONDENTE` | o cliente apenas dentro dos processos atribuídos |
| `ADMIN_GERAL` | todos |
| `ADMIN_IMOVEIS` | **nada disso** |

**O escopo mora no usecase, via `ExecutionContext`, e não em policy SQL.** Já está decidido
e não se rediscute aqui. A consequência prática: todo usecase de leitura recebe `ctx` e
aplica o filtro antes de montar a consulta; nenhum deles confia na rota.

Corolário que precisa de teste: `ADMIN_IMOVEIS` recebe 403 em **todos** os endpoints desta
task. É o mesmo teste de separação da task de estoque, visto do outro lado.

## Usecases e permissão

| Usecase | `papeis` | Rota |
|---|---|---|
| `RegistrarLead` | público | `POST /leads` → 201 |
| `ListarLeads` | `CORRETOR`, `ADMIN_GERAL` | `GET /leads` — com contadores por estado |
| `ObterLead` | `CORRETOR`, `ADMIN_GERAL` | `GET /leads/:id` |
| `AvancarLead` | `CORRETOR`, `ADMIN_GERAL` | `PATCH /leads/:id/estado` |
| `LiberarLead` | `CORRETOR`, `ADMIN_GERAL` | `POST /leads/:id/liberacao` — exige motivo |
| `ListarClientes` | `CORRETOR`, `CORRESPONDENTE`, `ADMIN_GERAL` | `GET /clientes` |
| `ObterCliente` | `CORRETOR`, `CORRESPONDENTE`, `ADMIN_GERAL` | `GET /clientes/:id` — jornada em linha do tempo |
| `AtribuirCorretor` | `ADMIN_GERAL` | `PATCH /clientes/:id/corretor` |

`RegistrarLead` é `publico = true`, como o `IniciarJornada`: roda antes de existir conta.
Aceita o código do corretor no link para atribuição direta; código inválido não derruba o
registro, o lead entra sem corretor e cai na fila geral.

## Mapa de erros da rota

`LEAD_NAO_ENCONTRADO` / `CLIENTE_NAO_ENCONTRADO` → 404 · `TRANSICAO_DE_LEAD_INVALIDA` → 409 ·
`MOTIVO_DE_LIBERACAO_OBRIGATORIO` → 422 · `LEAD_JA_LIBERADO` → 409 ·
`FORA_DO_ESCOPO_DO_USUARIO` → 403.

`FORA_DO_ESCOPO_DO_USUARIO` é 403, não 404: o recurso existe, a pessoa é que não alcança.

## Testes exigidos

1. Cada transição válida do `Lead`, e uma inválida por estado de origem.
2. `RECUPERADO` é terminal; `SEM_POSSIBILIDADE_NO_MOMENTO` admite volta para `NOVO`.
3. Liberar exige motivo; liberar duas vezes falha na segunda com `LEAD_JA_LIBERADO`.
4. A liberação muda o estado e retira da fila **na mesma transação**: forçar erro depois da
   mudança e provar que nenhum dos dois efeitos persistiu.
5. Contadores das abas somam exatamente o total da lista, com todo estado representado.
6. Corretor A não lê lead nem cliente do corretor B — 403, não lista vazia.
7. Correspondente lê o cliente dentro do processo atribuído e não lê fora dele.
8. `ADMIN_IMOVEIS` recebe 403 em todos os endpoints desta task.
9. Um cliente nunca aparece em dois estágios: a fila do corretor derivada da jornada bate
   com o estado do agregado `Jornada`.
10. `RegistrarLead` com código de corretor inválido registra o lead sem corretor.
11. Repositório mock guarda **cópia**, não referência.

## Armadilhas do repositório

- `biome check --write` quebra o `tsyringe-neo`; import de repositório injetado leva
  `biome-ignore lint/style/useImportType` inline.
- Postgres local na **5437**, via Supabase CLI.
- Migration nova sempre; não editar migration já aplicada.

## Critério de pronto

`bun run tsc`, `bun run lint` e `bun run test` limpos com a stack local no ar, rotas
exercitadas por teste de handler, e o número de testes novos anotado num comentário da task.
