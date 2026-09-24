# Hub sem admin · Fase 2C — todo cliente do app tem corretor · Implementation Plan

**Goal:** o cliente que entra pelo app ganha corretor na hora: o do link, quando o código é de um
corretor ativo; senão, o de menor carga. "Não existe lead sem corretor" (spec, decisão 5).

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md` — decisão 5 e "O que muda no
domínio › Equipe" ("Distribuir o cliente do app sem código de corretor, por menor carga, no momento em
que a jornada cria o cliente").

**Base:** `integracao/fase-2` depois da 2B (#79). Entrega por PR na `integracao/fase-2`.

## O que a leitura do código mudou no escopo

- **O link do corretor nunca foi ligado.** `IdentificarCliente` aceita `codigoCorretor` e o ignora
  ("resolver o código é da task de equipe"): hoje todo cliente do app nasce sem corretor. A 2C faz as
  duas coisas — o código e a distribuição.
- **Os avisos novos já existem.** O aviso de desistência e o do pedido de liberação chegam aos Donos
  desde a 2A; o de cancelamento, ao correspondente, desde a fase 1. O que falta é a visão geral do
  Dono que os reúne — é tela, e vai para a 2D.

## Decisões desta fase

1. **Carga do corretor = clientes em atendimento** (escolha do Gabriel, 24/09). Conta cada cliente da
   carteira que tem negociação ativa, interesse vivo, lead aberto (`NOVO`, `CONTATO_PENDENTE`,
   `CONTATO_REALIZADO`, `EM_AVALIACAO`) ou jornada ainda não concluída (fora de `CONTA_CRIADA` e
   `RECUSADA`). É o mesmo raciocínio do correspondente — trabalho em aberto — e não pune quem já vendeu.
2. **Empate é sorteado** (`randomInt`), como no `EscolherCorrespondente`: com todo mundo em zero, "o
   primeiro" receberia todos.
3. **Código do link:** vale se for de um corretor **ativo**. Código desconhecido ou de quem saiu cai na
   distribuição — o cliente não fica sem corretor por causa de um link velho.
4. **Cliente antigo sem corretor** (criado antes desta fase) ganha corretor na próxima vez que abrir o
   app. Não há migration de distribuição em lote: a carga muda a cada atribuição, e em SQL puro o lote
   inteiro cairia no mesmo corretor. Quem tem corretor continua com ele — trocar é transferência, do Dono.
5. **Sem nenhum corretor ativo**, o cliente nasce sem corretor em vez de o app recusar a entrada: a
   porta do app não pode depender da equipe estar montada. É o estado de hoje, e a próxima abertura do
   app o corrige.

---

### Task 1: carga e corretores ativos

**Files:** `equipe/repositories/{CarteiraDoCorretor,DrizzleCarteiraDoCorretor,MockCarteiraDoCorretor}.ts`
(`emAtendimento(ids, tx): Map<id, n>`), `equipe/repositories/{UsuarioRepository,Drizzle…,Mock…}.ts`
(`findCorretoresAtivos(tx)`), testes no Postgres.

### Task 2: `EscolherCorretor`

**Files:** `equipe/usecases/EscolherCorretor.ts` (+ teste), `equipe/usecases/index.ts`, `equipe/registry.ts`.

Sem rota, como o `EscolherCorrespondente`: quem chama é o `IdentificarCliente`. Entrada
`{ codigoCorretor? }`, saída `{ corretorId: string | null }`.

Testes: código de corretor ativo vence; código de inativo ou desconhecido cai na distribuição; menor
carga vence; empate sorteia entre os empatados; ninguém ativo devolve `null`.

### Task 3: o app atribui

**Files:** `cliente/usecases/IdentificarCliente.ts` (+ teste), `shared/auditoria/acoes.ts`
(`identificar_cliente` ganha `corretorId`), testes que montam o `IdentificarCliente` passam a registrar
a equipe.

Testes: cliente novo com código vai ao corretor do link; sem código, ao de menor carga; cliente antigo
sem corretor ganha um; cliente com corretor não muda, nem com código de outro.
