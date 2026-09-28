# Documentos em duas levas — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a checklist de documentos passa a depender da leva e do tipo de renda do cliente, a
sinalização "documentação anexada" cobra a primeira leva completa, e a renda declarada passa a ser
dado do `Cliente`.

**Architecture:** `RendaDeclarada` (objeto de valor) entra no agregado `Cliente`, com duas colunas
novas; a `jornada` perde `tipo_renda`. A regra das levas é uma função pura em
`documento/objects/Exigencias.ts`, chamada pela sinalização (`conducao`), pela B09
(`ListarDocumentosDoCliente`) e, depois, pela 03. Um usecase novo, `DeclararRenda`, deixa o corretor
preencher a renda depois do cadastro.

**Tech Stack:** Bun, Hono, Drizzle (Postgres 16 / Supabase local na 5437), Zod, tsyringe-neo, Next
16 (site), Playwright/Storybook para a régua de fidelidade.

**Spec:** `docs/superpowers/specs/2026-09-28-documentos-em-duas-levas-design.md`

## Global Constraints

- Testes sempre de dentro de `packages/api` com `bun test`. **Nunca `bun run test` da raiz** (o `.env` da raiz aponta para o Supabase remoto).
- Migration local: `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts`, de dentro de `packages/api`.
- Todo import de token de DI em usecase novo leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.
- `biome check --write` só nos caminhos tocados. Lint válido: `bun run lint` da raiz.
- Commits em inglês, sem `Co-Authored-By`.
- `TipoRenda` = `FORMAL | INFORMAL | FORMAL_E_INFORMAL`. Valor em centavos, inteiro positivo, opcional.
- Tabela das levas (spec): 1ª = `RG_CPF`×1, `COMPROVANTE_RESIDENCIA`×1, `CONTRACHEQUE`×2 se formal; 2ª = `FGTS`×1, `CERTIDAO_NASCIMENTO`×1, `CERTIDAO_ESTADO_CIVIL`×1, `EXTRATO_BANCARIO`×1 se informal.
- `CARTEIRA_TRABALHO`, `IMPOSTO_RENDA`, `COMPROVANTE_RENDA`: fora da regra (aparecem em "outros", não contam).

## Review Focus

- Formal com um contracheque **aprovado** e outro **devolvido**: falta 1, não 0 (devolvido não ocupa vaga).
- Dois contracheques, um da negociação e um do onboarding: contam os dois.
- Corretor troca a renda de `FORMAL` para `INFORMAL` depois de anexar contracheques: a 1ª leva deixa de pedir contracheque, e os dois anexados passam a "outros" na B09 sem sumir.
- Cliente sem renda na B09: a primeira leva mostra só identidade e residência, e `renda` vem `null` — a tela não pode quebrar.
- Migration com jornada de valor inesperado em `tipo_renda` (texto livre, a coluna é `varchar`): não falha, deixa o cliente sem renda.

Cada linha acima tem teste na task que é dona do código (marcado com **[RF]**).

---

### Task 1: `TipoRenda` e `RendaDeclarada` no `Cliente`

**Files:**
- Create: `packages/api/src/cliente/enums/TipoRenda.ts`, `packages/api/src/cliente/enums/index.ts`
- Create: `packages/api/src/cliente/objects/RendaDeclarada.ts`, `RendaDeclarada.test.ts`
- Modify: `packages/api/src/cliente/objects/index.ts`, `src/cliente/entities/Cliente.ts`, `Cliente.test.ts`, `src/cliente/errors/index.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/cliente.ts`, `src/cliente/repositories/DrizzleClienteRepository.ts`, `MockClienteRepository.ts`, `ClienteRepository.test.ts`
- Create: migration `0040_renda_do_cliente.sql` (gerada e editada)
- Modify: `tsconfig.json` paths se `@cliente/enums` não resolver (conferir o alias `@cliente/*`)

**Interfaces:**
- Produces: `enum TipoRenda { FORMAL, INFORMAL, FORMAL_E_INFORMAL }` em `@cliente/enums`;
  `class RendaDeclarada { static criar({ tipo, valorMensalCentavos }): RendaDeclarada; readonly tipo; readonly valorMensalCentavos: number | null; props() }`;
  `Cliente.renda: RendaDeclarada | null`; `Cliente.declararRenda(renda: RendaDeclarada): { de: RendaProps | null; para: RendaProps }`;
  `ClienteProps.renda?: { tipo: TipoRenda; valorMensalCentavos: number | null } | null`.

- [ ] **Step 1: teste do objeto de valor**

```ts
// src/cliente/objects/RendaDeclarada.test.ts
import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { RendaDeclarada } from './RendaDeclarada'

describe('RendaDeclarada', () => {
	it('aceita tipo sem valor', () => {
		expect(RendaDeclarada.criar({ tipo: TipoRenda.INFORMAL }).props()).toEqual({
			tipo: TipoRenda.INFORMAL,
			valorMensalCentavos: null,
		})
	})
	it('aceita valor inteiro positivo', () => {
		expect(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 }).valorMensalCentavos).toBe(250000)
	})
	for (const valor of [0, -1, 10.5]) {
		it(`recusa valor ${valor}`, () => {
			expect(() => RendaDeclarada.criar({ tipo: TipoRenda.FORMAL, valorMensalCentavos: valor })).toThrow('RENDA_INVALIDA')
		})
	}
	it('recusa tipo desconhecido', () => {
		expect(() => RendaDeclarada.criar({ tipo: 'CLT' as TipoRenda })).toThrow('RENDA_INVALIDA')
	})
})
```

- [ ] **Step 2:** `bun test src/cliente/objects/RendaDeclarada.test.ts` → FAIL (módulo não existe).

- [ ] **Step 3: implementação**

```ts
// src/cliente/enums/TipoRenda.ts
/** Como a DW fala (ata de 22/09): formal (contracheque), informal, ou as duas. */
export enum TipoRenda {
	FORMAL = 'FORMAL',
	INFORMAL = 'INFORMAL',
	FORMAL_E_INFORMAL = 'FORMAL_E_INFORMAL',
}
// src/cliente/enums/index.ts
export * from './TipoRenda'
```

```ts
// src/cliente/objects/RendaDeclarada.ts
import { TipoRenda } from '@cliente/enums'
import type { DomainErrors } from '@cliente/errors'
import { BaseError } from '@shared/types/BaseError'

export interface RendaProps {
	tipo: TipoRenda
	valorMensalCentavos: number | null
}

/**
 * O que o cliente declara de renda. O valor não é conferido contra o contracheque: quem confere é o
 * correspondente, na simulação (spec 2026-09-28, decisão 7).
 */
export class RendaDeclarada {
	private constructor(
		readonly tipo: TipoRenda,
		readonly valorMensalCentavos: number | null,
	) {}

	static criar({ tipo, valorMensalCentavos = null }: { tipo: TipoRenda; valorMensalCentavos?: number | null }): RendaDeclarada {
		if (!Object.values(TipoRenda).includes(tipo)) throw new BaseError<DomainErrors>('RENDA_INVALIDA', { tipo })
		if (valorMensalCentavos !== null && !(Number.isInteger(valorMensalCentavos) && valorMensalCentavos > 0)) {
			throw new BaseError<DomainErrors>('RENDA_INVALIDA', { valorMensalCentavos })
		}
		return new RendaDeclarada(tipo, valorMensalCentavos)
	}

	props(): RendaProps {
		return { tipo: this.tipo, valorMensalCentavos: this.valorMensalCentavos }
	}
}
```

Em `src/cliente/errors/index.ts`: `export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR' | 'RENDA_INVALIDA'`.
Exportar `RendaDeclarada` e `RendaProps` em `src/cliente/objects/index.ts`.

- [ ] **Step 4:** teste passa.

- [ ] **Step 5: teste do `Cliente`** (acrescentar a `Cliente.test.ts`)

```ts
describe('renda declarada', () => {
	it('nasce sem renda', () => {
		expect(Cliente.create({ cpf: CPF_VALIDO }).renda).toBeNull()
	})
	it('declara e devolve de/para', () => {
		const c = Cliente.create({ cpf: CPF_VALIDO })
		const primeira = c.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL }))
		expect(primeira).toEqual({ de: null, para: { tipo: TipoRenda.FORMAL, valorMensalCentavos: null } })
		const segunda = c.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.INFORMAL, valorMensalCentavos: 180000 }))
		expect(segunda.de).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: null })
		expect(c.renda?.props()).toEqual({ tipo: TipoRenda.INFORMAL, valorMensalCentavos: 180000 })
	})
	it('restaura com e sem renda', () => {
		const base = Cliente.create({ cpf: CPF_VALIDO }).props()
		expect(Cliente.restore({ ...base, renda: null }).renda).toBeNull()
		expect(Cliente.restore({ ...base, renda: { tipo: TipoRenda.FORMAL_E_INFORMAL, valorMensalCentavos: 1 } }).renda?.tipo).toBe(TipoRenda.FORMAL_E_INFORMAL)
	})
})
```

(`CPF_VALIDO`: usar a constante que o arquivo já usa.)

- [ ] **Step 6:** FAIL; implementar no `Cliente`: campo privado `rendaAtual: RendaDeclarada | null` (último parâmetro do construtor, `null` no `create`), `restore` com `props.renda ? RendaDeclarada.criar(props.renda) : null`, `props()` com `renda: this.rendaAtual?.props() ?? null`, getter `renda`, e

```ts
/** Trocar a renda é permitido: o cliente pode ter declarado errado, ou mudado de emprego. */
declararRenda(renda: RendaDeclarada): { de: RendaProps | null; para: RendaProps } {
	const de = this.rendaAtual?.props() ?? null
	this.rendaAtual = renda
	return { de, para: renda.props() }
}
```

- [ ] **Step 7: schema e migration**

Em `schema/cliente.ts`:

```ts
export const tipoRenda = pgEnum('tipo_renda', ['FORMAL', 'INFORMAL', 'FORMAL_E_INFORMAL'])
// dentro da tabela:
/** A renda declarada (spec 2026-09-28). Nula até o corretor ou o app informar. */
rendaTipo: tipoRenda('renda_tipo'),
rendaValorCentavos: integer('renda_valor_centavos'),
// no array de extras:
check('cliente_renda_check', sql`${table.rendaValorCentavos} is null or (${table.rendaTipo} is not null and ${table.rendaValorCentavos} > 0)`),
```

Rodar `bun x drizzle-kit generate --config=drizzle.config.ts --name renda_do_cliente` (de dentro de
`packages/api`). Abrir o SQL gerado e **acrescentar no fim**, antes de qualquer drop, a cópia da jornada:

```sql
-- A renda sai da jornada e vira dado do cliente (spec 2026-09-28-documentos-em-duas-levas).
-- Valor desconhecido na coluna antiga (varchar) não é copiado: o cliente fica sem renda.
UPDATE "cliente" c SET "renda_tipo" = CASE j."tipo_renda" WHEN 'CLT' THEN 'FORMAL'::"tipo_renda" WHEN 'AUTONOMO' THEN 'INFORMAL'::"tipo_renda" END
FROM "jornada" j WHERE j."cliente_id" = c."id" AND c."renda_tipo" IS NULL AND j."tipo_renda" IN ('CLT', 'AUTONOMO');
```

(O drop da coluna da jornada é da Task 2, numa migration própria.)

- [ ] **Step 8: repositórios.** `toEntity` do Drizzle lê `renda: row.rendaTipo ? { tipo: row.rendaTipo as TipoRenda, valorMensalCentavos: row.rendaValorCentavos } : null`; `save` e `insertOrFind` gravam `rendaTipo: entity.renda?.tipo ?? null` e `rendaValorCentavos: entity.renda?.valorMensalCentavos ?? null` (no `save`, também no `set` do conflito). O Mock guarda `props()` e restaura, então só confere que `renda` passa.

- [ ] **Step 9: teste do repositório** (`ClienteRepository.test.ts`, no bloco que já roda contra Drizzle):

```ts
it('grava e lê a renda declarada', async () => {
	const c = Cliente.create({ cpf: CPF_VALIDO })
	c.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 320000 }))
	await repo.insertOrFind(c)
	expect((await repo.findById(c.id.value))?.renda?.props()).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 320000 })
})
```

- [ ] **Step 10:** migrar o local (comando das Global Constraints) e rodar `bun test src/cliente`. PASS.

- [ ] **Step 11: commit**

```bash
git add packages/api/src/cliente packages/api/src/shared/db/drizzle
git commit -m "feat(cliente): declared income lives on the client"
```

---

### Task 2: a `Jornada` deixa de guardar a renda

**Files:**
- Modify: `src/jornada/entities/Jornada.ts`, `Jornada.test.ts`, `src/jornada/enums/index.ts` (remove `TipoRenda`), apagar `src/jornada/enums/TipoRenda.ts`
- Modify: `src/jornada/repositories/DrizzleJornadaRepository.ts`, `MockJornadaRepository.ts`, `JornadaRepository.test.ts`
- Modify: `src/jornada/usecases/ObterJornada.ts`, `ObterJornada.test.ts`
- Modify: `src/documento/enums/TipoDocumento.ts` (`exigidosNoOnboarding`), `src/documento/usecases/EnviarDocumentoDoOnboarding.ts` e seus três testes, `ConfirmarDocumentoDoOnboarding.test.ts`
- Modify: `src/titular/repositories/DrizzleLeiturasDaCopia.ts`, `src/titular/objects/PdfLibMontadorDaCopia.ts`, `PdfLibMontadorDaCopia.test.ts`
- Modify: `schema/jornada.ts`; Create: migration `0041_renda_sai_da_jornada.sql`

**Interfaces:**
- Consumes: `TipoRenda`, `Cliente.renda`, `Cliente.declararRenda` (Task 1).
- Produces: `Jornada.rendaInformada(): void`; `Jornada.telaAtual(renda: TipoRenda | null): TelaId`; `JornadaProps` sem `tipoRenda`; `exigidosNoOnboarding(renda: TipoRenda): readonly TipoDocumento[]`.

- [ ] **Step 1: testes da `Jornada` primeiro.** Em `Jornada.test.ts`: trocar todo `j.escolherTipoRenda(TipoRenda.X)` por `j.rendaInformada()`; `telaAtual()` por `telaAtual(TipoRenda.FORMAL)` onde o tipo importava; apagar os casos `tipoRenda` do `restore` (`'PIX'`, "exige tipo de renda", "não admite") e o `expect(...tipoRenda)`. Acrescentar:

```ts
it('INFORMAL em tela de documento vai para a lista de extratos', () => {
	const j = ateIdentidadeConfirmada()
	j.rendaInformada()
	expect(j.telaAtual(TipoRenda.INFORMAL)).toBe(TelaId.DOCUMENTOS_AUTONOMO)
	expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
	expect(j.telaAtual(TipoRenda.FORMAL_E_INFORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
})
it('restore aceita jornada em documentos sem campo de renda', () => {
	expect(Jornada.restore({ id: ID, clienteId: CLIENTE, estado: EstadoJornada.DOCUMENTOS_PENDENTES, documentosEnviados: 2 }).estado)
		.toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
})
```

(`ID`, `CLIENTE`, `ateIdentidadeConfirmada`: os helpers que o arquivo já tem.) `TipoRenda` passa a vir de `@cliente/enums`.

- [ ] **Step 2:** `bun test src/jornada/entities` → FAIL.

- [ ] **Step 3: `Jornada.ts`.** Tirar `rendaEscolhida` do construtor e de `JornadaProps`; apagar `ESTADOS_COM_RENDA` e as três checagens de renda do `restore`; apagar o getter `tipoRenda`;

```ts
/** Só o passo. A renda é do cliente (`Cliente.declararRenda`), gravada na mesma transação por quem chama. */
rendaInformada(): void {
	this.transicionar(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
}

/** A renda vem do cliente: informal (só informal) faz a lista de extratos. */
telaAtual(renda: TipoRenda | null): TelaId {
	if (TELAS_DE_DOCUMENTO.includes(this.estadoAtual) && renda === TipoRenda.INFORMAL) return TelaId.DOCUMENTOS_AUTONOMO
	return TELAS[this.estadoAtual]
}
```

Em `validarEnvioDeDocumentoDeRenda()`, apagar o `if (this.rendaEscolhida === null)`: a checagem vai para o usecase (Step 6).

- [ ] **Step 4: repositórios da jornada** sem `tipoRenda` (toEntity, save). Em `schema/jornada.ts`, apagar a coluna. `bun x drizzle-kit generate --config=drizzle.config.ts --name renda_sai_da_jornada` e conferir que o SQL é só `ALTER TABLE "jornada" DROP COLUMN "tipo_renda";`, com um comentário no topo: `-- A cópia para cliente.renda_tipo foi feita na 0040.`

- [ ] **Step 5: `ObterJornada`** injeta `ClienteRepository` (com o `biome-ignore`), lê o cliente da jornada e devolve `tipoRenda: cliente?.renda?.tipo ?? null` e `tela: jornada.telaAtual(cliente?.renda?.tipo ?? null)`. `z.enum(TipoRenda)` com o enum novo. No teste, trocar `jornada.escolherTipoRenda(TipoRenda.AUTONOMO)` por `rendaInformada()` mais `cliente.declararRenda(RendaDeclarada.criar({ tipo: TipoRenda.INFORMAL }))` salvo no repositório de cliente, e esperar `TipoRenda.INFORMAL`.

- [ ] **Step 6: onboarding.** `exigidosNoOnboarding(renda: TipoRenda)`:

```ts
/** Mesmo comportamento de antes da spec 2026-09-28: a regra nova do onboarding vai com a task do app. */
export function exigidosNoOnboarding(renda: TipoRenda): readonly TipoDocumento[] {
	return renda === TipoRenda.INFORMAL ? [TipoDocumento.EXTRATO_BANCARIO] : [TipoDocumento.CONTRACHEQUE]
}
```

Em `EnviarDocumentoDoOnboarding`, injetar `ClienteRepository`; antes de `validarEnvioDeDocumentoDeRenda()`:

```ts
const renda = (await this.clientes.findById(jornada.clienteId.value, tx))?.renda?.tipo
if (!renda) throw new BaseError<JornadaDomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
const tipo = exigidosNoOnboarding(renda)[0] as TipoDocumento
```

Nos testes: `semear(tipoRenda)` passa a gravar a renda no cliente (`FORMAL` no lugar de `CLT`, `INFORMAL` no lugar de `AUTONOMO`) e chamar `rendaInformada()`; o caso `semear(null)` segue esperando `TIPO_RENDA_NAO_ESCOLHIDO`.

- [ ] **Step 7: cópia do titular.** Em `DrizzleLeiturasDaCopia.ts:61`, a consulta vira
  `select j.estado, c.renda_tipo as tipo_renda, j.documentos_enviados, j.created_at from jornada j join cliente c on c.id = j.cliente_id where …` (manter o `where` de hoje, prefixando com `j.`). Em `PdfLibMontadorDaCopia.ts`, o `porExtenso` passa a conhecer `FORMAL`, `INFORMAL`, `FORMAL_E_INFORMAL` ("Formal", "Informal", "Formal e informal"); o teste troca `'CLT'` por `'FORMAL'`.

- [ ] **Step 8: teste da migration (0040 + 0041)** em `src/cliente/repositories/rendaDaJornada.migracao.test.ts`, no molde do `equipe/migracaoDono.test.ts` (que aplica o SQL da migration contra linhas semeadas):

```ts
it('CLT vira FORMAL, AUTONOMO vira INFORMAL, lixo e nulo ficam sem renda, e a coluna sai', async () => {
	// semear 4 clientes com jornada: tipo_renda 'CLT', 'AUTONOMO', 'PIX' e null — com a coluna recriada
	// no próprio teste antes de aplicar o UPDATE da 0040, como o molde faz
	// aplicar o UPDATE da 0040 e o DROP da 0041
	expect(tipos).toEqual(['FORMAL', 'INFORMAL', null, null]) // [RF] valor inesperado não falha
	expect(await colunaExiste('jornada', 'tipo_renda')).toBe(false)
})
```

Ler `equipe/migracaoDono.test.ts` antes e seguir o mesmo jeito de carregar e aplicar o SQL.

- [ ] **Step 9:** migrar o local e rodar `bun test src/jornada src/documento src/titular src/cliente`. PASS. `bun x tsc --noEmit -p packages/api` limpo.

- [ ] **Step 10: commit** — `refactor(jornada): the journey no longer stores income; it reads the client's`

---

### Task 3: a regra das levas

**Files:**
- Create: `src/documento/objects/Exigencias.ts`, `Exigencias.test.ts`; Modify: `src/documento/objects/index.ts`

**Interfaces:**
- Consumes: `TipoRenda` (Task 1).
- Produces: `type Leva = 'PRIMEIRA' | 'SEGUNDA'`; `interface Exigencia { tipo: TipoDocumento; quantidade: number }`;
  `exigencias(leva: Leva, renda: TipoRenda | null): Exigencia[]`;
  `oQueFalta(exigidas: readonly Exigencia[], documentos: readonly Documento[], negociacaoId: string): { tipo: TipoDocumento; faltam: number }[]`;
  `levaDo(tipo: TipoDocumento): Leva | null`;
  `segundaLevaCompleta(renda: TipoRenda | null, documentos: readonly Documento[], negociacaoId: string): boolean`.

- [ ] **Step 1: testes** (`Exigencias.test.ts`; o helper `documento(tipo, negociacaoId, situacao)` é o mesmo de `DocumentacaoAnexada.test.ts` — copiar):

```ts
const T = TipoDocumento
describe('exigencias', () => {
	const casos: [Leva, TipoRenda | null, Exigencia[]][] = [
		['PRIMEIRA', null, [{ tipo: T.RG_CPF, quantidade: 1 }, { tipo: T.COMPROVANTE_RESIDENCIA, quantidade: 1 }]],
		['PRIMEIRA', TipoRenda.FORMAL, [{ tipo: T.RG_CPF, quantidade: 1 }, { tipo: T.COMPROVANTE_RESIDENCIA, quantidade: 1 }, { tipo: T.CONTRACHEQUE, quantidade: 2 }]],
		['PRIMEIRA', TipoRenda.INFORMAL, [{ tipo: T.RG_CPF, quantidade: 1 }, { tipo: T.COMPROVANTE_RESIDENCIA, quantidade: 1 }]],
		['PRIMEIRA', TipoRenda.FORMAL_E_INFORMAL, [{ tipo: T.RG_CPF, quantidade: 1 }, { tipo: T.COMPROVANTE_RESIDENCIA, quantidade: 1 }, { tipo: T.CONTRACHEQUE, quantidade: 2 }]],
		['SEGUNDA', null, [{ tipo: T.FGTS, quantidade: 1 }, { tipo: T.CERTIDAO_NASCIMENTO, quantidade: 1 }, { tipo: T.CERTIDAO_ESTADO_CIVIL, quantidade: 1 }]],
		['SEGUNDA', TipoRenda.FORMAL, [{ tipo: T.FGTS, quantidade: 1 }, { tipo: T.CERTIDAO_NASCIMENTO, quantidade: 1 }, { tipo: T.CERTIDAO_ESTADO_CIVIL, quantidade: 1 }]],
		['SEGUNDA', TipoRenda.INFORMAL, [{ tipo: T.FGTS, quantidade: 1 }, { tipo: T.CERTIDAO_NASCIMENTO, quantidade: 1 }, { tipo: T.CERTIDAO_ESTADO_CIVIL, quantidade: 1 }, { tipo: T.EXTRATO_BANCARIO, quantidade: 1 }]],
		['SEGUNDA', TipoRenda.FORMAL_E_INFORMAL, [{ tipo: T.FGTS, quantidade: 1 }, { tipo: T.CERTIDAO_NASCIMENTO, quantidade: 1 }, { tipo: T.CERTIDAO_ESTADO_CIVIL, quantidade: 1 }, { tipo: T.EXTRATO_BANCARIO, quantidade: 1 }]],
	]
	for (const [leva, renda, esperado] of casos) it(`${leva} · ${renda}`, () => expect(exigencias(leva, renda)).toEqual(esperado))
})

describe('oQueFalta', () => {
	const formal = exigencias('PRIMEIRA', TipoRenda.FORMAL)
	const base = [documento(T.RG_CPF, NEG), documento(T.COMPROVANTE_RESIDENCIA, NEG)]
	it('um de dois contracheques: falta 1', () => {
		expect(oQueFalta(formal, [...base, documento(T.CONTRACHEQUE, NEG)], NEG)).toEqual([{ tipo: T.CONTRACHEQUE, faltam: 1 }])
	})
	it('[RF] aprovado mais devolvido: falta 1', () => {
		expect(oQueFalta(formal, [...base, documento(T.CONTRACHEQUE, NEG, 'APROVADO'), documento(T.CONTRACHEQUE, NEG, 'DEVOLVIDO')], NEG))
			.toEqual([{ tipo: T.CONTRACHEQUE, faltam: 1 }])
	})
	it('[RF] um da negociação e um do onboarding: completo', () => {
		expect(oQueFalta(formal, [...base, documento(T.CONTRACHEQUE, NEG), documento(T.CONTRACHEQUE, null)], NEG)).toEqual([])
	})
	it('de outra negociação não conta', () => {
		expect(oQueFalta(formal, [...base, documento(T.CONTRACHEQUE, OUTRA), documento(T.CONTRACHEQUE, OUTRA)], NEG))
			.toEqual([{ tipo: T.CONTRACHEQUE, faltam: 2 }])
	})
	it('ENVIANDO não conta', () => {
		expect(oQueFalta(exigencias('PRIMEIRA', null), [documento(T.RG_CPF, NEG, 'ENVIANDO')], NEG))
			.toEqual([{ tipo: T.RG_CPF, faltam: 1 }, { tipo: T.COMPROVANTE_RESIDENCIA, faltam: 1 }])
	})
})

describe('levaDo', () => {
	it('cada tipo da regra tem uma leva, e os de fora não têm', () => {
		expect(levaDo(T.CONTRACHEQUE)).toBe('PRIMEIRA')
		expect(levaDo(T.EXTRATO_BANCARIO)).toBe('SEGUNDA')
		expect([T.CARTEIRA_TRABALHO, T.IMPOSTO_RENDA, T.COMPROVANTE_RENDA].map(levaDo)).toEqual([null, null, null])
	})
})

describe('segundaLevaCompleta', () => {
	it('informal sem extrato: incompleta; com extrato: completa', () => {
		const tres = [documento(T.FGTS, NEG), documento(T.CERTIDAO_NASCIMENTO, NEG), documento(T.CERTIDAO_ESTADO_CIVIL, NEG)]
		expect(segundaLevaCompleta(TipoRenda.INFORMAL, tres, NEG)).toBe(false)
		expect(segundaLevaCompleta(TipoRenda.INFORMAL, [...tres, documento(T.EXTRATO_BANCARIO, NEG)], NEG)).toBe(true)
	})
})
```

- [ ] **Step 2:** FAIL.

- [ ] **Step 3: implementação**

```ts
// src/documento/objects/Exigencias.ts
import { TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'

export type Leva = 'PRIMEIRA' | 'SEGUNDA'
export interface Exigencia { tipo: TipoDocumento; quantidade: number }

const FORMAL: ReadonlySet<TipoRenda> = new Set([TipoRenda.FORMAL, TipoRenda.FORMAL_E_INFORMAL])
const INFORMAL: ReadonlySet<TipoRenda> = new Set([TipoRenda.INFORMAL, TipoRenda.FORMAL_E_INFORMAL])

/**
 * O que cada leva pede (ata de 22/09, entrevista de 23/09). A primeira vem antes da simulação; a
 * segunda, depois, junto com os formulários. As duas certidões são pedidas sempre.
 */
export function exigencias(leva: Leva, renda: TipoRenda | null): Exigencia[] {
	if (leva === 'PRIMEIRA') {
		return [
			{ tipo: TipoDocumento.RG_CPF, quantidade: 1 },
			{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, quantidade: 1 },
			...(renda && FORMAL.has(renda) ? [{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }] : []),
		]
	}
	return [
		{ tipo: TipoDocumento.FGTS, quantidade: 1 },
		{ tipo: TipoDocumento.CERTIDAO_NASCIMENTO, quantidade: 1 },
		{ tipo: TipoDocumento.CERTIDAO_ESTADO_CIVIL, quantidade: 1 },
		...(renda && INFORMAL.has(renda) ? [{ tipo: TipoDocumento.EXTRATO_BANCARIO, quantidade: 1 }] : []),
	]
}

const LEVA: Partial<Record<TipoDocumento, Leva>> = {
	[TipoDocumento.RG_CPF]: 'PRIMEIRA',
	[TipoDocumento.COMPROVANTE_RESIDENCIA]: 'PRIMEIRA',
	[TipoDocumento.CONTRACHEQUE]: 'PRIMEIRA',
	[TipoDocumento.FGTS]: 'SEGUNDA',
	[TipoDocumento.CERTIDAO_NASCIMENTO]: 'SEGUNDA',
	[TipoDocumento.CERTIDAO_ESTADO_CIVIL]: 'SEGUNDA',
	[TipoDocumento.EXTRATO_BANCARIO]: 'SEGUNDA',
}

/** `null`: tipo fora da regra (carteira de trabalho, IR e comprovante de renda genérico). Aparece, não conta. */
export function levaDo(tipo: TipoDocumento): Leva | null {
	return LEVA[tipo] ?? null
}

/**
 * "Chegou" é o arquivo que ninguém recusou: `AGUARDANDO_REVISAO` ou `APROVADO`. Contam os da própria
 * negociação e os do onboarding (`negociacaoId` nulo); de negociação anterior, não.
 */
const CHEGOU: ReadonlySet<SituacaoDocumento> = new Set([SituacaoDocumento.AGUARDANDO_REVISAO, SituacaoDocumento.APROVADO])

export function oQueFalta(exigidas: readonly Exigencia[], documentos: readonly Documento[], negociacaoId: string) {
	const chegados = new Map<TipoDocumento, number>()
	for (const d of documentos) {
		if (!CHEGOU.has(d.situacao)) continue
		if (d.negociacaoId !== null && d.negociacaoId.value !== negociacaoId) continue
		chegados.set(d.tipo, (chegados.get(d.tipo) ?? 0) + 1)
	}
	return exigidas
		.map(e => ({ tipo: e.tipo, faltam: Math.max(e.quantidade - (chegados.get(e.tipo) ?? 0), 0) }))
		.filter(f => f.faltam > 0)
}

/** Para a 03: o envio ao banco só sai com a segunda leva completa. */
export function segundaLevaCompleta(renda: TipoRenda | null, documentos: readonly Documento[], negociacaoId: string): boolean {
	return oQueFalta(exigencias('SEGUNDA', renda), documentos, negociacaoId).length === 0
}
```

- [ ] **Step 4:** PASS. **Step 5: commit** — `feat(documento): the document rule by batch and income type`

---

### Task 4: a sinalização cobra a primeira leva

**Files:**
- Modify: `src/conducao/usecases/SinalizarDocumentacaoAnexada.ts`, `.test.ts`, `.corrida.test.ts`, `src/conducao/errors/index.ts`, `src/conducao/handlers/internal.ts`
- Delete: `src/documento/objects/DocumentacaoAnexada.ts` e `.test.ts`; remover `EXIGIDOS_NA_SINALIZACAO` de `TipoDocumento.ts` e o export em `objects/index.ts`

**Interfaces:**
- Consumes: `exigencias`, `oQueFalta` (Task 3); `ClienteRepository.findById`, `Cliente.renda` (Task 1).
- Produces: erro `RENDA_NAO_DECLARADA` (409); `DOCUMENTACAO_INCOMPLETA.details.faltam: { tipo, faltam }[]`.

- [ ] **Step 1: testes.** No `montar()` do teste, criar `const clientes = new MockClienteRepository()`, salvar o cliente `CONDUCAO.CLIENTE` com renda `FORMAL` por padrão (opção `renda?: TipoRenda | null` em `montar`), passar `clientes` ao construtor, e `anexarLevaCompleta` passa a anexar também dois `CONTRACHEQUE`. Casos novos:

```ts
it('cliente sem renda é recusado antes de contar documento', async () => {
	const c = await montar({ renda: null })
	await c.anexarLevaCompleta()
	expect(((await erroDe(c.sinalizar())) as BaseError).code).toBe('RENDA_NAO_DECLARADA')
	expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
})
it('formal com um contracheque: falta 1', async () => {
	const c = await montar()
	await c.anexar(TipoDocumento.RG_CPF)
	await c.anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)
	await c.anexar(TipoDocumento.CONTRACHEQUE)
	const erro = (await erroDe(c.sinalizar())) as BaseError
	expect(erro.code).toBe('DOCUMENTACAO_INCOMPLETA')
	expect(erro.details).toEqual({ faltam: [{ tipo: TipoDocumento.CONTRACHEQUE, faltam: 1 }] })
})
it('informal passa sem contracheque', async () => {
	const c = await montar({ renda: TipoRenda.INFORMAL })
	await c.anexar(TipoDocumento.RG_CPF)
	await c.anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)
	expect((await c.sinalizar()).correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
})
```

O caso existente "leva incompleta é recusada" passa a esperar `{ faltam: [{ tipo: COMPROVANTE_RESIDENCIA, faltam: 1 }, { tipo: CONTRACHEQUE, faltam: 2 }] }`. No `.corrida.test.ts`, semear o cliente com renda no Postgres e anexar os dois contracheques.

- [ ] **Step 2:** FAIL.

- [ ] **Step 3: implementação.** Injetar `private readonly clientes: ClienteRepository` (com `biome-ignore`, último parâmetro). Trocar o bloco `documentacaoQueFalta` por:

```ts
const renda = (await this.clientes.findById(negociacao.clienteId.value, transaction))?.renda?.tipo ?? null
if (renda === null) throw new BaseError<ApplicationErrors>('RENDA_NAO_DECLARADA')
const faltam = oQueFalta(
	exigencias('PRIMEIRA', renda),
	await this.documentos.findDoCliente(negociacao.clienteId.value, transaction),
	negociacao.id.value,
)
if (faltam.length > 0) throw new BaseError<ApplicationErrors>('DOCUMENTACAO_INCOMPLETA', { faltam })
```

Em `conducao/errors`: acrescentar `| 'RENDA_NAO_DECLARADA'` com comentário ("o cliente sem renda declarada: a primeira leva depende dela"), e atualizar o comentário de `DOCUMENTACAO_INCOMPLETA` para citar `exigencias('PRIMEIRA', renda)`. Em `handlers/internal.ts`, `RENDA_NAO_DECLARADA: 409` na rota `/negociacoes/:id/documentacao-anexada`. Apagar `DocumentacaoAnexada.ts`, o teste e `EXIGIDOS_NA_SINALIZACAO`.

- [ ] **Step 4:** `bun test src/conducao src/documento` PASS; `tsc` limpo.

- [ ] **Step 5: commit** — `feat(conducao): the signal requires income and the complete first batch`

---

### Task 5: a B09 por leva

**Files:**
- Modify: `src/documento/usecases/ListarDocumentosDoCliente.ts` e seu teste
- Modify: `src/documento/enums/TipoDocumento.ts` (apagar `EXIGIDOS_NO_PROCESSO`), `TipoDocumento.test.ts`
- Modify: `src/documento/objects/Checklist.ts` (`montarChecklist` passa a aceitar `Exigencia[]` e repetir o item pela quantidade)

**Interfaces:**
- Consumes: `exigencias`, `levaDo` (Task 3), `Cliente.renda`.
- Produces: saída `{ cliente, levas: { leva, itens, aprovados, exigidos }[], outros: Item[], renda: RendaProps | null, limiteDeArquivoMb, negociacaoAtivaId, telefone }`.

- [ ] **Step 1: teste de `montarChecklist`**: com `[{ tipo: CONTRACHEQUE, quantidade: 2 }]` e um contracheque vivo, devolve dois itens, o primeiro com o documento e o segundo com `documento: null`; com três vivos, devolve dois itens da regra e o terceiro vai para "fora" (o array de sobras que a função já devolve para tipos não exigidos).

- [ ] **Step 2: teste do usecase** (no arquivo existente, que roda contra o Postgres):

```ts
it('formal: primeira leva com 4 exigidos, segunda com 3, e o contador bate com os itens', async () => {
	// cliente FORMAL com RG aprovado, um contracheque em revisão e uma carteira de trabalho
	const saida = await listar()
	const [primeira, segunda] = saida.levas
	expect(primeira.leva).toBe('PRIMEIRA')
	expect(primeira.exigidos).toBe(4)
	expect(primeira.itens).toHaveLength(4)
	expect(primeira.aprovados).toBe(primeira.itens.filter(i => i.documento?.situacao === 'APROVADO').length)
	expect(segunda.exigidos).toBe(3)
	expect(saida.outros.map(i => i.tipo)).toEqual([TipoDocumento.CARTEIRA_TRABALHO])
})
it('[RF] sem renda: primeira leva só com identidade e residência, renda null', async () => { /* … */ })
it('[RF] troca de FORMAL para INFORMAL: os contracheques anexados vão para outros', async () => { /* declara FORMAL, anexa 2 contracheques, declara INFORMAL, lista: primeira.exigidos === 2 e outros tem os 2 contracheques */ })
```

Escrever os dois corpos com o mesmo semeador do arquivo.

- [ ] **Step 3:** FAIL. **Step 4: implementação.** Para cada leva, `montarChecklist(exigencias(leva, renda), documentosDaLeva)`, onde `documentosDaLeva` são os documentos cujo `levaDo(tipo)` é a leva **e** que a regra pede para essa renda; o resto vai para `outros`. `aprovados` conta os itens com documento `APROVADO`; `exigidos` soma as quantidades. O mapeamento de acesso por item (`contextoDoDocumento`/`alcanca`) continua igual, aplicado em cada lista. Atualizar o schema Zod da saída. Apagar `EXIGIDOS_NO_PROCESSO` e o teste dele.

- [ ] **Step 5:** PASS; `tsc` limpo (o site vai quebrar no `tsc` até a Task 7 — rodar só o da API aqui).

- [ ] **Step 6: commit** — `feat(documento): B09 lists documents by batch, with income and the ones outside the rule`

---

### Task 6: renda no cadastro e `DeclararRenda`

**Files:**
- Modify: `src/cliente/usecases/CadastrarCliente.ts` e teste
- Create: `src/cliente/usecases/DeclararRenda.ts`, `DeclararRenda.test.ts`; Modify: `usecases/index.ts`, `registry.ts`, `handlers/internal.ts`, `errors/index.ts`

**Interfaces:**
- Consumes: `RendaDeclarada`, `Cliente.declararRenda`, `escopoDe`, `alcanca`.
- Produces: `CadastrarClienteInputSchema.renda?: { tipo: TipoRenda; valorMensalCentavos?: number }`; rota `PUT /clientes/:id/renda` com corpo `{ tipo, valorMensalCentavos? }` e saída `{ renda: RendaProps }`.

- [ ] **Step 1: testes do cadastro**: com `renda: { tipo: 'FORMAL', valorMensalCentavos: 300000 }`, o cliente lido tem essa renda; sem `renda`, `null`; `valorMensalCentavos: 0` responde erro de validação (400 pelo Zod: `z.number().int().positive()`).

- [ ] **Step 2: testes do `DeclararRenda`** (contra o Postgres, com `semearCorretores()` de `@test/support`):

```ts
it('o corretor da carteira declara, e a auditoria guarda de e para', async () => {
	const saida = await declarar(comoCorretor, { id: CLIENTE, tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 })
	expect(saida.renda).toEqual({ tipo: TipoRenda.FORMAL, valorMensalCentavos: 250000 })
	expect((await eventosDe('declarar_renda'))[0]?.dados).toEqual({ de: null, para: { tipo: 'FORMAL', valorMensalCentavos: 250000 } })
})
it('corretor de outra carteira recebe CLIENTE_NAO_ENCONTRADO', async () => { /* comoOutroCorretor */ })
it('o Dono é recusado pelo papel', async () => { /* comoDono → erro de permissão do Handler */ })
```

- [ ] **Step 3:** FAIL. **Step 4: implementação**

```ts
export const DeclararRendaInputSchema = z.object({
	id: z.uuid(),
	tipo: z.enum(TipoRenda),
	valorMensalCentavos: z.number().int().positive().optional(),
})
export const DeclararRendaOutputSchema = z.object({
	renda: z.object({ tipo: z.enum(TipoRenda), valorMensalCentavos: z.number().nullable() }),
})

/**
 * O corretor declara ou troca a renda de um cliente da carteira dele (spec 2026-09-28). Fora da
 * carteira responde igual a não existir, como `ObterCliente`. O Dono lê, não escreve.
 */
@injectable()
export class DeclararRenda extends Handler<typeof DeclararRendaInputSchema, typeof DeclararRendaOutputSchema> {
	readonly name = 'declarar_renda'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = DeclararRendaInputSchema
	readonly outputSchema = DeclararRendaOutputSchema

	// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
	constructor(private readonly clientes: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(input.id, tx)
			if (!cliente || !alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null)) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
			}
			const { de, para } = cliente.declararRenda(
				RendaDeclarada.criar({ tipo: input.tipo, valorMensalCentavos: input.valorMensalCentavos ?? null }),
			)
			await this.clientes.save(cliente, tx)
			await this.auditar(tx, ctx, { entidade: 'cliente', entidadeId: cliente.id.value, clienteId: cliente.id.value, dados: { de, para } })
			return { renda: para }
		})
	}
}
```

(O `biome-ignore` vai na linha do `import { ClienteRepository }`, como nos outros usecases — não no construtor.) Registrar no `registry.ts` como os outros usecases do módulo e em `internal.ts`: `rota.put('/clientes/:id/renda', DeclararRenda, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })`. Conferir se o `auditar` exige registrar `declarar_renda` em `shared/auditoria/acoes.ts` (`DADOS_POR_ACAO`) e acrescentar lá, com rótulo em `AuditoriaConectada.tsx`.

No `CadastrarCliente`: `renda: z.object({ tipo: z.enum(TipoRenda), valorMensalCentavos: z.number().int().positive().optional() }).optional()` no input; nos dois caminhos (com e sem bureau), depois do `informarDados`, `if (input.renda) novo.declararRenda(RendaDeclarada.criar({ tipo: input.renda.tipo, valorMensalCentavos: input.renda.valorMensalCentavos ?? null }))`.

- [ ] **Step 5:** PASS. `bun test` inteiro de `packages/api` verde. **Step 6: commit** — `feat(cliente): income on registration and DeclararRenda for the broker`

---

### Task 7: telas (A14, B09, B08) — pen primeiro

**Files:**
- Modify: `design/dw-hub.pen` (via Pencil MCP, salvar manual no app)
- Modify: `packages/site/components/hub/dono/NovoCliente.tsx` e `dono/conectadas/NovoClienteConectada.tsx` (a A14 é compartilhada com o corretor — conferir onde a tela mora hoje)
- Modify: `packages/site/components/hub/corretor/Documentos.tsx`, `corretor/conectadas/DocumentosConectada.tsx` e a story de `Documentos`
- Create: `packages/site/components/hub/corretor/DialogoDeRenda.tsx` (usa `Dialogo`)
- Modify: `packages/site/components/hub/corretor/conectadas/NegociacaoConectada.tsx` (mensagem da recusa da sinalização)

> **Ordem decidida em 28/09 (Gabriel):** o primeiro passo desta task é o botão "Declarar renda" na B09
> atual, ligado a `PUT /clientes/:id/renda`, com o diálogo desenhado no pen antes. É ele que destrava o
> merge: sem tela para declarar renda, todo cliente existente fica sem renda e a sinalização recusa com
> `RENDA_NAO_DECLARADA` em produção. A B09 em duas seções, a A14 com renda e as mensagens da B08 vêm
> depois dele, na mesma task ou em PR seguinte.

- [x] **Step 0: botão "Declarar renda" (primeiro, destrava o merge).** _Feito em 28/09 sem o nó do pen (decisão do Gabriel): usa o `Dialogo` compartilhado; o desenho entra no Step 1._ No pen, o diálogo com tipo (três
  opções) e valor mensal opcional. Na B09 atual (`corretor/Documentos.tsx` e
  `conectadas/DocumentosConectada.tsx`): com `renda === null`, aviso e botão "Declarar renda"; com renda,
  o tipo e o botão "Trocar". O diálogo converte reais em centavos (`Math.round(reais * 100)`), chama
  `PUT /clientes/:id/renda` e recarrega a leitura. Teste: E2E do corretor declarando a renda e a
  sinalização passando depois. Com isto na `main`, a branch pode ser mesclada.
- [ ] **Step 1: pen.** Com o Gabriel: bloco "Renda" opcional na A14 (tipo em três opções e valor mensal), B09 com duas seções e contador por seção, aviso de renda pendente com botão "Declarar renda", grupo "Outros documentos", e o diálogo de renda. Exportar os alvos (`bun fidelity:pen export <id>`).
- [ ] **Step 2: A14.** Campos opcionais; o valor digitado em reais vira centavos no envio (`Math.round(reais * 100)`); `renda` só vai no corpo quando o tipo foi escolhido.
- [ ] **Step 3: B09.** Ler `levas`, `outros` e `renda` da resposta nova; uma seção por leva com "X de Y aprovados"; "Outros documentos" quando `outros.length > 0`; com `renda === null`, aviso e botão; com renda, o tipo no cabeçalho e o botão "Trocar". O diálogo chama `PUT /clientes/:id/renda` e recarrega a leitura.
- [ ] **Step 4: B08.** Em `DOCUMENTACAO_INCOMPLETA`, a mensagem lista `faltam` com quantidade ("falta 1 contracheque"); em `RENDA_NAO_DECLARADA`, "declare a renda do cliente" com link para a B09 do cliente.
- [ ] **Step 5: stories** com dado fixo e `parameters.fidelity = { pen }` para a B09 com renda, sem renda e com "outros", e para o diálogo.
- [ ] **Step 6:** `bun fidelity --group corretor` sai com código 0; `bun run lint` e `bun x nx run-many -t tsc` limpos.
- [ ] **Step 7: commit** — `feat(site): income on A14, B09 by batch with the income dialog, and B08 refusal messages`

---

## Depois das tasks

- `bun test` inteiro de `packages/api` (de dentro do pacote) e o CI da PR verdes.
- `docs/BACKLOG.md`: marcar a 02 como entregue e registrar a task nova da validade do comprovante de residência (e anotar na 30 que o onboarding com a regra nova ficou para ela).
- ClickUp: comentário na 02 com o link da PR; task nova da validade, logo depois da 03.
