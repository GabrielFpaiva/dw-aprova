# Usuário e equipe — plano de implementação

> **Para quem executa:** use `superpowers:subagent-driven-development` ou
> `superpowers:executing-plans` para tocar tarefa a tarefa. Os passos usam `- [ ]`.

**Objetivo:** entregar o agregado de equipe — convite, papéis, ativação, disponibilidade,
código do corretor, escolha do correspondente e redistribuição — sobre a tabela `usuario`
que já existe.

**Arquitetura:** módulo `packages/api/src/equipe/`, espelhando `src/lead/`. O que depende de
agregado que ainda não existe (processo de financiamento) e o que depende de serviço externo
(Supabase Auth) entram por port abstrato com `Mock` e implementação real, no molde do
`DocumentoStorage`.

**Stack:** Bun, Hono, Zod, Drizzle, tsyringe-neo, `bun test`.

**Spec:** `docs/specs/api-usuario-e-equipe.md` (domínio) e
`docs/superpowers/specs/2026-09-09-usuario-e-equipe-design.md` (as três lacunas).

## Restrições globais

- **Domínio em português, infraestrutura em inglês.** `Usuario`, `Convite`, `desativar()`,
  `disponivel`; `Handler`, `AggregateRoot`, `TestBed`.
- **Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo
  precisa da referência em runtime para design:paramtypes`** na linha acima. Sem isso o
  Biome converte em `import type`, o metadata vira `Object` e a injeção quebra em runtime
  com `TypeInfo not known` — que nem o `tsc` nem o `lint` pegam.
- **Teste antes da implementação** em entidades e usecases.
- **Commits em inglês. Nunca o trailer `Co-Authored-By`** — há hook que bloqueia a chamada.
- **Postgres local na 5437**, via Supabase CLI, já no ar.
- **Migration nova sempre.** Não editar migration aplicada.
- Rodar da pasta `packages/api`, nunca da raiz: fora dali o Bun não pega o
  `emitDecoratorMetadata` e tudo quebra com `TypeInfo not known`.

## Estrutura de arquivos

```
packages/api/src/equipe/
  objects/CodigoCorretor.ts            alfabeto sem ambiguidade, gera e valida
  entities/Usuario.ts                  papel, ativo, disponível, código permanente
  entities/Convite.ts                  validade, uso único, hash do token
  errors/index.ts                      DomainErrors e ApplicationErrors
  repositories/UsuarioRepository.ts    + Mock + Drizzle
  repositories/ConviteRepository.ts    + Mock + Drizzle
  repositories/ProcessosDoCorrespondente.ts  port + Mock + Drizzle vazio
  usecases/*.ts                        os oito da spec
  handlers/internal.ts                 rotas do Hub
  registry.ts                          wiring mock / integration / real

packages/api/src/shared/auth/
  ContasDeAcesso.ts                    port: cria a conta no Auth
  MockContasDeAcesso.ts
  SupabaseContasDeAcesso.ts

packages/api/src/shared/db/drizzle/schema/equipe.ts   convite, redistribuicao
```

---

### Task 1: `CodigoCorretor`

**Arquivos:**
- Criar: `packages/api/src/equipe/objects/CodigoCorretor.ts`
- Criar: `packages/api/src/equipe/objects/index.ts`
- Teste: `packages/api/src/equipe/objects/CodigoCorretor.test.ts`

**Interfaces:**
- Consome: `BaseValueObject` de `@shared/objects`.
- Produz: `class CodigoCorretor extends BaseValueObject<typeof CodigoCorretorSchema>`, com
  `constructor(value: string)` e `static gerar(): CodigoCorretor`. `ALFABETO` e
  `TAMANHO_DO_CODIGO` exportados para o teste.

- [ ] **Passo 1: escrever o teste que falha**

```ts
// packages/api/src/equipe/objects/CodigoCorretor.test.ts
import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ALFABETO, CodigoCorretor, TAMANHO_DO_CODIGO } from './CodigoCorretor'

describe('CodigoCorretor', () => {
	it('gera com o tamanho combinado', () => {
		expect(CodigoCorretor.gerar().value).toHaveLength(TAMANHO_DO_CODIGO)
	})

	it('nunca usa caractere de leitura ambígua', () => {
		const ambiguos = ['0', 'O', '1', 'I', 'L', 'U']

		for (const proibido of ambiguos) {
			expect(ALFABETO).not.toContain(proibido)
		}
	})

	it('gera sempre dentro do alfabeto', () => {
		for (let i = 0; i < 200; i++) {
			for (const caractere of CodigoCorretor.gerar().value) {
				expect(ALFABETO).toContain(caractere)
			}
		}
	})

	/** Não é prova de aleatoriedade — é o mínimo que um gerador constante reprova. */
	it('não devolve sempre o mesmo código', () => {
		const gerados = new Set(Array.from({ length: 50 }, () => CodigoCorretor.gerar().value))

		expect(gerados.size).toBeGreaterThan(1)
	})

	it('aceita um código já emitido', () => {
		expect(new CodigoCorretor('A2B3C4').value).toBe('A2B3C4')
	})

	it('recusa caractere fora do alfabeto, que é como um O vira zero na digitação', async () => {
		const { error } = await tryCatchAsync(async () => new CodigoCorretor('A0B3C4'))

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})

	it('recusa tamanho diferente do combinado', async () => {
		const { error } = await tryCatchAsync(async () => new CodigoCorretor('A2B3C'))

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})

	it('recusa minúscula: o código é ditado por telefone e escrito em caixa alta', async () => {
		const { error } = await tryCatchAsync(async () => new CodigoCorretor('a2b3c4'))

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/objects/CodigoCorretor.test.ts`
Esperado: FAIL — o módulo não existe.

- [ ] **Passo 3: implementar**

```ts
// packages/api/src/equipe/objects/CodigoCorretor.ts
import { randomInt } from 'node:crypto'
import { BaseValueObject } from '@shared/objects'
import { z } from 'zod'

/**
 * Crockford já tira `I`, `L`, `O` e `U`. Tiramos também o `0` e o `1`: a spec pede um código
 * sem ambiguidade visual, e o par `0/O` só deixa de confundir se os dois saírem — manter o
 * zero apenas move o erro de digitação para o outro lado.
 *
 * Sobram 30 símbolos. Em seis posições são 30⁶ ≈ 729 milhões de combinações, folgado para
 * uma imobiliária e curto o bastante para caber num link ditado por telefone.
 */
export const ALFABETO = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export const TAMANHO_DO_CODIGO = 6

export const CodigoCorretorSchema = z
	.string()
	.length(TAMANHO_DO_CODIGO)
	.regex(new RegExp(`^[${ALFABETO}]+$`))

/**
 * O código permanente que identifica o corretor no link do lead.
 *
 * Não é o `id`: o `id` é uuid, e uuid não se dita por telefone nem cabe num QR impresso em
 * cartão. Uma vez emitido não muda — trocar quebraria todo link já enviado por WhatsApp.
 */
export class CodigoCorretor extends BaseValueObject<typeof CodigoCorretorSchema> {
	constructor(value: string) {
		super(value, CodigoCorretorSchema, 'CODIGO_CORRETOR_INVALIDO')
	}

	/**
	 * `randomInt` do `node:crypto`, e não `Math.random()`: o código vai num link que atribui
	 * o lead a uma pessoa, então adivinhar o código de outro corretor é roubar o lead dele.
	 */
	static gerar(): CodigoCorretor {
		let sorteado = ''
		for (let i = 0; i < TAMANHO_DO_CODIGO; i++) {
			sorteado += ALFABETO[randomInt(ALFABETO.length)]
		}

		return new CodigoCorretor(sorteado)
	}
}
```

```ts
// packages/api/src/equipe/objects/index.ts
export * from './CodigoCorretor'
```

- [ ] **Passo 4: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/objects/CodigoCorretor.test.ts`
Esperado: PASS, 8 testes.

- [ ] **Passo 5: commitar**

```bash
git add packages/api/src/equipe/objects
git commit -m "feat(equipe): add the permanent broker code, in an alphabet you can dictate"
```

---

### Task 2: erros do módulo

**Arquivos:**
- Criar: `packages/api/src/equipe/errors/index.ts`

**Interfaces:**
- Produz: `DomainErrors` e `ApplicationErrors`, importados por toda entidade e usecase do
  módulo. Nenhum outro arquivo declara código de erro de equipe.

- [ ] **Passo 1: escrever o arquivo**

Não há teste próprio: é só um tipo, e quem o exercita são as tarefas seguintes.

```ts
// packages/api/src/equipe/errors/index.ts

/**
 * O que a entidade recusa sozinha, sem consultar nada.
 *
 * `DISPONIBILIDADE_NAO_SE_APLICA` não está no mapa de erros da spec, e é adição consciente:
 * marcar disponibilidade de quem não é correspondente é engano de quem chamou, e aceitar em
 * silêncio esconderia o engano na tela — o administrador acharia que ajustou o rodízio.
 */
export type DomainErrors =
	| 'CODIGO_CORRETOR_INVALIDO'
	| 'CONVITE_EXPIRADO'
	| 'CONVITE_JA_UTILIZADO'
	| 'DISPONIBILIDADE_NAO_SE_APLICA'

/**
 * O que só se descobre consultando o banco ou outro serviço.
 *
 * `DESTINO_INVALIDO` também é adição à spec: redistribuir para quem não é correspondente
 * ativo produziria carga que a escolha automática nunca alcança.
 */
export type ApplicationErrors =
	| 'USUARIO_NAO_ENCONTRADO'
	| 'CONVITE_NAO_ENCONTRADO'
	| 'EMAIL_JA_CONVIDADO'
	| 'EMAIL_JA_CADASTRADO'
	| 'SEM_CORRESPONDENTE_DISPONIVEL'
	| 'ULTIMO_ADMIN_GERAL'
	| 'NAO_PODE_DESATIVAR_A_SI_MESMO'
	| 'PROCESSO_NAO_ENCONTRADO'
	| 'DESTINO_INVALIDO'
```

- [ ] **Passo 2: conferir que compila**

De `packages/api`: `bun run tsc`
Esperado: sem erro.

- [ ] **Passo 3: commitar**

```bash
git add packages/api/src/equipe/errors
git commit -m "feat(equipe): name every error the team aggregate can answer with"
```

---

### Task 3: entidade `Usuario`

**Arquivos:**
- Criar: `packages/api/src/equipe/entities/Usuario.ts`
- Criar: `packages/api/src/equipe/entities/index.ts`
- Teste: `packages/api/src/equipe/entities/Usuario.test.ts`

**Interfaces:**
- Consome: `CodigoCorretor` da Task 1, `DomainErrors` da Task 2, `AggregateRoot`, `Id`,
  `Papel`.
- Produz:
  - `interface UsuarioProps { id, nome, email, papel, codigoCorretor, ativo, disponivel }`
  - `Usuario.create({ id, nome, email, papel }): Usuario` — `id` vem de fora porque é o id
    da conta no Auth, não um uuid nosso
  - `Usuario.restore(props): Usuario`
  - getters `nome`, `email`, `papel`, `codigoCorretor: CodigoCorretor | null`, `ativo`,
    `disponivel`
  - `desativar()`, `reativar()`, `trocarPapel(papel: Papel)`,
    `definirDisponibilidade(disponivel: boolean)`

- [ ] **Passo 1: escrever o teste que falha**

```ts
// packages/api/src/equipe/entities/Usuario.test.ts
import { describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { Usuario } from './Usuario'

const ID = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novo = (papel: Papel) =>
	Usuario.create({ id: ID, nome: 'Fulano', email: 'fulano@dwimoveisjp.com.br', papel })

describe('Usuario', () => {
	it('nasce ativo', () => {
		expect(novo(Papel.CORRETOR).ativo).toBe(true)
	})

	it('emite código só para o corretor', () => {
		expect(novo(Papel.CORRETOR).codigoCorretor).not.toBeNull()
		expect(novo(Papel.CORRESPONDENTE).codigoCorretor).toBeNull()
		expect(novo(Papel.ADMIN_GERAL).codigoCorretor).toBeNull()
	})

	it('o código sobrevive a desativar: desativar não libera o código para outra pessoa', () => {
		const corretor = novo(Papel.CORRETOR)
		const emitido = corretor.codigoCorretor?.value

		corretor.desativar()

		expect(corretor.ativo).toBe(false)
		expect(corretor.codigoCorretor?.value).toBe(emitido)
	})

	it('o código sobrevive a trocar de papel: link impresso não pode quebrar', () => {
		const corretor = novo(Papel.CORRETOR)
		const emitido = corretor.codigoCorretor?.value

		corretor.trocarPapel(Papel.ADMIN_GERAL)

		expect(corretor.papel).toBe(Papel.ADMIN_GERAL)
		expect(corretor.codigoCorretor?.value).toBe(emitido)
	})

	it('não emite código para quem virou corretor depois, e o histórico não inventa um', () => {
		const correspondente = novo(Papel.CORRESPONDENTE)

		correspondente.trocarPapel(Papel.CORRETOR)

		expect(correspondente.codigoCorretor).toBeNull()
	})

	it('reativar devolve o acesso sem tocar no resto', () => {
		const corretor = novo(Papel.CORRETOR)
		corretor.desativar()

		corretor.reativar()

		expect(corretor.ativo).toBe(true)
	})

	it('o correspondente entra no rodízio ao nascer', () => {
		expect(novo(Papel.CORRESPONDENTE).disponivel).toBe(true)
	})

	it('o correspondente sai e volta do rodízio', () => {
		const correspondente = novo(Papel.CORRESPONDENTE)

		correspondente.definirDisponibilidade(false)
		expect(correspondente.disponivel).toBe(false)

		correspondente.definirDisponibilidade(true)
		expect(correspondente.disponivel).toBe(true)
	})

	it('disponibilidade de quem não é correspondente é engano, e recusar mostra o engano', async () => {
		const corretor = novo(Papel.CORRETOR)

		const { error } = await tryCatchAsync(async () => corretor.definirDisponibilidade(false))

		expect((error as BaseError).code).toBe('DISPONIBILIDADE_NAO_SE_APLICA')
	})

	it('restore revalida o que vem do banco em vez de confiar na linha', async () => {
		const { error } = await tryCatchAsync(async () =>
			Usuario.restore({
				id: ID,
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				codigoCorretor: 'A0B3C4',
				ativo: true,
				disponivel: true,
			}),
		)

		expect((error as BaseError).code).toBe('CODIGO_CORRETOR_INVALIDO')
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/entities/Usuario.test.ts`
Esperado: FAIL — o módulo não existe.

- [ ] **Passo 3: implementar**

```ts
// packages/api/src/equipe/entities/Usuario.ts
import { CodigoCorretor } from '@equipe/objects'
import type { DomainErrors } from '@equipe/errors'
import { Papel } from '@shared/auth'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface UsuarioProps {
	id: string
	nome: string
	email: string
	papel: Papel
	codigoCorretor: string | null
	ativo: boolean
	disponivel: boolean
}

/**
 * Quem opera o Hub.
 *
 * O `id` vem de fora na criação, e não de um `new Id()`: a identidade nasce no Supabase Auth
 * e esta tabela é o que sabemos sobre ela. Gerar um uuid aqui produziria um perfil que não
 * corresponde a conta nenhuma — e a FK para `auth.users` recusaria a linha.
 */
export class Usuario extends AggregateRoot {
	private constructor(
		id: Id,
		private nomeAtual: string,
		readonly email: string,
		private papelAtual: Papel,
		private readonly codigo: CodigoCorretor | null,
		private estaAtivo: boolean,
		private estaDisponivel: boolean,
	) {
		super(id)
	}

	/**
	 * O código sai aqui, uma vez, e só para quem entra como corretor. Quem vira corretor
	 * depois não ganha código: emitir mais tarde daria um link novo a alguém cujos leads já
	 * chegam por outro caminho, e o campo existe para o link, não para o cargo.
	 */
	static create({
		id,
		nome,
		email,
		papel,
	}: {
		id: string
		nome: string
		email: string
		papel: Papel
	}): Usuario {
		return new Usuario(
			new Id(id),
			nome,
			email,
			papel,
			papel === Papel.CORRETOR ? CodigoCorretor.gerar() : null,
			true,
			true,
		)
	}

	/** Revalida em vez de confiar: a API grava com a service role, e a linha pode ter vindo por fora. */
	static restore(props: UsuarioProps): Usuario {
		return new Usuario(
			new Id(props.id),
			props.nome,
			props.email,
			props.papel,
			props.codigoCorretor ? new CodigoCorretor(props.codigoCorretor) : null,
			props.ativo,
			props.disponivel,
		)
	}

	get nome(): string {
		return this.nomeAtual
	}

	get papel(): Papel {
		return this.papelAtual
	}

	get codigoCorretor(): CodigoCorretor | null {
		return this.codigo
	}

	get ativo(): boolean {
		return this.estaAtivo
	}

	get disponivel(): boolean {
		return this.estaDisponivel
	}

	renomear(nome: string): void {
		this.nomeAtual = nome
	}

	desativar(): void {
		this.estaAtivo = false
	}

	reativar(): void {
		this.estaAtivo = true
	}

	/** O código não acompanha a troca: ver a nota em `create`. */
	trocarPapel(papel: Papel): void {
		this.papelAtual = papel
	}

	/**
	 * A disponibilidade é a chave do rodízio do correspondente. Em qualquer outro papel a
	 * coluna não significa nada, e aceitar o valor calado faria a tela mostrar um ajuste que
	 * não muda distribuição nenhuma.
	 */
	definirDisponibilidade(disponivel: boolean): void {
		if (this.papelAtual !== Papel.CORRESPONDENTE) {
			throw new BaseError<DomainErrors>('DISPONIBILIDADE_NAO_SE_APLICA', { papel: this.papelAtual })
		}
		this.estaDisponivel = disponivel
	}
}
```

```ts
// packages/api/src/equipe/entities/index.ts
export * from './Usuario'
```

- [ ] **Passo 4: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/entities/Usuario.test.ts`
Esperado: PASS, 11 testes.

- [ ] **Passo 5: commitar**

```bash
git add packages/api/src/equipe/entities
git commit -m "feat(equipe): model the team member, and keep the broker code permanent"
```

---

### Task 4: entidade `Convite`

**Arquivos:**
- Criar: `packages/api/src/equipe/entities/Convite.ts`
- Modificar: `packages/api/src/equipe/entities/index.ts`
- Teste: `packages/api/src/equipe/entities/Convite.test.ts`

**Interfaces:**
- Consome: `DomainErrors` da Task 2, `AggregateRoot`, `Id`, `Papel`.
- Produz:
  - `hashDeToken(token: string): string` — SHA-256 em hex
  - `interface ConviteProps { id, nome, email, papel, tokenHash, expiraEm, aceitoEm, criadoPor }`
  - `Convite.create({ nome, email, papel, criadoPor, validadeEmHoras? }): { convite: Convite; token: string }`
  - `Convite.restore(props): Convite`
  - getters `nome`, `email`, `papel`, `tokenHash`, `expiraEm`, `aceitoEm`, `criadoPor`
  - `aceitar(agora?: Date): void`
  - `VALIDADE_PADRAO_EM_HORAS = 72`

- [ ] **Passo 1: escrever o teste que falha**

```ts
// packages/api/src/equipe/entities/Convite.test.ts
import { describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { Convite, hashDeToken } from './Convite'

const ADMIN = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novo = (validadeEmHoras?: number) =>
	Convite.create({
		nome: 'Fulano',
		email: 'fulano@dwimoveisjp.com.br',
		papel: Papel.CORRETOR,
		criadoPor: ADMIN,
		validadeEmHoras,
	})

describe('Convite', () => {
	it('guarda o hash, nunca o token em claro', () => {
		const { convite, token } = novo()

		expect(convite.tokenHash).toBe(hashDeToken(token))
		expect(convite.tokenHash).not.toBe(token)
	})

	it('emite token diferente a cada convite', () => {
		expect(novo().token).not.toBe(novo().token)
	})

	it('nasce pendente', () => {
		expect(novo().convite.aceitoEm).toBeNull()
	})

	it('aceitar carimba a data', () => {
		const { convite } = novo()

		convite.aceitar()

		expect(convite.aceitoEm).toBeInstanceOf(Date)
	})

	it('aceitar duas vezes falha na segunda, e a primeira data continua valendo', async () => {
		const { convite } = novo()
		convite.aceitar()
		const primeira = convite.aceitoEm

		const { error } = await tryCatchAsync(async () => convite.aceitar())

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
		expect(convite.aceitoEm).toBe(primeira)
	})

	it('token expirado falha com erro próprio, que é o que a tela distingue', async () => {
		const { convite } = novo(-1)

		const { error } = await tryCatchAsync(async () => convite.aceitar())

		expect((error as BaseError).code).toBe('CONVITE_EXPIRADO')
		expect(convite.aceitoEm).toBeNull()
	})

	/**
	 * Um convite usado e depois vencido responde "já utilizado": a orientação útil é
	 * "faça login", não "peça outro convite", que mandaria a pessoa pedir o que ela já tem.
	 */
	it('usado e vencido responde já utilizado', async () => {
		const { convite } = novo(1)
		convite.aceitar()

		const depoisDeVencer = new Date(Date.now() + 2 * 60 * 60 * 1000)
		const { error } = await tryCatchAsync(async () => convite.aceitar(depoisDeVencer))

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
	})

	it('restore revalida o que veio do banco', async () => {
		const { error } = await tryCatchAsync(async () =>
			Convite.restore({
				id: 'nao-e-uuid',
				nome: 'Fulano',
				email: 'fulano@dwimoveisjp.com.br',
				papel: Papel.CORRETOR,
				tokenHash: 'a'.repeat(64),
				expiraEm: new Date(),
				aceitoEm: null,
				criadoPor: ADMIN,
			}),
		)

		expect((error as BaseError).code).toBe('ID_INVALIDO')
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/entities/Convite.test.ts`
Esperado: FAIL — o módulo não existe.

- [ ] **Passo 3: implementar**

```ts
// packages/api/src/equipe/entities/Convite.ts
import { createHash, randomBytes } from 'node:crypto'
import type { DomainErrors } from '@equipe/errors'
import type { Papel } from '@shared/auth'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

/** Três dias: tempo de sobra para alguém abrir um e-mail de trabalho, curto para um link vazar e servir. */
export const VALIDADE_PADRAO_EM_HORAS = 72

const BYTES_DO_TOKEN = 32

/**
 * SHA-256 sem sal, e de propósito.
 *
 * Sal existe para senha, que é curta e escolhida por gente. Este token são 32 bytes
 * aleatórios — não há dicionário nem tabela para pré-computar. O que o hash entrega aqui é
 * que vazar a tabela `convite` não entrega convite nenhum utilizável.
 */
export function hashDeToken(token: string): string {
	return createHash('sha256').update(token).digest('hex')
}

export interface ConviteProps {
	id: string
	nome: string
	email: string
	papel: Papel
	tokenHash: string
	expiraEm: Date
	aceitoEm: Date | null
	criadoPor: string
}

/**
 * O convite para entrar na equipe.
 *
 * Guarda nome e papel porque são decisão de quem convidou, e precisam sobreviver até o
 * aceite — é no aceite que eles viram a linha de `usuario`.
 */
export class Convite extends AggregateRoot {
	private constructor(
		id: Id,
		readonly nome: string,
		readonly email: string,
		readonly papel: Papel,
		readonly tokenHash: string,
		readonly expiraEm: Date,
		private aceito: Date | null,
		readonly criadoPor: Id,
	) {
		super(id)
	}

	/**
	 * Devolve o token em claro junto com o convite, e é a única vez que ele existe fora do
	 * navegador de quem foi convidado: o que fica guardado é o hash. Perder o token significa
	 * convidar de novo, que é o comportamento certo.
	 */
	static create({
		nome,
		email,
		papel,
		criadoPor,
		validadeEmHoras = VALIDADE_PADRAO_EM_HORAS,
	}: {
		nome: string
		email: string
		papel: Papel
		criadoPor: string
		validadeEmHoras?: number
	}): { convite: Convite; token: string } {
		const token = randomBytes(BYTES_DO_TOKEN).toString('base64url')
		const expiraEm = new Date(Date.now() + validadeEmHoras * 60 * 60 * 1000)

		const convite = new Convite(
			new Id(),
			nome,
			email,
			papel,
			hashDeToken(token),
			expiraEm,
			null,
			new Id(criadoPor),
		)

		return { convite, token }
	}

	static restore(props: ConviteProps): Convite {
		return new Convite(
			new Id(props.id),
			props.nome,
			props.email,
			props.papel,
			props.tokenHash,
			props.expiraEm,
			props.aceitoEm,
			new Id(props.criadoPor),
		)
	}

	get aceitoEm(): Date | null {
		return this.aceito
	}

	/**
	 * Usado é verificado antes de vencido. Os dois erros existem porque a tela orienta
	 * diferente em cada um, e para quem já criou a senha a orientação útil é "faça login" —
	 * mandar pedir outro convite faria a pessoa pedir o que ela já usou.
	 */
	aceitar(agora: Date = new Date()): void {
		if (this.aceito) {
			throw new BaseError<DomainErrors>('CONVITE_JA_UTILIZADO')
		}

		if (this.expiraEm.getTime() <= agora.getTime()) {
			throw new BaseError<DomainErrors>('CONVITE_EXPIRADO')
		}

		this.aceito = agora
	}
}
```

```ts
// packages/api/src/equipe/entities/index.ts
export * from './Convite'
export * from './Usuario'
```

- [ ] **Passo 4: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/entities/`
Esperado: PASS — 11 de `Usuario` e 8 de `Convite`.

- [ ] **Passo 5: commitar**

```bash
git add packages/api/src/equipe/entities
git commit -m "feat(equipe): make the invite single-use, hashed, and honest about which failure it hit"
```

---

### Task 5: schema e migration 0008

**Arquivos:**
- Modificar: `packages/api/src/shared/db/drizzle/schema/usuario.ts`
- Criar: `packages/api/src/shared/db/drizzle/schema/equipe.ts`
- Modificar: `packages/api/src/shared/db/drizzle/schema/index.ts`
- Criar: `packages/api/src/shared/db/drizzle/migrations/0008_*.sql` (gerada)
- Modificar: `packages/api/tests/support/semear.ts`
- Teste: `packages/api/src/shared/db/drizzle/schema/equipe.constraints.test.ts`

**Interfaces:**
- Produz: tabelas `convite` e `redistribuicao`; coluna `usuario.disponivel`. Os
  repositórios das tarefas 6, 7 e 8 importam `convite` e `redistribuicao` de
  `@shared/db/drizzle/schema`. `TABELAS` em `@test/support` passa a incluir as duas novas.

- [ ] **Passo 1: acrescentar a coluna em `usuario`**

Em `packages/api/src/shared/db/drizzle/schema/usuario.ts`, logo depois de `ativo`:

```ts
		/**
		 * Quem entra no rodízio do correspondente. Só significa algo para `CORRESPONDENTE`;
		 * nos outros papéis a coluna existe e não é consultada, porque a escolha filtra por
		 * papel antes de olhar para cá.
		 *
		 * Nasce `true` para o correspondente convidado entrar na distribuição sem depender de
		 * um segundo passo que ninguém lembraria de fazer.
		 *
		 * Sem `CHECK` amarrando ao papel: o papel muda (`EditarPermissoes`) e o valor antigo
		 * fica sem efeito, o que é inofensivo e mais barato que reescrever a coluna a cada
		 * troca.
		 */
		disponivel: boolean('disponivel').notNull().default(true),
```

- [ ] **Passo 2: escrever o schema das duas tabelas novas**

```ts
// packages/api/src/shared/db/drizzle/schema/equipe.ts
import { sql } from 'drizzle-orm'
import { char, index, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core'
import { usuario } from './usuario'

/**
 * O convite pendente para entrar na equipe.
 *
 * `token_hash` e não o token: vazar esta tabela não pode entregar convite utilizável. É
 * SHA-256 em hex, daí `char(64)` — tamanho fixo, porque hash não varia de tamanho.
 *
 * `aceito_em` nulo é o que define "pendente", e é o que separa `CONVITE_JA_UTILIZADO` de
 * `CONVITE_EXPIRADO`. Convite aceito não é apagado: ele é o registro de quando cada pessoa
 * entrou, e a tabela `usuario` não guarda isso.
 *
 * O índice único é **parcial** — um convite pendente por endereço. Sem o `where`, ninguém
 * poderia ser reconvidado depois de sair da empresa, porque o convite antigo, já aceito,
 * seguiria ocupando o e-mail.
 *
 * `enableRLS()` sem policy pelo mesmo motivo de `usuario`: fecha a tabela para a Data API do
 * Supabase, que expõe o schema `public` para a chave `anon` que vai no front. Aqui isso
 * importa mais que na maioria — a tabela guarda o que decide quem entra na equipe.
 */
export const convite = pgTable(
	'convite',
	{
		id: uuid('id').primaryKey(),
		nome: varchar('nome', { length: 120 }).notNull(),
		email: varchar('email', { length: 160 }).notNull(),
		papel: varchar('papel', { length: 24 }).notNull(),
		tokenHash: char('token_hash', { length: 64 }).notNull().unique(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		aceitoEm: timestamp('aceito_em', { withTimezone: true }),
		criadoPor: uuid('criado_por')
			.notNull()
			.references(() => usuario.id),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		uniqueIndex('convite_email_pendente_unico')
			.on(table.email)
			.where(sql`${table.aceitoEm} is null`),
	],
).enableRLS()

/**
 * O rastro de cada processo que trocou de correspondente.
 *
 * Append-only, e por isso sem `updated_at`: linha de auditoria que se atualiza deixa de ser
 * auditoria. Guarda o que aconteceu, não o estado atual — quem está com o processo hoje é
 * pergunta para o processo, não para cá.
 *
 * `processo_id` não tem FK: o agregado de financiamento é de outra sprint e a tabela dele
 * ainda não existe. A coluna guarda o id assim mesmo, para que a auditoria dos movimentos
 * feitos antes daquela tabela nascer não se perca.
 *
 * `origem_id` é nulável porque processo pode estar sem dono — é justamente o caso da fila de
 * decisão do administrador, quando nenhum correspondente estava disponível na negociação.
 */
export const redistribuicao = pgTable(
	'redistribuicao',
	{
		id: uuid('id').primaryKey(),
		processoId: uuid('processo_id').notNull(),
		origemId: uuid('origem_id').references(() => usuario.id),
		destinoId: uuid('destino_id')
			.notNull()
			.references(() => usuario.id),
		movidoPor: uuid('movido_por')
			.notNull()
			.references(() => usuario.id),
		movidoEm: timestamp('movido_em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('redistribuicao_processo_idx').on(table.processoId)],
).enableRLS()
```

Em `schema/index.ts`, acrescentar `export * from './equipe'` mantendo a ordem alfabética
(antes de `./estoque`).

- [ ] **Passo 3: gerar a migration**

De `packages/api`: `bun run migrate:create`

O drizzle-kit cuida do arquivo, do snapshot e do `_journal.json`. Confira que o SQL gerado
contém, e só isso:

```sql
ALTER TABLE "usuario" ADD COLUMN "disponivel" boolean DEFAULT true NOT NULL;
CREATE TABLE "convite" (...);
CREATE TABLE "redistribuicao" (...);
CREATE UNIQUE INDEX "convite_email_pendente_unico" ON "convite" ("email") WHERE "convite"."aceito_em" is null;
```

Se o arquivo gerado tiver `DROP` de qualquer coisa, **pare**: significa que o snapshot está
fora de sincronia com o banco, e aplicar apagaria trabalho de outra branch.

- [ ] **Passo 4: aplicar e escrever o teste das constraints**

De `packages/api`: `bun x nx run api:migrate:dev`

```ts
// packages/api/src/shared/db/drizzle/schema/equipe.constraints.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { convite } from '@shared/db/drizzle/schema'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'
import { randomUUID } from 'node:crypto'
import { tryCatchAsync } from '@shared/utils/TryCatch'

const pendente = (email: string, aceitoEm: Date | null = null) => ({
	id: randomUUID(),
	nome: 'Fulano',
	email,
	papel: 'CORRETOR',
	tokenHash: randomUUID().replace(/-/g, '').padEnd(64, '0'),
	expiraEm: new Date(Date.now() + 60_000),
	aceitoEm,
	criadoPor: CORRETOR_ID,
})

describe('constraints de convite', () => {
	let testBed: TestBed

	beforeEach(async () => {
		testBed = await TestBed.create('integration', { registries: [], tables: TABELAS })
		await testBed.reset()
		await semearCorretores()
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('recusa dois convites pendentes para o mesmo e-mail', async () => {
		await db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br'))

		const { error } = await tryCatchAsync(() =>
			db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br')),
		)

		expect(error).not.toBeNull()
	})

	/** Reconvidar quem já entrou e saiu precisa funcionar — daí o índice ser parcial. */
	it('aceita convidar de novo quem já aceitou um convite antes', async () => {
		await db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br', new Date()))

		const { error } = await tryCatchAsync(() =>
			db.insert(convite).values(pendente('fulano@dwimoveisjp.com.br')),
		)

		expect(error).toBeNull()
	})
})
```

- [ ] **Passo 5: incluir as tabelas novas no `reset()`**

Em `packages/api/tests/support/semear.ts`, trocar a lista por:

```ts
export const TABELAS = ['redistribuicao', 'convite', 'lead', 'jornada', 'cliente', 'usuario']
```

- [ ] **Passo 6: rodar e confirmar que passa**

De `packages/api`: `bun test src/shared/db/drizzle/schema/`
Esperado: PASS, incluindo os testes de índice e check que já existiam.

- [ ] **Passo 7: commitar**

```bash
git add packages/api/src/shared/db/drizzle packages/api/tests/support/semear.ts
git commit -m "feat(db): add the invite and redistribution tables, and the availability flag"
```

---

### Task 6: `UsuarioRepository`

**Arquivos:**
- Criar: `packages/api/src/equipe/repositories/UsuarioRepository.ts`
- Criar: `packages/api/src/equipe/repositories/MockUsuarioRepository.ts`
- Criar: `packages/api/src/equipe/repositories/DrizzleUsuarioRepository.ts`
- Criar: `packages/api/src/equipe/repositories/index.ts`
- Teste: `packages/api/src/equipe/repositories/UsuarioRepository.test.ts`

**Interfaces:**
- Consome: `Usuario` da Task 3, tabela `usuario` da Task 5.
- Produz — a classe abstrata que as tarefas 9 a 13 injetam:

```ts
abstract findById(id: string, tx?: Transaction): Promise<Usuario | null>
abstract findByEmail(email: string, tx?: Transaction): Promise<Usuario | null>
abstract findByCodigoCorretor(codigo: string, tx?: Transaction): Promise<Usuario | null>
abstract findMany(pagina: Pagina, tx?: Transaction): Promise<Usuario[]>
abstract findCorrespondentesDisponiveis(tx?: Transaction): Promise<Usuario[]>
abstract travarAdminsGeraisAtivos(tx: Transaction): Promise<string[]>
abstract insert(usuario: Usuario, tx?: Transaction): Promise<void>
abstract save(usuario: Usuario, tx?: Transaction): Promise<void>
```

- [ ] **Passo 1: escrever o teste de contrato que falha**

O teste roda a mesma bateria contra o mock e contra o Drizzle. É o padrão de
`JornadaRepository.test.ts` — copie a forma de lá se algo divergir.

```ts
// packages/api/src/equipe/repositories/UsuarioRepository.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import type { Transaction } from '@shared/types/UnitOfWork'
import { PAGINA_INTEIRA, semearContaDeAcesso, TABELAS, TestBed, type TestMode } from '@test/support'
import { randomUUID } from 'node:crypto'

const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
	const id = randomUUID()
	await semearContaDeAcesso(id)
	return Usuario.create({ id, nome: `Pessoa ${sufixo}`, email: `${sufixo}@dwimoveisjp.com.br`, papel })
}

/** Mesma bateria nos dois modos: o mock só serve se responder como o banco responde. */
for (const modo of ['mock', 'integration'] as TestMode[]) {
	describe(`UsuarioRepository (${modo})`, () => {
		let testBed: TestBed
		let usuarios: UsuarioRepository

		beforeEach(async () => {
			testBed = await TestBed.create(modo, { registries: [INSTANCE_REGISTRY], tables: TABELAS })
			await testBed.reset()
			usuarios = testBed.resolve(UsuarioRepository)
		})

		afterAll(async () => {
			await testBed.destroy()
		})

		it('guarda e devolve pelo id', async () => {
			const corretor = await criar(Papel.CORRETOR, 'a')
			await usuarios.insert(corretor)

			const lido = await usuarios.findById(corretor.id.value)

			expect(lido?.email).toBe(corretor.email)
			expect(lido?.papel).toBe(Papel.CORRETOR)
			expect(lido?.codigoCorretor?.value).toBe(corretor.codigoCorretor?.value)
		})

		it('devolve null para quem não existe', async () => {
			expect(await usuarios.findById(randomUUID())).toBeNull()
		})

		it('acha pelo e-mail', async () => {
			const corretor = await criar(Papel.CORRETOR, 'b')
			await usuarios.insert(corretor)

			expect((await usuarios.findByEmail(corretor.email))?.id.value).toBe(corretor.id.value)
		})

		it('acha pelo código do corretor, que é como o link do lead chega', async () => {
			const corretor = await criar(Papel.CORRETOR, 'c')
			await usuarios.insert(corretor)

			const codigo = corretor.codigoCorretor?.value ?? ''
			expect((await usuarios.findByCodigoCorretor(codigo))?.id.value).toBe(corretor.id.value)
		})

		it('salva a mudança de estado', async () => {
			const correspondente = await criar(Papel.CORRESPONDENTE, 'd')
			await usuarios.insert(correspondente)

			correspondente.definirDisponibilidade(false)
			correspondente.desativar()
			await usuarios.save(correspondente)

			const lido = await usuarios.findById(correspondente.id.value)
			expect(lido?.disponivel).toBe(false)
			expect(lido?.ativo).toBe(false)
		})

		it('lista a equipe', async () => {
			await usuarios.insert(await criar(Papel.CORRETOR, 'e'))
			await usuarios.insert(await criar(Papel.ADMIN_GERAL, 'f'))

			expect(await usuarios.findMany(PAGINA_INTEIRA)).toHaveLength(2)
		})

		it('só o correspondente ativo e disponível entra no rodízio', async () => {
			const disponivel = await criar(Papel.CORRESPONDENTE, 'g')
			const indisponivel = await criar(Papel.CORRESPONDENTE, 'h')
			const inativo = await criar(Papel.CORRESPONDENTE, 'i')
			const corretor = await criar(Papel.CORRETOR, 'j')

			indisponivel.definirDisponibilidade(false)
			inativo.desativar()

			for (const pessoa of [disponivel, indisponivel, inativo, corretor]) {
				await usuarios.insert(pessoa)
			}

			const rodizio = await usuarios.findCorrespondentesDisponiveis()

			expect(rodizio.map(p => p.id.value)).toEqual([disponivel.id.value])
		})

		it('trava e conta os administradores gerais ativos', async () => {
			const admin = await criar(Papel.ADMIN_GERAL, 'k')
			const outro = await criar(Papel.ADMIN_GERAL, 'l')
			outro.desativar()
			await usuarios.insert(admin)
			await usuarios.insert(outro)

			const travados = await comTransacao(modo, tx => usuarios.travarAdminsGeraisAtivos(tx))

			expect(travados).toEqual([admin.id.value])
		})
	})
}

/** O mock não tem transação de verdade; passar `undefined` é o que ele espera. */
function comTransacao<T>(modo: TestMode, fn: (tx: Transaction) => Promise<T>): Promise<T> {
	if (modo === 'mock') return fn(undefined as unknown as Transaction)
	return db.transaction(fn)
}
```

- [ ] **Passo 2: acrescentar o semeador da conta de acesso**

O teste acima usa `semearContaDeAcesso`, que ainda não existe. Em
`packages/api/tests/support/semear.ts`:

```ts
/**
 * `usuario.id` referencia `auth.users` (migration 0003). Todo teste que insere alguém na
 * equipe precisa da conta do outro lado — `auth.users` não está em `TABELAS`, então a linha
 * sobrevive ao `reset()` e o `on conflict` cobre a reinserção.
 */
export async function semearContaDeAcesso(id: string): Promise<string> {
	await db.execute(sql`insert into auth.users (id) values (${id}) on conflict (id) do nothing`)
	return id
}
```

E exportar `TestMode` de `@test/support` acrescentando `export type { TestMode } from './TestBed'`
em `tests/support/index.ts`.

- [ ] **Passo 3: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/repositories/UsuarioRepository.test.ts`
Esperado: FAIL — nem o repositório nem o registry existem.

- [ ] **Passo 4: escrever a classe abstrata**

```ts
// packages/api/src/equipe/repositories/UsuarioRepository.ts
import type { Usuario } from '@equipe/entities'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class UsuarioRepository {
	abstract findById(id: string, tx?: Transaction): Promise<Usuario | null>
	abstract findByEmail(email: string, tx?: Transaction): Promise<Usuario | null>
	/** O caminho do link que atribui o lead direto ao corretor. */
	abstract findByCodigoCorretor(codigo: string, tx?: Transaction): Promise<Usuario | null>
	/** A tela A11. Paginada como as outras listagens do Hub. */
	abstract findMany(pagina: Pagina, tx?: Transaction): Promise<Usuario[]>
	/** Quem pode receber processo agora: correspondente, ativo e disponível. */
	abstract findCorrespondentesDisponiveis(tx?: Transaction): Promise<Usuario[]>
	/**
	 * Os ids dos administradores gerais ativos, com as linhas travadas até o fim da
	 * transação.
	 *
	 * Exige `tx` porque um lock fora de transação não dura nada. A contagem existe para
	 * impedir que o último administrador seja desativado ou rebaixado, e contagem lida sem
	 * lock mente: dois administradores saindo ao mesmo tempo leem "somos dois" e os dois
	 * passam, deixando o sistema sem ninguém que administre gente.
	 */
	abstract travarAdminsGeraisAtivos(tx: Transaction): Promise<string[]>
	/** Insere. A unicidade de e-mail e de código é do banco, e o usecase traduz a violação. */
	abstract insert(usuario: Usuario, tx?: Transaction): Promise<void>
	abstract save(usuario: Usuario, tx?: Transaction): Promise<void>
}
```

- [ ] **Passo 5: escrever o mock**

```ts
// packages/api/src/equipe/repositories/MockUsuarioRepository.ts
import { Usuario } from '@equipe/entities'
import { Papel } from '@shared/auth'
import type { Pagina } from '@shared/objects'
import { injectable } from 'tsyringe-neo'
import { UsuarioRepository } from './UsuarioRepository'

/**
 * Guarda uma cópia, e não a entidade recebida: mock que guarda por referência devolve o
 * mesmo objeto que o teste tem na mão, e uma mudança não salva aparece como se estivesse
 * gravada. Foi um dos quatro defeitos que a dívida técnica da `Jornada` pagou.
 */
const copiar = (usuario: Usuario): Usuario =>
	Usuario.restore({
		id: usuario.id.value,
		nome: usuario.nome,
		email: usuario.email,
		papel: usuario.papel,
		codigoCorretor: usuario.codigoCorretor?.value ?? null,
		ativo: usuario.ativo,
		disponivel: usuario.disponivel,
	})

@injectable()
export class MockUsuarioRepository extends UsuarioRepository {
	private readonly registros = new Map<string, Usuario>()

	async findById(id: string): Promise<Usuario | null> {
		const achado = this.registros.get(id)
		return achado ? copiar(achado) : null
	}

	async findByEmail(email: string): Promise<Usuario | null> {
		for (const pessoa of this.registros.values()) {
			if (pessoa.email === email) return copiar(pessoa)
		}
		return null
	}

	async findByCodigoCorretor(codigo: string): Promise<Usuario | null> {
		for (const pessoa of this.registros.values()) {
			if (pessoa.codigoCorretor?.value === codigo) return copiar(pessoa)
		}
		return null
	}

	async findMany(pagina: Pagina): Promise<Usuario[]> {
		return [...this.registros.values()]
			.slice(pagina.offset, pagina.offset + pagina.limite)
			.map(copiar)
	}

	async findCorrespondentesDisponiveis(): Promise<Usuario[]> {
		return [...this.registros.values()]
			.filter(p => p.papel === Papel.CORRESPONDENTE && p.ativo && p.disponivel)
			.map(copiar)
	}

	/** Sem lock a que se agarrar aqui: o mock só precisa devolver a mesma lista. */
	async travarAdminsGeraisAtivos(): Promise<string[]> {
		return [...this.registros.values()]
			.filter(p => p.papel === Papel.ADMIN_GERAL && p.ativo)
			.map(p => p.id.value)
	}

	async insert(usuario: Usuario): Promise<void> {
		this.registros.set(usuario.id.value, copiar(usuario))
	}

	async save(usuario: Usuario): Promise<void> {
		this.registros.set(usuario.id.value, copiar(usuario))
	}
}
```

- [ ] **Passo 6: escrever o Drizzle**

```ts
// packages/api/src/equipe/repositories/DrizzleUsuarioRepository.ts
import { Usuario } from '@equipe/entities'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario as usuarioTable } from '@shared/db/drizzle/schema'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, asc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { UsuarioRepository } from './UsuarioRepository'

type Row = typeof usuarioTable.$inferSelect

const toEntity = (row: Row): Usuario =>
	Usuario.restore({
		id: row.id,
		nome: row.nome,
		email: row.email,
		papel: row.papel as Papel,
		codigoCorretor: row.codigoCorretor,
		ativo: row.ativo,
		disponivel: row.disponivel,
	})

@injectable()
export class DrizzleUsuarioRepository extends UsuarioRepository {
	async findById(id: string, tx?: Transaction): Promise<Usuario | null> {
		const [row] = await (tx ?? db).select().from(usuarioTable).where(eq(usuarioTable.id, id)).limit(1)
		return row ? toEntity(row) : null
	}

	async findByEmail(email: string, tx?: Transaction): Promise<Usuario | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(eq(usuarioTable.email, email))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findByCodigoCorretor(codigo: string, tx?: Transaction): Promise<Usuario | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(eq(usuarioTable.codigoCorretor, codigo))
			.limit(1)
		return row ? toEntity(row) : null
	}

	/** Ordenada por nome: é uma lista de gente, e quem procura alguém procura pelo nome. */
	async findMany(pagina: Pagina, tx?: Transaction): Promise<Usuario[]> {
		const rows = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.orderBy(asc(usuarioTable.nome), asc(usuarioTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)
		return rows.map(toEntity)
	}

	async findCorrespondentesDisponiveis(tx?: Transaction): Promise<Usuario[]> {
		const rows = await (tx ?? db)
			.select()
			.from(usuarioTable)
			.where(
				and(
					eq(usuarioTable.papel, Papel.CORRESPONDENTE),
					eq(usuarioTable.ativo, true),
					eq(usuarioTable.disponivel, true),
				),
			)
			.orderBy(asc(usuarioTable.id))
		return rows.map(toEntity)
	}

	/**
	 * `for update` nas linhas dos administradores ativos. A segunda transação que pedir a
	 * mesma contagem espera esta terminar, e então lê o número já com a saída aplicada — que
	 * é a diferença entre recusar a desativação do último e ficar sem nenhum.
	 */
	async travarAdminsGeraisAtivos(tx: Transaction): Promise<string[]> {
		const rows = await tx
			.select({ id: usuarioTable.id })
			.from(usuarioTable)
			.where(and(eq(usuarioTable.papel, Papel.ADMIN_GERAL), eq(usuarioTable.ativo, true)))
			.orderBy(asc(usuarioTable.id))
			.for('update')
		return rows.map(row => row.id)
	}

	async insert(entity: Usuario, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(usuarioTable).values({
			id: entity.id.value,
			nome: entity.nome,
			email: entity.email,
			papel: entity.papel,
			codigoCorretor: entity.codigoCorretor?.value ?? null,
			ativo: entity.ativo,
			disponivel: entity.disponivel,
		})
	}

	/**
	 * `codigo_corretor` fica de fora do `set` de propósito: o código é permanente, e um
	 * `save` que o reescrevesse quebraria todo link já enviado — inclusive por engano, se
	 * uma entidade mal restaurada chegasse aqui com ele nulo.
	 */
	async save(entity: Usuario, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(usuarioTable)
			.set({
				nome: entity.nome,
				papel: entity.papel,
				ativo: entity.ativo,
				disponivel: entity.disponivel,
				updatedAt: new Date(),
			})
			.where(eq(usuarioTable.id, entity.id.value))
	}
}
```

```ts
// packages/api/src/equipe/repositories/index.ts
export * from './DrizzleUsuarioRepository'
export * from './MockUsuarioRepository'
export * from './UsuarioRepository'
```

- [ ] **Passo 7: criar o registry provisório**

O teste resolve `UsuarioRepository` pelo registry, então ele precisa existir já. As tarefas
seguintes acrescentam entradas a este arquivo.

```ts
// packages/api/src/equipe/registry.ts
import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleUsuarioRepository, MockUsuarioRepository, UsuarioRepository } from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: UsuarioRepository, instance: MockUsuarioRepository }],
	integration: [{ token: UsuarioRepository, instance: DrizzleUsuarioRepository }],
	real: [{ token: UsuarioRepository, instance: DrizzleUsuarioRepository }],
}
```

- [ ] **Passo 8: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/repositories/UsuarioRepository.test.ts`
Esperado: PASS, 8 testes em cada modo — 16 no total.

- [ ] **Passo 9: commitar**

```bash
git add packages/api/src/equipe packages/api/tests/support
git commit -m "feat(equipe): store the team, and lock the general admins before counting them"
```

---
### Task 7: `ConviteRepository`

**Arquivos:**
- Criar: `packages/api/src/equipe/repositories/ConviteRepository.ts`
- Criar: `packages/api/src/equipe/repositories/MockConviteRepository.ts`
- Criar: `packages/api/src/equipe/repositories/DrizzleConviteRepository.ts`
- Modificar: `packages/api/src/equipe/repositories/index.ts`
- Modificar: `packages/api/src/equipe/registry.ts`
- Teste: `packages/api/src/equipe/repositories/ConviteRepository.test.ts`

**Interfaces:**
- Consome: `Convite` e `hashDeToken` da Task 4, tabela `convite` da Task 5.
- Produz:

```ts
abstract findByTokenHash(tokenHash: string, tx?: Transaction): Promise<Convite | null>
abstract findPendentePorEmail(email: string, tx?: Transaction): Promise<Convite | null>
abstract insert(convite: Convite, tx?: Transaction): Promise<void>
abstract save(convite: Convite, tx?: Transaction): Promise<void>
```

O nome do índice parcial **não** é declarado aqui: ele entra em `CONSTRAINT`, em
`@shared/db/UniqueViolation`, na Task 10 — que é onde o repositório já centraliza nome de
constraint traduzida pelo domínio.

- [ ] **Passo 1: escrever o teste de contrato que falha**

```ts
// packages/api/src/equipe/repositories/ConviteRepository.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite, hashDeToken } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed, type TestMode } from '@test/support'

const convidar = (email: string, validadeEmHoras?: number) =>
	Convite.create({
		nome: 'Fulano',
		email,
		papel: Papel.CORRETOR,
		criadoPor: CORRETOR_ID,
		validadeEmHoras,
	})

for (const modo of ['mock', 'integration'] as TestMode[]) {
	describe(`ConviteRepository (${modo})`, () => {
		let testBed: TestBed
		let convites: ConviteRepository

		beforeEach(async () => {
			testBed = await TestBed.create(modo, { registries: [INSTANCE_REGISTRY], tables: TABELAS })
			await testBed.reset()
			if (modo === 'integration') await semearCorretores()
			convites = testBed.resolve(ConviteRepository)
		})

		afterAll(async () => {
			await testBed.destroy()
		})

		it('acha pelo hash do token, que é o que o link traz', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			const lido = await convites.findByTokenHash(hashDeToken(token))

			expect(lido?.id.value).toBe(convite.id.value)
			expect(lido?.papel).toBe(Papel.CORRETOR)
			expect(lido?.nome).toBe('Fulano')
		})

		it('não acha por token errado', async () => {
			await convites.insert(convidar('fulano@dwimoveisjp.com.br').convite)

			expect(await convites.findByTokenHash(hashDeToken('chute'))).toBeNull()
		})

		it('acha o pendente por e-mail', async () => {
			const { convite } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			expect((await convites.findPendentePorEmail('fulano@dwimoveisjp.com.br'))?.id.value).toBe(
				convite.id.value,
			)
		})

		/** É o que permite reconvidar quem já entrou e saiu — ver o índice parcial da Task 5. */
		it('convite aceito não conta como pendente', async () => {
			const { convite } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)
			convite.aceitar()
			await convites.save(convite)

			expect(await convites.findPendentePorEmail('fulano@dwimoveisjp.com.br')).toBeNull()
		})

		it('salva o aceite', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br')
			await convites.insert(convite)

			convite.aceitar()
			await convites.save(convite)

			expect((await convites.findByTokenHash(hashDeToken(token)))?.aceitoEm).toBeInstanceOf(Date)
		})

		it('preserva o prazo, que é o que separa expirado de válido', async () => {
			const { convite, token } = convidar('fulano@dwimoveisjp.com.br', -1)
			await convites.insert(convite)

			const lido = await convites.findByTokenHash(hashDeToken(token))

			expect(lido?.expiraEm.getTime()).toBeLessThan(Date.now())
		})
	})
}
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/repositories/ConviteRepository.test.ts`
Esperado: FAIL — o repositório não existe.

- [ ] **Passo 3: escrever a classe abstrata**

```ts
// packages/api/src/equipe/repositories/ConviteRepository.ts
import type { Convite } from '@equipe/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

export abstract class ConviteRepository {
	/**
	 * A busca é pelo hash: o token em claro nunca esteve guardado, então o usecase recebe o
	 * token do link, calcula o hash e pergunta por ele.
	 */
	abstract findByTokenHash(tokenHash: string, tx?: Transaction): Promise<Convite | null>
	/** Só o que ainda não foi aceito. Convite aceito é histórico, não pendência. */
	abstract findPendentePorEmail(email: string, tx?: Transaction): Promise<Convite | null>
	abstract insert(convite: Convite, tx?: Transaction): Promise<void>
	abstract save(convite: Convite, tx?: Transaction): Promise<void>
}
```

- [ ] **Passo 4: escrever o mock**

```ts
// packages/api/src/equipe/repositories/MockConviteRepository.ts
import { Convite } from '@equipe/entities'
import { injectable } from 'tsyringe-neo'
import { ConviteRepository } from './ConviteRepository'

/** Copia pelo mesmo motivo do `MockUsuarioRepository`: referência guardada esconde o que não foi salvo. */
const copiar = (convite: Convite): Convite =>
	Convite.restore({
		id: convite.id.value,
		nome: convite.nome,
		email: convite.email,
		papel: convite.papel,
		tokenHash: convite.tokenHash,
		expiraEm: convite.expiraEm,
		aceitoEm: convite.aceitoEm,
		criadoPor: convite.criadoPor.value,
	})

@injectable()
export class MockConviteRepository extends ConviteRepository {
	private readonly registros = new Map<string, Convite>()

	async findByTokenHash(tokenHash: string): Promise<Convite | null> {
		for (const convite of this.registros.values()) {
			if (convite.tokenHash === tokenHash) return copiar(convite)
		}
		return null
	}

	async findPendentePorEmail(email: string): Promise<Convite | null> {
		for (const convite of this.registros.values()) {
			if (convite.email === email && convite.aceitoEm === null) return copiar(convite)
		}
		return null
	}

	async insert(convite: Convite): Promise<void> {
		this.registros.set(convite.id.value, copiar(convite))
	}

	async save(convite: Convite): Promise<void> {
		this.registros.set(convite.id.value, copiar(convite))
	}
}
```

- [ ] **Passo 5: escrever o Drizzle**

```ts
// packages/api/src/equipe/repositories/DrizzleConviteRepository.ts
import { Convite } from '@equipe/entities'
import type { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { convite as conviteTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, eq, isNull } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { ConviteRepository } from './ConviteRepository'

type Row = typeof conviteTable.$inferSelect

const toEntity = (row: Row): Convite =>
	Convite.restore({
		id: row.id,
		nome: row.nome,
		email: row.email,
		papel: row.papel as Papel,
		tokenHash: row.tokenHash,
		expiraEm: row.expiraEm,
		aceitoEm: row.aceitoEm,
		criadoPor: row.criadoPor,
	})

@injectable()
export class DrizzleConviteRepository extends ConviteRepository {
	async findByTokenHash(tokenHash: string, tx?: Transaction): Promise<Convite | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(conviteTable)
			.where(eq(conviteTable.tokenHash, tokenHash))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async findPendentePorEmail(email: string, tx?: Transaction): Promise<Convite | null> {
		const [row] = await (tx ?? db)
			.select()
			.from(conviteTable)
			.where(and(eq(conviteTable.email, email), isNull(conviteTable.aceitoEm)))
			.limit(1)
		return row ? toEntity(row) : null
	}

	async insert(entity: Convite, tx?: Transaction): Promise<void> {
		await (tx ?? db).insert(conviteTable).values({
			id: entity.id.value,
			nome: entity.nome,
			email: entity.email,
			papel: entity.papel,
			tokenHash: entity.tokenHash,
			expiraEm: entity.expiraEm,
			aceitoEm: entity.aceitoEm,
			criadoPor: entity.criadoPor.value,
		})
	}

	/**
	 * Só `aceito_em` muda depois de emitido. Nome, papel, prazo e hash são a decisão de quem
	 * convidou, e regravá-los aqui permitiria adulterar o convite depois de enviado — trocar
	 * o papel de um link que já está na caixa de entrada de alguém.
	 */
	async save(entity: Convite, tx?: Transaction): Promise<void> {
		await (tx ?? db)
			.update(conviteTable)
			.set({ aceitoEm: entity.aceitoEm, updatedAt: new Date() })
			.where(eq(conviteTable.id, entity.id.value))
	}
}
```

Acrescentar os três ao `repositories/index.ts` e ao `registry.ts`:

```ts
	mock: [
		{ token: UsuarioRepository, instance: MockUsuarioRepository },
		{ token: ConviteRepository, instance: MockConviteRepository },
	],
```

e o par `ConviteRepository`/`DrizzleConviteRepository` em `integration` e `real`.

- [ ] **Passo 6: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/repositories/`
Esperado: PASS — 6 testes de convite em cada modo, mais os 8 de usuário.

- [ ] **Passo 7: commitar**

```bash
git add packages/api/src/equipe
git commit -m "feat(equipe): persist invites by token hash, and let only acceptance change one"
```

---

### Task 8: port `ProcessosDoCorrespondente`

**Arquivos:**
- Criar: `packages/api/src/equipe/repositories/ProcessosDoCorrespondente.ts`
- Criar: `packages/api/src/equipe/repositories/MockProcessosDoCorrespondente.ts`
- Criar: `packages/api/src/equipe/repositories/DrizzleProcessosDoCorrespondente.ts`
- Modificar: `packages/api/src/equipe/repositories/index.ts`
- Modificar: `packages/api/src/equipe/registry.ts`
- Teste: `packages/api/src/equipe/repositories/ProcessosDoCorrespondente.test.ts`

**Interfaces:**
- Produz:

```ts
interface MovimentoDeProcesso { processoId: string; origemId: string | null }

abstract contarAbertosPorCorrespondente(ids: string[], tx?: Transaction): Promise<Map<string, number>>
abstract transferir(processoIds: string[], destinoId: string, tx?: Transaction): Promise<MovimentoDeProcesso[]>
```

O mock ganha `semear(processoId, correspondenteId | null, aberto = true)`, usado pelos testes
das tarefas 12 e 13.

- [ ] **Passo 1: escrever o teste que falha**

Só o mock e o Drizzle vazio são testados aqui — não há tabela para exercitar.

```ts
// packages/api/src/equipe/repositories/ProcessosDoCorrespondente.test.ts
import { describe, expect, it } from 'bun:test'
import { DrizzleProcessosDoCorrespondente } from './DrizzleProcessosDoCorrespondente'
import { MockProcessosDoCorrespondente } from './MockProcessosDoCorrespondente'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'

describe('MockProcessosDoCorrespondente', () => {
	it('conta só os abertos', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A)
		processos.semear('p2', A)
		processos.semear('p3', A, false)
		processos.semear('p4', B)

		const carga = await processos.contarAbertosPorCorrespondente([A, B])

		expect(carga.get(A)).toBe(2)
		expect(carga.get(B)).toBe(1)
	})

	it('devolve zero para quem não tem processo, e não omite a chave', async () => {
		const processos = new MockProcessosDoCorrespondente()

		expect((await processos.contarAbertosPorCorrespondente([A])).get(A)).toBe(0)
	})

	it('transfere e informa de quem era', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A)
		processos.semear('p2', null)

		const movimentos = await processos.transferir(['p1', 'p2'], B)

		expect(movimentos).toEqual([
			{ processoId: 'p1', origemId: A },
			{ processoId: 'p2', origemId: null },
		])
		expect((await processos.contarAbertosPorCorrespondente([B])).get(B)).toBe(2)
	})

	it('processo inexistente no meio do lote não move nenhum', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A)

		const { error } = await tryCatchAsync(() => processos.transferir(['p1', 'inexistente'], B))

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		expect((await processos.contarAbertosPorCorrespondente([A])).get(A)).toBe(1)
		expect((await processos.contarAbertosPorCorrespondente([B])).get(B)).toBe(0)
	})

	it('processo já encerrado não se redistribui', async () => {
		const processos = new MockProcessosDoCorrespondente()
		processos.semear('p1', A, false)

		const { error } = await tryCatchAsync(() => processos.transferir(['p1'], B))

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
	})
})

describe('DrizzleProcessosDoCorrespondente', () => {
	it('conta zero enquanto não existe processo nenhum', async () => {
		const carga = await new DrizzleProcessosDoCorrespondente().contarAbertosPorCorrespondente([A])

		expect(carga.get(A)).toBe(0)
	})

	/** Não silencia: pedir para mover o que não existe é engano, e engano calado vira bug de tela. */
	it('recusa transferir enquanto não existe processo nenhum', async () => {
		const { error } = await tryCatchAsync(() =>
			new DrizzleProcessosDoCorrespondente().transferir(['p1'], B),
		)

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/repositories/ProcessosDoCorrespondente.test.ts`
Esperado: FAIL — os módulos não existem.

- [ ] **Passo 3: escrever o port**

```ts
// packages/api/src/equipe/repositories/ProcessosDoCorrespondente.ts
import type { Transaction } from '@shared/types/UnitOfWork'

export interface MovimentoDeProcesso {
	readonly processoId: string
	/** Nulo quando o processo estava sem dono — a fila de decisão do administrador. */
	readonly origemId: string | null
}

/**
 * A porta para os processos de financiamento, que ainda não existem.
 *
 * A carga do correspondente é contagem derivada, nunca coluna: contador denormalizado em
 * `usuario` divergiria da fonte no primeiro erro de transação, e a divergência apareceria
 * como distribuição injusta — o correspondente com contador errado deixa de receber, ou
 * recebe demais, e ninguém consegue explicar por quê.
 *
 * `Negociacao` e o processo da Caixa são de outra sprint. Este port existe para que a regra
 * de distribuição seja escrita e provada agora, contra o mock, e para que trocar a
 * implementação depois não toque em usecase nenhum.
 */
export abstract class ProcessosDoCorrespondente {
	/**
	 * Quantos processos abertos cada um destes ids tem. Todo id pedido volta no mapa, com
	 * zero quando não tem nenhum — omitir a chave obrigaria cada chamador a lembrar do
	 * `?? 0`, e quem esquecesse trataria "sem carga" como "sem resposta".
	 */
	abstract contarAbertosPorCorrespondente(
		ids: string[],
		tx?: Transaction,
	): Promise<Map<string, number>>

	/**
	 * Move todos os processos para o destino, ou nenhum.
	 *
	 * Falha com `PROCESSO_NAO_ENCONTRADO` se algum id não existe ou já está encerrado. Lote
	 * parcial deixaria a carga inconsistente sem como reconstruir quem estava com o quê.
	 */
	abstract transferir(
		processoIds: string[],
		destinoId: string,
		tx?: Transaction,
	): Promise<MovimentoDeProcesso[]>
}
```

- [ ] **Passo 4: escrever o mock**

```ts
// packages/api/src/equipe/repositories/MockProcessosDoCorrespondente.ts
import type { ApplicationErrors } from '@equipe/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import {
	type MovimentoDeProcesso,
	ProcessosDoCorrespondente,
} from './ProcessosDoCorrespondente'

interface Processo {
	correspondenteId: string | null
	aberto: boolean
}

@injectable()
export class MockProcessosDoCorrespondente extends ProcessosDoCorrespondente {
	private readonly processos = new Map<string, Processo>()

	/** Como o teste monta a carga sem precisar do agregado de financiamento. */
	semear(processoId: string, correspondenteId: string | null, aberto = true): void {
		this.processos.set(processoId, { correspondenteId, aberto })
	}

	async contarAbertosPorCorrespondente(ids: string[]): Promise<Map<string, number>> {
		const carga = new Map(ids.map(id => [id, 0]))

		for (const processo of this.processos.values()) {
			if (!processo.aberto || processo.correspondenteId === null) continue

			const atual = carga.get(processo.correspondenteId)
			if (atual !== undefined) carga.set(processo.correspondenteId, atual + 1)
		}

		return carga
	}

	/**
	 * Valida o lote inteiro antes de mover qualquer coisa. É o mock imitando a transação do
	 * banco: se ele movesse enquanto valida, o teste do lote com um id inválido passaria com
	 * metade dos processos já trocados.
	 */
	async transferir(processoIds: string[], destinoId: string): Promise<MovimentoDeProcesso[]> {
		const movimentos: MovimentoDeProcesso[] = []

		for (const processoId of processoIds) {
			const processo = this.processos.get(processoId)
			if (!processo || !processo.aberto) {
				throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO', { processoId })
			}
			movimentos.push({ processoId, origemId: processo.correspondenteId })
		}

		for (const movimento of movimentos) {
			this.processos.set(movimento.processoId, { correspondenteId: destinoId, aberto: true })
		}

		return movimentos
	}
}
```

- [ ] **Passo 5: escrever o Drizzle**

```ts
// packages/api/src/equipe/repositories/DrizzleProcessosDoCorrespondente.ts
import type { ApplicationErrors } from '@equipe/errors'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import {
	type MovimentoDeProcesso,
	ProcessosDoCorrespondente,
} from './ProcessosDoCorrespondente'

/**
 * A implementação que responde a verdade de hoje: não existe tabela de processo.
 *
 * Carga zero para todo mundo e transferência que recusa. Não é stub esquecido — é o que o
 * banco responderia se a tabela existisse e estivesse vazia. Quando `ProcessoCaixa` nascer,
 * as duas consultas entram aqui e nenhum usecase muda.
 *
 * Recusar em vez de devolver lista vazia é deliberado: `RedistribuirProcessos` chamado com
 * ids que não existem é engano de quem chamou, e responder "movi zero processos, tudo certo"
 * faria a tela mostrar sucesso para uma redistribuição que não aconteceu.
 */
@injectable()
export class DrizzleProcessosDoCorrespondente extends ProcessosDoCorrespondente {
	async contarAbertosPorCorrespondente(ids: string[]): Promise<Map<string, number>> {
		return new Map(ids.map(id => [id, 0]))
	}

	async transferir(processoIds: string[]): Promise<MovimentoDeProcesso[]> {
		const [primeiro] = processoIds
		throw new BaseError<ApplicationErrors>('PROCESSO_NAO_ENCONTRADO', { processoId: primeiro })
	}
}
```

Acrescentar ao `repositories/index.ts` e às três listas do `registry.ts` — `mock` recebe
`MockProcessosDoCorrespondente`, `integration` e `real` recebem o Drizzle.

- [ ] **Passo 6: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/repositories/ProcessosDoCorrespondente.test.ts`
Esperado: PASS, 7 testes.

- [ ] **Passo 7: commitar**

```bash
git add packages/api/src/equipe
git commit -m "feat(equipe): put the correspondent workload behind a port the financing table will fill"
```

---

### Task 9: port `ContasDeAcesso`

**Arquivos:**
- Criar: `packages/api/src/shared/auth/ContasDeAcesso.ts`
- Criar: `packages/api/src/shared/auth/MockContasDeAcesso.ts`
- Criar: `packages/api/src/shared/auth/SupabaseContasDeAcesso.ts`
- Modificar: `packages/api/src/shared/auth/index.ts`
- Modificar: `packages/api/src/shared/registry.ts`
- Teste: `packages/api/src/shared/auth/ContasDeAcesso.test.ts`

**Interfaces:**
- Produz:

```ts
type ContaErrors = 'EMAIL_JA_CADASTRADO' | 'FALHA_NA_CONTA_DE_ACESSO'
abstract criar(input: { email: string; senha: string }): Promise<string>  // devolve o id no Auth
```

O mock guarda os e-mails criados em `criadas: Map<string, string>` (e-mail → id) para o teste
da Task 11 conferir.

- [ ] **Passo 1: escrever o teste que falha**

O teste cobre o mock e o contrato. A implementação Supabase é exercitada no modo
`integration` da Task 11, contra o Auth local que o `supabase start` já sobe.

```ts
// packages/api/src/shared/auth/ContasDeAcesso.test.ts
import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { MockContasDeAcesso } from './MockContasDeAcesso'

describe('MockContasDeAcesso', () => {
	it('devolve um id de conta utilizável como id de usuário', async () => {
		const contas = new MockContasDeAcesso()

		const id = await contas.criar({ email: 'fulano@dwimoveisjp.com.br', senha: 'senha-boa-1234' })

		expect(id).toMatch(/^[0-9a-f-]{36}$/)
	})

	it('recusa o mesmo e-mail duas vezes, como o Auth recusa', async () => {
		const contas = new MockContasDeAcesso()
		await contas.criar({ email: 'fulano@dwimoveisjp.com.br', senha: 'senha-boa-1234' })

		const { error } = await tryCatchAsync(() =>
			contas.criar({ email: 'fulano@dwimoveisjp.com.br', senha: 'outra-senha-1234' }),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})

	it('registra o que criou, para o teste do aceite conferir', async () => {
		const contas = new MockContasDeAcesso()

		const id = await contas.criar({ email: 'fulano@dwimoveisjp.com.br', senha: 'senha-boa-1234' })

		expect(contas.criadas.get('fulano@dwimoveisjp.com.br')).toBe(id)
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/shared/auth/ContasDeAcesso.test.ts`
Esperado: FAIL — o módulo não existe.

- [ ] **Passo 3: escrever o port**

```ts
// packages/api/src/shared/auth/ContasDeAcesso.ts
export type ContaErrors = 'EMAIL_JA_CADASTRADO' | 'FALHA_NA_CONTA_DE_ACESSO'

/**
 * A porta por onde nasce uma conta de acesso.
 *
 * A identidade mora no Supabase Auth — e-mail, senha, segundo fator e sessão são dele — e
 * `usuario.id` referencia `auth.users(id)`. Convidar alguém, então, não é só inserir uma
 * linha: a conta do outro lado precisa existir antes, e é isto que a cria.
 *
 * **O 2FA não passa por aqui.** O enroll de MFA do Supabase é feito pelo cliente, com a
 * sessão da própria pessoa; a API nunca vê o segredo TOTP e não teria onde guardá-lo. A tela
 * de convite cria a senha por `AceitarConvite` e faz o enroll depois, já autenticada.
 *
 * Fica em `shared/auth` e não em `equipe` porque é infraestrutura de identidade, não regra de
 * equipe — o mesmo motivo que põe `buscarPerfilNoBanco` aqui.
 */
export abstract class ContasDeAcesso {
	/** Devolve o id da conta criada, que vira o `id` do `Usuario`. */
	abstract criar(input: { email: string; senha: string }): Promise<string>
}
```

- [ ] **Passo 4: escrever o mock**

```ts
// packages/api/src/shared/auth/MockContasDeAcesso.ts
import { randomUUID } from 'node:crypto'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ContasDeAcesso, type ContaErrors } from './ContasDeAcesso'

/**
 * Cria conta de mentira e lembra o que criou.
 *
 * Recusa e-mail repetido porque o Auth recusa: um mock mais permissivo que o serviço real
 * deixaria `AceitarConvite` passar no teste e falhar em produção, no caso em que alguém
 * convida um endereço que já tem conta.
 */
@injectable()
export class MockContasDeAcesso extends ContasDeAcesso {
	readonly criadas = new Map<string, string>()

	async criar({ email }: { email: string; senha: string }): Promise<string> {
		if (this.criadas.has(email)) {
			throw new BaseError<ContaErrors>('EMAIL_JA_CADASTRADO', { email })
		}

		const id = randomUUID()
		this.criadas.set(email, id)
		return id
	}
}
```

- [ ] **Passo 5: escrever a implementação Supabase**

```ts
// packages/api/src/shared/auth/SupabaseContasDeAcesso.ts
import { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { ContasDeAcesso, type ContaErrors } from './ContasDeAcesso'

interface RespostaDeErro {
	error_code?: string
	msg?: string
	message?: string
}

/**
 * Cria a conta pela Admin API do Auth, com a service role.
 *
 * `email_confirm: true` porque quem chega aqui já provou o endereço: o token do convite foi
 * entregue naquele e-mail e voltou. Pedir uma segunda confirmação faria a pessoa clicar em
 * dois links para o mesmo fim, e o segundo poderia nunca chegar.
 */
@injectable()
export class SupabaseContasDeAcesso extends ContasDeAcesso {
	private readonly baseUrl: string
	private readonly serviceRoleKey: string

	constructor() {
		super()

		const url = process.env.SUPABASE_URL
		const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

		if (!url || !serviceRoleKey) {
			throw new Error('Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para criar contas de acesso')
		}

		this.baseUrl = `${url.replace(/\/+$/, '')}/auth/v1`
		this.serviceRoleKey = serviceRoleKey
	}

	async criar({ email, senha }: { email: string; senha: string }): Promise<string> {
		const resposta = await tryCatchAsync(() =>
			fetch(`${this.baseUrl}/admin/users`, {
				method: 'POST',
				headers: {
					apikey: this.serviceRoleKey,
					authorization: `Bearer ${this.serviceRoleKey}`,
					'content-type': 'application/json',
				},
				body: JSON.stringify({ email, password: senha, email_confirm: true }),
			}),
		)

		if (resposta.error || !resposta.data) {
			throw new BaseError<ContaErrors>('FALHA_NA_CONTA_DE_ACESSO', { causa: resposta.error })
		}

		if (!resposta.data.ok) {
			const corpo = (await resposta.data.json().catch(() => ({}))) as RespostaDeErro
			const texto = `${corpo.error_code ?? ''} ${corpo.msg ?? corpo.message ?? ''}`.toLowerCase()

			/**
			 * O GoTrue responde 422 com `email_exists` — em versões mais antigas, só a mensagem
			 * "already been registered". Os dois casos são a mesma resposta de negócio, e virar
			 * 500 aqui faria a tela culpar o servidor por um endereço que a pessoa digitou.
			 */
			if (texto.includes('email_exists') || texto.includes('already been registered')) {
				throw new BaseError<ContaErrors>('EMAIL_JA_CADASTRADO', { email })
			}

			throw new BaseError<ContaErrors>('FALHA_NA_CONTA_DE_ACESSO', {
				status: resposta.data.status,
				corpo,
			})
		}

		const criada = (await resposta.data.json()) as { id?: string }
		if (!criada.id) {
			throw new BaseError<ContaErrors>('FALHA_NA_CONTA_DE_ACESSO', { motivo: 'conta criada sem id' })
		}

		return criada.id
	}
}
```

Acrescentar ao `shared/auth/index.ts`:

```ts
export * from './ContasDeAcesso'
export * from './MockContasDeAcesso'
export * from './SupabaseContasDeAcesso'
```

E ao `SHARED_REGISTRY`, no mesmo formato do `DocumentoStorage` — `mock` recebe
`MockContasDeAcesso`, `integration` e `real` recebem `SupabaseContasDeAcesso`. O modo
`integration` usa a implementação real de propósito: é o Auth local do `supabase start`, e o
modo existe para exercitar o serviço de verdade.

- [ ] **Passo 6: rodar e confirmar que passa**

De `packages/api`: `bun test src/shared/auth/`
Esperado: PASS, incluindo os testes de `verifyToken` que já existiam.

- [ ] **Passo 7: commitar**

```bash
git add packages/api/src/shared/auth packages/api/src/shared/registry.ts
git commit -m "feat(auth): open a port for creating the access account the invite needs"
```

---
### Task 10: `ConvidarUsuario` e `AceitarConvite`

**Arquivos:**
- Criar: `packages/api/src/equipe/usecases/ConvidarUsuario.ts`
- Criar: `packages/api/src/equipe/usecases/AceitarConvite.ts`
- Criar: `packages/api/src/equipe/usecases/index.ts`
- Modificar: `packages/api/src/shared/db/UniqueViolation.ts` (acrescentar constraints)
- Modificar: `packages/api/src/equipe/registry.ts`
- Teste: `packages/api/src/equipe/usecases/ConvidarUsuario.test.ts`
- Teste: `packages/api/src/equipe/usecases/AceitarConvite.test.ts`

**Interfaces:**
- Consome: `UsuarioRepository` (Task 6), `ConviteRepository` (Task 7), `ContasDeAcesso`
  (Task 9), `Convite`/`hashDeToken` (Task 4), `Usuario` (Task 3).
- Produz:
  - `ConvidarUsuario` — entrada `{ nome, email, papel }`, saída `{ id, token, expiraEm }`
  - `AceitarConvite` — entrada `{ token, senha }`, saída `{ usuarioId, papel }`

- [ ] **Passo 1: acrescentar as constraints traduzidas**

Em `packages/api/src/shared/db/UniqueViolation.ts`, dentro de `CONSTRAINT`:

```ts
	USUARIO_EMAIL_UNICO: 'usuario_email_unique',
	CONVITE_EMAIL_PENDENTE_UNICO: 'convite_email_pendente_unico',
```

- [ ] **Passo 2: escrever os testes que falham**

```ts
// packages/api/src/equipe/usecases/ConvidarUsuario.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite, hashDeToken, Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { ConvidarUsuario } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'

const EMAIL = 'novato@dwimoveisjp.com.br'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: CORRETOR_ID, email: 'admin@dwimoveisjp.com.br', papel },
})

describe('ConvidarUsuario', () => {
	let testBed: TestBed
	let convidar: ConvidarUsuario
	let convites: ConviteRepository
	let usuarios: UsuarioRepository

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		await semearCorretores()
		convidar = testBed.resolve(ConvidarUsuario)
		convites = testBed.resolve(ConviteRepository)
		usuarios = testBed.resolve(UsuarioRepository)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('devolve o token uma vez, e guarda só o hash', async () => {
		const { token } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		const guardado = await convites.findByTokenHash(hashDeToken(token))
		expect(guardado?.email).toBe(EMAIL)
		expect(guardado?.tokenHash).not.toBe(token)
	})

	it('o convite nasce pendente e com prazo no futuro', async () => {
		const { expiraEm } = await convidar.execute(
			{ nome: 'Novato', email: EMAIL, papel: Papel.CORRESPONDENTE },
			como(Papel.ADMIN_GERAL),
		)

		expect(expiraEm.getTime()).toBeGreaterThan(Date.now())
		expect((await convites.findPendentePorEmail(EMAIL))?.aceitoEm).toBeNull()
	})

	it('recusa convidar quem já tem convite pendente', async () => {
		await convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.ADMIN_GERAL))

		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CONVIDADO')
	})

	it('recusa convidar quem já está na equipe', async () => {
		const ja = Usuario.restore({
			id: CORRETOR_ID,
			nome: 'Corretor de Teste',
			email: 'corretor@dwimoveisjp.com.br',
			papel: Papel.CORRETOR,
			codigoCorretor: null,
			ativo: true,
			disponivel: true,
		})
		expect(await usuarios.findByEmail(ja.email)).not.toBeNull()

		const { error } = await tryCatchAsync(() =>
			convidar.execute(
				{ nome: 'Outro', email: 'corretor@dwimoveisjp.com.br', papel: Papel.CORRETOR },
				como(Papel.ADMIN_GERAL),
			),
		)

		expect((error as BaseError).code).toBe('EMAIL_JA_CADASTRADO')
	})

	it('reconvidar quem já aceitou e saiu não é bloqueado pelo convite antigo', async () => {
		const { convite } = Convite.create({
			nome: 'Ex',
			email: EMAIL,
			papel: Papel.CORRETOR,
			criadoPor: CORRETOR_ID,
		})
		await convites.insert(convite)
		convite.aceitar()
		await convites.save(convite)

		const { token } = await convidar.execute(
			{ nome: 'Ex', email: EMAIL, papel: Papel.CORRETOR },
			como(Papel.ADMIN_GERAL),
		)

		expect(await convites.findByTokenHash(hashDeToken(token))).not.toBeNull()
	})

	it('só o administrador geral convida', async () => {
		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() =>
				convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CORRETOR }, como(papel)),
			)

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('recusa convidar alguém como CLIENTE: o cliente não opera o Hub', async () => {
		const { error } = await tryCatchAsync(() =>
			convidar.execute({ nome: 'Novato', email: EMAIL, papel: Papel.CLIENTE }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).name).toBe('ZodError')
	})
})
```

```ts
// packages/api/src/equipe/usecases/AceitarConvite.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Convite } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { AceitarConvite } from '@equipe/usecases'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CORRETOR_ID, semearCorretores, TABELAS, TestBed } from '@test/support'

const EMAIL = 'novato@dwimoveisjp.com.br'
const SENHA = 'uma-senha-bem-comprida-1234'

describe('AceitarConvite', () => {
	let testBed: TestBed
	let aceitar: AceitarConvite
	let convites: ConviteRepository
	let usuarios: UsuarioRepository

	const convidar = async (papel: Papel, validadeEmHoras?: number): Promise<string> => {
		const { convite, token } = Convite.create({
			nome: 'Novato',
			email: EMAIL,
			papel,
			criadoPor: CORRETOR_ID,
			validadeEmHoras,
		})
		await convites.insert(convite)
		return token
	}

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		await semearCorretores()
		aceitar = testBed.resolve(AceitarConvite)
		convites = testBed.resolve(ConviteRepository)
		usuarios = testBed.resolve(UsuarioRepository)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('cria a pessoa com o papel do convite', async () => {
		const token = await convidar(Papel.CORRESPONDENTE)

		const { usuarioId, papel } = await aceitar.execute({ token, senha: SENHA })

		expect(papel).toBe(Papel.CORRESPONDENTE)
		expect((await usuarios.findById(usuarioId))?.email).toBe(EMAIL)
	})

	it('o corretor ganha código na criação, e um só', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

		expect((await usuarios.findById(usuarioId))?.codigoCorretor).not.toBeNull()
	})

	it('aceitar duas vezes falha na segunda', async () => {
		const token = await convidar(Papel.CORRETOR)
		await aceitar.execute({ token, senha: SENHA })

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }))

		expect((error as BaseError).code).toBe('CONVITE_JA_UTILIZADO')
	})

	it('token expirado falha com erro próprio', async () => {
		const token = await convidar(Papel.CORRETOR, -1)

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }))

		expect((error as BaseError).code).toBe('CONVITE_EXPIRADO')
	})

	it('token que não existe não revela nada além de não existir', async () => {
		const { error } = await tryCatchAsync(() => aceitar.execute({ token: 'chute', senha: SENHA }))

		expect((error as BaseError).code).toBe('CONVITE_NAO_ENCONTRADO')
	})

	it('o convite é invalidado na mesma transação em que a pessoa nasce', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { usuarioId } = await aceitar.execute({ token, senha: SENHA })

		expect(await convites.findPendentePorEmail(EMAIL)).toBeNull()
		expect(await usuarios.findById(usuarioId)).not.toBeNull()
	})

	it('é público: quem aceita ainda não tem conta para se autenticar', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: SENHA }, {}))

		expect(error).toBeNull()
	})

	it('recusa senha curta antes de criar conta nenhuma', async () => {
		const token = await convidar(Papel.CORRETOR)

		const { error } = await tryCatchAsync(() => aceitar.execute({ token, senha: '123' }))

		expect((error as BaseError).name).toBe('ZodError')
		expect(await convites.findPendentePorEmail(EMAIL)).not.toBeNull()
	})
})
```

- [ ] **Passo 3: rodar e confirmar que falham**

De `packages/api`: `bun test src/equipe/usecases/`
Esperado: FAIL — os usecases não existem.

- [ ] **Passo 4: implementar `ConvidarUsuario`**

```ts
// packages/api/src/equipe/usecases/ConvidarUsuario.ts
import { Convite } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * `PAPEIS_INTERNOS` e não `Papel`: `CLIENTE` não opera o Hub, e convidar alguém para ser
 * cliente criaria uma conta que passa pela autenticação e não tem tela nenhuma.
 */
export const ConvidarUsuarioInputSchema = z.object({
	nome: z.string().min(1).max(120),
	email: z.email().max(160),
	papel: z.enum(PAPEIS_INTERNOS),
})

export const ConvidarUsuarioOutputSchema = z.object({
	id: z.string(),
	/** A única vez que o token existe fora do navegador de quem foi convidado. */
	token: z.string(),
	expiraEm: z.date(),
})

/**
 * Abre a vaga na equipe. A conta de acesso não nasce aqui — nasce no aceite, para que
 * convite ignorado não deixe conta órfã ocupando o e-mail no reconvite.
 *
 * Quem entrega o token é assunto de notificação, que ainda não existe. Por ora ele volta na
 * resposta e o administrador o repassa; quando houver envio de e-mail, é aqui que ele entra.
 */
@injectable()
export class ConvidarUsuario extends Handler<
	typeof ConvidarUsuarioInputSchema,
	typeof ConvidarUsuarioOutputSchema
> {
	readonly name = 'convidar_usuario'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = ConvidarUsuarioInputSchema
	readonly outputSchema = ConvidarUsuarioOutputSchema

	constructor(
		private readonly conviteRepository: ConviteRepository,
		private readonly usuarioRepository: UsuarioRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			if (await this.usuarioRepository.findByEmail(input.email, transaction)) {
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CADASTRADO')
			}

			if (await this.conviteRepository.findPendentePorEmail(input.email, transaction)) {
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CONVIDADO')
			}

			const { convite, token } = Convite.create({
				nome: input.nome,
				email: input.email,
				papel: input.papel,
				criadoPor: ctx.usuario!.id,
			})

			/**
			 * As duas consultas acima não decidem corrida nenhuma: dois convites simultâneos
			 * para o mesmo endereço leem "não existe" antes de qualquer um gravar. O índice
			 * parcial é quem arbitra, e a violação vira o mesmo erro de negócio — sem isto a
			 * segunda requisição levaria 500 por uma resposta que é esperada.
			 */
			const gravado = await tryCatchAsync(() =>
				this.conviteRepository.insert(convite, transaction),
			)
			if (gravado.error) {
				if (ehViolacaoDeUnicidade(gravado.error, CONSTRAINT.CONVITE_EMAIL_PENDENTE_UNICO)) {
					throw new BaseError<ApplicationErrors>('EMAIL_JA_CONVIDADO')
				}
				throw gravado.error
			}

			return { id: convite.id.value, token, expiraEm: convite.expiraEm }
		})
	}
}
```

- [ ] **Passo 5: implementar `AceitarConvite`**

```ts
// packages/api/src/equipe/usecases/AceitarConvite.ts
import { hashDeToken, Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConviteRepository, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ContasDeAcesso } from '@shared/auth'
import { PAPEIS_INTERNOS } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Doze caracteres, sem exigir símbolo nem maiúscula.
 *
 * Regra de composição empurra a pessoa para `Senha@123`, que é curta e previsível. O que
 * defende de verdade é comprimento — e o segundo fator, que a tela configura logo depois.
 */
export const AceitarConviteInputSchema = z.object({
	token: z.string().min(1),
	senha: z.string().min(12).max(72),
})

export const AceitarConviteOutputSchema = z.object({
	usuarioId: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
})

/**
 * Fecha o convite e faz nascer a pessoa: conta no Auth, linha em `usuario` e token
 * invalidado, tudo de uma vez.
 *
 * **Público de propósito.** Quem aceita ainda não tem conta — exigir sessão aqui seria
 * exigir a conta que este usecase é encarregado de criar. O que autoriza é o token do
 * convite, que só quem recebeu o e-mail tem.
 *
 * O 2FA não é feito aqui: o enroll de MFA do Supabase acontece no cliente, com a sessão da
 * própria pessoa, depois do primeiro login.
 *
 * **Janela conhecida:** a conta no Auth é criada antes do `COMMIT`, porque `usuario.id`
 * referencia `auth.users(id)` e a linha não entra sem ela. Se o commit falhar depois disso,
 * fica uma conta sem perfil — que não autentica em lugar nenhum, porque `buscarPerfilNoBanco`
 * devolve nulo e o `Handler` recusa. O convite continua pendente, mas retentá-lo responde
 * `EMAIL_JA_CADASTRADO` e o administrador precisa apagar a conta órfã no painel do Supabase.
 * Fechar isso exigiria transação distribuída entre o Postgres e o Auth, que não existe; a
 * mitigação é a chamada externa ser a última coisa antes do commit.
 */
@injectable()
export class AceitarConvite extends Handler<
	typeof AceitarConviteInputSchema,
	typeof AceitarConviteOutputSchema
> {
	readonly name = 'aceitar_convite'
	override readonly publico = true
	readonly inputSchema = AceitarConviteInputSchema
	readonly outputSchema = AceitarConviteOutputSchema

	constructor(
		private readonly conviteRepository: ConviteRepository,
		private readonly usuarioRepository: UsuarioRepository,
		private readonly contasDeAcesso: ContasDeAcesso,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const convite = await this.conviteRepository.findByTokenHash(
				hashDeToken(input.token),
				transaction,
			)
			if (!convite) {
				throw new BaseError<ApplicationErrors>('CONVITE_NAO_ENCONTRADO')
			}

			/** Levanta `CONVITE_JA_UTILIZADO` ou `CONVITE_EXPIRADO` antes de qualquer efeito. */
			convite.aceitar()

			if (await this.usuarioRepository.findByEmail(convite.email, transaction)) {
				throw new BaseError<ApplicationErrors>('EMAIL_JA_CADASTRADO')
			}

			const contaId = await this.contasDeAcesso.criar({ email: convite.email, senha: input.senha })

			const usuario = Usuario.create({
				id: contaId,
				nome: convite.nome,
				email: convite.email,
				papel: convite.papel,
			})

			/**
			 * Colisão no código do corretor sobe como violação de unicidade e derruba a
			 * transação inteira, sem retentativa aqui. São 30⁶ combinações contra dezenas de
			 * corretores: o evento é raro a ponto de não pagar o savepoint que uma retentativa
			 * dentro da transação exigiria. E o desfecho já é correto — o convite volta a ficar
			 * pendente e a segunda tentativa sorteia outro código.
			 */
			await this.usuarioRepository.insert(usuario, transaction)
			await this.conviteRepository.save(convite, transaction)

			return { usuarioId: usuario.id.value, papel: usuario.papel }
		})
	}
}
```

```ts
// packages/api/src/equipe/usecases/index.ts
export * from './AceitarConvite'
export * from './ConvidarUsuario'
```

- [ ] **Passo 6: registrar os dois**

Em `registry.ts`, no molde do `estoque/registry.ts`:

```ts
const usecases = [AceitarConvite, ConvidarUsuario].map(instance => ({ token: instance, instance }))
```

e espalhar `...usecases` nas três listas.

- [ ] **Passo 7: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/usecases/`
Esperado: PASS — 7 de `ConvidarUsuario` e 8 de `AceitarConvite`.

- [ ] **Passo 8: commitar**

```bash
git add packages/api/src/equipe packages/api/src/shared/db/UniqueViolation.ts
git commit -m "feat(equipe): invite someone, and let acceptance be the thing that creates them"
```

---

### Task 11: `DesativarUsuario` e `EditarPermissoes`

**Arquivos:**
- Criar: `packages/api/src/equipe/usecases/DesativarUsuario.ts`
- Criar: `packages/api/src/equipe/usecases/EditarPermissoes.ts`
- Modificar: `packages/api/src/equipe/usecases/index.ts`, `registry.ts`
- Teste: `packages/api/src/equipe/usecases/AdministracaoDaEquipe.test.ts`

**Interfaces:**
- Produz:
  - `DesativarUsuario` — entrada `{ id, ativo: boolean }`, saída `{ id, ativo }`
  - `EditarPermissoes` — entrada `{ id, papel }`, saída `{ id, papel }`

Os dois compartilham a guarda do último administrador, escrita uma vez em
`garantirQueNaoEOUltimoAdmin(usuarios, alvo, transaction)` exportada de `DesativarUsuario.ts`.

- [ ] **Passo 1: escrever o teste que falha**

```ts
// packages/api/src/equipe/usecases/AdministracaoDaEquipe.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { DesativarUsuario, EditarPermissoes } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { semearContaDeAcesso, TABELAS, TestBed } from '@test/support'
import { randomUUID } from 'node:crypto'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('administração da equipe', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let desativar: DesativarUsuario
	let editar: EditarPermissoes

	const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		const pessoa = Usuario.create({
			id,
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel,
		})
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		usuarios = testBed.resolve(UsuarioRepository)
		desativar = testBed.resolve(DesativarUsuario)
		editar = testBed.resolve(EditarPermissoes)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o administrador desativa alguém da equipe', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		await desativar.execute({ id: corretor.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(false)
	})

	it('e reativa', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		await desativar.execute({ id: corretor.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		await desativar.execute({ id: corretor.id.value, ativo: true }, como(admin.id.value, Papel.ADMIN_GERAL))

		expect((await usuarios.findById(corretor.id.value))?.ativo).toBe(true)
	})

	it('ninguém se desativa: o administrador ficaria trancado do lado de fora', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		await criar(Papel.ADMIN_GERAL, 'outro')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: admin.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('NAO_PODE_DESATIVAR_A_SI_MESMO')
		expect((await usuarios.findById(admin.id.value))?.ativo).toBe(true)
	})

	/**
	 * Quando resta um administrador ativo, quem tenta desativá-lo é necessariamente ele
	 * mesmo — qualquer outro ator administrador seria um segundo ativo. Por isso a resposta
	 * aqui é `NAO_PODE_DESATIVAR_A_SI_MESMO`, e não `ULTIMO_ADMIN_GERAL`: as duas regras
	 * protegem o mesmo estado, e a de si mesmo é verificada primeiro.
	 *
	 * A guarda do último administrador continua em `DesativarUsuario` como defesa em
	 * profundidade — quem a alcança de verdade é `EditarPermissoes`, no teste seguinte, que
	 * não tem por que impedir alguém de mudar o próprio papel.
	 */
	it('o último administrador ativo não consegue sair, e a equipe não fica sem administração', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const unico = await criar(Papel.ADMIN_GERAL, 'unico')
		await desativar.execute({ id: unico.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: admin.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('NAO_PODE_DESATIVAR_A_SI_MESMO')
		expect((await usuarios.findById(admin.id.value))?.ativo).toBe(true)
	})

	it('com dois administradores ativos, um deles pode ser desativado', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const outro = await criar(Papel.ADMIN_GERAL, 'outro')

		await desativar.execute({ id: outro.id.value, ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL))

		expect((await usuarios.findById(outro.id.value))?.ativo).toBe(false)
	})

	it('rebaixar o último administrador geral tem o mesmo efeito, e a mesma recusa', async () => {
		const unico = await criar(Papel.ADMIN_GERAL, 'unico')

		const { error } = await tryCatchAsync(() =>
			editar.execute(
				{ id: unico.id.value, papel: Papel.CORRETOR },
				como(unico.id.value, Papel.ADMIN_GERAL),
			),
		)

		expect((error as BaseError).code).toBe('ULTIMO_ADMIN_GERAL')
		expect((await usuarios.findById(unico.id.value))?.papel).toBe(Papel.ADMIN_GERAL)
	})

	it('troca o papel de quem não é o último administrador', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		await editar.execute(
			{ id: corretor.id.value, papel: Papel.CORRESPONDENTE },
			como(admin.id.value, Papel.ADMIN_GERAL),
		)

		expect((await usuarios.findById(corretor.id.value))?.papel).toBe(Papel.CORRESPONDENTE)
	})

	it('trocar de papel não devolve nem retira o código do corretor', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const codigo = corretor.codigoCorretor?.value

		await editar.execute(
			{ id: corretor.id.value, papel: Papel.ADMIN_IMOVEIS },
			como(admin.id.value, Papel.ADMIN_GERAL),
		)

		expect((await usuarios.findById(corretor.id.value))?.codigoCorretor?.value).toBe(codigo)
	})

	it('recusa quem não existe', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')

		const { error } = await tryCatchAsync(() =>
			desativar.execute({ id: randomUUID(), ativo: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})

	/** `ADMIN_IMOVEIS` cuida do estoque. Não é administrador de gente. */
	it('só o administrador geral administra pessoas', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const alvo = await criar(Papel.CORRETOR, 'alvo')

		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const negado = await tryCatchAsync(() =>
				editar.execute({ id: alvo.id.value, papel: Papel.CORRESPONDENTE }, como(admin.id.value, papel)),
			)
			expect((negado.error as BaseError).code).toBe('NAO_AUTORIZADO')

			const tambemNegado = await tryCatchAsync(() =>
				desativar.execute({ id: alvo.id.value, ativo: false }, como(admin.id.value, papel)),
			)
			expect((tambemNegado.error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/usecases/AdministracaoDaEquipe.test.ts`
Esperado: FAIL — os usecases não existem.

- [ ] **Passo 3: implementar `DesativarUsuario`**

```ts
// packages/api/src/equipe/usecases/DesativarUsuario.ts
import type { Usuario } from '@equipe/entities'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DesativarUsuarioInputSchema = z.object({
	id: z.uuid(),
	/** Um endpoint só para os dois sentidos: a tela A11 tem um interruptor, não dois botões. */
	ativo: z.coerce.boolean(),
})

export const DesativarUsuarioOutputSchema = z.object({
	id: z.string(),
	ativo: z.boolean(),
})

/**
 * Recusa deixar a equipe sem quem a administre.
 *
 * A contagem trava as linhas antes de contar. Sem o lock, dois administradores saindo ao
 * mesmo tempo leem "somos dois", os dois passam, e o sistema fica sem nenhum — ninguém para
 * convidar, trocar papel ou redistribuir, e sem caminho de volta pela própria API.
 *
 * Mora aqui, e é chamada também por `EditarPermissoes`, porque rebaixar o último
 * administrador produz exatamente o mesmo estado que desativá-lo. Duas cópias desta regra é
 * como uma delas acaba mais permissiva que a outra.
 */
export async function garantirQueNaoEOUltimoAdmin(
	usuarios: UsuarioRepository,
	alvo: Usuario,
	transaction: Transaction,
): Promise<void> {
	if (alvo.papel !== Papel.ADMIN_GERAL || !alvo.ativo) return

	const ativos = await usuarios.travarAdminsGeraisAtivos(transaction)
	if (ativos.length <= 1) {
		throw new BaseError<ApplicationErrors>('ULTIMO_ADMIN_GERAL')
	}
}

@injectable()
export class DesativarUsuario extends Handler<
	typeof DesativarUsuarioInputSchema,
	typeof DesativarUsuarioOutputSchema
> {
	readonly name = 'desativar_usuario'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DesativarUsuarioInputSchema
	readonly outputSchema = DesativarUsuarioOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/**
			 * A si mesmo é verificado antes de tudo, e independe de ser o último: um
			 * administrador que se desativa fica trancado do lado de fora e precisa de outra
			 * pessoa para voltar. Desativar é sobre outra pessoa — sair é assunto de quem fica.
			 */
			if (!input.ativo && input.id === ctx.usuario!.id) {
				throw new BaseError<ApplicationErrors>('NAO_PODE_DESATIVAR_A_SI_MESMO')
			}

			const alvo = await this.usuarioRepository.findById(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			if (input.ativo) {
				alvo.reativar()
			} else {
				await garantirQueNaoEOUltimoAdmin(this.usuarioRepository, alvo, transaction)
				alvo.desativar()
			}

			await this.usuarioRepository.save(alvo, transaction)

			return { id: alvo.id.value, ativo: alvo.ativo }
		})
	}
}
```

- [ ] **Passo 4: implementar `EditarPermissoes`**

```ts
// packages/api/src/equipe/usecases/EditarPermissoes.ts
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { garantirQueNaoEOUltimoAdmin } from './DesativarUsuario'

export const EditarPermissoesInputSchema = z.object({
	id: z.uuid(),
	papel: z.enum(PAPEIS_INTERNOS),
})

export const EditarPermissoesOutputSchema = z.object({
	id: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
})

/**
 * Troca o papel de alguém da equipe.
 *
 * O código do corretor não acompanha a troca — não é emitido para quem virou corretor agora,
 * nem retirado de quem deixou de ser. Ele identifica um link que já circula, não um cargo.
 */
@injectable()
export class EditarPermissoes extends Handler<
	typeof EditarPermissoesInputSchema,
	typeof EditarPermissoesOutputSchema
> {
	readonly name = 'editar_permissoes'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = EditarPermissoesInputSchema
	readonly outputSchema = EditarPermissoesOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const alvo = await this.usuarioRepository.findById(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			/** Rebaixar o último administrador deixa a equipe sem administração, igual a desativá-lo. */
			if (input.papel !== Papel.ADMIN_GERAL) {
				await garantirQueNaoEOUltimoAdmin(this.usuarioRepository, alvo, transaction)
			}

			alvo.trocarPapel(input.papel)
			await this.usuarioRepository.save(alvo, transaction)

			return { id: alvo.id.value, papel: alvo.papel }
		})
	}
}
```

Acrescentar os dois ao `usecases/index.ts` e à lista `usecases` do `registry.ts`.

- [ ] **Passo 5: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/usecases/AdministracaoDaEquipe.test.ts`
Esperado: PASS, 10 testes.

- [ ] **Passo 6: commitar**

```bash
git add packages/api/src/equipe
git commit -m "feat(equipe): never let the team lose its last general admin"
```

---
### Task 12: `DefinirDisponibilidade` e `ListarEquipe`

**Arquivos:**
- Criar: `packages/api/src/equipe/usecases/DefinirDisponibilidade.ts`
- Criar: `packages/api/src/equipe/usecases/ListarEquipe.ts`
- Modificar: `packages/api/src/equipe/usecases/index.ts`, `registry.ts`
- Teste: `packages/api/src/equipe/usecases/DefinirDisponibilidade.test.ts`
- Teste: `packages/api/src/equipe/usecases/ListarEquipe.test.ts`

**Interfaces:**
- Produz:
  - `DefinirDisponibilidade` — entrada `{ id, disponivel }`, saída `{ id, disponivel }`
  - `ListarEquipe` — entrada `PaginaSchema`, saída
    `{ equipe: Array<{ id, nome, email, papel, codigoCorretor, ativo, disponivel, carga }>, limite, offset }`

- [ ] **Passo 1: escrever os testes que falham**

```ts
// packages/api/src/equipe/usecases/DefinirDisponibilidade.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { DefinirDisponibilidade } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { semearContaDeAcesso, TABELAS, TestBed } from '@test/support'
import { randomUUID } from 'node:crypto'

const como = (id: string, papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})

describe('DefinirDisponibilidade', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let definir: DefinirDisponibilidade

	const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
		const id = randomUUID()
		await semearContaDeAcesso(id)
		const pessoa = Usuario.create({
			id,
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel,
		})
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY],
			tables: TABELAS,
		})
		await testBed.reset()
		usuarios = testBed.resolve(UsuarioRepository)
		definir = testBed.resolve(DefinirDisponibilidade)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('o correspondente sai do rodízio no próprio registro', async () => {
		const eu = await criar(Papel.CORRESPONDENTE, 'eu')

		await definir.execute(
			{ id: eu.id.value, disponivel: false },
			como(eu.id.value, Papel.CORRESPONDENTE),
		)

		expect((await usuarios.findById(eu.id.value))?.disponivel).toBe(false)
	})

	it('o correspondente não mexe na disponibilidade de outro', async () => {
		const eu = await criar(Papel.CORRESPONDENTE, 'eu')
		const outro = await criar(Papel.CORRESPONDENTE, 'outro')

		const { error } = await tryCatchAsync(() =>
			definir.execute(
				{ id: outro.id.value, disponivel: false },
				como(eu.id.value, Papel.CORRESPONDENTE),
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		expect((await usuarios.findById(outro.id.value))?.disponivel).toBe(true)
	})

	it('o administrador geral mexe na de qualquer um', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')

		await definir.execute(
			{ id: correspondente.id.value, disponivel: false },
			como(admin.id.value, Papel.ADMIN_GERAL),
		)

		expect((await usuarios.findById(correspondente.id.value))?.disponivel).toBe(false)
	})

	it('disponibilidade de quem não é correspondente é recusada, não ignorada', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')
		const corretor = await criar(Papel.CORRETOR, 'corretor')

		const { error } = await tryCatchAsync(() =>
			definir.execute(
				{ id: corretor.id.value, disponivel: false },
				como(admin.id.value, Papel.ADMIN_GERAL),
			),
		)

		expect((error as BaseError).code).toBe('DISPONIBILIDADE_NAO_SE_APLICA')
	})

	it('o corretor não mexe na disponibilidade de ninguém', async () => {
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const correspondente = await criar(Papel.CORRESPONDENTE, 'corresp')

		const { error } = await tryCatchAsync(() =>
			definir.execute(
				{ id: correspondente.id.value, disponivel: false },
				como(corretor.id.value, Papel.CORRETOR),
			),
		)

		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('recusa quem não existe', async () => {
		const admin = await criar(Papel.ADMIN_GERAL, 'admin')

		const { error } = await tryCatchAsync(() =>
			definir.execute({ id: randomUUID(), disponivel: false }, como(admin.id.value, Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})
})
```

```ts
// packages/api/src/equipe/usecases/ListarEquipe.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import {
	type MockProcessosDoCorrespondente,
	ProcessosDoCorrespondente,
	UsuarioRepository,
} from '@equipe/repositories'
import { ListarEquipe } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, TestBed } from '@test/support'
import { randomUUID } from 'node:crypto'

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: randomUUID(), email: 'quem@dwimoveisjp.com.br', papel },
})

/** Modo `mock`: a carga só existe contra o `MockProcessosDoCorrespondente`. */
describe('ListarEquipe', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let listar: ListarEquipe

	const criar = async (papel: Papel, sufixo: string): Promise<Usuario> => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel,
		})
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		processos = testBed.resolve(ProcessosDoCorrespondente) as MockProcessosDoCorrespondente
		listar = testBed.resolve(ListarEquipe)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('lista a equipe com papel e código', async () => {
		const corretor = await criar(Papel.CORRETOR, 'a')

		const { equipe } = await listar.execute({}, como(Papel.ADMIN_GERAL))

		expect(equipe).toHaveLength(1)
		expect(equipe[0]?.papel).toBe(Papel.CORRETOR)
		expect(equipe[0]?.codigoCorretor).toBe(corretor.codigoCorretor?.value ?? null)
	})

	it('a carga listada é a contagem real de processos abertos', async () => {
		const correspondente = await criar(Papel.CORRESPONDENTE, 'b')
		processos.semear('p1', correspondente.id.value)
		processos.semear('p2', correspondente.id.value)
		processos.semear('p3', correspondente.id.value, false)

		const { equipe } = await listar.execute({}, como(Papel.ADMIN_GERAL))

		expect(equipe[0]?.carga).toBe(2)
	})

	it('quem não é correspondente tem carga zero, não nula', async () => {
		await criar(Papel.CORRETOR, 'c')

		const { equipe } = await listar.execute({}, como(Papel.ADMIN_GERAL))

		expect(equipe[0]?.carga).toBe(0)
	})

	it('só o administrador geral vê a equipe', async () => {
		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() => listar.execute({}, como(papel)))

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falham**

De `packages/api`: `bun test src/equipe/usecases/DefinirDisponibilidade.test.ts src/equipe/usecases/ListarEquipe.test.ts`
Esperado: FAIL — os usecases não existem.

- [ ] **Passo 3: implementar `DefinirDisponibilidade`**

```ts
// packages/api/src/equipe/usecases/DefinirDisponibilidade.ts
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import type { AuthErrors } from '@shared/auth'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DefinirDisponibilidadeInputSchema = z.object({
	id: z.uuid(),
	disponivel: z.coerce.boolean(),
})

export const DefinirDisponibilidadeOutputSchema = z.object({
	id: z.string(),
	disponivel: z.boolean(),
})

/**
 * Liga e desliga alguém do rodízio do correspondente.
 *
 * Os dois papéis chegam aqui, e cada um alcança coisas diferentes: o correspondente mexe no
 * próprio registro — é ele quem sabe que saiu de férias — e o administrador mexe no de
 * qualquer um. A checagem compara `ctx.usuario.id` com o `:id` da rota, porque `papeis`
 * sozinho não distingue "o próprio" de "o de outra pessoa".
 */
@injectable()
export class DefinirDisponibilidade extends Handler<
	typeof DefinirDisponibilidadeInputSchema,
	typeof DefinirDisponibilidadeOutputSchema
> {
	readonly name = 'definir_disponibilidade'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = DefinirDisponibilidadeInputSchema
	readonly outputSchema = DefinirDisponibilidadeOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const quem = ctx.usuario!
			if (quem.papel !== Papel.ADMIN_GERAL && quem.id !== input.id) {
				throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { usecase: this.name })
			}

			const alvo = await this.usuarioRepository.findById(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			/** Recusa quando o papel não é correspondente — ver a nota na entidade. */
			alvo.definirDisponibilidade(input.disponivel)
			await this.usuarioRepository.save(alvo, transaction)

			return { id: alvo.id.value, disponivel: alvo.disponivel }
		})
	}
}
```

- [ ] **Passo 4: implementar `ListarEquipe`**

```ts
// packages/api/src/equipe/usecases/ListarEquipe.ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { PAPEIS_INTERNOS, Papel } from '@shared/auth'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarEquipeInputSchema = PaginaSchema

export const MembroDaEquipeSchema = z.object({
	id: z.string(),
	nome: z.string(),
	email: z.string(),
	papel: z.enum(PAPEIS_INTERNOS),
	codigoCorretor: z.string().nullable(),
	ativo: z.boolean(),
	disponivel: z.boolean(),
	/** Processos abertos. Zero para quem não é correspondente — ver a nota abaixo. */
	carga: z.number(),
})

export const ListarEquipeOutputSchema = z.object({
	equipe: z.array(MembroDaEquipeSchema),
	limite: z.number(),
	offset: z.number(),
})

/**
 * A tela A11: quem é a equipe, com papel, situação e carga.
 *
 * A carga é contada aqui, a partir dos processos, e não lida de uma coluna: contador
 * denormalizado divergiria da fonte no primeiro erro de transação, e a divergência
 * apareceria como distribuição injusta que ninguém consegue explicar.
 *
 * Uma consulta só para a página inteira, e não uma por pessoa: `ListarEquipe` é a tela que
 * mais se abre no Hub administrativo, e uma consulta por linha viraria vinte consultas por
 * abertura.
 */
@injectable()
export class ListarEquipe extends Handler<
	typeof ListarEquipeInputSchema,
	typeof ListarEquipeOutputSchema
> {
	readonly name = 'listar_equipe'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarEquipeInputSchema
	readonly outputSchema = ListarEquipeOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const equipe = await this.usuarioRepository.findMany(input, ctx.tx)

		const correspondentes = equipe
			.filter(pessoa => pessoa.papel === Papel.CORRESPONDENTE)
			.map(pessoa => pessoa.id.value)
		const carga = await this.processos.contarAbertosPorCorrespondente(correspondentes, ctx.tx)

		return {
			limite: input.limite,
			offset: input.offset,
			equipe: equipe.map(pessoa => ({
				id: pessoa.id.value,
				nome: pessoa.nome,
				email: pessoa.email,
				papel: pessoa.papel as (typeof PAPEIS_INTERNOS)[number],
				codigoCorretor: pessoa.codigoCorretor?.value ?? null,
				ativo: pessoa.ativo,
				disponivel: pessoa.disponivel,
				/** Zero, e não nulo: a tela mostra um número, e nulo viraria um traço a explicar. */
				carga: carga.get(pessoa.id.value) ?? 0,
			})),
		}
	}
}
```

Acrescentar os dois ao `usecases/index.ts` e ao `registry.ts`.

- [ ] **Passo 5: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/usecases/`
Esperado: PASS — 6 de disponibilidade e 4 de listagem, mais os anteriores.

- [ ] **Passo 6: commitar**

```bash
git add packages/api/src/equipe
git commit -m "feat(equipe): show the team with a workload counted from the source"
```

---

### Task 13: `EscolherCorrespondente`

**Arquivos:**
- Criar: `packages/api/src/equipe/usecases/EscolherCorrespondente.ts`
- Modificar: `packages/api/src/equipe/usecases/index.ts`, `registry.ts`
- Teste: `packages/api/src/equipe/usecases/EscolherCorrespondente.test.ts`

**Interfaces:**
- Produz: `EscolherCorrespondente` — entrada `{}`, saída `{ correspondenteId: string }`.
  **Sem rota.** Chamado pelo usecase de negociação com o `ctx` recebido.

- [ ] **Passo 1: escrever o teste que falha**

```ts
// packages/api/src/equipe/usecases/EscolherCorrespondente.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import {
	type MockProcessosDoCorrespondente,
	ProcessosDoCorrespondente,
	UsuarioRepository,
} from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, TestBed } from '@test/support'
import { randomUUID } from 'node:crypto'

const corretor = (): { usuario: AuthenticatedUser } => ({
	usuario: { id: randomUUID(), email: 'corretor@dwimoveisjp.com.br', papel: Papel.CORRETOR },
})

describe('EscolherCorrespondente', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let escolher: EscolherCorrespondente

	const criar = async (sufixo: string, ajustar?: (u: Usuario) => void): Promise<Usuario> => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Correspondente ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel: Papel.CORRESPONDENTE,
		})
		ajustar?.(pessoa)
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		processos = testBed.resolve(ProcessosDoCorrespondente) as MockProcessosDoCorrespondente
		escolher = testBed.resolve(EscolherCorrespondente)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('escolhe quem tem menos processos abertos', async () => {
		const carregado = await criar('carregado')
		const leve = await criar('leve')
		processos.semear('p1', carregado.id.value)
		processos.semear('p2', carregado.id.value)
		processos.semear('p3', leve.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(leve.id.value)
	})

	it('processo encerrado não conta como carga', async () => {
		const a = await criar('a')
		const b = await criar('b')
		processos.semear('p1', a.id.value, false)
		processos.semear('p2', b.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(a.id.value)
	})

	it('com empate, o escolhido sai do conjunto dos empatados', async () => {
		const a = await criar('a')
		const b = await criar('b')
		const empatados = new Set([a.id.value, b.id.value])

		for (let i = 0; i < 20; i++) {
			const { correspondenteId } = await escolher.execute({}, corretor())
			expect(empatados.has(correspondenteId)).toBe(true)
		}
	})

	/**
	 * Um sorteio que sempre devolve o mesmo passaria no teste acima. Com dois empatados, 50
	 * execuções saírem todas iguais tem probabilidade 2⁻⁴⁹ — se este teste falhar, o
	 * desempate não está sorteando.
	 */
	it('com empate, o desempate é sorteio e não ordem fixa', async () => {
		const a = await criar('a')
		const b = await criar('b')

		const vencedores = new Set<string>()
		for (let i = 0; i < 50; i++) {
			vencedores.add((await escolher.execute({}, corretor())).correspondenteId)
		}

		expect(vencedores.size).toBe(2)
		expect(vencedores.has(a.id.value)).toBe(true)
		expect(vencedores.has(b.id.value)).toBe(true)
	})

	it('correspondente indisponível nunca é escolhido, mesmo sem carga nenhuma', async () => {
		const disponivel = await criar('disponivel')
		await criar('indisponivel', u => u.definirDisponibilidade(false))
		processos.semear('p1', disponivel.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(disponivel.id.value)
	})

	it('correspondente inativo nunca é escolhido', async () => {
		const ativo = await criar('ativo')
		await criar('inativo', u => u.desativar())
		processos.semear('p1', ativo.id.value)

		const { correspondenteId } = await escolher.execute({}, corretor())

		expect(correspondenteId).toBe(ativo.id.value)
	})

	it('sem ninguém disponível responde o código próprio, e não 500 nem alguém inativo', async () => {
		await criar('inativo', u => u.desativar())
		await criar('indisponivel', u => u.definirDisponibilidade(false))

		const { error } = await tryCatchAsync(() => escolher.execute({}, corretor()))

		expect((error as BaseError).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
	})

	it('exige sessão: quem chama é o usecase da negociação, com o ctx dele', async () => {
		await criar('a')

		const { error } = await tryCatchAsync(() => escolher.execute({}, {}))

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/usecases/EscolherCorrespondente.test.ts`
Esperado: FAIL — o usecase não existe.

- [ ] **Passo 3: implementar**

```ts
// packages/api/src/equipe/usecases/EscolherCorrespondente.ts
import { randomInt } from 'node:crypto'
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EscolherCorrespondenteInputSchema = z.object({})

export const EscolherCorrespondenteOutputSchema = z.object({
	correspondenteId: z.string(),
})

/**
 * Quem recebe o próximo processo de financiamento.
 *
 * **Não tem rota, e nem por isso é público.** Quem chama é o usecase da negociação, passando
 * o `ctx` que recebeu — a atribuição é disparada pela negociação, não por uma tela de
 * equipe. `papeis` fica indefinido, o que no `Handler` significa "basta estar autenticado":
 * quem inicia a negociação é o corretor, e é a negociação que decide se ele podia.
 *
 * É por isto que a permissão vive no `Handler` e não na rota. Não há rota onde colocá-la.
 */
@injectable()
export class EscolherCorrespondente extends Handler<
	typeof EscolherCorrespondenteInputSchema,
	typeof EscolherCorrespondenteOutputSchema
> {
	readonly name = 'escolher_correspondente'
	readonly inputSchema = EscolherCorrespondenteInputSchema
	readonly outputSchema = EscolherCorrespondenteOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		/** O filtro é do repositório: ativo, disponível e correspondente. Ninguém mais entra. */
		const candidatos = await this.usuarioRepository.findCorrespondentesDisponiveis(ctx.tx)

		/**
		 * Estado real, não exceção esquecida. A negociação segue sem atribuição e entra na
		 * fila de decisão do administrador — atribuir a alguém inativo para "não travar"
		 * mandaria o processo para quem não vai olhar para ele.
		 */
		if (candidatos.length === 0) {
			throw new BaseError<ApplicationErrors>('SEM_CORRESPONDENTE_DISPONIVEL')
		}

		const ids = candidatos.map(pessoa => pessoa.id.value)
		const carga = await this.processos.contarAbertosPorCorrespondente(ids, ctx.tx)

		const menor = Math.min(...ids.map(id => carga.get(id) ?? 0))
		const empatados = ids.filter(id => (carga.get(id) ?? 0) === menor)

		/**
		 * Sorteio, e não o primeiro da lista: com a fila vazia todo mundo empata em zero, e
		 * "o primeiro" seria sempre a mesma pessoa — quem tem o menor id receberia todo
		 * processo novo até acumular um a mais que os outros.
		 *
		 * `randomInt` do `node:crypto` pelo mesmo motivo do código do corretor: distribuição
		 * uniforme de verdade, sem o viés de módulo que `Math.random()` mal usado produz.
		 */
		return { correspondenteId: empatados[randomInt(empatados.length)] as string }
	}
}
```

Acrescentar ao `usecases/index.ts` e ao `registry.ts`.

- [ ] **Passo 4: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/usecases/EscolherCorrespondente.test.ts`
Esperado: PASS, 8 testes.

- [ ] **Passo 5: commitar**

```bash
git add packages/api/src/equipe
git commit -m "feat(equipe): pick the least loaded correspondent, and draw lots on a tie"
```

---
### Task 14: `RedistribuirProcessos`

**Arquivos:**
- Criar: `packages/api/src/equipe/repositories/RedistribuicaoRepository.ts` (+ Mock + Drizzle)
- Criar: `packages/api/src/equipe/usecases/RedistribuirProcessos.ts`
- Modificar: `packages/api/src/equipe/repositories/index.ts`, `usecases/index.ts`, `registry.ts`
- Teste: `packages/api/src/equipe/usecases/RedistribuirProcessos.test.ts`

**Interfaces:**
- Produz:
  - `RedistribuicaoRepository.registrar(movimentos: RegistroDeRedistribuicao[], tx?): Promise<void>`
    e `listarPorProcesso(processoId, tx?): Promise<RegistroDeRedistribuicao[]>`
  - `interface RegistroDeRedistribuicao { processoId, origemId: string | null, destinoId, movidoPor }`
  - `RedistribuirProcessos` — entrada `{ processoIds: string[], destinoId }`, saída `{ movidos: number }`

- [ ] **Passo 1: escrever o teste que falha**

```ts
// packages/api/src/equipe/usecases/RedistribuirProcessos.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import {
	type MockProcessosDoCorrespondente,
	ProcessosDoCorrespondente,
	RedistribuicaoRepository,
	UsuarioRepository,
} from '@equipe/repositories'
import { RedistribuirProcessos } from '@equipe/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TABELAS, TestBed } from '@test/support'
import { randomUUID } from 'node:crypto'

const ADMIN = randomUUID()

const como = (papel: Papel): { usuario: AuthenticatedUser } => ({
	usuario: { id: ADMIN, email: 'admin@dwimoveisjp.com.br', papel },
})

describe('RedistribuirProcessos', () => {
	let testBed: TestBed
	let usuarios: UsuarioRepository
	let processos: MockProcessosDoCorrespondente
	let auditoria: RedistribuicaoRepository
	let redistribuir: RedistribuirProcessos

	const criar = async (papel: Papel, sufixo: string, ajustar?: (u: Usuario) => void) => {
		const pessoa = Usuario.create({
			id: randomUUID(),
			nome: `Pessoa ${sufixo}`,
			email: `${sufixo}@dwimoveisjp.com.br`,
			papel,
		})
		ajustar?.(pessoa)
		await usuarios.insert(pessoa)
		return pessoa
	}

	beforeEach(async () => {
		testBed = await TestBed.create('mock', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		usuarios = testBed.resolve(UsuarioRepository)
		processos = testBed.resolve(ProcessosDoCorrespondente) as MockProcessosDoCorrespondente
		auditoria = testBed.resolve(RedistribuicaoRepository)
		redistribuir = testBed.resolve(RedistribuirProcessos)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('move um processo e registra origem, destino e autor', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)

		const { movidos } = await redistribuir.execute(
			{ processoIds: ['p1'], destinoId: destino.id.value },
			como(Papel.ADMIN_GERAL),
		)

		expect(movidos).toBe(1)
		expect(await auditoria.listarPorProcesso('p1')).toEqual([
			{
				processoId: 'p1',
				origemId: origem.id.value,
				destinoId: destino.id.value,
				movidoPor: ADMIN,
			},
		])
	})

	it('move em lote e a carga acompanha', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)
		processos.semear('p2', origem.id.value)

		await redistribuir.execute(
			{ processoIds: ['p1', 'p2'], destinoId: destino.id.value },
			como(Papel.ADMIN_GERAL),
		)

		const carga = await processos.contarAbertosPorCorrespondente([origem.id.value, destino.id.value])
		expect(carga.get(origem.id.value)).toBe(0)
		expect(carga.get(destino.id.value)).toBe(2)
	})

	it('um processo inválido no meio do lote não move nenhum, e não audita nada', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)

		const { error } = await tryCatchAsync(() =>
			redistribuir.execute(
				{ processoIds: ['p1', 'inexistente'], destinoId: destino.id.value },
				como(Papel.ADMIN_GERAL),
			),
		)

		expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')

		const carga = await processos.contarAbertosPorCorrespondente([origem.id.value, destino.id.value])
		expect(carga.get(origem.id.value)).toBe(1)
		expect(carga.get(destino.id.value)).toBe(0)
		expect(await auditoria.listarPorProcesso('p1')).toEqual([])
	})

	it('a carga listada bate com a contagem real depois de redistribuir', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')
		processos.semear('p1', origem.id.value)
		processos.semear('p2', origem.id.value)
		processos.semear('p3', origem.id.value)

		await redistribuir.execute(
			{ processoIds: ['p1', 'p2'], destinoId: destino.id.value },
			como(Papel.ADMIN_GERAL),
		)

		const carga = await processos.contarAbertosPorCorrespondente([origem.id.value, destino.id.value])
		expect(carga.get(origem.id.value)).toBe(1)
		expect(carga.get(destino.id.value)).toBe(2)
	})

	it('recusa destino que não existe', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		processos.semear('p1', origem.id.value)

		const { error } = await tryCatchAsync(() =>
			redistribuir.execute({ processoIds: ['p1'], destinoId: randomUUID() }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).code).toBe('USUARIO_NAO_ENCONTRADO')
	})

	it('recusa destino que não é correspondente ativo', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const corretor = await criar(Papel.CORRETOR, 'corretor')
		const inativo = await criar(Papel.CORRESPONDENTE, 'inativo', u => u.desativar())
		processos.semear('p1', origem.id.value)

		for (const destino of [corretor, inativo]) {
			const { error } = await tryCatchAsync(() =>
				redistribuir.execute(
					{ processoIds: ['p1'], destinoId: destino.id.value },
					como(Papel.ADMIN_GERAL),
				),
			)

			expect((error as BaseError).code).toBe('DESTINO_INVALIDO')
		}
	})

	/** Indisponível sai do rodízio automático, e ainda assim pode receber na mão. */
	it('aceita destino indisponível: sair do rodízio não é sair da equipe', async () => {
		const origem = await criar(Papel.CORRESPONDENTE, 'origem')
		const ferias = await criar(Papel.CORRESPONDENTE, 'ferias', u => u.definirDisponibilidade(false))
		processos.semear('p1', origem.id.value)

		const { movidos } = await redistribuir.execute(
			{ processoIds: ['p1'], destinoId: ferias.id.value },
			como(Papel.ADMIN_GERAL),
		)

		expect(movidos).toBe(1)
	})

	it('só o administrador geral redistribui', async () => {
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')

		for (const papel of [Papel.ADMIN_IMOVEIS, Papel.CORRETOR, Papel.CORRESPONDENTE]) {
			const { error } = await tryCatchAsync(() =>
				redistribuir.execute({ processoIds: ['p1'], destinoId: destino.id.value }, como(papel)),
			)

			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('recusa lote vazio antes de abrir transação', async () => {
		const destino = await criar(Papel.CORRESPONDENTE, 'destino')

		const { error } = await tryCatchAsync(() =>
			redistribuir.execute({ processoIds: [], destinoId: destino.id.value }, como(Papel.ADMIN_GERAL)),
		)

		expect((error as BaseError).name).toBe('ZodError')
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/usecases/RedistribuirProcessos.test.ts`
Esperado: FAIL — nem o repositório nem o usecase existem.

- [ ] **Passo 3: escrever o repositório da auditoria**

```ts
// packages/api/src/equipe/repositories/RedistribuicaoRepository.ts
import type { Transaction } from '@shared/types/UnitOfWork'

export interface RegistroDeRedistribuicao {
	readonly processoId: string
	/** Nulo quando o processo estava sem dono. */
	readonly origemId: string | null
	readonly destinoId: string
	readonly movidoPor: string
}

/**
 * O rastro de cada processo que trocou de correspondente.
 *
 * Append-only: não há `atualizar` nem `apagar`, e é de propósito. Linha de auditoria que se
 * edita deixa de servir para auditar.
 *
 * `EventoAuditoria` — o agregado consultável — é de outra sprint. Isto é o mesmo caminho que
 * o `lead` tomou com `motivo_liberacao`: rastro concreto agora, migrado depois.
 */
export abstract class RedistribuicaoRepository {
	abstract registrar(movimentos: RegistroDeRedistribuicao[], tx?: Transaction): Promise<void>
	abstract listarPorProcesso(processoId: string, tx?: Transaction): Promise<RegistroDeRedistribuicao[]>
}
```

```ts
// packages/api/src/equipe/repositories/MockRedistribuicaoRepository.ts
import { injectable } from 'tsyringe-neo'
import {
	RedistribuicaoRepository,
	type RegistroDeRedistribuicao,
} from './RedistribuicaoRepository'

@injectable()
export class MockRedistribuicaoRepository extends RedistribuicaoRepository {
	private readonly registros: RegistroDeRedistribuicao[] = []

	async registrar(movimentos: RegistroDeRedistribuicao[]): Promise<void> {
		this.registros.push(...movimentos)
	}

	async listarPorProcesso(processoId: string): Promise<RegistroDeRedistribuicao[]> {
		return this.registros.filter(registro => registro.processoId === processoId)
	}
}
```

```ts
// packages/api/src/equipe/repositories/DrizzleRedistribuicaoRepository.ts
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { redistribuicao as redistribuicaoTable } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { asc, eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import {
	RedistribuicaoRepository,
	type RegistroDeRedistribuicao,
} from './RedistribuicaoRepository'

@injectable()
export class DrizzleRedistribuicaoRepository extends RedistribuicaoRepository {
	/** Um `INSERT` para o lote inteiro: são linhas de um mesmo ato, e vão na mesma ida ao banco. */
	async registrar(movimentos: RegistroDeRedistribuicao[], tx?: Transaction): Promise<void> {
		if (movimentos.length === 0) return

		await (tx ?? db).insert(redistribuicaoTable).values(
			movimentos.map(movimento => ({
				id: randomUUID(),
				processoId: movimento.processoId,
				origemId: movimento.origemId,
				destinoId: movimento.destinoId,
				movidoPor: movimento.movidoPor,
			})),
		)
	}

	async listarPorProcesso(processoId: string, tx?: Transaction): Promise<RegistroDeRedistribuicao[]> {
		const rows = await (tx ?? db)
			.select()
			.from(redistribuicaoTable)
			.where(eq(redistribuicaoTable.processoId, processoId))
			.orderBy(asc(redistribuicaoTable.movidoEm))

		return rows.map(row => ({
			processoId: row.processoId,
			origemId: row.origemId,
			destinoId: row.destinoId,
			movidoPor: row.movidoPor,
		}))
	}
}
```

- [ ] **Passo 4: implementar o usecase**

```ts
// packages/api/src/equipe/usecases/RedistribuirProcessos.ts
import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	ProcessosDoCorrespondente,
	RedistribuicaoRepository,
	UsuarioRepository,
} from '@equipe/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Individual é lote de um. Um endpoint só, porque a diferença entre a tela 66 e a 67 é
 * quantas linhas o administrador marcou — não o que acontece com elas.
 */
export const RedistribuirProcessosInputSchema = z.object({
	processoIds: z.array(z.string().min(1)).min(1).max(200),
	destinoId: z.uuid(),
})

export const RedistribuirProcessosOutputSchema = z.object({
	movidos: z.number(),
})

/**
 * Passa processos de financiamento para outro correspondente.
 *
 * **Uma transação só, auditoria inclusive.** Lote parcial deixa a carga inconsistente e sem
 * como reconstruir quem estava com o quê; e auditoria gravada fora da transação sobrevive ao
 * rollback, passando a afirmar um movimento que não aconteceu — pior que não ter auditoria,
 * porque parece confiável.
 *
 * O destino precisa ser correspondente ativo. Indisponível é aceito de propósito: sair do
 * rodízio automático é dizer "não me mande processo novo sozinho", e não "não posso receber
 * nada" — o administrador que atribui na mão sabe o que está fazendo.
 */
@injectable()
export class RedistribuirProcessos extends Handler<
	typeof RedistribuirProcessosInputSchema,
	typeof RedistribuirProcessosOutputSchema
> {
	readonly name = 'redistribuir_processos'
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = RedistribuirProcessosInputSchema
	readonly outputSchema = RedistribuirProcessosOutputSchema

	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly processos: ProcessosDoCorrespondente,
		private readonly redistribuicaoRepository: RedistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const destino = await this.usuarioRepository.findById(input.destinoId, transaction)
			if (!destino) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			if (destino.papel !== Papel.CORRESPONDENTE || !destino.ativo) {
				throw new BaseError<ApplicationErrors>('DESTINO_INVALIDO', {
					papel: destino.papel,
					ativo: destino.ativo,
				})
			}

			/** Falha com `PROCESSO_NAO_ENCONTRADO` sem mover nada se algum id não serve. */
			const movimentos = await this.processos.transferir(
				input.processoIds,
				destino.id.value,
				transaction,
			)

			await this.redistribuicaoRepository.registrar(
				movimentos.map(movimento => ({
					processoId: movimento.processoId,
					origemId: movimento.origemId,
					destinoId: destino.id.value,
					/** O autor vem da sessão, nunca da entrada: é o rastro que mentiria. */
					movidoPor: ctx.usuario!.id,
				})),
				transaction,
			)

			return { movidos: movimentos.length }
		})
	}
}
```

Acrescentar tudo ao `repositories/index.ts`, ao `usecases/index.ts` e ao `registry.ts` —
`mock` com `MockRedistribuicaoRepository`, `integration` e `real` com o Drizzle.

- [ ] **Passo 5: rodar e confirmar que passa**

De `packages/api`: `bun test src/equipe/usecases/RedistribuirProcessos.test.ts`
Esperado: PASS, 9 testes.

- [ ] **Passo 6: commitar**

```bash
git add packages/api/src/equipe
git commit -m "feat(equipe): move a batch of cases as one transaction, audit trail included"
```

---

### Task 15: rotas, wiring e validação final

**Arquivos:**
- Criar: `packages/api/src/equipe/handlers/internal.ts`
- Criar: `packages/api/src/equipe/handlers/index.ts`
- Modificar: `packages/api/src/index.ts`
- Criar: `packages/api/docs/` — não. Modificar: `docs/sprint-atual.md`
- Teste: `packages/api/src/equipe/handlers/rotas.test.ts`

**Interfaces:**
- Consome: todos os usecases das tarefas 10 a 14.
- Produz: `rotasInternas: RouteRegistrar`, montado em `src/index.ts`.

- [ ] **Passo 1: escrever o teste de rota que falha**

O teste exercita o app inteiro, como `Router.test.ts` já faz. Confira a forma daquele
arquivo — ele monta o `createApp` com um registrar e chama `app.request(...)`.

```ts
// packages/api/src/equipe/handlers/rotas.test.ts
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { rotasInternas } from '@equipe/handlers'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { createApp } from '@shared/http/App'
import { registerAll } from '@shared/types/Registry'
import { randomUUID } from 'node:crypto'
import { container } from 'tsyringe-neo'

/**
 * Registra no container raiz, e não num filho do `TestBed`: o `createRouter` resolve de
 * `container`, o raiz importado do tsyringe, então registro em container filho não alcança
 * rota nenhuma e todo teste responderia 500 por dependência não resolvida.
 *
 * Só o registry da equipe entra. O `SHARED_REGISTRY` fica de fora de propósito — trocar o
 * `DocumentoStorage` do raiz pelo mock afetaria outros arquivos de teste do mesmo processo.
 */
describe('rotas da equipe', () => {
	let app: ReturnType<typeof createApp>

	beforeEach(() => {
		registerAll(container, INSTANCE_REGISTRY.mock)
		app = createApp([rotasInternas])
	})

	afterAll(() => {
		container.clearInstances()
	})

	it('sem sessão, a rota da equipe responde 401 e não 500', async () => {
		expect((await app.request('/equipe')).status).toBe(401)
	})

	it('aceitar convite é público: sem sessão o erro é do convite, não da autenticação', async () => {
		const resposta = await app.request('/equipe/convites/naoexiste/aceitar', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ senha: 'uma-senha-bem-comprida-1234' }),
		})

		expect(resposta.status).toBe(404)
		expect(await resposta.json()).toEqual({ error: 'CONVITE_NAO_ENCONTRADO' })
	})

	/**
	 * Sem token não há sessão, então a resposta é 401. O que este teste garante é que a rota
	 * existe, está registrada com o método certo e resolve as dependências — rota ausente
	 * responderia 404 com `ROTA_NAO_ENCONTRADA`, e dependência não resolvida, 500.
	 */
	it('a rota de disponibilidade existe e monta o usecase', async () => {
		const resposta = await app.request(`/equipe/${randomUUID()}/disponibilidade`, {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ disponivel: false }),
		})

		expect(resposta.status).toBe(401)
		expect(await resposta.json()).toEqual({ error: 'NAO_AUTENTICADO' })
	})

	it('todas as rotas da spec estão registradas', async () => {
		const rotas: Array<[string, string]> = [
			['POST', '/equipe/convites'],
			['GET', '/equipe'],
			['PATCH', `/equipe/${randomUUID()}/ativo`],
			['PATCH', `/equipe/${randomUUID()}/papel`],
			['PATCH', `/equipe/${randomUUID()}/disponibilidade`],
			['POST', '/equipe/redistribuicao'],
		]

		for (const [method, caminho] of rotas) {
			const resposta = await app.request(caminho, {
				method,
				headers: { 'content-type': 'application/json' },
				body: method === 'GET' ? undefined : '{}',
			})

			expect(await resposta.json()).not.toEqual({ error: 'ROTA_NAO_ENCONTRADA' })
		}
	})
})
```

- [ ] **Passo 2: rodar e confirmar que falha**

De `packages/api`: `bun test src/equipe/handlers/rotas.test.ts`
Esperado: FAIL — os handlers não existem.

- [ ] **Passo 3: escrever as rotas**

```ts
// packages/api/src/equipe/handlers/internal.ts
import {
	AceitarConvite,
	ConvidarUsuario,
	DefinirDisponibilidade,
	DesativarUsuario,
	EditarPermissoes,
	ListarEquipe,
	RedistribuirProcessos,
} from '@equipe/usecases'
import type { RouteRegistrar } from '@shared/http/App'

const NAO_ENCONTRADO = { USUARIO_NAO_ENCONTRADO: 404 }

/**
 * As telas A11 e C06 do Hub.
 *
 * `EscolherCorrespondente` não aparece aqui, e é a única exceção: ele é chamado pelo usecase
 * da negociação, não por uma tela. Dar rota a ele permitiria atribuir correspondente sem
 * negociação nenhuma acontecer.
 *
 * `POST /equipe/convites/:token/aceitar` é a única rota pública do módulo: quem aceita ainda
 * não tem conta para se autenticar. Quem autoriza é o token no caminho.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/equipe/convites', ConvidarUsuario, {
		status: 201,
		erros: { EMAIL_JA_CADASTRADO: 409, EMAIL_JA_CONVIDADO: 409 },
	})
	rota.post('/equipe/convites/:token/aceitar', AceitarConvite, {
		erros: {
			CONVITE_NAO_ENCONTRADO: 404,
			CONVITE_EXPIRADO: 410,
			CONVITE_JA_UTILIZADO: 409,
			EMAIL_JA_CADASTRADO: 409,
			FALHA_NA_CONTA_DE_ACESSO: 502,
		},
	})
	rota.get('/equipe', ListarEquipe)
	rota.patch('/equipe/:id/ativo', DesativarUsuario, {
		erros: { ...NAO_ENCONTRADO, ULTIMO_ADMIN_GERAL: 409, NAO_PODE_DESATIVAR_A_SI_MESMO: 422 },
	})
	rota.patch('/equipe/:id/papel', EditarPermissoes, {
		erros: { ...NAO_ENCONTRADO, ULTIMO_ADMIN_GERAL: 409 },
	})
	rota.patch('/equipe/:id/disponibilidade', DefinirDisponibilidade, {
		erros: { ...NAO_ENCONTRADO, DISPONIBILIDADE_NAO_SE_APLICA: 422 },
	})
	rota.post('/equipe/redistribuicao', RedistribuirProcessos, {
		erros: { ...NAO_ENCONTRADO, PROCESSO_NAO_ENCONTRADO: 404, DESTINO_INVALIDO: 422 },
	})
}
```

```ts
// packages/api/src/equipe/handlers/index.ts
export { rotasInternas } from './internal'
```

- [ ] **Passo 4: montar no app**

Em `packages/api/src/index.ts`, seguindo a forma dos outros módulos:

```ts
import { rotasInternas as equipeInterno } from '@equipe/handlers'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
```

`registerAll(container, EQUIPE_REGISTRY.real)` junto dos outros, e `equipeInterno` na lista
passada ao `createApp`.

- [ ] **Passo 5: rodar a suíte inteira**

De `packages/api`:

```bash
bun run tsc
bun test
```

Da raiz do repositório: `bun run lint`

Esperado: os três limpos. Se o lint reclamar de `useImportType` em algum import de token de
DI, **não aceite a correção automática** — acrescente o `biome-ignore` com o motivo.

- [ ] **Passo 6: subir a API e conferir que o container monta**

De `packages/api`, com o `.env` da raiz carregado: `bun run dev`

Esperado: `api ouvindo em http://localhost:3333` sem `TypeInfo not known`. É a única checagem
que pega a armadilha do `emitDecoratorMetadata`, porque ela só quebra em runtime. Depois,
`curl -s localhost:3333/equipe` deve responder `{"error":"NAO_AUTENTICADO"}` com 401.

Se a 3333 estiver ocupada pelo Daybid, suba com `PORT=3334`.

- [ ] **Passo 7: atualizar o board e a sprint**

Em `docs/sprint-atual.md`, na tabela da Sprint Atual, a linha de `API · Usuario e equipe`
passa a apontar para esta branch. Anotar na task
[86e34a8rj](https://app.clickup.com/t/86e34a8rj) o número de testes novos, como o critério de
pronto exige — **quando a cota da API do ClickUp liberar**; ver a nota de rate limit no fim
daquele documento.

- [ ] **Passo 8: commitar e abrir o PR**

```bash
git add packages/api/src docs/sprint-atual.md
git commit -m "feat(equipe): expose the team routes, and wire the module into the app"
git push -u origin feat/usuario-e-equipe
```

O PR tem como base `feat/cliente-e-lead`, não `main` — e só pode ser mesclado depois do
PR #24. Se aquele mudar, esta branch rebaseia junto.

---

## Fora deste plano, e por quê

- **Processo de financiamento de verdade.** O port existe e está provado contra o mock. A
  atomicidade do lote **não está provada contra o Postgres**, e quando a tabela nascer aquele
  teste precisa ser refeito em modo `integration`.
- **Auditoria consultável.** A tabela `redistribuicao` guarda o rastro; não há tela nem rota
  para lê-lo.
- **Envio do e-mail de convite.** `ConvidarUsuario` devolve o token na resposta; entregá-lo é
  assunto de notificação, que não existe.
- **Telas A11 e C06.** Esta task entrega a API.
- **Conta órfã no Auth.** A janela está documentada em `AceitarConvite`; fechá-la exigiria
  transação distribuída entre o Postgres e o Supabase Auth.
