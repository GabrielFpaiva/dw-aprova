# Hub sem admin · Fase 2B — a carteira muda de corretor · Implementation Plan

**Goal:** o Dono transfere a carteira de um corretor para outro, e desativar um corretor com carteira
exige o destino, na mesma transação. Nenhuma carteira fica presa a uma conta inativa.

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md` — decisão "Quando um corretor
sai" (Adotadas por padrão), "O que muda no domínio › Equipe" (`TransferirCarteira`) e "Testes"
("Desativar corretor sem destino é recusado; com destino, a carteira muda inteira").

**Base:** `integracao/fase-2` depois do merge da 2A (#76). Entrega por PR na `integracao/fase-2`.

**Fora da 2B:** a tela (A11 com o seletor de destino) é da 2D, que passa pelo pen. Até lá, desativar
pela A11 um corretor com carteira responde 422 com a mensagem do erro — a integração não vai a
produção antes da 2D/2E.

## Global Constraints

- Mesmas da 2A: testes da API de dentro de `packages/api`; `biome-ignore` nos imports de token de
  DI; `biome check --write` só nos caminhos tocados; commits em inglês.
- **Uma transação só**, auditoria inclusive (o molde é `RedistribuirProcessos`).
- A negociação transferida **mantém o correspondente** (spec). O processo na Caixa não se toca.
- O histórico não se reescreve: interesse encerrado, visita que já teve desfecho e negociação
  encerrada ficam com quem atendeu (comentários de `schema/interesse.ts` e `schema/visita.ts`).

## Decisões desta fase

1. **O que a carteira leva.** A spec cita clientes, negociações ativas e visitas futuras. Ao ler o
   código: o interesse guarda o próprio `corretor_id`, e é por ele que `AvancarInteresse` decide quem
   age e `AgendarVisita` copia o corretor. Sem mover o interesse **vivo**, o corretor novo não avança
   nem agenda nada dos clientes que recebeu — o contrário do que a spec quer ("o corretor novo age").
   Então a carteira é: clientes (`cliente.corretor_id`), negociações ativas, interesses vivos
   (fora de `CONVERTIDO`/`NAO_SELECIONADO`) e visitas `AGENDADA` (passadas sem desfecho inclusive:
   o desfecho é do corretor novo). Custo se errado: o corretor antigo perde a visita pendente que
   ainda registraria — mas ele está saindo.
2. **Em lote, no repositório.** A spec sugere um método na entidade `Cliente` que exige o corretor de
   origem. Carregar a carteira inteira em entidades para trocar uma coluna não se paga; o molde da
   casa para mover em lote é `ProcessosDoCorrespondente.transferir`. A guarda que a spec queria — só
   move o que é da origem — é o `where corretor_id = origem` de cada `update`.
3. **Rebaixar corretor com carteira também prende a carteira.** A spec fala de desativar; trocar o
   papel de um corretor para outro deixa a carteira com quem não é mais corretor (e que não alcança
   mais nada). `EditarPermissoes` recusa com `CARTEIRA_NAO_VAZIA`: o Dono transfere antes.
4. **Destino:** corretor ativo e diferente da origem (`DESTINO_INVALIDO`, o mesmo erro da
   redistribuição de processos). Origem precisa ser corretor (`ORIGEM_INVALIDA`); inativa é
   aceita — é assim que se destrava a carteira de quem saiu antes desta fase.
5. **Concorrência (review da #79).** Sair, trocar de papel, dar e receber carteira travam a linha do
   usuário (`findByIdTravado`, `for update`; origem e destino na ordem do id). E o banco recusa
   carteira nova em nome de quem não é corretor ativo (migration `0037`, trigger com `for share`
   em `cliente`, `negociacao`, `interesse` e `visita`): o cadastro em andamento espera a saída, e
   gravado depois dela, é recusado. No banco e não em cada usecase porque são quatro tabelas e
   vários caminhos de escrita.

---

### Task 1: A porta `CarteiraDoCorretor`

**Files:** `equipe/repositories/{CarteiraDoCorretor,DrizzleCarteiraDoCorretor,MockCarteiraDoCorretor}.ts`,
`equipe/registry.ts`, `equipe/repositories/DrizzleCarteiraDoCorretor.test.ts`.

- `tamanho(corretorId, tx)`: soma de clientes, negociações ativas, interesses vivos e visitas
  agendadas do corretor.
- `transferir(origemId, destinoId, tx)`: os quatro `update ... where corretor_id = origem` com os
  filtros da decisão 1; devolve a contagem de cada um.

Testes (Postgres): move só o vivo, deixa o histórico; negociação transferida mantém o
correspondente; carteira de outro corretor não se mexe; `tamanho` zero depois de transferir.

### Task 2: `TransferirCarteira`

**Files:** `equipe/usecases/TransferirCarteira.ts` (+ teste), `equipe/usecases/index.ts`,
`equipe/errors/index.ts` (`ORIGEM_INVALIDA`), `equipe/handlers/internal.ts`
(`POST /equipe/:id/carteira`), `shared/auditoria/acoes.ts` (`transferir_carteira`),
`site/.../AuditoriaConectada.tsx` (rótulo).

`[DONO]`. Valida origem e destino, transfere, audita um evento com origem, destino e contagens.

Testes: o Dono transfere; corretor não; destino inválido (inativo, não corretor, a própria origem);
origem que não é corretor.

### Task 3: Desativar e rebaixar com carteira

**Files:** `equipe/usecases/{DesativarUsuario,EditarPermissoes}.ts` (+ testes),
`equipe/errors/index.ts` (`CARTEIRA_SEM_DESTINO`, `CARTEIRA_NAO_VAZIA`), `equipe/handlers/internal.ts`,
`shared/auditoria/acoes.ts` (`desativar_usuario` ganha `destinoId` opcional).

- `DesativarUsuario` ganha `destinoId` opcional. Corretor com carteira: sem destino, `CARTEIRA_SEM_DESTINO`
  (422); com destino, transfere na mesma transação e desativa. Carteira vazia: desativa como hoje.
- `EditarPermissoes` de um corretor com carteira para outro papel: `CARTEIRA_NAO_VAZIA` (409).

Testes: sem destino recusa e nada muda; com destino a carteira muda inteira e a conta fica inativa;
corretor sem carteira desativa sem destino; rebaixar com carteira recusa.
