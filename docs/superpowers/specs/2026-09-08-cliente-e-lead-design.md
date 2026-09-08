# Cliente e Lead — design

**Status:** aprovado em 2026-09-08
**Task:** `API · Cliente e Lead` (86e34a8t5)
**Telas que dependem:** A02, A03, A04, B02, B03, B04

Quem chega, quem fica bloqueado e quem vira cliente. Este documento cobre os dois agregados,
o escopo de visibilidade por papel e a ligação que faltava entre a jornada e a pessoa. Não
cobre interesse, visita nem negociação, que são agregados próprios.

## O problema que abre o assunto

`IniciarJornada` recebe hoje um `clienteId: z.uuid()` que nenhum lugar do sistema gera. Não
existe tabela `cliente`, não existe endpoint que devolva esse id, e `jornada.cliente_id` é um
uuid solto, sem chave estrangeira. O teste passa porque inventa um uuid; o app não teria de
onde tirar um.

O agregado `Cliente` fecha esse cano. E, ao fechá-lo, decide retroativamente o que aquele id
sempre significou.

## Decisões

| Área | Decisão | Motivo |
|---|---|---|
| Identidade | Uma pessoa só: `cliente` nasce no CPF e nunca troca de registro | `Lead` e `Cliente` como tabelas separadas duplicariam CPF e nome, e recuperar um lead viraria cópia de dado entre tabelas com duas fontes da verdade |
| `Lead` | Acompanhamento comercial de um bloqueio, apontando para o cliente | O bloqueio é um evento na vida da pessoa, não uma pessoa diferente |
| Ligação com a jornada | Usecase novo `IdentificarCliente`, e `IniciarJornada` fica intacto | Um usecase aditivo não muda o contrato de um agregado de outra pessoa. Juntar as duas chamadas em uma é decisão de quem for construir o app |
| Escopo de visibilidade | No usecase, via `ExecutionContext` | Policy SQL seria a segunda fonte da verdade que o backlog de infra já rejeitou |
| Auditoria | Motivo, autor e data gravados no próprio `lead` | `EventoAuditoria` é de outra task e ainda não existe; inventar a tabela dela agora criaria retrabalho |

### O que não entra

Distribuição padrão de corretores quando o link vem sem código — é da task de equipe.
Emissão de evento de auditoria. Escopo do correspondente, que depende de `Negociacao` e
`ProcessoCaixa`.

## `Cliente`

A pessoa, do CPF em diante.

```
id           Id
cpf          CPF          value object que já existe em shared/objects
nome         string|null  no momento do CPF o app não sabe mais nada
email        string|null
telefone     string|null
corretorId   Id|null      a carteira
```

Nome, e-mail e telefone nascem nulos de propósito. O onboarding começa com o cliente
digitando só o CPF, e o resto aparece depois — no documento, na confirmação de identidade,
no contato do corretor. Uma entidade que exigisse nome na criação obrigaria a inventar um.

`corretorId` é anulável porque o link com código do corretor atribui na hora, e o link sem
código depende da distribuição padrão, que não existe ainda. Cliente sem corretor é estado
legítimo e a lista do administrador precisa mostrá-lo.

Comportamento: identificar-se pelo CPF, receber os dados de contato quando eles aparecem e
mudar de carteira. Nada além disso — o que o cliente *faz* mora na jornada, no interesse e na
negociação.

## `Lead`

O acompanhamento comercial de quem foi bloqueado na simulação e ainda pode voltar. Máquina de
estados no mesmo molde da `Jornada`, com o `TRANSICOES` explícito e o `transicionar` privado
recusando o que não está declarado.

```
NOVO → CONTATO_PENDENTE → CONTATO_REALIZADO → EM_AVALIACAO
 └───────────┴──────────────────┴──────────────────┴──→ RECUPERADO        (só via liberar)
 └───────────┴──────────────────┴──────────────────┴──→ SEM_POSSIBILIDADE
                                                              ↓
                                                       CONTATO_PENDENTE
```

`RECUPERADO` é terminal e alcançável **de qualquer estado não terminal**, mas exclusivamente
pela `liberar()`, que exige motivo. `registrarContato()` recusa esse destino. São duas regras
que se sustentam: obrigar o corretor a clicar por três estados antes de poder destravar seria
burocracia que nenhuma tela pede, e deixar `registrarContato` chegar lá abriria um caminho de
recuperar sem motivo — que é justamente o rastro de que a regra não abre mão.

`SEM_POSSIBILIDADE` **não** é terminal: a tela chama esse estado de "sem possibilidade *no
momento*", e a saída é uma decisão do corretor sobre agora, não sobre sempre. Retomar devolve
o lead para `CONTATO_PENDENTE`.

Um lead por cliente. O bloqueio só acontece saindo de `CPF_INFORMADO`, e a jornada não volta
para lá, então a pessoa não é bloqueada duas vezes.

### Liberação manual

O corretor libera a continuação sem pedir aprovação a ninguém, mas **o motivo é obrigatório** —
a entidade recusa ausência e recusa string vazia. Junto com o motivo ficam gravados quem
liberou e quando.

Isso é o registro imutável que a regra pede, na ausência de `EventoAuditoria`: o lead nunca
apaga o motivo de uma liberação, e uma liberação não pode ser desfeita para esconder o
rastro.

## A transição que falta na `Jornada`

Liberar a continuação não é mudança de estado do lead apenas — tem que destravar a jornada da
pessoa. E hoje o bloqueio é beco sem saída:

```ts
[EstadoJornada.BLOQUEADO_CORRETOR]: [],
```

Entra `BLOQUEADO_CORRETOR → PODE_CONTINUAR` e o método `liberadaPeloCorretor()`. A mudança é
aditiva: nenhuma transição existente muda, nenhum estado de passagem é dividido, nenhum
comportamento atual quebra. É o único ponto deste trabalho que toca o agregado `jornada`, e
o PR sinaliza isso no corpo.

Sem ela, `LiberarContinuacao` mudaria o estado do lead e não destravaria nada — a
funcionalidade pela metade, com a tela B03 mentindo para o corretor.

## Escopo — quem enxerga quem

A regra mora no usecase, via `ExecutionContext`, num `EscopoDeClientes` só, para que
`Interesse` e `Negociacao` reusem em vez de recopiar o `if`.

| Papel | Alcance |
|---|---|
| `ADMIN_GERAL` | Todos |
| `CORRETOR` | `corretor_id = ctx.usuario.id` |
| `CORRESPONDENTE` | Nada, hoje |
| `ADMIN_IMOVEIS` | Barrado no `papeis` do `Handler` |
| `CLIENTE` | Barrado no `papeis` do `Handler` |

O correspondente deveria enxergar o cliente dentro dos processos que lhe foram atribuídos, e
os agregados que definem "atribuído" — `Negociacao` e `ProcessoCaixa` — não existem. A lista
volta vazia, com o ponto de extensão marcado no código. Inventar agora a regra de outra task
seria decidir por quem ainda vai desenhá-la.

## Persistência

Duas tabelas novas, ambas com `enableRLS()` e nenhuma policy, que é o que fecha o schema
`public` para a Data API do Supabase. O acesso é sempre pela API, com a service role.

| Objeto | Regra |
|---|---|
| `cliente.cpf` | `unique` — é a identidade da pessoa no sistema |
| `cliente.corretor_id` | `→ usuario(id)`, anulável |
| `lead.cliente_id` | `→ cliente(id)`, `unique` |
| `jornada.cliente_id` | `→ cliente(id)` — a FK que faltava |

A FK da jornada é DDL aditivo e não muda uma linha do agregado `jornada`. Antes de gerar a
migration, verificar se produção tem jornada com `cliente_id` que não corresponde a cliente
nenhum: se houver, a constraint não sobe e o dado precisa ser resolvido primeiro.

Migrations pelo Drizzle, como sempre. Nada de criar tabela pelo Studio.

## Usecases

| Usecase | Papéis | O que faz |
|---|---|---|
| `IdentificarCliente` | público | CPF entra, cliente sai — acha ou cria. Aceita código do corretor opcional |
| `AbrirLead` | `ADMIN_GERAL`, `CORRETOR` | Abre o acompanhamento de um cliente com jornada bloqueada |
| `ListarClientes` | `ADMIN_GERAL`, `CORRETOR`, `CORRESPONDENTE` | Carteira conforme o escopo acima |
| `ObterCliente` | idem | Resumo do cliente, respeitando o mesmo escopo |
| `ListarLeads` | `ADMIN_GERAL`, `CORRETOR` | A fila de bloqueados da tela B02 |
| `RegistrarContato` | `ADMIN_GERAL`, `CORRETOR` | Move o lead para o estado informado |
| `LiberarContinuacao` | `ADMIN_GERAL`, `CORRETOR` | Motivo obrigatório; destrava a jornada |
| `EncerrarSemPossibilidade` | `ADMIN_GERAL`, `CORRETOR` | A saída lateral |

`IdentificarCliente` é público pelo mesmo motivo que `IniciarJornada` é: roda antes de existir
conta. Quando o CPF já tem cliente, ele devolve o existente sem alterar nada — inclusive o
código do corretor é ignorado se a pessoa já tem carteira, porque trocar o dono de um cliente
é redistribuição, que é ação de administrador e não efeito colateral de abrir o app.

`AbrirLead` é o ponto de entrada do agregado. O lead nasce quando a jornada vai para
`BLOQUEADO_CORRETOR`, e a integração com o Serasa que produz esse bloqueio não existe ainda —
sem ele o agregado nasceria inalcançável. Hoje quem chama é o Hub; quando o Serasa existir, é
aqui que o bloqueio desemboca.

`RegistrarContato` recebe o estado de destino em vez de "avançar um passo": a fila da tela B02
não é uma esteira, e é a entidade que diz se aquele salto é legítimo. É também por ele que um
lead sai de `SEM_POSSIBILIDADE` de volta para `CONTATO_PENDENTE` — retomar não é um usecase
próprio, é a mesma transição de sempre.

Todo import de token de DI carrega o `// biome-ignore lint/style/useImportType`, pela
armadilha registrada no `CLAUDE.md`.

## Testes

Teste antes da implementação nas entidades e nos usecases, como o `CLAUDE.md` exige.

- `Lead.test.ts` — cada transição válida, cada inválida, motivo ausente e motivo vazio
- `Cliente.test.ts` — CPF inválido, dados de contato chegando depois, troca de carteira
- Um `.test.ts` por usecase, sobre `MockClienteRepository` e `MockLeadRepository`
- `ClienteRepository.test.ts` e `LeadRepository.test.ts` de integração, espelhando
  `JornadaRepository.test.ts`
- O escopo por papel testado no usecase: corretor não alcança carteira alheia,
  correspondente volta vazio, admin de imóveis é barrado antes de chegar ao domínio
