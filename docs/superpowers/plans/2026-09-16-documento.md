> Atualização de 18/09/2026: o contrato final de upload, confirmação, concorrência e limites está na seção “Revisão da PR #30” da spec `2026-09-16-documento-design.md`. Os exemplos abaixo registram o plano original.

# Documento, acesso que expira e download registrado — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o módulo `documento` na API do dw-aprova — o arquivo do cliente, a regra de LGPD que encerra o acesso do corretor 30 dias depois da negociação, e o download carimbado com finalidade declarada e registro append-only.

**Architecture:** Módulo novo `packages/api/src/documento/`, no molde de `packages/api/src/negociacao/` — entidade, enums, objects, errors, repositories (token abstrato + `Mock*` + `Drizzle*`), usecases estendendo `Handler`, handlers `internal.ts`/`external.ts` e `registry.ts`. A autorização é um objeto puro (`AcessoAoDocumento`) consultado pelos usecases; o acesso a arquivo continua atrás do port `DocumentoStorage`; o carimbo entra atrás de um port novo `Carimbador`. Migration `0010` com três tabelas, um índice único parcial e um `REVOKE`.

**Tech Stack:** Bun · TypeScript · Hono · Drizzle ORM · Postgres (Supabase local, porta **5437**) · Zod v4 · tsyringe-neo · Biome · `pdf-lib` (entra nesta task)

**Spec:** `docs/superpowers/specs/2026-09-16-documento-design.md` — leia antes da Task 1. O plano argumenta a partir dela.

## Global Constraints

- **Branch:** `feat/documento`, já criada a partir de `main`. Todo commit vai nela.
- **Onde rodar a API e os testes:** de dentro de `packages/api`, nunca da raiz. Fora dali o Bun não pega o `emitDecoratorMetadata` do `packages/api/tsconfig.json` e tudo quebra com `TypeInfo not known`.
- **Postgres local na 5437.** Não usar 5432 (Medscall) nem 5433 (PIAF). Subir com `bun run stack:up` na raiz antes dos testes `integration`.
- **Idioma:** domínio em português (`Documento`, `TipoDocumento`, `alcanca()`, `situacao`), infraestrutura em inglês (`Handler`, `AggregateRoot`, `Transaction`). Texto de usuário sempre em português. Commits em inglês.
- **Nunca usar o trailer `Co-Authored-By`** — há hook de git que bloqueia a chamada inteira.
- **Todo import de token de DI carrega `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.** Sem isso o Biome converte para `import type`, o `design:paramtypes` vira `Object` e a injeção quebra em runtime — nem o `tsc` nem o `lint` pegam.
- **Teste antes da implementação** nas entidades e nos usecases.
- **Path aliases:** `@documento/*` resolve por `@*` → `./src/*`, que já está no `packages/api/tsconfig.json`. Nada a configurar.
- **Há dois `alcanca` no projeto.** O de `@cliente/objects/EscopoDeClientes` responde sobre carteira e devolve `boolean`; o de `@documento/objects/AcessoAoDocumento` (Task 3) responde sobre documento e devolve o motivo. Num arquivo que importe os dois, renomeie no import — `import { alcanca as alcancaCarteira } from '@cliente/objects'` — em vez de trocar um deles de nome.
- **Verificação final de qualquer task:** `bun run tsc` e `bun run lint` na raiz, além do `bun test` do arquivo.

## Mapa de arquivos

Criados em `packages/api/src/documento/`:

| Arquivo | Responsabilidade |
|---|---|
| `enums/TipoDocumento.ts` | os tipos e as duas listas de exigidos |
| `enums/SituacaoDocumento.ts` | a máquina de estados, como dado |
| `enums/FinalidadeDownload.ts` | as três opções da `C07` |
| `entities/Documento.ts` | regra de negócio do arquivo |
| `objects/AcessoAoDocumento.ts` | **a regra de LGPD**, pura |
| `objects/Checklist.ts` | exigidos menos vivos |
| `errors/index.ts` | `DomainErrors` e `ApplicationErrors` |
| `repositories/DocumentoRepository.ts` + `Mock*` + `Drizzle*` | persistência do documento |
| `repositories/EventoDocumentoRepository.ts` + `Mock*` + `Drizzle*` | append-only da auditoria |
| `usecases/*.ts` | um por caso de uso |
| `handlers/internal.ts` / `external.ts` | rotas |
| `registry.ts` | wiring mock / integration / real |

Criados fora do módulo:

| Arquivo | Responsabilidade |
|---|---|
| `shared/pdf/Carimbador.ts` + `Mock*` + `PdfLib*` | o rodapé no PDF |
| `shared/db/drizzle/schema/documento.ts` | as três tabelas |
| `shared/db/drizzle/migrations/0010_*.sql` | a migration |

Modificados:

| Arquivo | O que muda |
|---|---|
| `shared/storage/DocumentoStorage.ts` + as duas implementações | ganha `baixar()` |
| `shared/http/Router.ts` | ganha `RouteOptions.resposta: 'arquivo'` |
| `shared/db/UniqueViolation.ts` | ganha a constraint nova |
| `shared/db/drizzle/schema/index.ts` | exporta `documento` |
| `shared/db/drizzle/schema/solicitacao.ts` | `tipo_solicitacao` ganha `LIBERACAO_DE_ACESSO` |
| `shared/registry.ts` | registra `Carimbador` |
| `solicitacao/usecases/AbrirSolicitacao.ts` e `AprovarSolicitacao.ts` | o ramo do tipo novo |
| `jornada/usecases/index.ts` + `registry.ts` | expõe o que o onboarding chama |
| `src/index.ts` | registra o módulo e as rotas |
| `tests/support/semear.ts` | `TABELAS` ganha as três novas |
| `packages/api/package.json` | `pdf-lib` |

---

### Task 1: `TipoDocumento` e o checklist

**Files:**
- Create: `packages/api/src/documento/enums/TipoDocumento.ts`
- Create: `packages/api/src/documento/enums/TipoDocumento.test.ts`
- Create: `packages/api/src/documento/enums/index.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `enum TipoDocumento`, `const EXIGIDOS_NO_PROCESSO: readonly TipoDocumento[]`, `function exigidosNoOnboarding(tipoRenda: 'CLT' | 'AUTONOMO'): readonly TipoDocumento[]`, `const QUANTIDADE_NO_ONBOARDING = 4`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/enums/TipoDocumento.test.ts
import { describe, expect, it } from 'bun:test'
import {
	EXIGIDOS_NO_PROCESSO,
	exigidosNoOnboarding,
	QUANTIDADE_NO_ONBOARDING,
	TipoDocumento,
} from './TipoDocumento'

describe('TipoDocumento', () => {
	it('o processo exige nove tipos distintos — é o "7 de 9" da B09', () => {
		expect(EXIGIDOS_NO_PROCESSO).toHaveLength(9)
		expect(new Set(EXIGIDOS_NO_PROCESSO).size).toBe(9)
	})

	it('todo exigido no processo é um tipo conhecido', () => {
		for (const tipo of EXIGIDOS_NO_PROCESSO) {
			expect(Object.values(TipoDocumento)).toContain(tipo)
		}
	})

	/**
	 * O onboarding pede quatro documentos do MESMO tipo — quatro contracheques, ou quatro
	 * extratos. É o que `DOCUMENTOS_EXIGIDOS = 4` da Jornada conta, e é por isso que o
	 * índice único do documento não pode valer onde não há negociação.
	 */
	it('o onboarding pede um tipo só, quatro vezes', () => {
		expect(exigidosNoOnboarding('CLT')).toEqual([TipoDocumento.CONTRACHEQUE])
		expect(exigidosNoOnboarding('AUTONOMO')).toEqual([TipoDocumento.EXTRATO_BANCARIO])
		expect(QUANTIDADE_NO_ONBOARDING).toBe(4)
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run, de dentro de `packages/api`: `bun test src/documento/enums/TipoDocumento.test.ts`
Expected: FAIL — `Cannot find module './TipoDocumento'`

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/api/src/documento/enums/TipoDocumento.ts
export enum TipoDocumento {
	RG_CPF = 'RG_CPF',
	COMPROVANTE_RENDA = 'COMPROVANTE_RENDA',
	COMPROVANTE_RESIDENCIA = 'COMPROVANTE_RESIDENCIA',
	CERTIDAO_ESTADO_CIVIL = 'CERTIDAO_ESTADO_CIVIL',
	CERTIDAO_NASCIMENTO = 'CERTIDAO_NASCIMENTO',
	EXTRATO_BANCARIO = 'EXTRATO_BANCARIO',
	CONTRACHEQUE = 'CONTRACHEQUE',
	CARTEIRA_TRABALHO = 'CARTEIRA_TRABALHO',
	IMPOSTO_RENDA = 'IMPOSTO_RENDA',
	FGTS = 'FGTS',
}

/**
 * Os nove tipos que o processo exige — o denominador do "7 de 9 aprovados" da tela B09.
 *
 * ⚠️ Seis saem das telas, que os nomeiam: RG e CPF, comprovante de renda, comprovante de
 * residência, certidão de estado civil, extrato bancário e certidão de nascimento. Os três
 * últimos são **suposição** do que o financiamento MCMV costuma pedir, e precisam ser
 * confirmados com a DW. Confirmar muda só esta lista: o checklist é calculado na leitura,
 * então nenhuma migration depende dele.
 */
export const EXIGIDOS_NO_PROCESSO: readonly TipoDocumento[] = [
	TipoDocumento.RG_CPF,
	TipoDocumento.COMPROVANTE_RENDA,
	TipoDocumento.COMPROVANTE_RESIDENCIA,
	TipoDocumento.CERTIDAO_ESTADO_CIVIL,
	TipoDocumento.CERTIDAO_NASCIMENTO,
	TipoDocumento.EXTRATO_BANCARIO,
	TipoDocumento.CARTEIRA_TRABALHO,
	TipoDocumento.IMPOSTO_RENDA,
	TipoDocumento.FGTS,
]

/** O mesmo número que `DOCUMENTOS_EXIGIDOS` da `Jornada`. */
export const QUANTIDADE_NO_ONBOARDING = 4

/**
 * O onboarding é uma sequência, não um checklist: quatro contracheques para CLT, quatro
 * extratos para autônomo — o que os testes da fundação chamam de "a lista de contracheques"
 * e "a lista de extratos". Um tipo só, repetido.
 */
export function exigidosNoOnboarding(tipoRenda: 'CLT' | 'AUTONOMO'): readonly TipoDocumento[] {
	return tipoRenda === 'CLT' ? [TipoDocumento.CONTRACHEQUE] : [TipoDocumento.EXTRATO_BANCARIO]
}
```

```ts
// packages/api/src/documento/enums/index.ts
export * from './TipoDocumento'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/enums/TipoDocumento.test.ts`
Expected: PASS — 3 tests

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento/enums
git commit -m "feat(documento): name the document types and the two required lists"
```

---

### Task 2: `SituacaoDocumento` e a entidade `Documento`

**Files:**
- Create: `packages/api/src/documento/enums/SituacaoDocumento.ts`
- Create: `packages/api/src/documento/errors/index.ts`
- Create: `packages/api/src/documento/entities/Documento.ts`
- Create: `packages/api/src/documento/entities/Documento.test.ts`
- Create: `packages/api/src/documento/entities/index.ts`
- Modify: `packages/api/src/documento/enums/index.ts`

**Interfaces:**
- Consumes: `TipoDocumento` da Task 1.
- Produces: `enum SituacaoDocumento`, `enum OrigemDocumento`, `class Documento` com `static criar(props: NovoDocumento)`, `static restore(props: DocumentoProps)`, os getters `clienteId/negociacaoId/tipo/origem/situacao/nomeArquivo/contentType/tamanhoBytes/tentativa/anexadoPor/revisadoPor/revisadoEm/motivoDevolucao/enviadoEm`, `get chave(): string`, `get estaVivo(): boolean`, e os métodos `confirmarEnvio()`, `aprovar(revisorId: string)`, `devolver(revisorId: string, motivo: string)`. `type DomainErrors`, `type ApplicationErrors`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/entities/Documento.test.ts
import { describe, expect, it } from 'bun:test'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { BaseError } from '@shared/types/BaseError'
import { Documento } from './Documento'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const REVISOR = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'

const novo = () =>
	Documento.criar({
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'comprovante de residência (março).pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1_400_000,
		anexadoPor: CORRETOR,
		tentativa: 1,
	})

const pronto = () => {
	const documento = novo()
	documento.confirmarEnvio()
	return documento
}

describe('Documento', () => {
	it('nasce ENVIANDO, porque o arquivo ainda não subiu', () => {
		expect(novo().situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	/**
	 * A chave é o id, e não o nome do arquivo: o Supabase Storage recusa chave fora do ASCII,
	 * e o cliente manda `certidão.pdf` no primeiro dia. O nome com acento vive no agregado.
	 */
	it('a chave no storage é o id, não o nome do arquivo', () => {
		const documento = novo()

		expect(documento.chave).toBe(`documento/${documento.id.value}`)
		expect(documento.nomeArquivo).toBe('comprovante de residência (março).pdf')
	})

	it('confirmar o envio abre para revisão', () => {
		expect(pronto().situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('aprovar registra quem revisou e quando', () => {
		const documento = pronto()
		documento.aprovar(REVISOR)

		expect(documento.situacao).toBe(SituacaoDocumento.APROVADO)
		expect(documento.revisadoPor?.value).toBe(REVISOR)
		expect(documento.revisadoEm).toBeInstanceOf(Date)
	})

	it('devolver exige motivo — sem ele a B09 mostra "Devolvido" e ninguém sabe o que pedir', () => {
		const documento = pronto()
		const erro = (() => {
			try {
				documento.devolver(REVISOR, '   ')
				return null
			} catch (e) {
				return e as BaseError<string>
			}
		})()

		expect(erro?.code).toBe('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
		expect(documento.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('documento devolvido não volta para revisão — o reenvio é documento novo', () => {
		const documento = pronto()
		documento.devolver(REVISOR, 'ilegível na parte do endereço')

		expect(documento.situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		expect(() => documento.aprovar(REVISOR)).toThrow()
		expect(() => documento.confirmarEnvio()).toThrow()
	})

	it('aprovado e devolvido não estão vivos; o índice único não os vê', () => {
		const aprovado = pronto()
		aprovado.aprovar(REVISOR)
		const devolvido = pronto()
		devolvido.devolver(REVISOR, 'ilegível')

		expect(pronto().estaVivo).toBe(true)
		expect(novo().estaVivo).toBe(true)
		expect(aprovado.estaVivo).toBe(true)
		expect(devolvido.estaVivo).toBe(false)
	})

	it('restore recusa devolvido sem motivo, que é linha corrompida', () => {
		expect(() =>
			Documento.restore({
				id: '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20',
				clienteId: CLIENTE,
				negociacaoId: NEGOCIACAO,
				tipo: TipoDocumento.RG_CPF,
				origem: OrigemDocumento.APP,
				situacao: SituacaoDocumento.DEVOLVIDO,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 100,
				tentativa: 1,
				anexadoPor: null,
				revisadoPor: REVISOR,
				revisadoEm: new Date(),
				motivoDevolucao: null,
				enviadoEm: new Date(),
			}),
		).toThrow()
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/entities/Documento.test.ts`
Expected: FAIL — `Cannot find module './Documento'`

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/api/src/documento/enums/SituacaoDocumento.ts
export enum SituacaoDocumento {
	/** A linha existe, o arquivo ainda não subiu. Ver a seção 5 da spec. */
	ENVIANDO = 'ENVIANDO',
	AGUARDANDO_REVISAO = 'AGUARDANDO_REVISAO',
	APROVADO = 'APROVADO',
	DEVOLVIDO = 'DEVOLVIDO',
}

export enum OrigemDocumento {
	/** O cliente enviou pelo app, no onboarding. */
	APP = 'APP',
	/** O cliente mandou por WhatsApp ao corretor, que anexou no Hub. */
	WHATSAPP = 'WHATSAPP',
}

/**
 * "Vivo" é a negação de `DEVOLVIDO`, e só dela.
 *
 * É a mesma condição do índice único parcial `documento_tipo_vivo_unico`, e mora aqui
 * porque a entidade e o schema precisam concordar. `APROVADO` é vivo: ele ocupa a vaga do
 * tipo, senão o corretor anexaria um segundo comprovante de residência por cima do aprovado.
 */
export const SITUACOES_VIVAS: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.ENVIANDO,
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])
```

```ts
// packages/api/src/documento/errors/index.ts
export type DomainErrors =
	| 'TRANSICAO_DE_DOCUMENTO_INVALIDA'
	| 'MOTIVO_DE_DEVOLUCAO_OBRIGATORIO'
	| 'FINALIDADE_EXIGE_DESCRICAO'
	| 'DOCUMENTO_CORROMPIDO'

export type ApplicationErrors =
	| 'DOCUMENTO_NAO_ENCONTRADO'
	| 'DOCUMENTO_JA_ANEXADO'
	| 'DOCUMENTO_NAO_ENVIADO'
	| 'ACESSO_AO_DOCUMENTO_EXPIRADO'
	| 'TIPO_NAO_EXIGIDO'
	| 'NEGOCIACAO_NAO_ENCERRADA'
```

```ts
// packages/api/src/documento/entities/Documento.ts
import type { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { SITUACOES_VIVAS, SituacaoDocumento } from '@documento/enums'
import type { DomainErrors } from '@documento/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface DocumentoProps {
	id: string
	clienteId: string
	negociacaoId: string | null
	tipo: TipoDocumento
	origem: OrigemDocumento
	situacao: SituacaoDocumento
	nomeArquivo: string
	contentType: string
	tamanhoBytes: number
	tentativa: number
	anexadoPor: string | null
	revisadoPor: string | null
	revisadoEm: Date | null
	motivoDevolucao: string | null
	enviadoEm: Date
}

export interface NovoDocumento {
	clienteId: string
	negociacaoId: string | null
	tipo: TipoDocumento
	origem: OrigemDocumento
	nomeArquivo: string
	contentType: string
	tamanhoBytes: number
	/** Nulo quando veio do app: quem enviou foi o próprio cliente. */
	anexadoPor: string | null
	tentativa: number
}

const TRANSICOES: Record<SituacaoDocumento, SituacaoDocumento[]> = {
	[SituacaoDocumento.ENVIANDO]: [SituacaoDocumento.AGUARDANDO_REVISAO],
	[SituacaoDocumento.AGUARDANDO_REVISAO]: [SituacaoDocumento.APROVADO, SituacaoDocumento.DEVOLVIDO],
	[SituacaoDocumento.APROVADO]: [],
	[SituacaoDocumento.DEVOLVIDO]: [],
}

/**
 * O arquivo do cliente.
 *
 * **O dono é o cliente; a negociação é só o relógio.** A tela B09 lista, para um mesmo
 * cliente, documento de negociação anterior com o acesso já expirado — então `negociacaoId`
 * é o vínculo de onde o prazo conta, e é nulo no onboarding, que acontece antes de existir
 * negociação.
 *
 * **Devolvido é terminal.** O reenvio é documento novo, com `tentativa` incrementada; o
 * devolvido fica na tabela porque é ele que sustenta o "2ª · a 1ª foi devolvida em 19/08"
 * da tela C03. A entidade não sabe procurar o anterior — quem conta a tentativa é o usecase,
 * que tem repositório.
 */
export class Documento extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		readonly negociacaoId: Id | null,
		readonly tipo: TipoDocumento,
		readonly origem: OrigemDocumento,
		private situacaoAtual: SituacaoDocumento,
		readonly nomeArquivo: string,
		readonly contentType: string,
		readonly tamanhoBytes: number,
		readonly tentativa: number,
		readonly anexadoPor: Id | null,
		private revisor: Id | null,
		private revisadoData: Date | null,
		private motivo: string | null,
		readonly enviadoEm: Date,
	) {
		super(id)
	}

	static criar(props: NovoDocumento): Documento {
		return new Documento(
			new Id(),
			new Id(props.clienteId),
			props.negociacaoId ? new Id(props.negociacaoId) : null,
			props.tipo,
			props.origem,
			SituacaoDocumento.ENVIANDO,
			props.nomeArquivo,
			props.contentType,
			props.tamanhoBytes,
			props.tentativa,
			props.anexadoPor ? new Id(props.anexadoPor) : null,
			null,
			null,
			null,
			new Date(),
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: DocumentoProps): Documento {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('DOCUMENTO_CORROMPIDO', { id: props.id, motivo, valor })
		}

		if (!Object.values(SituacaoDocumento).includes(props.situacao)) {
			corromper('situação desconhecida', props.situacao)
		}

		const devolvido = props.situacao === SituacaoDocumento.DEVOLVIDO
		const temMotivo = props.motivoDevolucao !== null && props.motivoDevolucao.trim() !== ''
		if (devolvido && !temMotivo) {
			corromper('documento devolvido exige motivo', props.motivoDevolucao)
		}
		if (!devolvido && props.motivoDevolucao !== null) {
			corromper(`${props.situacao} não admite motivo de devolução`, props.motivoDevolucao)
		}

		const revisado = devolvido || props.situacao === SituacaoDocumento.APROVADO
		if (revisado && (props.revisadoPor === null || props.revisadoEm === null)) {
			corromper(`${props.situacao} exige revisor e data`, props.revisadoPor)
		}

		if (!Number.isInteger(props.tentativa) || props.tentativa < 1) {
			corromper('tentativa fora de 1..n', props.tentativa)
		}

		return new Documento(
			new Id(props.id),
			new Id(props.clienteId),
			props.negociacaoId !== null ? new Id(props.negociacaoId) : null,
			props.tipo,
			props.origem,
			props.situacao,
			props.nomeArquivo,
			props.contentType,
			props.tamanhoBytes,
			props.tentativa,
			props.anexadoPor !== null ? new Id(props.anexadoPor) : null,
			props.revisadoPor !== null ? new Id(props.revisadoPor) : null,
			props.revisadoEm,
			props.motivoDevolucao,
			props.enviadoEm,
		)
	}

	/** A chave do objeto no storage. Ver a nota em `shared/storage/DocumentoStorage.ts`. */
	get chave(): string {
		return `documento/${this.id.value}`
	}

	get situacao(): SituacaoDocumento {
		return this.situacaoAtual
	}

	get revisadoPor(): Id | null {
		return this.revisor
	}

	get revisadoEm(): Date | null {
		return this.revisadoData
	}

	get motivoDevolucao(): string | null {
		return this.motivo
	}

	/** Ocupa a vaga do tipo. É a mesma condição do índice único parcial. */
	get estaVivo(): boolean {
		return SITUACOES_VIVAS.has(this.situacaoAtual)
	}

	confirmarEnvio(): void {
		this.transicionar(SituacaoDocumento.AGUARDANDO_REVISAO)
	}

	aprovar(revisorId: string): void {
		this.transicionar(SituacaoDocumento.APROVADO)
		this.revisor = new Id(revisorId)
		this.revisadoData = new Date()
	}

	devolver(revisorId: string, motivo: string): void {
		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO', { documentoId: this.id.value })
		}

		this.transicionar(SituacaoDocumento.DEVOLVIDO)
		this.revisor = new Id(revisorId)
		this.revisadoData = new Date()
		this.motivo = motivo
	}

	private transicionar(destino: SituacaoDocumento): void {
		if (!TRANSICOES[this.situacaoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_DOCUMENTO_INVALIDA', {
				de: this.situacaoAtual,
				para: destino,
			})
		}
		this.situacaoAtual = destino
	}
}
```

```ts
// packages/api/src/documento/entities/index.ts
export * from './Documento'
```

Em `packages/api/src/documento/enums/index.ts`, acrescente a linha:

```ts
export * from './SituacaoDocumento'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/entities/Documento.test.ts`
Expected: PASS — 8 tests

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento
git commit -m "feat(documento): model the document, its states and the returned-is-final rule"
```

---

### Task 3: `AcessoAoDocumento` — a regra de LGPD

Esta é a task mais importante do plano. É a regra que o produto promete na tela e que a DW responde juridicamente. Se um único teste desta implementação sobreviver a um refactor futuro, que seja o desta task.

**Files:**
- Create: `packages/api/src/documento/objects/AcessoAoDocumento.ts`
- Create: `packages/api/src/documento/objects/AcessoAoDocumento.test.ts`
- Create: `packages/api/src/documento/objects/index.ts`

**Interfaces:**
- Consumes: `Papel` e `AuthenticatedUser` de `@shared/auth`.
- Produces: `const DIAS_DE_ACESSO_APOS_ENCERRAMENTO = 30`, `type MotivoDeAcesso`, `interface ContextoDoDocumento { negociacaoEncerradaEm: Date | null; corretorDaNegociacaoId: string | null; correspondenteDaNegociacaoId: string | null; corretorDaCarteiraId: string | null; clienteId: string; temConcessaoViva: boolean }`, `function alcanca(usuario: AuthenticatedUser, contexto: ContextoDoDocumento, agora?: Date): MotivoDeAcesso`.

`MotivoDeAcesso` é `{ alcanca: true; porque: 'ADMIN' | 'NEGOCIACAO_ABERTA' | 'DENTRO_DO_PRAZO' | 'CONCESSAO' | 'CARTEIRA' | 'ATRIBUIDO' | 'PROPRIO' } | { alcanca: false; porque: 'PRAZO_EXPIRADO' | 'FORA_DE_ESCOPO' }`. Devolve o motivo, e não um booleano, porque a B09 mostra *"acesso expirou em 01/09 · Pedir ao admin"* — uma tela com saída, diferente de um 403 seco.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/objects/AcessoAoDocumento.test.ts
import { describe, expect, it } from 'bun:test'
import { Papel } from '@shared/auth/Papel'
import { alcanca, type ContextoDoDocumento, DIAS_DE_ACESSO_APOS_ENCERRAMENTO } from './AcessoAoDocumento'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const ADMIN = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const AGORA = new Date('2026-09-16T12:00:00Z')
const diasAtras = (dias: number) => new Date(AGORA.getTime() - dias * 24 * 60 * 60 * 1000)

const como = (id: string, papel: Papel) => ({ id, email: `${papel.toLowerCase()}@dw.com`, papel })

const contexto = (parcial: Partial<ContextoDoDocumento> = {}): ContextoDoDocumento => ({
	clienteId: CLIENTE,
	negociacaoEncerradaEm: null,
	corretorDaNegociacaoId: CORRETOR,
	correspondenteDaNegociacaoId: CORRESPONDENTE,
	corretorDaCarteiraId: CORRETOR,
	temConcessaoViva: false,
	...parcial,
})

describe('AcessoAoDocumento', () => {
	it('o administrador geral sempre alcança', () => {
		const r = alcanca(como(ADMIN, Papel.ADMIN_GERAL), contexto(), AGORA)
		expect(r).toEqual({ alcanca: true, porque: 'ADMIN' })
	})

	/** O infra backlog é explícito: "sem acesso a clientes, CPF, documentos ou financiamento". */
	it('o administrador de imóveis NUNCA alcança — ele cuida de estoque', () => {
		const r = alcanca(como(ADMIN, Papel.ADMIN_IMOVEIS), contexto(), AGORA)
		expect(r).toEqual({ alcanca: false, porque: 'FORA_DE_ESCOPO' })
	})

	it('o correspondente alcança os documentos das negociações atribuídas a ele', () => {
		expect(alcanca(como(CORRESPONDENTE, Papel.CORRESPONDENTE), contexto(), AGORA).alcanca).toBe(true)
		expect(
			alcanca(
				como(CORRESPONDENTE, Papel.CORRESPONDENTE),
				contexto({ correspondenteDaNegociacaoId: null }),
				AGORA,
			).alcanca,
		).toBe(false)
	})

	it('o cliente alcança os seus, e só os seus', () => {
		expect(alcanca(como(CLIENTE, Papel.CLIENTE), contexto(), AGORA).alcanca).toBe(true)
		expect(alcanca(como(ADMIN, Papel.CLIENTE), contexto(), AGORA).alcanca).toBe(false)
	})

	it('o corretor alcança enquanto a negociação estiver aberta', () => {
		const r = alcanca(como(CORRETOR, Papel.CORRETOR), contexto(), AGORA)
		expect(r).toEqual({ alcanca: true, porque: 'NEGOCIACAO_ABERTA' })
	})

	it('corretor de outra negociação não alcança, aberta ou não', () => {
		expect(alcanca(como(OUTRO_CORRETOR, Papel.CORRETOR), contexto(), AGORA).alcanca).toBe(false)
	})

	/**
	 * A fronteira. Dia 30 alcança, dia 31 não. Se esta linha mudar sem a DW pedir, o produto
	 * passou a guardar acesso a documento por mais tempo do que prometeu na tela B09.
	 */
	it('dia 30 depois do encerramento ainda alcança', () => {
		const r = alcanca(
			como(CORRETOR, Papel.CORRETOR),
			contexto({ negociacaoEncerradaEm: diasAtras(DIAS_DE_ACESSO_APOS_ENCERRAMENTO) }),
			AGORA,
		)
		expect(r).toEqual({ alcanca: true, porque: 'DENTRO_DO_PRAZO' })
	})

	it('dia 31 não alcança mais', () => {
		const r = alcanca(
			como(CORRETOR, Papel.CORRETOR),
			contexto({ negociacaoEncerradaEm: diasAtras(DIAS_DE_ACESSO_APOS_ENCERRAMENTO + 1) }),
			AGORA,
		)
		expect(r).toEqual({ alcanca: false, porque: 'PRAZO_EXPIRADO' })
	})

	it('a concessão do administrador devolve o acesso depois do prazo', () => {
		const r = alcanca(
			como(CORRETOR, Papel.CORRETOR),
			contexto({ negociacaoEncerradaEm: diasAtras(90), temConcessaoViva: true }),
			AGORA,
		)
		expect(r).toEqual({ alcanca: true, porque: 'CONCESSAO' })
	})

	/**
	 * Documento do onboarding: não existe `encerradaEm` de onde contar. Contar 30 dias do
	 * upload fecharia o acesso no meio de uma análise da Caixa, que passa de dez dias.
	 */
	it('sem negociação, o corretor alcança enquanto for dono da carteira', () => {
		const semNegociacao = contexto({
			corretorDaNegociacaoId: null,
			correspondenteDaNegociacaoId: null,
			corretorDaCarteiraId: CORRETOR,
		})

		expect(alcanca(como(CORRETOR, Papel.CORRETOR), semNegociacao, AGORA)).toEqual({
			alcanca: true,
			porque: 'CARTEIRA',
		})
		expect(alcanca(como(OUTRO_CORRETOR, Papel.CORRETOR), semNegociacao, AGORA).alcanca).toBe(false)
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/objects/AcessoAoDocumento.test.ts`
Expected: FAIL — `Cannot find module './AcessoAoDocumento'`

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/api/src/documento/objects/AcessoAoDocumento.ts
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'

/**
 * Trinta dias depois que a negociação é concluída ou cancelada, como a tela B09 promete e
 * como o `docs/dw-hub-infra-backlog.md` registra na decisão de 03/09/2026.
 *
 * Mudar este número muda o que o produto prometeu ao titular dos dados. Não é constante de
 * conveniência.
 */
export const DIAS_DE_ACESSO_APOS_ENCERRAMENTO = 30

const MS_POR_DIA = 24 * 60 * 60 * 1000

export interface ContextoDoDocumento {
	clienteId: string
	/** Nulo quando a negociação está aberta, ou quando o documento não tem negociação. */
	negociacaoEncerradaEm: Date | null
	/** Nulo quando o documento é do onboarding, antes de existir negociação. */
	corretorDaNegociacaoId: string | null
	correspondenteDaNegociacaoId: string | null
	/** Dono da carteira do cliente hoje. É o que rege o documento sem negociação. */
	corretorDaCarteiraId: string | null
	temConcessaoViva: boolean
}

export type MotivoDeAcesso =
	| {
			alcanca: true
			porque: 'ADMIN' | 'NEGOCIACAO_ABERTA' | 'DENTRO_DO_PRAZO' | 'CONCESSAO' | 'CARTEIRA' | 'ATRIBUIDO' | 'PROPRIO'
	  }
	| { alcanca: false; porque: 'PRAZO_EXPIRADO' | 'FORA_DE_ESCOPO' }

const SIM = (porque: Extract<MotivoDeAcesso, { alcanca: true }>['porque']): MotivoDeAcesso => ({
	alcanca: true,
	porque,
})
const NAO = (porque: Extract<MotivoDeAcesso, { alcanca: false }>['porque']): MotivoDeAcesso => ({
	alcanca: false,
	porque,
})

/**
 * Quem ainda pode ver este documento, e por quê.
 *
 * Devolve o motivo em vez de um booleano porque a tela B09 precisa da diferença: *"acesso
 * expirou em 01/09 · Pedir ao admin"* é uma tela com saída, e não o mesmo que "você não tem
 * nada a ver com este cliente". Um `boolean` colapsaria as duas num 403 só.
 *
 * **Nada disto é persistido.** A regra dos 30 dias é calculada da `negociacao.encerradaEm`
 * a cada leitura, e é por isso que a rotina diária de "expiração de acesso a documento" do
 * backlog de infra não precisa existir: o prazo ou já passou, ou não.
 */
export function alcanca(
	usuario: AuthenticatedUser,
	contexto: ContextoDoDocumento,
	agora: Date = new Date(),
): MotivoDeAcesso {
	switch (usuario.papel) {
		case Papel.ADMIN_GERAL:
			return SIM('ADMIN')

		/** O de imóveis cuida do estoque. O backlog de infra é explícito. */
		case Papel.ADMIN_IMOVEIS:
			return NAO('FORA_DE_ESCOPO')

		case Papel.CLIENTE:
			return usuario.id === contexto.clienteId ? SIM('PROPRIO') : NAO('FORA_DE_ESCOPO')

		case Papel.CORRESPONDENTE:
			return usuario.id === contexto.correspondenteDaNegociacaoId ? SIM('ATRIBUIDO') : NAO('FORA_DE_ESCOPO')

		case Papel.CORRETOR:
			return doCorretor(usuario, contexto, agora)

		/**
		 * Enumerado e sem `default`, pelo mesmo motivo de `escopoDe` em `EscopoDeClientes`:
		 * papel novo tem que quebrar a compilação aqui. Com `default`, um papel que deveria
		 * enxergar documento estrearia sem enxergar nada — falha difícil de ler como bug.
		 */
		default:
			return papelDesconhecido(usuario.papel)
	}
}

function doCorretor(
	usuario: AuthenticatedUser,
	contexto: ContextoDoDocumento,
	agora: Date,
): MotivoDeAcesso {
	/** Sem negociação, o documento é do onboarding e quem manda é a carteira. */
	if (contexto.corretorDaNegociacaoId === null) {
		return usuario.id === contexto.corretorDaCarteiraId ? SIM('CARTEIRA') : NAO('FORA_DE_ESCOPO')
	}

	if (usuario.id !== contexto.corretorDaNegociacaoId) return NAO('FORA_DE_ESCOPO')

	if (contexto.negociacaoEncerradaEm === null) return SIM('NEGOCIACAO_ABERTA')

	const diasDesdeOEncerramento = (agora.getTime() - contexto.negociacaoEncerradaEm.getTime()) / MS_POR_DIA
	if (diasDesdeOEncerramento <= DIAS_DE_ACESSO_APOS_ENCERRAMENTO) return SIM('DENTRO_DO_PRAZO')

	return contexto.temConcessaoViva ? SIM('CONCESSAO') : NAO('PRAZO_EXPIRADO')
}

function papelDesconhecido(papel: never): never {
	throw new Error(`papel sem regra de acesso a documento: ${papel}`)
}
```

```ts
// packages/api/src/documento/objects/index.ts
export * from './AcessoAoDocumento'
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/objects/AcessoAoDocumento.test.ts`
Expected: PASS — 11 tests

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento/objects
git commit -m "feat(documento): decide who still reaches a document, and why"
```

---

### Task 4: Schema e migration 0010

**Files:**
- Create: `packages/api/src/shared/db/drizzle/schema/documento.ts`
- Create: `packages/api/src/shared/db/drizzle/schema/documento.constraints.test.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/index.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/solicitacao.ts` (valor novo no enum)
- Modify: `packages/api/src/shared/db/UniqueViolation.ts`
- Modify: `packages/api/tests/support/semear.ts` (`TABELAS`)
- Create: `packages/api/src/shared/db/drizzle/migrations/0010_*.sql` (gerada)

**Interfaces:**
- Consumes: `cliente`, `negociacao`, `usuario` do schema existente.
- Produces: as tabelas `documento`, `acessoDocumento`, `eventoDocumento`; os enums `tipoDocumento`, `origemDocumento`, `situacaoDocumento`, `acaoDocumento`, `finalidadeDownload`; `CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO = 'documento_tipo_vivo_unico'`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/shared/db/drizzle/schema/documento.constraints.test.ts
import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { documento, eventoDocumento } from '@shared/db/drizzle/schema'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { sql } from 'drizzle-orm'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

const linha = (parcial: Partial<typeof documento.$inferInsert> = {}) => ({
	id: randomUUID(),
	clienteId: CLIENTE_ID,
	negociacaoId: NEGOCIACAO_ID,
	tipo: 'COMPROVANTE_RESIDENCIA' as const,
	origem: 'WHATSAPP' as const,
	situacao: 'AGUARDANDO_REVISAO' as const,
	nomeArquivo: 'comprovante.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1000,
	tentativa: 1,
	anexadoPor: CORRETOR_ID,
	enviadoEm: new Date(),
	...parcial,
})

describe('documento · constraints', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE, { numero: '101' })
		await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await truncar(TABELAS)
	})

	it('recusa dois documentos vivos do mesmo tipo na mesma negociação', async () => {
		await db.insert(documento).values(linha())

		const erro = await db
			.insert(documento)
			.values(linha())
			.then(() => null)
			.catch((e: unknown) => e)

		expect(erro).not.toBeNull()
	})

	it('aceita o reenvio depois da devolução — o devolvido não ocupa a vaga', async () => {
		await db.insert(documento).values(linha({ situacao: 'DEVOLVIDO', motivoDevolucao: 'ilegível' }))
		await db.insert(documento).values(linha({ tentativa: 2 }))

		const linhas = await db.select().from(documento)
		expect(linhas).toHaveLength(2)
	})

	/**
	 * O onboarding pede QUATRO contracheques — quatro documentos do mesmo tipo, sem
	 * negociação. O índice único não pode valer aqui, e é por isso que ele carrega
	 * `negociacao_id is not null`. Sem este teste o erro só apareceria no app, no segundo
	 * contracheque do primeiro cliente.
	 */
	it('aceita quatro documentos do mesmo tipo quando não há negociação', async () => {
		for (let i = 0; i < 4; i++) {
			await db.insert(documento).values(
				linha({ negociacaoId: null, tipo: 'CONTRACHEQUE', origem: 'APP', anexadoPor: null }),
			)
		}

		const linhas = await db.select().from(documento)
		expect(linhas).toHaveLength(4)
	})

	/**
	 * Append-only não é promessa de comentário: o port não tem `atualizar` nem `apagar`, e
	 * o banco recusa os dois para a role da API. É o que o backlog de infra exige da
	 * auditoria.
	 */
	it('evento_documento recusa UPDATE e DELETE', async () => {
		const documentoId = randomUUID()
		await db.insert(documento).values(linha({ id: documentoId }))
		await db.insert(eventoDocumento).values({
			id: randomUUID(),
			documentoId,
			usuarioId: CORRETOR_ID,
			acao: 'ABERTURA',
		})

		const aoAtualizar = await db
			.execute(sql`update evento_documento set acao = 'DOWNLOAD'`)
			.then(() => null)
			.catch((e: unknown) => e)
		const aoApagar = await db
			.execute(sql`delete from evento_documento`)
			.then(() => null)
			.catch((e: unknown) => e)

		expect(aoAtualizar).not.toBeNull()
		expect(aoApagar).not.toBeNull()
	})
})
```

Este teste usa três ajudantes que ainda não existem em `tests/support/semear.ts`: `NEGOCIACAO_ID`, `semearNegociacao(unidadeId)` e `truncar(tabelas)`. Escreva-os nesta mesma task, no molde de `semearUnidade` e `semearCliente`, e exporte-os de `tests/support/index.ts`. `truncar` é o `TRUNCATE ... CASCADE` que o `TestBed.reset()` já faz, extraído para ser chamado por um teste de schema, que não tem TestBed.

- [ ] **Step 2: Run test to verify it fails**

Primeiro garanta o banco de pé, na raiz do repo: `bun run stack:up`
Run, de dentro de `packages/api`: `bun test src/shared/db/drizzle/schema/documento.constraints.test.ts`
Expected: FAIL — `relation "documento" does not exist`

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/api/src/shared/db/drizzle/schema/documento.ts
import { sql } from 'drizzle-orm'
import { index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { cliente } from './cliente'
import { negociacao } from './negociacao'
import { usuario } from './usuario'

export const tipoDocumento = pgEnum('tipo_documento', [
	'RG_CPF',
	'COMPROVANTE_RENDA',
	'COMPROVANTE_RESIDENCIA',
	'CERTIDAO_ESTADO_CIVIL',
	'CERTIDAO_NASCIMENTO',
	'EXTRATO_BANCARIO',
	'CONTRACHEQUE',
	'CARTEIRA_TRABALHO',
	'IMPOSTO_RENDA',
	'FGTS',
])

export const origemDocumento = pgEnum('origem_documento', ['APP', 'WHATSAPP'])

export const situacaoDocumento = pgEnum('situacao_documento', [
	'ENVIANDO',
	'AGUARDANDO_REVISAO',
	'APROVADO',
	'DEVOLVIDO',
])

export const acaoDocumento = pgEnum('acao_documento', ['ABERTURA', 'DOWNLOAD'])

export const finalidadeDownload = pgEnum('finalidade_download', [
	'ENVIAR_CAIXA',
	'ANEXAR_EXIGENCIA',
	'OUTRO',
])

/**
 * O arquivo do cliente, e o que aconteceu com ele.
 *
 * `cliente_id` é o dono; `negociacao_id` é **o relógio**, e é nulo no onboarding, que
 * acontece antes de existir negociação. A tela B09 lista, para um mesmo cliente, documento
 * de negociação anterior com acesso já expirado — então quem é dono é o cliente.
 *
 * `nome_arquivo` guarda o nome do usuário, com acento; a chave no storage é o id. O Supabase
 * Storage recusa chave fora do ASCII, e a nota em `shared/storage/DocumentoStorage.ts`
 * explica por que higienizar por baixo do pano seria pior.
 */
export const documento = pgTable(
	'documento',
	{
		id: uuid('id').primaryKey(),
		clienteId: uuid('cliente_id')
			.notNull()
			.references(() => cliente.id),
		negociacaoId: uuid('negociacao_id').references(() => negociacao.id),
		tipo: tipoDocumento('tipo').notNull(),
		origem: origemDocumento('origem').notNull(),
		situacao: situacaoDocumento('situacao').notNull().default('ENVIANDO'),
		nomeArquivo: text('nome_arquivo').notNull(),
		contentType: text('content_type').notNull(),
		tamanhoBytes: integer('tamanho_bytes').notNull(),
		tentativa: integer('tentativa').notNull().default(1),
		/** Nulo quando veio do app: quem enviou foi o próprio cliente. */
		anexadoPor: uuid('anexado_por').references(() => usuario.id),
		revisadoPor: uuid('revisado_por').references(() => usuario.id),
		revisadoEm: timestamp('revisado_em', { withTimezone: true }),
		motivoDevolucao: text('motivo_devolucao'),
		enviadoEm: timestamp('enviado_em', { withTimezone: true }).notNull().defaultNow(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [
		/**
		 * Um documento vivo por tipo, por negociação. Duplo clique no botão anexar reproduz
		 * isso no primeiro dia de uso.
		 *
		 * **`negociacao_id is not null` não é detalhe.** O onboarding exige QUATRO documentos
		 * do mesmo tipo — quatro contracheques para CLT, quatro extratos para autônomo, que é
		 * o que `DOCUMENTOS_EXIGIDOS = 4` da Jornada conta. Sem este recorte, o segundo
		 * contracheque de todo cliente seria recusado. Onde não há negociação não há checklist
		 * de tipos distintos, e sim uma sequência.
		 *
		 * De quebra, o índice nunca vê nulo em `negociacao_id`, então não precisa de
		 * `nulls not distinct`.
		 */
		uniqueIndex('documento_tipo_vivo_unico')
			.on(table.clienteId, table.tipo, table.negociacaoId)
			.where(sql`${table.situacao} <> 'DEVOLVIDO' and ${table.negociacaoId} is not null`),
		index('documento_cliente_idx').on(table.clienteId),
		index('documento_negociacao_idx').on(table.negociacaoId),
		/** A fila da tela 46 filtra por situação. */
		index('documento_situacao_idx').on(table.situacao),
	],
).enableRLS()

/**
 * A liberação de acesso concedida pelo administrador, e **só ela**.
 *
 * A regra dos 30 dias não mora aqui: ela é calculada de `negociacao.encerrada_em` na leitura,
 * em `documento/objects/AcessoAoDocumento.ts`. O que esta tabela guarda é a exceção — o
 * administrador devolveu o acesso a alguém, depois do prazo, por um motivo escrito.
 *
 * Append-only, como a `redistribuicao`: sem `UPDATE` e sem `DELETE`. Revogar seria editar
 * linha de auditoria; quem não deve mais alcançar espera a concessão expirar, e o prazo é
 * escolhido por quem concede.
 *
 * A concessão é **por negociação**, não por documento: liberar arquivo por arquivo faria o
 * administrador despachar nove pedidos do mesmo cliente para responder a uma pergunta só.
 */
export const acessoDocumento = pgTable(
	'acesso_documento',
	{
		id: uuid('id').primaryKey(),
		negociacaoId: uuid('negociacao_id')
			.notNull()
			.references(() => negociacao.id),
		concedidoA: uuid('concedido_a')
			.notNull()
			.references(() => usuario.id),
		concedidoPor: uuid('concedido_por')
			.notNull()
			.references(() => usuario.id),
		motivo: text('motivo').notNull(),
		expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('acesso_documento_busca_idx').on(table.negociacaoId, table.concedidoA)],
).enableRLS()

/**
 * Toda abertura e todo download.
 *
 * Uma tabela com `acao`, e não duas tabelas: as telas B09 e C03 dizem "toda abertura **e**
 * todo download vão para a auditoria" — dois eventos sobre o mesmo objeto.
 *
 * `finalidade` e `descricao` são nulos em `ABERTURA`. Em `DOWNLOAD` a finalidade é
 * obrigatória, e a descrição é obrigatória quando a finalidade é `OUTRO` — as três opções
 * da tela C07. A regra é imposta pelo `CHECK` abaixo, além da entidade: é dado de auditoria,
 * e auditoria não depende de o código estar certo.
 *
 * Append-only de verdade — o `REVOKE UPDATE, DELETE` está na migration. `EventoAuditoria`, o
 * agregado consultável da tela A12, é da task 86e34a8w1; isto é o mesmo caminho que
 * `redistribuicao` e `lead.motivo_liberacao` tomaram: rastro concreto agora, migrado depois.
 */
export const eventoDocumento = pgTable(
	'evento_documento',
	{
		id: uuid('id').primaryKey(),
		documentoId: uuid('documento_id')
			.notNull()
			.references(() => documento.id),
		usuarioId: uuid('usuario_id')
			.notNull()
			.references(() => usuario.id),
		acao: acaoDocumento('acao').notNull(),
		finalidade: finalidadeDownload('finalidade'),
		descricao: text('descricao'),
		em: timestamp('em', { withTimezone: true }).notNull().defaultNow(),
	},
	table => [index('evento_documento_documento_idx').on(table.documentoId, table.em)],
).enableRLS()
```

Em `schema/index.ts`, acrescente `export * from './documento'` mantendo a ordem alfabética (depois de `./cliente`).

Em `schema/solicitacao.ts`, o enum ganha o terceiro valor:

```ts
export const tipoSolicitacao = pgEnum('tipo_solicitacao', [
	'TROCA_DE_UNIDADE',
	'CANCELAMENTO',
	/**
	 * O "Pedir ao admin" da tela B09: o acesso do corretor àquele processo já expirou e ele
	 * precisa dele de volta. Reusa esta fila em vez de abrir uma segunda — a auditoria do
	 * board em 08/09 desfez exatamente esse tipo de taxonomia dupla.
	 *
	 * O único parcial de `negociacao_id` onde `PENDENTE` não atrapalha: troca e cancelamento
	 * só existem em negociação aberta, liberação só em negociação encerrada há mais de 30
	 * dias. Os domínios não se cruzam.
	 */
	'LIBERACAO_DE_ACESSO',
])
```

Em `shared/db/UniqueViolation.ts`, dentro de `CONSTRAINT`:

```ts
	DOCUMENTO_TIPO_VIVO_UNICO: 'documento_tipo_vivo_unico',
```

Em `tests/support/semear.ts`, `TABELAS` ganha as três novas **no topo**, antes de `solicitacao` — a lista é truncada em ordem e as novas dependem de `negociacao`, `cliente` e `usuario`:

```ts
export const TABELAS = [
	'evento_documento',
	'acesso_documento',
	'documento',
	'solicitacao',
	// ...o resto como está
]
```

Gere a migration, de dentro de `packages/api`:

```bash
bun run migrate:create
```

Abra o `0010_*.sql` gerado e **acrescente ao final** o `REVOKE`, que o drizzle-kit não gera:

```sql
--> statement-breakpoint
-- Auditoria não aceita UPDATE nem DELETE. O port não os expõe; isto garante o resto.
REVOKE UPDATE, DELETE ON TABLE "evento_documento" FROM authenticated, anon, service_role;
REVOKE UPDATE, DELETE ON TABLE "acesso_documento" FROM authenticated, anon, service_role;
```

Aplique:

```bash
bun run migrate:dev
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/shared/db/drizzle/schema/documento.constraints.test.ts`
Expected: PASS — 4 tests

Se o `REVOKE` não pegar, confirme com qual role a `DATABASE_URL` conecta — `select current_user` — e inclua-a na lista. O teste é a prova; não o marque como passado sem vê-lo verde.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/shared/db packages/api/tests/support packages/api/src/documento
git commit -m "feat(documento): add migration 0010 with the three tables, the partial index and the append-only revoke"
```

---

### Task 5: `DocumentoRepository` — port, Mock e Drizzle

**Files:**
- Create: `packages/api/src/documento/repositories/DocumentoRepository.ts`
- Create: `packages/api/src/documento/repositories/MockDocumentoRepository.ts`
- Create: `packages/api/src/documento/repositories/DrizzleDocumentoRepository.ts`
- Create: `packages/api/src/documento/repositories/DocumentoRepository.test.ts`
- Create: `packages/api/src/documento/repositories/index.ts`

**Interfaces:**
- Consumes: `Documento` (Task 2), a tabela `documento` (Task 4).
- Produces: `abstract class DocumentoRepository` com exatamente estes métodos:

```ts
abstract findById(id: string, tx?: Transaction): Promise<Documento | null>
abstract findVivoDoTipo(
	clienteId: string,
	tipo: TipoDocumento,
	negociacaoId: string | null,
	tx?: Transaction,
): Promise<Documento | null>
abstract findDoCliente(clienteId: string, tx?: Transaction): Promise<Documento[]>
abstract findPorSituacao(situacoes: SituacaoDocumento[], pagina: Pagina, tx?: Transaction): Promise<Documento[]>
/** A fila de correções. Ver a nota abaixo sobre por que recebe ids e não um corretor. */
abstract findDevolvidosDasNegociacoes(
	negociacaoIds: string[],
	pagina: Pagina,
	tx?: Transaction,
): Promise<Documento[]>
abstract ultimaTentativa(
	clienteId: string,
	tipo: TipoDocumento,
	negociacaoId: string | null,
	tx?: Transaction,
): Promise<number>
abstract save(documento: Documento, tx?: Transaction): Promise<void>
```

Mais `MockDocumentoRepository` e `DrizzleDocumentoRepository`.

**Nota para quem implementa:** o mock **copia na escrita e na leitura**, pelo caminho do `restore` — igual ao `MockNegociacaoRepository`. Guardar o objeto vivo faz o mock afirmar persistência que o banco não daria.

**Por que `findDevolvidosDasNegociacoes(ids)` e não `findDevolvidosDoCorretor(corretorId)`:** a fila de correções é "documento em `DEVOLVIDO` cuja negociação é do corretor". No Drizzle isso sairia num `innerJoin` com `negociacao`, mas o mock não conhece negociação nenhuma — e fazer o repositório de documento consultar o de negociação inverteria a dependência entre módulos. Quem resolve de quem são as negociações é o usecase, que já tem `NegociacaoRepository`; o repositório recebe a lista pronta. É o mesmo argumento do comentário de `ETAPAS_ENCERRADAS` em `schema/negociacao.ts`: a dependência entre módulos aponta num sentido só.

- [ ] **Step 1: Write the failing test**

Um arquivo de contrato só, rodado contra os dois — o molde é `negociacao/repositories/NegociacaoRepository.test.ts`, leia-o antes.

```ts
// packages/api/src/documento/repositories/DocumentoRepository.test.ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from './MockDocumentoRepository'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'

const criar = (parcial: Partial<Parameters<typeof Documento.criar>[0]> = {}) =>
	Documento.criar({
		clienteId: CLIENTE,
		negociacaoId: NEGOCIACAO,
		tipo: TipoDocumento.RG_CPF,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'rg.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: CORRETOR,
		tentativa: 1,
		...parcial,
	})

describe('DocumentoRepository · contrato', () => {
	let repo: MockDocumentoRepository

	beforeEach(() => {
		repo = new MockDocumentoRepository()
	})

	it('grava e devolve por id', async () => {
		const documento = criar()
		await repo.save(documento)

		expect((await repo.findById(documento.id.value))?.nomeArquivo).toBe('rg.pdf')
	})

	it('a leitura devolve cópia — mexer nela não muda o que está guardado', async () => {
		const documento = criar()
		documento.confirmarEnvio()
		await repo.save(documento)

		const lido = await repo.findById(documento.id.value)
		lido?.aprovar(CORRETOR)

		expect((await repo.findById(documento.id.value))?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('acha o vivo do tipo, e ignora o devolvido', async () => {
		const devolvido = criar()
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')
		await repo.save(devolvido)

		expect(await repo.findVivoDoTipo(CLIENTE, TipoDocumento.RG_CPF, NEGOCIACAO)).toBeNull()

		const vivo = criar({ tentativa: 2 })
		await repo.save(vivo)

		expect((await repo.findVivoDoTipo(CLIENTE, TipoDocumento.RG_CPF, NEGOCIACAO))?.id.value).toBe(
			vivo.id.value,
		)
	})

	it('a última tentativa é 0 quando nunca houve documento do tipo', async () => {
		expect(await repo.ultimaTentativa(CLIENTE, TipoDocumento.FGTS, NEGOCIACAO)).toBe(0)
	})

	it('a última tentativa conta os devolvidos — é o que o reenvio incrementa', async () => {
		const primeiro = criar()
		primeiro.confirmarEnvio()
		primeiro.devolver(CORRETOR, 'ilegível')
		await repo.save(primeiro)

		expect(await repo.ultimaTentativa(CLIENTE, TipoDocumento.RG_CPF, NEGOCIACAO)).toBe(1)
	})

	it('o documento do onboarding não se confunde com o da negociação', async () => {
		await repo.save(criar({ negociacaoId: null, tipo: TipoDocumento.CONTRACHEQUE, origem: OrigemDocumento.APP }))

		expect(await repo.findVivoDoTipo(CLIENTE, TipoDocumento.CONTRACHEQUE, NEGOCIACAO)).toBeNull()
		expect(await repo.findVivoDoTipo(CLIENTE, TipoDocumento.CONTRACHEQUE, null)).not.toBeNull()
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/repositories/DocumentoRepository.test.ts`
Expected: FAIL — `Cannot find module './MockDocumentoRepository'`

- [ ] **Step 3: Write minimal implementation**

Escreva `DocumentoRepository.ts` (o abstrato), `MockDocumentoRepository.ts` e `DrizzleDocumentoRepository.ts`. Molde exato: `packages/api/src/negociacao/repositories/` — os três arquivos, lidos antes de escrever. Pontos que o molde não cobre:

- `findVivoDoTipo(clienteId, tipo, negociacaoId: string | null, tx?)` filtra por `estaVivo` no mock e, no Drizzle, por `situacao <> 'DEVOLVIDO'` mais `negociacaoId === null ? isNull(t.negociacaoId) : eq(t.negociacaoId, negociacaoId)`. `eq(coluna, null)` no Drizzle não produz `is null` — produz `= null`, que é sempre falso. Esse é o erro que este teste pega.
- `ultimaTentativa` é `max(tentativa)` sobre todos os documentos do par, devolvidos inclusive, e `0` quando não há nenhum.
- `index.ts` exporta os três.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/repositories/DocumentoRepository.test.ts`
Expected: PASS — 6 tests

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento/repositories
git commit -m "feat(documento): persist documents through mock and drizzle repositories"
```

---

### Task 6: `EventoDocumentoRepository` — append-only

**Files:**
- Create: `packages/api/src/documento/repositories/EventoDocumentoRepository.ts`
- Create: `packages/api/src/documento/repositories/MockEventoDocumentoRepository.ts`
- Create: `packages/api/src/documento/repositories/DrizzleEventoDocumentoRepository.ts`
- Create: `packages/api/src/documento/repositories/EventoDocumentoRepository.test.ts`
- Create: `packages/api/src/documento/enums/FinalidadeDownload.ts`
- Modify: `packages/api/src/documento/repositories/index.ts`, `packages/api/src/documento/enums/index.ts`

**Interfaces:**
- Consumes: a tabela `eventoDocumento` (Task 4).
- Produces: `enum FinalidadeDownload { ENVIAR_CAIXA, ANEXAR_EXIGENCIA, OUTRO }`, `enum AcaoDocumento { ABERTURA, DOWNLOAD }`, `interface RegistroDeEvento { documentoId: string; usuarioId: string; acao: AcaoDocumento; finalidade: FinalidadeDownload | null; descricao: string | null }`, `abstract class EventoDocumentoRepository` com `registrar(evento, tx?)` e `listarPorDocumento(documentoId, tx?)` — **e nada mais**.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/repositories/EventoDocumentoRepository.test.ts
import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
import { EventoDocumentoRepository } from './EventoDocumentoRepository'
import { MockEventoDocumentoRepository } from './MockEventoDocumentoRepository'

const DOCUMENTO = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const USUARIO = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

describe('EventoDocumentoRepository · contrato', () => {
	/**
	 * O mesmo argumento do `RedistribuicaoRepository`: linha de auditoria que se edita deixa
	 * de servir para auditar. O teste afirma a ausência dos métodos porque é isso que impede
	 * alguém de acrescentá-los "só para corrigir um registro errado".
	 */
	it('a porta não oferece jeito de atualizar nem de apagar', () => {
		const metodos = Object.getOwnPropertyNames(EventoDocumentoRepository.prototype)

		expect(metodos).not.toContain('atualizar')
		expect(metodos).not.toContain('apagar')
		expect(metodos).not.toContain('save')
	})

	it('registra a abertura sem finalidade', async () => {
		const repo = new MockEventoDocumentoRepository()
		await repo.registrar({
			documentoId: DOCUMENTO,
			usuarioId: USUARIO,
			acao: AcaoDocumento.ABERTURA,
			finalidade: null,
			descricao: null,
		})

		const eventos = await repo.listarPorDocumento(DOCUMENTO)
		expect(eventos).toHaveLength(1)
		expect(eventos[0]?.acao).toBe(AcaoDocumento.ABERTURA)
	})

	it('guarda a finalidade declarada no download — é o que o administrador vai ler', async () => {
		const repo = new MockEventoDocumentoRepository()
		await repo.registrar({
			documentoId: DOCUMENTO,
			usuarioId: USUARIO,
			acao: AcaoDocumento.DOWNLOAD,
			finalidade: FinalidadeDownload.OUTRO,
			descricao: 'conferir o endereço com a certidão',
		})

		const [evento] = await repo.listarPorDocumento(DOCUMENTO)
		expect(evento?.finalidade).toBe(FinalidadeDownload.OUTRO)
		expect(evento?.descricao).toBe('conferir o endereço com a certidão')
	})

	it('acumula, não substitui', async () => {
		const repo = new MockEventoDocumentoRepository()
		for (const acao of [AcaoDocumento.ABERTURA, AcaoDocumento.ABERTURA, AcaoDocumento.DOWNLOAD]) {
			await repo.registrar({ documentoId: DOCUMENTO, usuarioId: USUARIO, acao, finalidade: null, descricao: null })
		}

		expect(await repo.listarPorDocumento(DOCUMENTO)).toHaveLength(3)
	})
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/repositories/EventoDocumentoRepository.test.ts`
Expected: FAIL — `Cannot find module './EventoDocumentoRepository'`

- [ ] **Step 3: Write minimal implementation**

```ts
// packages/api/src/documento/enums/FinalidadeDownload.ts
export enum AcaoDocumento {
	ABERTURA = 'ABERTURA',
	DOWNLOAD = 'DOWNLOAD',
}

/** As três opções da tela C07. `OUTRO` obriga a descrever. */
export enum FinalidadeDownload {
	ENVIAR_CAIXA = 'ENVIAR_CAIXA',
	ANEXAR_EXIGENCIA = 'ANEXAR_EXIGENCIA',
	OUTRO = 'OUTRO',
}
```

```ts
// packages/api/src/documento/repositories/EventoDocumentoRepository.ts
import type { AcaoDocumento, FinalidadeDownload } from '@documento/enums'
import type { Transaction } from '@shared/types/UnitOfWork'

export interface RegistroDeEvento {
	readonly documentoId: string
	readonly usuarioId: string
	readonly acao: AcaoDocumento
	/** Nula na abertura; obrigatória no download. */
	readonly finalidade: FinalidadeDownload | null
	/** Obrigatória quando a finalidade é `OUTRO`. */
	readonly descricao: string | null
}

export interface EventoRegistrado extends RegistroDeEvento {
	readonly id: string
	readonly em: Date
}

/**
 * Toda abertura e todo download de documento.
 *
 * Append-only: não há `atualizar` nem `apagar`, e é de propósito — palavra por palavra o
 * argumento do `RedistribuicaoRepository`. Linha de auditoria que se edita deixa de servir
 * para auditar. O `REVOKE UPDATE, DELETE` na migration 0010 fecha o que a porta não expõe.
 *
 * `EventoAuditoria` — o agregado consultável da tela A12 — é da task 86e34a8w1. Isto é o
 * mesmo caminho que `redistribuicao` e `lead.motivo_liberacao` tomaram.
 */
export abstract class EventoDocumentoRepository {
	abstract registrar(evento: RegistroDeEvento, tx?: Transaction): Promise<void>
	abstract listarPorDocumento(documentoId: string, tx?: Transaction): Promise<EventoRegistrado[]>
}
```

Escreva o `Mock*` (um array em memória, `em: new Date()`, id por `randomUUID()`) e o `Drizzle*` (insert e select ordenado por `em` descendente), no molde de `equipe/repositories/*RedistribuicaoRepository.ts`.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/repositories/EventoDocumentoRepository.test.ts`
Expected: PASS — 4 tests

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento
git commit -m "feat(documento): record every open and download in an append-only table"
```

---

### Task 7: `IniciarAnexo` e `ConfirmarAnexo`

**Files:**
- Create: `packages/api/src/documento/usecases/IniciarAnexo.ts`
- Create: `packages/api/src/documento/usecases/ConfirmarAnexo.ts`
- Create: `packages/api/src/documento/usecases/Anexo.test.ts`
- Create: `packages/api/src/documento/usecases/ConfirmarAnexo.corrida.test.ts`
- Create: `packages/api/src/documento/usecases/index.ts`
- Create: `packages/api/src/documento/registry.ts`
- Create: `packages/api/src/documento/handlers/internal.ts`, `handlers/index.ts`
- Modify: `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `DocumentoRepository` (Task 5), `NegociacaoRepository` de `@negociacao/repositories`, `ClienteRepository` de `@cliente/repositories`, `DocumentoStorage` de `@shared/storage`, `alcanca` (Task 3), `EXIGIDOS_NO_PROCESSO` (Task 1).
- Produces: `IniciarAnexo` (`{ negociacaoId, tipo, nomeArquivo, contentType, tamanhoBytes }` → `{ documentoId, uploadUrl, expiresAt }`), `ConfirmarAnexo` (`{ id }` → `{ situacao }`), `INSTANCE_REGISTRY`, `rotasInternas`.

**Como funciona, e por que em dois passos:** `IniciarAnexo` insere a linha em `ENVIANDO` e devolve a URL assinada; o Hub envia o arquivo direto ao storage e chama `ConfirmarAnexo`, que confere que o objeto existe (`signedDownloadUrl` lança `ARQUIVO_NAO_ENCONTRADO` se não) e move para `AGUARDANDO_REVISAO`. Linha presa em `ENVIANDO` é upload que o navegador não terminou — a mesma janela que o `AceitarConvite` documenta, e menos danosa. Ver a seção 5 da spec.

`papeis` é `[Papel.CORRETOR, Papel.ADMIN_GERAL]`; que seja **o corretor daquela negociação** é checado dentro, por `alcanca`, como `IniciarNegociacao` faz com `carregarNoAlcance`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/usecases/Anexo.test.ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { ConfirmarAnexo, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const intruso = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }

const entrada = (tipo = TipoDocumento.COMPROVANTE_RESIDENCIA) => ({
	tipo,
	nomeArquivo: 'comprovante de residência (março).pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

describe('anexo de documento', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let storage: MockDocumentoStorage
	let negociacaoId: string

	beforeEach(async () => {
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		storage = new MockDocumentoStorage()

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const iniciar = (ctx = corretor, tipo?: TipoDocumento) =>
		new IniciarAnexo(documentos, negociacoes, storage).execute(
			{ negociacaoId, ...entrada(tipo) },
			ctx,
		)

	const confirmar = (id: string, ctx = corretor) =>
		new ConfirmarAnexo(documentos, negociacoes, storage).execute({ id }, ctx)

	it('devolve a URL de envio e deixa o documento ENVIANDO', async () => {
		const { documentoId, uploadUrl } = await iniciar()

		expect(uploadUrl).toContain('/upload/')
		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	/** A chave é o id, não o nome: `março.pdf` volta como `InvalidKey` do Supabase. */
	it('assina pela chave do documento, não pelo nome do arquivo', async () => {
		const { documentoId, uploadUrl } = await iniciar()

		expect(uploadUrl).toContain(`documento/${documentoId}`)
		expect(uploadUrl).not.toContain('março')
	})

	it('confirmar abre para revisão', async () => {
		const { documentoId } = await iniciar()
		const { situacao } = await confirmar(documentoId)

		expect(situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('confirmar sem o arquivo no storage responde DOCUMENTO_NAO_ENVIADO', async () => {
		const { documentoId } = await iniciar()
		const documento = await documentos.findById(documentoId)
		storage.enviados.delete(documento?.chave ?? '')

		const erro = await confirmar(documentoId).catch((e: unknown) => e as BaseError<string>)
		expect(erro.code).toBe('DOCUMENTO_NAO_ENVIADO')
	})

	it('corretor de outra negociação não anexa', async () => {
		const erro = await iniciar(intruso).catch((e: unknown) => e as BaseError<string>)
		expect(erro.code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('recusa tipo fora do checklist do processo', async () => {
		const erro = await iniciar(corretor, TipoDocumento.CONTRACHEQUE).catch(
			(e: unknown) => e as BaseError<string>,
		)
		expect(erro.code).toBe('TIPO_NAO_EXIGIDO')
	})

	it('o reenvio depois da devolução nasce na tentativa 2', async () => {
		const { documentoId } = await iniciar()
		await confirmar(documentoId)
		const primeiro = await documentos.findById(documentoId)
		primeiro?.devolver(CORRETOR, 'ilegível')
		if (primeiro) await documentos.save(primeiro)

		const { documentoId: segundo } = await iniciar()
		expect((await documentos.findById(segundo))?.tentativa).toBe(2)
	})
})
```

Nota sobre `DOCUMENTO_NAO_ENCONTRADO` para o corretor intruso: é deliberado, e segue o que `carregarNoAlcance` já faz no módulo `interesse` — responder 403 revelaria que aquela negociação existe. Confira `interesse/usecases/carregarNoAlcance.ts` antes de escrever e copie o comportamento.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/usecases/Anexo.test.ts`
Expected: FAIL — `Cannot find module './index'`

- [ ] **Step 3: Write minimal implementation**

Escreva os dois usecases no molde de `IniciarNegociacao.ts`, com atenção a:

- **Todo import de token de DI leva o `// biome-ignore lint/style/useImportType`.** `DocumentoRepository`, `NegociacaoRepository` e `DocumentoStorage` são os três aqui.
- `IniciarAnexo` roda em `withTransaction`: lê a negociação, monta o `ContextoDoDocumento` e chama `alcanca`; recusa tipo fora de `EXIGIDOS_NO_PROCESSO` com `TIPO_NAO_EXIGIDO`; calcula `tentativa = (await documentos.ultimaTentativa(...)) + 1`; salva; e só então pede a `signedUploadUrl`. A violação do índice único vira `DOCUMENTO_JA_ANEXADO` pelo `ehViolacaoDeUnicidade(erro, CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO)`.
- `ConfirmarAnexo` chama `storage.signedDownloadUrl(documento.chave, 60)` dentro de um `tryCatchAsync`; `ARQUIVO_NAO_ENCONTRADO` vira `DOCUMENTO_NAO_ENVIADO`, qualquer outro erro sobe.
- `registry.ts` e `handlers/internal.ts` no molde de `negociacao/`. As rotas: `POST /documentos` (status 201, erros `DOCUMENTO_NAO_ENCONTRADO: 404`, `DOCUMENTO_JA_ANEXADO: 409`, `TIPO_NAO_EXIGIDO: 409`) e `POST /documentos/:id/confirmar` (erros `DOCUMENTO_NAO_ENCONTRADO: 404`, `DOCUMENTO_NAO_ENVIADO: 409`).
- `src/index.ts` ganha o `registerAll(container, DOCUMENTO_REGISTRY.real)` e `documentoInterno` na lista de rotas.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/usecases/Anexo.test.ts`
Expected: PASS — 7 tests

- [ ] **Step 5: Write the concurrency test**

Mock não arbitra corrida; quem decide é o índice. O molde é `negociacao/usecases/IniciarNegociacao.corrida.test.ts` — leia-o e copie a estrutura de `TestBed.create('integration', ...)`, `semear*` e `afterAll`.

```ts
// packages/api/src/documento/usecases/ConfirmarAnexo.corrida.test.ts — o miolo
it('dois anexos simultâneos do mesmo tipo: um vence, o outro recebe DOCUMENTO_JA_ANEXADO', async () => {
	const resultados = await Promise.allSettled([
		usecase.execute({ negociacaoId, ...entrada() }, corretor),
		usecase.execute({ negociacaoId, ...entrada() }, corretor),
	])

	const ganhos = resultados.filter(r => r.status === 'fulfilled')
	const perdas = resultados.filter(r => r.status === 'rejected')

	expect(ganhos).toHaveLength(1)
	expect(perdas).toHaveLength(1)
	expect((perdas[0] as PromiseRejectedResult).reason.code).toBe('DOCUMENTO_JA_ANEXADO')
})
```

Run, com o banco de pé: `bun test src/documento/usecases/ConfirmarAnexo.corrida.test.ts`
Expected: PASS — 1 test

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/documento packages/api/src/index.ts
git commit -m "feat(documento): attach a document in two steps, with the unique index arbitrating races"
```

---

### Task 8: `AprovarDocumento` e `DevolverDocumento`

**Files:**
- Create: `packages/api/src/documento/usecases/AprovarDocumento.ts`
- Create: `packages/api/src/documento/usecases/DevolverDocumento.ts`
- Create: `packages/api/src/documento/usecases/Revisao.test.ts`
- Modify: `packages/api/src/documento/usecases/index.ts`, `registry.ts`, `handlers/internal.ts`

**Interfaces:**
- Consumes: `DocumentoRepository`, `NegociacaoRepository`, `alcanca`.
- Produces: `AprovarDocumento` (`{ id }` → `{ situacao }`), `DevolverDocumento` (`{ id, motivo }` → `{ situacao, motivo }`).

`papeis` nos dois: `[Papel.CORRESPONDENTE, Papel.ADMIN_GERAL]`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/usecases/Revisao.test.ts — os casos que importam
it('o correspondente aprova e fica registrado quem revisou', async () => {
	const { situacao } = await aprovar()
	expect(situacao).toBe(SituacaoDocumento.APROVADO)
	expect((await documentos.findById(documentoId))?.revisadoPor?.value).toBe(CORRESPONDENTE)
})

it('devolver sem motivo é recusado — a B09 precisa dizer o que pedir ao cliente', async () => {
	const erro = await devolver('   ').catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
})

it('devolver guarda o motivo, que é o que vira tarefa para o corretor', async () => {
	const { motivo } = await devolver('Documento ilegível na parte do endereço.')
	expect(motivo).toBe('Documento ilegível na parte do endereço.')
})

it('correspondente de outra negociação não revisa', async () => {
	const erro = await aprovar(outroCorrespondente).catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('DOCUMENTO_NAO_ENCONTRADO')
})

it('não se aprova o que ainda está ENVIANDO', async () => {
	// documento recém-criado, sem ConfirmarAnexo
	const erro = await aprovarOId(enviandoId).catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
})

it('o corretor não revisa o próprio anexo', async () => {
	const erro = await aprovar(corretor).catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('NAO_AUTORIZADO')
})
```

Escreva o arquivo inteiro com o `beforeEach` no molde de `Anexo.test.ts` da Task 7 — mesma montagem de `MockDocumentoRepository`, `MockNegociacaoRepository` e negociação com `correspondenteId: CORRESPONDENTE`.

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/usecases/Revisao.test.ts`
Expected: FAIL — `AprovarDocumento is not exported`

- [ ] **Step 3: Write minimal implementation**

Os dois usecases são curtos: carregam o documento, montam o contexto pela negociação, chamam `alcanca`, chamam o método da entidade (`aprovar` / `devolver`) e salvam. A regra do motivo já está na entidade — o usecase não a repete.

Rotas em `handlers/internal.ts`: `POST /documentos/:id/aprovar` e `POST /documentos/:id/devolver`, ambas com `erros: { DOCUMENTO_NAO_ENCONTRADO: 404, TRANSICAO_DE_DOCUMENTO_INVALIDA: 409, MOTIVO_DE_DEVOLUCAO_OBRIGATORIO: 400 }`.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento/usecases/Revisao.test.ts`
Expected: PASS — 6 tests

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento
git commit -m "feat(documento): approve or return a document, with a mandatory reason"
```

---

### Task 9: As leituras — B09, a fila de revisão e a fila de correções

**Files:**
- Create: `packages/api/src/documento/objects/Checklist.ts` + `.test.ts`
- Create: `packages/api/src/documento/usecases/ListarDocumentosDoCliente.ts`
- Create: `packages/api/src/documento/usecases/ObterDocumento.ts`
- Create: `packages/api/src/documento/usecases/ListarParaRevisao.ts`
- Create: `packages/api/src/documento/usecases/ListarDevolvidosDoCorretor.ts`
- Create: `packages/api/src/documento/usecases/Leituras.test.ts`
- Create: `packages/api/src/documento/handlers/rotas.test.ts`
- Modify: `usecases/index.ts`, `registry.ts`, `handlers/internal.ts`

**Interfaces:**
- Consumes: tudo das tasks 1 a 8.
- Produces: `function montarChecklist(exigidos: readonly TipoDocumento[], documentos: Documento[]): ItemDoChecklist[]` onde `ItemDoChecklist = { tipo: TipoDocumento; documento: Documento | null }`; os quatro usecases.

`ListarDocumentosDoCliente` é a B09 inteira: por item do checklist, o documento vivo ou `null`, e por documento o `MotivoDeAcesso` — a tela precisa distinguir *"acesso expirou em 01/09 · Pedir ao admin"* de "você não tem nada a ver com este cliente".

`ObterDocumento` registra `ABERTURA` no `EventoDocumentoRepository` antes de devolver. É a promessa de *"toda abertura e todo download vão para a auditoria"*.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/objects/Checklist.test.ts
import { describe, expect, it } from 'bun:test'
import { TipoDocumento } from '@documento/enums'
import { montarChecklist } from './Checklist'

describe('montarChecklist', () => {
	/**
	 * "Aguardando envio do cliente" é a AUSÊNCIA de linha, não um estado. Se algum dia alguém
	 * criar documento placeholder no início da negociação, este teste é o que explica por que
	 * não.
	 */
	it('tipo exigido sem documento vira item com documento nulo', () => {
		const itens = montarChecklist([TipoDocumento.RG_CPF, TipoDocumento.FGTS], [])

		expect(itens).toHaveLength(2)
		expect(itens.every(i => i.documento === null)).toBe(true)
	})

	it('a ordem é a dos exigidos, não a de chegada dos documentos', () => {
		const itens = montarChecklist([TipoDocumento.RG_CPF, TipoDocumento.FGTS], [])
		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.FGTS])
	})

	/**
	 * A lista de exigidos pode encolher — os três tipos supostos podem cair quando a DW
	 * confirmar. Documento que já existe não pode sumir da tela por causa disso: o arquivo
	 * está no storage e alguém o anexou.
	 */
	it('documento de tipo fora dos exigidos aparece no fim, não some', () => {
		const contracheque = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: NEGOCIACAO,
			tipo: TipoDocumento.CONTRACHEQUE,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'contracheque.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})

		const itens = montarChecklist([TipoDocumento.RG_CPF], [contracheque])

		expect(itens.map(i => i.tipo)).toEqual([TipoDocumento.RG_CPF, TipoDocumento.CONTRACHEQUE])
		expect(itens[1]?.documento?.id.value).toBe(contracheque.id.value)
	})

	it('o devolvido não ocupa a vaga do tipo — o item fica aguardando de novo', () => {
		const devolvido = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: NEGOCIACAO,
			tipo: TipoDocumento.RG_CPF,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: CORRETOR,
			tentativa: 1,
		})
		devolvido.confirmarEnvio()
		devolvido.devolver(CORRETOR, 'ilegível')

		const [item] = montarChecklist([TipoDocumento.RG_CPF], [devolvido])
		expect(item?.documento).toBeNull()
	})
})
```

O topo do arquivo precisa das constantes e dos imports de `@documento/entities` e `@documento/enums`, no molde de `Documento.test.ts` da Task 2.

Escreva também `Leituras.test.ts`. Os quatro casos obrigatórios, com a montagem no molde de `Anexo.test.ts` da Task 7:

```ts
it('a B09 devolve o motivo do acesso por documento, não um booleano', async () => {
	const { itens } = await listarDoCliente(corretor)
	const rg = itens.find(i => i.tipo === TipoDocumento.RG_CPF)

	expect(rg?.acesso).toEqual({ alcanca: true, porque: 'NEGOCIACAO_ABERTA' })
})

/** "Toda abertura e todo download vão para a auditoria" — a abertura é esta. */
it('obter o documento grava um evento de ABERTURA', async () => {
	await obter(documentoId, correspondente)

	const [evento] = await eventos.listarPorDocumento(documentoId)
	expect(evento?.acao).toBe(AcaoDocumento.ABERTURA)
	expect(evento?.finalidade).toBeNull()
})

it('a fila de revisão só traz o que aguarda revisão', async () => {
	// um AGUARDANDO_REVISAO, um APROVADO, um DEVOLVIDO
	const { documentos: fila } = await listarParaRevisao(correspondente)

	expect(fila).toHaveLength(1)
	expect(fila[0]?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
})

it('a fila de correções do corretor só traz os devolvidos das negociações dele', async () => {
	// um DEVOLVIDO na negociação do CORRETOR, outro na de OUTRO_CORRETOR
	const { documentos: fila } = await listarDevolvidos(corretor)

	expect(fila).toHaveLength(1)
	expect(fila[0]?.negociacaoId?.value).toBe(negociacaoId)
})
```

E `handlers/rotas.test.ts`, com o molde de `equipe/handlers/rotas.test.ts`:

```ts
/**
 * O Hono casa na ordem de registro. Sem `/documentos/revisao` e `/documentos/devolvidos`
 * antes de `/documentos/:id`, a fila do correspondente responderia DOCUMENTO_NAO_ENCONTRADO
 * para o "uuid" `revisao`.
 */
it('as rotas fixas vêm antes da rota com :id', async () => {
	const resposta = await app.request('/documentos/revisao', { headers: comoCorrespondente })
	expect(resposta.status).not.toBe(404)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bun test src/documento/objects/Checklist.test.ts src/documento/usecases/Leituras.test.ts src/documento/handlers/rotas.test.ts`
Expected: FAIL — módulos inexistentes

- [ ] **Step 3: Write minimal implementation**

Ponto de atenção único: em `handlers/internal.ts`, registre nesta ordem — `POST /documentos`, `GET /documentos/revisao`, `GET /documentos/devolvidos`, `GET /documentos/:id`, e as `POST /documentos/:id/*`. Um comentário ao lado do bloco explicando por quê.

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test src/documento`
Expected: PASS — toda a suíte do módulo

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento
git commit -m "feat(documento): read the B09 checklist, the review queue and the correction queue"
```

---

### Task 10: O `Carimbador`

**Files:**
- Create: `packages/api/src/shared/pdf/Carimbador.ts`
- Create: `packages/api/src/shared/pdf/MockCarimbador.ts`
- Create: `packages/api/src/shared/pdf/PdfLibCarimbador.ts`
- Create: `packages/api/src/shared/pdf/PdfLibCarimbador.test.ts`
- Create: `packages/api/src/shared/pdf/index.ts`
- Modify: `packages/api/src/shared/objects/CPF.ts` + `CPF.test.ts`
- Modify: `packages/api/src/shared/registry.ts`
- Modify: `packages/api/package.json`

**Interfaces:**
- Produces: `interface Marca { nome: string; cpfMascarado: string; em: Date }`, `abstract class Carimbador { abstract carimbar(bytes: Uint8Array, contentType: string, marca: Marca): Promise<Uint8Array> }` — devolve sempre `application/pdf`. `CPF.prototype.mascarado: string`.

- [ ] **Step 1: Install the dependency**

Na raiz: `bun add pdf-lib --cwd packages/api`
Confirme que `packages/api/package.json` ganhou `"pdf-lib"` em `dependencies`, não em `devDependencies` — ela roda em produção.

- [ ] **Step 2: Write the failing test**

```ts
// packages/api/src/shared/objects/CPF.test.ts — acrescente
it('mascara guardando só os três dígitos do meio, como a tela C07 mostra', () => {
	expect(new CPF('11144477735').mascarado).toBe('•••.444.•••-••')
})
```

```ts
// packages/api/src/shared/pdf/PdfLibCarimbador.test.ts
import { describe, expect, it } from 'bun:test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { PdfLibCarimbador } from './PdfLibCarimbador'

const MARCA = { nome: 'Rodrigo Caldas', cpfMascarado: '•••.712.•••-••', em: new Date('2026-09-03T12:51:00Z') }

async function pdfDeUmaPagina(texto: string): Promise<Uint8Array> {
	const doc = await PDFDocument.create()
	const pagina = doc.addPage([595, 842])
	const fonte = await doc.embedFont(StandardFonts.Helvetica)
	pagina.drawText(texto, { x: 50, y: 700, size: 12, font: fonte })
	return doc.save()
}

/** 1x1 PNG transparente, o menor arquivo de imagem válido que existe. */
const PNG_1X1 = Uint8Array.from(
	atob(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
	),
	c => c.charCodeAt(0),
)

describe('PdfLibCarimbador', () => {
	it('carimba o PDF sem destruir o que já estava nele', async () => {
		const original = await pdfDeUmaPagina('Comprovante de residência')
		const carimbado = await new PdfLibCarimbador().carimbar(original, 'application/pdf', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
		expect(carimbado.byteLength).toBeGreaterThan(original.byteLength)
	})

	it('carimba todas as páginas, não só a primeira', async () => {
		const doc = await PDFDocument.create()
		doc.addPage([595, 842])
		doc.addPage([595, 842])
		const carimbado = await new PdfLibCarimbador().carimbar(await doc.save(), 'application/pdf', MARCA)

		expect((await PDFDocument.load(carimbado)).getPageCount()).toBe(2)
	})

	/**
	 * Foto de documento tirada no celular é o arquivo mais comum vindo do WhatsApp. Deixá-la
	 * sair crua abriria o buraco exatamente onde ele mais acontece — e o correspondente manda
	 * PDF à Caixa de qualquer jeito.
	 */
	it('imagem vira PDF de uma página, carimbada', async () => {
		const carimbado = await new PdfLibCarimbador().carimbar(PNG_1X1, 'image/png', MARCA)

		const lido = await PDFDocument.load(carimbado)
		expect(lido.getPageCount()).toBe(1)
	})

	it('recusa o que não sabe carimbar em vez de devolver o arquivo cru', async () => {
		const promessa = new PdfLibCarimbador().carimbar(PNG_1X1, 'application/zip', MARCA)
		expect(promessa).rejects.toThrow()
	})
})
```

O último teste é o que impede a implementação preguiçosa: devolver o arquivo intacto quando o tipo é desconhecido faria o produto mentir na tela sem ninguém perceber.

- [ ] **Step 3: Run tests to verify they fail**

Run: `bun test src/shared/pdf src/shared/objects/CPF.test.ts`
Expected: FAIL — `Cannot find module './PdfLibCarimbador'`

- [ ] **Step 4: Write minimal implementation**

`Carimbador.ts` é o abstrato, com o comentário explicando por que é port: o teste de usecase não tem por que renderizar PDF. `MockCarimbador` devolve `bytes` com um prefixo reconhecível e registra a última `Marca` recebida, para o teste do usecase afirmar o conteúdo do rodapé sem abrir PDF. `PdfLibCarimbador`:

- `application/pdf` → `PDFDocument.load`, e para cada página `drawText` do rodapé a ~24pt da base, `size: 8`, cinza.
- `image/png` e `image/jpeg` → `PDFDocument.create`, `embedPng`/`embedJpg`, uma página do tamanho da imagem (com teto de A4 para foto grande), a imagem desenhada e o mesmo rodapé.
- Qualquer outro content type → `throw new BaseError<StorageErrors>('FALHA_NO_ARMAZENAMENTO', { motivo: 'tipo não carimbável', contentType })`.

O texto do rodapé, exatamente como a tela C07 escreve:
`Baixado por ${marca.nome} · CPF ${marca.cpfMascarado} · ${data} · DW Hub`

Em `shared/registry.ts`, `Carimbador` entra nos três modos — `MockCarimbador` em `mock`, `PdfLibCarimbador` em `integration` e `real`. É biblioteca local, não serviço externo: não há razão para o modo `integration` usar outra coisa.

- [ ] **Step 5: Run tests to verify they pass**

Run: `bun test src/shared/pdf src/shared/objects/CPF.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add packages/api/src/shared packages/api/package.json bun.lock
git commit -m "feat(pdf): stamp the downloader's name onto every page, and turn images into stamped PDFs"
```

---

### Task 11: A saída de arquivo no `Router`, `BaixarDocumento` e `ListarEventos`

**Files:**
- Modify: `packages/api/src/shared/http/Router.ts`
- Create: `packages/api/src/shared/http/Router.arquivo.test.ts`
- Modify: `packages/api/src/shared/storage/DocumentoStorage.ts`, `MockDocumentoStorage.ts`, `SupabaseDocumentoStorage.ts`, `DocumentoStorage.test.ts`
- Create: `packages/api/src/documento/usecases/BaixarDocumento.ts` + `.test.ts`
- Create: `packages/api/src/documento/usecases/ListarEventos.ts`
- Modify: `usecases/index.ts`, `registry.ts`, `handlers/internal.ts`

**Interfaces:**
- Produces: `DocumentoStorage.baixar(path: string): Promise<{ bytes: Uint8Array; contentType: string }>`; `RouteOptions.resposta?: 'arquivo'`; `BaixarDocumento` com input `{ id, finalidade, descricao? }` e output `{ bytes: Uint8Array; nomeArquivo: string; contentType: string }`.

- [ ] **Step 1: Write the failing test for the storage port**

Acrescente a `DocumentoStorage.test.ts` os casos de `baixar`: devolve os bytes do que foi enviado; lança `ARQUIVO_NAO_ENCONTRADO` para chave inexistente; recusa chave inválida por `validarChave`. No `MockDocumentoStorage`, `enviados` passa de `Set<string>` para `Map<string, { bytes: Uint8Array; contentType: string }>` — ajuste os testes existentes que usam `enviados.add`/`.delete`, incluindo o da Task 7.

- [ ] **Step 2: Write the failing test for the router**

```ts
// packages/api/src/shared/http/Router.arquivo.test.ts
it('a rota declarada como arquivo devolve os bytes, não JSON', async () => {
	const resposta = await app.request('/teste/arquivo')

	expect(resposta.headers.get('content-type')).toBe('application/pdf')
	expect(resposta.headers.get('content-disposition')).toContain('relatório.pdf')
	expect(new Uint8Array(await resposta.arrayBuffer())).toEqual(BYTES)
})

/**
 * O nome do arquivo tem acento — é o nome do usuário, e o agregado o guarda assim de
 * propósito. `content-disposition` com byte não-ASCII cru é header inválido, então o nome
 * vai em `filename*=UTF-8''...` percent-encoded.
 */
it('nome com acento sai em filename*, não cru no header', async () => {
	const resposta = await app.request('/teste/arquivo')
	expect(resposta.headers.get('content-disposition')).toContain("filename*=UTF-8''")
})

it('erro de domínio na rota de arquivo continua respondendo JSON', async () => {
	const resposta = await app.request('/teste/arquivo-que-falha')

	expect(resposta.status).toBe(404)
	expect(await resposta.json()).toEqual({ error: 'DOCUMENTO_NAO_ENCONTRADO' })
})
```

O terceiro é o que costuma quebrar: o caminho de erro tem que continuar no `toHttpResponse`, e não tentar escrever bytes.

- [ ] **Step 3: Write the failing test for the usecase**

```ts
// packages/api/src/documento/usecases/BaixarDocumento.test.ts — os casos que importam
it('carimba com o nome e o CPF mascarado de quem baixou', async () => {
	await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })

	expect(carimbador.ultimaMarca?.nome).toBe('Rodrigo Caldas')
	expect(carimbador.ultimaMarca?.cpfMascarado).toBe('•••.712.•••-••')
})

it('registra o download com a finalidade declarada', async () => {
	await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })

	const [evento] = await eventos.listarPorDocumento(documentoId)
	expect(evento?.acao).toBe(AcaoDocumento.DOWNLOAD)
	expect(evento?.finalidade).toBe(FinalidadeDownload.ENVIAR_CAIXA)
})

it('OUTRO sem descrição é recusado — a auditoria ficaria sem o que ler', async () => {
	const erro = await baixar({ finalidade: FinalidadeDownload.OUTRO }).catch(
		(e: unknown) => e as BaseError<string>,
	)
	expect(erro.code).toBe('FINALIDADE_EXIGE_DESCRICAO')
})

it('sempre devolve PDF, mesmo quando o original é JPG', async () => {
	// documento com contentType 'image/jpeg'
	const { contentType, nomeArquivo } = await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })

	expect(contentType).toBe('application/pdf')
	expect(nomeArquivo).toEndWith('.pdf')
})

/** O corretor cujo prazo acabou não baixa, e o erro é o que a B09 sabe tratar. */
it('acesso expirado responde ACESSO_AO_DOCUMENTO_EXPIRADO, não NAO_AUTORIZADO', async () => {
	const erro = await baixarComoCorretorForaDoPrazo().catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')
})

it('nada é registrado quando o acesso é recusado', async () => {
	await baixarComoCorretorForaDoPrazo().catch(() => null)
	expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
})
```

O último fecha a ordem das operações: autorizar, depois baixar, carimbar e registrar. Registrar antes de autorizar encheria a auditoria de tentativa recusada e faria a tela do administrador mentir sobre quem teve o arquivo.

- [ ] **Step 4: Run all three to verify they fail**

Run: `bun test src/shared/http/Router.arquivo.test.ts src/shared/storage src/documento/usecases/BaixarDocumento.test.ts`
Expected: FAIL

- [ ] **Step 5: Write minimal implementation**

No `Router.ts`, dentro de `registrar`, o caminho feliz passa a ramificar:

```ts
const saida = await usecase.execute(entrada, { usuario: c.get('usuario'), clienteId: c.get('clienteId') })

if (opcoes.resposta === 'arquivo') {
	const { bytes, nomeArquivo, contentType } = saida as ArquivoDeSaida
	c.header('content-type', contentType)
	c.header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(nomeArquivo)}`)
	return c.body(bytes as unknown as ArrayBuffer, (opcoes.status ?? 200) as 200)
}

return c.json(saida, (opcoes.status ?? 200) as 200)
```

`ArquivoDeSaida` é `{ bytes: Uint8Array; nomeArquivo: string; contentType: string }`, exportada de `Router.ts` para os usecases tiparem o `outputSchema`. O `catch` fica exatamente como está: erro sempre responde JSON.

`BaixarDocumento`, nesta ordem e nem uma linha antes:

1. carrega o documento e a negociação, monta o contexto, chama `alcanca`; recusa com `ACESSO_AO_DOCUMENTO_EXPIRADO` quando `porque === 'PRAZO_EXPIRADO'` e com `DOCUMENTO_NAO_ENCONTRADO` quando `'FORA_DE_ESCOPO'`;
2. valida `FinalidadeDownload.OUTRO` sem `descricao` → `FINALIDADE_EXIGE_DESCRICAO`;
3. `storage.baixar(documento.chave)`;
4. `carimbador.carimbar(bytes, contentType, marca)` — a marca sai do usuário do `ctx` e do CPF dele;
5. `eventos.registrar(...)` com `acao: DOWNLOAD`;
6. devolve `{ bytes, nomeArquivo: trocarExtensaoParaPdf(documento.nomeArquivo), contentType: 'application/pdf' }`.

O `outputSchema` é `z.object({ bytes: z.instanceof(Uint8Array), nomeArquivo: z.string(), contentType: z.string() })`.

Rotas: `POST /documentos/:id/download` com `resposta: 'arquivo'` e `erros: { DOCUMENTO_NAO_ENCONTRADO: 404, ACESSO_AO_DOCUMENTO_EXPIRADO: 403, FINALIDADE_EXIGE_DESCRICAO: 400 }`; `GET /documentos/:id/eventos` com `papeis: [Papel.ADMIN_GERAL]`.

⚠️ **De onde sai o CPF do usuário:** o `AuthenticatedUser` do `ctx` tem `id`, `email` e `papel`, e **não tem CPF**. Leia o CPF de `usuario` pelo repositório do módulo `equipe` dentro do usecase. Se ele não estiver na tabela `usuario`, pare e reporte — a tela C07 promete o CPF mascarado no carimbo, e inventar um valor é pior do que a task ficar aberta.

- [ ] **Step 6: Run tests to verify they pass**

Run: `bun test src/shared src/documento`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add packages/api/src
git commit -m "feat(documento): serve the stamped file through the API and record the declared purpose"
```

---

### Task 12: `EnviarDocumentoDoOnboarding` e o contador da `Jornada`

**Files:**
- Create: `packages/api/src/documento/usecases/EnviarDocumentoDoOnboarding.ts` + `.test.ts`
- Create: `packages/api/src/documento/handlers/external.ts`
- Modify: `packages/api/src/documento/handlers/index.ts`, `usecases/index.ts`, `registry.ts`
- Modify: `packages/api/src/index.ts`

**Interfaces:**
- Consumes: `JornadaRepository` de `@jornada/repositories`, `DocumentoRepository`, `DocumentoStorage`.
- Produces: `EnviarDocumentoDoOnboarding` (`{ nomeArquivo, contentType, tamanhoBytes }` → `{ documentoId, uploadUrl, expiresAt, documentosEnviados }`), `rotasExternas`.

**O achado que motiva esta task:** `Jornada.registrarDocumentoDeRenda()` existe, incrementa o contador e valida o tipo de renda — e **nenhum usecase o chama**. Os únicos usecases de `jornada` são `IniciarJornada` e `ObterJornada`, então `documentosEnviados` sempre respondeu zero. Este usecase é quem passa a alimentá-lo.

`papeis` é `[Papel.CLIENTE]`, e o `clienteId` sai do `ctx`, nunca do corpo — mesmo argumento de `RegistrarInteresse`: aceitar o id no corpo deixaria qualquer cliente autenticado enviar documento no nome de outro.

O `tipo` não vem do cliente: é derivado do `tipoRenda` da jornada por `exigidosNoOnboarding`, e `negociacaoId` é `null`.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/documento/usecases/EnviarDocumentoDoOnboarding.test.ts — os casos que importam
it('o tipo sai da renda escolhida na jornada, não do corpo da requisição', async () => {
	// jornada com TipoRenda.CLT
	const { documentoId } = await enviar()
	expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.CONTRACHEQUE)
})

it('o autônomo manda extrato', async () => {
	// jornada com TipoRenda.AUTONOMO
	const { documentoId } = await enviar()
	expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.EXTRATO_BANCARIO)
})

/** Este é o contador que nunca foi alimentado. Antes desta task, `ObterJornada` devolvia 0 para sempre. */
it('incrementa o contador da jornada', async () => {
	await enviar()
	expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(1)
})

/**
 * Quatro do MESMO tipo, sem negociação. É o que o índice único parcial deixa passar de
 * propósito, e o que a task 4 prova contra o Postgres.
 */
it('aceita os quatro documentos que o onboarding exige', async () => {
	for (let i = 0; i < 4; i++) await enviar()

	expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(4)
	expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(4)
})

it('o cliente não envia no nome de outro — o id sai do ctx', async () => {
	const { documentoId } = await enviar()
	expect((await documentos.findById(documentoId))?.clienteId.value).toBe(CLIENTE)
})

it('sem tipo de renda escolhido, recusa', async () => {
	// jornada em PODE_CONTINUAR
	const erro = await enviar().catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('TIPO_RENDA_NAO_ESCOLHIDO')
})

it('o documento e o contador sobem juntos ou não sobem', async () => {
	// documentos.save quebrado por stub; a jornada não pode ter avançado
	await enviar().catch(() => null)
	expect((await jornadas.findByClienteId(CLIENTE))?.documentosEnviados).toBe(0)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/documento/usecases/EnviarDocumentoDoOnboarding.test.ts`
Expected: FAIL — `Cannot find module`

- [ ] **Step 3: Write minimal implementation**

Tudo em `withTransaction`: carrega a jornada do cliente do `ctx`, deriva o tipo por `exigidosNoOnboarding`, cria o documento com `negociacaoId: null`, `origem: APP`, `anexadoPor: null` e `tentativa` calculada, salva, chama `jornada.registrarDocumentoDeRenda()`, salva a jornada e devolve a `signedUploadUrl`.

`TIPO_RENDA_NAO_ESCOLHIDO` já é um `DomainErrors` da `jornada` e é lançado pela própria entidade — não reimplemente a checagem, deixe subir.

Rota em `handlers/external.ts`: `POST /documentos` com status 201. Em `src/index.ts`, `documentoExterno` entra na lista, **antes** de `documentoInterno` — as duas registram `POST /documentos`, e a externa é a que o middleware `identidadeDeCliente` atende. Confira como `interesse` resolve o mesmo par de rotas homônimas antes de escrever; se lá o caminho externo tiver prefixo, siga o mesmo.

- [ ] **Step 4: Run test to verify it passes**

Run: `bun test src/documento`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/api/src
git commit -m "feat(documento): accept onboarding uploads and finally feed the journey counter"
```

---

### Task 13: `LIBERACAO_DE_ACESSO` — o "Pedir ao admin"

**Files:**
- Create: `packages/api/src/documento/repositories/AcessoDocumentoRepository.ts` + `Mock*` + `Drizzle*`
- Create: `packages/api/src/documento/usecases/PedirLiberacaoDeAcesso.ts` + `.test.ts`
- Modify: `packages/api/src/solicitacao/enums/` (o tipo novo), `usecases/AbrirSolicitacao.ts`, `usecases/AprovarSolicitacao.ts`
- Create: `packages/api/src/solicitacao/usecases/LiberacaoDeAcesso.test.ts`
- Modify: `registry.ts` dos dois módulos

**Interfaces:**
- Produces: `abstract class AcessoDocumentoRepository` com `conceder(concessao, tx?)` e `temConcessaoViva(negociacaoId, usuarioId, agora, tx?): Promise<boolean>` — append-only, sem `revogar`. `PedirLiberacaoDeAcesso` (`{ negociacaoId, motivo }` → `{ solicitacaoId }`), que é `AbrirSolicitacao` com o tipo fixo.
- Consumes: `SolicitacaoRepository`, `NegociacaoRepository`, `alcanca`.

**Prazo da concessão:** 30 dias a partir da aprovação, a mesma constante `DIAS_DE_ACESSO_APOS_ENCERRAMENTO`. Uma janela, um número; se a DW quiser prazo escolhido pelo administrador, vira campo de entrada de `AprovarSolicitacao` e nada mais muda.

**A aresta nova entre módulos, dita antes de aparecer:** `AprovarSolicitacao` passa a depender de `AcessoDocumentoRepository`, ou seja `solicitacao → documento`. Hoje as arestas são `negociacao → interesse` e `solicitacao → negociacao`, todas no sentido do fluxo comercial, e esta é a primeira que sai dele. Sem um agregado de eventos não há como evitá-la: alguém tem que gravar a concessão na mesma transação da decisão, e a decisão mora em `solicitacao`. Ela é aceita **desde que aponte só para o repositório** — se `AprovarSolicitacao` começar a importar entidade, usecase ou objeto de `documento`, o acoplamento saiu do combinado e a inversão (um port `ConcessoesDeAcesso` declarado em `solicitacao` e implementado em `documento`) passa a valer a pena.

**Rota:** `POST /negociacoes/:negociacaoId/liberacao-de-acesso` em `documento/handlers/internal.ts`, com `papeis: [Papel.CORRETOR]` e `erros: { NEGOCIACAO_NAO_ENCONTRADA: 404, NEGOCIACAO_NAO_ENCERRADA: 409, SOLICITACAO_PENDENTE_EXISTE: 409 }`. A aprovação e a recusa continuam nas rotas de `solicitacao` que já existem — quem decide é o administrador, na fila dele, e não há por que ter uma segunda porta para a mesma decisão.

⚠️ **Só nesta task o `temConcessaoViva` do `ContextoDoDocumento` deixa de ser sempre `false`.** Até aqui todos os usecases o passavam fixo — volte em `ListarDocumentosDoCliente`, `ObterDocumento` e `BaixarDocumento` e ligue o repositório de concessões. Sem isso a liberação é gravada e ignorada, que é o modo mais silencioso desta task falhar.

- [ ] **Step 1: Write the failing test**

```ts
// packages/api/src/solicitacao/usecases/LiberacaoDeAcesso.test.ts — os casos que importam
it('pedir liberação de negociação ainda aberta é recusado', async () => {
	const erro = await pedir().catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('NEGOCIACAO_NAO_ENCERRADA')
})

it('pedir liberação com o prazo ainda correndo é recusado — o acesso não expirou', async () => {
	// negociação encerrada há 10 dias
	const erro = await pedir().catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).toBe('NEGOCIACAO_NAO_ENCERRADA')
})

it('aprovar grava a concessão, e o corretor volta a alcançar', async () => {
	// negociação encerrada há 90 dias
	const { solicitacaoId } = await pedir()
	await aprovar(solicitacaoId)

	expect(await acessos.temConcessaoViva(negociacaoId, CORRETOR, new Date())).toBe(true)
})

it('recusar não concede nada', async () => {
	const { solicitacaoId } = await pedir()
	await recusar(solicitacaoId, 'processo já encerrado, não há o que conferir')

	expect(await acessos.temConcessaoViva(negociacaoId, CORRETOR, new Date())).toBe(false)
})

/**
 * O único parcial de `negociacao_id` onde PENDENTE impede duas solicitações abertas na mesma
 * negociação. Troca e cancelamento só existem em negociação aberta; liberação só em
 * encerrada. Os domínios não se cruzam, então a restrição nunca recusa pedido legítimo —
 * quem recusa a troca aqui é a etapa, não o índice.
 */
it('troca e liberação nunca competem pelo índice: a troca é recusada pela etapa', async () => {
	// negociação encerrada há 90 dias, com liberação PENDENTE
	const erro = await abrirTroca().catch((e: unknown) => e as BaseError<string>)
	expect(erro.code).not.toBe('SOLICITACAO_PENDENTE_EXISTE')
})

it('a concessão não pode ser revogada pela porta', () => {
	const metodos = Object.getOwnPropertyNames(AcessoDocumentoRepository.prototype)
	expect(metodos).not.toContain('revogar')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bun test src/solicitacao/usecases/LiberacaoDeAcesso.test.ts`
Expected: FAIL

- [ ] **Step 3: Write minimal implementation**

Em `AbrirSolicitacao`, o ramo do tipo novo: exige `negociacao.encerradaEm !== null` **e** o prazo já vencido — a pergunta é a mesma que `alcanca` responde, então chame `alcanca` e exija `porque === 'PRAZO_EXPIRADO'`. Reescrever a conta dos 30 dias aqui é como as duas divergem. Não toca em `unidadeNovaId`, que continua nulo fora da troca.

Em `AprovarSolicitacao`, o ramo que chama `acessos.conceder({ negociacaoId, concedidoA: solicitacao.solicitanteId, concedidoPor: decisor.id, motivo, expiraEm })` na mesma transação da decisão.

Depois: ligue `temConcessaoViva` nos três usecases de leitura e download, e **rode a suíte inteira do módulo** — os testes da Task 3 que exercitam `porque: 'CONCESSAO'` passam a ter caminho real.

- [ ] **Step 4: Run tests to verify they pass**

Run: `bun test src/documento src/solicitacao`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add packages/api/src
git commit -m "feat(documento): let the admin grant access back through the existing request queue"
```

---

### Task 14: Fechamento — validação e documentação da sprint

**Files:**
- Modify: `docs/sprint-atual.md`
- Modify: `docs/superpowers/specs/2026-09-16-documento-design.md` (só se a implementação decidir algo que a spec não previu)

- [ ] **Step 1: Run the whole suite against Postgres**

Na raiz, com o banco de pé:

```bash
bun run tsc
bun run lint
bun run test
```

Expected: `tsc` limpo nos dois projetos, `lint` com zero diagnóstico, e a contagem de testes **acima de 631** — o número que a `main` tinha em 16/09. Anote o número real.

- [ ] **Step 2: Prove the DI didn't break at runtime**

O `tsc` e o `lint` não pegam a armadilha do `useImportType`. De dentro de `packages/api`:

```bash
bun run dev
```

Expected: `api ouvindo em http://localhost:3333` sem `TypeInfo not known`. Se a 3333 estiver ocupada pelo Daybid, use `PORT=3334 bun run dev`. Derrube depois.

- [ ] **Step 3: Update the sprint doc**

Em `docs/sprint-atual.md`, a linha do Gabriel na tabela vira **concluída** com o link da PR, e uma seção nova de entrega registra: o que foi entregue, os números da validação, e as duas coisas que a implementação decidiu e a spec não previa (se houver). Molde: a seção "Entrega da sprint anterior — 11/09".

- [ ] **Step 4: Commit and open the PR**

```bash
git add docs/sprint-atual.md
git commit -m "docs: record the document aggregate delivery"
git push -u origin feat/documento
gh pr create --title "feat(documento): document aggregate, expiring access and stamped download" --body "..."
```

O corpo da PR termina com `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. **Nenhum commit leva `Co-Authored-By`** — há hook que bloqueia.

- [ ] **Step 5: Move the ClickUp task**

A task [86e34a8v1](https://app.clickup.com/t/86e34a8v1) vai de `Sprint Atual` para `Concluídos` pelo `clickup_move_task` do MCP `clickup-piaf`. Mover entre Lists **não passa pela API v2** — `PUT /task/{id}` com `list_id` devolve 200 e não move nada, e `POST /list/{id}/task/{task_id}` devolve `403 TIML_001` porque o plano não tem *Tasks in Multiple Lists*. Se a cota diária do MCP estiver estourada, deixe anotado e faça depois; a movimentação de board é do Gabriel.

---

## Notas de autorrevisão

Três coisas que este plano deixa em aberto de propósito, e que quem executar vai encontrar:

1. **Os três últimos `TipoDocumento`** (`CARTEIRA_TRABALHO`, `IMPOSTO_RENDA`, `FGTS`) são suposição, marcada no código e na spec. Confirmar com a DW muda uma lista e nenhuma migration.
2. **O CPF do usuário no carimbo** (Task 11, Step 5) depende de a coluna existir em `usuario`. Se não existir, a task para ali e reporta — não inventa valor.
3. **`temConcessaoViva` fica fixo em `false`** das tasks 9 a 12 e só ganha caminho real na 13. Está dito nas duas pontas porque é o modo mais silencioso de esta entrega sair pela metade.
