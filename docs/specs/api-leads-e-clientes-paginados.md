# API · Leads e clientes paginados (task 121)

Contrato das quatro leituras do Hub que a task 122 consome. A página é do servidor: 10 linhas e o total
do recorte de quem lê.

## Rotas

| Tela | Rota | Quem lê | Escopo |
|---|---|---|---|
| A02 Leads | `GET /hub/gerente/leads` (apelido `/hub/dono/leads`) | Gerente | a fila de todos os corretores |
| B02 Meus leads | `GET /hub/corretor/leads` | Corretor, e a gerente no modo corretor | a carteira de quem lê |
| A03 Clientes | `GET /hub/admin/clientes` | Gerente e correspondente | todos; o correspondente, só os dos processos dele |
| B04 Meus clientes | `GET /hub/corretor/clientes` | Corretor, e a gerente no modo corretor | a carteira de quem lê |

O escopo vem da sessão, nunca da query. "Dono" é o nome antigo do Gerente.

## Entrada

`?pagina=N`, inteiro a partir de 1. `0`, negativa, fracionada ou texto: 400 `ENTRADA_INVALIDA`.

O tamanho é fixo em 10 e não se escolhe: `porPagina` (ou qualquer outro parâmetro de tamanho) na query
é ignorado.

- **Clientes (A03, B04):** sem `pagina`, a primeira.
- **Leads (A02, B02):** a paginação só liga com `pagina` na query. Sem ela a resposta é a de antes da
  task 121 (A02: as 50 primeiras; B02: a lista inteira) e não traz o campo `pagina`. É o que o Hub de
  antes da 122 lê. **A 122 manda `pagina` sempre, inclusive `pagina=1`**, e remove esse modo antigo
  quando sair.

A B02 ganhou `?busca=` (trecho do nome ou dígitos do CPF, a régua da A02). A busca local da tela só
enxerga a página lida, então a 122 troca por esta.

## Resposta

Os campos de cada tela seguem os de antes. A lista vem em `leads` ou `clientes`, e a página em:

```json
"pagina": { "atual": 2, "porPagina": 10, "total": 37 }
```

- `total`: as linhas do recorte da lista, com o escopo do papel e tudo o que a query filtrou (aba,
  busca, corretor, triagem, atribuição, origem, crédito, etapa). Não é o `contagem.TODOS`, que conta a
  fila sem a aba e sem a busca.
- `porPagina`: sempre 10 nestas quatro. A tela lê daqui, e não de uma constante.
- `contagem`, `indicadores`, `enviados` e os demais campos não mudam com a página.
- Página depois do fim: lista vazia, com `atual` igual à pedida e o `total` certo. A tela volta para a
  última (`paginaDeVolta`, no site).
- Lista vazia: `total: 0`.
- Nos leads, o campo `pagina` na resposta é o sinal de que a API pagina. Sem ele (a API de antes do
  deploy), a tela mostra a lista como hoje.

## Ordem

Estável entre as páginas: toda ordem termina no `id`.

| Lista | Ordem |
|---|---|
| A02 | vencendo o prazo primeiro, depois `updated_at`, depois `id`; com `ordem=RECENTES`, `created_at` e `id` decrescentes |
| B02 | `updated_at` e `id` crescentes |
| A03, B04 | `atualizado_em` decrescente, depois `id` |

## Fora desta task

- `GET /leads` e `GET /clientes` (`limite`/`offset`, sem total): nenhuma tela lê, e ficaram como estavam.
- As outras listas do Hub (A07 financiamentos, A12 auditoria) seguem com 50 por página.
