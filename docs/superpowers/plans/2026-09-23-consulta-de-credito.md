# Consulta de crédito — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ligar a consulta de crédito nas duas portas de entrada: o cadastro manual do Hub e o passo de CPF do app. A rotina reconsulta o que ficou sem resposta, e o bloqueio abre o lead sozinho.

**Architecture:**

- A porta `ConsultaCreditoProvider` fica em `shared/credito/`. Os testes usam o mock, com cenário por variável de ambiente. Produção usa `ConsultaCreditoNaoConfigurada` até o contrato do Serasa existir.
- O agregado `credito/` guarda cada consulta em `consulta_serasa`. O usecase `ConsultarCredito` consulta, grava e devolve, e não conhece jornada nem lead.
- `jornada/usecases/AplicarResultadoDeCredito` é o passo único que transiciona a jornada e abre o lead.
- Os três chamadores são `CadastrarCliente` (Hub), `AvaliarCreditoDaJornada` (app) e `ReconsultarCreditoPendente` (`pg_cron`).
- A chamada de rede sai **antes** da transação do cadastro, para não prender conexão do Postgres enquanto o bureau responde. A linha da consulta é gravada numa transação curta própria e sobrevive mesmo se o cadastro falhar depois. O bureau cobra por consulta, e ela fica reusável.

**Tech Stack:** Bun, Hono, Drizzle (drizzle-kit 0.30), Postgres; tsyringe-neo; zod 4.

**Spec:** `docs/superpowers/specs/2026-09-22-consulta-de-credito-design.md` (revista em 23/09 por `2026-09-23-hub-sem-admin-design.md`).

## Global Constraints

- **Idioma:** domínio em português, infraestrutura em inglês.
- **Commits:** em inglês, conventional, **sem `Co-Authored-By`**.
- **Imports de DI:** todo import de token de DI carrega `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. Sem isso, o DI quebra em runtime com `TypeInfo not known for "Object"`.
- **Testes:**
  - Sempre de dentro de `packages/api`, com `bun --env-file=.env.test.local test <caminhos> --timeout 30000`.
  - O banco é o schema `dw_aprova_credito` do Railway. **Nunca** `bun run test` na raiz: o `.env` da raiz é o banco remoto, e a bateria dá `TRUNCATE`.
  - Enquanto implementa, rode só os arquivos da área. A bateria completa espera a vez desta sessão, que o orquestrador `dw-aprova-e1` avisa por falta de memória na máquina.
- **Biome:** `bun x biome check --write` **só nos caminhos tocados**.
- **Papéis:** nenhum `Papel.ADMIN_GERAL` novo. Os usecases novos não declaram papéis: são aninhados, públicos ou de sistema, e quem autoriza é quem chama.
- **Auditoria:** CPF não entra em `dados` de auditoria. O teste de `acoes.ts` recusa campo com `cpf` no nome.
- **Relógio:** injetado (`Relogio` de `@hub/objects`), nunca `new Date()` em regra de prazo.
- **Texto:** voltado ao usuário, sempre em português.

## Decisões fixadas antes do plano (não reabrir)

- **CPF já cadastrado no Hub** continua `CLIENTE_JA_CADASTRADO` (409). A checagem sai **antes** do bureau, para CPF repetido não gastar consulta. A corrida continua arbitrada pelo `insertOrFind`.
- **Teto e intervalo da reconsulta** ficam em constantes de `credito/regras.ts`: 5 tentativas, 1 h entre elas, `pg_cron` a cada 30 min. A janela de reuso de 30 dias também. Viram colunas da `regra_operacional` quando a G05 entrar na `main`.
- **Lead do bloqueio:** a entidade `Lead` + `LeadRepository.insertOrFind`, dentro do `AplicarResultadoDeCredito`, com a auditoria dele. O lead não tem dono próprio. O "responsável" é `cliente.corretor_id`, que o Hub sempre preenche e o app preenche quando há código de corretor.
- **Uma pendência por CPF:** consulta nova de um CPF que já tem linha `FALHOU` **atualiza** essa linha (`tentativas + 1`) em vez de inserir outra. Por isso nunca coexistem uma consulta válida e uma `FALHOU` do mesmo CPF, e a rotina não reconsulta o que já foi resolvido por outro caminho.
- **Serasa:** não há contrato (busca de 23/09 no repo, git, e-mail, Drive e Notion). `SerasaConsultaCreditoProvider` existe como o lugar do contrato. Ele exige a credencial no construtor e recusa consultar com `CONTRATO_DO_SERASA_PENDENTE`. O `real` recebe `ConsultaCreditoNaoConfigurada`, que falha toda consulta: vira `FALHOU` retentável, e nunca libera ninguém por engano. Não recebe o mock.
- **Aviso:** um tipo novo de notificação, `CONSULTA_DE_CREDITO`.
  - Avisa bloqueio que não veio do Hub.
  - Avisa reconsulta resolvida.
  - Não avisa quando o autor é usuário do Hub: quem cadastrou está vendo a tela.
- **Consentimento:** `consentimento: z.literal(true)` obrigatório no `CadastrarCliente`. O site da `main` ainda não manda o campo. Quem manda é o do PR `docs/spec-sem-admin` (commit 2674e75), que entra antes desta branch. Registrar a dependência no PR.
- **Retenção e LGPD:** a anonimização do CPF de `consulta_serasa` na eliminação é do módulo `titular/`, que não está na `main`. Fica como pendência no PR.

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/shared/utils/comLimite.ts` (novo) | `comLimite(promessa, ms)` e `TempoEsgotado`, extraídos de `despacho.ts` |
| `src/shared/credito/CreditoErrors.ts` | códigos de falha do bureau |
| `src/shared/credito/ConsultaCreditoProvider.ts` | porta abstrata + `ehFalhaDoBureau` |
| `src/shared/credito/MockConsultaCreditoProvider.ts` | cenário por `CONSULTA_CREDITO_CENARIO` |
| `src/shared/credito/ConsultaCreditoNaoConfigurada.ts` | produção sem contrato: falha toda consulta |
| `src/shared/credito/SerasaConsultaCreditoProvider.ts` | lugar do contrato do Serasa |
| `src/shared/credito/index.ts` | barrel |
| `src/shared/registry.ts` | registra o provider nos três modos |
| `src/credito/enums/ResultadoConsulta.ts` | `LIBERADO · BLOQUEADO · FALHOU` |
| `src/credito/regras.ts` | janela, teto, intervalo |
| `src/credito/errors/index.ts` | erros de domínio |
| `src/credito/entities/ConsultaSerasa.ts` | a consulta, a validade e a nova tentativa |
| `src/credito/repositories/*` | token abstrato + Mock + Drizzle |
| `src/credito/usecases/ConsultarCredito.ts` | reusa ou consulta, grava, audita |
| `src/credito/registry.ts` | wiring |
| `src/shared/db/drizzle/schema/credito.ts` | tabela `consulta_serasa` |
| `src/shared/db/drizzle/schema/notificacao.ts` | valor `CONSULTA_DE_CREDITO` no enum |
| `src/jornada/usecases/AplicarResultadoDeCredito.ts` | transição + lead |
| `src/jornada/usecases/AvaliarCreditoDaJornada.ts` | porta do app |
| `src/jornada/handlers/external.ts` | `POST /jornada/credito` |
| `src/cliente/usecases/CadastrarCliente.ts` | porta do Hub |
| `src/rotina/usecases/ReconsultarCreditoPendente.ts` | reconsulta |
| `src/rotina/handlers/internal.ts` | `POST /rotinas/reconsulta-de-credito` |
| `src/shared/auditoria/acoes.ts` | `consultar_credito`, `aplicar_resultado_de_credito` |
| `src/shared/notificacao/regras.ts` | regra `resultadoDeCredito` |
| `src/index.ts` | registra `CREDITO_REGISTRY` |
| `tests/support/credito.ts` (novo) | registry de teste com o mock + relógio controlável |
| `tests/support/semear.ts` | `consulta_serasa` em `TABELAS` |

---

### Task 0: Banco de teste da worktree

O schema `dw_aprova_credito` já está migrado até a `0022`. As migrations novas desta task são aplicadas pelo `scripts/migrar-no-schema.ts`. A migration de `cron.schedule` só passa por ele com o ajuste da G05 (`4fd747e`), que ainda não está na `main`.

- [ ] **Step 1: aplicar o ajuste só para migrar, sem commitar**

Rode de dentro de `packages/api`, depois de gerar cada migration:

```bash
cd packages/api
git show 4fd747e -- packages/api/scripts/migrar-no-schema.ts | (cd ../.. && git apply)
bun --env-file=.env.test.local scripts/migrar-no-schema.ts
git checkout -- scripts/migrar-no-schema.ts
```

Esperado: `aplicada 00xx_...` e `schema "dw_aprova_credito" em dia`. `git status` não mostra o script.

---

### Task 1: `comLimite` compartilhado

**Files:**
- Create: `packages/api/src/shared/utils/comLimite.ts`
- Create: `packages/api/src/shared/utils/comLimite.test.ts`
- Modify: `packages/api/src/shared/notificacao/despacho.ts` (remove a função local, importa a compartilhada)

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/shared/utils/comLimite.test.ts
import { describe, expect, it } from 'bun:test'
import { comLimite, TempoEsgotado } from './comLimite'

describe('comLimite', () => {
	it('devolve o valor quando a promessa termina a tempo', async () => {
		expect(await comLimite(Promise.resolve(7), 50)).toBe(7)
	})

	it('rejeita com TempoEsgotado quando a promessa não termina', async () => {
		const nunca = new Promise<number>(() => {})
		const erro = await comLimite(nunca, 10).catch(e => e)
		expect(erro).toBeInstanceOf(TempoEsgotado)
		expect((erro as Error).message).toBe('sem resposta em 10 ms')
	})

	it('repassa o erro da própria promessa', async () => {
		const erro = await comLimite(Promise.reject(new Error('caiu')), 50).catch(e => e)
		expect((erro as Error).message).toBe('caiu')
	})
})
```

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/shared/utils/comLimite.test.ts`
Expected: FAIL, `Cannot find module './comLimite'`.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/shared/utils/comLimite.ts
/** A promessa não respondeu dentro do limite. Classe própria para quem chama saber que foi o relógio. */
export class TempoEsgotado extends Error {
	constructor(ms: number) {
		super(`sem resposta em ${ms} ms`)
		this.name = 'TempoEsgotado'
	}
}

/**
 * A promessa, ou `TempoEsgotado` se ela não terminar a tempo. Para chamada externa sem timeout
 * próprio (`fetch`) feita dentro de uma requisição que alguém está esperando.
 */
export function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
	let relogio: ReturnType<typeof setTimeout> | undefined
	const esgotou = new Promise<never>((_, rejeitar) => {
		relogio = setTimeout(() => rejeitar(new TempoEsgotado(ms)), ms)
	})
	return Promise.race([promessa, esgotou]).finally(() => clearTimeout(relogio))
}
```

Em `despacho.ts`, apague a função `comLimite` local (linhas 14-21) e adicione `import { comLimite } from '@shared/utils/comLimite'`. A mensagem do erro muda de `envio sem resposta em N ms` para `sem resposta em N ms`. Rode `grep -rn "envio sem resposta" packages/api/src` e ajuste o teste que citar o texto antigo, se houver.

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/shared/utils/comLimite.test.ts src/shared/notificacao/despacho.test.ts --timeout 30000`
Expected: PASS.

- [ ] **Step 5: commit**

```bash
git add packages/api/src/shared/utils/comLimite.ts packages/api/src/shared/utils/comLimite.test.ts packages/api/src/shared/notificacao/despacho.ts
git commit -m "refactor(api): share the time limit helper used by the email dispatch"
```

---

### Task 2: A porta do bureau em `shared/credito/`

**Files:**
- Create: `packages/api/src/shared/credito/CreditoErrors.ts`
- Create: `packages/api/src/shared/credito/ConsultaCreditoProvider.ts`
- Create: `packages/api/src/shared/credito/MockConsultaCreditoProvider.ts`
- Create: `packages/api/src/shared/credito/ConsultaCreditoNaoConfigurada.ts`
- Create: `packages/api/src/shared/credito/SerasaConsultaCreditoProvider.ts`
- Create: `packages/api/src/shared/credito/index.ts`
- Create: `packages/api/src/shared/credito/ConsultaCreditoProvider.test.ts`
- Create: `packages/api/src/shared/credito/SerasaConsultaCreditoProvider.integration.test.ts`
- Modify: `packages/api/src/shared/registry.ts`

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/shared/credito/ConsultaCreditoProvider.test.ts
import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { TempoEsgotado } from '@shared/utils/comLimite'
import { ConsultaCreditoNaoConfigurada } from './ConsultaCreditoNaoConfigurada'
import { ehFalhaDoBureau } from './ConsultaCreditoProvider'
import { MockConsultaCreditoProvider } from './MockConsultaCreditoProvider'
import { SerasaConsultaCreditoProvider } from './SerasaConsultaCreditoProvider'

const CPF = '52998224725'
const codigo = (erro: unknown) => (erro as BaseError).code

describe('MockConsultaCreditoProvider', () => {
	it('libera por padrão e registra quem consultou', async () => {
		const provider = new MockConsultaCreditoProvider()
		expect(await provider.consultar(CPF)).toBe('LIBERADO')
		expect(provider.consultados).toEqual([CPF])
	})

	it('bloqueia, falha ou não responde conforme o cenário', async () => {
		const provider = new MockConsultaCreditoProvider()
		provider.cenario = 'BLOQUEIA'
		expect(await provider.consultar(CPF)).toBe('BLOQUEADO')

		provider.cenario = 'FALHA'
		expect(codigo(await provider.consultar(CPF).catch(e => e))).toBe('BUREAU_INDISPONIVEL')

		provider.cenario = 'SEM_RESPOSTA'
		const corrida = await Promise.race([provider.consultar(CPF), Bun.sleep(20).then(() => 'esperou')])
		expect(corrida).toBe('esperou')
	})

	it('lê o cenário do ambiente e recusa um valor desconhecido', () => {
		const antes = process.env.CONSULTA_CREDITO_CENARIO
		try {
			process.env.CONSULTA_CREDITO_CENARIO = 'BLOQUEIA'
			expect(new MockConsultaCreditoProvider().cenario).toBe('BLOQUEIA')
			process.env.CONSULTA_CREDITO_CENARIO = 'TALVEZ'
			expect(() => new MockConsultaCreditoProvider()).toThrow('CONSULTA_CREDITO_CENARIO')
		} finally {
			if (antes === undefined) delete process.env.CONSULTA_CREDITO_CENARIO
			else process.env.CONSULTA_CREDITO_CENARIO = antes
		}
	})
})

describe('ConsultaCreditoNaoConfigurada', () => {
	it('falha toda consulta, e a falha é de bureau (retentável), não de programação', async () => {
		const erro = await new ConsultaCreditoNaoConfigurada().consultar(CPF).catch(e => e)
		expect(codigo(erro)).toBe('BUREAU_NAO_CONFIGURADO')
		expect(ehFalhaDoBureau(erro)).toBe(true)
	})
})

describe('SerasaConsultaCreditoProvider', () => {
	it('exige a credencial em vez de consultar sem ela', () => {
		const antes = { ...process.env }
		delete process.env.SERASA_API_URL
		delete process.env.SERASA_CLIENT_ID
		delete process.env.SERASA_CLIENT_SECRET
		try {
			expect(() => new SerasaConsultaCreditoProvider()).toThrow('SERASA_API_URL')
		} finally {
			Object.assign(process.env, antes)
		}
	})
})

describe('ehFalhaDoBureau', () => {
	it('aceita os códigos do bureau e o tempo esgotado, e recusa o resto', () => {
		expect(ehFalhaDoBureau(new TempoEsgotado(10))).toBe(true)
		expect(ehFalhaDoBureau(new TypeError('x is undefined'))).toBe(false)
		expect(ehFalhaDoBureau(new Error('qualquer'))).toBe(false)
	})
})
```

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/shared/credito`
Expected: FAIL, módulos inexistentes.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/shared/credito/CreditoErrors.ts
/**
 * As falhas do bureau: todas viram consulta `FALHOU` e voltam na reconsulta. Erro que não está
 * aqui é de programação, e sobe.
 */
export const FALHAS_DO_BUREAU = [
	'BUREAU_INDISPONIVEL',
	'BUREAU_NAO_CONFIGURADO',
	'CONTRATO_DO_SERASA_PENDENTE',
] as const

export type CreditoErrors = (typeof FALHAS_DO_BUREAU)[number]
```

```ts
// packages/api/src/shared/credito/ConsultaCreditoProvider.ts
import { BaseError } from '@shared/types/BaseError'
import { TempoEsgotado } from '@shared/utils/comLimite'
import { FALHAS_DO_BUREAU } from './CreditoErrors'

/** O que o bureau responde. `FALHOU` não é resposta do bureau: é a falta dela. */
export type VeredictoDoBureau = 'LIBERADO' | 'BLOQUEADO'

/**
 * A porta da consulta de crédito (spec `2026-09-22-consulta-de-credito-design.md`).
 *
 * Só consulta. Reuso, gravação e o que fazer com o resultado são do `ConsultarCredito`. Falha de
 * bureau **lança** aqui (um `BaseError` de `FALHAS_DO_BUREAU`), e o usecase a transforma em
 * linha `FALHOU`.
 */
export abstract class ConsultaCreditoProvider {
	abstract consultar(cpf: string): Promise<VeredictoDoBureau>
}

/** Falha que vira `FALHOU` e volta na reconsulta. O resto é defeito e deve subir. */
export function ehFalhaDoBureau(erro: unknown): boolean {
	if (erro instanceof TempoEsgotado) return true
	return erro instanceof BaseError && (FALHAS_DO_BUREAU as readonly string[]).includes(erro.code)
}
```

Antes de escrever, confira em `src/shared/types/BaseError.ts` que o código fica em `.code` e que `BaseError` é classe (`instanceof`). Se o campo tiver outro nome, ajuste `ehFalhaDoBureau` e o `codigo()` do teste.

```ts
// packages/api/src/shared/credito/MockConsultaCreditoProvider.ts
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

const CENARIOS = ['LIBERA', 'BLOQUEIA', 'FALHA', 'SEM_RESPOSTA'] as const
export type CenarioDoMock = (typeof CENARIOS)[number]

function lerCenario(valor: string | undefined): CenarioDoMock {
	if (valor === undefined || valor === '') return 'LIBERA'
	if ((CENARIOS as readonly string[]).includes(valor)) return valor as CenarioDoMock
	throw new Error(`CONSULTA_CREDITO_CENARIO desconhecido: ${valor} (use ${CENARIOS.join(', ')})`)
}

/**
 * O bureau de mentira. O cenário vem de `CONSULTA_CREDITO_CENARIO` (padrão `LIBERA`), para
 * exercitar o app e o Hub à mão, e os testes o trocam direto no campo.
 *
 * `SEM_RESPOSTA` nunca resolve: é o que prova o teto de tempo do `ConsultarCredito`.
 */
@injectable()
export class MockConsultaCreditoProvider extends ConsultaCreditoProvider {
	cenario: CenarioDoMock = lerCenario(process.env.CONSULTA_CREDITO_CENARIO)
	readonly consultados: string[] = []

	async consultar(cpf: string): Promise<VeredictoDoBureau> {
		this.consultados.push(cpf)
		switch (this.cenario) {
			case 'LIBERA':
				return 'LIBERADO'
			case 'BLOQUEIA':
				return 'BLOQUEADO'
			case 'FALHA':
				throw new BaseError<CreditoErrors>('BUREAU_INDISPONIVEL', { cenario: 'FALHA' })
			case 'SEM_RESPOSTA':
				return new Promise<never>(() => {})
		}
	}
}
```

```ts
// packages/api/src/shared/credito/ConsultaCreditoNaoConfigurada.ts
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

/**
 * O que produção recebe enquanto o contrato do Serasa não existe. Mesmo raciocínio do
 * `PushNaoConfigurado`: o mock aqui liberaria todo mundo sem consultar ninguém, e a triagem
 * inteira viraria teatro. Falhar deixa a consulta `FALHOU`, retentável quando a credencial chegar.
 */
@injectable()
export class ConsultaCreditoNaoConfigurada extends ConsultaCreditoProvider {
	async consultar(): Promise<VeredictoDoBureau> {
		throw new BaseError<CreditoErrors>('BUREAU_NAO_CONFIGURADO')
	}
}
```

```ts
// packages/api/src/shared/credito/SerasaConsultaCreditoProvider.ts
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ConsultaCreditoProvider, type VeredictoDoBureau } from './ConsultaCreditoProvider'
import type { CreditoErrors } from './CreditoErrors'

/**
 * O lugar do contrato do Serasa — que ainda não existe.
 *
 * A spec de 02/09 marca o fornecedor como "contratado", e em 23/09 nenhuma fonte confirmou produto,
 * endpoint, credencial ou o que conta como bloqueio. Escrever a chamada HTTP agora seria inventar
 * um contrato. Esta classe fixa o que já é certo — a credencial vem do ambiente e falta dela quebra
 * na construção, como no `ResendEmailProvider` — e recusa consultar até o contrato chegar.
 *
 * Quando chegar: `consultar` faz a chamada com `fetch`, traduz a resposta para `VeredictoDoBureau`,
 * e todo erro de rede ou HTTP vira `BUREAU_INDISPONIVEL` (o `ConsultarCredito` já põe o teto de
 * tempo). Depois o `SHARED_REGISTRY.real` troca `ConsultaCreditoNaoConfigurada` por esta classe
 * quando `SERASA_CLIENT_ID` existir, como o push faz com `FCM_SERVICE_ACCOUNT`.
 */
@injectable()
export class SerasaConsultaCreditoProvider extends ConsultaCreditoProvider {
	/** Só a presença do segredo é conferida agora; guardá-lo sem uso seria erro do `noUnusedLocals`. */
	private readonly url: string

	constructor() {
		super()
		const url = process.env.SERASA_API_URL
		if (!url || !process.env.SERASA_CLIENT_ID || !process.env.SERASA_CLIENT_SECRET) {
			throw new Error('Defina SERASA_API_URL, SERASA_CLIENT_ID e SERASA_CLIENT_SECRET para consultar o Serasa')
		}
		this.url = url
	}

	async consultar(_cpf: string): Promise<VeredictoDoBureau> {
		throw new BaseError<CreditoErrors>('CONTRATO_DO_SERASA_PENDENTE', { url: this.url })
	}
}
```

```ts
// packages/api/src/shared/credito/index.ts
export * from './ConsultaCreditoNaoConfigurada'
export * from './ConsultaCreditoProvider'
export * from './CreditoErrors'
export * from './MockConsultaCreditoProvider'
export * from './SerasaConsultaCreditoProvider'
```

```ts
// packages/api/src/shared/credito/SerasaConsultaCreditoProvider.integration.test.ts
import { describe, expect, it } from 'bun:test'
import { SerasaConsultaCreditoProvider } from './SerasaConsultaCreditoProvider'

/**
 * Contra o Serasa de verdade, como o `EmailProvider` tem para o Resend. Pulado enquanto a
 * credencial não existe (23/09: contrato não confirmado). O CPF de teste é o que o sandbox do
 * produto contratado indicar.
 */
describe.skipIf(!process.env.SERASA_CLIENT_ID)('SerasaConsultaCreditoProvider (integração)', () => {
	it('responde um veredito para o CPF de sandbox', async () => {
		const cpf = process.env.SERASA_CPF_DE_SANDBOX ?? ''
		expect(['LIBERADO', 'BLOQUEADO']).toContain(await new SerasaConsultaCreditoProvider().consultar(cpf))
	})
})
```

Em `src/shared/registry.ts`, importe `{ ConsultaCreditoNaoConfigurada, ConsultaCreditoProvider, MockConsultaCreditoProvider } from './credito'` e acrescente:

- em `mock` e `integration`: `{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider },`
- em `real`: `{ token: ConsultaCreditoProvider, instance: ConsultaCreditoNaoConfigurada },`

E um parágrafo no JSDoc do registry: "A consulta de crédito vai de mock em `integration` para a bateria não depender de bureau. O Serasa de verdade tem teste próprio, pulado sem credencial. Em `real` é `ConsultaCreditoNaoConfigurada` até o contrato existir: ver `SerasaConsultaCreditoProvider`."

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/shared/credito`
Expected: PASS, com o teste de integração listado como skip.

- [ ] **Step 5: commit**

```bash
git add packages/api/src/shared/credito packages/api/src/shared/registry.ts
git commit -m "feat(api): add the credit bureau port with a mock and a not-configured production default"
```

---

### Task 3: A entidade `ConsultaSerasa`

**Files:**
- Create: `packages/api/src/credito/enums/ResultadoConsulta.ts`, `packages/api/src/credito/enums/index.ts`
- Create: `packages/api/src/credito/regras.ts`
- Create: `packages/api/src/credito/errors/index.ts`
- Create: `packages/api/src/credito/entities/ConsultaSerasa.ts`, `packages/api/src/credito/entities/index.ts`
- Test: `packages/api/src/credito/entities/ConsultaSerasa.test.ts`
- Modify: `packages/api/tsconfig.json`: não precisa, o alias `@*` já cobre `@credito/*`

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/credito/entities/ConsultaSerasa.test.ts
import { describe, expect, it } from 'bun:test'
import { ResultadoConsulta } from '@credito/enums'
import type { BaseError } from '@shared/types/BaseError'
import { ConsultaSerasa } from './ConsultaSerasa'

const CPF = '52998224725'
const EM = new Date('2026-09-23T12:00:00Z')
const DIA = 24 * 60 * 60 * 1000

const registrar = (resultado: ResultadoConsulta, extra: Partial<Parameters<typeof ConsultaSerasa.registrar>[0]> = {}) =>
	ConsultaSerasa.registrar({ cpf: CPF, resultado, em: EM, janelaDias: 30, autorId: null, consentimento: null, erro: null, ...extra })

describe('ConsultaSerasa', () => {
	it('resposta do bureau vale pela janela', () => {
		const consulta = registrar(ResultadoConsulta.LIBERADO)
		expect(consulta.validaAte).toEqual(new Date(EM.getTime() + 30 * DIA))
		expect(consulta.valeEm(new Date(EM.getTime() + 29 * DIA))).toBe(true)
		expect(consulta.valeEm(new Date(EM.getTime() + 30 * DIA))).toBe(false)
		expect(consulta.tentativas).toBe(1)
	})

	it('FALHOU nunca vale: senão uma falha travaria o CPF pela janela inteira', () => {
		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		expect(consulta.valeEm(EM)).toBe(false)
		expect(consulta.erro).toBe('BUREAU_INDISPONIVEL')
	})

	it('nova tentativa sobre FALHOU conta e, respondida, passa a valer', () => {
		const consulta = registrar(ResultadoConsulta.FALHOU, { erro: 'BUREAU_INDISPONIVEL' })
		const depois = new Date(EM.getTime() + 3_600_000)

		consulta.registrarTentativa({ resultado: ResultadoConsulta.FALHOU, em: depois, janelaDias: 30, erro: 'SEM_RESPOSTA' })
		expect(consulta.tentativas).toBe(2)
		expect(consulta.consultadaEm).toEqual(depois)
		expect(consulta.erro).toBe('SEM_RESPOSTA')

		consulta.registrarTentativa({ resultado: ResultadoConsulta.BLOQUEADO, em: depois, janelaDias: 30, erro: null })
		expect(consulta.tentativas).toBe(3)
		expect(consulta.resultado).toBe(ResultadoConsulta.BLOQUEADO)
		expect(consulta.erro).toBeNull()
		expect(consulta.valeEm(depois)).toBe(true)
	})

	it('consulta respondida não aceita nova tentativa', () => {
		const consulta = registrar(ResultadoConsulta.LIBERADO)
		let erro: unknown
		try {
			consulta.registrarTentativa({ resultado: ResultadoConsulta.BLOQUEADO, em: EM, janelaDias: 30, erro: null })
		} catch (e) {
			erro = e
		}
		expect((erro as BaseError).code).toBe('CONSULTA_JA_RESPONDIDA')
	})

	it('guarda o autor e o consentimento do Hub', () => {
		const autorId = crypto.randomUUID()
		const consulta = registrar(ResultadoConsulta.LIBERADO, { autorId, consentimento: true })
		expect(consulta.autorId).toBe(autorId)
		expect(consulta.consentimento).toBe(true)
	})

	it('CPF inválido não vira consulta', () => {
		expect(() => registrar(ResultadoConsulta.LIBERADO, { cpf: '11111111111' })).toThrow()
	})
})
```

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/credito/entities`
Expected: FAIL, módulos inexistentes.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/credito/enums/ResultadoConsulta.ts
export enum ResultadoConsulta {
	LIBERADO = 'LIBERADO',
	BLOQUEADO = 'BLOQUEADO',
	/** O bureau não respondeu. Não é veredito: a rotina reconsulta. */
	FALHOU = 'FALHOU',
}
```

```ts
// packages/api/src/credito/enums/index.ts
export * from './ResultadoConsulta'
```

```ts
// packages/api/src/credito/regras.ts
/**
 * As regras da consulta. Constantes até a G05 (`regra_operacional`) entrar na `main`; aí viram
 * colunas editáveis, no padrão dela: uma coluna por regra, e só entra o que algum código lê.
 * A janela de reuso é regra própria, não o prazo de acesso ao documento.
 */

/** O bureau cobra por consulta, e recadastro do mesmo CPF é comum. */
export const JANELA_DE_REUSO_DIAS = 30

/** Quantas vezes a rotina tenta um CPF sem resposta antes de desistir. */
export const TETO_DE_TENTATIVAS = 5

/** O intervalo mínimo entre duas tentativas do mesmo CPF. */
export const INTERVALO_ENTRE_TENTATIVAS_MS = 60 * 60_000

/** Quanto a requisição espera o bureau antes de gravar `FALHOU`. */
export const LIMITE_DA_CONSULTA_MS = 8_000
```

```ts
// packages/api/src/credito/errors/index.ts
/** `CONSULTA_JA_RESPONDIDA`: nova tentativa sobre uma consulta que o bureau já respondeu. */
export type DomainErrors = 'CONSULTA_JA_RESPONDIDA'
```

```ts
// packages/api/src/credito/entities/ConsultaSerasa.ts
import { ResultadoConsulta } from '@credito/enums'
import type { DomainErrors } from '@credito/errors'
import { AggregateRoot } from '@shared/entities'
import { CPF, Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

const DIA_MS = 24 * 60 * 60 * 1000

export interface ConsultaSerasaProps {
	id: string
	cpf: string
	resultado: ResultadoConsulta
	consultadaEm: Date
	validaAte: Date
	autorId: string | null
	consentimento: boolean | null
	tentativas: number
	erro: string | null
}

interface Resposta {
	resultado: ResultadoConsulta
	em: Date
	janelaDias: number
	/** Código da falha (`BUREAU_INDISPONIVEL`, `SEM_RESPOSTA`), nunca mensagem crua. */
	erro: string | null
}

/**
 * Uma consulta de crédito de um CPF.
 *
 * `valida_ate` é o fim da janela de reuso. Para `FALHOU` ela é o próprio instante da consulta, e
 * `valeEm` recusa `FALHOU` de qualquer jeito: uma falha reusada travaria o CPF por 30 dias.
 *
 * `autor_id` é quem cadastrou no Hub (nulo no app, onde o autor é a própria pessoa).
 * `consentimento` registra que o corretor confirmou ter a autorização de quem estava na frente
 * dele: `true` no Hub, nulo no app, onde o aceite mora nos termos.
 */
export class ConsultaSerasa extends AggregateRoot {
	private constructor(
		id: Id,
		readonly cpf: CPF,
		private resultadoAtual: ResultadoConsulta,
		private quando: Date,
		private ate: Date,
		readonly autorId: string | null,
		readonly consentimento: boolean | null,
		private vezes: number,
		private falha: string | null,
	) {
		super(id)
	}

	static registrar(input: Resposta & { cpf: string; autorId: string | null; consentimento: boolean | null }): ConsultaSerasa {
		return new ConsultaSerasa(
			new Id(),
			new CPF(input.cpf),
			input.resultado,
			input.em,
			ConsultaSerasa.fimDaJanela(input),
			input.autorId,
			input.consentimento,
			1,
			input.erro,
		)
	}

	static restore(props: ConsultaSerasaProps): ConsultaSerasa {
		return new ConsultaSerasa(
			new Id(props.id),
			new CPF(props.cpf),
			props.resultado,
			props.consultadaEm,
			props.validaAte,
			props.autorId,
			props.consentimento,
			props.tentativas,
			props.erro,
		)
	}

	get resultado(): ResultadoConsulta {
		return this.resultadoAtual
	}

	get consultadaEm(): Date {
		return this.quando
	}

	get validaAte(): Date {
		return this.ate
	}

	get tentativas(): number {
		return this.vezes
	}

	get erro(): string | null {
		return this.falha
	}

	valeEm(instante: Date): boolean {
		return this.resultadoAtual !== ResultadoConsulta.FALHOU && this.ate.getTime() > instante.getTime()
	}

	/**
	 * Mais uma ida ao bureau para o CPF que ficou sem resposta. Só sobre `FALHOU`: uma consulta
	 * respondida não é reescrita, e o que muda depois dela é consulta nova, fora da janela.
	 */
	registrarTentativa(resposta: Resposta): void {
		if (this.resultadoAtual !== ResultadoConsulta.FALHOU) {
			throw new BaseError<DomainErrors>('CONSULTA_JA_RESPONDIDA')
		}
		this.vezes += 1
		this.resultadoAtual = resposta.resultado
		this.quando = resposta.em
		this.ate = ConsultaSerasa.fimDaJanela(resposta)
		this.falha = resposta.erro
	}

	private static fimDaJanela({ resultado, em, janelaDias }: Resposta): Date {
		if (resultado === ResultadoConsulta.FALHOU) return em
		return new Date(em.getTime() + janelaDias * DIA_MS)
	}
}
```

```ts
// packages/api/src/credito/entities/index.ts
export * from './ConsultaSerasa'
```

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/credito/entities`
Expected: PASS (6 testes).

- [ ] **Step 5: commit**

```bash
git add packages/api/src/credito
git commit -m "feat(api): model a credit check with its reuse window and retries"
```

---

### Task 4: Tabela `consulta_serasa` e o tipo de aviso

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/credito.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts` (`export * from './credito'`)
- Modify: `packages/api/src/shared/db/drizzle/schema/notificacao.ts` (valor novo no `tipoNotificacao`)
- Modify: `packages/api/tests/support/semear.ts` (`'consulta_serasa'` em `TABELAS`, logo antes de `'cliente'`)
- Create: `packages/api/src/shared/db/drizzle/schema/credito.constraints.test.ts`
- Generated: `packages/api/src/shared/db/drizzle/migrations/00xx_*.sql` + `meta/`

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/shared/db/drizzle/schema/credito.constraints.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { truncar } from '@test/support'
import { consultaSerasa } from './credito'

const linha = (extra: Partial<typeof consultaSerasa.$inferInsert> = {}) => ({
	id: crypto.randomUUID(),
	cpf: '52998224725',
	resultado: 'LIBERADO',
	consultadaEm: new Date(),
	validaAte: new Date(),
	tentativas: 1,
	...extra,
})

describe('consulta_serasa', () => {
	beforeEach(() => truncar(['consulta_serasa']))
	afterAll(() => truncar(['consulta_serasa']))

	it('aceita os três resultados', async () => {
		for (const resultado of ['LIBERADO', 'BLOQUEADO', 'FALHOU']) {
			await db.insert(consultaSerasa).values(linha({ resultado }))
		}
		expect(await db.select().from(consultaSerasa)).toHaveLength(3)
	})

	it('recusa resultado fora da lista e tentativas abaixo de 1', async () => {
		expect(db.insert(consultaSerasa).values(linha({ resultado: 'TALVEZ' }))).rejects.toThrow()
		expect(db.insert(consultaSerasa).values(linha({ tentativas: 0 }))).rejects.toThrow()
	})

	it('recusa CPF que não tem 11 dígitos', async () => {
		expect(db.insert(consultaSerasa).values(linha({ cpf: '529.982.247-25' }))).rejects.toThrow()
	})
})
```

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/shared/db/drizzle/schema/credito.constraints.test.ts`
Expected: FAIL, `Cannot find module './credito'`.

- [ ] **Step 3: implementar o schema**

```ts
// packages/api/src/shared/db/drizzle/schema/credito.ts
import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * Cada consulta de crédito (spec `2026-09-22-consulta-de-credito-design.md`).
 *
 * Sem `cliente_id` de propósito: a consulta é de um CPF, e nasce antes do cliente no cadastro do
 * Hub, para a chamada de rede ficar fora da transação do cadastro. Quem precisa do cliente o acha
 * pelo CPF, que é único em `cliente`.
 *
 * O índice `(cpf, valida_ate)` é a busca da janela de reuso. `FALHOU` é a fila da reconsulta, e
 * existe no máximo uma por CPF — quem consulta de novo atualiza a pendente (`ConsultarCredito`).
 *
 * Retenção: fica enquanto a jornada viver. Na eliminação do titular o CPF é anonimizado, e o
 * pedido de acesso inclui estas linhas (módulo `titular/`).
 */
export const consultaSerasa = pgTable(
	'consulta_serasa',
	{
		id: uuid('id').primaryKey(),
		cpf: varchar('cpf', { length: 11 }).notNull(),
		resultado: varchar('resultado', { length: 16 }).notNull(),
		consultadaEm: timestamp('consultada_em', { withTimezone: true }).notNull(),
		validaAte: timestamp('valida_ate', { withTimezone: true }).notNull(),
		autorId: uuid('autor_id').references(() => usuario.id),
		consentimento: boolean('consentimento'),
		tentativas: integer('tentativas').notNull().default(1),
		erro: text('erro'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		index('consulta_serasa_cpf_valida_ate_idx').on(table.cpf, table.validaAte),
		check('consulta_serasa_resultado', sql`${table.resultado} in ('LIBERADO', 'BLOQUEADO', 'FALHOU')`),
		check('consulta_serasa_tentativas_positivas', sql`${table.tentativas} >= 1`),
		check('consulta_serasa_cpf_so_digitos', sql`${table.cpf} ~ '^[0-9]{11}$'`),
	],
).enableRLS()
```

Em `notificacao.ts`, acrescente `'CONSULTA_DE_CREDITO',` no fim da lista do `tipoNotificacao` e troque o comentário para "Os alertas da tela `G04`. Cinco nascem de ações; dois, das rotinas da parte 3; `CONSULTA_DE_CREDITO`, do resultado da consulta de crédito."

- [ ] **Step 4: gerar a migration e aplicar no schema de teste**

```bash
cd packages/api
bun x drizzle-kit generate --config=drizzle.config.ts --name consulta_serasa
```

Esperado: um `00xx_consulta_serasa.sql` com `ALTER TYPE "public"."tipo_notificacao" ADD VALUE 'CONSULTA_DE_CREDITO';`, `CREATE TABLE "consulta_serasa"`, os três CHECK, o índice e o `ENABLE ROW LEVEL SECURITY`. Leia o SQL antes de seguir. Se aparecer `DROP` ou `ALTER` de tabela que esta task não tocou, o snapshot está fora de sincronia: pare e investigue, não edite à mão.

Depois, o Step 1 da Task 0 (migrar o schema `dw_aprova_credito`).

- [ ] **Step 5: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/shared/db/drizzle/schema/credito.constraints.test.ts src/shared/db/drizzle/schema/notificacao.constraints.test.ts`
Expected: PASS.

- [ ] **Step 6: commit**

```bash
git add packages/api/src/shared/db/drizzle packages/api/tests/support/semear.ts
git commit -m "feat(api): add the consulta_serasa table and the credit check notification type"
```

---

### Task 5: `ConsultaSerasaRepository`

**Files:**
- Create: `packages/api/src/credito/repositories/ConsultaSerasaRepository.ts`
- Create: `packages/api/src/credito/repositories/MockConsultaSerasaRepository.ts`
- Create: `packages/api/src/credito/repositories/DrizzleConsultaSerasaRepository.ts`
- Create: `packages/api/src/credito/repositories/index.ts`
- Test: `packages/api/src/credito/repositories/ConsultaSerasaRepository.test.ts`

- [ ] **Step 1: teste que falha (roda contra os dois, como `JornadaRepository.test.ts`)**

```ts
// packages/api/src/credito/repositories/ConsultaSerasaRepository.test.ts
import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { db } from '@shared/db/drizzle'
import { truncar } from '@test/support'
import type { ConsultaSerasaRepository } from './ConsultaSerasaRepository'
import { DrizzleConsultaSerasaRepository } from './DrizzleConsultaSerasaRepository'
import { MockConsultaSerasaRepository } from './MockConsultaSerasaRepository'

const CPF = '52998224725'
const OUTRO_CPF = '11144477735'
const AGORA = new Date('2026-09-23T12:00:00Z')
const HORA = 3_600_000

const consulta = (resultado: ResultadoConsulta, em: Date, cpf = CPF) =>
	ConsultaSerasa.registrar({ cpf, resultado, em, janelaDias: 30, autorId: null, consentimento: null, erro: null })

for (const [nome, criar] of [
	['Mock', () => new MockConsultaSerasaRepository()],
	['Drizzle', () => new DrizzleConsultaSerasaRepository()],
] as const) {
	describe(`${nome}ConsultaSerasaRepository`, () => {
		let repo: ConsultaSerasaRepository

		beforeEach(async () => {
			await truncar(['consulta_serasa'])
			repo = criar()
		})
		afterAll(() => truncar(['consulta_serasa']))

		it('findValida devolve a respondida dentro da janela, e ignora FALHOU e outro CPF', async () => {
			await repo.save(consulta(ResultadoConsulta.FALHOU, AGORA))
			await repo.save(consulta(ResultadoConsulta.LIBERADO, AGORA, OUTRO_CPF))
			expect(await repo.findValida(CPF, AGORA)).toBeNull()

			const valida = consulta(ResultadoConsulta.BLOQUEADO, new Date(AGORA.getTime() - HORA))
			await repo.save(valida)
			expect((await repo.findValida(CPF, AGORA))?.id.value).toBe(valida.id.value)
		})

		it('findValida recusa a vencida', async () => {
			await repo.save(consulta(ResultadoConsulta.LIBERADO, new Date(AGORA.getTime() - 31 * 24 * HORA)))
			expect(await repo.findValida(CPF, AGORA)).toBeNull()
		})

		it('findPendente acha a FALHOU do CPF, e save regrava a mesma linha', async () => {
			const pendente = consulta(ResultadoConsulta.FALHOU, AGORA)
			await repo.save(pendente)

			await db.transaction(async tx => {
				const lida = await repo.findPendente(CPF, tx)
				expect(lida?.id.value).toBe(pendente.id.value)
				lida!.registrarTentativa({ resultado: ResultadoConsulta.LIBERADO, em: AGORA, janelaDias: 30, erro: null })
				await repo.save(lida!, tx)
			})

			expect(await repo.findPendente(CPF)).toBeNull()
			expect((await repo.findValida(CPF, AGORA))?.tentativas).toBe(2)
		})

		it('pendentesVencidas respeita teto e intervalo, mais antigas primeiro', async () => {
			const antiga = consulta(ResultadoConsulta.FALHOU, new Date(AGORA.getTime() - 3 * HORA))
			const recente = consulta(ResultadoConsulta.FALHOU, new Date(AGORA.getTime() - 10 * 60_000), OUTRO_CPF)
			await repo.save(antiga)
			await repo.save(recente)
			const esgotada = ConsultaSerasa.restore({
				id: crypto.randomUUID(),
				cpf: '39053344705',
				resultado: ResultadoConsulta.FALHOU,
				consultadaEm: new Date(AGORA.getTime() - 5 * HORA),
				validaAte: new Date(AGORA.getTime() - 5 * HORA),
				autorId: null,
				consentimento: null,
				tentativas: 5,
				erro: 'BUREAU_INDISPONIVEL',
			})
			await repo.save(esgotada)

			const vencidas = await repo.pendentesVencidas(AGORA, { teto: 5, intervaloMs: HORA, limite: 10 })
			expect(vencidas.map(c => c.id.value)).toEqual([antiga.id.value])
		})
	})
}
```

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/credito/repositories --timeout 30000`
Expected: FAIL, módulos inexistentes.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/credito/repositories/ConsultaSerasaRepository.ts
import type { ConsultaSerasa } from '@credito/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ConsultaSerasaRepository {
	/** A consulta respondida do CPF ainda dentro da janela, a mais nova. `FALHOU` nunca volta. */
	abstract findValida(cpf: string, agora: Date, tx?: Transaction): Promise<ConsultaSerasa | null>
	/**
	 * A `FALHOU` do CPF, se houver. No Drizzle trava a linha (`FOR UPDATE`): quem a lê vai gravar
	 * uma tentativa, e duas tentativas simultâneas não podem contar uma vez só.
	 */
	abstract findPendente(cpf: string, tx?: Transaction): Promise<ConsultaSerasa | null>
	/** As `FALHOU` abaixo do teto cuja última tentativa já passou do intervalo, mais antigas primeiro. */
	abstract pendentesVencidas(
		agora: Date,
		criterio: { teto: number; intervaloMs: number; limite: number },
		tx?: Transaction,
	): Promise<ConsultaSerasa[]>
	abstract save(consulta: ConsultaSerasa, tx?: Transaction): Promise<void>
}
```

```ts
// packages/api/src/credito/repositories/MockConsultaSerasaRepository.ts
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { injectable } from 'tsyringe-neo'
import { ConsultaSerasaRepository } from './ConsultaSerasaRepository'

/** Copia na escrita e na leitura, como o `MockJornadaRepository`, para não afirmar persistência sem `save`. */
const copiar = (c: ConsultaSerasa): ConsultaSerasa =>
	ConsultaSerasa.restore({
		id: c.id.value,
		cpf: c.cpf.value,
		resultado: c.resultado,
		consultadaEm: c.consultadaEm,
		validaAte: c.validaAte,
		autorId: c.autorId,
		consentimento: c.consentimento,
		tentativas: c.tentativas,
		erro: c.erro,
	})

@injectable()
export class MockConsultaSerasaRepository extends ConsultaSerasaRepository {
	private readonly registros = new Map<string, ConsultaSerasa>()

	async findValida(cpf: string, agora: Date): Promise<ConsultaSerasa | null> {
		const validas = [...this.registros.values()]
			.filter(c => c.cpf.value === cpf && c.valeEm(agora))
			.sort((a, b) => b.validaAte.getTime() - a.validaAte.getTime())
		return validas[0] ? copiar(validas[0]) : null
	}

	async findPendente(cpf: string): Promise<ConsultaSerasa | null> {
		for (const c of this.registros.values()) {
			if (c.cpf.value === cpf && c.resultado === ResultadoConsulta.FALHOU) return copiar(c)
		}
		return null
	}

	async pendentesVencidas(
		agora: Date,
		{ teto, intervaloMs, limite }: { teto: number; intervaloMs: number; limite: number },
	): Promise<ConsultaSerasa[]> {
		return [...this.registros.values()]
			.filter(
				c =>
					c.resultado === ResultadoConsulta.FALHOU &&
					c.tentativas < teto &&
					c.consultadaEm.getTime() <= agora.getTime() - intervaloMs,
			)
			.sort((a, b) => a.consultadaEm.getTime() - b.consultadaEm.getTime())
			.slice(0, limite)
			.map(copiar)
	}

	async save(consulta: ConsultaSerasa): Promise<void> {
		this.registros.set(consulta.id.value, copiar(consulta))
	}
}
```

```ts
// packages/api/src/credito/repositories/DrizzleConsultaSerasaRepository.ts
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { db } from '@shared/db/drizzle'
import { consultaSerasa } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, desc, eq, gt, lt, lte, ne } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ConsultaSerasaRepository } from './ConsultaSerasaRepository'

type Row = typeof consultaSerasa.$inferSelect

const toEntity = (row: Row): ConsultaSerasa =>
	ConsultaSerasa.restore({
		id: row.id,
		cpf: row.cpf,
		resultado: row.resultado as ResultadoConsulta,
		consultadaEm: row.consultadaEm,
		validaAte: row.validaAte,
		autorId: row.autorId,
		consentimento: row.consentimento,
		tentativas: row.tentativas,
		erro: row.erro,
	})

@injectable()
export class DrizzleConsultaSerasaRepository extends ConsultaSerasaRepository {
	async findValida(cpf: string, agora: Date, tx?: Transaction): Promise<ConsultaSerasa | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(consultaSerasa)
			.where(
				and(
					eq(consultaSerasa.cpf, cpf),
					ne(consultaSerasa.resultado, ResultadoConsulta.FALHOU),
					gt(consultaSerasa.validaAte, agora),
				),
			)
			.orderBy(desc(consultaSerasa.validaAte))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findPendente(cpf: string, tx?: Transaction): Promise<ConsultaSerasa | null> {
		const consulta = (tx ?? db)
			.select()
			.from(consultaSerasa)
			.where(and(eq(consultaSerasa.cpf, cpf), eq(consultaSerasa.resultado, ResultadoConsulta.FALHOU)))
			.orderBy(asc(consultaSerasa.consultadaEm))
			.limit(1)
		const [row] = tx ? await consulta.for('update') : await consulta
		return row ? toEntity(row) : null
	}

	async pendentesVencidas(
		agora: Date,
		{ teto, intervaloMs, limite }: { teto: number; intervaloMs: number; limite: number },
		tx?: Transaction,
	): Promise<ConsultaSerasa[]> {
		const rows = await (tx ?? db)
			.select()
			.from(consultaSerasa)
			.where(
				and(
					eq(consultaSerasa.resultado, ResultadoConsulta.FALHOU),
					lt(consultaSerasa.tentativas, teto),
					lte(consultaSerasa.consultadaEm, new Date(agora.getTime() - intervaloMs)),
				),
			)
			.orderBy(asc(consultaSerasa.consultadaEm))
			.limit(limite)
		return rows.map(toEntity)
	}

	async save(entity: ConsultaSerasa, tx?: Transaction): Promise<void> {
		const valores = {
			resultado: entity.resultado,
			consultadaEm: entity.consultadaEm,
			validaAte: entity.validaAte,
			tentativas: entity.tentativas,
			erro: entity.erro,
		}
		await (tx ?? db)
			.insert(consultaSerasa)
			.values({
				id: entity.id.value,
				cpf: entity.cpf.value,
				autorId: entity.autorId,
				consentimento: entity.consentimento,
				...valores,
			})
			.onConflictDoUpdate({ target: consultaSerasa.id, set: valores })
	}
}
```

```ts
// packages/api/src/credito/repositories/index.ts
export * from './ConsultaSerasaRepository'
export * from './DrizzleConsultaSerasaRepository'
export * from './MockConsultaSerasaRepository'
```

Se o `.for('update')` sobre a query já montada não tipar (a query builder do drizzle muda de tipo), monte as duas variantes com um `if (tx)` explícito em vez do ternário.

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/credito/repositories --timeout 30000`
Expected: PASS (8 testes: 4 × Mock e Drizzle).

- [ ] **Step 5: commit**

```bash
git add packages/api/src/credito/repositories
git commit -m "feat(api): persist credit checks with the reuse and retry queries"
```

---

### Task 6: `ConsultarCredito`

**Files:**
- Create: `packages/api/src/credito/usecases/ConsultarCredito.ts`, `packages/api/src/credito/usecases/index.ts`
- Create: `packages/api/src/credito/registry.ts`
- Create: `packages/api/tests/support/credito.ts`; modify `packages/api/tests/support/index.ts` (`export * from './credito'`)
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Test: `packages/api/src/credito/usecases/ConsultarCredito.test.ts`

- [ ] **Step 1: apoio de teste**

```ts
// packages/api/tests/support/credito.ts
import { Relogio } from '@hub/objects'
import { ConsultaCreditoProvider, MockConsultaCreditoProvider } from '@shared/credito'
import type { InstanceRegistry } from '@shared/types/Registry'
import type { DependencyContainer, InjectionToken } from 'tsyringe-neo'

/** O bureau de mentira nos três modos, sem montar o `SHARED_REGISTRY` inteiro. */
export const BUREAU_MOCK_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
	integration: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
	real: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
}

/** Um relógio que o teste empurra. Registrado por cima do `RelogioDoSistema` do container. */
export function relogioControlavel(container: DependencyContainer, inicio: Date) {
	const estado = { agora: inicio }
	container.register(Relogio as unknown as InjectionToken<Relogio>, { useValue: { agora: () => estado.agora } })
	return {
		avancar(ms: number) {
			estado.agora = new Date(estado.agora.getTime() + ms)
		},
		get agora() {
			return estado.agora
		},
	}
}
```

- [ ] **Step 2: teste que falha**

```ts
// packages/api/src/credito/usecases/ConsultarCredito.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { ResultadoConsulta } from '@credito/enums'
import { JANELA_DE_REUSO_DIAS } from '@credito/regras'
import { INSTANCE_REGISTRY } from '@credito/registry'
import { Papel } from '@shared/auth/Papel'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	eventosDe,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ConsultarCredito } from './ConsultarCredito'

const CPF = '52998224725'
const DIA = 24 * 60 * 60 * 1000
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }

describe('ConsultarCredito', () => {
	let bed: TestBed
	let usecase: ConsultarCredito
	let bureau: MockConsultaCreditoProvider
	let relogio: ReturnType<typeof relogioControlavel>

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY, BUREAU_MOCK_REGISTRY], tables: TABELAS })
		relogio = relogioControlavel(bed.container, new Date('2026-09-23T12:00:00Z'))
		usecase = bed.resolve(ConsultarCredito)
		bureau = bed.resolve(ConsultaCreditoProvider)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'LIBERA'
		bureau.consultados.length = 0
		usecase.limiteMs = 8_000
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('consulta, grava com autor e consentimento, e audita sem CPF', async () => {
		const saida = await usecase.execute({ cpf: '529.982.247-25', consentimento: true }, corretor)

		expect(saida).toMatchObject({ resultado: ResultadoConsulta.LIBERADO, reusada: false })
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha).toMatchObject({ cpf: CPF, resultado: 'LIBERADO', autorId: CORRETOR_ID, consentimento: true, tentativas: 1 })
		const [evento] = await eventosDe('consultar_credito')
		expect(evento?.dados).toEqual({ resultado: 'LIBERADO', reusada: false, tentativas: 1 })
		expect(evento?.clienteId).toBeNull()
	})

	it('reusa dentro da janela sem chamar o bureau nem gravar linha nova', async () => {
		bureau.cenario = 'BLOQUEIA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)
		relogio.avancar((JANELA_DE_REUSO_DIAS - 1) * DIA)
		bureau.cenario = 'LIBERA'

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda).toEqual({ consultaId: primeira.consultaId, resultado: ResultadoConsulta.BLOQUEADO, reusada: true })
		expect(bureau.consultados).toHaveLength(1)
		expect(await db.select().from(consultaSerasa)).toHaveLength(1)
	})

	it('fora da janela consulta de novo', async () => {
		await usecase.execute({ cpf: CPF }, corretor)
		relogio.avancar(JANELA_DE_REUSO_DIAS * DIA)

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda.reusada).toBe(false)
		expect(bureau.consultados).toHaveLength(2)
	})

	it('falha do bureau não lança: grava FALHOU com o código', async () => {
		bureau.cenario = 'FALHA'
		const saida = await usecase.execute({ cpf: CPF }, corretor)

		expect(saida.resultado).toBe(ResultadoConsulta.FALHOU)
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha).toMatchObject({ resultado: 'FALHOU', erro: 'BUREAU_INDISPONIVEL' })
	})

	it('o teto de tempo dispara e vira FALHOU', async () => {
		bureau.cenario = 'SEM_RESPOSTA'
		usecase.limiteMs = 20

		const saida = await usecase.execute({ cpf: CPF }, corretor)

		expect(saida.resultado).toBe(ResultadoConsulta.FALHOU)
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha?.erro).toBe('SEM_RESPOSTA')
	})

	it('FALHOU não é reusada, e a consulta seguinte atualiza a pendente em vez de abrir outra', async () => {
		bureau.cenario = 'FALHA'
		const primeira = await usecase.execute({ cpf: CPF }, corretor)
		bureau.cenario = 'LIBERA'

		const segunda = await usecase.execute({ cpf: CPF }, corretor)

		expect(segunda).toMatchObject({ consultaId: primeira.consultaId, resultado: ResultadoConsulta.LIBERADO, reusada: false })
		const linhas = await db.select().from(consultaSerasa)
		expect(linhas).toHaveLength(1)
		expect(linhas[0]).toMatchObject({ resultado: 'LIBERADO', tentativas: 2, erro: null })
	})

	it('erro de programação no provider sobe', async () => {
		bureau.consultar = async () => {
			throw new TypeError('quebrou')
		}
		try {
			expect(usecase.execute({ cpf: CPF }, corretor)).rejects.toThrow('quebrou')
		} finally {
			delete (bureau as { consultar?: unknown }).consultar
		}
	})
})
```

O `delete` do último teste só funciona se `consultar` for método de protótipo e a atribuição tiver criado propriedade própria, que é o caso. Se o `bun:test` reclamar do `expect(...).rejects` sem `await`, use `await expect(...).rejects.toThrow(...)`.

- [ ] **Step 3: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/credito/usecases --timeout 30000`
Expected: FAIL, `Cannot find module '@credito/registry'`.

- [ ] **Step 4: implementar**

Em `src/shared/auditoria/acoes.ts`, depois do bloco `// lead`:

```ts
	// crédito — nunca o CPF; a consulta é achada pela `entidade_id`
	consultar_credito: z.object({ resultado: z.string(), reusada: z.boolean(), tentativas: z.number() }),
	aplicar_resultado_de_credito: z.object({
		resultado: z.string(),
		reconsulta: z.boolean(),
		aplicado: z.boolean(),
		leadId: z.string().nullable(),
	}),
```

```ts
// packages/api/src/credito/usecases/ConsultarCredito.ts
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { JANELA_DE_REUSO_DIAS, LIMITE_DA_CONSULTA_MS } from '@credito/regras'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaSerasaRepository } from '@credito/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider, ehFalhaDoBureau } from '@shared/credito'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { comLimite, TempoEsgotado } from '@shared/utils/comLimite'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ConsultarCreditoInputSchema = z.object({
	cpf: CPFSchema,
	/** Só do Hub: o corretor confirmou a autorização de quem estava na frente dele. O app não manda. */
	consentimento: z.literal(true).optional(),
})

export const ConsultarCreditoOutputSchema = z.object({
	consultaId: z.string(),
	resultado: z.enum(ResultadoConsulta),
	/** Para quem chamou, reusar e consultar são indistinguíveis; o campo é para a auditoria e os testes. */
	reusada: z.boolean(),
})

/**
 * Consulta o bureau, grava e devolve. Não conhece jornada nem lead: quem aplica o resultado é
 * `AplicarResultadoDeCredito`.
 *
 * - **Reuso:** consulta respondida do mesmo CPF dentro da janela volta sem ir ao bureau, que cobra
 *   por chamada. `FALHOU` nunca é reusada.
 * - **Falha não lança:** bureau fora do ar ou lento vira linha `FALHOU`, e a rotina reconsulta.
 *   Erro de programação sobe.
 * - **Uma pendência por CPF:** havendo `FALHOU`, a nova tentativa atualiza aquela linha.
 * - **Fora da transação de quem chama:** a chamada de rede acontece antes, e a gravação é uma
 *   transação curta própria. Quem chama não passa `tx`. A linha sobrevive se o cadastro falhar
 *   depois — o bureau cobrou, e a consulta fica reusável.
 *
 * `publico` porque não tem rota: é chamado pelo Hub (sessão), pelo app (token de cliente) e pela
 * rotina (sistema), e quem autoriza é cada um deles, como no `IniciarJornada`.
 */
@injectable()
export class ConsultarCredito extends Handler<typeof ConsultarCreditoInputSchema, typeof ConsultarCreditoOutputSchema> {
	readonly name = 'consultar_credito'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = ConsultarCreditoInputSchema
	readonly outputSchema = ConsultarCreditoOutputSchema

	/** Mutável para o teste do teto de tempo, como `DespachoDeNotificacoes.limiteDoEnvioMs`. */
	limiteMs = LIMITE_DA_CONSULTA_MS

	constructor(
		private readonly consultas: ConsultaSerasaRepository,
		private readonly bureau: ConsultaCreditoProvider,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()

		const valida = await this.consultas.findValida(input.cpf, agora, ctx.tx)
		if (valida) {
			await this.withTransaction(ctx, tx => this.registrar(tx, ctx, valida, true))
			return { consultaId: valida.id.value, resultado: valida.resultado, reusada: true }
		}

		const resposta = await this.perguntarAoBureau(input.cpf)

		return this.withTransaction(ctx, async tx => {
			const pendente = await this.consultas.findPendente(input.cpf, tx)
			const consulta =
				pendente ??
				ConsultaSerasa.registrar({
					cpf: input.cpf,
					...resposta,
					em: agora,
					janelaDias: JANELA_DE_REUSO_DIAS,
					autorId: ctx.usuario?.id ?? null,
					consentimento: input.consentimento ?? null,
				})
			if (pendente) pendente.registrarTentativa({ ...resposta, em: agora, janelaDias: JANELA_DE_REUSO_DIAS })

			await this.consultas.save(consulta, tx)
			await this.registrar(tx, ctx, consulta, false)
			return { consultaId: consulta.id.value, resultado: consulta.resultado, reusada: false }
		})
	}

	private async perguntarAoBureau(cpf: string): Promise<{ resultado: ResultadoConsulta; erro: string | null }> {
		try {
			const veredito = await comLimite(this.bureau.consultar(cpf), this.limiteMs)
			return { resultado: ResultadoConsulta[veredito], erro: null }
		} catch (erro) {
			if (!ehFalhaDoBureau(erro)) throw erro
			// Só o código: a mensagem do bureau pode repetir o CPF.
			const codigo = erro instanceof TempoEsgotado ? 'SEM_RESPOSTA' : (erro as BaseError).code
			return { resultado: ResultadoConsulta.FALHOU, erro: codigo }
		}
	}

	private registrar(
		tx: Transaction,
		ctx: ExecutionContext,
		consulta: ConsultaSerasa,
		reusada: boolean,
	): Promise<void> {
		return this.auditar(tx, ctx, {
			entidade: 'consulta_serasa',
			entidadeId: consulta.id.value,
			clienteId: null,
			dados: { resultado: consulta.resultado, reusada, tentativas: consulta.tentativas },
		})
	}
}
```

Acrescente `import type { Transaction } from '@shared/types/UnitOfWork'` aos imports.

`BaseError` é usado só como tipo no `as BaseError`: importe com `import type` se o biome pedir. Se `(erro as BaseError).code` não tipar porque `code` é genérico, use `String((erro as { code: string }).code)`.

```ts
// packages/api/src/credito/usecases/index.ts
export * from './ConsultarCredito'
```

```ts
// packages/api/src/credito/registry.ts
import { Relogio, RelogioDoSistema } from '@hub/objects'
import type { InstanceRegistry } from '@shared/types/Registry'
import { ConsultaSerasaRepository, DrizzleConsultaSerasaRepository, MockConsultaSerasaRepository } from './repositories'
import { ConsultarCredito } from './usecases'

/** O provider do bureau não mora aqui: é infraestrutura, registrada no `SHARED_REGISTRY`. */
const usecases: InstanceRegistry['mock'] = [
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: ConsultarCredito, instance: ConsultarCredito },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConsultaSerasaRepository, instance: MockConsultaSerasaRepository }, ...usecases],
	integration: [{ token: ConsultaSerasaRepository, instance: DrizzleConsultaSerasaRepository }, ...usecases],
	real: [{ token: ConsultaSerasaRepository, instance: DrizzleConsultaSerasaRepository }, ...usecases],
}
```

- [ ] **Step 5: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/credito src/shared/auditoria --timeout 30000`
Expected: PASS, incluindo o teste de `acoes.ts` que recusa `cpf` em `dados`.

- [ ] **Step 6: commit**

```bash
git add packages/api/src/credito packages/api/src/shared/auditoria/acoes.ts packages/api/tests/support
git commit -m "feat(api): check credit with reuse inside the window and failures kept for retry"
```

---

### Task 7: `AplicarResultadoDeCredito`

**Files:**
- Create: `packages/api/src/jornada/usecases/AplicarResultadoDeCredito.ts`
- Modify: `packages/api/src/jornada/usecases/index.ts`, `packages/api/src/jornada/registry.ts`
- Test: `packages/api/src/jornada/usecases/AplicarResultadoDeCredito.test.ts`

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/jornada/usecases/AplicarResultadoDeCredito.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import { CORRETOR_ID, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { AplicarResultadoDeCredito } from './AplicarResultadoDeCredito'

const sistema = { sistema: true as const }

describe('AplicarResultadoDeCredito', () => {
	let bed: TestBed
	let usecase: AplicarResultadoDeCredito
	let jornadas: JornadaRepository
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, LEAD_REGISTRY], tables: TABELAS })
		usecase = bed.resolve(AplicarResultadoDeCredito)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = Cliente.create({ cpf: '52998224725', corretorId: CORRETOR_ID })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('LIBERADO leva a jornada a PODE_CONTINUAR, sem lead', async () => {
		const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, sistema)

		expect(saida).toMatchObject({ estado: EstadoJornada.PODE_CONTINUAR, aplicado: true, leadId: null })
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('BLOQUEADO leva a BLOQUEADO_CORRETOR e abre o lead, na mesma escrita', async () => {
		const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema)

		expect(saida.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
		const [aberto] = await db.select().from(lead)
		expect(aberto?.clienteId).toBe(clienteId)
		expect(saida.leadId).toBe(aberto?.id ?? '')
		const [evento] = await eventosDe('aplicar_resultado_de_credito')
		expect(evento?.dados).toEqual({ resultado: 'BLOQUEADO', reconsulta: false, aplicado: true, leadId: aberto?.id })
	})

	it('FALHOU deixa a jornada em CPF_INFORMADO e audita', async () => {
		const saida = await usecase.execute({ clienteId, resultado: ResultadoConsulta.FALHOU }, sistema)

		expect(saida).toMatchObject({ estado: EstadoJornada.CPF_INFORMADO, aplicado: false, leadId: null })
		expect(await eventosDe('aplicar_resultado_de_credito')).toHaveLength(1)
	})

	it('BLOQUEADO duas vezes não abre segundo lead, e devolve o que existe', async () => {
		const primeira = await usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema)
		const segunda = await usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO, reconsulta: true }, sistema)

		expect(segunda).toMatchObject({ aplicado: false, leadId: primeira.leadId })
		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('resultado atrasado não mexe em jornada que já andou', async () => {
		await usecase.execute({ clienteId, resultado: ResultadoConsulta.LIBERADO }, sistema)
		const atrasado = await usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO, reconsulta: true }, sistema)

		expect(atrasado).toMatchObject({ estado: EstadoJornada.PODE_CONTINUAR, aplicado: false })
		expect(await db.select().from(lead)).toHaveLength(0)
	})

	it('duas aplicações simultâneas de BLOQUEADO abrem um lead só', async () => {
		await Promise.all([
			usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema),
			usecase.execute({ clienteId, resultado: ResultadoConsulta.BLOQUEADO }, sistema),
		])
		expect(await db.select().from(lead)).toHaveLength(1)
	})

	it('cliente sem jornada é JORNADA_NAO_ENCONTRADA', async () => {
		const erro = await usecase
			.execute({ clienteId: crypto.randomUUID(), resultado: ResultadoConsulta.LIBERADO }, sistema)
			.catch(e => e)
		expect(erro.code).toBe('JORNADA_NAO_ENCONTRADA')
	})
})
```

Com o `{ sistema: true }` como ctx e o usecase `publico`, o `autorizar` libera (é público) e a auditoria grava autor `SISTEMA`. É o caminho da rotina.

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/jornada/usecases/AplicarResultadoDeCredito.test.ts --timeout 30000`
Expected: FAIL, módulo inexistente.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/jornada/usecases/AplicarResultadoDeCredito.ts
import { ResultadoConsulta } from '@credito/enums'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AplicarResultadoDeCreditoInputSchema = z.object({
	clienteId: z.uuid(),
	resultado: z.enum(ResultadoConsulta),
	/** Veio da rotina, depois de uma consulta sem resposta. Decide o aviso de "resolvida". */
	reconsulta: z.boolean().default(false),
})

export const AplicarResultadoDeCreditoOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
	/** A jornada mudou agora. `false` para `FALHOU` e para resultado que chegou tarde. */
	aplicado: z.boolean(),
	/** O lead do bloqueio: o que esta chamada abriu, ou o que já existia. */
	leadId: z.string().nullable(),
})

/**
 * O resultado da consulta de crédito na jornada — um passo, três chamadores (Hub, app, rotina).
 *
 * | Resultado   | Jornada                                  | Lead |
 * |-------------|------------------------------------------|------|
 * | `LIBERADO`  | `serasaLiberou()` → `PODE_CONTINUAR`     | —    |
 * | `BLOQUEADO` | `serasaBloqueou()` → `BLOQUEADO_CORRETOR`| abre |
 * | `FALHOU`    | fica em `CPF_INFORMADO`                  | —    |
 *
 * Só aplica sobre `CPF_INFORMADO`. Resultado que chega depois — a reconsulta correndo junto de
 * uma nova tentativa, o bloqueio repetido — não mexe em jornada que já andou, e nunca abre
 * segundo lead. A trava da jornada (`FOR UPDATE`) enfileira as chamadas simultâneas.
 *
 * O lead nasce pela entidade e pelo `insertOrFind`, e não pelo usecase `AbrirLead`: os papéis e o
 * escopo dele barram o app e a rotina. O rastro é o evento desta ação, com o `leadId`. O
 * responsável pelo lead é o corretor do cliente — o lead não tem dono próprio.
 *
 * `publico` porque não tem rota: quem autoriza é quem chama, como no `IniciarJornada`.
 */
@injectable()
export class AplicarResultadoDeCredito extends Handler<
	typeof AplicarResultadoDeCreditoInputSchema,
	typeof AplicarResultadoDeCreditoOutputSchema
> {
	readonly name = 'aplicar_resultado_de_credito'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AplicarResultadoDeCreditoInputSchema
	readonly outputSchema = AplicarResultadoDeCreditoOutputSchema

	constructor(
		private readonly jornadas: JornadaRepository,
		private readonly leads: LeadRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const jornada = await this.jornadas.findByClienteIdForUpdate(input.clienteId, tx)
			if (!jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')

			const aplicado = jornada.estado === EstadoJornada.CPF_INFORMADO && input.resultado !== ResultadoConsulta.FALHOU
			let leadId: string | null = null

			if (aplicado && input.resultado === ResultadoConsulta.LIBERADO) {
				jornada.serasaLiberou()
				await this.jornadas.save(jornada, tx)
			}
			if (aplicado && input.resultado === ResultadoConsulta.BLOQUEADO) {
				jornada.serasaBloqueou()
				await this.jornadas.save(jornada, tx)
				leadId = (await this.leads.insertOrFind(Lead.create({ clienteId: input.clienteId }), tx)).id.value
			}
			if (!aplicado && jornada.estado === EstadoJornada.BLOQUEADO_CORRETOR) {
				leadId = (await this.leads.findByClienteId(input.clienteId, tx))?.id.value ?? null
			}

			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId: input.clienteId,
				dados: { resultado: input.resultado, reconsulta: input.reconsulta, aplicado, leadId },
			})

			return { estado: jornada.estado, telaAtual: jornada.telaAtual(), aplicado, leadId }
		})
	}
}
```

Os `leadId` do teste de evento: no `BLOQUEADO` aplicado, `leadId` é o do lead aberto. No teste de "BLOQUEADO duas vezes", a segunda chamada devolve o `leadId` pelo `findByClienteId`. O evento da segunda chamada leva `aplicado: false` com o mesmo `leadId`.

Em `jornada/usecases/index.ts`, `export * from './AplicarResultadoDeCredito'`. Em `jornada/registry.ts`, `{ token: AplicarResultadoDeCredito, instance: AplicarResultadoDeCredito }` na lista `usecases`.

`MockJornadaRepository` herda `findByClienteIdForUpdate` da classe base, que chama `findByClienteId`. Não precisa mexer.

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/jornada --timeout 30000`
Expected: PASS. `Jornada.test.ts` intocado e verde.

- [ ] **Step 5: commit**

```bash
git add packages/api/src/jornada
git commit -m "feat(api): apply the credit result to the journey and open the lead on a block"
```

---

### Task 8: O aviso ao corretor

**Files:**
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Test: `packages/api/src/shared/notificacao/credito.test.ts` (novo)

- [ ] **Step 1: teste que falha**

O teste grava o evento como os usecases gravam, pelo `gravarEventos`, e lê a `notificacao`. Veja o formato do helper `gravar` em `derivar.test.ts:1-60` e reuse a mesma montagem: usuário semeado, `db.transaction`, `gravarEventos([...], ctx, publico, tx)`.

```ts
// packages/api/src/shared/notificacao/credito.test.ts
import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { gravarEventos } from '@shared/auditoria/gravar'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { cliente, notificacao, usuario } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { ADMIN_ID, CORRETOR_ID, semearEquipeCompleta, TABELAS, truncar } from '@test/support'
import { eq } from 'drizzle-orm'

const CLIENTE = crypto.randomUUID()

async function aplicar(dados: Record<string, unknown>, ctx: ExecutionContext) {
	await db.transaction(tx =>
		gravarEventos(
			[{ acao: 'aplicar_resultado_de_credito', entidade: 'jornada', entidadeId: crypto.randomUUID(), clienteId: CLIENTE, dados }],
			ctx,
			true,
			tx,
		),
	)
	return db.select().from(notificacao)
}

const bloqueio = { resultado: 'BLOQUEADO', reconsulta: false, aplicado: true, leadId: crypto.randomUUID() }
const sistema: ExecutionContext = { sistema: true }
const doApp: ExecutionContext = { clienteId: CLIENTE }
const doHub: ExecutionContext = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

describe('aviso da consulta de crédito', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearEquipeCompleta()
		await db.insert(cliente).values({ id: CLIENTE, cpf: '52998224725', nome: 'Jéssica Oliveira', corretorId: CORRETOR_ID })
	})
	afterAll(() => truncar(TABELAS))

	it('bloqueio vindo do app avisa o corretor do cliente', async () => {
		const [aviso] = await aplicar(bloqueio, doApp)
		expect(aviso).toMatchObject({ destinatarioId: CORRETOR_ID, tipo: 'CONSULTA_DE_CREDITO' })
		expect(aviso?.descricao).toContain('Jéssica Oliveira')
	})

	it('bloqueio no Hub não avisa: quem cadastrou está na tela', async () => {
		expect(await aplicar(bloqueio, doHub)).toHaveLength(0)
	})

	it('reconsulta resolvida avisa, liberada ou bloqueada', async () => {
		const [liberada] = await aplicar({ ...bloqueio, resultado: 'LIBERADO', leadId: null, reconsulta: true }, sistema)
		expect(liberada?.titulo).toBe('Consulta de crédito liberada')
	})

	it('liberação na primeira tentativa e resultado não aplicado não avisam', async () => {
		expect(await aplicar({ ...bloqueio, resultado: 'LIBERADO', leadId: null }, doApp)).toHaveLength(0)
		expect(await aplicar({ ...bloqueio, aplicado: false }, sistema)).toHaveLength(0)
		expect(await aplicar({ resultado: 'FALHOU', reconsulta: true, aplicado: false, leadId: null }, sistema)).toHaveLength(0)
	})

	it('corretor inativo passa o aviso aos administradores', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
		const avisos = await aplicar(bloqueio, sistema)
		expect(avisos.map(a => a.destinatarioId)).toContain(ADMIN_ID)
	})
})
```

Confira em `semear.ts` os nomes reais das colunas de `cliente` (`corretorId`, `origem`) e o que `semearEquipeCompleta` cria: o `ADMIN_ID` precisa estar ativo com papel `ADMIN_GERAL`.

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/shared/notificacao/credito.test.ts --timeout 30000`
Expected: FAIL. Nenhuma notificação é gravada, porque a ação ainda não tem regra.

- [ ] **Step 3: implementar a regra**

Em `regras.ts`, antes de `REGRAS_POR_ACAO`:

```ts
/**
 * O resultado da consulta de crédito avisa o corretor do cliente — que é o responsável pelo lead.
 *
 * - Bloqueio que chegou pelo app ou pela rotina avisa: o lead nasceu sem ninguém ver.
 * - Consulta que tinha ficado sem resposta e foi resolvida pela rotina avisa, liberada ou não.
 * - No Hub (autor `USUARIO`), não: quem cadastrou está vendo o desfecho na tela.
 *
 * O corretor vê só o desfecho — nada do bureau entra no texto. Cliente do app sem corretor, ou
 * com ele inativo, passa o aviso aos administradores, como toda regra daqui.
 */
const resultadoDeCredito: Regra = async (evento, autor, tx) => {
	const { resultado, reconsulta, aplicado } = evento.dados as {
		resultado: string
		reconsulta: boolean
		aplicado: boolean
	}
	if (!aplicado || autor.tipo === 'USUARIO' || !evento.clienteId) return null
	if (resultado === 'LIBERADO' && !reconsulta) return null

	const [linha] = await tx
		.select({ corretorId: cliente.corretorId })
		.from(cliente)
		.where(eq(cliente.id, evento.clienteId))
	if (!linha) return null

	const nome = await nomeDoCliente(evento.clienteId, tx)
	const destinatarios = await responsavelOuAdministradores(linha.corretorId, tx)
	if (resultado === 'BLOQUEADO') {
		return {
			tipo: 'CONSULTA_DE_CREDITO',
			titulo: 'Cliente bloqueado na consulta de crédito',
			descricao: `${nome} · lead aberto para você`,
			destinatarios,
		}
	}
	return {
		tipo: 'CONSULTA_DE_CREDITO',
		titulo: 'Consulta de crédito liberada',
		descricao: `${nome} · a análise pendente saiu, e o cliente pode seguir`,
		destinatarios,
	}
}
```

E em `REGRAS_POR_ACAO`: `aplicar_resultado_de_credito: resultadoDeCredito,`.

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/shared/notificacao --timeout 30000`
Expected: PASS. Os testes existentes de `derivar`, `despacho` e `rotinas` continuam verdes.

- [ ] **Step 5: commit**

```bash
git add packages/api/src/shared/notificacao
git commit -m "feat(api): notify the broker when a credit check blocks or a retried check resolves"
```

---

### Task 9: `CadastrarCliente`, a porta do Hub

**Files:**
- Modify: `packages/api/src/cliente/usecases/CadastrarCliente.ts`
- Modify: `packages/api/src/cliente/usecases/CadastrarCliente.test.ts`
- Modify: `packages/api/src/cliente/handlers/internal.ts` (sem mudança de erro, só conferir)

- [ ] **Step 1: testes novos e ajustes (falhando)**

No `CadastrarCliente.test.ts`:

1. **Registries:** `registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY, JORNADA_REGISTRY, LEAD_REGISTRY, CREDITO_REGISTRY, BUREAU_MOCK_REGISTRY]`. Resolva `bureau = bed.resolve(ConsultaCreditoProvider)` e, no `beforeEach`, `bureau.cenario = 'LIBERA'; bureau.consultados.length = 0`.
2. **Entrada:** `pedido()` ganha `consentimento: true`.
3. **Saída:** o teste `'audita o cadastro, sem o CPF, e não devolve token do app'` passa a esperar `expect(Object.keys(saida).sort()).toEqual(['clienteId', 'leadId', 'resultado'])`.
4. **Casos novos:**

```ts
	describe('consulta de crédito', () => {
		it('liberado: jornada em PODE_CONTINUAR, sem lead', async () => {
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida).toMatchObject({ resultado: 'LIBERADO', leadId: null })
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('bloqueado: cliente criado, jornada travada e lead aberto na carteira do corretor', async () => {
			bureau.cenario = 'BLOQUEIA'
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida.resultado).toBe('BLOQUEADO')
			const [aberto] = await db.select().from(lead).where(eq(lead.clienteId, saida.clienteId))
			expect(saida.leadId).toBe(aberto?.id ?? '')
			expect((await clientes.findById(saida.clienteId))?.corretorId?.value).toBe(CORRETOR_ID)
		})

		it('sem resposta: cliente criado em CPF_INFORMADO, e a consulta fica FALHOU para a rotina', async () => {
			bureau.cenario = 'FALHA'
			const saida = await usecase.execute(pedido(), corretor)

			expect(saida).toMatchObject({ resultado: 'FALHOU', leadId: null })
			expect((await jornadas.findByClienteId(saida.clienteId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
			const [consulta] = await db.select().from(consultaSerasa)
			expect(consulta).toMatchObject({ resultado: 'FALHOU', autorId: CORRETOR_ID, consentimento: true })
		})

		it('CPF já cadastrado é recusado antes de ir ao bureau', async () => {
			await usecase.execute(pedido(), corretor)
			await usecase.execute(pedido({ nome: 'De novo' }), corretor).catch(() => {})

			expect(bureau.consultados).toHaveLength(1)
		})

		it('sem consentimento não consulta nem cadastra', async () => {
			for (const consentimento of [undefined, false]) {
				const { error } = await tryCatchAsync(() => usecase.execute(pedido({ consentimento }), corretor))
				expect(error).toBeTruthy()
			}
			expect(bureau.consultados).toHaveLength(0)
			expect(await db.select().from(cliente)).toHaveLength(0)
		})

		it('corretor inválido é recusado antes de ir ao bureau', async () => {
			await tryCatchAsync(() => usecase.execute(pedido({ corretorId: CORRESPONDENTE_ID }), admin))
			expect(bureau.consultados).toHaveLength(0)
		})
	})
```

Imports novos no teste:
- `EstadoJornada` de `@jornada/enums`;
- `JornadaRepository` de `@jornada/repositories`;
- `INSTANCE_REGISTRY as JORNADA_REGISTRY` de `@jornada/registry`;
- `INSTANCE_REGISTRY as LEAD_REGISTRY` de `@lead/registry`;
- `INSTANCE_REGISTRY as CREDITO_REGISTRY` de `@credito/registry`;
- `ConsultaCreditoProvider, type MockConsultaCreditoProvider` de `@shared/credito`;
- `consultaSerasa, lead` de `@shared/db/drizzle/schema`;
- `BUREAU_MOCK_REGISTRY` de `@test/support`;
- `let jornadas: JornadaRepository` resolvido no `beforeAll`.

O teste de corrida (`dois cadastros simultâneos do mesmo CPF`) continua valendo. Os dois passam pela checagem prévia antes de qualquer um gravar, os dois vão ao bureau, e a segunda consulta atualiza ou reusa a primeira. Um cadastro entra e o outro recebe `CLIENTE_JA_CADASTRADO`.

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/cliente/usecases/CadastrarCliente.test.ts --timeout 30000`
Expected: FAIL. `consentimento` é descartado, a saída só tem `clienteId` e nenhuma jornada é criada.

- [ ] **Step 3: implementar**

No schema de entrada, adicione:

```ts
	/**
	 * A confirmação da tela: quem está na frente do corretor autorizou a consulta de crédito. É a
	 * base legal presencial — sem ela o cadastro não sai, e o valor fica gravado com a consulta.
	 */
	consentimento: z.literal(true),
```

Saída:

```ts
export const CadastrarClienteOutputSchema = z.object({
	clienteId: z.string(),
	/** O desfecho que a tela mostra: liberado, bloqueado (com lead) ou pendente (`FALHOU`). */
	resultado: z.enum(ResultadoConsulta),
	leadId: z.string().nullable(),
})
```

Construtor, com os três imports de DI carregando o `biome-ignore`:

```ts
	constructor(
		private readonly clientes: ClienteRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly consultarCredito: ConsultarCredito,
		private readonly iniciarJornada: IniciarJornada,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
	) {
		super()
	}
```

Imports: `ResultadoConsulta` de `@credito/enums`; `ConsultarCredito` de `@credito/usecases`; `AplicarResultadoDeCredito, IniciarJornada` de `@jornada/usecases`.

`handle` inteiro:

```ts
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const corretorId = this.corretorResponsavel(input.corretorId, ctx)

		// Tudo o que recusa o formulário vem antes do bureau: consulta recusada depois ainda é cobrada.
		const responsavel = await this.usuarios.findById(corretorId)
		if (!responsavel || !responsavel.ativo || responsavel.papel !== Papel.CORRETOR) {
			throw new BaseError<ApplicationErrors>('CORRETOR_INVALIDO')
		}
		if (await this.clientes.findByCpf(input.cpf)) {
			throw new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO')
		}

		/**
		 * A chamada de rede fica fora da transação do cadastro, e a consulta grava a própria linha.
		 * Se o cadastro cair depois (a corrida do CPF), a consulta paga fica reusável pela janela.
		 */
		const consulta = await this.consultarCredito.execute({ cpf: input.cpf, consentimento: true }, ctx)

		return this.withTransaction(ctx, async tx => {
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) {
				throw new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO')
			}

			// O Hub vira outra entrada da mesma jornada: mesmo passo do app, na mesma transação.
			await this.iniciarJornada.execute({ clienteId: novo.id.value }, { ...ctx, tx })
			const aplicado = await this.aplicarResultado.execute(
				{ clienteId: novo.id.value, resultado: consulta.resultado },
				{ ...ctx, tx },
			)

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`.
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: novo.id.value,
				clienteId: novo.id.value,
				dados: { corretorId },
			})
			return { clienteId: novo.id.value, resultado: consulta.resultado, leadId: aplicado.leadId }
		})
	}
```

No JSDoc da classe, substitua a seção `## A consulta de crédito entra aqui (task 86e3cu3de)` por um parágrafo no presente:

> O cadastro consulta o crédito (`ConsultarCredito`, fora da transação), inicia a jornada e aplica o resultado (`AplicarResultadoDeCredito`). Liberado segue para negociação. Bloqueado nasce com lead, na carteira do corretor. Sem resposta, o cliente fica em `CPF_INFORMADO` e a rotina reconsulta. O cliente do Hub passa a ter jornada: o ramo "cliente HUB sem jornada" de `AbrirLead` e `LiberarContinuacao` fica só para quem foi cadastrado antes disto.

Apague também o bloco de comentário `⬇ A consulta de crédito entra **aqui**` do `handle` antigo.

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/cliente src/lead --timeout 30000`
Expected: PASS. Os testes de `AbrirLead` e `LiberarContinuacao` não usam `CadastrarCliente` e continuam verdes.

- [ ] **Step 5: commit**

```bash
git add packages/api/src/cliente
git commit -m "feat(api): check credit on the hub registration and open the lead when it blocks"
```

---

### Task 10: `AvaliarCreditoDaJornada`, a porta do app

**Files:**
- Create: `packages/api/src/jornada/usecases/AvaliarCreditoDaJornada.ts`
- Modify: `packages/api/src/jornada/usecases/index.ts`, `packages/api/src/jornada/registry.ts`, `packages/api/src/jornada/handlers/external.ts`
- Test: `packages/api/src/jornada/usecases/AvaliarCreditoDaJornada.test.ts`

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/jornada/usecases/AvaliarCreditoDaJornada.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { Jornada } from '@jornada/entities'
import { EstadoJornada, TelaId } from '@jornada/enums'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { lead } from '@shared/db/drizzle/schema'
import { BUREAU_MOCK_REGISTRY, eventosDe, semearEquipeCompleta, TABELAS, TestBed } from '@test/support'
import { AvaliarCreditoDaJornada } from './AvaliarCreditoDaJornada'

describe('AvaliarCreditoDaJornada', () => {
	let bed: TestBed
	let usecase: AvaliarCreditoDaJornada
	let bureau: MockConsultaCreditoProvider
	let jornadas: JornadaRepository
	let clienteId: string
	const doApp = () => ({ clienteId })

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, LEAD_REGISTRY, CREDITO_REGISTRY, BUREAU_MOCK_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(AvaliarCreditoDaJornada)
		bureau = bed.resolve(ConsultaCreditoProvider)
		jornadas = bed.resolve(JornadaRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		bureau.cenario = 'LIBERA'
		bureau.consultados.length = 0
		const cliente = Cliente.create({ cpf: '52998224725' })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('liberado: o app segue para a identidade', async () => {
		expect(await usecase.execute({}, doApp())).toEqual({
			estado: EstadoJornada.PODE_CONTINUAR,
			telaAtual: TelaId.IDENTIDADE_INTRO,
		})
	})

	it('bloqueado: tela de precisa avaliar, e lead aberto sem corretor (regra atual)', async () => {
		bureau.cenario = 'BLOQUEIA'
		const saida = await usecase.execute({}, doApp())

		expect(saida.telaAtual).toBe(TelaId.RESULTADO_PRECISA_AVALIAR)
		expect(await db.select().from(lead)).toHaveLength(1)
		const [evento] = await eventosDe('aplicar_resultado_de_credito')
		expect(evento?.autorTipo).toBe('CLIENTE')
	})

	it('sem resposta: continua analisando', async () => {
		bureau.cenario = 'FALHA'
		expect((await usecase.execute({}, doApp())).telaAtual).toBe(TelaId.ANALISANDO)
	})

	it('chamada repetida depois do resultado não vai ao bureau de novo', async () => {
		await usecase.execute({}, doApp())
		const segunda = await usecase.execute({}, doApp())

		expect(segunda.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		expect(bureau.consultados).toHaveLength(1)
	})

	it('sem token de cliente é NAO_AUTENTICADO; sem jornada, JORNADA_NAO_ENCONTRADA', async () => {
		expect((await usecase.execute({}, {}).catch(e => e)).code).toBe('NAO_AUTENTICADO')
		expect((await usecase.execute({}, { clienteId: crypto.randomUUID() }).catch(e => e)).code).toBe(
			'JORNADA_NAO_ENCONTRADA',
		)
	})
})
```

Confira o nome da coluna de autor no `eventoAuditoria` (`autorTipo`) em `schema/auditoria.ts`.

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/jornada/usecases/AvaliarCreditoDaJornada.test.ts --timeout 30000`
Expected: FAIL, módulo inexistente.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/jornada/usecases/AvaliarCreditoDaJornada.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth/AuthErrors'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito } from './AplicarResultadoDeCredito'

/** Sem entrada: de quem é a jornada vem do token, como em `ObterJornada`. */
export const AvaliarCreditoDaJornadaInputSchema = z.object({})

export const AvaliarCreditoDaJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * A consulta de crédito do app, chamada logo depois de `IniciarJornada`.
 *
 * Fica fora do `IniciarJornada` de propósito, pelo mesmo motivo do `IdentificarCliente`: juntar
 * passos muda o contrato do agregado, e essa decisão é de quem constrói o app.
 *
 * Idempotente: jornada que já saiu de `CPF_INFORMADO` só devolve onde está, sem ir ao bureau.
 * O lead do bloqueio fica com o corretor do cliente, quando o link tinha código. Sem código, fica
 * sem responsável e segue a regra de hoje, até a distribuição automática da fase 2 de hub-sem-admin.
 *
 * `somente-leitura`: as escritas e a auditoria são dos dois usecases de dentro, cada um com o seu evento.
 */
@injectable()
export class AvaliarCreditoDaJornada extends Handler<
	typeof AvaliarCreditoDaJornadaInputSchema,
	typeof AvaliarCreditoDaJornadaOutputSchema
> {
	readonly name = 'avaliar_credito_da_jornada'
	readonly auditoria = 'somente-leitura'
	/** Exige o token curto do app, e quem cobra é o `handle`, como em `ObterJornada`. */
	override readonly publico = true
	readonly inputSchema = AvaliarCreditoDaJornadaInputSchema
	readonly outputSchema = AvaliarCreditoDaJornadaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly consultarCredito: ConsultarCredito,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		const jornada = await this.jornadas.findByClienteId(ctx.clienteId)
		const cliente = await this.clientes.findById(ctx.clienteId)
		if (!jornada || !cliente) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')

		if (jornada.estado !== EstadoJornada.CPF_INFORMADO) {
			return { estado: jornada.estado, telaAtual: jornada.telaAtual() }
		}

		const consulta = await this.consultarCredito.execute({ cpf: cliente.cpf.value }, ctx)
		const aplicado = await this.aplicarResultado.execute(
			{ clienteId: ctx.clienteId, resultado: consulta.resultado },
			ctx,
		)
		return { estado: aplicado.estado, telaAtual: aplicado.telaAtual }
	}
}
```

Em `ApplicationErrors` da jornada não há erro novo. `AuthErrors` já tem `NAO_AUTENTICADO`: confira o caminho do import em `ObterJornada.ts`.

`jornada/usecases/index.ts`: `export * from './AvaliarCreditoDaJornada'`. `jornada/registry.ts`: `{ token: AvaliarCreditoDaJornada, instance: AvaliarCreditoDaJornada }`.

`jornada/handlers/external.ts`:

```ts
	/**
	 * A consulta de crédito do passo de CPF. `POST` porque vai ao bureau e grava; repetida depois
	 * do resultado, só devolve onde a jornada está.
	 */
	rota.post('/jornada/credito', AvaliarCreditoDaJornada, {
		erros: { JORNADA_NAO_ENCONTRADA: 404 },
	})
```

Confira em `shared/http/Router.ts` como `NAO_AUTENTICADO` vira 401 nas rotas públicas: `ObterJornada` já depende disso. Importe `AvaliarCreditoDaJornada` de `@jornada/usecases`.

- [ ] **Step 4: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/jornada --timeout 30000`
Expected: PASS.

- [ ] **Step 5: commit**

```bash
git add packages/api/src/jornada
git commit -m "feat(api): let the app check credit right after the journey starts"
```

---

### Task 11: `ReconsultarCreditoPendente` e o `pg_cron`

**Files:**
- Create: `packages/api/src/rotina/usecases/ReconsultarCreditoPendente.ts`
- Modify: `packages/api/src/rotina/usecases/index.ts`, `packages/api/src/rotina/registry.ts`, `packages/api/src/rotina/handlers/internal.ts`, `packages/api/src/rotina/handlers/rotas.test.ts`
- Generated (custom): `packages/api/src/shared/db/drizzle/migrations/00xx_cron_reconsulta_de_credito.sql`
- Test: `packages/api/src/rotina/usecases/ReconsultarCreditoPendente.test.ts`

- [ ] **Step 1: teste que falha**

```ts
// packages/api/src/rotina/usecases/ReconsultarCreditoPendente.test.ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { TETO_DE_TENTATIVAS, INTERVALO_ENTRE_TENTATIVAS_MS } from '@credito/regras'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { ConsultarCredito } from '@credito/usecases'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { INSTANCE_REGISTRY } from '@rotina/registry'
import { ConsultaCreditoProvider, type MockConsultaCreditoProvider } from '@shared/credito'
import { db } from '@shared/db/drizzle'
import { consultaSerasa, notificacao } from '@shared/db/drizzle/schema'
import {
	BUREAU_MOCK_REGISTRY,
	CORRETOR_ID,
	relogioControlavel,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { ReconsultarCreditoPendente } from './ReconsultarCreditoPendente'

const CPF = '52998224725'
const sistema = { sistema: true as const }

describe('ReconsultarCreditoPendente', () => {
	let bed: TestBed
	let rotina: ReconsultarCreditoPendente
	let bureau: MockConsultaCreditoProvider
	let relogio: ReturnType<typeof relogioControlavel>
	let jornadas: JornadaRepository
	let clienteId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [
				INSTANCE_REGISTRY,
				CREDITO_REGISTRY,
				JORNADA_REGISTRY,
				CLIENTE_REGISTRY,
				LEAD_REGISTRY,
				BUREAU_MOCK_REGISTRY,
			],
			tables: TABELAS,
		})
		relogio = relogioControlavel(bed.container, new Date('2026-09-23T12:00:00Z'))
		rotina = bed.resolve(ReconsultarCreditoPendente)
		bureau = bed.resolve(ConsultaCreditoProvider)
		jornadas = bed.resolve(JornadaRepository)
	})

	/** Um cliente do app, em CPF_INFORMADO, cuja consulta ficou sem resposta. */
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		const cliente = Cliente.create({ cpf: CPF, corretorId: CORRETOR_ID })
		await bed.resolve<ClienteRepository>(ClienteRepository).save(cliente)
		clienteId = cliente.id.value
		await jornadas.save(Jornada.create({ clienteId }))
		bureau.cenario = 'FALHA'
		await bed.resolve<ConsultarCredito>(ConsultarCredito).execute({ cpf: CPF }, { clienteId })
		bureau.consultados.length = 0
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	it('antes do intervalo não reconsulta', async () => {
		bureau.cenario = 'LIBERA'
		expect(await rotina.execute({}, sistema)).toEqual({ resolvidas: 0, falhas: 0, semJornada: 0 })
		expect(bureau.consultados).toHaveLength(0)
	})

	it('reconsulta bem-sucedida transiciona a jornada e avisa o corretor', async () => {
		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		bureau.cenario = 'LIBERA'

		expect(await rotina.execute({}, sistema)).toEqual({ resolvidas: 1, falhas: 0, semJornada: 0 })
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		const [aviso] = await db.select().from(notificacao)
		expect(aviso).toMatchObject({ destinatarioId: CORRETOR_ID, titulo: 'Consulta de crédito liberada' })
	})

	it('falha de novo conta a tentativa, e para no teto', async () => {
		for (let i = 1; i < TETO_DE_TENTATIVAS; i++) {
			relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
			expect((await rotina.execute({}, sistema)).falhas).toBe(1)
		}
		const [linha] = await db.select().from(consultaSerasa)
		expect(linha?.tentativas).toBe(TETO_DE_TENTATIVAS)

		relogio.avancar(INTERVALO_ENTRE_TENTATIVAS_MS)
		expect(await rotina.execute({}, sistema)).toEqual({ resolvidas: 0, falhas: 0, semJornada: 0 })
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.CPF_INFORMADO)
	})

	it('só o agendador executa', async () => {
		expect((await rotina.execute({}, { clienteId }).catch(e => e)).code).toBe('NAO_AUTENTICADO')
	})
})
```

- [ ] **Step 2: rodar e ver falhar**

Run: `bun --env-file=.env.test.local test src/rotina/usecases/ReconsultarCreditoPendente.test.ts --timeout 30000`
Expected: FAIL, módulo inexistente.

- [ ] **Step 3: implementar**

```ts
// packages/api/src/rotina/usecases/ReconsultarCreditoPendente.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
import { INTERVALO_ENTRE_TENTATIVAS_MS, TETO_DE_TENTATIVAS } from '@credito/regras'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaSerasaRepository } from '@credito/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito } from '@jornada/usecases'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** Por rodada: um bureau que voltou atende a fila em poucas rodadas sem estourar o timeout do pg_net. */
const LIMITE_POR_RODADA = 50

export const ReconsultarCreditoPendenteInputSchema = z.object({})
export const ReconsultarCreditoPendenteOutputSchema = z.object({
	resolvidas: z.number(),
	falhas: z.number(),
	/** Consulta sem cliente com jornada — o cadastro do Hub que caiu depois da consulta. */
	semJornada: z.number(),
})

/**
 * A cada 30 minutos (`pg_cron`, `*\/30 * * * *`): reconsulta os CPFs que ficaram sem resposta do
 * bureau, dentro do teto de tentativas e depois do intervalo (`credito/regras.ts`), e aplica o
 * resultado na jornada. É o que tira da fila o cliente que o bureau fora do ar deixou em
 * `CPF_INFORMADO` — no app e no Hub.
 *
 * Na forma do `RodarLembretes`: um item por vez, e falha de um não para os outros. `somente-leitura`
 * porque quem grava e audita são o `ConsultarCredito` e o `AplicarResultadoDeCredito`.
 */
@injectable()
export class ReconsultarCreditoPendente extends Handler<
	typeof ReconsultarCreditoPendenteInputSchema,
	typeof ReconsultarCreditoPendenteOutputSchema
> {
	readonly name = 'reconsultar_credito_pendente'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = ReconsultarCreditoPendenteInputSchema
	readonly outputSchema = ReconsultarCreditoPendenteOutputSchema

	constructor(
		private readonly consultas: ConsultaSerasaRepository,
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly consultarCredito: ConsultarCredito,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const contagem = { resolvidas: 0, falhas: 0, semJornada: 0 }
		const pendentes = await this.consultas.pendentesVencidas(this.relogio.agora(), {
			teto: TETO_DE_TENTATIVAS,
			intervaloMs: INTERVALO_ENTRE_TENTATIVAS_MS,
			limite: LIMITE_POR_RODADA,
		})

		for (const pendente of pendentes) {
			const cpf = pendente.cpf.value
			try {
				const consulta = await this.consultarCredito.execute({ cpf }, ctx)
				if (consulta.resultado === ResultadoConsulta.FALHOU) {
					contagem.falhas += 1
					continue
				}

				const cliente = await this.clientes.findByCpf(cpf)
				const jornada = cliente ? await this.jornadas.findByClienteId(cliente.id.value) : null
				if (!cliente || !jornada) {
					contagem.semJornada += 1
					continue
				}

				await this.aplicarResultado.execute(
					{ clienteId: cliente.id.value, resultado: consulta.resultado, reconsulta: true },
					ctx,
				)
				contagem.resolvidas += 1
			} catch (erro) {
				contagem.falhas += 1
				console.error('credito: falha na reconsulta', { consultaId: pendente.id.value, erro })
			}
		}

		return contagem
	}
}
```

No teste do teto, cada rodada com `FALHA` passa pelo `ConsultarCredito`, que acha a pendente e grava `tentativas + 1`. A tentativa 1 é a do `beforeEach`, então o `for` de `1` a `TETO - 1` leva a linha a `TETO`, e a rodada seguinte não a pega mais.

- `rotina/usecases/index.ts`: `export * from './ReconsultarCreditoPendente'`.
- `rotina/registry.ts`: `{ token: ReconsultarCreditoPendente, instance: ReconsultarCreditoPendente }` na lista `instancias`.
- `rotina/handlers/internal.ts`: `rota.post('/rotinas/reconsulta-de-credito', ReconsultarCreditoPendente, { middlewares: [exigirTokenDeRotina] })`. Atualize o JSDoc para citar "a reconsulta de crédito a cada 30 (migration `00xx`)".
- `rotina/handlers/rotas.test.ts`: `'/rotinas/reconsulta-de-credito'` na lista do teste `'sem token, 401'`.

- [ ] **Step 4: a migration do agendamento**

```bash
cd packages/api
bun x drizzle-kit generate --config=drizzle.config.ts --custom --name cron_reconsulta_de_credito
```

Conteúdo do arquivo gerado, no formato da `0021`:

```sql
-- A reconsulta de crédito a cada 30 minutos (spec 2026-09-22-consulta-de-credito-design.md).
--
-- Consulta sem resposta do bureau fica FALHOU, e o cliente fica em CPF_INFORMADO até alguém
-- reconsultar. O intervalo entre tentativas do mesmo CPF (1 h) e o teto (5) estão em
-- credito/regras.ts; o cron só precisa passar com frequência maior que o intervalo.
--
-- cron.schedule com nome substitui o job de mesmo nome, então rodar de novo não duplica.
SELECT cron.schedule(
	'dw-reconsulta-de-credito',
	'*/30 * * * *',
	$job$
	SELECT net.http_post(
		url := s.url || '/rotinas/reconsulta-de-credito',
		headers := jsonb_build_object('content-type', 'application/json', 'x-rotinas-token', s.token),
		body := '{}'::jsonb,
		timeout_milliseconds := 30000
	)
	FROM (
		SELECT
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_url') AS url,
			(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'rotinas_token') AS token
	) s
	WHERE s.url IS NOT NULL AND s.token IS NOT NULL
	$job$
);
```

Depois, o Step 1 da Task 0. O script com o ajuste da G05 pula o `cron.schedule` no Railway.

- [ ] **Step 5: rodar e ver passar**

Run: `bun --env-file=.env.test.local test src/rotina src/credito --timeout 30000`
Expected: PASS.

- [ ] **Step 6: commit**

```bash
git add packages/api/src/rotina packages/api/src/shared/db/drizzle/migrations
git commit -m "feat(api): retry credit checks the bureau left unanswered on a 30 minute schedule"
```

---

### Task 12: Wiring da API e documentação

**Files:**
- Modify: `packages/api/src/index.ts`
- Modify: `docs/superpowers/specs/2026-09-22-consulta-de-credito-design.md` (seção "Em aberto" → estado)
- Modify: `.env.example` (raiz) ou onde as variáveis da API são documentadas: `CONSULTA_CREDITO_CENARIO`, `SERASA_API_URL`, `SERASA_CLIENT_ID`, `SERASA_CLIENT_SECRET`, comentadas.

- [ ] **Step 1: registrar o módulo**

Em `src/index.ts`: `import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'` e `registerAll(container, CREDITO_REGISTRY.real)` junto dos outros, antes do `CLIENTE_REGISTRY`.

- [ ] **Step 2: conferir que a API sobe**

Run: `cd packages/api && bun run tsc`
Expected: sem erros.

Suba a API com o `.env.test.local` e `CONSULTA_CREDITO_CENARIO=BLOQUEIA`, e chame `POST /jornada/credito` sem token:

```bash
cd packages/api
CONSULTA_CREDITO_CENARIO=BLOQUEIA bun --env-file=.env.test.local run ./src/index.ts &
curl -s -X POST localhost:${PORT:-3000}/jornada/credito
```

Expected: 401 `NAO_AUTENTICADO`, e o boot não dá `TypeInfo not known`, que seria o sinal de import de DI virando `import type`. Derrube o processo.

- [ ] **Step 3: documentação**

Na spec, a seção "Em aberto" passa a dizer o que ficou implementado e o que continua pendente:
- contrato do Serasa;
- colunas da G05;
- anonimização no módulo `titular/`;
- termo de uso citando o bureau.

No `.env.example`, as quatro variáveis, comentadas, com uma linha de explicação cada.

- [ ] **Step 4: commit**

```bash
git add packages/api/src/index.ts docs/superpowers/specs/2026-09-22-consulta-de-credito-design.md .env.example
git commit -m "chore(api): wire the credit module and document its environment"
```

---

### Task 13: Gate (quando o orquestrador liberar a vez)

Não rode a bateria completa antes do aviso do `dw-aprova-e1`. Ordem de merge: G05 → titular → esta.

- [ ] **Step 1: rebase em `main` e migration regenerada**

```bash
git fetch origin && git rebase origin/main
```

Em conflito no `meta/_journal.json` ou nos snapshots:
1. Aceite o lado da `main`.
2. Apague as migrations **desta branch**, a `consulta_serasa` e a `cron_reconsulta_de_credito`.
3. Regenere com o drizzle-kit: primeiro o `generate --name consulta_serasa`, depois o `--custom --name cron_reconsulta_de_credito`, com o SQL da Task 11 colado de volta.

Nunca renumere à mão. Depois migre o schema de teste. Com a G05 na `main`, o ajuste de `pg_cron` já estará no script.

Com a G05 na `main`, avalie mover `JANELA_DE_REUSO_DIAS`, `TETO_DE_TENTATIVAS` e `INTERVALO_ENTRE_TENTATIVAS_MS` para colunas da `regra_operacional`. Se fizer, é uma task à parte, avisada ao orquestrador. Não entra calada no gate.

- [ ] **Step 2: gate**

```bash
cd packages/api
bun --env-file=.env.test.local test --timeout 30000
bun run tsc
cd ../site && bun x tsc --noEmit
cd ../.. && bun x biome check <caminhos tocados por esta branch>
```

Expected:
- bateria verde;
- os dois `tsc` sem erro;
- biome sem erro nos caminhos tocados.

Na bateria, preste atenção nos testes de leitura do Hub, porque o cliente do cadastro manual agora tem jornada:
- `hub/`;
- `tests/casos-limite-do-wireframe.test.ts`.

Falha ali é comportamento a decidir, não teste a ajustar: pare e reporte.

- [ ] **Step 3: push e dados do PR ao orquestrador**

`git push -u origin feat/consulta-de-credito`. Não abra PR. Mande ao `dw-aprova-e1`:
- **título:** `feat(api): check credit with Serasa on hub registration and app onboarding`;
- **corpo:** entrega, como validar e as pendências:
  - (a) jurídico confirma a retenção de `consulta_serasa`;
  - (b) o termo de uso do app cita a consulta a bureau de crédito;
  - (c) credencial e contrato do Serasa;
  - (d) anonimização do CPF na eliminação, no módulo `titular/`;
  - (e) depende do site do PR `docs/spec-sem-admin` mandar `consentimento: true`.

---

## Self-review

- **Cobertura da spec:**
  - porta, mock e adapter → Task 2;
  - agregado e tabela → Tasks 3 a 5;
  - `ConsultarCredito` (reuso, janela, falha sem exceção, teto de tempo, FALHOU nunca reusada) → Task 6;
  - `AplicarResultadoDeCredito` (três resultados, bloqueio repetido, lead pela entidade) → Task 7;
  - notificações → Task 8;
  - Hub (consentimento, papéis inalterados, CPF repetido, responsável) → Task 9;
  - app → Task 10;
  - rotina e `pg_cron` → Task 11;
  - auditoria sem CPF → Task 6;
  - integração Serasa com skip → Task 2.
- **Fora, com registro:**
  - retenção e anonimização (módulo `titular/`);
  - colunas da G05;
  - telas `A14.x` (86e3an9t9 e 86e3cugk4).
- **Tipos:**
  - `ResultadoConsulta` (enum de `@credito/enums`) é a entrada do `AplicarResultadoDeCredito` e a saída do `ConsultarCredito` e do `CadastrarCliente`;
  - `ResultadoConsulta[veredito]` converte `'LIBERADO' | 'BLOQUEADO'` para o enum;
  - `pendentesVencidas(agora, { teto, intervaloMs, limite })` tem a mesma assinatura no abstrato, no Mock, no Drizzle e na rotina;
  - `relogioControlavel` e `BUREAU_MOCK_REGISTRY` vêm de `tests/support/credito.ts`.
