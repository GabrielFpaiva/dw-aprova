# Cliente e Lead — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar os agregados `Cliente` e `Lead`, com o escopo de visibilidade por papel, e ligar a jornada à pessoa que ela sempre deveria ter apontado.

**Architecture:** Dois agregados novos em `packages/api/src/cliente/` e `packages/api/src/lead/`, no mesmo molde de `jornada`: entidade com máquina de estados explícita, repositório abstrato com implementação mock e Drizzle, um usecase por arquivo estendendo `Handler`, e `registry.ts` fazendo o wiring. O escopo de quem enxerga quem mora no usecase, via `ExecutionContext`, nunca em policy SQL. `IniciarJornada` não é tocado: quem resolve CPF para cliente é um usecase novo.

**Tech Stack:** Bun, Hono, Drizzle sobre `pg`, `tsyringe-neo`, Zod 4, `bun test`, Supabase (Postgres + Auth + Storage).

**Spec:** `docs/superpowers/specs/2026-09-08-cliente-e-lead-design.md`

## Global Constraints

- **Domínio em português, infraestrutura em inglês.** `Cliente`, `EstadoLead`, `liberar()`, `motivoLiberacao`; mas `Handler`, `AggregateRoot`, `TestBed`, `registerAll`, `tables`. Texto para o usuário sempre em português.
- **Commits em inglês.** Nunca usar o trailer `Co-Authored-By` — há hook que bloqueia.
- **Teste antes da implementação** nas entidades e nos usecases.
- **Todo import de token de DI leva `// biome-ignore lint/style/useImportType`** com o motivo. Sem isso o `emitDecoratorMetadata` gera `Object` e a injeção quebra em runtime com `TypeInfo not known for "Object"`. Nem `tsc` nem `bun run lint` pegam.
- **O schema é das migrations do Drizzle.** Nada de criar ou alterar tabela pelo Studio. `supabase/migrations` fica vazio.
- **Postgres local na porta 5437.** Não usar 5432 nem 5433.
- **Toda tabela nova leva `.enableRLS()` sem policy** — é o que fecha o schema `public` para a Data API do Supabase.
- **Nenhum arquivo vem do repositório `Medscall/monorepo`.**
- **O gate de lint é `bun run lint` na raiz do repositório, e ele tem que sair com 0.** Um
  `biome check` escopado numa subpasta não é o mesmo check. Em particular,
  `assist/source/organizeImports` é diagnóstico de **erro** e reprova o CI por ordem de
  import — e os blocos de código deste plano **não estão garantidamente na ordem que o Biome
  quer**. Rode `bun x biome check --write` nos arquivos que criar e confirme com
  `bun run lint` antes de commitar; a ordem que o Biome impõe vence a ordem escrita aqui.
- **Todo teste com `TestBed` roda em `'integration'`, nunca em `'mock'`.** `registerAll` usa
  `container.registerSingleton` e `TestBed.reset()` começa com `if (this.mode === 'mock') return`,
  então em modo mock o repositório é o mesmo objeto em todos os `it` e o `Map` nunca é limpo —
  o estado vaza e os testes passam a depender da ordem. `'integration'` é também o único modo
  usado hoje no repositório (`IniciarJornada`, `ObterJornada`, `JornadaRepository`). Sempre
  passar `tables: TABELAS` e semear com `semearCorretores()`, ambos de `@test/support`.

## Antes da Task 1

Um worktree novo é uma cópia limpa e **não tem `node_modules`** — sem isso o `bun test`
falha com `Cannot find package 'reflect-metadata'`, que parece erro de código e não é.

```bash
export PATH="/Applications/Docker.app/Contents/Resources/bin:$HOME/.bun/bin:$PATH"
bun install
bun run stack:up          # Supabase local: Postgres na 5437, Studio na 54323
bun x nx run api:migrate:dev
```

**Nesta máquina, `bun` e `docker` não estão no PATH padrão** — daí o `export` acima. Sem o
`bun`, o teste falha com `Cannot find package 'reflect-metadata'`; sem o `docker`, o
`supabase start` falha com `LegacyDockerLifecycleInspectError: docker: command not found`,
mesmo com o Docker Desktop rodando. Os testes em si só precisam do `bun`: eles falam com o
Postgres pela porta 5437, não com o CLI do Docker.

Os comandos de teste deste plano rodam de dentro de `packages/api`, na forma
`cd packages/api && bun test <caminho>` — foi a forma verificada. `bun run test` na raiz roda
a suíte inteira via Nx.

## Estrutura de arquivos

```
packages/api/src/cliente/
  entities/       Cliente.ts  Cliente.test.ts  index.ts
  objects/        EscopoDeClientes.ts  EscopoDeClientes.test.ts  index.ts
  errors/         index.ts
  repositories/   ClienteRepository.ts  MockClienteRepository.ts
                  DrizzleClienteRepository.ts  ClienteRepository.test.ts  index.ts
  usecases/       IdentificarCliente.ts(+test)  ListarClientes.ts(+test)
                  ObterCliente.ts(+test)  index.ts
  handlers/       external.ts  internal.ts  index.ts
  registry.ts

packages/api/src/lead/
  entities/       Lead.ts  Lead.test.ts  index.ts
  enums/          EstadoLead.ts  index.ts
  errors/         index.ts
  repositories/   LeadRepository.ts  MockLeadRepository.ts
                  DrizzleLeadRepository.ts  LeadRepository.test.ts  index.ts
  usecases/       AbrirLead.ts(+test)  ListarLeads.ts(+test)  RegistrarContato.ts(+test)
                  LiberarContinuacao.ts(+test)  EncerrarSemPossibilidade.ts(+test)  index.ts
  handlers/       internal.ts  index.ts
  registry.ts

modificados:
  packages/api/src/shared/db/drizzle/schema/{cliente,lead,jornada,index}.ts
  packages/api/src/shared/db/drizzle/migrations/           (uma migration nova)
  packages/api/src/jornada/entities/Jornada.ts             (uma transição, um método)
  packages/api/src/jornada/entities/Jornada.test.ts
  packages/api/src/index.ts                                (registries e rotas)
```

## Uma correção à spec, feita durante o planejamento

A spec lista sete usecases e nenhum deles **cria** o lead. O lead nasce quando a jornada vai
para `BLOQUEADO_CORRETOR`, e a integração com o Serasa que produz esse bloqueio não existe
ainda — ou seja, sem um ponto de entrada o agregado nasce inalcançável. A Task 10 adiciona
`AbrirLead`, que é onde o fluxo do Serasa vai desembocar quando existir.

Segunda correção, na máquina de estados: `RECUPERADO` é alcançável a partir de qualquer estado
não terminal, e **só** pela `liberar()`, que exige motivo. `registrarContato()` recusa
`RECUPERADO` como destino. Exigir que o corretor clique por três estados antes de poder
destravar seria burocracia que nenhuma tela pede, e deixar `registrarContato` chegar lá abriria
um caminho para recuperar sem motivo — que é justamente o rastro que a regra exige.

---

### Task 1: Estados e entidade do `Lead`

**Files:**
- Create: `packages/api/src/lead/enums/EstadoLead.ts`
- Create: `packages/api/src/lead/enums/index.ts`
- Create: `packages/api/src/lead/errors/index.ts`
- Create: `packages/api/src/lead/entities/Lead.ts`
- Create: `packages/api/src/lead/entities/index.ts`
- Test: `packages/api/src/lead/entities/Lead.test.ts`

**Interfaces:**
- Consumes: `AggregateRoot` e `Id` de `@shared/entities` / `@shared/objects`; `BaseError` de `@shared/types/BaseError`.
- Produces: `EstadoLead`; `Lead.create({ clienteId })`, `Lead.restore(props: LeadProps)`, getters `estado`, `clienteId`, `motivoLiberacao`, `liberadoPor`, `liberadoEm`; métodos `registrarContato(destino: EstadoLead)`, `liberar({ motivo, usuarioId })`, `encerrarSemPossibilidade()`. `LeadProps = { id, clienteId, estado, motivoLiberacao, liberadoPor, liberadoEm }`. `DomainErrors = 'TRANSICAO_INVALIDA' | 'MOTIVO_OBRIGATORIO' | 'LIBERACAO_EXIGE_MOTIVO'`.

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/lead/entities/Lead.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { EstadoLead } from '@lead/enums'
import { BaseError } from '@shared/types/BaseError'
import { Lead } from './Lead'

const CLIENTE_ID = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novoLead = () => Lead.create({ clienteId: CLIENTE_ID })

const em = (estado: EstadoLead) => {
	const lead = novoLead()
	if (estado === EstadoLead.NOVO) return lead
	lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
	if (estado === EstadoLead.CONTATO_PENDENTE) return lead
	lead.registrarContato(EstadoLead.CONTATO_REALIZADO)
	if (estado === EstadoLead.CONTATO_REALIZADO) return lead
	lead.registrarContato(EstadoLead.EM_AVALIACAO)
	return lead
}

describe('Lead', () => {
	describe('create', () => {
		it('nasce em NOVO', () => {
			expect(novoLead().estado).toBe(EstadoLead.NOVO)
		})

		it('guarda o cliente', () => {
			expect(novoLead().clienteId.value).toBe(CLIENTE_ID)
		})

		it('nasce sem rastro de liberação', () => {
			const lead = novoLead()
			expect(lead.motivoLiberacao).toBeNull()
			expect(lead.liberadoPor).toBeNull()
			expect(lead.liberadoEm).toBeNull()
		})
	})

	describe('registrarContato', () => {
		it('percorre o fluxo até EM_AVALIACAO', () => {
			expect(em(EstadoLead.EM_AVALIACAO).estado).toBe(EstadoLead.EM_AVALIACAO)
		})

		it('recusa pular etapa', () => {
			const lead = novoLead()
			expect(() => lead.registrarContato(EstadoLead.EM_AVALIACAO)).toThrow(BaseError)
		})

		it('recusa levar a RECUPERADO, que exige motivo', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)

			let capturado: unknown
			try {
				lead.registrarContato(EstadoLead.RECUPERADO)
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('LIBERACAO_EXIGE_MOTIVO')
		})
	})

	describe('encerrarSemPossibilidade', () => {
		it('sai de qualquer etapa do fluxo', () => {
			for (const estado of [
				EstadoLead.NOVO,
				EstadoLead.CONTATO_PENDENTE,
				EstadoLead.CONTATO_REALIZADO,
				EstadoLead.EM_AVALIACAO,
			]) {
				const lead = em(estado)
				lead.encerrarSemPossibilidade()
				expect(lead.estado).toBe(EstadoLead.SEM_POSSIBILIDADE)
			}
		})

		it('é retomável, porque a decisão é sobre agora e não sobre sempre', () => {
			const lead = em(EstadoLead.CONTATO_REALIZADO)
			lead.encerrarSemPossibilidade()

			lead.registrarContato(EstadoLead.CONTATO_PENDENTE)

			expect(lead.estado).toBe(EstadoLead.CONTATO_PENDENTE)
		})
	})

	describe('liberar', () => {
		it('recupera o lead a partir de qualquer etapa', () => {
			const lead = em(EstadoLead.NOVO)
			lead.liberar({ motivo: 'Cliente quitou a dívida e apresentou comprovante', usuarioId: CORRETOR_ID })
			expect(lead.estado).toBe(EstadoLead.RECUPERADO)
		})

		it('guarda motivo, autor e data', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)
			lead.liberar({ motivo: 'Renda comprovada por fora', usuarioId: CORRETOR_ID })

			expect(lead.motivoLiberacao).toBe('Renda comprovada por fora')
			expect(lead.liberadoPor?.value).toBe(CORRETOR_ID)
			expect(lead.liberadoEm).toBeInstanceOf(Date)
		})

		it('recusa motivo vazio', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)

			let capturado: unknown
			try {
				lead.liberar({ motivo: '   ', usuarioId: CORRETOR_ID })
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
		})

		it('não deixa liberar duas vezes, para o rastro não ser reescrito', () => {
			const lead = em(EstadoLead.EM_AVALIACAO)
			lead.liberar({ motivo: 'Primeiro motivo', usuarioId: CORRETOR_ID })

			expect(() => lead.liberar({ motivo: 'Segundo motivo', usuarioId: CORRETOR_ID })).toThrow(BaseError)
			expect(lead.motivoLiberacao).toBe('Primeiro motivo')
		})

		it('não recupera quem foi encerrado sem passar por contato de novo', () => {
			const lead = em(EstadoLead.NOVO)
			lead.encerrarSemPossibilidade()

			expect(() => lead.liberar({ motivo: 'Mudou de ideia', usuarioId: CORRETOR_ID })).toThrow(BaseError)
		})
	})

	describe('restore', () => {
		it('volta com o rastro que estava gravado', () => {
			const liberadoEm = new Date('2026-09-08T12:00:00Z')
			const lead = Lead.restore({
				id: '7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f',
				clienteId: CLIENTE_ID,
				estado: EstadoLead.RECUPERADO,
				motivoLiberacao: 'Motivo gravado',
				liberadoPor: CORRETOR_ID,
				liberadoEm,
			})

			expect(lead.estado).toBe(EstadoLead.RECUPERADO)
			expect(lead.motivoLiberacao).toBe('Motivo gravado')
			expect(lead.liberadoEm).toEqual(liberadoEm)
		})
	})
})
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `cd packages/api && bun test src/lead/entities/Lead.test.ts`
Expected: FAIL — não resolve `@lead/enums` nem `./Lead`.

- [ ] **Step 3: Escrever os enums e os erros**

`packages/api/src/lead/enums/EstadoLead.ts`:

```ts
export enum EstadoLead {
	NOVO = 'NOVO',
	CONTATO_PENDENTE = 'CONTATO_PENDENTE',
	CONTATO_REALIZADO = 'CONTATO_REALIZADO',
	EM_AVALIACAO = 'EM_AVALIACAO',
	RECUPERADO = 'RECUPERADO',
	SEM_POSSIBILIDADE = 'SEM_POSSIBILIDADE',
}
```

`packages/api/src/lead/enums/index.ts`:

```ts
export * from './EstadoLead'
```

`packages/api/src/lead/errors/index.ts`:

```ts
export type DomainErrors = 'TRANSICAO_INVALIDA' | 'MOTIVO_OBRIGATORIO' | 'LIBERACAO_EXIGE_MOTIVO'

export type ApplicationErrors =
	| 'LEAD_NAO_ENCONTRADO'
	| 'LEAD_JA_ABERTO'
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'JORNADA_NAO_BLOQUEADA'
```

- [ ] **Step 4: Escrever a entidade**

`packages/api/src/lead/entities/Lead.ts`:

```ts
import { EstadoLead } from '@lead/enums'
import type { DomainErrors } from '@lead/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/**
 * RECUPERADO sai de qualquer etapa não terminal, e apenas pela `liberar()`, que exige
 * motivo. `registrarContato()` recusa esse destino de propósito: recuperar sem motivo é
 * exatamente o rastro que a regra de auditoria não abre mão.
 *
 * SEM_POSSIBILIDADE volta para CONTATO_PENDENTE porque a tela chama esse estado de "sem
 * possibilidade no momento" — é decisão sobre agora, não sobre sempre.
 */
const TRANSICOES: Record<EstadoLead, EstadoLead[]> = {
	[EstadoLead.NOVO]: [EstadoLead.CONTATO_PENDENTE, EstadoLead.RECUPERADO, EstadoLead.SEM_POSSIBILIDADE],
	[EstadoLead.CONTATO_PENDENTE]: [
		EstadoLead.CONTATO_REALIZADO,
		EstadoLead.RECUPERADO,
		EstadoLead.SEM_POSSIBILIDADE,
	],
	[EstadoLead.CONTATO_REALIZADO]: [
		EstadoLead.EM_AVALIACAO,
		EstadoLead.RECUPERADO,
		EstadoLead.SEM_POSSIBILIDADE,
	],
	[EstadoLead.EM_AVALIACAO]: [EstadoLead.RECUPERADO, EstadoLead.SEM_POSSIBILIDADE],
	[EstadoLead.RECUPERADO]: [],
	[EstadoLead.SEM_POSSIBILIDADE]: [EstadoLead.CONTATO_PENDENTE],
}

export interface LeadProps {
	id: string
	clienteId: string
	estado: EstadoLead
	motivoLiberacao: string | null
	liberadoPor: string | null
	liberadoEm: Date | null
}

export class Lead extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		private estadoAtual: EstadoLead,
		private motivo: string | null,
		private autor: Id | null,
		private quando: Date | null,
	) {
		super(id)
	}

	static create({ clienteId }: { clienteId: string }): Lead {
		return new Lead(new Id(), new Id(clienteId), EstadoLead.NOVO, null, null, null)
	}

	static restore(props: LeadProps): Lead {
		return new Lead(
			new Id(props.id),
			new Id(props.clienteId),
			props.estado,
			props.motivoLiberacao,
			props.liberadoPor ? new Id(props.liberadoPor) : null,
			props.liberadoEm,
		)
	}

	get estado(): EstadoLead {
		return this.estadoAtual
	}

	get motivoLiberacao(): string | null {
		return this.motivo
	}

	get liberadoPor(): Id | null {
		return this.autor
	}

	get liberadoEm(): Date | null {
		return this.quando
	}

	registrarContato(destino: EstadoLead): void {
		if (destino === EstadoLead.RECUPERADO) {
			throw new BaseError<DomainErrors>('LIBERACAO_EXIGE_MOTIVO')
		}
		this.transicionar(destino)
	}

	encerrarSemPossibilidade(): void {
		this.transicionar(EstadoLead.SEM_POSSIBILIDADE)
	}

	liberar({ motivo, usuarioId }: { motivo: string; usuarioId: string }): void {
		const limpo = motivo.trim()
		if (limpo.length === 0) {
			throw new BaseError<DomainErrors>('MOTIVO_OBRIGATORIO')
		}
		this.transicionar(EstadoLead.RECUPERADO)
		this.motivo = limpo
		this.autor = new Id(usuarioId)
		this.quando = new Date()
	}

	private transicionar(destino: EstadoLead): void {
		if (!TRANSICOES[this.estadoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA')
		}
		this.estadoAtual = destino
	}
}
```

`packages/api/src/lead/entities/index.ts`:

```ts
export * from './Lead'
```

- [ ] **Step 5: Rodar o teste e ver passar**

Run: `cd packages/api && bun test src/lead/entities/Lead.test.ts`
Expected: PASS, todos os casos.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/lead
git commit -m "feat(lead): add the Lead aggregate state machine"
```

---

### Task 2: Entidade `Cliente`

**Files:**
- Create: `packages/api/src/cliente/errors/index.ts`
- Create: `packages/api/src/cliente/entities/Cliente.ts`
- Create: `packages/api/src/cliente/entities/index.ts`
- Test: `packages/api/src/cliente/entities/Cliente.test.ts`

**Interfaces:**
- Consumes: `CPF` e `Id` de `@shared/objects`; `AggregateRoot`; `BaseError`.
- Produces: `Cliente.create({ cpf, corretorId? })`, `Cliente.restore(props: ClienteProps)`, getters `cpf: CPF`, `nome`, `email`, `telefone`, `corretorId: Id | null`; métodos `informarDados({ nome?, email?, telefone? })` e `atribuirCorretor(corretorId: string)`. `ClienteProps = { id, cpf, nome, email, telefone, corretorId }`. `DomainErrors = 'CLIENTE_JA_TEM_CORRETOR'`.

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/cliente/entities/Cliente.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { BaseError } from '@shared/types/BaseError'
import { Cliente } from './Cliente'

const CPF_VALIDO = '52998224725'
const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

describe('Cliente', () => {
	describe('create', () => {
		it('nasce só com o CPF, porque é só isso que o app sabe na primeira tela', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO })

			expect(cliente.cpf.value).toBe(CPF_VALIDO)
			expect(cliente.nome).toBeNull()
			expect(cliente.email).toBeNull()
			expect(cliente.telefone).toBeNull()
		})

		it('aceita CPF com máscara e guarda só os dígitos', () => {
			expect(Cliente.create({ cpf: '529.982.247-25' }).cpf.value).toBe(CPF_VALIDO)
		})

		it('recusa CPF inválido', () => {
			expect(() => Cliente.create({ cpf: '11111111111' })).toThrow(BaseError)
		})

		it('nasce sem corretor quando o link não traz código', () => {
			expect(Cliente.create({ cpf: CPF_VALIDO }).corretorId).toBeNull()
		})

		it('nasce na carteira do corretor quando o link traz código', () => {
			expect(Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID }).corretorId?.value).toBe(CORRETOR_ID)
		})
	})

	describe('informarDados', () => {
		it('preenche o que chegou e preserva o que não chegou', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO })

			cliente.informarDados({ nome: 'Maria Souza' })
			cliente.informarDados({ telefone: '83999990000' })

			expect(cliente.nome).toBe('Maria Souza')
			expect(cliente.telefone).toBe('83999990000')
			expect(cliente.email).toBeNull()
		})
	})

	describe('atribuirCorretor', () => {
		it('atribui quando a carteira está vazia', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO })
			cliente.atribuirCorretor(CORRETOR_ID)
			expect(cliente.corretorId?.value).toBe(CORRETOR_ID)
		})

		it('recusa trocar o dono, porque isso é redistribuição e é ação de administrador', () => {
			const cliente = Cliente.create({ cpf: CPF_VALIDO, corretorId: CORRETOR_ID })

			let capturado: unknown
			try {
				cliente.atribuirCorretor(OUTRO_CORRETOR)
			} catch (error) {
				capturado = error
			}

			expect((capturado as BaseError).code).toBe('CLIENTE_JA_TEM_CORRETOR')
			expect(cliente.corretorId?.value).toBe(CORRETOR_ID)
		})
	})
})
```

- [ ] **Step 2: Rodar o teste e ver falhar**

Run: `cd packages/api && bun test src/cliente/entities/Cliente.test.ts`
Expected: FAIL — `./Cliente` não existe.

- [ ] **Step 3: Escrever os erros e a entidade**

`packages/api/src/cliente/errors/index.ts`:

```ts
export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR'

export type ApplicationErrors = 'CLIENTE_NAO_ENCONTRADO'
```

`packages/api/src/cliente/entities/Cliente.ts`:

```ts
import type { DomainErrors } from '@cliente/errors'
import { AggregateRoot } from '@shared/entities'
import { CPF, Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface ClienteProps {
	id: string
	cpf: string
	nome: string | null
	email: string | null
	telefone: string | null
	corretorId: string | null
}

/**
 * A pessoa, do CPF em diante.
 *
 * Nome, e-mail e telefone nascem nulos porque o onboarding começa com o cliente digitando
 * só o CPF. Exigi-los na criação obrigaria a inventar um nome que ninguém informou.
 */
export class Cliente extends AggregateRoot {
	private constructor(
		id: Id,
		readonly cpf: CPF,
		private nomeAtual: string | null,
		private emailAtual: string | null,
		private telefoneAtual: string | null,
		private corretorAtual: Id | null,
	) {
		super(id)
	}

	static create({ cpf, corretorId }: { cpf: string; corretorId?: string | null }): Cliente {
		return new Cliente(new Id(), new CPF(cpf), null, null, null, corretorId ? new Id(corretorId) : null)
	}

	static restore(props: ClienteProps): Cliente {
		return new Cliente(
			new Id(props.id),
			new CPF(props.cpf),
			props.nome,
			props.email,
			props.telefone,
			props.corretorId ? new Id(props.corretorId) : null,
		)
	}

	get nome(): string | null {
		return this.nomeAtual
	}

	get email(): string | null {
		return this.emailAtual
	}

	get telefone(): string | null {
		return this.telefoneAtual
	}

	get corretorId(): Id | null {
		return this.corretorAtual
	}

	/** Os dados chegam aos poucos: no documento, na confirmação de identidade, no contato. */
	informarDados({ nome, email, telefone }: { nome?: string; email?: string; telefone?: string }): void {
		if (nome !== undefined) this.nomeAtual = nome
		if (email !== undefined) this.emailAtual = email
		if (telefone !== undefined) this.telefoneAtual = telefone
	}

	/**
	 * Só preenche carteira vazia. Trocar o dono é redistribuição, que é ação de
	 * administrador e não pode acontecer como efeito colateral de alguém abrir o app com
	 * um link de outro corretor.
	 */
	atribuirCorretor(corretorId: string): void {
		if (this.corretorAtual) {
			throw new BaseError<DomainErrors>('CLIENTE_JA_TEM_CORRETOR')
		}
		this.corretorAtual = new Id(corretorId)
	}
}
```

`packages/api/src/cliente/entities/index.ts`:

```ts
export * from './Cliente'
```

- [ ] **Step 4: Rodar o teste e ver passar**

Run: `cd packages/api && bun test src/cliente/entities/Cliente.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/cliente
git commit -m "feat(cliente): add the Cliente aggregate"
```

---

### Task 3: Schema, migration e a FK que faltava

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/cliente.ts`
- Create: `packages/api/src/shared/db/drizzle/schema/lead.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/jornada.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0004_*.sql` (gerada)

**Interfaces:**
- Consumes: `usuario` de `./usuario`.
- Produces: tabelas `cliente` e `lead` para os repositórios Drizzle das Tasks 4 e 5. Colunas de `cliente`: `id, cpf, nome, email, telefone, corretor_id, created_at, updated_at`. Colunas de `lead`: `id, cliente_id, estado, motivo_liberacao, liberado_por, liberado_em, created_at, updated_at`.

- [ ] **Step 1: Conferir se existe jornada órfã antes de criar a FK**

A constraint não sobe se houver `jornada.cliente_id` sem cliente correspondente. Como a
tabela `cliente` está sendo criada agora, **toda** jornada existente vira órfã.

Run: `bun run stack:up` e depois
`psql postgres://postgres:postgres@127.0.0.1:5437/postgres -c 'select count(*) from jornada;'`

Expected: `0` no ambiente local recém-criado.

Se vier diferente de zero — local ou em produção — **pare e reporte**. A FK precisa de uma
decisão sobre o dado existente (apagar as jornadas de teste, ou criar clientes para elas), e
essa decisão não é do executor deste plano.

- [ ] **Step 2: Escrever o schema do cliente**

`packages/api/src/shared/db/drizzle/schema/cliente.ts`:

```ts
import { index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * A pessoa, do CPF em diante. É a mesma linha desde a primeira tela do app até virar
 * cliente com conta — não existe migração de "lead" para "cliente".
 *
 * `cpf` é unique porque é a identidade da pessoa no sistema, e é o que `IdentificarCliente`
 * usa para decidir entre achar e criar.
 *
 * `corretor_id` é anulável: o link com código atribui na hora, e o link sem código depende
 * da distribuição padrão, que é de outra task. Cliente sem corretor é estado legítimo e a
 * lista do administrador precisa mostrá-lo.
 *
 * `enableRLS()` sem policy fecha a tabela para a Data API do Supabase, como em `usuario` e
 * `jornada`. O acesso é sempre pela API, com a service role.
 */
export const cliente = pgTable(
	'cliente',
	{
		id: uuid('id').primaryKey(),
		cpf: varchar('cpf', { length: 11 }).notNull().unique(),
		nome: varchar('nome', { length: 120 }),
		email: varchar('email', { length: 160 }),
		telefone: varchar('telefone', { length: 20 }),
		corretorId: uuid('corretor_id').references(() => usuario.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('cliente_corretor_id_idx').on(table.corretorId)],
).enableRLS()
```

- [ ] **Step 3: Escrever o schema do lead**

`packages/api/src/shared/db/drizzle/schema/lead.ts`:

```ts
import { index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { usuario } from './usuario'

/**
 * O acompanhamento comercial de um bloqueio.
 *
 * `cliente_id` é unique: o bloqueio só acontece saindo de CPF_INFORMADO e a jornada não
 * volta para lá, então a mesma pessoa não é bloqueada duas vezes.
 *
 * `motivo_liberacao`, `liberado_por` e `liberado_em` são o rastro que a regra de auditoria
 * exige enquanto `EventoAuditoria` não existe. `text` no motivo porque é texto livre que o
 * corretor escreve, e cortar em 255 seria arbitrário.
 */
export const lead = pgTable(
	'lead',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.unique()
			.references(() => cliente.id),
		estado: varchar('estado', { length: 24 }).notNull(),
		motivoLiberacao: text('motivo_liberacao'),
		liberadoPor: uuid('liberado_por').references(() => usuario.id),
		liberadoEm: timestamp('liberado_em', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('lead_estado_idx').on(table.estado)],
).enableRLS()
```

- [ ] **Step 4: Fechar a FK da jornada**

Em `packages/api/src/shared/db/drizzle/schema/jornada.ts`, adicionar o import e a referência.
Nenhuma outra linha muda.

```ts
import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
```

e a coluna passa de

```ts
		clienteId: uuid('cliente_id').notNull().unique(),
```

para

```ts
		clienteId: uuid('cliente_id')
			.notNull()
			.unique()
			.references(() => cliente.id),
```

Acrescentar ao comentário do topo do arquivo:

```
 * `cliente_id` aponta para `cliente` desde a migration 0004. Antes disso era uuid solto,
 * porque o agregado `Cliente` ainda não existia.
```

- [ ] **Step 5: Exportar as tabelas novas**

`packages/api/src/shared/db/drizzle/schema/index.ts`:

```ts
export * from './cliente'
export * from './jornada'
export * from './lead'
export * from './usuario'
```

- [ ] **Step 6: Gerar e aplicar a migration**

Run: `bun x nx run api:migrate:create`
Expected: cria `0004_<nome>.sql` com `CREATE TABLE "cliente"`, `CREATE TABLE "lead"`, os
`ALTER TABLE ... ENABLE ROW LEVEL SECURITY` e o `ALTER TABLE "jornada" ADD CONSTRAINT`
referenciando `cliente`.

Abrir o `.sql` gerado e conferir as três coisas antes de aplicar: as duas tabelas têm RLS
ligada, a FK da jornada está lá, e nenhuma tabela existente perdeu coluna.

Run: `bun x nx run api:migrate:dev`
Expected: aplica sem erro.

- [ ] **Step 7: Conferir que o banco ficou como o schema diz**

Run: `psql postgres://postgres:postgres@127.0.0.1:5437/postgres -c '\d lead' -c '\d cliente' -c '\d jornada'`
Expected: `lead.cliente_id` com FK para `cliente`, `cliente.cpf` unique, `jornada.cliente_id`
com FK para `cliente`, e RLS ligada nas três.

- [ ] **Step 8: Commit**

```bash
git add packages/api/src/shared/db/drizzle
git commit -m "feat(db): add cliente and lead tables, and tie jornada to cliente"
```

---

### Task 4: Escopo de visibilidade

**Files:**
- Create: `packages/api/src/cliente/objects/EscopoDeClientes.ts`
- Create: `packages/api/src/cliente/objects/index.ts`
- Test: `packages/api/src/cliente/objects/EscopoDeClientes.test.ts`

**Interfaces:**
- Consumes: `AuthenticatedUser` e `Papel` de `@shared/auth`.
- Produces: `type EscopoDeClientes = { tipo: 'TODOS' } | { tipo: 'CARTEIRA'; corretorId: string } | { tipo: 'NENHUM' }` e `escopoDe(usuario: AuthenticatedUser): EscopoDeClientes`. Consumido pelos repositórios (Tasks 5 e 6) e pelos usecases de listagem (Tasks 8 e 13).

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/cliente/objects/EscopoDeClientes.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import { escopoDe } from './EscopoDeClientes'

const usuario = (papel: Papel): AuthenticatedUser => ({
	id: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
	email: 'pessoa@dwimoveisjp.com.br',
	papel,
})

describe('escopoDe', () => {
	it('o administrador geral alcança todos', () => {
		expect(escopoDe(usuario(Papel.ADMIN_GERAL))).toEqual({ tipo: 'TODOS' })
	})

	it('o corretor alcança a própria carteira', () => {
		expect(escopoDe(usuario(Papel.CORRETOR))).toEqual({
			tipo: 'CARTEIRA',
			corretorId: '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f',
		})
	})

	it('o correspondente não alcança ninguém enquanto Negociacao não existe', () => {
		expect(escopoDe(usuario(Papel.CORRESPONDENTE))).toEqual({ tipo: 'NENHUM' })
	})

	it('o administrador de imóveis não alcança ninguém', () => {
		expect(escopoDe(usuario(Papel.ADMIN_IMOVEIS))).toEqual({ tipo: 'NENHUM' })
	})

	it('o cliente não alcança ninguém', () => {
		expect(escopoDe(usuario(Papel.CLIENTE))).toEqual({ tipo: 'NENHUM' })
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/cliente/objects/EscopoDeClientes.test.ts`
Expected: FAIL — `./EscopoDeClientes` não existe.

- [ ] **Step 3: Escrever o escopo**

`packages/api/src/cliente/objects/EscopoDeClientes.ts`:

```ts
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * Quem cada papel alcança na carteira.
 *
 * Fica num lugar só para `Interesse` e `Negociacao` reusarem em vez de recopiar o `if`, e
 * mora aqui — e não em policy SQL — porque a autorização do projeto tem uma fonte da
 * verdade só, que é o usecase.
 */
export type EscopoDeClientes =
	| { tipo: 'TODOS' }
	| { tipo: 'CARTEIRA'; corretorId: string }
	| { tipo: 'NENHUM' }

export function escopoDe(usuario: AuthenticatedUser): EscopoDeClientes {
	switch (usuario.papel) {
		case Papel.ADMIN_GERAL:
			return { tipo: 'TODOS' }
		case Papel.CORRETOR:
			return { tipo: 'CARTEIRA', corretorId: usuario.id }
		/**
		 * O correspondente deveria enxergar o cliente dentro dos processos atribuídos, e os
		 * agregados que definem "atribuído" — Negociacao e ProcessoCaixa — ainda não
		 * existem. Até lá alcança ninguém, em vez de a gente inventar a regra de outra task.
		 * É aqui que a mudança entra quando eles nascerem.
		 */
		default:
			return { tipo: 'NENHUM' }
	}
}
```

`packages/api/src/cliente/objects/index.ts`:

```ts
export * from './EscopoDeClientes'
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/api && bun test src/cliente/objects/EscopoDeClientes.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/cliente/objects
git commit -m "feat(cliente): add the visibility scope by role"
```

---

### Task 5: Repositórios do `Cliente`

**Files:**
- Create: `packages/api/tests/support/semear.ts`
- Modify: `packages/api/tests/support/index.ts`
- Create: `packages/api/src/cliente/repositories/ClienteRepository.ts`
- Create: `packages/api/src/cliente/repositories/MockClienteRepository.ts`
- Create: `packages/api/src/cliente/repositories/DrizzleClienteRepository.ts`
- Create: `packages/api/src/cliente/repositories/index.ts`
- Create: `packages/api/src/cliente/registry.ts`
- Test: `packages/api/src/cliente/repositories/ClienteRepository.test.ts`

**Interfaces:**
- Consumes: `Cliente` (Task 2), `EscopoDeClientes` (Task 4), tabela `cliente` (Task 3).
- Produces: `abstract class ClienteRepository` com `findById(id, tx?)`, `findByCpf(cpf, tx?)`, `findMany(escopo, tx?)`, `save(cliente, tx?)`. Usado pelas Tasks 7, 8 e 10. Também `TABELAS`, `CORRETOR_ID`, `OUTRO_CORRETOR` e `semearCorretores()` de `@test/support`, usados por todas as tasks de teste seguintes.

**Modo dos testes.** Todos os testes que tocam repositório ou usecase rodam em
`'integration'`, que é o único idioma do repositório — ver `IniciarJornada.test.ts`. Modo
`'mock'` não serve: `registerAll` registra singleton e `TestBed.reset()` retorna cedo quando o
modo é mock, então o `Map` do repositório nunca é limpo e o estado vaza entre os `it`.

- [ ] **Step 1: Criar o apoio de teste que as próximas tasks reusam**

`packages/api/tests/support/semear.ts`:

```ts
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'

export const CORRETOR_ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
export const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

/**
 * As tabelas que o `reset()` trunca, na ordem das dependentes para as dependências. O
 * TRUNCATE é CASCADE, então a ordem não é obrigatória — está explícita para quem lê.
 */
export const TABELAS = ['lead', 'jornada', 'cliente', 'usuario']

/**
 * `cliente.corretor_id` e `lead.liberado_por` têm FK para `usuario`, então todo teste que
 * grava carteira ou liberação precisa que esses dois existam de verdade.
 */
export async function semearCorretores(): Promise<void> {
	await db.insert(usuario).values([
		{
			id: CORRETOR_ID,
			nome: 'Corretor de Teste',
			email: 'corretor@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
		{
			id: OUTRO_CORRETOR,
			nome: 'Outro Corretor',
			email: 'outro@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
		},
	])
}
```

`packages/api/tests/support/index.ts`: acrescentar

```ts
export * from './semear'
```

- [ ] **Step 2: Escrever o teste de integração que falha**

`packages/api/src/cliente/repositories/ClienteRepository.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ClienteRepository } from './ClienteRepository'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

describe('ClienteRepository', () => {
	let testBed: TestBed
	let repository: ClienteRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('grava e lê pelo id', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.cpf.value).toBe(CPF_A)
	})

	it('acha pelo CPF, que é como o app identifica a pessoa', async () => {
		await repository.save(Cliente.create({ cpf: CPF_A }))

		expect((await repository.findByCpf(CPF_A))?.cpf.value).toBe(CPF_A)
	})

	it('acha pelo CPF mesmo quando vem com máscara', async () => {
		await repository.save(Cliente.create({ cpf: CPF_A }))

		expect((await repository.findByCpf('529.982.247-25'))?.cpf.value).toBe(CPF_A)
	})

	it('devolve null quando o CPF não tem cliente', async () => {
		expect(await repository.findByCpf(CPF_B)).toBeNull()
	})

	it('regrava o mesmo cliente sem duplicar', async () => {
		const cliente = Cliente.create({ cpf: CPF_A })
		await repository.save(cliente)

		cliente.informarDados({ nome: 'Maria Souza' })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.nome).toBe('Maria Souza')
		expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(1)
	})

	it('preserva a carteira na ida e na volta', async () => {
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await repository.save(cliente)

		expect((await repository.findById(cliente.id.value))?.corretorId?.value).toBe(CORRETOR_ID)
	})

	describe('findMany', () => {
		it('TODOS devolve a base inteira', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A }))
			await repository.save(Cliente.create({ cpf: CPF_B }))

			expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(2)
		})

		it('NENHUM devolve vazio sem nem consultar', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A }))

			expect(await repository.findMany({ tipo: 'NENHUM' })).toEqual([])
		})

		it('CARTEIRA devolve só quem é do corretor', async () => {
			await repository.save(Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID }))
			await repository.save(Cliente.create({ cpf: CPF_B }))

			const encontrados = await repository.findMany({ tipo: 'CARTEIRA', corretorId: CORRETOR_ID })

			expect(encontrados).toHaveLength(1)
			expect(encontrados[0]?.cpf.value).toBe(CPF_A)
		})
	})
})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd packages/api && bun test src/cliente/repositories/ClienteRepository.test.ts`
Expected: FAIL — `./ClienteRepository` e `@cliente/registry` não existem.

- [ ] **Step 4: Escrever o repositório abstrato**

`packages/api/src/cliente/repositories/ClienteRepository.ts`:

```ts
import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ClienteRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Cliente | null>
	abstract findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null>
	abstract findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente[]>
	abstract save(cliente: Cliente, tx?: Transaction): Promise<void>
}
```

- [ ] **Step 5: Escrever o mock**

`packages/api/src/cliente/repositories/MockClienteRepository.ts`:

```ts
import type { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import { injectable } from 'tsyringe-neo'
import { ClienteRepository } from './ClienteRepository'

@injectable()
export class MockClienteRepository extends ClienteRepository {
	private readonly registros = new Map<string, Cliente>()

	async findById(id: string): Promise<Cliente | null> {
		return this.registros.get(id) ?? null
	}

	async findByCpf(cpf: string): Promise<Cliente | null> {
		const procurado = cpf.replace(/\D/g, '')
		for (const cliente of this.registros.values()) {
			if (cliente.cpf.value === procurado) return cliente
		}
		return null
	}

	async findMany(escopo: EscopoDeClientes): Promise<Cliente[]> {
		const todos = [...this.registros.values()]
		if (escopo.tipo === 'NENHUM') return []
		if (escopo.tipo === 'TODOS') return todos
		return todos.filter(cliente => cliente.corretorId?.value === escopo.corretorId)
	}

	async save(cliente: Cliente): Promise<void> {
		this.registros.set(cliente.id.value, cliente)
	}
}
```

- [ ] **Step 6: Escrever o Drizzle**

`packages/api/src/cliente/repositories/DrizzleClienteRepository.ts`:

```ts
import { Cliente } from '@cliente/entities'
import type { EscopoDeClientes } from '@cliente/objects'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ClienteRepository } from './ClienteRepository'

type Row = typeof clienteTable.$inferSelect

const toEntity = (row: Row): Cliente =>
	Cliente.restore({
		id: row.id,
		cpf: row.cpf,
		nome: row.nome,
		email: row.email,
		telefone: row.telefone,
		corretorId: row.corretorId,
	})

@injectable()
export class DrizzleClienteRepository extends ClienteRepository {
	async findById(id: string, tx?: Transaction): Promise<Cliente | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(clienteTable).where(eq(clienteTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByCpf(cpf: string, tx?: Transaction): Promise<Cliente | null> {
		const conn = tx ?? db
		const [row] = await conn
			.select()
			.from(clienteTable)
			.where(eq(clienteTable.cpf, cpf.replace(/\D/g, '')))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Cliente[]> {
		/** Sem consulta: o banco não tem o que responder para quem não alcança ninguém. */
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db
		const query = conn.select().from(clienteTable)
		const rows =
			escopo.tipo === 'CARTEIRA'
				? await query.where(eq(clienteTable.corretorId, escopo.corretorId))
				: await query

		return rows.map(toEntity)
	}

	async save(entity: Cliente, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			nome: entity.nome,
			email: entity.email,
			telefone: entity.telefone,
			corretorId: entity.corretorId?.value ?? null,
			updatedAt: new Date(),
		}

		await conn
			.insert(clienteTable)
			.values({ id: entity.id.value, cpf: entity.cpf.value, ...valores })
			.onConflictDoUpdate({ target: clienteTable.id, set: valores })
	}
}
```

`packages/api/src/cliente/repositories/index.ts`:

```ts
export * from './ClienteRepository'
export * from './DrizzleClienteRepository'
export * from './MockClienteRepository'
```

- [ ] **Step 7: Criar o registry do agregado**

`packages/api/src/cliente/registry.ts`:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { ClienteRepository, DrizzleClienteRepository, MockClienteRepository } from './repositories'

const usecases: InstanceRegistry['mock'] = []

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ClienteRepository, instance: MockClienteRepository }, ...usecases],
	integration: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
	real: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
}
```

Os usecases entram nesta lista nas Tasks 7 e 8.

- [ ] **Step 8: Rodar e ver passar**

Run: `cd packages/api && bun test src/cliente/repositories/ClienteRepository.test.ts`
Expected: PASS. Se falhar por conexão, conferir que `bun run stack:up` está de pé e que a
`DATABASE_URL` aponta para a 5437.

- [ ] **Step 9: Commit**

```bash
git add packages/api/src/cliente
git commit -m "feat(cliente): add the Cliente repository, mock and Drizzle"
```

---

### Task 6: Repositórios do `Lead`

**Files:**
- Create: `packages/api/src/lead/repositories/LeadRepository.ts`
- Create: `packages/api/src/lead/repositories/MockLeadRepository.ts`
- Create: `packages/api/src/lead/repositories/DrizzleLeadRepository.ts`
- Create: `packages/api/src/lead/repositories/index.ts`
- Create: `packages/api/src/lead/registry.ts`
- Test: `packages/api/src/lead/repositories/LeadRepository.test.ts`

**Interfaces:**
- Consumes: `Lead` (Task 1), `EscopoDeClientes` (Task 4), tabelas `lead` e `cliente` (Task 3).
- Produces: `abstract class LeadRepository` com `findById(id, tx?)`, `findByClienteId(clienteId, tx?)`, `findMany(escopo, tx?)`, `save(lead, tx?)`. Usado pelas Tasks 10 a 13.

**Nota de modelagem:** o escopo do lead é o escopo do *cliente* dele — o corretor vê os leads
da própria carteira. Por isso `findMany` filtra por `cliente.corretor_id`, com join, e não por
uma coluna do próprio `lead`. Duplicar `corretor_id` no lead criaria a segunda fonte da verdade
que a redistribuição teria que manter em sincronia.

- [ ] **Step 1: Escrever o teste de integração que falha**

`packages/api/src/lead/repositories/LeadRepository.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { LeadRepository } from './LeadRepository'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

describe('LeadRepository', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const clienteSalvo = async (cpf: string, corretorId?: string) => {
		const cliente = Cliente.create({ cpf, corretorId })
		await clientes.save(cliente)
		return cliente
	}

	it('grava e lê pelo id', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		expect((await leads.findById(lead.id.value))?.estado).toBe(EstadoLead.NOVO)
	})

	it('acha pelo cliente', async () => {
		const cliente = await clienteSalvo(CPF_A)
		await leads.save(Lead.create({ clienteId: cliente.id.value }))

		expect((await leads.findByClienteId(cliente.id.value))?.clienteId.value).toBe(cliente.id.value)
	})

	it('preserva o rastro da liberação na ida e na volta', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		lead.liberar({ motivo: 'Comprovou renda por fora', usuarioId: CORRETOR_ID })
		await leads.save(lead)

		const lido = await leads.findById(lead.id.value)

		expect(lido?.estado).toBe(EstadoLead.RECUPERADO)
		expect(lido?.motivoLiberacao).toBe('Comprovou renda por fora')
		expect(lido?.liberadoPor?.value).toBe(CORRETOR_ID)
		expect(lido?.liberadoEm).toBeInstanceOf(Date)
	})

	it('regrava o mesmo lead sem duplicar', async () => {
		const cliente = await clienteSalvo(CPF_A)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)

		lead.registrarContato(EstadoLead.CONTATO_PENDENTE)
		await leads.save(lead)

		expect((await leads.findById(lead.id.value))?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
		expect(await leads.findMany({ tipo: 'TODOS' })).toHaveLength(1)
	})

	describe('findMany', () => {
		it('CARTEIRA devolve só os leads dos clientes do corretor', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			await leads.save(Lead.create({ clienteId: meu.id.value }))
			await leads.save(Lead.create({ clienteId: alheio.id.value }))

			const encontrados = await leads.findMany({ tipo: 'CARTEIRA', corretorId: CORRETOR_ID })

			expect(encontrados).toHaveLength(1)
			expect(encontrados[0]?.clienteId.value).toBe(meu.id.value)
		})

		it('TODOS devolve a fila inteira', async () => {
			const meu = await clienteSalvo(CPF_A, CORRETOR_ID)
			const alheio = await clienteSalvo(CPF_B, OUTRO_CORRETOR)
			await leads.save(Lead.create({ clienteId: meu.id.value }))
			await leads.save(Lead.create({ clienteId: alheio.id.value }))

			expect(await leads.findMany({ tipo: 'TODOS' })).toHaveLength(2)
		})

		it('NENHUM devolve vazio', async () => {
			const cliente = await clienteSalvo(CPF_A, CORRETOR_ID)
			await leads.save(Lead.create({ clienteId: cliente.id.value }))

			expect(await leads.findMany({ tipo: 'NENHUM' })).toEqual([])
		})
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/lead/repositories/LeadRepository.test.ts`
Expected: FAIL — `./LeadRepository` não existe.

- [ ] **Step 3: Escrever o repositório abstrato**

`packages/api/src/lead/repositories/LeadRepository.ts`:

```ts
import type { EscopoDeClientes } from '@cliente/objects'
import type { Lead } from '@lead/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class LeadRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Lead | null>
	abstract findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null>
	abstract findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead[]>
	abstract save(lead: Lead, tx?: Transaction): Promise<void>
}
```

- [ ] **Step 4: Escrever o mock**

`packages/api/src/lead/repositories/MockLeadRepository.ts`:

```ts
import type { EscopoDeClientes } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Lead } from '@lead/entities'
import { injectable } from 'tsyringe-neo'
import { LeadRepository } from './LeadRepository'

/**
 * O escopo do lead é o escopo do cliente dele, e o mock não tem join — então ele pergunta ao
 * repositório de cliente, que é a mesma pergunta que o `INNER JOIN` do Drizzle faz. Guardar
 * o corretor aqui dentro seria uma segunda cópia da carteira, capaz de discordar da primeira.
 */
@injectable()
export class MockLeadRepository extends LeadRepository {
	private readonly registros = new Map<string, Lead>()

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	async findById(id: string): Promise<Lead | null> {
		return this.registros.get(id) ?? null
	}

	async findByClienteId(clienteId: string): Promise<Lead | null> {
		for (const lead of this.registros.values()) {
			if (lead.clienteId.value === clienteId) return lead
		}
		return null
	}

	async findMany(escopo: EscopoDeClientes): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []

		const todos = [...this.registros.values()]
		if (escopo.tipo === 'TODOS') return todos

		const daCarteira: Lead[] = []
		for (const lead of todos) {
			const cliente = await this.clienteRepository.findById(lead.clienteId.value)
			if (cliente?.corretorId?.value === escopo.corretorId) daCarteira.push(lead)
		}
		return daCarteira
	}

	async save(lead: Lead): Promise<void> {
		this.registros.set(lead.id.value, lead)
	}
}
```

O `MockLeadRepository` depende do `ClienteRepository`, então o registry do lead sozinho não o
resolve — quem usar o modo `mock` precisa registrar os dois, como o teste da Task 6 faz ao
passar os dois registries.

- [ ] **Step 5: Escrever o Drizzle**

`packages/api/src/lead/repositories/DrizzleLeadRepository.ts`:

```ts
import type { EscopoDeClientes } from '@cliente/objects'
import { Lead } from '@lead/entities'
import type { EstadoLead } from '@lead/enums'
import { db } from '@shared/db/drizzle'
import { cliente as clienteTable, lead as leadTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { LeadRepository } from './LeadRepository'

type Row = typeof leadTable.$inferSelect

const toEntity = (row: Row): Lead =>
	Lead.restore({
		id: row.id,
		clienteId: row.clienteId,
		estado: row.estado as EstadoLead,
		motivoLiberacao: row.motivoLiberacao,
		liberadoPor: row.liberadoPor,
		liberadoEm: row.liberadoEm,
	})

@injectable()
export class DrizzleLeadRepository extends LeadRepository {
	async findById(id: string, tx?: Transaction): Promise<Lead | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(leadTable).where(eq(leadTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByClienteId(clienteId: string, tx?: Transaction): Promise<Lead | null> {
		const conn = tx ?? db
		const [row] = await conn.select().from(leadTable).where(eq(leadTable.clienteId, clienteId)).limit(1)
		return row ? toEntity(row) : null
	}

	async findMany(escopo: EscopoDeClientes, tx?: Transaction): Promise<Lead[]> {
		if (escopo.tipo === 'NENHUM') return []

		const conn = tx ?? db

		if (escopo.tipo === 'TODOS') {
			const rows = await conn.select().from(leadTable)
			return rows.map(toEntity)
		}

		/** O escopo do lead é o do cliente dele: o filtro vem do join, não de coluna própria. */
		const rows = await conn
			.select({ lead: leadTable })
			.from(leadTable)
			.innerJoin(clienteTable, eq(clienteTable.id, leadTable.clienteId))
			.where(eq(clienteTable.corretorId, escopo.corretorId))

		return rows.map(row => toEntity(row.lead))
	}

	async save(entity: Lead, tx?: Transaction): Promise<void> {
		const conn = tx ?? db
		const valores = {
			estado: entity.estado,
			motivoLiberacao: entity.motivoLiberacao,
			liberadoPor: entity.liberadoPor?.value ?? null,
			liberadoEm: entity.liberadoEm,
			updatedAt: new Date(),
		}

		await conn
			.insert(leadTable)
			.values({ id: entity.id.value, clienteId: entity.clienteId.value, ...valores })
			.onConflictDoUpdate({ target: leadTable.id, set: valores })
	}
}
```

`packages/api/src/lead/repositories/index.ts`:

```ts
export * from './DrizzleLeadRepository'
export * from './LeadRepository'
export * from './MockLeadRepository'
```

- [ ] **Step 6: Criar o registry do lead**

`packages/api/src/lead/registry.ts`:

```ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleLeadRepository, LeadRepository, MockLeadRepository } from './repositories'

const usecases: InstanceRegistry['mock'] = []

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: LeadRepository, instance: MockLeadRepository }, ...usecases],
	integration: [{ token: LeadRepository, instance: DrizzleLeadRepository }, ...usecases],
	real: [{ token: LeadRepository, instance: DrizzleLeadRepository }, ...usecases],
}
```

Os usecases entram nas Tasks 10 a 13.

- [ ] **Step 7: Rodar e ver passar**

Run: `cd packages/api && bun test src/lead/repositories/LeadRepository.test.ts`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/api/src/lead
git commit -m "feat(lead): add the Lead repository, mock and Drizzle"
```

---

### Task 7: `IdentificarCliente`

**Files:**
- Create: `packages/api/src/cliente/usecases/IdentificarCliente.ts`
- Create: `packages/api/src/cliente/usecases/index.ts`
- Modify: `packages/api/src/cliente/registry.ts`
- Test: `packages/api/src/cliente/usecases/IdentificarCliente.test.ts`

**Interfaces:**
- Consumes: `ClienteRepository` (Task 5), `Cliente` (Task 2).
- Produces: `IdentificarCliente`, `publico = true`. Entrada `{ cpf: string; codigoCorretor?: string }`, saída `{ clienteId: string }`.

**Nota:** o `codigoCorretor` é o código permanente do corretor que vem no link. Resolvê-lo
para um `usuario` é da task de equipe, que ainda não existe — então este usecase aceita o
campo, valida o formato e **ignora**, com o ponto de extensão marcado. Aceitar agora evita
mudar o contrato do app depois; resolver agora seria implementar a task de outra pessoa.

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/cliente/usecases/IdentificarCliente.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { semearCorretores, TABELAS, TestBed } from '@test/support'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { IdentificarCliente } from './IdentificarCliente'

const CPF_VALIDO = '52998224725'

describe('IdentificarCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let identificarCliente: IdentificarCliente

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		identificarCliente = testBed.resolve(IdentificarCliente)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria o cliente quando o CPF é novo', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect((await repository.findById(clienteId))?.cpf.value).toBe(CPF_VALIDO)
	})

	it('aceita CPF com máscara', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: '529.982.247-25' })

		expect((await repository.findById(clienteId))?.cpf.value).toBe(CPF_VALIDO)
	})

	it('devolve o mesmo cliente quando o CPF já existe', async () => {
		const primeiro = await identificarCliente.execute({ cpf: CPF_VALIDO })
		const segundo = await identificarCliente.execute({ cpf: CPF_VALIDO })

		expect(segundo.clienteId).toBe(primeiro.clienteId)
	})

	it('não cria um segundo cliente para o mesmo CPF', async () => {
		await identificarCliente.execute({ cpf: CPF_VALIDO })
		await identificarCliente.execute({ cpf: '529.982.247-25' })

		expect(await repository.findMany({ tipo: 'TODOS' })).toHaveLength(1)
	})

	it('recusa CPF inválido', async () => {
		const { error } = await tryCatchAsync(() => identificarCliente.execute({ cpf: '11111111111' }))

		expect(error).not.toBeNull()
	})

	it('roda sem sessão, porque acontece antes de existir conta', async () => {
		const { error } = await tryCatchAsync(() => identificarCliente.execute({ cpf: CPF_VALIDO }, {}))

		expect(error).toBeNull()
	})

	it('não troca o dono de quem já tem carteira', async () => {
		const { clienteId } = await identificarCliente.execute({ cpf: CPF_VALIDO })
		const antes = (await repository.findById(clienteId))?.corretorId?.value ?? null

		await identificarCliente.execute({ cpf: CPF_VALIDO, codigoCorretor: 'ABC123' })

		expect((await repository.findById(clienteId))?.corretorId?.value ?? null).toBe(antes)
	})
})
```

`tryCatchAsync` devolve `{ data: T; error: null }` no sucesso e `{ data: null; error: unknown }`
na falha, então `expect(error).toBeNull()` é a asserção certa para o caso que roda sem sessão.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/cliente/usecases/IdentificarCliente.test.ts`
Expected: FAIL — `./IdentificarCliente` não existe.

- [ ] **Step 3: Escrever o usecase**

`packages/api/src/cliente/usecases/IdentificarCliente.ts`:

```ts
import { Cliente } from '@cliente/entities'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { CPFSchema } from '@shared/objects'

export const IdentificarClienteInputSchema = z.object({
	cpf: CPFSchema,
	/** Código permanente do corretor, quando o cliente chegou por um link atribuído. */
	codigoCorretor: z.string().min(1).max(16).optional(),
})

export const IdentificarClienteOutputSchema = z.object({
	clienteId: z.string(),
})

/**
 * CPF entra, cliente sai — acha ou cria.
 *
 * É o passo que faltava para `IniciarJornada` receber um `clienteId` que alguém gerou. Fica
 * separado dele de propósito: juntar as duas chamadas numa só mudaria o contrato do agregado
 * `jornada`, e essa é decisão de quem construir o app.
 *
 * Quando o CPF já tem cliente, devolve o existente sem alterar nada — inclusive o código do
 * corretor é ignorado se a pessoa já tem carteira, porque trocar o dono de um cliente é
 * redistribuição, ação de administrador, e não efeito colateral de abrir o app.
 */
@injectable()
export class IdentificarCliente extends Handler<
	typeof IdentificarClienteInputSchema,
	typeof IdentificarClienteOutputSchema
> {
	readonly name = 'identificar_cliente'
	/** Roda antes de existir conta: o cliente só informa o CPF no app. */
	override readonly publico = true
	readonly inputSchema = IdentificarClienteInputSchema
	readonly outputSchema = IdentificarClienteOutputSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const existente = await this.clienteRepository.findByCpf(input.cpf, transaction)

			if (existente) {
				return { clienteId: existente.id.value }
			}

			/**
			 * `codigoCorretor` ainda não vira corretor: resolver o código para um `usuario`
			 * é da task de equipe. O campo é aceito para o contrato do app não mudar depois,
			 * e é aqui que a resolução entra quando `Usuario` existir.
			 */
			const cliente = Cliente.create({ cpf: input.cpf })
			await this.clienteRepository.save(cliente, transaction)

			return { clienteId: cliente.id.value }
		})
	}
}
```

`packages/api/src/cliente/usecases/index.ts`:

```ts
export * from './IdentificarCliente'
```

- [ ] **Step 4: Registrar o usecase**

Em `packages/api/src/cliente/registry.ts`, trocar a lista vazia por:

```ts
import { IdentificarCliente } from './usecases'

const usecases = [{ token: IdentificarCliente, instance: IdentificarCliente }]
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/cliente/usecases/IdentificarCliente.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/cliente
git commit -m "feat(cliente): identify a client by CPF, finding or creating"
```

---

### Task 8: `ListarClientes` e `ObterCliente`

**Files:**
- Create: `packages/api/src/cliente/usecases/ListarClientes.ts`
- Create: `packages/api/src/cliente/usecases/ObterCliente.ts`
- Modify: `packages/api/src/cliente/usecases/index.ts`
- Modify: `packages/api/src/cliente/registry.ts`
- Test: `packages/api/src/cliente/usecases/ListarClientes.test.ts`
- Test: `packages/api/src/cliente/usecases/ObterCliente.test.ts`

**Interfaces:**
- Consumes: `ClienteRepository`, `escopoDe` (Task 4).
- Produces: `ListarClientes` — entrada `{}`, saída `{ clientes: Array<{ id, cpf, nome, email, telefone, corretorId }> }`. `ObterCliente` — entrada `{ id: string }`, saída do mesmo formato de um item, e erro `CLIENTE_NAO_ENCONTRADO`.

- [ ] **Step 1: Escrever os testes que falham**

`packages/api/src/cliente/usecases/ListarClientes.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ListarClientes } from './ListarClientes'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'pessoa@dwimoveisjp.com.br', papel },
})

describe('ListarClientes', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let listarClientes: ListarClientes

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		listarClientes = testBed.resolve(ListarClientes)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		await repository.save(Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID }))
		await repository.save(Cliente.create({ cpf: CPF_B, corretorId: OUTRO_CORRETOR }))
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador geral vê todos', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.ADMIN_GERAL))

		expect(clientes).toHaveLength(2)
	})

	it('o corretor vê só a própria carteira', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.CORRETOR))

		expect(clientes).toHaveLength(1)
		expect(clientes[0]?.cpf).toBe(CPF_A)
	})

	it('o correspondente vê vazio enquanto Negociacao não existe', async () => {
		const { clientes } = await listarClientes.execute({}, como(Papel.CORRESPONDENTE))

		expect(clientes).toEqual([])
	})

	it('o administrador de imóveis é barrado antes de chegar ao domínio', async () => {
		const { error } = await tryCatchAsync(() => listarClientes.execute({}, como(Papel.ADMIN_IMOVEIS)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('sem sessão não passa', async () => {
		const { error } = await tryCatchAsync(() => listarClientes.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
```

`packages/api/src/cliente/usecases/ObterCliente.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ObterCliente } from './ObterCliente'

const CPF_A = '52998224725'

const como = (papel: Papel, id = CORRETOR_ID): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'pessoa@dwimoveisjp.com.br', papel },
})

describe('ObterCliente', () => {
	let testBed: TestBed
	let repository: ClienteRepository
	let obterCliente: ObterCliente
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		repository = testBed.resolve(ClienteRepository)
		obterCliente = testBed.resolve(ObterCliente)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await repository.save(cliente)
		clienteId = cliente.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve o cliente da própria carteira', async () => {
		const cliente = await obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR))

		expect(cliente.cpf).toBe(CPF_A)
	})

	it('o administrador geral alcança qualquer um', async () => {
		const cliente = await obterCliente.execute({ id: clienteId }, como(Papel.ADMIN_GERAL))

		expect(cliente.id).toBe(clienteId)
	})

	it('o corretor não alcança carteira alheia, e o erro não revela que o cliente existe', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRETOR, OUTRO_CORRETOR)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('o correspondente não alcança ninguém, com o mesmo erro', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: clienteId }, como(Papel.CORRESPONDENTE)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('id que não existe dá o mesmo erro', async () => {
		const { error } = await tryCatchAsync(() =>
			obterCliente.execute({ id: '00000000-0000-4000-8000-000000000000' }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/cliente/usecases`
Expected: FAIL nos dois arquivos novos.

- [ ] **Step 3: Escrever `ListarClientes`**

`packages/api/src/cliente/usecases/ListarClientes.ts`:

```ts
import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarClientesInputSchema = z.object({})

export const ClienteResumoSchema = z.object({
	id: z.string(),
	cpf: z.string(),
	nome: z.string().nullable(),
	email: z.string().nullable(),
	telefone: z.string().nullable(),
	corretorId: z.string().nullable(),
})

export const ListarClientesOutputSchema = z.object({
	clientes: z.array(ClienteResumoSchema),
})

@injectable()
export class ListarClientes extends Handler<
	typeof ListarClientesInputSchema,
	typeof ListarClientesOutputSchema
> {
	readonly name = 'listar_clientes'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarClientesInputSchema
	readonly outputSchema = ListarClientesOutputSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/** `autorizar` já garantiu que existe usuário; o `!` documenta isso sem repetir a checagem. */
		const escopo = escopoDe(ctx.usuario!)
		const clientes = await this.clienteRepository.findMany(escopo, ctx.tx)

		return {
			clientes: clientes.map(cliente => ({
				id: cliente.id.value,
				cpf: cliente.cpf.value,
				nome: cliente.nome,
				email: cliente.email,
				telefone: cliente.telefone,
				corretorId: cliente.corretorId?.value ?? null,
			})),
		}
	}
}
```

O `ctx.usuario!` foi verificado contra o Biome deste repositório: `noNonNullAssertion` não
dispara, e `bun run lint` ainda filtra por `--diagnostic-level=error`. Não precisa de guarda.

- [ ] **Step 4: Escrever `ObterCliente`**

`packages/api/src/cliente/usecases/ObterCliente.ts`:

```ts
import type { ApplicationErrors } from '@cliente/errors'
import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { ClienteResumoSchema } from './ListarClientes'

export const ObterClienteInputSchema = z.object({
	id: z.uuid(),
})

@injectable()
export class ObterCliente extends Handler<typeof ObterClienteInputSchema, typeof ClienteResumoSchema> {
	readonly name = 'obter_cliente'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ObterClienteInputSchema
	readonly outputSchema = ClienteResumoSchema

	constructor(private readonly clienteRepository: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDe(ctx.usuario!)
		const cliente = await this.clienteRepository.findById(input.id, ctx.tx)

		/**
		 * Fora do escopo responde o mesmo que não existe. Distinguir os dois casos contaria a
		 * um corretor que aquele CPF é cliente de outro — vazamento por mensagem de erro.
		 */
		const alcanca =
			cliente !== null &&
			(escopo.tipo === 'TODOS' ||
				(escopo.tipo === 'CARTEIRA' && cliente.corretorId?.value === escopo.corretorId))

		if (!alcanca) {
			throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
		}

		return {
			id: cliente.id.value,
			cpf: cliente.cpf.value,
			nome: cliente.nome,
			email: cliente.email,
			telefone: cliente.telefone,
			corretorId: cliente.corretorId?.value ?? null,
		}
	}
}
```

- [ ] **Step 5: Exportar e registrar**

`packages/api/src/cliente/usecases/index.ts`:

```ts
export * from './IdentificarCliente'
export * from './ListarClientes'
export * from './ObterCliente'
```

Em `packages/api/src/cliente/registry.ts`:

```ts
import { IdentificarCliente, ListarClientes, ObterCliente } from './usecases'

const usecases = [
	{ token: IdentificarCliente, instance: IdentificarCliente },
	{ token: ListarClientes, instance: ListarClientes },
	{ token: ObterCliente, instance: ObterCliente },
]
```

- [ ] **Step 6: Rodar e ver passar**

Run: `cd packages/api && bun test src/cliente`
Expected: PASS em tudo do agregado.

- [ ] **Step 7: Commit**

```bash
git add packages/api/src/cliente
git commit -m "feat(cliente): list and read clients within the caller's scope"
```

---

### Task 9: A transição que falta na `Jornada`

**Files:**
- Modify: `packages/api/src/jornada/entities/Jornada.ts`
- Test: `packages/api/src/jornada/entities/Jornada.test.ts`

**Interfaces:**
- Produces: `Jornada.liberadaPeloCorretor()`, que leva de `BLOQUEADO_CORRETOR` para `PODE_CONTINUAR`. Usado pela Task 12.

**Este é o único ponto do plano que toca o agregado `jornada`.** A mudança é aditiva: nenhuma
transição existente muda, nenhum estado de passagem é dividido, nenhum comportamento atual
quebra. O PR precisa dizer isso no corpo.

- [ ] **Step 1: Escrever o teste que falha**

Acrescentar a `packages/api/src/jornada/entities/Jornada.test.ts`, dentro do `describe('Jornada')`:

```ts
	describe('liberação pelo corretor', () => {
		it('devolve o bloqueado para a confirmação de identidade', () => {
			const j = novaJornada()
			j.serasaBloqueou()

			j.liberadaPeloCorretor()

			expect(j.estado).toBe(EstadoJornada.PODE_CONTINUAR)
		})

		it('a tela volta a ser a da identidade', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			j.liberadaPeloCorretor()

			expect(j.telaAtual()).toBe(TelaId.IDENTIDADE_INTRO)
		})

		it('não libera quem não está bloqueado', () => {
			const j = novaJornada()

			expect(() => j.liberadaPeloCorretor()).toThrow(BaseError)
		})

		it('não libera duas vezes', () => {
			const j = novaJornada()
			j.serasaBloqueou()
			j.liberadaPeloCorretor()

			expect(() => j.liberadaPeloCorretor()).toThrow(BaseError)
		})
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/jornada/entities/Jornada.test.ts`
Expected: FAIL — `liberadaPeloCorretor is not a function`.

- [ ] **Step 3: Abrir a transição**

Em `packages/api/src/jornada/entities/Jornada.ts`, no mapa `TRANSICOES`, trocar

```ts
	[EstadoJornada.BLOQUEADO_CORRETOR]: [],
```

por

```ts
	[EstadoJornada.BLOQUEADO_CORRETOR]: [EstadoJornada.PODE_CONTINUAR],
```

- [ ] **Step 4: Adicionar o método**

Logo depois de `serasaBloqueou()`:

```ts
	/**
	 * O corretor destravou a continuação na mão, com motivo obrigatório registrado no lead.
	 *
	 * Não existe caminho automático de volta do bloqueio: o Serasa não é consultado de novo.
	 * A decisão é de uma pessoa, e o rastro dela mora no agregado `Lead`.
	 */
	liberadaPeloCorretor(): void {
		this.transicionar(EstadoJornada.PODE_CONTINUAR)
	}
```

- [ ] **Step 5: Rodar a suíte inteira da jornada**

Run: `cd packages/api && bun test src/jornada`
Expected: PASS, inclusive os testes antigos. Se algum teste antigo afirmava que
`BLOQUEADO_CORRETOR` não sai para lugar nenhum, ele precisa ser atualizado — e a atualização
precisa aparecer no corpo do commit.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/jornada
git commit -m "feat(jornada): let a blocked journey be released by the broker"
```

---

### Task 10: `AbrirLead`

**Files:**
- Create: `packages/api/src/lead/usecases/AbrirLead.ts`
- Create: `packages/api/src/lead/usecases/index.ts`
- Modify: `packages/api/src/lead/registry.ts`
- Test: `packages/api/src/lead/usecases/AbrirLead.test.ts`

**Interfaces:**
- Consumes: `LeadRepository` (Task 6), `ClienteRepository` (Task 5), `JornadaRepository` de `@jornada/repositories`.
- Produces: `AbrirLead` — entrada `{ clienteId: string }`, saída `{ leadId: string }`. Erros `CLIENTE_NAO_ENCONTRADO`, `JORNADA_NAO_BLOQUEADA`, `LEAD_JA_ABERTO`.

**Por que injetar `JornadaRepository` direto:** o lead só existe para uma jornada bloqueada, e
verificar isso exige ler a jornada. A alternativa seria criar um usecase novo dentro de
`@jornada`, o que mexeria mais no agregado de outra pessoa do que uma linha de construtor.

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/lead/usecases/AbrirLead.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Jornada } from '@jornada/entities'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { AbrirLead } from './AbrirLead'

const CPF_A = '52998224725'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('AbrirLead', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let abrirLead: AbrirLead
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		jornadas = testBed.resolve(JornadaRepository)
		abrirLead = testBed.resolve(AbrirLead)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	const jornadaBloqueada = async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)
	}

	it('abre o lead em NOVO para quem foi bloqueado', async () => {
		await jornadaBloqueada()

		const { leadId } = await abrirLead.execute({ clienteId }, como(Papel.ADMIN_GERAL))

		expect((await leads.findById(leadId))?.estado).toBe(EstadoLead.NOVO)
	})

	it('recusa cliente que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			abrirLead.execute({ clienteId: '00000000-0000-4000-8000-000000000000' }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
	})

	it('recusa quem não está bloqueado', async () => {
		const jornada = Jornada.create({ clienteId })
		jornada.serasaLiberou()
		await jornadas.save(jornada)

		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.ADMIN_GERAL)))

		expect((error as BaseError).code).toBe('JORNADA_NAO_BLOQUEADA')
	})

	it('recusa cliente que nem começou a jornada', async () => {
		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.ADMIN_GERAL)))

		expect((error as BaseError).code).toBe('JORNADA_NAO_BLOQUEADA')
	})

	it('recusa abrir o segundo lead para o mesmo cliente', async () => {
		await jornadaBloqueada()
		await abrirLead.execute({ clienteId }, como(Papel.ADMIN_GERAL))

		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.ADMIN_GERAL)))

		expect((error as BaseError).code).toBe('LEAD_JA_ABERTO')
	})

	it('o correspondente não abre lead', async () => {
		await jornadaBloqueada()

		const { error } = await tryCatchAsync(() => abrirLead.execute({ clienteId }, como(Papel.CORRESPONDENTE)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/lead/usecases/AbrirLead.test.ts`
Expected: FAIL — `./AbrirLead` não existe.

- [ ] **Step 3: Escrever o usecase**

`packages/api/src/lead/usecases/AbrirLead.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AbrirLeadInputSchema = z.object({
	clienteId: z.uuid(),
})

export const AbrirLeadOutputSchema = z.object({
	leadId: z.string(),
})

/**
 * Abre o acompanhamento comercial de quem foi bloqueado na simulação.
 *
 * Hoje é chamado pelo Hub. Quando a integração com o Serasa existir, é aqui que o bloqueio
 * vai desembocar — o lead nasce do mesmo evento que trava a jornada.
 */
@injectable()
export class AbrirLead extends Handler<typeof AbrirLeadInputSchema, typeof AbrirLeadOutputSchema> {
	readonly name = 'abrir_lead'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR] as const
	readonly inputSchema = AbrirLeadInputSchema
	readonly outputSchema = AbrirLeadOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly clienteRepository: ClienteRepository,
		private readonly jornadaRepository: JornadaRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const cliente = await this.clienteRepository.findById(input.clienteId, transaction)
			if (!cliente) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
			}

			const jornada = await this.jornadaRepository.findByClienteId(input.clienteId, transaction)
			if (jornada?.estado !== EstadoJornada.BLOQUEADO_CORRETOR) {
				throw new BaseError<ApplicationErrors>('JORNADA_NAO_BLOQUEADA')
			}

			const existente = await this.leadRepository.findByClienteId(input.clienteId, transaction)
			if (existente) {
				throw new BaseError<ApplicationErrors>('LEAD_JA_ABERTO')
			}

			const lead = Lead.create({ clienteId: input.clienteId })
			await this.leadRepository.save(lead, transaction)

			return { leadId: lead.id.value }
		})
	}
}
```

`packages/api/src/lead/usecases/index.ts`:

```ts
export * from './AbrirLead'
```

- [ ] **Step 4: Registrar**

Em `packages/api/src/lead/registry.ts`:

```ts
import { AbrirLead } from './usecases'

const usecases = [{ token: AbrirLead, instance: AbrirLead }]
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/lead/usecases/AbrirLead.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/lead
git commit -m "feat(lead): open a lead for a blocked journey"
```

---

### Task 11: `RegistrarContato` e `EncerrarSemPossibilidade`

**Files:**
- Create: `packages/api/src/lead/usecases/RegistrarContato.ts`
- Create: `packages/api/src/lead/usecases/EncerrarSemPossibilidade.ts`
- Modify: `packages/api/src/lead/usecases/index.ts`
- Modify: `packages/api/src/lead/registry.ts`
- Test: `packages/api/src/lead/usecases/RegistrarContato.test.ts`
- Test: `packages/api/src/lead/usecases/EncerrarSemPossibilidade.test.ts`

**Interfaces:**
- Consumes: `LeadRepository`.
- Produces: `RegistrarContato` — entrada `{ id: string; estado: EstadoLead }`, saída `{ estado: EstadoLead }`. `EncerrarSemPossibilidade` — entrada `{ id: string }`, saída `{ estado: EstadoLead }`. Erro `LEAD_NAO_ENCONTRADO` nos dois.

- [ ] **Step 1: Escrever os testes que falham**

Os dois testes criam um cliente de verdade antes do lead: `lead.cliente_id` tem FK para
`cliente`, então um `clienteId` inventado é rejeitado pelo banco.

`packages/api/src/lead/usecases/RegistrarContato.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { RegistrarContato } from './RegistrarContato'

const CPF_A = '52998224725'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('RegistrarContato', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let registrarContato: RegistrarContato
	let leadId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		registrarContato = testBed.resolve(RegistrarContato)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)
		leadId = lead.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('move o lead para o estado informado', async () => {
		const { estado } = await registrarContato.execute(
			{ id: leadId, estado: EstadoLead.CONTATO_PENDENTE },
			como(Papel.CORRETOR),
		)

		expect(estado).toBe(EstadoLead.CONTATO_PENDENTE)
		expect((await leads.findById(leadId))?.estado).toBe(EstadoLead.CONTATO_PENDENTE)
	})

	it('recusa salto inválido', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute({ id: leadId, estado: EstadoLead.EM_AVALIACAO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('TRANSICAO_INVALIDA')
	})

	it('recusa recuperar por aqui, porque recuperar exige motivo', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute({ id: leadId, estado: EstadoLead.RECUPERADO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LIBERACAO_EXIGE_MOTIVO')
	})

	it('recusa lead que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute(
				{ id: '00000000-0000-4000-8000-000000000000', estado: EstadoLead.CONTATO_PENDENTE },
				como(Papel.CORRETOR),
			),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o correspondente não mexe em lead', async () => {
		const { error } = await tryCatchAsync(() =>
			registrarContato.execute({ id: leadId, estado: EstadoLead.CONTATO_PENDENTE }, como(Papel.CORRESPONDENTE)),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
```

`packages/api/src/lead/usecases/EncerrarSemPossibilidade.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { EncerrarSemPossibilidade } from './EncerrarSemPossibilidade'

const CPF_A = '52998224725'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('EncerrarSemPossibilidade', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let encerrar: EncerrarSemPossibilidade
	let leadId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		encerrar = testBed.resolve(EncerrarSemPossibilidade)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()
		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		const lead = Lead.create({ clienteId: cliente.id.value })
		await leads.save(lead)
		leadId = lead.id.value
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('encerra o lead', async () => {
		const { estado } = await encerrar.execute({ id: leadId }, como(Papel.CORRETOR))

		expect(estado).toBe(EstadoLead.SEM_POSSIBILIDADE)
	})

	it('recusa lead que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			encerrar.execute({ id: '00000000-0000-4000-8000-000000000000' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/lead/usecases`
Expected: FAIL nos dois arquivos novos.

- [ ] **Step 3: Escrever `RegistrarContato`**

`packages/api/src/lead/usecases/RegistrarContato.ts`:

```ts
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RegistrarContatoInputSchema = z.object({
	id: z.uuid(),
	estado: z.enum(EstadoLead),
})

export const RegistrarContatoOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/**
 * Recebe o estado de destino em vez de "avançar um passo": a fila da tela B02 não é uma
 * esteira, e é a entidade que diz se aquele salto é legítimo. É também por aqui que um lead
 * sai de SEM_POSSIBILIDADE de volta para CONTATO_PENDENTE — retomar não é usecase próprio.
 */
@injectable()
export class RegistrarContato extends Handler<
	typeof RegistrarContatoInputSchema,
	typeof RegistrarContatoOutputSchema
> {
	readonly name = 'registrar_contato'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR] as const
	readonly inputSchema = RegistrarContatoInputSchema
	readonly outputSchema = RegistrarContatoOutputSchema

	constructor(private readonly leadRepository: LeadRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const lead = await this.leadRepository.findById(input.id, transaction)
			if (!lead) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}

			lead.registrarContato(input.estado)
			await this.leadRepository.save(lead, transaction)

			return { estado: lead.estado }
		})
	}
}
```

`z.enum(EstadoLead)` com enum nativo é o idioma do repositório — ver `ObterJornada.ts`, que
faz o mesmo com `EstadoJornada` e `TelaId`.

- [ ] **Step 4: Escrever `EncerrarSemPossibilidade`**

`packages/api/src/lead/usecases/EncerrarSemPossibilidade.ts`:

```ts
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EncerrarSemPossibilidadeInputSchema = z.object({
	id: z.uuid(),
})

export const EncerrarSemPossibilidadeOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/** A saída lateral do fluxo. Retomar depois é `RegistrarContato` para CONTATO_PENDENTE. */
@injectable()
export class EncerrarSemPossibilidade extends Handler<
	typeof EncerrarSemPossibilidadeInputSchema,
	typeof EncerrarSemPossibilidadeOutputSchema
> {
	readonly name = 'encerrar_sem_possibilidade'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR] as const
	readonly inputSchema = EncerrarSemPossibilidadeInputSchema
	readonly outputSchema = EncerrarSemPossibilidadeOutputSchema

	constructor(private readonly leadRepository: LeadRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const lead = await this.leadRepository.findById(input.id, transaction)
			if (!lead) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}

			lead.encerrarSemPossibilidade()
			await this.leadRepository.save(lead, transaction)

			return { estado: lead.estado }
		})
	}
}
```

- [ ] **Step 5: Exportar e registrar**

`packages/api/src/lead/usecases/index.ts`:

```ts
export * from './AbrirLead'
export * from './EncerrarSemPossibilidade'
export * from './RegistrarContato'
```

Em `packages/api/src/lead/registry.ts`:

```ts
import { AbrirLead, EncerrarSemPossibilidade, RegistrarContato } from './usecases'

const usecases = [
	{ token: AbrirLead, instance: AbrirLead },
	{ token: EncerrarSemPossibilidade, instance: EncerrarSemPossibilidade },
	{ token: RegistrarContato, instance: RegistrarContato },
]
```

- [ ] **Step 6: Rodar e ver passar**

Run: `cd packages/api && bun test src/lead/usecases`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/api/src/lead
git commit -m "feat(lead): record contact and close a lead without possibility"
```

---

### Task 12: `LiberarContinuacao`

**Files:**
- Create: `packages/api/src/lead/usecases/LiberarContinuacao.ts`
- Modify: `packages/api/src/lead/usecases/index.ts`
- Modify: `packages/api/src/lead/registry.ts`
- Test: `packages/api/src/lead/usecases/LiberarContinuacao.test.ts`

**Interfaces:**
- Consumes: `LeadRepository`, `JornadaRepository`, `Jornada.liberadaPeloCorretor()` (Task 9).
- Produces: `LiberarContinuacao` — entrada `{ id: string; motivo: string }`, saída `{ estado: EstadoLead }`. Erros `LEAD_NAO_ENCONTRADO`, `MOTIVO_OBRIGATORIO`, `TRANSICAO_INVALIDA`.

**É o coração da task.** O lead vira `RECUPERADO`, o motivo e o autor ficam gravados, e a
jornada volta de `BLOQUEADO_CORRETOR` para `PODE_CONTINUAR`. As duas coisas na mesma
transação: metade disso é pior que nada — lead recuperado com jornada travada deixa o cliente
olhando uma tela que diz que ele não pode continuar.

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/lead/usecases/LiberarContinuacao.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Jornada } from '@jornada/entities'
import { EstadoJornada } from '@jornada/enums'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { JornadaRepository } from '@jornada/repositories'
import { Lead } from '@lead/entities'
import { EstadoLead } from '@lead/enums'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { LiberarContinuacao } from './LiberarContinuacao'

const CPF_A = '52998224725'
const MOTIVO = 'Cliente quitou a dívida e apresentou o comprovante no escritório'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('LiberarContinuacao', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let jornadas: JornadaRepository
	let liberar: LiberarContinuacao
	let leadId: string
	let clienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY, JORNADA_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		jornadas = testBed.resolve(JornadaRepository)
		liberar = testBed.resolve(LiberarContinuacao)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()

		const cliente = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		await clientes.save(cliente)
		clienteId = cliente.id.value

		const lead = Lead.create({ clienteId })
		await leads.save(lead)
		leadId = lead.id.value

		const jornada = Jornada.create({ clienteId })
		jornada.serasaBloqueou()
		await jornadas.save(jornada)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recupera o lead', async () => {
		const { estado } = await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		expect(estado).toBe(EstadoLead.RECUPERADO)
	})

	it('destrava a jornada, que é o ponto da liberação', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.PODE_CONTINUAR)
	})

	it('grava o rastro: motivo, autor e data', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		const lead = await leads.findById(leadId)

		expect(lead?.motivoLiberacao).toBe(MOTIVO)
		expect(lead?.liberadoPor?.value).toBe(CORRETOR_ID)
		expect(lead?.liberadoEm).toBeInstanceOf(Date)
	})

	it('guarda o motivo sem espaço sobrando nas pontas', async () => {
		await liberar.execute({ id: leadId, motivo: `  ${MOTIVO}  ` }, como(Papel.CORRETOR))

		expect((await leads.findById(leadId))?.motivoLiberacao).toBe(MOTIVO)
	})

	it('recusa motivo vazio, e nada é liberado', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: '   ' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
		expect((await leads.findById(leadId))?.estado).toBe(EstadoLead.NOVO)
		expect((await jornadas.findByClienteId(clienteId))?.estado).toBe(EstadoJornada.BLOQUEADO_CORRETOR)
	})

	it('recusa liberar duas vezes', async () => {
		await liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRETOR))

		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: 'Outro motivo' }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('TRANSICAO_INVALIDA')
		expect((await leads.findById(leadId))?.motivoLiberacao).toBe(MOTIVO)
	})

	it('recusa lead que não existe', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: '00000000-0000-4000-8000-000000000000', motivo: MOTIVO }, como(Papel.CORRETOR)),
		)

		expect((error as BaseError).code).toBe('LEAD_NAO_ENCONTRADO')
	})

	it('o correspondente não libera', async () => {
		const { error } = await tryCatchAsync(() =>
			liberar.execute({ id: leadId, motivo: MOTIVO }, como(Papel.CORRESPONDENTE)),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/lead/usecases/LiberarContinuacao.test.ts`
Expected: FAIL — `./LiberarContinuacao` não existe.

- [ ] **Step 3: Escrever o usecase**

`packages/api/src/lead/usecases/LiberarContinuacao.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const LiberarContinuacaoInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().min(1),
})

export const LiberarContinuacaoOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/**
 * O corretor destrava a continuação na mão. Não pede aprovação a ninguém, mas o motivo é
 * obrigatório e fica gravado com autor e data — é o registro imutável que a regra exige
 * enquanto `EventoAuditoria` não existe.
 *
 * Lead e jornada mudam na mesma transação: metade disso é pior que nada. Lead recuperado com
 * jornada travada deixa o cliente olhando uma tela dizendo que ele não pode continuar.
 */
@injectable()
export class LiberarContinuacao extends Handler<
	typeof LiberarContinuacaoInputSchema,
	typeof LiberarContinuacaoOutputSchema
> {
	readonly name = 'liberar_continuacao'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR] as const
	readonly inputSchema = LiberarContinuacaoInputSchema
	readonly outputSchema = LiberarContinuacaoOutputSchema

	constructor(
		private readonly leadRepository: LeadRepository,
		private readonly jornadaRepository: JornadaRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const lead = await this.leadRepository.findById(input.id, transaction)
			if (!lead) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}

			/** `autorizar` já garantiu a sessão; o id do autor vem dela, nunca da entrada. */
			lead.liberar({ motivo: input.motivo, usuarioId: ctx.usuario!.id })

			const jornada = await this.jornadaRepository.findByClienteId(lead.clienteId.value, transaction)
			if (jornada) {
				jornada.liberadaPeloCorretor()
				await this.jornadaRepository.save(jornada, transaction)
			}

			await this.leadRepository.save(lead, transaction)

			return { estado: lead.estado }
		})
	}
}
```

O `if (jornada)` cobre o lead cujo cliente perdeu a jornada — não deveria acontecer, e travar
a liberação por causa disso deixaria o corretor sem saída. O lead recupera do mesmo jeito.

- [ ] **Step 4: Exportar e registrar**

`packages/api/src/lead/usecases/index.ts`: acrescentar

```ts
export * from './LiberarContinuacao'
```

Em `packages/api/src/lead/registry.ts`, acrescentar à lista:

```ts
	{ token: LiberarContinuacao, instance: LiberarContinuacao },
```

e ao import de `./usecases`.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/lead/usecases/LiberarContinuacao.test.ts`
Expected: PASS, os sete casos.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/lead
git commit -m "feat(lead): release a blocked journey with a mandatory reason"
```

---

### Task 13: `ListarLeads`

**Files:**
- Create: `packages/api/src/lead/usecases/ListarLeads.ts`
- Modify: `packages/api/src/lead/usecases/index.ts`
- Modify: `packages/api/src/lead/registry.ts`
- Test: `packages/api/src/lead/usecases/ListarLeads.test.ts`

**Interfaces:**
- Consumes: `LeadRepository` (Task 6), `escopoDe` (Task 4), `ClienteRepository` (Task 5) para montar a carteira no teste.
- Produces: `ListarLeads` — entrada `{}`, saída `{ leads: Array<{ id, clienteId, estado, motivoLiberacao, liberadoPor, liberadoEm }> }`.

- [ ] **Step 1: Escrever o teste que falha**

`packages/api/src/lead/usecases/ListarLeads.test.ts`:

```ts
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { Lead } from '@lead/entities'
import { INSTANCE_REGISTRY } from '@lead/registry'
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, OUTRO_CORRETOR, semearCorretores, TABELAS, TestBed } from '@test/support'
import { ListarLeads } from './ListarLeads'

const CPF_A = '52998224725'
const CPF_B = '15350946056'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'corretor@dwimoveisjp.com.br', papel },
})

describe('ListarLeads', () => {
	let testBed: TestBed
	let leads: LeadRepository
	let clientes: ClienteRepository
	let listarLeads: ListarLeads
	let meuClienteId: string

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, CLIENTE_REGISTRY],
			tables: TABELAS,
		})
		leads = testBed.resolve(LeadRepository)
		clientes = testBed.resolve(ClienteRepository)
		listarLeads = testBed.resolve(ListarLeads)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearCorretores()

		const meu = Cliente.create({ cpf: CPF_A, corretorId: CORRETOR_ID })
		const alheio = Cliente.create({ cpf: CPF_B, corretorId: OUTRO_CORRETOR })
		await clientes.save(meu)
		await clientes.save(alheio)
		meuClienteId = meu.id.value

		await leads.save(Lead.create({ clienteId: meu.id.value }))
		await leads.save(Lead.create({ clienteId: alheio.id.value }))
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador geral vê a fila inteira', async () => {
		const resultado = await listarLeads.execute({}, como(Papel.ADMIN_GERAL))

		expect(resultado.leads).toHaveLength(2)
	})

	it('o corretor vê só os leads da própria carteira', async () => {
		const resultado = await listarLeads.execute({}, como(Papel.CORRETOR))

		expect(resultado.leads).toHaveLength(1)
		expect(resultado.leads[0]?.clienteId).toBe(meuClienteId)
	})

	it('o correspondente não vê lead', async () => {
		const resultado = await listarLeads.execute({}, como(Papel.CORRESPONDENTE))

		expect(resultado.leads).toEqual([])
	})

	it('o administrador de imóveis é barrado', async () => {
		const { error } = await tryCatchAsync(() => listarLeads.execute({}, como(Papel.ADMIN_IMOVEIS)))

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('sem sessão não passa', async () => {
		const { error } = await tryCatchAsync(() => listarLeads.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/lead/usecases/ListarLeads.test.ts`
Expected: FAIL — `./ListarLeads` não existe.

- [ ] **Step 3: Escrever o usecase**

`packages/api/src/lead/usecases/ListarLeads.ts`:

```ts
import { escopoDe } from '@cliente/objects'
import { EstadoLead } from '@lead/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarLeadsInputSchema = z.object({})

export const LeadResumoSchema = z.object({
	id: z.string(),
	clienteId: z.string(),
	estado: z.enum(EstadoLead),
	motivoLiberacao: z.string().nullable(),
	liberadoPor: z.string().nullable(),
	liberadoEm: z.date().nullable(),
})

export const ListarLeadsOutputSchema = z.object({
	leads: z.array(LeadResumoSchema),
})

/**
 * A fila de bloqueados da tela B02.
 *
 * O escopo do lead é o do cliente dele: o corretor vê os leads da própria carteira. O
 * correspondente entra na lista de papéis para que a resposta seja vazia por escopo, e não
 * 403 — ele tem a tela, só não tem processo atribuído enquanto `Negociacao` não existe.
 */
@injectable()
export class ListarLeads extends Handler<typeof ListarLeadsInputSchema, typeof ListarLeadsOutputSchema> {
	readonly name = 'listar_leads'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarLeadsInputSchema
	readonly outputSchema = ListarLeadsOutputSchema

	constructor(private readonly leadRepository: LeadRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDe(ctx.usuario!)
		const leads = await this.leadRepository.findMany(escopo, ctx.tx)

		return {
			leads: leads.map(lead => ({
				id: lead.id.value,
				clienteId: lead.clienteId.value,
				estado: lead.estado,
				motivoLiberacao: lead.motivoLiberacao,
				liberadoPor: lead.liberadoPor?.value ?? null,
				liberadoEm: lead.liberadoEm,
			})),
		}
	}
}
```

- [ ] **Step 4: Exportar e registrar**

`packages/api/src/lead/usecases/index.ts`: acrescentar

```ts
export * from './ListarLeads'
```

Em `packages/api/src/lead/registry.ts`, acrescentar à lista:

```ts
	{ token: ListarLeads, instance: ListarLeads },
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd packages/api && bun test src/lead`
Expected: PASS em tudo do agregado.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/lead
git commit -m "feat(lead): list the blocked-lead queue within the caller's scope"
```

---

### Task 14: Rotas, wiring e verificação final

**Files:**
- Create: `packages/api/src/cliente/handlers/external.ts`
- Create: `packages/api/src/cliente/handlers/internal.ts`
- Create: `packages/api/src/cliente/handlers/index.ts`
- Create: `packages/api/src/lead/handlers/internal.ts`
- Create: `packages/api/src/lead/handlers/index.ts`
- Modify: `packages/api/src/index.ts`

**Interfaces:**
- Consumes: todos os usecases das Tasks 7, 8 e 10 a 13.
- Produces: as rotas HTTP, e a aplicação subindo com os três registries.

- [ ] **Step 1: Escrever as rotas do cliente**

`packages/api/src/cliente/handlers/external.ts`:

```ts
import { IdentificarCliente } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o app do cliente chama. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/clientes/identificacao', IdentificarCliente)
}
```

`packages/api/src/cliente/handlers/internal.ts`:

```ts
import { ListarClientes, ObterCliente } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/clientes', ListarClientes)
	rota.get('/clientes/:id', ObterCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
}
```

`packages/api/src/cliente/handlers/index.ts`:

```ts
export { rotasExternas } from './external'
export { rotasInternas } from './internal'
```

**Atenção à ordem:** `/clientes/identificacao` é POST e `/clientes/:id` é GET, então não
colidem. Se algum dia `/clientes/:id` virar POST, a rota literal precisa ser registrada antes
da paramétrica.

- [ ] **Step 2: Escrever as rotas do lead**

`packages/api/src/lead/handlers/internal.ts`:

```ts
import { AbrirLead, EncerrarSemPossibilidade, LiberarContinuacao, ListarLeads, RegistrarContato } from '@lead/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const NAO_ENCONTRADO = { LEAD_NAO_ENCONTRADO: 404 }

/** Rotas que o Hub chama. Nenhuma delas existe para o app do cliente. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/leads', ListarLeads)
	rota.post('/leads', AbrirLead, {
		status: 201,
		erros: { CLIENTE_NAO_ENCONTRADO: 404, JORNADA_NAO_BLOQUEADA: 409, LEAD_JA_ABERTO: 409 },
	})
	rota.patch('/leads/:id/contato', RegistrarContato, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409, LIBERACAO_EXIGE_MOTIVO: 422 },
	})
	rota.post('/leads/:id/liberacao', LiberarContinuacao, {
		erros: { ...NAO_ENCONTRADO, MOTIVO_OBRIGATORIO: 422, TRANSICAO_INVALIDA: 409 },
	})
	rota.post('/leads/:id/encerramento', EncerrarSemPossibilidade, {
		erros: { ...NAO_ENCONTRADO, TRANSICAO_INVALIDA: 409 },
	})
}
```

`packages/api/src/lead/handlers/index.ts`:

```ts
export { rotasInternas } from './internal'
```

- [ ] **Step 3: Ligar tudo no entrypoint**

`packages/api/src/index.ts` passa a ser:

```ts
import 'reflect-metadata'
import { rotasExternas as clienteExterno, rotasInternas as clienteInterno } from '@cliente/handlers'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { rotasExternas } from '@jornada/handlers'
import { INSTANCE_REGISTRY } from '@jornada/registry'
import { rotasInternas as leadInterno } from '@lead/handlers'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import { createApp } from '@shared/http/App'
import { SHARED_REGISTRY } from '@shared/registry'
import { registerAll } from '@shared/types/Registry'
import { container } from 'tsyringe-neo'

registerAll(container, SHARED_REGISTRY.real)
registerAll(container, INSTANCE_REGISTRY.real)
registerAll(container, CLIENTE_REGISTRY.real)
registerAll(container, LEAD_REGISTRY.real)

const origens = process.env.CORS_ORIGINS?.split(',').filter(Boolean)
const app = createApp([rotasExternas, clienteExterno, clienteInterno, leadInterno], { origens })
const port = Number(process.env.PORT ?? 3333)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`api ouvindo em http://localhost:${server.port}`)
```

- [ ] **Step 4: Verificação completa**

Run: `bun run tsc`
Expected: sem erro.

Run: `bun run test`
Expected: toda a suíte verde, inclusive os testes antigos da jornada.

Run: `bun run lint`
Expected: sem erro.

- [ ] **Step 5: Provar que a injeção não quebrou em runtime**

O lint e o `tsc` não pegam a armadilha do `useImportType`. A única prova é subir.

Run: `bun x nx run api:dev`
Expected: `api ouvindo em http://localhost:3333`, sem `TypeInfo not known for "Object"`.

Com a API de pé, em outro terminal:

```bash
curl -s -X POST http://localhost:3333/clientes/identificacao \
  -H 'content-type: application/json' \
  -d '{"cpf":"529.982.247-25"}'
```

Expected: `{"clienteId":"<uuid>"}`. Repetir o mesmo comando e conferir que o `clienteId`
volta igual — é a prova de que "acha ou cria" funciona ponta a ponta.

```bash
curl -s http://localhost:3333/leads
```

Expected: `{"error":"NAO_AUTENTICADO"}` com status 401 — a rota do Hub não abre sem sessão.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src
git commit -m "feat(api): expose the Cliente and Lead routes"
```

- [ ] **Step 7: Abrir o PR**

```bash
git push -u origin worktree-feat+cliente-e-lead
```

O corpo do PR precisa dizer, em destaque, que `packages/api/src/jornada/entities/Jornada.ts`
mudou: a transição `BLOQUEADO_CORRETOR → PODE_CONTINUAR` e o método `liberadaPeloCorretor()`.
É aditivo, nenhum comportamento existente muda, e sem isso a liberação manual não destrava
nada — mas quem cuida do agregado `jornada` precisa ver essa linha sem procurar.

---

## Autorrevisão do plano

**Cobertura da spec.** Cada seção da spec tem tarefa: identidade única (Tasks 2, 3, 7);
`Lead` e a máquina de estados (Task 1); liberação com motivo (Tasks 1, 12); a transição da
jornada (Task 9); escopo por papel (Tasks 4, 8, 13); persistência com as quatro regras de
chave (Task 3); os sete usecases da spec mais o `AbrirLead` (Tasks 7, 8, 10 a 13); testes em
todas.

**Duas divergências conscientes em relação à spec**, ambas explicadas no corpo do plano e que
precisam voltar para o texto da spec ao final: `AbrirLead` não estava lá, e `RECUPERADO` é
alcançável de qualquer estado não terminal, só pela `liberar()`.

**Consistência de tipos.** `EscopoDeClientes` tem a mesma forma nas Tasks 4, 5, 6, 8 e 13.
`Lead.liberar({ motivo, usuarioId })` é chamado com esse formato na Task 12.
`Jornada.liberadaPeloCorretor()` é definido na Task 9 e usado na 12. `ClienteResumoSchema` é
definido em `ListarClientes` e reusado por `ObterCliente`.

**Onde o plano pode travar.** Os pontos que exigem parar e reportar em vez de improvisar: a
jornada órfã do Step 1 da Task 3, e qualquer teste antigo da jornada que dependa de
`BLOQUEADO_CORRETOR` ser terminal (Step 5 da Task 9).
