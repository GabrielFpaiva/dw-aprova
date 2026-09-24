# Hub sem admin · fase 1A Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o corretor troca de unidade e cancela a negociação direto, sem solicitação ao admin; depois do contrato assinado ele avisa o Dono (hoje o `ADMIN_GERAL`), que é o único que cancela nessa etapa; o cancelamento encerra o processo vivo na Caixa e avisa o correspondente.

**Architecture:** os três usecases novos (`TrocarUnidade`, `CancelarNegociacao`, `AvisarDesistencia`) moram num módulo novo, `conducao/`, que é folha no grafo de imports: ele importa `negociacao`, `estoque`, `financiamento`, `solicitacao` e `regra`, e ninguém o importa. As duas guardas da troca saem de `solicitacao/usecases/AprovarSolicitacao.ts` para os módulos donos do dado (`negociacao/objects` e `financiamento/objects`), e o `ProcessoCaixa` ganha a etapa terminal `DESISTENCIA`. `AbrirSolicitacao` passa a aceitar só `LIBERACAO_DE_ACESSO`; `AprovarSolicitacao` continua decidindo os pedidos antigos até a fase 2.

**Tech Stack:** Bun, Hono, Drizzle (drizzle-kit para migration), tsyringe-neo, zod 4, Postgres (schema próprio no Railway via `.env.test.local`), Next 16 no site (só dois ajustes de tipo/rótulo).

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md` (decisões 2, 7, 7a, 8, 11, 12; "O que muda no domínio" → Solicitação, Cancelamento, Financiamento; Fases → 1; Testes; Notas de implementação).

**Base de código:** `origin/integracao/2026-09-24` (já tem G05 + prazo de acesso editável, PR #61, e o conserto dos testes travados, PR #62). Todos os nomes deste plano foram conferidos nessa base.

## Global Constraints

- Domínio em português, infraestrutura em inglês. Texto ao usuário em português.
- Teste antes da implementação em entidade e usecase.
- Todo import de token de DI leva, na linha de cima, `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. Sem ele o `biome check --write` troca por `import type` e a injeção quebra em runtime com `TypeInfo not known for "Object"`.
- `biome check --write` **só nos arquivos que a task tocou** (ver CLAUDE.md: num caminho amplo ele reescreve `documento/usecases/ListarParaRevisao.ts` e quebra a injeção).
- Migration só por `drizzle-kit generate`; nunca editar SQL gerado à mão. **Os números `0027` e
  `0028` deste plano são ilustrativos:** a execução começa depois dos merges dos pedidos do
  titular (que ocupam `0027`/`0028`) e da consulta de crédito na integração, e o drizzle-kit dá o
  próximo número livre. Onde o plano diz `0027_desistencia_do_processo`, leia "a primeira
  migration desta fase"; `0028_avisos_da_conducao`, "a segunda".
  Na execução as duas viraram uma só, `0032_conducao_direta`, regenerada pelo drizzle-kit no rebase
  sobre a integração de 24/09 (depois da `0031_limite_de_arquivo`); `DESISTENCIA` segue aparecendo
  só no `ADD VALUE`.
- Teste nunca usa `.rejects`/`.resolves` (há um teste-guarda, `tests/sem-expect-assincrono.test.ts`); erro esperado sai de `erroDe()` de `@test/support/erro`.
- Teste roda de dentro de `packages/api`, pela bateria: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtro...>`. Nunca `bun test` puro, nunca `bun run test` na raiz (o `.env` da raiz é o banco remoto).
- Commits em inglês, conventional, **sem** `Co-Authored-By`. Commite ao fim de cada task, como o passo manda.

## Decisões deste plano (revisar antes de executar)

1. **Módulo novo `conducao/`.** `negociacao` não pode receber os usecases: `CancelarNegociacao` e `TrocarUnidade` precisam de `ProcessoCaixaRepository`, e `financiamento/repositories/MockProcessoCaixaRepository.ts` já importa `@negociacao/repositories` — `negociacao` → `financiamento` fecharia o ciclo. Pelo mesmo motivo não cabem em `financiamento` (`solicitacao` importa `financiamento`, e os usecases novos leem `SolicitacaoRepository`). Em `solicitacao` não haveria ciclo, mas contradiz a spec ("deixam de ser solicitação"). `conducao` ("a condução da negociação por quem está com o cliente") é folha: importa os quatro, ninguém o importa.
2. **As guardas da troca mudam de casa.** `exigirEtapaQueAdmiteTroca` vai para `negociacao/objects/regrasDaTroca.ts` (regra da etapa da negociação); `exigirSemFinanciamentoVivo` para `financiamento/objects/exigirSemFinanciamentoVivo.ts` (regra do processo). `solicitacao` e `conducao` importam de lá, e o código de erro passa ao `ApplicationErrors` do dono. Nenhum dos dois arquivos importa `solicitacao` ou `conducao`.
3. **`ProcessoCaixa` não tinha como encerrar por desistência.** Os únicos terminais são `CONTRATO_ASSINADO` e `RECUSADO`, e `restore` exige `encerradoEm` só nesses. Nasce `EtapaProcesso.DESISTENCIA` (terminal, fora de `TRANSICOES`) e `ProcessoCaixa.registrarDesistencia()`. Isso pede migration: `ALTER TYPE ... ADD VALUE` e o índice/CHECK reescritos na forma positiva (`etapa in (…vivas…)`), porque o predicado não pode citar o rótulo novo na mesma transação (`check_safe_enum_use`) e `::text` não serve em índice — a mesma lição registrada em `schema/documento.ts:55-63`.
4. **Ordem das travas no cancelamento: processo antes da negociação**, como documentado em `AbrirProcessoCaixa.ts` (comentário antes do `findByIdTravada`) e praticado por `RegistrarContratoAssinado`. Um processo aberto entre a leitura e a trava da negociação não é travado fora de ordem: o cancelamento recusa com `PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO` (409) e a segunda tentativa encerra o processo normalmente.
5. **`PAPEL_DO_DONO = Papel.ADMIN_GERAL`** em `conducao/papeis.ts`, no molde de `regra/papeis.ts` (`QUEM_CONFIGURA`). A fase 2 troca essa linha. A notificação da desistência usa `administradoresAtivos` de `shared/notificacao/regras.ts` (`shared` não importa módulo); a fase 2 já troca esse helper por "donos ativos".
6. **Dois tipos novos de notificação** (`DESISTENCIA_AVISADA`, `NEGOCIACAO_CANCELADA`), que são valores do enum `tipo_notificacao` do Postgres: segunda migration.
7. **`AprovarSolicitacao` de um `CANCELAMENTO` antigo com processo vivo recusa com `CANCELAMENTO_COM_PROCESSO_VIVO` (409)**, e nada se move: a negociação fica na etapa, o pedido fica `PENDENTE`, a unidade não muda. Aprovar como antes deixaria negociação cancelada com processo na fila da Caixa; encerrar o processo ali exigiria travá-lo depois da negociação, que `AprovarSolicitacao` já travou — a ordem invertida da decisão 4, com risco de deadlock contra `AbrirProcessoCaixa`. A checagem é `findVivoDaNegociacao`, um `SELECT` sem `FOR UPDATE` (não `findById`, que trava com transação), feita depois da trava da negociação, então a ordem não se inverte; um processo aberto depois da leitura esbarra na trava da negociação e recusa ao reler a etapa cancelada. Sem processo vivo, aprova como sempre. A saída é recusar o pedido e cancelar pela ação direta; o admin zera a fila na fase 1, e a migração da fase 2 recusa se sobrar pedido.
8. **A varredura da regra-mãe (tirar `ADMIN_GERAL` dos usecases de cliente) não é desta fase**: vai para a fase 2, junto com o `DONO` (spec, "Fases").
9. **`DESISTENCIA` na linha do tempo do correspondente para na etapa mais recente da trilha.** `DrizzleLeiturasDoCorrespondente` monta a C02 com `ETAPAS_DO_PROCESSO.indexOf(...)`, que só tratava `RECUSADO` à parte: um processo encerrado por desistência caía no índice 0 e aparecia como "Documentos". Achado na execução da Task 2. A primeira correção (d4c86eb) o lia como `RECUSADO`, parado na análise — errado para quem desiste antes do envio. Decidido em 24/09: a etapa atual de um processo em `DESISTENCIA` é a do evento de etapa **mais recente** do `processo_caixa` na auditoria (maior `em`, só entre as etapas da linha), com `DOCUMENTOS_RECEBIDOS` quando a trilha está vazia; `RECUSADO` segue parado na análise. Não é a mais adiante: a trilha anda para trás (Em análise → Pendência → Em análise), e quem desiste depois de resolver a pendência estava na análise. Teste de leitura com desistência cedo (trilha só em Documentos → Documentos), tarde (trilha até Em análise → Em análise) e de volta da pendência (Em análise → Pendência → Em análise → Em análise).

## File Structure

**Criados**

| Arquivo | Responsabilidade |
|---|---|
| `packages/api/src/negociacao/objects/regrasDaTroca.ts` | `exigirEtapaQueAdmiteTroca` (movida de `AprovarSolicitacao.ts`) |
| `packages/api/src/negociacao/objects/regrasDaTroca.test.ts` | as etapas que admitem troca |
| `packages/api/src/financiamento/objects/exigirSemFinanciamentoVivo.ts` | `exigirSemFinanciamentoVivo` (movida) |
| `packages/api/src/financiamento/objects/index.ts` | barrel |
| `packages/api/src/shared/db/drizzle/migrations/0027_desistencia_do_processo.sql` (+ snapshot, journal) | gerada: `DESISTENCIA`, índice e CHECK na forma positiva |
| `packages/api/src/shared/db/drizzle/migrations/0028_avisos_da_conducao.sql` (+ snapshot, journal) | gerada: dois tipos de notificação |
| `packages/api/src/conducao/papeis.ts` | `PAPEL_DO_DONO` |
| `packages/api/src/conducao/errors/index.ts` | `ApplicationErrors` do módulo |
| `packages/api/src/conducao/objects/exigirSemPedidoAntigo.ts` | recusa com pedido antigo pendente |
| `packages/api/src/conducao/objects/index.ts` | barrel |
| `packages/api/src/conducao/usecases/TrocarUnidade.ts` | troca direta |
| `packages/api/src/conducao/usecases/CancelarNegociacao.ts` | cancelamento direto (corretor / Dono) + encerramento do processo |
| `packages/api/src/conducao/usecases/AvisarDesistencia.ts` | aviso ao Dono em `CONTRATO_ASSINADO` |
| `packages/api/src/conducao/usecases/index.ts` | barrel |
| `packages/api/src/conducao/registry.ts` | wiring mock / integration / real |
| `packages/api/src/conducao/handlers/internal.ts`, `handlers/index.ts` | as três rotas |
| `packages/api/src/conducao/usecases/TrocarUnidade.test.ts` | regras da troca (Mock) |
| `packages/api/src/conducao/usecases/TrocarUnidade.corrida.test.ts` | duas trocas pela mesma unidade (Postgres) |
| `packages/api/src/conducao/usecases/CancelarNegociacao.test.ts` | regras do cancelamento (Mock) |
| `packages/api/src/conducao/usecases/CancelarNegociacao.corrida.test.ts` | cancelar × abrir processo, e o aviso ao correspondente (Postgres) |
| `packages/api/src/conducao/usecases/AvisarDesistencia.test.ts` | regras do aviso (Mock) |
| `packages/api/src/conducao/handlers/Conducao.http.test.ts` | rotas e mapeamento de erro |
| `packages/api/tests/support/conducao.ts` | o cenário Mock comum aos três testes de usecase |

**Modificados**

| Arquivo | O quê |
|---|---|
| `packages/api/src/negociacao/objects/index.ts` | exporta `regrasDaTroca` |
| `packages/api/src/negociacao/errors/index.ts` | `ETAPA_NAO_ADMITE_TROCA` |
| `packages/api/src/financiamento/errors/index.ts` | `TROCA_COM_FINANCIAMENTO_VIVO` |
| `packages/api/src/solicitacao/usecases/AprovarSolicitacao.ts` | perde as duas guardas; importa dos donos |
| `packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts` | T1: imports; T8: só `LIBERACAO_DE_ACESSO` |
| `packages/api/src/solicitacao/errors/index.ts` | perde os códigos que mudaram de dono / de usecase |
| `packages/api/src/solicitacao/handlers/internal.ts` | erros da rota de abrir; `TROCA_COM_FINANCIAMENTO_VIVO` na de aprovar |
| `packages/api/src/solicitacao/usecases/SolicitacaoUsecases.test.ts` | reescrito: pedidos antigos semeados no repositório |
| `packages/api/src/solicitacao/usecases/LiberacaoDeAcesso.test.ts` | construtor novo; sai o teste de troca |
| `packages/api/src/solicitacao/usecases/AbrirSolicitacao.corrida.test.ts` | **removido** (a corrida passa para `TrocarUnidade.corrida.test.ts`) |
| `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.ts` | não manda mais `unidadeNovaId` |
| `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.test.ts` | construtor novo de `AbrirSolicitacao` |
| `packages/api/src/financiamento/enums/index.ts` | `DESISTENCIA`, encerradas, `SITUACAO_NO_APP` |
| `packages/api/src/financiamento/entities/ProcessoCaixa.ts` | `TRANSICOES.DESISTENCIA`, `registrarDesistencia()` |
| `packages/api/src/financiamento/entities/Financiamento.test.ts` | casos da etapa nova |
| `packages/api/src/financiamento/repositories/DrizzleProcessoCaixaRepository.ts` | ordenação por `encerrado_em` |
| `packages/api/src/shared/db/drizzle/schema/financiamento.ts` | enum, `ETAPAS_VIVAS_PROCESSO`, índice e CHECK |
| `packages/api/src/shared/db/drizzle/schema/financiamento.constraints.test.ts` | índice e CHECK com `DESISTENCIA` |
| `packages/api/src/shared/db/drizzle/schema/notificacao.ts` | dois tipos |
| `packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts` | texto de `DESISTENCIA` |
| `packages/api/src/shared/auditoria/acoes.ts` | `trocar_unidade`, `cancelar_negociacao`, `avisar_desistencia` |
| `packages/api/src/shared/auditoria/cobertura.test.ts` | enxerga `conducao` |
| `packages/api/src/shared/notificacao/regras.ts` | duas regras |
| `packages/api/src/shared/notificacao/derivar.test.ts` | as duas regras |
| `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts` | 8 → 10 tipos (a integração já tem `CONSULTA_DE_CREDITO`, do #65) |
| `packages/api/src/index.ts` | registry e rotas de `conducao` |
| `packages/api/src/negociacao/entities/Negociacao.ts`, `negociacao/usecases/AvancarEtapa.ts` | comentários da regra antiga |
| `packages/site/components/hub/etapas.ts` | `DESISTENCIA` em `EtapaBancaria` |
| `packages/site/components/hub/admin/conectadas/ProcessoConectada.tsx`, `packages/site/components/hub/correspondente/conectadas/processo.ts` | `EtapaDaLinha` exclui `DESISTENCIA` |
| `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx` | rótulos das três ações |

---

### Task 0: Worktree e schema de teste

**Files:** nenhum arquivo versionado.

- [ ] **Step 1: Criar a worktree a partir da integração**

```bash
git -C C:/Users/detup/Desktop/dw-aprova fetch -q origin
git -C C:/Users/detup/Desktop/dw-aprova worktree add C:/Users/detup/Desktop/dw-aprova-fase-1a -b feat/hub-sem-admin-fase-1a origin/integracao/2026-09-24
cd C:/Users/detup/Desktop/dw-aprova-fase-1a && bun install
```

- [ ] **Step 2: Schema próprio para esta branch**

Copiar `packages/api/.env.test.local` de outra worktree para `C:/Users/detup/Desktop/dw-aprova-fase-1a/packages/api/.env.test.local` e trocar **só** o `search_path` para `dw_aprova_fase_1a` (duas baterias no mesmo schema se truncam mutuamente). Depois, de dentro de `packages/api`:

```bash
bun --env-file=.env.test.local scripts/migrar-no-schema.ts
```

Expected: termina com `schema "dw_aprova_fase_1a" em dia`.

- [ ] **Step 3: Linha de base**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/solicitacao src/financiamento src/negociacao src/shared/auditoria
```

Expected: tudo OK. Se algo falhar aqui, parar e reportar — não é desta branch.

---

### Task 1: As guardas da troca saem de `solicitacao`

Refatoração sem mudança de comportamento. `AbrirSolicitacao` e `AprovarSolicitacao` passam a importar as guardas dos módulos donos, e `conducao` (Task 3) importa das mesmas casas sem ciclo.

**Files:**
- Create: `packages/api/src/negociacao/objects/regrasDaTroca.ts`
- Create: `packages/api/src/negociacao/objects/regrasDaTroca.test.ts`
- Create: `packages/api/src/financiamento/objects/exigirSemFinanciamentoVivo.ts`
- Create: `packages/api/src/financiamento/objects/index.ts`
- Modify: `packages/api/src/negociacao/objects/index.ts`
- Modify: `packages/api/src/negociacao/errors/index.ts`
- Modify: `packages/api/src/financiamento/errors/index.ts`
- Modify: `packages/api/src/solicitacao/usecases/AprovarSolicitacao.ts`
- Modify: `packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts`
- Modify: `packages/api/src/solicitacao/errors/index.ts`

- [ ] **Step 1: Teste da guarda da etapa**

`packages/api/src/negociacao/objects/regrasDaTroca.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { EtapaNegociacao } from '@negociacao/enums'
import { exigirEtapaQueAdmiteTroca } from './regrasDaTroca'

describe('exigirEtapaQueAdmiteTroca', () => {
	for (const etapa of [EtapaNegociacao.INICIADA, EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO])
		it(`${etapa} admite troca`, () => {
			expect(() => exigirEtapaQueAdmiteTroca(etapa)).not.toThrow()
		})

	for (const etapa of [
		EtapaNegociacao.CONTRATO_ASSINADO,
		EtapaNegociacao.IMOVEL_ENTREGUE,
		EtapaNegociacao.CANCELADA,
	])
		it(`${etapa} não admite troca`, () => {
			expect(() => exigirEtapaQueAdmiteTroca(etapa)).toThrow('ETAPA_NAO_ADMITE_TROCA')
		})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/objects/regrasDaTroca.test.ts`
Expected: FALHOU — `Cannot find module './regrasDaTroca'`.

- [ ] **Step 3: Criar `regrasDaTroca.ts`**

`packages/api/src/negociacao/objects/regrasDaTroca.ts`:

```ts
import { EtapaNegociacao } from '@negociacao/enums'
import type { ApplicationErrors } from '@negociacao/errors'
import { BaseError } from '@shared/types/BaseError'

/**
 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico: trocar deixa de ser
 * "mudar de ideia antes de assinar" e vira, na prática, cancelar um contrato e abrir outra
 * negociação — decisão do Gabriel, 11/09.
 */
const ETAPAS_QUE_ADMITEM_TROCA: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
])

/**
 * A etapa em que a negociação ainda pode trocar de unidade.
 *
 * Mora em `negociacao` desde a fase 1A da spec `2026-09-23-hub-sem-admin-design.md`. Quem cobra
 * é a troca direta do corretor (`conducao/usecases/TrocarUnidade`) e, até a fase 2, a aprovação
 * de um pedido antigo (`AprovarSolicitacao`), que cobra de novo porque a etapa pode ter avançado
 * desde o pedido. Em `solicitacao` ela obrigaria `conducao` a importar um usecase de outro
 * módulo só para pegar a regra.
 */
export function exigirEtapaQueAdmiteTroca(etapa: EtapaNegociacao): void {
	if (!ETAPAS_QUE_ADMITEM_TROCA.has(etapa)) {
		throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_TROCA', { etapa })
	}
}
```

`packages/api/src/negociacao/objects/index.ts` passa a ser:

```ts
export * from './EscopoDeNegociacoes'
export * from './moverUnidade'
export * from './regrasDaTroca'
```

`packages/api/src/negociacao/errors/index.ts` passa a ser:

```ts
export type DomainErrors = 'TRANSICAO_DE_NEGOCIACAO_INVALIDA' | 'NEGOCIACAO_CORROMPIDA' | 'MOTIVO_OBRIGATORIO'

export type ApplicationErrors =
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'UNIDADE_JA_EM_NEGOCIACAO'
	| 'UNIDADE_INDISPONIVEL'
	| 'CLIENTE_JA_NEGOCIA'
	| 'INTERESSE_NAO_ENCONTRADO'
	| 'INTERESSE_NAO_ESTA_PRONTO'
	/**
	 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico — trocar vira
	 * cancelar e abrir outra negociação. Cobrada na troca direta e na aprovação de pedido antigo.
	 */
	| 'ETAPA_NAO_ADMITE_TROCA'
```

- [ ] **Step 4: Criar `exigirSemFinanciamentoVivo.ts`**

`packages/api/src/financiamento/objects/exigirSemFinanciamentoVivo.ts`:

```ts
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { ApplicationErrors } from '../errors'
import type { ProcessoCaixaRepository } from '../repositories'

/**
 * A troca não passa por cima de um financiamento de pé.
 *
 * A troca é permitida em `FINANCIAMENTO_EM_ANDAMENTO`, e a etapa sozinha não diz se existe
 * processo aberto: depois de uma recusa da Caixa a negociação continua ali, e a troca é
 * justamente a saída prevista. O que não pode é trocar com o processo vivo — o protocolo, a
 * simulação e o contrato emitido são do imóvel antigo, e a assinatura bancária reservaria o
 * novo como se o contrato fosse dele.
 *
 * Mora em `financiamento` desde a fase 1A: a pergunta é sobre o processo, e quem pergunta são
 * `conducao` (troca direta) e `solicitacao` (aprovação de pedido antigo).
 */
export async function exigirSemFinanciamentoVivo(
	processos: ProcessoCaixaRepository,
	negociacaoId: string,
	tx: Transaction,
): Promise<void> {
	if (await processos.findVivoDaNegociacao(negociacaoId, tx)) {
		throw new BaseError<ApplicationErrors>('TROCA_COM_FINANCIAMENTO_VIVO', { negociacaoId })
	}
}
```

`packages/api/src/financiamento/objects/index.ts`:

```ts
export * from './exigirSemFinanciamentoVivo'
```

`packages/api/src/financiamento/errors/index.ts` passa a ser:

```ts
export type DomainErrors =
	| 'TRANSICAO_DE_PROCESSO_INVALIDA'
	| 'PROCESSO_CORROMPIDO'
	| 'SIMULACAO_INVALIDA'
	| 'RETORNO_NAO_ADMITE_RESOLUCAO'
export type ApplicationErrors =
	| 'PROCESSO_NAO_ENCONTRADO'
	| 'PROCESSO_JA_ABERTO'
	| 'NEGOCIACAO_NAO_ENCONTRADA'
	| 'NEGOCIACAO_ENCERRADA'
	| 'PROTOCOLO_JA_USADO'
	| 'RETORNO_NAO_ENCONTRADO'
	| 'PENDENCIA_JA_RESOLVIDA'
	/**
	 * Processo da Caixa vivo prende a negociação ao apartamento dele: protocolo, simulação e
	 * contrato emitido são daquele imóvel, e o índice único do processo vivo ainda impediria
	 * abrir um limpo para o novo. A saída é a recusa da Caixa ou o cancelamento da venda.
	 */
	| 'TROCA_COM_FINANCIAMENTO_VIVO'
```

- [ ] **Step 5: `AprovarSolicitacao.ts` importa dos donos**

Em `packages/api/src/solicitacao/usecases/AprovarSolicitacao.ts`:

Trocar a linha

```ts
import { moverUnidade } from '@negociacao/objects'
```

por

```ts
import { exigirEtapaQueAdmiteTroca, moverUnidade } from '@negociacao/objects'
```

e acrescentar, logo depois da linha `import { ProcessoCaixaRepository } from '@financiamento/repositories'` (a que tem o `biome-ignore` em cima):

```ts
import { exigirSemFinanciamentoVivo } from '@financiamento/objects'
```

Apagar do arquivo, inteiros, o bloco `const ETAPAS_QUE_ADMITEM_TROCA ...` com o comentário acima dele, a função `export function exigirEtapaQueAdmiteTroca(...)` com o comentário acima dela e a função `export async function exigirSemFinanciamentoVivo(...)` com o comentário acima dela (do comentário "Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico" até o `}` que fecha `exigirSemFinanciamentoVivo`). `carregarSolicitacao`, `devolverUnidadeNova` e a classe ficam como estão.

- [ ] **Step 6: `AbrirSolicitacao.ts` importa dos donos**

Em `packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts`, apagar a linha

```ts
import { exigirEtapaQueAdmiteTroca, exigirSemFinanciamentoVivo } from './AprovarSolicitacao'
```

trocar

```ts
import { moverUnidade } from '@negociacao/objects'
```

por

```ts
import { exigirEtapaQueAdmiteTroca, moverUnidade } from '@negociacao/objects'
```

e acrescentar, logo depois da linha `import { ProcessoCaixaRepository } from '@financiamento/repositories'`:

```ts
import { exigirSemFinanciamentoVivo } from '@financiamento/objects'
```

- [ ] **Step 7: Os dois códigos saem de `solicitacao/errors`**

Em `packages/api/src/solicitacao/errors/index.ts`, apagar os dois membros do union com os comentários deles: o bloco que termina em `| 'ETAPA_NAO_ADMITE_TROCA'` (comentário "Depois de `CONTRATO_ASSINADO`...") e o que termina em `| 'TROCA_COM_FINANCIAMENTO_VIVO'` (comentário "Processo da Caixa vivo..."). As rotas mapeiam por string e continuam iguais.

- [ ] **Step 8: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/objects src/solicitacao src/documento/usecases/PedirLiberacaoDeAcesso
bun run tsc
```

Expected: bateria OK (inclusive `SolicitacaoUsecases.test.ts`, que cobre `TROCA_COM_FINANCIAMENTO_VIVO` e `ETAPA_NAO_ADMITE_TROCA` pela aprovação); `tsc` sem erro.

- [ ] **Step 9: Commit**

```bash
bun x biome check --write src/negociacao/objects src/negociacao/errors/index.ts src/financiamento/objects src/financiamento/errors/index.ts src/solicitacao/usecases/AprovarSolicitacao.ts src/solicitacao/usecases/AbrirSolicitacao.ts src/solicitacao/errors/index.ts
git add src/negociacao/objects src/negociacao/errors/index.ts src/financiamento/objects src/financiamento/errors/index.ts src/solicitacao/usecases/AprovarSolicitacao.ts src/solicitacao/usecases/AbrirSolicitacao.ts src/solicitacao/errors/index.ts
git commit -m "refactor: move the unit swap guards to the modules that own the data"
```

(Conferir no diff que os `biome-ignore` de `AbrirSolicitacao.ts` e `AprovarSolicitacao.ts` continuam em cima dos imports de token.)

---

### Task 2: `ProcessoCaixa` encerra por desistência

**Files:**
- Modify: `packages/api/src/financiamento/entities/Financiamento.test.ts`
- Modify: `packages/api/src/financiamento/enums/index.ts`
- Modify: `packages/api/src/financiamento/entities/ProcessoCaixa.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.constraints.test.ts`
- Modify: `packages/api/src/financiamento/repositories/DrizzleProcessoCaixaRepository.ts`
- Modify: `packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts`
- Modify: `packages/site/components/hub/etapas.ts`, `packages/site/components/hub/admin/conectadas/ProcessoConectada.tsx`, `packages/site/components/hub/correspondente/conectadas/processo.ts`
- Create (gerado): `packages/api/src/shared/db/drizzle/migrations/0027_desistencia_do_processo.sql`, `meta/0027_snapshot.json`, `meta/_journal.json`

- [ ] **Step 1: Testes da entidade**

Em `packages/api/src/financiamento/entities/Financiamento.test.ts`:

(a) Trocar as duas primeiras linhas de import:

```ts
import { EtapaProcesso as E, SITUACAO_NO_APP, TipoRetorno } from '../enums'
import { ProcessoCaixa, RetornoCaixa, Simulacao } from './index'
```

por:

```ts
import {
	ETAPAS_ENCERRADAS_PROCESSO as ENCERRADAS_NO_SCHEMA,
	ETAPAS_VIVAS_PROCESSO,
	etapaProcesso,
} from '@shared/db/drizzle/schema'
import { EtapaProcesso as E, ETAPAS_ENCERRADAS_PROCESSO, SITUACAO_NO_APP, TipoRetorno } from '../enums'
import { ProcessoCaixa, RetornoCaixa, Simulacao } from './index'
import { TRANSICOES } from './ProcessoCaixa'
```

(b) Em `const etapas = [...]`, acrescentar `'DESISTENCIA',` depois de `'RECUSADO',`.

(c) Em `const destinos`, acrescentar `DESISTENCIA: [],` depois de `RECUSADO: [],`.

(d) No laço `for (const de of etapas) for (const para of etapas)`, trocar

```ts
					encerradoEm: ['RECUSADO', 'CONTRATO_ASSINADO'].includes(de) ? new Date() : null,
```

por

```ts
					encerradoEm: ETAPAS_ENCERRADAS_PROCESSO.has(de as E) ? new Date() : null,
```

e

```ts
					expect(p.encerradoEm !== null).toBe(['RECUSADO', 'CONTRATO_ASSINADO'].includes(para))
```

por

```ts
					expect(p.encerradoEm !== null).toBe(ETAPAS_ENCERRADAS_PROCESSO.has(para as E))
```

(e) Na lista de corrupções, acrescentar `{ etapa: E.DESISTENCIA },` depois de `{ etapa: E.CONTRATO_ASSINADO },`.

(f) Trocar `it('traduz os nove valores literais', () => {` por `it('traduz os dez valores literais', () => {` e, no array esperado, acrescentar um `'RECUSADO',` depois do último `'RECUSADO',` (a desistência aparece no app como o encerrado sem contrato).

(g) Acrescentar, logo antes de `describe('Simulacao', () => {`:

```ts
describe('ProcessoCaixa · desistência', () => {
	const vivas = [
		E.DOCUMENTOS_RECEBIDOS,
		E.SIMULACAO,
		E.DOCUMENTACAO_ENVIADA,
		E.EM_ANALISE,
		E.PENDENCIA,
		E.APROVADO,
		E.CONTRATO_EMITIDO,
	]

	for (const etapa of vivas)
		it(`encerra o processo vivo em ${etapa}`, () => {
			const p = ProcessoCaixa.restore({ ...novo().toProps(), etapa })
			p.registrarDesistencia()
			expect(p.etapa).toBe(E.DESISTENCIA)
			expect(p.estaVivo).toBe(false)
			expect(p.encerradoEm).toBeInstanceOf(Date)
			expect(() => ProcessoCaixa.restore(p.toProps())).not.toThrow()
		})

	for (const etapa of [E.CONTRATO_ASSINADO, E.RECUSADO, E.DESISTENCIA])
		it(`recusa encerrar de novo o que já terminou em ${etapa}`, () => {
			const p = ProcessoCaixa.restore({ ...novo().toProps(), etapa, encerradoEm: new Date() })
			expect(() => p.registrarDesistencia()).toThrow('TRANSICAO_DE_PROCESSO_INVALIDA')
		})

	it('nenhuma etapa da Caixa avança para DESISTENCIA', () => {
		for (const destinos of Object.values(TRANSICOES)) expect(destinos).not.toContain(E.DESISTENCIA)
	})

	/**
	 * O índice do processo vivo e o CHECK do encerramento saem de `ETAPAS_VIVAS_PROCESSO`, na forma
	 * positiva. Se uma etapa nova entrar no enum sem ser classificada, este teste quebra antes de o
	 * banco aceitar dois processos vivos na mesma negociação.
	 */
	it('vivas e encerradas do schema particionam o enum e batem com o domínio', () => {
		const vivasDoSchema: string[] = [...ETAPAS_VIVAS_PROCESSO]
		const encerradasDoSchema: string[] = [...ENCERRADAS_NO_SCHEMA]
		expect(vivasDoSchema.filter(e => encerradasDoSchema.includes(e))).toEqual([])
		expect([...vivasDoSchema, ...encerradasDoSchema].sort()).toEqual([...etapaProcesso.enumValues].sort())
		expect([...ETAPAS_ENCERRADAS_PROCESSO].map(String).sort()).toEqual(encerradasDoSchema.sort())
		expect([...etapaProcesso.enumValues].sort()).toEqual(Object.values(E).map(String).sort())
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/financiamento/entities/Financiamento.test.ts`
Expected: FALHOU — `p.registrarDesistencia is not a function` e o teste de partição (`ETAPAS_VIVAS_PROCESSO` indefinido).

- [ ] **Step 3: Enum do domínio**

Em `packages/api/src/financiamento/enums/index.ts`:

Trocar

```ts
	RECUSADO = 'RECUSADO',
}
export enum TipoRetorno {
```

por

```ts
	RECUSADO = 'RECUSADO',
	/**
	 * O cliente desistiu e a negociação foi cancelada com o processo ainda na Caixa. Não é resposta
	 * do banco: nenhuma etapa avança para cá pelo fluxo do correspondente (`TRANSICOES`), só
	 * `ProcessoCaixa.registrarDesistencia`, que `CancelarNegociacao` chama na mesma transação.
	 */
	DESISTENCIA = 'DESISTENCIA',
}
export enum TipoRetorno {
```

Trocar

```ts
export const ETAPAS_ENCERRADAS_PROCESSO = new Set([EtapaProcesso.CONTRATO_ASSINADO, EtapaProcesso.RECUSADO])
```

por

```ts
export const ETAPAS_ENCERRADAS_PROCESSO = new Set([
	EtapaProcesso.CONTRATO_ASSINADO,
	EtapaProcesso.RECUSADO,
	EtapaProcesso.DESISTENCIA,
])
```

Em `SITUACAO_NO_APP`, depois de `RECUSADO: SituacaoNoApp.RECUSADO,`:

```ts
	/**
	 * Inalcançável pelo app: `findAtivoDoCliente` só olha negociação ativa, e a desistência nasce
	 * junto com a negociação cancelada. Está aqui porque o mapa é exaustivo; "recusado" é o
	 * encerrado sem contrato que o contrato do app já conhece.
	 */
	DESISTENCIA: SituacaoNoApp.RECUSADO,
```

- [ ] **Step 4: Entidade**

Em `packages/api/src/financiamento/entities/ProcessoCaixa.ts`, em `TRANSICOES`, depois de `RECUSADO: [],` acrescentar `DESISTENCIA: [],`. Depois do método `registrarRetorno(...)` (antes do `}` final da classe):

```ts
	/**
	 * O cliente desistiu: o processo sai da fila da Caixa sem desfecho bancário. Não passa por
	 * `avancar` de propósito — `TRANSICOES` é o fluxo do correspondente, e nenhuma resposta do
	 * banco leva aqui. Só `CancelarNegociacao` chama, na transação que cancela a negociação.
	 */
	registrarDesistencia(): void {
		if (!this.estaVivo)
			throw new BaseError('TRANSICAO_DE_PROCESSO_INVALIDA', { de: this.etapa, para: E.DESISTENCIA })
		this.props.etapa = E.DESISTENCIA
		this.atualizar()
		this.props.encerradoEm = this.props.atualizadoEm
	}
```

- [ ] **Step 5: Schema**

Em `packages/api/src/shared/db/drizzle/schema/financiamento.ts`:

No `pgEnum('etapa_processo_caixa', [...])`, acrescentar `'DESISTENCIA',` depois de `'RECUSADO',`.

Trocar

```ts
export const ETAPAS_ENCERRADAS_PROCESSO = ['CONTRATO_ASSINADO', 'RECUSADO'] as const
const encerradas = sql.raw(ETAPAS_ENCERRADAS_PROCESSO.map(e => `'${e}'`).join(', '))
```

por

```ts
export const ETAPAS_ENCERRADAS_PROCESSO = [
	'CONTRATO_ASSINADO',
	'RECUSADO',
	'DESISTENCIA',
] as const satisfies readonly (typeof etapaProcesso.enumValues)[number][]

/**
 * O complemento de `ETAPAS_ENCERRADAS_PROCESSO`: o processo que ocupa a vaga de "vivo" da
 * negociação. O índice e o CHECK abaixo saem **desta** lista, na forma positiva, pelo motivo
 * registrado em `documento.ts` (`SITUACOES_VIVAS_NO_INDICE`): `ALTER TYPE ... ADD VALUE` e o uso do
 * rótulo novo não cabem na mesma transação (`check_safe_enum_use`), e `::text` não serve em
 * predicado de índice. Escrito como `in (…vivas…)`, o predicado só cita rótulos que já existiam,
 * e acrescentar uma etapa terminal (como `DESISTENCIA`, 24/09) é migration comum.
 * `Financiamento.test.ts` prova que as duas listas particionam o enum.
 */
export const ETAPAS_VIVAS_PROCESSO = [
	'DOCUMENTOS_RECEBIDOS',
	'SIMULACAO',
	'DOCUMENTACAO_ENVIADA',
	'EM_ANALISE',
	'PENDENCIA',
	'APROVADO',
	'CONTRATO_EMITIDO',
] as const satisfies readonly (typeof etapaProcesso.enumValues)[number][]
const vivas = sql.raw(ETAPAS_VIVAS_PROCESSO.map(e => `'${e}'`).join(', '))
```

E, na tabela `processoCaixa`, trocar

```ts
		uniqueIndex('processo_caixa_negociacao_vivo_unico')
			.on(t.negociacaoId)
			.where(sql`${t.etapa} not in (${encerradas})`),
```

por

```ts
		uniqueIndex('processo_caixa_negociacao_vivo_unico')
			.on(t.negociacaoId)
			.where(sql`${t.etapa} in (${vivas})`),
```

e

```ts
			sql`(${t.etapa} in (${encerradas})) = (${t.encerradoEm} is not null)`,
```

por

```ts
			sql`(${t.etapa} in (${vivas})) = (${t.encerradoEm} is null)`,
```

- [ ] **Step 6: Gerar a migration**

De `packages/api`:

```bash
bun x drizzle-kit generate --config=drizzle.config.ts --name desistencia_do_processo
```

Expected: cria `0027_desistencia_do_processo.sql`, `meta/0027_snapshot.json` e a entrada no `_journal.json`. Conferir (sem editar) que o SQL tem: `ALTER TYPE "public"."etapa_processo_caixa" ADD VALUE 'DESISTENCIA'`; `DROP INDEX "processo_caixa_negociacao_vivo_unico"` + `CREATE UNIQUE INDEX ... WHERE "processo_caixa"."etapa" in ('DOCUMENTOS_RECEBIDOS', ...)`; `DROP CONSTRAINT "processo_caixa_encerramento_check"` + `ADD CONSTRAINT ... CHECK (("processo_caixa"."etapa" in (...)) = ("processo_caixa"."encerrado_em" is null))`. E que `DESISTENCIA` aparece **uma vez só** no arquivo (`grep -c DESISTENCIA src/shared/db/drizzle/migrations/0027_desistencia_do_processo.sql` → `1`). Se aparecer em índice ou CHECK, parar: a migration quebraria no deploy.

Aplicar no schema de teste:

```bash
bun --env-file=.env.test.local scripts/migrar-no-schema.ts
```

Expected: `aplicada 0027_desistencia_do_processo`.

- [ ] **Step 7: Teste de constraint**

Em `packages/api/src/shared/db/drizzle/schema/financiamento.constraints.test.ts`, trocar

```ts
		for (const etapa of [EtapaProcesso.RECUSADO, EtapaProcesso.CONTRATO_ASSINADO]) {
```

por

```ts
		for (const etapa of [EtapaProcesso.RECUSADO, EtapaProcesso.CONTRATO_ASSINADO, EtapaProcesso.DESISTENCIA]) {
```

e acrescentar, logo depois desse `it(...)`:

```ts
	it('desistência sem data de encerramento fere o CHECK, como os outros terminais', async () => {
		const { error } = await tryCatchAsync(() =>
			db
				.update(processoCaixa)
				.set({ etapa: EtapaProcesso.DESISTENCIA })
				.where(eq(processoCaixa.id, p.id.value)),
		)
		expect((error as { cause: { constraint: string } }).cause.constraint).toBe(
			'processo_caixa_encerramento_check',
		)
	})
```

- [ ] **Step 8: Repositório, texto do Hub e site**

`packages/api/src/financiamento/repositories/DrizzleProcessoCaixaRepository.ts`, em `findAtivoDoCliente`, trocar

```ts
				sql`case when ${tabela.etapa} in ('CONTRATO_ASSINADO', 'RECUSADO') then 1 else 0 end`,
```

por

```ts
				// Encerrado por último; o CHECK amarra `encerrado_em` às etapas terminais, então a
				// coluna responde pela lista inteira, sem repetir rótulo aqui.
				sql`case when ${tabela.encerradoEm} is not null then 1 else 0 end`,
```

`packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts`, em `TEXTO_DA_ETAPA_BANCARIA`, depois de `RECUSADO: 'recusado pela Caixa',`:

```ts
	DESISTENCIA: 'encerrado por desistência',
```

`packages/site/components/hub/etapas.ts`: em `export type EtapaBancaria =`, acrescentar `| 'DESISTENCIA'` depois de `| 'RECUSADO'`; em `ETAPA_BANCARIA`, depois de `RECUSADO: { rotulo: 'Recusado', tom: 'danger' },`:

```ts
	DESISTENCIA: { rotulo: 'Desistência', tom: 'neutro' },
```

`packages/site/components/hub/admin/conectadas/ProcessoConectada.tsx` e `packages/site/components/hub/correspondente/conectadas/processo.ts`, trocar em cada um

```ts
type EtapaDaLinha = Exclude<EtapaBancaria, 'RECUSADO' | 'AGUARDANDO_TROCA'>
```

por

```ts
type EtapaDaLinha = Exclude<EtapaBancaria, 'RECUSADO' | 'DESISTENCIA' | 'AGUARDANDO_TROCA'>
```

(Sem isto a C02/A08 de um processo encerrado por desistência leria `ETAPA_BANCARIA[etapa].rotulo` de `undefined`.)

- [ ] **Step 9: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/financiamento src/shared/db/drizzle/schema/financiamento src/hub
bun run tsc
cd ../site && bun run tsc && cd ../api
```

Expected: bateria OK; os dois `tsc` sem erro.

- [ ] **Step 10: Commit**

```bash
bun x biome check --write src/financiamento/enums/index.ts src/financiamento/entities src/financiamento/repositories/DrizzleProcessoCaixaRepository.ts src/shared/db/drizzle/schema/financiamento.ts src/shared/db/drizzle/schema/financiamento.constraints.test.ts src/hub/repositories/DrizzleLeiturasDoHub.ts ../site/components/hub/etapas.ts ../site/components/hub/admin/conectadas/ProcessoConectada.tsx ../site/components/hub/correspondente/conectadas/processo.ts
git add src/financiamento src/shared/db/drizzle ../site/components/hub/etapas.ts ../site/components/hub/admin/conectadas/ProcessoConectada.tsx ../site/components/hub/correspondente/conectadas/processo.ts src/hub/repositories/DrizzleLeiturasDoHub.ts
git commit -m "feat(financiamento): close a live Caixa process as a withdrawal"
```

---

### Task 3: Módulo `conducao` e a troca direta

**Files:**
- Create: `packages/api/src/conducao/papeis.ts`
- Create: `packages/api/src/conducao/errors/index.ts`
- Create: `packages/api/src/conducao/objects/exigirSemPedidoAntigo.ts`
- Create: `packages/api/src/conducao/objects/index.ts`
- Create: `packages/api/src/conducao/usecases/TrocarUnidade.ts`
- Create: `packages/api/src/conducao/usecases/index.ts`
- Create: `packages/api/src/conducao/registry.ts`
- Create: `packages/api/tests/support/conducao.ts`
- Create: `packages/api/src/conducao/usecases/TrocarUnidade.test.ts`
- Create: `packages/api/src/conducao/usecases/TrocarUnidade.corrida.test.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Modify: `packages/api/src/shared/auditoria/cobertura.test.ts`

- [ ] **Step 1: Papel do Dono e erros do módulo** (sem lógica; os testes do Step 3 dependem deles)

`packages/api/src/conducao/papeis.ts`:

```ts
import { Papel } from '@shared/auth/Papel'

/**
 * Quem faz, na fase 1 da spec `2026-09-23-hub-sem-admin-design.md`, o papel do Dono: o
 * administrador geral. É o único que cancela em `CONTRATO_ASSINADO` (decisão 7a). A fase 2 cria
 * `Papel.DONO` e troca esta linha — os usecases e os testes do módulo leem daqui, sem repetir o
 * papel (o molde de `regra/papeis.ts`).
 */
export const PAPEL_DO_DONO = Papel.ADMIN_GERAL
```

`packages/api/src/conducao/errors/index.ts`:

```ts
export type ApplicationErrors =
	| 'NEGOCIACAO_ENCERRADA'
	| 'UNIDADE_INDISPONIVEL'
	| 'TROCA_PELA_MESMA_UNIDADE'
	/**
	 * Pedido de troca ou cancelamento aberto antes da fase 1A, ainda esperando o admin na mesma
	 * negociação. Agir por cima dele deixaria o admin aprovar depois e desfazer a escolha do
	 * corretor, ou mover a unidade já trocada.
	 */
	| 'PEDIDO_ANTIGO_PENDENTE'
	/** O corretor cancela em `INICIADA` e `FINANCIAMENTO_EM_ANDAMENTO`; o Dono, só em `CONTRATO_ASSINADO`. */
	| 'ETAPA_NAO_ADMITE_CANCELAMENTO'
	/** O aviso existe só depois do contrato assinado; antes disso o corretor cancela ele mesmo. */
	| 'ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA'
	/**
	 * Um processo nasceu na Caixa entre a leitura e a trava da negociação. Travá-lo agora
	 * inverteria a ordem das travas do financiamento; a resposta é 409, e a nova tentativa o
	 * encontra e o encerra.
	 */
	| 'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO'
```

`packages/api/src/conducao/objects/exigirSemPedidoAntigo.ts`:

```ts
import type { ApplicationErrors } from '@conducao/errors'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import { TipoSolicitacao } from '@solicitacao/enums'
import type { SolicitacaoRepository } from '@solicitacao/repositories'

/**
 * A troca e o cancelamento diretos recusam quando há pedido antigo de troca ou cancelamento
 * esperando o admin na mesma negociação. Sem isto, o admin aprova o antigo depois e desfaz a
 * escolha do corretor, ou age sobre a unidade já trocada (`AprovarSolicitacao` move a unidade
 * que a negociação aponta na hora da decisão). O admin zera a fila antiga durante a fase 1; a
 * migração da fase 2 recusa se sobrar alguma.
 *
 * Liberação de acesso não conta: só existe em negociação encerrada, e as ações diretas só agem
 * sobre negociação ativa.
 */
export async function exigirSemPedidoAntigo(
	solicitacoes: SolicitacaoRepository,
	negociacaoId: string,
	tx: Transaction,
): Promise<void> {
	const pendente = await solicitacoes.findPendenteDaNegociacao(negociacaoId, tx)
	if (pendente && pendente.tipo !== TipoSolicitacao.LIBERACAO_DE_ACESSO) {
		throw new BaseError<ApplicationErrors>('PEDIDO_ANTIGO_PENDENTE', {
			solicitacaoId: pendente.id.value,
			tipo: pendente.tipo,
			mensagem: 'há um pedido antigo esperando o admin',
		})
	}
}
```

`packages/api/src/conducao/objects/index.ts`:

```ts
export * from './exigirSemPedidoAntigo'
```

- [ ] **Step 2: O cenário comum dos testes de `conducao`**

`packages/api/tests/support/conducao.ts`:

```ts
import { PAPEL_DO_DONO } from '@conducao/papeis'
import { Unidade } from '@estoque/entities'
import { MockUnidadeRepository } from '@estoque/repositories'
import { ProcessoCaixa } from '@financiamento/entities'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Solicitacao } from '@solicitacao/entities'
import { TipoSolicitacao } from '@solicitacao/enums'
import { MockSolicitacaoRepository } from '@solicitacao/repositories'

export const CONDUCAO = {
	CLIENTE: '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731',
	CORRETOR: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
	OUTRO_CORRETOR: '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b',
	CORRESPONDENTE: '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71',
	DONO: '2a6c9e14-8b3f-4d75-9e02-6c1a8f4d3b59',
	INTERESSE: '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d',
	EMPREENDIMENTO: '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20',
} as const

export const comoCorretor: ExecutionContext = {
	usuario: { id: CONDUCAO.CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR },
}
export const comoOutroCorretor: ExecutionContext = {
	usuario: { id: CONDUCAO.OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR },
}
export const comoCorrespondente: ExecutionContext = {
	usuario: { id: CONDUCAO.CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
export const comoDono: ExecutionContext = {
	usuario: { id: CONDUCAO.DONO, email: 'dono@dw.com', papel: PAPEL_DO_DONO },
}

/**
 * A negociação em `INICIADA` com a unidade presa, e uma unidade livre ao lado — o ponto de
 * partida das três ações diretas. Tudo em Mock; o evento de auditoria vai ao Postgres pela
 * transação do `Handler`, então quem usa trunca `evento_auditoria` antes.
 */
export async function montarCenario() {
	const negociacoes = new MockNegociacaoRepository()
	const unidades = new MockUnidadeRepository()
	const processos = new MockProcessoCaixaRepository(negociacoes)
	const solicitacoes = new MockSolicitacaoRepository()

	const criarUnidade = async (numero: string) => {
		const unidade = Unidade.criar({
			empreendimentoId: CONDUCAO.EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		return unidade
	}

	const atual = await criarUnidade('101')
	atual.entrarEmNegociacao()
	await unidades.save(atual)
	const nova = await criarUnidade('102')

	const negociacao = Negociacao.criar({
		clienteId: CONDUCAO.CLIENTE,
		unidadeId: atual.id.value,
		corretorId: CONDUCAO.CORRETOR,
		interesseId: CONDUCAO.INTERESSE,
		correspondenteId: CONDUCAO.CORRESPONDENTE,
	})
	await negociacoes.save(negociacao)
	const negociacaoId = negociacao.id.value

	/**
	 * Avança direto na entidade, sem `AvancarEtapa`. Em `CONTRATO_ASSINADO` reserva a unidade,
	 * como o contrato registrado faria.
	 */
	const avancarAte = async (
		etapa:
			| EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO
			| EtapaNegociacao.CONTRATO_ASSINADO
			| EtapaNegociacao.IMOVEL_ENTREGUE,
	) => {
		const n = await negociacoes.findById(negociacaoId)
		if (!n) throw new Error('negociação do cenário não encontrada')
		while (n.etapa !== etapa) n.avancar(30)
		await negociacoes.save(n)
		if (etapa === EtapaNegociacao.CONTRATO_ASSINADO) {
			const u = await unidades.findById(atual.id.value)
			if (!u) throw new Error('unidade do cenário não encontrada')
			u.reservar()
			await unidades.save(u)
		}
	}

	/** Um processo vivo na Caixa; a negociação precisa estar em financiamento. */
	const abrirProcesso = async () => {
		const processo = ProcessoCaixa.criar({ negociacaoId, abertoPor: CONDUCAO.CORRESPONDENTE })
		await processos.salvar(processo)
		return processo.id.value
	}

	/** O pedido que `AbrirSolicitacao` deixava antes da fase 1A, ainda pendente. */
	const pedidoAntigo = async () => {
		const solicitacao = Solicitacao.criar({
			negociacaoId,
			tipo: TipoSolicitacao.CANCELAMENTO,
			solicitanteId: CONDUCAO.CORRETOR,
			motivo: 'pedido de antes da fase 1A',
			unidadeNovaId: null,
		})
		await solicitacoes.save(solicitacao)
		return solicitacao.id.value
	}

	return {
		negociacoes,
		unidades,
		processos,
		solicitacoes,
		negociacaoId,
		unidadeAtual: atual.id.value,
		unidadeNova: nova.id.value,
		avancarAte,
		abrirProcesso,
		pedidoAntigo,
	}
}
```

- [ ] **Step 3: Testes da troca (Mock)**

`packages/api/src/conducao/usecases/TrocarUnidade.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoDono,
	comoOutroCorretor,
	montarCenario,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { TrocarUnidade } from './TrocarUnidade'

const MOTIVO = 'cliente preferiu o andar mais alto'

describe('TrocarUnidade · a troca direta do corretor', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
	})

	const trocar = (ctx: ExecutionContext = comoCorretor, unidadeNovaId = c.unidadeNova, motivo = MOTIVO) =>
		new TrocarUnidade(c.negociacoes, c.unidades, c.processos, c.solicitacoes).execute(
			{ id: c.negociacaoId, unidadeNovaId, motivo },
			ctx,
		)

	it('reaponta a negociação, prende a nova e devolve a antiga, sem abrir solicitação', async () => {
		const { unidadeId } = await trocar()

		expect(unidadeId).toBe(c.unidadeNova)
		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId.value).toBe(c.unidadeNova)
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect(await c.solicitacoes.findPendenteDaNegociacao(c.negociacaoId)).toBeNull()
	})

	it('troca também em financiamento, quando não há processo vivo', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		await trocar()

		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId.value).toBe(c.unidadeNova)
	})

	it('audita a unidade de onde saiu, para onde foi e o motivo', async () => {
		await trocar()

		expect((await eventosDe('trocar_unidade'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { unidadeDe: c.unidadeAtual, unidadePara: c.unidadeNova, motivo: MOTIVO },
		})
	})

	it('motivo em branco ou acima de 500 caracteres é recusado na entrada', async () => {
		expect(await erroDe(trocar(comoCorretor, c.unidadeNova, '   '))).toBeInstanceOf(ZodError)
		expect(await erroDe(trocar(comoCorretor, c.unidadeNova, 'x'.repeat(501)))).toBeInstanceOf(ZodError)
	})

	it('unidade que não está livre é recusada, e nada se move', async () => {
		const ocupada = await c.unidades.findById(c.unidadeNova)
		if (!ocupada) throw new Error('unidade nova não encontrada no teste')
		ocupada.entrarEmNegociacao()
		await c.unidades.save(ocupada)

		expect((await erroDe(trocar())).code).toBe('UNIDADE_INDISPONIVEL')
		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId.value).toBe(c.unidadeAtual)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('não troca pela unidade que já é da negociação', async () => {
		expect((await erroDe(trocar(comoCorretor, c.unidadeAtual))).code).toBe('TROCA_PELA_MESMA_UNIDADE')
	})

	it('depois do contrato assinado não troca', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(trocar())).code).toBe('ETAPA_NAO_ADMITE_TROCA')
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('com processo vivo na Caixa não troca', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		await c.abrirProcesso()

		expect((await erroDe(trocar())).code).toBe('TROCA_COM_FINANCIAMENTO_VIVO')
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('pedido antigo esperando o admin recusa a troca', async () => {
		await c.pedidoAntigo()

		const erro = (await erroDe(trocar())) as BaseError
		expect(erro.code).toBe('PEDIDO_ANTIGO_PENDENTE')
		expect(erro.details).toMatchObject({ mensagem: 'há um pedido antigo esperando o admin' })
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('negociação encerrada não troca', async () => {
		await c.avancarAte(EtapaNegociacao.IMOVEL_ENTREGUE)

		expect((await erroDe(trocar())).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('fora da carteira responde como se a negociação não existisse', async () => {
		expect((await erroDe(trocar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	it('correspondente e Dono não trocam unidade', async () => {
		expect((await erroDe(trocar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(trocar(comoDono))).code).toBe('NAO_AUTORIZADO')
	})
})
```

- [ ] **Step 4: Teste de corrida (Postgres)**

`packages/api/src/conducao/usecases/TrocarUnidade.corrida.test.ts`:

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY as CONDUCAO_REGISTRY } from '@conducao/registry'
import { EstadoUnidade } from '@estoque/enums'
import { INSTANCE_REGISTRY as ESTOQUE_REGISTRY } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO_REGISTRY } from '@financiamento/registry'
import { Interesse } from '@interesse/entities'
import { INSTANCE_REGISTRY as INTERESSE_REGISTRY } from '@interesse/registry'
import { InteresseRepository } from '@interesse/repositories'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { INSTANCE_REGISTRY as SOLICITACAO_REGISTRY } from '@solicitacao/registry'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	semearCliente,
	semearCorretores,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { TrocarUnidade } from './TrocarUnidade'

const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

/**
 * A corrida que era do pré-bloqueio em `AbrirSolicitacao.corrida.test.ts`, agora na troca direta:
 * duas negociações querem a mesma unidade livre. Quem decide é o compare-and-set de
 * `moverUnidade` na unidade nova, que roda antes de qualquer outra escrita.
 */
describe('TrocarUnidade · corrida no Postgres', () => {
	let testBed: TestBed
	let usecase: TrocarUnidade
	let interesses: InteresseRepository
	let negociacoes: NegociacaoRepository
	let unidades: UnidadeRepository
	let unidadeLivre: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [
				CONDUCAO_REGISTRY,
				SOLICITACAO_REGISTRY,
				NEGOCIACAO_REGISTRY,
				INTERESSE_REGISTRY,
				ESTOQUE_REGISTRY,
				FINANCIAMENTO_REGISTRY,
			],
			tables: TABELAS,
		})
		usecase = testBed.resolve(TrocarUnidade)
		interesses = testBed.resolve(InteresseRepository)
		negociacoes = testBed.resolve(NegociacaoRepository)
		unidades = testBed.resolve(UnidadeRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await semearCliente()
		unidadeLivre = await semearUnidade(randomUUID(), { numero: '103' })
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	/** Uma negociação ativa, com a unidade dela já presa, como estaria na vida real. */
	const negociacaoAtiva = async (clienteId: string, numero: string) => {
		const unidadeId = await semearUnidade(randomUUID(), { numero })
		await unidades.updateState(unidadeId, EstadoUnidade.DISPONIVEL, EstadoUnidade.EM_NEGOCIACAO, null)

		const interesse = Interesse.criar({ clienteId, unidadeId, corretorId: CORRETOR_ID })
		await interesses.save(interesse)

		const negociacao = Negociacao.criar({
			clienteId,
			unidadeId,
			corretorId: CORRETOR_ID,
			interesseId: interesse.id.value,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		return negociacao.id.value
	}

	it('duas trocas diretas para a mesma unidade livre: uma vence, a outra recebe erro de negócio', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')
		const primeira = await negociacaoAtiva(CLIENTE_ID, '101')
		const segunda = await negociacaoAtiva(outroCliente, '102')

		const trocar = (id: string) =>
			usecase.execute({ id, unidadeNovaId: unidadeLivre, motivo: 'cliente preferiu o andar mais alto' }, corretor)

		const resultados = await Promise.allSettled([trocar(primeira), trocar(segunda)])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const perdeu = resultados.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
		expect(perdeu).toHaveLength(1)
		expect(['UNIDADE_INDISPONIVEL', 'UNIDADE_JA_EM_NEGOCIACAO']).toContain((perdeu[0]?.reason as BaseError).code)

		expect((await unidades.findById(unidadeLivre))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		const apontando = [await negociacoes.findById(primeira), await negociacoes.findById(segunda)].filter(
			n => n?.unidadeId.value === unidadeLivre,
		)
		expect(apontando).toHaveLength(1)
	})
})
```

- [ ] **Step 5: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao`
Expected: FALHOU nos dois arquivos — `Cannot find module './TrocarUnidade'` (e `@conducao/registry`).

- [ ] **Step 6: O usecase**

`packages/api/src/conducao/usecases/TrocarUnidade.ts`:

```ts
import type { ApplicationErrors } from '@conducao/errors'
import { exigirSemPedidoAntigo } from '@conducao/objects'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { exigirSemFinanciamentoVivo } from '@financiamento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { exigirEtapaQueAdmiteTroca, moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const TrocarUnidadeInputSchema = z.object({
	id: z.uuid(),
	unidadeNovaId: z.uuid(),
	/** Decisão 8: sem limite de valor, empreendimento ou número de trocas, mas sempre com motivo. */
	motivo: z.string().trim().min(1).max(500),
})

export const TrocarUnidadeOutputSchema = z.object({ unidadeId: z.string() })

/**
 * A troca de unidade como ação direta do corretor, na carteira dele (decisão 2 da spec
 * `2026-09-23-hub-sem-admin-design.md`). É o que `AbrirSolicitacao` + `AprovarSolicitacao` faziam
 * em duas transações, agora numa só: nada fica pré-bloqueado esperando decisão.
 *
 * Trocar de unidade não aprova o crédito para ela (decisão 8): com processo vivo a troca é
 * recusada, e a análise do banco continua valendo para a unidade nova.
 */
@injectable()
export class TrocarUnidade extends Handler<typeof TrocarUnidadeInputSchema, typeof TrocarUnidadeOutputSchema> {
	readonly name = 'trocar_unidade'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = TrocarUnidadeInputSchema
	readonly outputSchema = TrocarUnidadeOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly solicitacoes: SolicitacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/**
			 * Leitura travada: a troca grava a negociação logo abaixo, e sem a trava decidiria em cima
			 * de uma etapa que o financiamento pode mudar no meio do caminho. Não trava processo, então
			 * não entra no ciclo de travas do financiamento (processo → negociação).
			 */
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}
			exigirEtapaQueAdmiteTroca(negociacao.etapa)
			await exigirSemPedidoAntigo(this.solicitacoes, negociacao.id.value, transaction)
			await exigirSemFinanciamentoVivo(this.processos, negociacao.id.value, transaction)

			const unidadeDe = negociacao.unidadeId.value
			if (input.unidadeNovaId === unidadeDe) {
				throw new BaseError<ApplicationErrors>('TROCA_PELA_MESMA_UNIDADE', {
					unidadeNovaId: input.unidadeNovaId,
				})
			}

			const nova = await this.unidades.findById(input.unidadeNovaId, transaction)
			if (!nova || nova.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: input.unidadeNovaId })
			}
			const atual = await this.unidades.findById(unidadeDe, transaction)
			if (!atual) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: unidadeDe })
			}

			const movimento = { usuarioId: usuario.id, motivo: 'troca de unidade' }
			/**
			 * A nova primeiro: o compare-and-set dela é quem decide a corrida por uma unidade livre
			 * (`TrocarUnidade.corrida.test.ts`), antes de qualquer outra escrita desta transação.
			 */
			await moverUnidade(this.unidades, nova, u => u.entrarEmNegociacao(), movimento, transaction)
			await moverUnidade(this.unidades, atual, u => u.cancelarNegociacao(), movimento, transaction)
			negociacao.trocarUnidade(nova.id.value)
			await this.negociacoes.save(negociacao, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { unidadeDe, unidadePara: nova.id.value, motivo: input.motivo },
			})

			return { unidadeId: negociacao.unidadeId.value }
		})
	}
}
```

`packages/api/src/conducao/usecases/index.ts`:

```ts
export * from './TrocarUnidade'
```

`packages/api/src/conducao/registry.ts`:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { TrocarUnidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: TrocarUnidade, instance: TrocarUnidade }]

/**
 * Só os usecases: `conducao` não tem repositório próprio. Negociação, estoque, financiamento e
 * solicitação vêm dos registries de origem — no teste, passando todos ao `TestBed`; em produção,
 * pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
```

- [ ] **Step 7: Catálogo de auditoria**

Em `packages/api/src/shared/auditoria/acoes.ts`, trocar

```ts
	avancar_etapa: z.object({ de: z.string(), para: z.string() }),
```

por

```ts
	avancar_etapa: z.object({ de: z.string(), para: z.string() }),
	// condução direta (fase 1A) — o motivo é obrigatório e só a auditoria o guarda
	trocar_unidade: z.object({ unidadeDe: z.string(), unidadePara: z.string(), motivo: z.string() }),
```

Em `packages/api/src/shared/auditoria/cobertura.test.ts`, acrescentar o import `import * as conducao from '@conducao/usecases'` logo depois de `import * as cliente from '@cliente/usecases'`, e `conducao,` logo depois de `cliente,` em `const MODULOS = [`.

- [ ] **Step 8: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao src/shared/auditoria
bun run tsc
```

Expected: OK (`TrocarUnidade.test.ts`, `TrocarUnidade.corrida.test.ts`, `cobertura.test.ts`); `tsc` limpo.

- [ ] **Step 9: Commit**

```bash
bun x biome check --write src/conducao tests/support/conducao.ts src/shared/auditoria/acoes.ts src/shared/auditoria/cobertura.test.ts
git add src/conducao tests/support/conducao.ts src/shared/auditoria/acoes.ts src/shared/auditoria/cobertura.test.ts
git commit -m "feat(conducao): let the broker swap the unit directly"
```

---

### Task 4: Cancelamento direto

**Files:**
- Create: `packages/api/src/conducao/usecases/CancelarNegociacao.test.ts`
- Create: `packages/api/src/conducao/usecases/CancelarNegociacao.corrida.test.ts`
- Create: `packages/api/src/conducao/usecases/CancelarNegociacao.ts`
- Modify: `packages/api/src/conducao/usecases/index.ts`, `packages/api/src/conducao/registry.ts`, `packages/api/src/shared/auditoria/acoes.ts`

- [ ] **Step 1: Testes do cancelamento (Mock)**

Inclui o caso que o PR #61 pôs em `SolicitacaoUsecases.test.ts` ("o cancelamento grava o fim do acesso do corretor com o prazo salvo na G05"), agora no usecase direto.

`packages/api/src/conducao/usecases/CancelarNegociacao.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaProcesso } from '@financiamento/enums'
import { EtapaNegociacao } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoDono,
	comoOutroCorretor,
	montarCenario,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { CancelarNegociacao } from './CancelarNegociacao'

const MOTIVO = 'cliente desistiu da compra'
const DIA_MS = 24 * 60 * 60 * 1000

describe('CancelarNegociacao · o cancelamento direto', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		c = await montarCenario()
	})

	const cancelar = (ctx: ExecutionContext = comoCorretor, motivo = MOTIVO) =>
		new CancelarNegociacao(c.negociacoes, c.unidades, c.processos, c.solicitacoes).execute(
			{ id: c.negociacaoId, motivo },
			ctx,
		)

	it('o corretor cancela em INICIADA: encerra com o motivo e devolve a unidade', async () => {
		const saida = await cancelar()

		expect(saida).toEqual({ etapa: EtapaNegociacao.CANCELADA, processoEncerradoId: null })
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(negociacao?.motivoEncerramento).toBe(MOTIVO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	/** Critério da spec `2026-09-23-prazo-de-acesso-editavel-design.md`: o prazo é o salvo na G05. */
	it('grava o fim do acesso do corretor com o prazo salvo na G05', async () => {
		await db.insert(regraOperacional).values({ acessoAposFimDias: 15 })

		await cancelar()

		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		const encerrada = negociacao?.encerradaEm as Date
		expect(negociacao?.acessoCorretorAte?.getTime()).toBe(encerrada.getTime() + 15 * DIA_MS)
	})

	it('em financiamento com processo vivo, encerra o processo como desistência na mesma chamada', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		const processoId = await c.abrirProcesso()

		const saida = await cancelar()

		expect(saida.processoEncerradoId).toBe(processoId)
		const processo = await c.processos.findById(processoId)
		expect(processo?.etapa).toBe(EtapaProcesso.DESISTENCIA)
		expect(processo?.encerradoEm).toBeInstanceOf(Date)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
	})

	it('audita de onde saiu, o motivo e o processo encerrado', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		const processoId = await c.abrirProcesso()

		await cancelar()

		expect((await eventosDe('cancelar_negociacao'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: {
				de: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
				para: EtapaNegociacao.CANCELADA,
				motivo: MOTIVO,
				processoId,
			},
		})
	})

	it('o corretor não cancela depois do contrato assinado', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(cancelar())).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.RESERVADA)
	})

	it('o Dono cancela em CONTRATO_ASSINADO, e a unidade reservada volta ao estoque', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		const saida = await cancelar(comoDono)

		expect(saida.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('o Dono não cancela nas etapas do corretor', async () => {
		expect((await erroDe(cancelar(comoDono))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')

		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await erroDe(cancelar(comoDono))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		)
	})

	it('pedido antigo esperando o admin recusa o cancelamento', async () => {
		await c.pedidoAntigo()

		expect((await erroDe(cancelar())).code).toBe('PEDIDO_ANTIGO_PENDENTE')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.INICIADA)
	})

	it('negociação já cancelada não cancela de novo', async () => {
		await cancelar()

		expect((await erroDe(cancelar())).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('motivo em branco é recusado na entrada', async () => {
		expect(await erroDe(cancelar(comoCorretor, '  '))).toBeInstanceOf(ZodError)
	})

	it('fora da carteira é 404; o correspondente não cancela', async () => {
		expect((await erroDe(cancelar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(cancelar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
	})
})
```

- [ ] **Step 2: Corrida contra `AbrirProcessoCaixa` (Postgres)**

`packages/api/src/conducao/usecases/CancelarNegociacao.corrida.test.ts`:

```ts
import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaProcesso } from '@financiamento/enums'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
import type { BaseError } from '@shared/types/BaseError'
import { DrizzleSolicitacaoRepository } from '@solicitacao/repositories'
import { correspondente, corretor, prepararFinanciamento } from '@test/support/financiamento'
import { CancelarNegociacao } from './CancelarNegociacao'

/**
 * O cancelamento e a abertura do processo disputam a mesma negociação. A ordem de travas é a do
 * financiamento — processo antes da negociação (`AbrirProcessoCaixa`, `RegistrarContratoAssinado`)
 * —, e o que estes testes garantem é o invariante: nunca sobra negociação cancelada com processo
 * vivo na Caixa, nem negociação viva com a unidade devolvida.
 *
 * O portão segura a primeira gravação da negociação, com a trava dela já tomada, no ponto em que
 * a outra transação tem chance de entrar. Mesmo molde de `AbrirProcessoCaixa.corrida.test.ts`.
 */
describe('CancelarNegociacao · corrida no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento()
	})
	afterEach(async () => env.bed.destroy())

	const processos = () => env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
	const cancelar = () =>
		new CancelarNegociacao(env.ns, env.us, processos(), new DrizzleSolicitacaoRepository()).execute(
			{ id: env.n.id.value, motivo: 'cliente desistiu' },
			corretor,
		)
	const abrir = () =>
		env.bed
			.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa)
			.execute({ negociacaoId: env.n.id.value }, correspondente)

	const portaoNoSave = () => {
		const gravar = env.ns.save.bind(env.ns)
		let chegou: () => void = () => {}
		const noPortao = new Promise<void>(resolve => {
			chegou = resolve
		})
		let soltar: () => void = () => {}
		const portao = new Promise<void>(resolve => {
			soltar = resolve
		})
		env.ns.save = async (negociacao, tx) => {
			env.ns.save = gravar
			chegou()
			await portao
			return gravar(negociacao, tx)
		}
		const restaurar = () => {
			env.ns.save = gravar
		}
		return { noPortao, soltar, restaurar }
	}

	it('cancelar primeiro: a abertura paralela esbarra na negociação cancelada e o processo não nasce', async () => {
		const p = portaoNoSave()
		let resultados: PromiseSettledResult<unknown>[] = []
		try {
			const cancelamento = cancelar()
			await p.noPortao
			const abertura = abrir()
			await Bun.sleep(200)
			p.soltar()
			resultados = await Promise.allSettled([cancelamento, abertura])
		} finally {
			p.restaurar()
		}

		expect(resultados[0]?.status).toBe('fulfilled')
		expect(((resultados[1] as PromiseRejectedResult).reason as BaseError).code).toBe('NEGOCIACAO_ENCERRADA')
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).toBeNull()
		expect((await env.us.findById(env.n.unidadeId.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('abrir primeiro: o cancelamento que não viu o processo recusa, e a nova tentativa o encerra', async () => {
		const p = portaoNoSave()
		let resultados: PromiseSettledResult<unknown>[] = []
		try {
			const abertura = abrir()
			await p.noPortao
			const cancelamento = cancelar()
			await Bun.sleep(200)
			p.soltar()
			resultados = await Promise.allSettled([abertura, cancelamento])
		} finally {
			p.restaurar()
		}

		expect(resultados[0]?.status).toBe('fulfilled')
		expect(((resultados[1] as PromiseRejectedResult).reason as BaseError).code).toBe(
			'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO',
		)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).not.toBeNull()
		expect((await env.us.findById(env.n.unidadeId.value))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)

		const segunda = await cancelar()
		expect(segunda.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await processos().findById(segunda.processoEncerradoId as string))?.etapa).toBe(
			EtapaProcesso.DESISTENCIA,
		)
	})
})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao/usecases/CancelarNegociacao`
Expected: FALHOU — `Cannot find module './CancelarNegociacao'`.

- [ ] **Step 4: O usecase**

`packages/api/src/conducao/usecases/CancelarNegociacao.ts`:

```ts
import type { ApplicationErrors } from '@conducao/errors'
import { exigirSemPedidoAntigo } from '@conducao/objects'
import { PAPEL_DO_DONO } from '@conducao/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import { prazosVigentes } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CancelarNegociacaoInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().trim().min(1).max(500),
})

export const CancelarNegociacaoOutputSchema = z.object({
	etapa: z.enum(EtapaNegociacao),
	/** O processo da Caixa encerrado como desistência nesta mesma transação, quando havia um vivo. */
	processoEncerradoId: z.string().nullable(),
})

/**
 * Decisões 7 e 7a da spec `2026-09-23-hub-sem-admin-design.md`. O corretor cancela até o
 * financiamento. Depois do contrato assinado, desfazer contrato no banco não é gesto de corretor:
 * ele avisa (`AvisarDesistencia`) e quem cancela é o Dono. Nas etapas do corretor o Dono não
 * cancela — é trabalho de quem está com o cliente. A entidade aceita cancelar em qualquer etapa
 * ativa; a restrição mora aqui.
 */
const ETAPAS_EM_QUE_CANCELA = {
	CORRETOR: new Set([EtapaNegociacao.INICIADA, EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO]),
	DONO: new Set([EtapaNegociacao.CONTRATO_ASSINADO]),
} as const satisfies Record<string, ReadonlySet<EtapaNegociacao>>

function exigirEtapaEmQueCancela(papel: Papel, etapa: EtapaNegociacao): void {
	const etapas: ReadonlySet<EtapaNegociacao> =
		papel === Papel.CORRETOR ? ETAPAS_EM_QUE_CANCELA.CORRETOR : ETAPAS_EM_QUE_CANCELA.DONO
	if (!etapas.has(etapa)) {
		throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_CANCELAMENTO', { etapa, papel })
	}
}

/**
 * Cancelar a negociação: encerra com o motivo e o prazo de acesso da G05 de agora, devolve a
 * unidade ao estoque e encerra o processo vivo da Caixa como desistência, tudo numa transação. O
 * aviso ao correspondente sai do evento de auditoria (`shared/notificacao/regras.ts`).
 */
@injectable()
export class CancelarNegociacao extends Handler<
	typeof CancelarNegociacaoInputSchema,
	typeof CancelarNegociacaoOutputSchema
> {
	readonly name = 'cancelar_negociacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, PAPEL_DO_DONO] as const
	readonly inputSchema = CancelarNegociacaoInputSchema
	readonly outputSchema = CancelarNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly solicitacoes: SolicitacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/** Alcance primeiro, sem trava: fora da carteira responde 404 antes de travar qualquer linha. */
			const lida = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)

			/**
			 * Ordem das travas: **processo antes da negociação**, a do financiamento
			 * (`AbrirProcessoCaixa` trava a negociação depois do `INSERT` do processo;
			 * `RegistrarContratoAssinado` trava o processo e depois a negociação). Travar na ordem
			 * inversa fecharia o ciclo de deadlock com o registro do contrato. `findById` com
			 * transação é `SELECT ... FOR UPDATE`.
			 */
			const vivo = await this.processos.findVivoDaNegociacao(lida.id.value, transaction)
			const processo = vivo ? await this.processos.findById(vivo.id.value, transaction) : null

			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}
			exigirEtapaEmQueCancela(usuario.papel, negociacao.etapa)
			await exigirSemPedidoAntigo(this.solicitacoes, negociacao.id.value, transaction)

			/**
			 * Um processo aberto entre a leitura de cima e a trava da negociação não foi travado por
			 * nós, e travá-lo agora inverteria a ordem. Cancelar deixando-o vivo seria negociação
			 * cancelada com processo na fila da Caixa; então recusa, e a nova tentativa já o encontra
			 * na primeira leitura (`CancelarNegociacao.corrida.test.ts`).
			 */
			const vivoAgora = await this.processos.findVivoDaNegociacao(negociacao.id.value, transaction)
			if (vivoAgora && vivoAgora.id.value !== processo?.id.value) {
				throw new BaseError<ApplicationErrors>('PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO', {
					processoId: vivoAgora.id.value,
				})
			}

			const de = negociacao.etapa
			const { acessoAposFimDias } = await prazosVigentes(transaction)
			negociacao.cancelar(input.motivo, acessoAposFimDias)

			const unidade = await this.unidades.findById(negociacao.unidadeId.value, transaction)
			if (!unidade) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: negociacao.unidadeId.value,
				})
			}
			await moverUnidade(
				this.unidades,
				unidade,
				u => u.cancelarNegociacao(),
				{ usuarioId: usuario.id, motivo: 'negociação cancelada' },
				transaction,
			)
			await this.negociacoes.save(negociacao, transaction)

			let processoEncerradoId: string | null = null
			if (processo?.estaVivo) {
				processo.registrarDesistencia()
				await this.processos.salvar(processo, transaction)
				processoEncerradoId = processo.id.value
			}

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { de, para: negociacao.etapa, motivo: input.motivo, processoId: processoEncerradoId },
			})

			return { etapa: negociacao.etapa, processoEncerradoId }
		})
	}
}
```

`packages/api/src/conducao/usecases/index.ts`:

```ts
export * from './CancelarNegociacao'
export * from './TrocarUnidade'
```

`packages/api/src/conducao/registry.ts` — trocar o import e a lista:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { CancelarNegociacao, TrocarUnidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: CancelarNegociacao, instance: CancelarNegociacao },
	{ token: TrocarUnidade, instance: TrocarUnidade },
]

/**
 * Só os usecases: `conducao` não tem repositório próprio. Negociação, estoque, financiamento e
 * solicitação vêm dos registries de origem — no teste, passando todos ao `TestBed`; em produção,
 * pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
```

Em `packages/api/src/shared/auditoria/acoes.ts`, depois da linha de `trocar_unidade`:

```ts
	cancelar_negociacao: z.object({
		de: z.string(),
		para: z.string(),
		motivo: z.string(),
		processoId: z.string().nullable(),
	}),
```

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao src/shared/auditoria src/financiamento/usecases/AbrirProcessoCaixa.corrida.test.ts
bun run tsc
```

Expected: OK, inclusive as duas corridas. Se a segunda corrida sair com o cancelamento `fulfilled`, a releitura de `vivoAgora` não está depois da trava da negociação — corrigir aqui, não no teste.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/conducao src/shared/auditoria/acoes.ts
git add src/conducao src/shared/auditoria/acoes.ts
git commit -m "feat(conducao): cancel the negotiation directly and close the live Caixa process"
```

---

### Task 5: Aviso de desistência depois do contrato

**Files:**
- Create: `packages/api/src/conducao/usecases/AvisarDesistencia.test.ts`
- Create: `packages/api/src/conducao/usecases/AvisarDesistencia.ts`
- Modify: `packages/api/src/conducao/usecases/index.ts`, `packages/api/src/conducao/registry.ts`, `packages/api/src/shared/auditoria/acoes.ts`

- [ ] **Step 1: Testes (Mock)**

`packages/api/src/conducao/usecases/AvisarDesistencia.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoDono,
	comoOutroCorretor,
	montarCenario,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { AvisarDesistencia } from './AvisarDesistencia'

const MOTIVO = 'cliente perdeu o emprego'

describe('AvisarDesistencia · o aviso ao Dono depois do contrato', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
	})

	const avisar = (ctx: ExecutionContext = comoCorretor, motivo = MOTIVO) =>
		new AvisarDesistencia(c.negociacoes).execute({ id: c.negociacaoId, motivo }, ctx)

	it('em CONTRATO_ASSINADO grava o aviso com o motivo e não mexe na negociação', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect(await avisar()).toEqual({ negociacaoId: c.negociacaoId })

		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.RESERVADA)
		expect(await c.solicitacoes.findPendenteDaNegociacao(c.negociacaoId)).toBeNull()
		expect((await eventosDe('avisar_desistencia'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { etapa: EtapaNegociacao.CONTRATO_ASSINADO, motivo: MOTIVO },
		})
	})

	it('antes do contrato o corretor cancela, não avisa', async () => {
		expect((await erroDe(avisar())).code).toBe('ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA')

		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await erroDe(avisar())).code).toBe('ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA')
		expect(await eventosDe('avisar_desistencia')).toHaveLength(0)
	})

	it('motivo em branco é recusado na entrada', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect(await erroDe(avisar(comoCorretor, ' '))).toBeInstanceOf(ZodError)
	})

	it('fora da carteira é 404; Dono e correspondente não avisam', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(avisar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(avisar(comoDono))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(avisar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao/usecases/AvisarDesistencia.test.ts`
Expected: FALHOU — `Cannot find module './AvisarDesistencia'`.

- [ ] **Step 3: O usecase**

`packages/api/src/conducao/usecases/AvisarDesistencia.ts`:

```ts
import type { ApplicationErrors } from '@conducao/errors'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvisarDesistenciaInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().trim().min(1).max(500),
})

export const AvisarDesistenciaOutputSchema = z.object({ negociacaoId: z.string() })

/**
 * Decisão 7a da spec `2026-09-23-hub-sem-admin-design.md`: depois do contrato assinado o corretor
 * não cancela — avisa o Dono de que o cliente quer desistir, com o motivo, e o Dono cancela direto
 * (`CancelarNegociacao`). É aviso, não solicitação: não há fila, estado nem aprovação. O que fica
 * é o evento de auditoria, e dele sai a notificação aos donos (aos administradores gerais, na
 * fase 1), que abre a negociação.
 */
@injectable()
export class AvisarDesistencia extends Handler<
	typeof AvisarDesistenciaInputSchema,
	typeof AvisarDesistenciaOutputSchema
> {
	readonly name = 'avisar_desistencia'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AvisarDesistenciaInputSchema
	readonly outputSchema = AvisarDesistenciaOutputSchema

	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/** Sem trava: o aviso não grava a negociação. */
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)
			if (negociacao.etapa !== EtapaNegociacao.CONTRATO_ASSINADO) {
				throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA', {
					etapa: negociacao.etapa,
				})
			}

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { etapa: negociacao.etapa, motivo: input.motivo },
			})

			return { negociacaoId: negociacao.id.value }
		})
	}
}
```

`packages/api/src/conducao/usecases/index.ts`:

```ts
export * from './AvisarDesistencia'
export * from './CancelarNegociacao'
export * from './TrocarUnidade'
```

`packages/api/src/conducao/registry.ts` — import e lista:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvisarDesistencia, instance: AvisarDesistencia },
	{ token: CancelarNegociacao, instance: CancelarNegociacao },
	{ token: TrocarUnidade, instance: TrocarUnidade },
]

/**
 * Só os usecases: `conducao` não tem repositório próprio. Negociação, estoque, financiamento e
 * solicitação vêm dos registries de origem — no teste, passando todos ao `TestBed`; em produção,
 * pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
```

Em `packages/api/src/shared/auditoria/acoes.ts`, depois do bloco de `cancelar_negociacao`:

```ts
	avisar_desistencia: z.object({ etapa: z.string(), motivo: z.string() }),
```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao src/shared/auditoria
bun run tsc
```

Expected: OK.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/conducao src/shared/auditoria/acoes.ts
git add src/conducao src/shared/auditoria/acoes.ts
git commit -m "feat(conducao): let the broker warn the owner that a signed client wants out"
```

---

### Task 6: Notificações — desistência aos admins, cancelamento ao correspondente

**Files:**
- Modify: `packages/api/src/shared/notificacao/derivar.test.ts`
- Modify: `packages/api/src/conducao/usecases/CancelarNegociacao.corrida.test.ts`
- Modify: `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/notificacao.ts`
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Create (gerado): `packages/api/src/shared/db/drizzle/migrations/0028_avisos_da_conducao.sql`, `meta/0028_snapshot.json`, `meta/_journal.json`

- [ ] **Step 1: Testes das regras**

Em `packages/api/src/shared/notificacao/derivar.test.ts`, inserir imediatamente antes da linha `	it('interesse novo avisa o corretor do interesse, com a unidade', async () => {`:

```ts
	describe('condução direta (fase 1A)', () => {
		it('o aviso de desistência chega aos administradores gerais e abre a negociação', async () => {
			await gravar(
				'avisar_desistencia',
				'negociacao',
				NEGOCIACAO_ID,
				{ etapa: 'CONTRATO_ASSINADO', motivo: 'cliente perdeu o emprego' },
				corretor,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[ADMIN_ID, 'DESISTENCIA_AVISADA']])
			expect(linhas[0]).toMatchObject({
				titulo: 'Cliente quer desistir',
				descricao: 'Corretor de Teste avisou que Thiago Souza quer desistir: cliente perdeu o emprego',
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
				clienteId: CLIENTE_ID,
			})
		})

		it('o cancelamento que encerrou um processo avisa o correspondente', async () => {
			await db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))

			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CANCELADA', motivo: 'cliente desistiu', processoId: randomUUID() },
				corretor,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRESPONDENTE_ID, 'NEGOCIACAO_CANCELADA']])
			expect(linhas[0]).toMatchObject({
				titulo: 'Negociação cancelada',
				descricao: 'Thiago Souza · processo na Caixa encerrado por desistência',
				entidade: 'negociacao',
				entidadeId: NEGOCIACAO_ID,
			})
		})

		it('cancelamento sem processo encerrado não avisa ninguém', async () => {
			await db
				.update(negociacao)
				.set({ correspondenteId: CORRESPONDENTE_ID })
				.where(eq(negociacao.id, NEGOCIACAO_ID))

			await gravar(
				'cancelar_negociacao',
				'negociacao',
				NEGOCIACAO_ID,
				{ de: 'INICIADA', para: 'CANCELADA', motivo: 'cliente desistiu', processoId: null },
				corretor,
			)

			expect(await notificacoes()).toEqual([])
		})
	})

```

Em `packages/api/src/conducao/usecases/CancelarNegociacao.corrida.test.ts`, acrescentar aos imports

```ts
import { db } from '@shared/db/drizzle'
import { notificacao } from '@shared/db/drizzle/schema'
import { eq } from 'drizzle-orm'
```

e, depois do último `it(...)`:

```ts
	it('cancelar com processo vivo encerra o processo e avisa o correspondente', async () => {
		const { id } = await abrir()

		const { processoEncerradoId } = await cancelar()

		expect(processoEncerradoId).toBe(id)
		const processo = await processos().findById(id)
		expect(processo?.etapa).toBe(EtapaProcesso.DESISTENCIA)
		expect(processo?.encerradoEm).toBeInstanceOf(Date)
		const avisos = await db.select().from(notificacao).where(eq(notificacao.tipo, 'NEGOCIACAO_CANCELADA'))
		expect(avisos.map(a => [a.destinatarioId, a.entidade, a.entidadeId])).toEqual([
			[correspondente.usuario.id, 'negociacao', env.n.id.value],
		])
	})
```

Em `packages/api/src/notificacao/usecases/NotificacaoUsecases.test.ts`, trocar

```ts
			expect(Object.keys(saida.emailPorTipo)).toHaveLength(7)
```

por

```ts
			expect(Object.keys(saida.emailPorTipo)).toHaveLength(9)
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao/derivar.test.ts src/conducao/usecases/CancelarNegociacao.corrida.test.ts src/notificacao/usecases/NotificacaoUsecases.test.ts`
Expected: FALHOU — nenhuma linha de notificação (`[]` em vez de `[[ADMIN_ID, 'DESISTENCIA_AVISADA']]`) e `toHaveLength(9)` recebendo 7.

- [ ] **Step 3: Os dois tipos no schema e a migration**

Em `packages/api/src/shared/db/drizzle/schema/notificacao.ts`, no `pgEnum('tipo_notificacao', [...])`, acrescentar depois de `'CLIENTE_SEM_CONTATO',`:

```ts
	'DESISTENCIA_AVISADA',
	'NEGOCIACAO_CANCELADA',
```

De `packages/api`:

```bash
bun x drizzle-kit generate --config=drizzle.config.ts --name avisos_da_conducao
bun --env-file=.env.test.local scripts/migrar-no-schema.ts
```

Expected: `0028_avisos_da_conducao.sql` com exatamente dois `ALTER TYPE "public"."tipo_notificacao" ADD VALUE ...`; `aplicada 0028_avisos_da_conducao`.

- [ ] **Step 4: As regras**

Em `packages/api/src/shared/notificacao/regras.ts`:

Trocar o comentário de `solicitacaoAdministrativa`

```ts
/** Troca, cancelamento e liberação de acesso esperam decisão do administrador geral. */
```

por

```ts
/**
 * A liberação de acesso depois do prazo espera decisão do administrador geral (o Dono, na fase 2).
 * Desde a fase 1A é o único pedido que `AbrirSolicitacao` abre; troca e cancelamento são diretos.
 */
```

Acrescentar, logo depois do `}` que fecha `solicitacaoAdministrativa`:

```ts
/**
 * Decisão 7a: depois do contrato assinado o corretor não cancela, avisa quem cancela. Vai aos
 * administradores gerais — na fase 2, aos donos, pela troca de `administradoresAtivos`. O evento é
 * da negociação, então a notificação abre a negociação.
 */
const desistenciaAvisada: Regra = async (evento, autor, tx) => {
	const { motivo } = evento.dados as { motivo: string }
	const [linha] = await tx
		.select({ id: negociacao.id })
		.from(negociacao)
		.where(eq(negociacao.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'DESISTENCIA_AVISADA',
		titulo: 'Cliente quer desistir',
		descricao: `${autor.nome ?? 'O corretor'} avisou que ${await nomeDoCliente(evento.clienteId, tx)} quer desistir: ${motivo}`,
		destinatarios: await administradoresAtivos(tx),
	}
}

/**
 * O cancelamento que encerrou um processo na Caixa avisa quem o conduzia. Sem processo encerrado
 * (`processoId` nulo) não há trabalho do correspondente a largar, e ninguém é avisado.
 * Correspondente inativo passa o aviso aos administradores, como o retorno da Caixa.
 */
const negociacaoCancelada: Regra = async (evento, _autor, tx) => {
	const { processoId } = evento.dados as { processoId: string | null }
	if (!processoId) return null

	const [linha] = await tx
		.select({ correspondenteId: negociacao.correspondenteId })
		.from(negociacao)
		.where(eq(negociacao.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'NEGOCIACAO_CANCELADA',
		titulo: 'Negociação cancelada',
		descricao: `${await nomeDoCliente(evento.clienteId, tx)} · processo na Caixa encerrado por desistência`,
		destinatarios: await responsavelOuAdministradores(linha.correspondenteId, tx),
	}
}
```

Em `REGRAS_POR_ACAO`, depois de `abrir_solicitacao: solicitacaoAdministrativa,`:

```ts
	avisar_desistencia: desistenciaAvisada,
	cancelar_negociacao: negociacaoCancelada,
```

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao src/notificacao src/conducao src/shared/db/drizzle/schema/notificacao
bun run tsc
```

Expected: OK.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/shared/notificacao/regras.ts src/shared/notificacao/derivar.test.ts src/shared/db/drizzle/schema/notificacao.ts src/notificacao/usecases/NotificacaoUsecases.test.ts src/conducao/usecases/CancelarNegociacao.corrida.test.ts
git add src/shared/notificacao src/shared/db/drizzle src/notificacao/usecases/NotificacaoUsecases.test.ts src/conducao/usecases/CancelarNegociacao.corrida.test.ts
git commit -m "feat(notificacao): warn admins of a withdrawal and the correspondent of a cancellation"
```

---

### Task 7: Rotas e wiring

**Files:**
- Create: `packages/api/src/conducao/handlers/internal.ts`, `packages/api/src/conducao/handlers/index.ts`
- Create: `packages/api/src/conducao/handlers/Conducao.http.test.ts`
- Modify: `packages/api/src/index.ts`

- [ ] **Step 1: Teste HTTP**

`packages/api/src/conducao/handlers/Conducao.http.test.ts`:

```ts
import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { INSTANCE_REGISTRY as ESTOQUE } from '@estoque/registry'
import { UnidadeRepository } from '@estoque/repositories'
import { INSTANCE_REGISTRY as FINANCIAMENTO } from '@financiamento/registry'
import { Negociacao } from '@negociacao/entities'
import { INSTANCE_REGISTRY as NEGOCIACAO } from '@negociacao/registry'
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import { INSTANCE_REGISTRY as SOLICITACAO } from '@solicitacao/registry'
import { TestBed, truncar } from '@test/support'
import { CONDUCAO } from '@test/support/conducao'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { INSTANCE_REGISTRY } from '../registry'
import { rotasInternas } from './index'

const corretor: AuthenticatedUser = { id: CONDUCAO.CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR }

// Handlers e Router reais; só a identidade já autenticada vem do teste.
describe('conducao · HTTP', () => {
	let bed: TestBed
	let app: Hono<HonoEnv>
	let usuario: AuthenticatedUser | undefined
	let negociacaoId: string
	let unidadeNova: string

	const unidade = (numero: string) =>
		Unidade.criar({
			empreendimentoId: CONDUCAO.EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		bed = await TestBed.create('mock', {
			registries: [INSTANCE_REGISTRY, SOLICITACAO, NEGOCIACAO, ESTOQUE, FINANCIAMENTO],
		})
		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		for (const entry of INSTANCE_REGISTRY.mock)
			container.registerInstance(entry.token as any, bed.resolve(entry.token))

		const unidades = bed.resolve<UnidadeRepository>(UnidadeRepository)
		const atual = unidade('101')
		atual.entrarEmNegociacao()
		await unidades.save(atual)
		const nova = unidade('102')
		await unidades.save(nova)
		unidadeNova = nova.id.value

		const negociacao = Negociacao.criar({
			clienteId: CONDUCAO.CLIENTE,
			unidadeId: atual.id.value,
			corretorId: CONDUCAO.CORRETOR,
			interesseId: CONDUCAO.INTERESSE,
			correspondenteId: null,
		})
		await bed.resolve<NegociacaoRepository>(NegociacaoRepository).save(negociacao)
		negociacaoId = negociacao.id.value

		app = new Hono<HonoEnv>()
		usuario = corretor
		app.use('*', async (c, next) => {
			if (usuario) c.set('usuario', usuario)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	afterEach(async () => {
		await bed.destroy()
		registerAll(container, INSTANCE_REGISTRY.mock)
		container.clearInstances()
	})

	const chamar = async (path: string, body: unknown) => {
		const response = await app.request(path, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		})
		return { status: response.status, body: await response.json() }
	}

	it('as três rotas respondem e traduzem os erros de negócio', async () => {
		expect(await chamar(`/negociacoes/${negociacaoId}/aviso-de-desistencia`, { motivo: 'quer desistir' })).toEqual({
			status: 409,
			body: { error: 'ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA' },
		})
		expect(
			await chamar(`/negociacoes/${negociacaoId}/troca-de-unidade`, { unidadeNovaId: unidadeNova, motivo: 'andar alto' }),
		).toEqual({ status: 200, body: { unidadeId: unidadeNova } })
		expect(
			await chamar(`/negociacoes/${negociacaoId}/troca-de-unidade`, { unidadeNovaId: unidadeNova, motivo: 'de novo' }),
		).toEqual({ status: 409, body: { error: 'TROCA_PELA_MESMA_UNIDADE' } })
		expect((await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: '' })).status).toBe(400)
		expect(await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'cliente desistiu' })).toEqual({
			status: 200,
			body: { etapa: 'CANCELADA', processoEncerradoId: null },
		})
		expect(await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'de novo' })).toEqual({
			status: 409,
			body: { error: 'NEGOCIACAO_ENCERRADA' },
		})
	})

	it('fora da carteira é 404; correspondente é 403', async () => {
		usuario = { ...corretor, id: crypto.randomUUID() }
		expect((await chamar(`/negociacoes/${negociacaoId}/cancelamento`, { motivo: 'x' })).status).toBe(404)

		usuario = { id: crypto.randomUUID(), email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE }
		expect(
			(await chamar(`/negociacoes/${negociacaoId}/troca-de-unidade`, { unidadeNovaId: unidadeNova, motivo: 'x' }))
				.status,
		).toBe(403)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao/handlers`
Expected: FALHOU — `Cannot find module './index'`.

- [ ] **Step 3: As rotas**

`packages/api/src/conducao/handlers/internal.ts`:

```ts
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from '@conducao/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * As ações diretas do corretor sobre a negociação (fase 1A da spec
 * `2026-09-23-hub-sem-admin-design.md`). Moram sob `/negociacoes/:id`, ao lado das rotas de
 * `negociacao`, mas são registradas por este módulo: `negociacao/handlers` importar `conducao`
 * fecharia o ciclo `negociacao` → `conducao` → `financiamento` → `negociacao`.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/negociacoes/:id/troca-de-unidade', TrocarUnidade, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_TROCA: 409,
			TROCA_COM_FINANCIAMENTO_VIVO: 409,
			PEDIDO_ANTIGO_PENDENTE: 409,
			TROCA_PELA_MESMA_UNIDADE: 409,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
		},
	})
	rota.post('/negociacoes/:id/cancelamento', CancelarNegociacao, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_ENCERRADA: 409,
			ETAPA_NAO_ADMITE_CANCELAMENTO: 409,
			PEDIDO_ANTIGO_PENDENTE: 409,
			PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO: 409,
			UNIDADE_INDISPONIVEL: 409,
			TRANSICAO_DE_UNIDADE_INVALIDA: 409,
			TRANSICAO_DE_NEGOCIACAO_INVALIDA: 409,
			TRANSICAO_DE_PROCESSO_INVALIDA: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
	})
	rota.post('/negociacoes/:id/aviso-de-desistencia', AvisarDesistencia, {
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: 409,
		},
	})
}
```

`packages/api/src/conducao/handlers/index.ts`:

```ts
export * from './internal'
```

- [ ] **Step 4: Wiring em `src/index.ts`**

Em `packages/api/src/index.ts`:

- depois de `import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'`, acrescentar

```ts
import { rotasInternas as conducaoInterno } from '@conducao/handlers'
import { INSTANCE_REGISTRY as CONDUCAO_REGISTRY } from '@conducao/registry'
```

- depois de `registerAll(container, SOLICITACAO_REGISTRY.real)`, acrescentar `registerAll(container, CONDUCAO_REGISTRY.real)`;
- na lista do `createApp`, depois de `solicitacaoInterno,`, acrescentar `conducaoInterno,`.

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/conducao
bun run tsc
```

Expected: OK.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/conducao/handlers src/index.ts
git add src/conducao/handlers src/index.ts
git commit -m "feat(conducao): expose the direct swap, cancellation and withdrawal warning routes"
```

---

### Task 8: `AbrirSolicitacao` só abre liberação de acesso

Os pedidos antigos continuam decidíveis por `AprovarSolicitacao`, `RecusarSolicitacao` e `CancelarSolicitacao` — o que muda é que ninguém abre um novo. A cobertura da decisão passa a semear o pedido direto no repositório, como `AbrirSolicitacao` o deixava.

**Files:**
- Modify: `packages/api/src/solicitacao/usecases/SolicitacaoUsecases.test.ts` (reescrito)
- Modify: `packages/api/src/solicitacao/usecases/LiberacaoDeAcesso.test.ts`
- Modify: `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.test.ts`
- Modify: `packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts`
- Modify: `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.ts`
- Modify: `packages/api/src/solicitacao/handlers/internal.ts`
- Modify: `packages/api/src/solicitacao/errors/index.ts`
- Delete: `packages/api/src/solicitacao/usecases/AbrirSolicitacao.corrida.test.ts`

- [ ] **Step 1: Reescrever `SolicitacaoUsecases.test.ts`**

Conteúdo inteiro de `packages/api/src/solicitacao/usecases/SolicitacaoUsecases.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockUnidadeRepository } from '@estoque/repositories'
import { ProcessoCaixa } from '@financiamento/entities'
import { EtapaProcesso } from '@financiamento/enums'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import { MockConcessoesDeAcesso, MockSolicitacaoRepository } from '@solicitacao/repositories'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const ADMIN = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const admin = { usuario: { id: ADMIN, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

/**
 * Desde a fase 1A da spec `2026-09-23-hub-sem-admin-design.md`, troca e cancelamento são ação
 * direta do corretor (`@conducao/usecases`) e `AbrirSolicitacao` só abre liberação de acesso. O
 * que sobra da fila antiga é o administrador decidir os pedidos que ficaram pendentes de antes —
 * ele a zera durante a fase 1, e a migração da fase 2 exige a fila vazia. Os pedidos entram
 * direto no repositório, do jeito que `AbrirSolicitacao` os deixava (a troca pré-bloqueava a
 * unidade nova).
 */
describe('solicitacao · usecases', () => {
	let solicitacoes: MockSolicitacaoRepository
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let concessoes: MockConcessoesDeAcesso
	let processos: MockProcessoCaixaRepository
	let negociacaoId: string
	let unidadeAtual: string
	let unidadeNova: string

	const criarUnidade = async (numero: string) => {
		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero,
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		await unidades.save(unidade)
		return unidade
	}

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria', 'regra_operacional'])
		solicitacoes = new MockSolicitacaoRepository()
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()
		concessoes = new MockConcessoesDeAcesso()
		processos = new MockProcessoCaixaRepository(negociacoes)

		const atual = await criarUnidade('101')
		atual.entrarEmNegociacao()
		await unidades.save(atual)
		unidadeAtual = atual.id.value

		unidadeNova = (await criarUnidade('102')).id.value

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: unidadeAtual,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	/** O pedido pendente que `AbrirSolicitacao` deixava antes da fase 1A. */
	const pedidoAntigo = async (tipo: TipoSolicitacao.TROCA_DE_UNIDADE | TipoSolicitacao.CANCELAMENTO) => {
		const ehTroca = tipo === TipoSolicitacao.TROCA_DE_UNIDADE
		if (ehTroca) {
			const nova = await unidades.findById(unidadeNova)
			if (!nova) throw new Error('unidade nova não encontrada no teste')
			nova.entrarEmNegociacao()
			await unidades.save(nova)
		}
		const solicitacao = Solicitacao.criar({
			negociacaoId,
			tipo,
			solicitanteId: CORRETOR,
			motivo: 'cliente preferiu o andar mais alto',
			unidadeNovaId: ehTroca ? unidadeNova : null,
		})
		await solicitacoes.save(solicitacao)
		return { id: solicitacao.id.value }
	}
	const troca = () => pedidoAntigo(TipoSolicitacao.TROCA_DE_UNIDADE)
	const cancelamento = () => pedidoAntigo(TipoSolicitacao.CANCELAMENTO)

	const abrir = (ctx: ExecutionContext, tipo: TipoSolicitacao = TipoSolicitacao.LIBERACAO_DE_ACESSO) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, concessoes).execute(
			{ negociacaoId, tipo, motivo: 'preciso conferir um dado' },
			ctx,
		)
	const aprovar = (id: string, ctx: ExecutionContext = admin) =>
		new AprovarSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos).execute({ id }, ctx)
	const recusar = (id: string, motivo: string) =>
		new RecusarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id, motivo }, admin)
	const cancelar = (id: string, ctx: ExecutionContext = corretor) =>
		new CancelarSolicitacao(solicitacoes, unidades, negociacoes).execute({ id }, ctx)

	/** Avança a negociação `vezes` etapas, direto na entidade — sem passar por `AvancarEtapa`. */
	const avancarNegociacao = async (vezes: number) => {
		const negociacao = await negociacoes.findById(negociacaoId)
		if (!negociacao) throw new Error('negociação não encontrada no teste')
		for (let i = 0; i < vezes; i++) negociacao.avancar(30)
		await negociacoes.save(negociacao)
	}

	const abrirProcesso = async () => {
		await avancarNegociacao(1)
		await processos.salvar(ProcessoCaixa.criar({ negociacaoId, abertoPor: CORRETOR }))
	}

	describe('AbrirSolicitacao só abre liberação de acesso', () => {
		for (const tipo of [TipoSolicitacao.TROCA_DE_UNIDADE, TipoSolicitacao.CANCELAMENTO])
			it(`${tipo} é recusado na entrada e não deixa pedido`, async () => {
				expect(await erroDe(abrir(corretor, tipo))).toBeInstanceOf(ZodError)
				expect(await solicitacoes.findPendenteDaNegociacao(negociacaoId)).toBeNull()
				expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			})

		it('o administrador não abre', async () => {
			expect((await erroDe(abrir(admin))).code).toBe('NAO_AUTORIZADO')
		})

		it('o corretor de outra carteira não alcança a negociação', async () => {
			expect((await erroDe(abrir(outroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		})
	})

	describe('o administrador ainda decide os pedidos antigos', () => {
		it('aprovar a troca reaponta a negociação e devolve a antiga ao estoque', async () => {
			const { id } = await troca()

			await aprovar(id)

			expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeNova)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('aprovar o cancelamento encerra a venda e libera a unidade', async () => {
			const { id } = await cancelamento()

			await aprovar(id)

			expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.CANCELADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('recusar a troca devolve a unidade nova ao estoque', async () => {
			const { id } = await troca()

			await recusar(id, 'a unidade nova é de outro empreendimento')

			expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
			expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeAtual)
		})

		it('aprovar, recusar e cancelar deixam evento no cliente da negociação', async () => {
			const aprovada = await troca()
			await aprovar(aprovada.id)
			const recusada = await cancelamento()
			await recusar(recusada.id, 'fora do prazo')
			const cancelada = await cancelamento()
			await cancelar(cancelada.id)

			expect((await eventosDe('aprovar_solicitacao'))[0]).toMatchObject({
				entidadeId: aprovada.id,
				clienteId: CLIENTE,
				dados: { tipo: TipoSolicitacao.TROCA_DE_UNIDADE, estado: EstadoSolicitacao.APROVADA },
			})
			expect((await eventosDe('recusar_solicitacao'))[0]).toMatchObject({
				clienteId: CLIENTE,
				dados: { motivo: 'fora do prazo' },
			})
			expect((await eventosDe('cancelar_solicitacao'))[0]).toMatchObject({
				entidadeId: cancelada.id,
				clienteId: CLIENTE,
			})
		})

		it('o solicitante cancela a própria, e a unidade nova volta', async () => {
			const { id } = await troca()

			await cancelar(id)

			expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.CANCELADA)
			expect((await unidades.findById(unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('quem não abriu não cancela', async () => {
			const { id } = await troca()

			expect((await erroDe(cancelar(id, outroCorretor))).code).toBe('SOLICITACAO_NAO_ENCONTRADA')
		})

		it('o corretor não decide', async () => {
			const { id } = await troca()

			expect((await erroDe(aprovar(id, corretor))).code).toBe('NAO_AUTORIZADO')
		})

		it('a fila do administrador traz as pendentes; a do corretor, as dele', async () => {
			await troca()

			const doAdmin = await new ListarSolicitacoes(solicitacoes).execute(
				{ estado: EstadoSolicitacao.PENDENTE },
				admin,
			)
			expect(doAdmin.solicitacoes).toHaveLength(1)

			const doOutro = await new ListarSolicitacoes(solicitacoes).execute({}, outroCorretor)
			expect(doOutro.solicitacoes).toHaveLength(0)
		})

		it('a listagem devolve quando a solicitação nasceu', async () => {
			await troca()

			const { solicitacoes: lista } = await new ListarSolicitacoes(solicitacoes).execute({}, admin)

			expect(lista[0]?.criadaEm).toBeInstanceOf(Date)
			expect(lista[0]?.decididaEm).toBeNull()
		})

		it('aprovar recusa a troca se a etapa avançou depois do pedido', async () => {
			const { id } = await troca()
			await avancarNegociacao(2) // INICIADA -> FINANCIAMENTO_EM_ANDAMENTO -> CONTRATO_ASSINADO

			expect((await erroDe(aprovar(id))).code).toBe('ETAPA_NAO_ADMITE_TROCA')
		})

		it('aprovar sobre negociação já encerrada não quebra em silêncio', async () => {
			const { id } = await cancelamento()
			await avancarNegociacao(3) // ... -> IMOVEL_ENTREGUE

			expect((await erroDe(aprovar(id))).code).toBe('NEGOCIACAO_ENCERRADA')
		})

		it('recusar quando a unidade nova já foi devolvida dá erro de negócio, não 500', async () => {
			const { id } = await troca()
			const nova = await unidades.findById(unidadeNova)
			nova?.cancelarNegociacao()
			if (nova) await unidades.save(nova)

			const erro = await erroDe(recusar(id, 'a unidade nova é de outro empreendimento'))

			expect(['UNIDADE_INDISPONIVEL', 'TRANSICAO_DE_UNIDADE_INVALIDA']).toContain(erro.code)
		})

		it('recusar um cancelamento não mexe no estoque', async () => {
			const { id } = await cancelamento()

			const resultado = await recusar(id, 'cliente convenceu o corretor a manter a venda')

			expect(resultado.estado).toBe(EstadoSolicitacao.RECUSADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('cancelar um cancelamento não mexe no estoque', async () => {
			const { id } = await cancelamento()

			const resultado = await cancelar(id)

			expect(resultado.estado).toBe(EstadoSolicitacao.CANCELADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('o cancelamento antigo com processo vivo é recusado e nada se move', async () => {
			await abrirProcesso()
			const { id } = await cancelamento()

			expect((await erroDe(aprovar(id))).code).toBe('CANCELAMENTO_COM_PROCESSO_VIVO')
			expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(
				EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			)
			expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.PENDENTE)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		})

		it('o cancelamento antigo sem processo vivo aprova como sempre', async () => {
			await avancarNegociacao(1)
			const { id } = await cancelamento()

			const resultado = await aprovar(id)

			expect(resultado).toEqual({
				estado: EstadoSolicitacao.APROVADA,
				etapa: EtapaNegociacao.CANCELADA,
			})
			expect((await solicitacoes.findById(id))?.estado).toBe(EstadoSolicitacao.APROVADA)
			expect((await unidades.findById(unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		})

		it('processo aberto depois do pedido barra a troca na aprovação', async () => {
			const { id } = await troca()
			await abrirProcesso()

			expect((await erroDe(aprovar(id))).code).toBe('TROCA_COM_FINANCIAMENTO_VIVO')
			expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeAtual)
		})

		it('processo recusado libera a troca de novo', async () => {
			await avancarNegociacao(1)
			const processo = ProcessoCaixa.criar({ negociacaoId, abertoPor: CORRETOR })
			for (const etapa of ['SIMULACAO', 'DOCUMENTACAO_ENVIADA', 'EM_ANALISE', 'RECUSADO'] as const)
				processo.avancar(EtapaProcesso[etapa])
			await processos.salvar(processo)

			const { id } = await troca()
			await aprovar(id)

			expect((await negociacoes.findById(negociacaoId))?.unidadeId.value).toBe(unidadeNova)
		})
	})
})
```

- [ ] **Step 2: Ajustar `LiberacaoDeAcesso.test.ts` e `PedirLiberacaoDeAcesso.test.ts`**

Em `packages/api/src/solicitacao/usecases/LiberacaoDeAcesso.test.ts`, trocar o helper `pedir` inteiro por:

```ts
	const pedir = (ctx = corretor) =>
		new AbrirSolicitacao(solicitacoes, negociacoes, concessoes).execute(
			{
				negociacaoId,
				tipo: TipoSolicitacao.LIBERACAO_DE_ACESSO,
				motivo: 'preciso conferir um dado com a Caixa',
			},
			ctx,
		)
```

e apagar o helper `const abrirTroca = (unidadeNovaId: string) => ...` e o teste `it('troca e liberação nunca competem pelo índice: a troca é recusada pela etapa', ...)` com o comentário acima dele — a troca não passa mais por `AbrirSolicitacao` (a entrada a recusa, coberta em `SolicitacaoUsecases.test.ts`).

Em `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.test.ts`, trocar

```ts
		abrirSolicitacao = new AbrirSolicitacao(solicitacoes, negociacoes, unidades, concessoes, processos)
```

por

```ts
		abrirSolicitacao = new AbrirSolicitacao(solicitacoes, negociacoes, concessoes)
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/solicitacao/usecases src/documento/usecases/PedirLiberacaoDeAcesso`
Expected: FALHOU — os dois `é recusado na entrada` (a troca ainda passa e pré-bloqueia a unidade) e os casos de liberação (o construtor de três argumentos passa `concessoes` no lugar de `unidades`).

- [ ] **Step 4: `AbrirSolicitacao` só com liberação**

Conteúdo inteiro de `packages/api/src/solicitacao/usecases/AbrirSolicitacao.ts`:

```ts
import type { Negociacao } from '@negociacao/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { Solicitacao } from '@solicitacao/entities'
import { TipoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConcessoesDeAcesso, SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Só a liberação de acesso. Troca de unidade e cancelamento deixaram de ser pedido na fase 1A
 * da spec `2026-09-23-hub-sem-admin-design.md`: o corretor faz direto (`@conducao/usecases`).
 * O enum `TipoSolicitacao` mantém os três valores — há linhas decididas no banco, e
 * `Solicitacao.restore` valida contra ele —, mas a entrada só aceita este.
 */
export const AbrirSolicitacaoInputSchema = z.object({
	negociacaoId: z.uuid(),
	tipo: z.literal(TipoSolicitacao.LIBERACAO_DE_ACESSO),
	motivo: z.string().trim().min(1).max(500),
})

export const AbrirSolicitacaoOutputSchema = z.object({ id: z.string() })

/**
 * A liberação só é legítima quando o acesso já expirou de verdade: negociação aberta, ou
 * encerrada há menos que o prazo comum, são a mesma recusa.
 *
 * Pergunta a `ConcessoesDeAcesso`, o port que `documento` implementa, em vez de recomputar a
 * conta do prazo de acesso aqui — é a mesma pergunta que a leitura de documento já responde
 * (`alcanca`, do lado de `documento`), e duas contas iguais escritas em dois módulos são
 * como elas divergem na primeira mudança de regra.
 */
async function exigirAcessoJaExpirado(
	concessoes: ConcessoesDeAcesso,
	negociacao: Negociacao,
	usuarioId: string,
): Promise<void> {
	const expirou = await concessoes.prazoComumExpirou(negociacao, usuarioId)
	if (!expirou) {
		throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCERRADA', { etapa: negociacao.etapa })
	}
}

/**
 * O "Pedir ao admin" da B09: o acesso do corretor aos documentos daquela negociação expirou, e
 * ele pede de volta. É a única solicitação que sobra no sistema (decisão 12).
 */
@injectable()
export class AbrirSolicitacao extends Handler<
	typeof AbrirSolicitacaoInputSchema,
	typeof AbrirSolicitacaoOutputSchema
> {
	readonly name = 'abrir_solicitacao'
	readonly auditoria = 'registra'
	/** Quem perdeu o acesso é quem pede. O administrador decide, e decidir é outro usecase. */
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AbrirSolicitacaoInputSchema
	readonly outputSchema = AbrirSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly concessoes: ConcessoesDeAcesso,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.negociacaoId,
				usuario,
				transaction,
			)

			/** A negociação aberta, ou dentro do prazo, é o oposto do que este pedido existe para consertar. */
			await exigirAcessoJaExpirado(this.concessoes, negociacao, usuario.id)

			/**
			 * A consulta resolve o caso comum com a mensagem certa; o `catch` lá embaixo é quem
			 * decide a corrida. Mesmo par consulta-e-índice do `IniciarJornada` — e é ele que
			 * faz este caminho funcionar contra o mock, que não tem índice nenhum.
			 */
			if (await this.solicitacoes.findPendenteDaNegociacao(negociacao.id.value, transaction)) {
				throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
			}

			const solicitacao = Solicitacao.criar({
				negociacaoId: negociacao.id.value,
				tipo: input.tipo,
				solicitanteId: usuario.id,
				motivo: input.motivo,
				unidadeNovaId: null,
			})

			try {
				await this.solicitacoes.save(solicitacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA)) {
					throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
				}
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'solicitacao',
				entidadeId: solicitacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { tipo: solicitacao.tipo, estado: solicitacao.estado },
			})

			return { id: solicitacao.id.value }
		})
	}
}
```

Em `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.ts`, apagar a linha `				unidadeNovaId: null,` do objeto passado a `this.abrirSolicitacao.execute(...)`.

Em `packages/api/src/solicitacao/errors/index.ts`, apagar `| 'TROCA_PELA_MESMA_UNIDADE'` e `| 'UNIDADE_JA_EM_NEGOCIACAO'` (ninguém mais os lança em `solicitacao`).

- [ ] **Step 5: Rotas de `solicitacao`**

Em `packages/api/src/solicitacao/handlers/internal.ts`:

Trocar o comentário `/** Rotas que o Hub chama. Não há rota externa: o cliente não pede troca nem cancelamento. */` por:

```ts
/**
 * Rotas que o Hub chama. Abrir só abre liberação de acesso desde a fase 1A; aprovar, recusar e
 * cancelar continuam decidindo os pedidos antigos de troca e cancelamento até a fase 2.
 */
```

Trocar o mapa de erros da rota `rota.post('/negociacoes/:negociacaoId/solicitacoes', AbrirSolicitacao, ...)` por:

```ts
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			/** Negociação aberta, ou ainda dentro do prazo de acesso. */
			NEGOCIACAO_NAO_ENCERRADA: 409,
			SOLICITACAO_PENDENTE_EXISTE: 409,
			MOTIVO_OBRIGATORIO: 422,
		},
```

E, na rota de aprovar, acrescentar `TROCA_COM_FINANCIAMENTO_VIVO: 409,` depois de `ETAPA_NAO_ADMITE_TROCA: 409,` (a aprovação de uma troca antiga já lançava esse código, e sem o mapa ele virava 500).

- [ ] **Step 6: Remover a corrida antiga**

```bash
git rm src/solicitacao/usecases/AbrirSolicitacao.corrida.test.ts
```

(A corrida da unidade nova agora é `src/conducao/usecases/TrocarUnidade.corrida.test.ts`, Task 3.)

- [ ] **Step 7: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/solicitacao src/documento/usecases/PedirLiberacaoDeAcesso src/shared/notificacao tests/sem-expect-assincrono
bun run tsc
```

Expected: OK; `tsc` limpo (o construtor de três argumentos não deixa membro privado sem uso).

- [ ] **Step 8: Commit**

```bash
bun x biome check --write src/solicitacao src/documento/usecases/PedirLiberacaoDeAcesso.ts src/documento/usecases/PedirLiberacaoDeAcesso.test.ts
git add src/solicitacao src/documento/usecases/PedirLiberacaoDeAcesso.ts src/documento/usecases/PedirLiberacaoDeAcesso.test.ts
git commit -m "feat(solicitacao): accept only access release requests; old swaps and cancellations stay decidable"
```

(Conferir no diff que o `biome-ignore` em cima de `import { ConcessoesDeAcesso, SolicitacaoRepository }` e de `import { NegociacaoRepository }` sobreviveu.)

---

### Task 9: Comentários da regra antiga e rótulos da auditoria

**Files:**
- Modify: `packages/api/src/negociacao/entities/Negociacao.ts`
- Modify: `packages/api/src/negociacao/usecases/AvancarEtapa.ts`
- Modify: `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx`

- [ ] **Step 1: Comentários**

Em `packages/api/src/negociacao/entities/Negociacao.ts`, trocar

```ts
	/** Chamado por `AprovarSolicitacao`, nunca direto pelo corretor. */
```

por

```ts
	/**
	 * Chamado por `CancelarNegociacao` (o corretor até o financiamento; o Dono depois do contrato) e,
	 * até a fase 2, por `AprovarSolicitacao` para pedidos antigos. A entidade aceita qualquer etapa
	 * ativa; quem cancela em qual etapa é regra do usecase.
	 */
```

Em `packages/api/src/negociacao/usecases/AvancarEtapa.ts`, no comentário da classe, trocar

```ts
 * Não produz `CANCELADA`: cancelar depois de iniciada passa pelo administrador, que é a
 * decisão que a DW quis fora da mão do corretor.
```

por

```ts
 * Não produz `CANCELADA`: cancelar é `CancelarNegociacao` (`conducao`), com motivo, com o prazo
 * de acesso da G05 e com o encerramento do processo na Caixa.
```

- [ ] **Step 2: Rótulos na A12**

Em `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx`, em `LEITURA_DA_ACAO`, depois de `avancar_etapa: { titulo: 'Etapa da negociação avançada', tipo: 'NEGOCIACAO_INICIADA' },`:

```ts
	trocar_unidade: { titulo: 'Unidade trocada pelo corretor', tipo: 'TROCA_APROVADA' },
	cancelar_negociacao: { titulo: 'Negociação cancelada', tipo: 'ACESSO_NEGADO' },
	avisar_desistencia: { titulo: 'Aviso de desistência ao Dono', tipo: 'ACESSO_NEGADO' },
```

(A linha já mostra `dados.motivo` e `de → para` pelo `alvo()`; nada mais muda.)

- [ ] **Step 3: Verificar**

```bash
bun run tsc
cd ../site && bun run tsc && cd ../api
```

Expected: os dois limpos.

- [ ] **Step 4: Commit**

```bash
bun x biome check --write src/negociacao/entities/Negociacao.ts src/negociacao/usecases/AvancarEtapa.ts ../site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git add src/negociacao/entities/Negociacao.ts src/negociacao/usecases/AvancarEtapa.ts ../site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git commit -m "docs: retire the admin-only cancellation wording and label the new audit actions"
```

---

### Task 10: Gate final

- [ ] **Step 1: Tipos e lint (o que o CI roda)**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1a/packages/api && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1a/packages/site && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1a && bun run lint
```

Expected: sem erro. (`bun run lint` na raiz é só `biome check --diagnostic-level=error .`, não lê `.env` nem toca banco.)

- [ ] **Step 2: Bateria inteira**

De `packages/api`:

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts
```

Expected: tudo OK, menos o que já falha nesse ambiente também na base (`o pg_cron tem os … jobs`, sem `pg_cron` no Railway; `Estoque` A10 e `VarreduraDeAnexo` por tempo). Qualquer outra falha é desta branch.

- [ ] **Step 3: Não anunciar conclusão sem os dois passos acima verdes.** Push e PR só quando pedido.

---

## Self-Review

**Cobertura da spec (fase 1A):**

| Requisito | Task |
|---|---|
| Decisão 2 — troca e cancelamento são ação direta do corretor, sem solicitação | 3, 4, 8 |
| Decisão 7 — corretor cancela em `INICIADA`/`FINANCIAMENTO_EM_ANDAMENTO`, com motivo; processo encerrado na mesma transação; correspondente avisado | 2, 4, 6 |
| Decisão 7a — em `CONTRATO_ASSINADO` o corretor avisa (sem fila/estado) e o Dono cancela direto | 4, 5, 6 |
| Decisão 8 — sem limite de valor/empreendimento/número; motivo obrigatório na auditoria; troca não aprova crédito (processo vivo bloqueia) | 3 |
| Decisão 11 — o Dono não opera: só cancela em `CONTRATO_ASSINADO` (`PAPEL_DO_DONO` numa constante) | 3 (papeis.ts), 4 |
| Decisão 12 — liberação de acesso é a única solicitação | 8 |
| Solicitação: `AbrirSolicitacao` só `LIBERACAO_DE_ACESSO`; enum mantém os três valores | 8 |
| Cancelamento: `CancelarNegociacao` `[CORRETOR, DONO]`; `AvisarDesistencia` só em `CONTRATO_ASSINADO` | 4, 5 |
| Financiamento: encerrar o `ProcessoCaixa` vivo como desistência; ordem de travas processo → negociação | 2, 4 |
| Fase 1 — pedidos antigos pendentes recusam troca/cancelamento diretos; `AprovarSolicitacao` ainda decide os antigos | 3, 4, 8 |
| Guardas da troca num lugar sem ciclo de import | 1 |
| `prazosVigentes(tx)` + `negociacao.cancelar(motivo, prazo)` no cancelamento; teste do PR #61 movido | 4 |
| Notas de implementação — `DADOS_POR_ACAO` com unidade de/para e motivo; rótulo na `AuditoriaConectada` | 3, 4, 5, 9 |
| Notas — comentários `Negociacao.ts` ("nunca direto pelo corretor") e `AvancarEtapa.ts` | 9 |
| Testes — corrida da troca direta; cancelar × `AbrirProcessoCaixa` | 3, 4 |
| Testes — cancelar com processo vivo encerra e avisa o correspondente | 4, 6 |
| Testes — corretor não cancela em `CONTRATO_ASSINADO`; aviso chega aos admins; Dono cancela só ali | 4, 5, 6 |
| Testes — troca/cancelamento com pedido antigo pendente recusados | 3, 4 |
| Testes — corretor não age fora da carteira | 3, 4, 5, 7 |
| Rotas das três ações + wiring | 7 |

**Varredura de placeholder:** nenhum "TBD"/"similar à Task N"; todo passo de código mostra o código. Os dois SQL de migration são gerados pelo drizzle-kit (a spec proíbe escrevê-los à mão), e o plano diz o que conferir neles.

**Consistência de nomes:** `exigirEtapaQueAdmiteTroca` (`@negociacao/objects`), `exigirSemFinanciamentoVivo` (`@financiamento/objects`), `exigirSemPedidoAntigo` (`@conducao/objects`), `PAPEL_DO_DONO` (`@conducao/papeis`), `registrarDesistencia()`, `EtapaProcesso.DESISTENCIA`, `ETAPAS_VIVAS_PROCESSO`, ações `trocar_unidade` / `cancelar_negociacao` / `avisar_desistencia`, tipos `DESISTENCIA_AVISADA` / `NEGOCIACAO_CANCELADA`, construtores `TrocarUnidade(negociacoes, unidades, processos, solicitacoes)`, `CancelarNegociacao(negociacoes, unidades, processos, solicitacoes)`, `AvisarDesistencia(negociacoes)`, `AbrirSolicitacao(solicitacoes, negociacoes, concessoes)`. Nomes da base conferidos em `origin/integracao/2026-09-24`: `carregarNegociacaoNoAlcance(repo, id, usuario, tx?, travar)`, `findByIdTravada`, `findVivoDaNegociacao`, `ProcessoCaixaRepository.findById` (`FOR UPDATE` com tx), `moverUnidade`, `prazosVigentes(executor)` → `{ acessoAposFimDias }`, `Negociacao.cancelar(motivo, prazoDeAcessoDias)`, `SolicitacaoRepository.findPendenteDaNegociacao(id, tx?)`, `erroDe`, `prepararFinanciamento`, `TestBed`, `eventosDe`, `truncar`.

**Fora do escopo desta fase (1B/1C/1D):**
- **1B** — fila de revisão do correspondente com os documentos do onboarding (`AcessoAoDocumento`, `ListarParaRevisao`, `findPorSituacao`) e o "pedir correção" do correspondente ao corretor.
- **1C** — `AvancarEtapa.peloFinanciamento` aceitando o corretor, `AbrirProcessoCaixa`/`RegistrarContratoAssinado` com `[CORRETOR, CORRESPONDENTE]` e a sinalização "documentação anexada" que atribui o correspondente e abre o processo.
- **1C** — A14 do corretor com o 409 com alcance (CPF da própria carteira devolve o id; de outro corretor, nada).
- **1D** — site: diálogos de trocar, cancelar e avisar o Dono na B08 (e "Cancelar" na A06 do admin em `CONTRATO_ASSINADO`) e o botão de WhatsApp — depois de desenhados no pen, com `bun fidelity --group corretor`.
- **1E** — G04 no pen e no site: `DESISTENCIA_AVISADA` e `NEGOCIACAO_CANCELADA` entram em `TIPOS_COM_PREFERENCIA` (desligáveis, como os outros avisos operacionais), então a tela de preferências ganha dois interruptores. Com `CONSULTA_DE_CREDITO` (#65), os tipos com preferência passam de 8 para 10.
- Também fora: a varredura da regra-mãe (tirar `ADMIN_GERAL` dos 29 usecases de cliente) e tudo da fase 2 (`Papel.DONO`, migração de papéis, `AprovarSolicitacao`/`RecusarSolicitacao` a `[DONO]`).
