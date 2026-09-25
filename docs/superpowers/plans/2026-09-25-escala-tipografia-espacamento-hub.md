# Escala do Hub em tokens: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar todo `fontSize`/`font-size`, `gap` e `padding` do Hub que está na tabela da escala por tokens (`texto-1…16`, `espaco-1…16`) no `dw-hub.pen` e no CSS, e depois gravar a escala moderada nesses tokens, com a régua de fidelidade verde nos dois momentos.

**Architecture:** a tabela da escala mora num módulo só (`packages/site/lib/hub/escala.ts`), lido pelo site (helpers `espaco()`/`texto()` para o TSX) e pelos scripts (`scripts/escala/`). Os scripts são funções puras testadas (CSS e pen) mais um CLI com dois comandos: `tokenizar` (troca valor por token, gravando os valores de hoje) e `escalar` (grava os valores novos). A prova do `tokenizar` é a régua verde sem re-exportar nada; a do `escalar` é a régua verde depois de re-exportar os alvos.

**Tech Stack:** Bun (scripts e `bun test`), TypeScript, Next (site), Biome, Pen (pen.dev) via `bun fidelity:pen`.

**Spec:** `docs/superpowers/specs/2026-09-25-escala-tipografia-espacamento-hub-design.md`

## Global Constraints

- Tabela de texto, `antes → depois`: 12→14, 13→15, 14→16, 15→17, 16→18, 17→19, 18→20, 19→21, 20→22, 21→23, 23→26, 24→27, 26→29, 30→33, 34→37, 36→40, nesta ordem, `texto-1` a `texto-16`.
- Tabela de espaço, `antes → depois`: 8→6, 10→8, 11→8, 12→9, 13→10, 14→11, 15→11, 16→12, 18→14, 20→15, 22→17, 24→18, 26→20, 28→21, 30→23, 32→24, nesta ordem, `espaco-1` a `espaco-16`.
- Fora: espaçamento de 1 a 6px, valor acima de 32px, ícone (`size`), largura, altura, raio, `lineHeight`.
- Só o Hub: não mexer em `packages/site/app/globals.css`, na landing, em `packages/app` nem em `design/dw-aprova-e-hub.pen`.
- Nome igual nos dois lados: `$texto-3` no pen, `var(--texto-3)` no CSS.
- O `.pen` só é escrito com o app Pen **fechado**. Export só com o `dw-hub.pen` aberto **sozinho** no Pen.
- Commits em inglês, sem trailer `Co-Authored-By` (há hook que bloqueia).
- Lint: `bun x biome check --diagnostic-level=error packages scripts` (o `bun run lint` da raiz pega arquivos locais fora do git).
- Teste do site: `cd packages/site && bun test app lib`. Nunca `bun run test` da raiz.

## Review Focus

1. Declaração de CSS com px dentro e fora da tabela (`padding: 0 5px`, `padding: 13px 40px`): só o valor da tabela vira token, o resto fica igual. Teste na Task 2.
2. `padding` do pen em lista mista (`[6, 4, 0, 4]`, `[0, 16]`): só o item da tabela vira `$espaco-n`, os outros ficam número. Teste na Task 3.
3. Rodar `tokenizar` duas vezes: a segunda não muda nada (valor que já é `$…` ou `var(--…)` é pulado). Teste nas Tasks 2 e 3.
4. Gravar o `.pen` sem mudança nenhuma tem que sair byte a byte igual ao original, senão o diff do commit vira ruído de 4 MB. Teste na Task 3, contra o arquivo real.
5. `escalar` antes de `tokenizar` (ou com sobra de valor solto) recusa e não grava nada pela metade. Teste na Task 4.

---

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `packages/site/lib/hub/escala.ts` (novo) | A tabela (`TEXTO`, `ESPACO`) e os helpers `espaco(px)`/`texto(px)` que devolvem `var(--…)` |
| `packages/site/lib/hub/escala.test.ts` (novo) | Invariantes da tabela e dos helpers |
| `scripts/escala/css.ts` (novo) | `tokenizarCss(css)` e `blocoDeTokens(modo)`, puras |
| `scripts/escala/pen.ts` (novo) | `tokenizarPen(doc)`, `gravarVariaveis(doc, modo)`, `sobrasNoPen(doc)`, `serializarPen(doc)`, puras |
| `scripts/escala/run.ts` (novo) | CLI: `tokenizar` e `escalar`, com as travas |
| `scripts/escala/*.test.ts` (novos) | Testes dos três |
| `package.json` (raiz) | script `"escala": "bun scripts/escala/run.ts"` |
| `packages/site/app/dwhub/tokens.css` | ganha o bloco gerado entre `/* escala:inicio */` e `/* escala:fim */` |
| 8 CSS do Hub | valores trocados por `var(--…)` pelo script |
| `packages/site/components/hub/Tabela.tsx`, `ListaDados.tsx`, `dono/ColunaDoPedido.tsx` | `respiro` passa por `espaco()` |
| `design/dw-hub.pen`, `design/telas/*.png` | tokenizado, depois escalado e re-exportado |

Os 8 CSS do Hub (caminhos a partir de `packages/site/`):

```
components/hub/catalogo.css
app/dwhub/(protegido)/hub.css
app/dwhub/login/login.css
app/dwhub/duas-etapas/duas-etapas.css
app/dwhub/recuperar-senha/recuperar-senha.css
app/dwhub/convite/[token]/convite.css
app/dwhub/sem-permissao/sem-permissao.css
app/dwhub/components/auth-layout.css
```

---

### Task 1: A tabela da escala e os helpers do site

**Files:**
- Create: `packages/site/lib/hub/escala.ts`
- Test: `packages/site/lib/hub/escala.test.ts`

**Interfaces:**
- Produces:
  - `interface Degrau { token: string; antes: number; depois: number }`
  - `const TEXTO: readonly Degrau[]` (16, `texto-1`…`texto-16`)
  - `const ESPACO: readonly Degrau[]` (16, `espaco-1`…`espaco-16`)
  - `function espaco(px: number): string`: `'var(--espaco-n)'` para o `antes` da tabela; lança `Error` para valor fora dela
  - `function texto(px: number): string`: idem para texto
  - `type Modo = 'antes' | 'depois'`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// packages/site/lib/hub/escala.test.ts
import { describe, expect, it } from 'bun:test'
import { ESPACO, espaco, TEXTO, texto } from './escala'

describe('escala do Hub', () => {
	it('dezesseis degraus de cada, em ordem crescente e sem valor repetido no "antes"', () => {
		for (const tabela of [TEXTO, ESPACO]) {
			expect(tabela).toHaveLength(16)
			const antes = tabela.map(d => d.antes)
			expect([...antes].sort((a, b) => a - b)).toEqual(antes)
			expect(new Set(antes).size).toBe(16)
		}
	})

	it('os nomes seguem a posição: texto-1…16 e espaco-1…16', () => {
		expect(TEXTO.map(d => d.token)).toEqual(Array.from({ length: 16 }, (_, i) => `texto-${i + 1}`))
		expect(ESPACO.map(d => d.token)).toEqual(Array.from({ length: 16 }, (_, i) => `espaco-${i + 1}`))
	})

	it('o espaço novo é ×0,75 arredondado para cima a partir de ,5', () => {
		for (const d of ESPACO) expect(d.depois).toBe(Math.floor(d.antes * 0.75 + 0.5))
	})

	it('a tabela de texto é a do spec', () => {
		expect(TEXTO.map(d => [d.antes, d.depois])).toEqual([
			[12, 14], [13, 15], [14, 16], [15, 17], [16, 18], [17, 19], [18, 20], [19, 21],
			[20, 22], [21, 23], [23, 26], [24, 27], [26, 29], [30, 33], [34, 37], [36, 40],
		])
	})

	it('os helpers devolvem a variável do degrau, e recusam valor fora da tabela', () => {
		expect(espaco(13)).toBe('var(--espaco-5)')
		expect(espaco(8)).toBe('var(--espaco-1)')
		expect(texto(14)).toBe('var(--texto-3)')
		expect(() => espaco(5)).toThrow('5px não está na escala de espaço')
		expect(() => texto(22)).toThrow('22px não está na escala de texto')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/site && bun test lib/hub/escala.test.ts`
Expected: FAIL, `Cannot find module './escala'`

- [ ] **Step 3: Implementar**

```ts
// packages/site/lib/hub/escala.ts
/**
 * A escala de texto e espaçamento do Hub (spec 2026-09-25-escala-tipografia-espacamento-hub).
 * `antes` é o valor que o desenho usava em px; `depois`, o da escala moderada. Os tokens têm o
 * mesmo nome no pen ($texto-3) e no CSS (var(--texto-3)). Esta tabela é a única fonte: o site e
 * os scripts de `scripts/escala` leem daqui.
 */
export interface Degrau {
	token: string
	antes: number
	depois: number
}

export type Modo = 'antes' | 'depois'

const degraus = (prefixo: string, pares: [number, number][]): readonly Degrau[] =>
	pares.map(([antes, depois], i) => ({ token: `${prefixo}-${i + 1}`, antes, depois }))

export const TEXTO = degraus('texto', [
	[12, 14], [13, 15], [14, 16], [15, 17], [16, 18], [17, 19], [18, 20], [19, 21],
	[20, 22], [21, 23], [23, 26], [24, 27], [26, 29], [30, 33], [34, 37], [36, 40],
])

export const ESPACO = degraus('espaco', [
	[8, 6], [10, 8], [11, 8], [12, 9], [13, 10], [14, 11], [15, 11], [16, 12],
	[18, 14], [20, 15], [22, 17], [24, 18], [26, 20], [28, 21], [30, 23], [32, 24],
])

const variavel = (tabela: readonly Degrau[], nome: string) => (px: number) => {
	const degrau = tabela.find(d => d.antes === px)
	if (!degrau) throw new Error(`${px}px não está na escala de ${nome}`)
	return `var(--${degrau.token})`
}

/** O espaçamento do desenho (px de antes) como variável do Hub. */
export const espaco = variavel(ESPACO, 'espaço')
/** O tamanho de texto do desenho (px de antes) como variável do Hub. */
export const texto = variavel(TEXTO, 'texto')
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/site && bun test lib/hub/escala.test.ts && bun x biome format --write lib/hub/escala.ts lib/hub/escala.test.ts`
Expected: 5 pass. (O `format --write` pode desfazer o alinhamento das tabelas em linhas; aceite o que ele deixar e rode o teste de novo.)

- [ ] **Step 5: Commit**

```bash
git add packages/site/lib/hub/escala.ts packages/site/lib/hub/escala.test.ts
git commit -m "feat(site): the Hub type and spacing scale as one table, with var() helpers"
```

---

### Task 2: Tokenizar CSS e gerar o bloco de tokens

**Files:**
- Create: `scripts/escala/css.ts`
- Test: `scripts/escala/css.test.ts`

**Interfaces:**
- Consumes: `TEXTO`, `ESPACO`, `Modo`, `Degrau` de `packages/site/lib/hub/escala.ts` (import relativo `../../packages/site/lib/hub/escala`)
- Produces:
  - `function tokenizarCss(css: string): { saida: string; trocas: number }`
  - `function blocoDeTokens(modo: Modo): string`: o texto entre os marcadores, uma linha por token
  - `function gravarBlocoDeTokens(tokensCss: string, modo: Modo): string`: insere ou substitui o bloco `/* escala:inicio */…/* escala:fim */` dentro do `:root {}`
  - `function sobrasNoCss(css: string): string[]`: declarações que ainda têm px da tabela

- [ ] **Step 1: Escrever o teste que falha**

```ts
// scripts/escala/css.test.ts
import { describe, expect, it } from 'bun:test'
import { blocoDeTokens, gravarBlocoDeTokens, sobrasNoCss, tokenizarCss } from './css'

describe('escala · CSS', () => {
	it('troca o px da tabela por variável em font-size, gap e padding', () => {
		const { saida, trocas } = tokenizarCss(
			'.a {\n\tfont-size: 14px;\n\tgap: 12px;\n\tpadding: 20px 24px;\n\tpadding-top: 8px;\n}\n',
		)
		expect(saida).toBe(
			'.a {\n\tfont-size: var(--texto-3);\n\tgap: var(--espaco-4);\n\tpadding: var(--espaco-10) var(--espaco-12);\n\tpadding-top: var(--espaco-1);\n}\n',
		)
		expect(trocas).toBe(5)
	})

	it('deixa como está o px fora da tabela e as outras propriedades', () => {
		const css = '.b {\n\tpadding: 0 5px;\n\tpadding: 13px 40px;\n\twidth: 14px;\n\tborder-radius: 12px;\n\tgap: 2px;\n}\n'
		expect(tokenizarCss(css).saida).toBe(
			'.b {\n\tpadding: 0 5px;\n\tpadding: var(--espaco-5) 40px;\n\twidth: 14px;\n\tborder-radius: 12px;\n\tgap: 2px;\n}\n',
		)
	})

	it('troca também o fallback de uma variável de respiro', () => {
		expect(tokenizarCss('\tpadding: var(--tabela-respiro, 13px) 20px;\n').saida).toBe(
			'\tpadding: var(--tabela-respiro, var(--espaco-5)) var(--espaco-10);\n',
		)
	})

	it('rodar de novo não muda nada', () => {
		const uma = tokenizarCss('.a {\n\tfont-size: 14px;\n\tpadding: 0 18px;\n}\n').saida
		expect(tokenizarCss(uma)).toEqual({ saida: uma, trocas: 0 })
	})

	it('aponta o que sobrou de px da tabela', () => {
		expect(sobrasNoCss('.a {\n\tgap: 12px;\n\tgap: var(--espaco-4);\n\tgap: 2px;\n}\n')).toEqual(['gap: 12px'])
	})

	it('o bloco de tokens tem os 32, com o valor do modo', () => {
		const antes = blocoDeTokens('antes')
		expect(antes).toContain('\t--texto-3: 14px;')
		expect(antes).toContain('\t--espaco-16: 32px;')
		expect(blocoDeTokens('depois')).toContain('\t--texto-3: 16px;')
		expect(antes.split('\n').filter(l => l.includes('--'))).toHaveLength(32)
	})

	it('grava o bloco dentro do :root e substitui o que já estava', () => {
		const base = ':root {\n\t--navy: #12284c;\n}\n'
		const uma = gravarBlocoDeTokens(base, 'antes')
		expect(uma).toContain('/* escala:inicio */')
		expect(uma.indexOf('/* escala:fim */')).toBeLessThan(uma.lastIndexOf('}'))
		const duas = gravarBlocoDeTokens(uma, 'depois')
		expect(duas.match(/escala:inicio/g)).toHaveLength(1)
		expect(duas).toContain('\t--texto-3: 16px;')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun test scripts/escala/css.test.ts`
Expected: FAIL, `Cannot find module './css'`

- [ ] **Step 3: Implementar**

```ts
// scripts/escala/css.ts
// Tokeniza o CSS do Hub pela tabela de packages/site/lib/hub/escala.ts. Só olha declarações de
// font-size, gap e padding; dentro delas, só troca o px que é `antes` de algum degrau.
import { type Degrau, ESPACO, type Modo, TEXTO } from '../../packages/site/lib/hub/escala'

const DECLARACAO = /^(\s*)(font-size|gap|row-gap|column-gap|padding(?:-[a-z]+)?)(\s*:\s*)([^;]+);/gm
const PX = /(?<![-\w])(\d+)px\b/g

const mapa = (tabela: readonly Degrau[]) => new Map(tabela.map(d => [d.antes, d.token]))
const DE_TEXTO = mapa(TEXTO)
const DE_ESPACO = mapa(ESPACO)
const tabelaDa = (propriedade: string) => (propriedade === 'font-size' ? DE_TEXTO : DE_ESPACO)

export function tokenizarCss(css: string): { saida: string; trocas: number } {
	let trocas = 0
	const saida = css.replace(DECLARACAO, (_linha, recuo, propriedade, doisPontos, valor: string) => {
		const tabela = tabelaDa(propriedade)
		const novo = valor.replace(PX, (px, numero) => {
			const token = tabela.get(Number(numero))
			if (!token) return px
			trocas++
			return `var(--${token})`
		})
		return `${recuo}${propriedade}${doisPontos}${novo};`
	})
	return { saida, trocas }
}

export function sobrasNoCss(css: string): string[] {
	const sobras: string[] = []
	for (const [, , propriedade, , valor] of css.matchAll(DECLARACAO)) {
		const tabela = tabelaDa(propriedade as string)
		if ([...(valor as string).matchAll(PX)].some(([, n]) => tabela.has(Number(n))))
			sobras.push(`${propriedade}: ${valor}`)
	}
	return sobras
}

const INICIO = '/* escala:inicio */'
const FIM = '/* escala:fim */'

export function blocoDeTokens(modo: Modo): string {
	const linhas = [...TEXTO, ...ESPACO].map(d => `\t--${d.token}: ${d[modo]}px;`)
	return [
		`\t${INICIO}`,
		'\t/* Gerado por `bun escala`, a partir de packages/site/lib/hub/escala.ts. Não editar à mão. */',
		...linhas,
		`\t${FIM}`,
	].join('\n')
}

export function gravarBlocoDeTokens(tokensCss: string, modo: Modo): string {
	const bloco = blocoDeTokens(modo)
	const inicio = tokensCss.indexOf(`\t${INICIO}`)
	if (inicio >= 0) {
		const fim = tokensCss.indexOf(FIM, inicio) + FIM.length
		return tokensCss.slice(0, inicio) + bloco + tokensCss.slice(fim)
	}
	const raiz = tokensCss.indexOf(':root {')
	const fecha = tokensCss.indexOf('\n}', raiz)
	return `${tokensCss.slice(0, fecha)}\n${bloco}${tokensCss.slice(fecha)}`
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `bun test scripts/escala/css.test.ts && bun x biome check --diagnostic-level=error scripts/escala`
Expected: 7 pass, lint limpo (se o formatter reclamar, `bun x biome format --write scripts/escala` e rode de novo).

- [ ] **Step 5: Commit**

```bash
git add scripts/escala/css.ts scripts/escala/css.test.ts
git commit -m "feat(escala): tokenize the Hub CSS and generate the scale token block"
```

---

### Task 3: Tokenizar o pen

**Files:**
- Create: `scripts/escala/pen.ts`
- Test: `scripts/escala/pen.test.ts`

**Interfaces:**
- Consumes: `TEXTO`, `ESPACO`, `Modo` de `packages/site/lib/hub/escala.ts`
- Produces:
  - `type Pen = { variables?: Record<string, { type: string; value: unknown }>; children: unknown[]; [k: string]: unknown }`
  - `function tokenizarPen(doc: Pen): number`: muta o doc, devolve quantas trocas fez
  - `function gravarVariaveis(doc: Pen, modo: Modo): void`: cria ou atualiza as 32 variáveis `{type: 'number', value}`
  - `function sobrasNoPen(doc: Pen): number`: quantos `fontSize`/`gap`/itens de `padding` numéricos com valor da tabela restam
  - `function serializarPen(doc: Pen): string`: `JSON.stringify(doc, null, 2)` sem quebra de linha final, que é o formato em que o Pen grava

- [ ] **Step 1: Escrever o teste que falha**

```ts
// scripts/escala/pen.test.ts
import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { gravarVariaveis, type Pen, serializarPen, sobrasNoPen, tokenizarPen } from './pen'

const doc = (): Pen => ({
	version: '2.19',
	variables: { 'radius-card': { type: 'number', value: 16 } },
	children: [
		{
			type: 'frame', id: 'tela', gap: 20, padding: [6, 4, 0, 16],
			children: [
				{ type: 'text', id: 't1', fontSize: 14 },
				{ type: 'text', id: 't2', fontSize: 22 },
				{ type: 'frame', id: 'f', gap: 2, padding: 24, cornerRadius: 12, width: 16 },
				{ type: 'ref', id: 'r', ref: 'c', descendants: { x: { fontSize: 26, padding: [0, 18] } } },
			],
		},
	],
})

describe('escala · pen', () => {
	it('troca fontSize, gap e os itens de padding da tabela, inclusive nas overrides', () => {
		const d = doc()
		const trocas = tokenizarPen(d)
		const [tela] = d.children as any[]
		expect(tela.gap).toBe('$espaco-10')
		expect(tela.padding).toEqual([6, 4, 0, '$espaco-8'])
		expect(tela.children[0].fontSize).toBe('$texto-3')
		expect(tela.children[1].fontSize).toBe(22)
		expect(tela.children[2]).toMatchObject({ gap: 2, padding: '$espaco-12', cornerRadius: 12, width: 16 })
		expect(tela.children[3].descendants.x).toEqual({ fontSize: '$texto-13', padding: [0, '$espaco-9'] })
		expect(trocas).toBe(6)
		expect(sobrasNoPen(d)).toBe(0)
	})

	it('rodar de novo não troca nada', () => {
		const d = doc()
		tokenizarPen(d)
		expect(tokenizarPen(d)).toBe(0)
	})

	it('conta o que sobrou antes de tokenizar', () => {
		expect(sobrasNoPen(doc())).toBe(6)
	})

	it('grava as 32 variáveis sem mexer nas que já existiam', () => {
		const d = doc()
		gravarVariaveis(d, 'antes')
		expect(d.variables?.['radius-card']).toEqual({ type: 'number', value: 16 })
		expect(d.variables?.['texto-3']).toEqual({ type: 'number', value: 14 })
		gravarVariaveis(d, 'depois')
		expect(d.variables?.['texto-3']).toEqual({ type: 'number', value: 16 })
		expect(d.variables?.['espaco-1']).toEqual({ type: 'number', value: 6 })
		expect(Object.keys(d.variables ?? {})).toHaveLength(33)
	})

	it('ler e gravar o dw-hub.pen sem mudar nada devolve o arquivo byte a byte', () => {
		const original = readFileSync('design/dw-hub.pen', 'utf8')
		expect(serializarPen(JSON.parse(original))).toBe(original)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun test scripts/escala/pen.test.ts`
Expected: FAIL, `Cannot find module './pen'`

- [ ] **Step 3: Implementar**

```ts
// scripts/escala/pen.ts
// Tokeniza o design/dw-hub.pen pela tabela de packages/site/lib/hub/escala.ts. Anda o documento
// inteiro (inclusive `descendants` das instâncias) e troca fontSize, gap e cada item de padding
// cujo valor numérico é `antes` de algum degrau. Variável já aplicada ($…) é pulada.
import { type Degrau, ESPACO, type Modo, TEXTO } from '../../packages/site/lib/hub/escala'

export type Pen = {
	variables?: Record<string, { type: string; value: unknown }>
	children: unknown[]
	[chave: string]: unknown
}

type No = Record<string, unknown>

const mapa = (tabela: readonly Degrau[]) => new Map(tabela.map(d => [d.antes, `$${d.token}`]))
const DE_TEXTO = mapa(TEXTO)
const DE_ESPACO = mapa(ESPACO)

function andar(valor: unknown, visita: (no: No) => void): void {
	if (Array.isArray(valor)) for (const item of valor) andar(item, visita)
	else if (valor !== null && typeof valor === 'object') {
		visita(valor as No)
		for (const filho of Object.values(valor)) andar(filho, visita)
	}
}

/** O que cada campo vira, ou `undefined` se fica como está. */
function trocar(campo: 'fontSize' | 'gap' | 'padding', valor: unknown): unknown {
	const tabela = campo === 'fontSize' ? DE_TEXTO : DE_ESPACO
	if (typeof valor === 'number') return tabela.get(valor)
	if (campo === 'padding' && Array.isArray(valor) && valor.some(v => typeof v === 'number' && tabela.has(v)))
		return valor.map(v => (typeof v === 'number' ? (tabela.get(v) ?? v) : v))
	return undefined
}

const CAMPOS = ['fontSize', 'gap', 'padding'] as const

const contar = (campo: (typeof CAMPOS)[number], valor: unknown) => {
	const tabela = campo === 'fontSize' ? DE_TEXTO : DE_ESPACO
	const itens = Array.isArray(valor) && campo === 'padding' ? valor : [valor]
	return itens.filter(v => typeof v === 'number' && tabela.has(v)).length
}

export function tokenizarPen(doc: Pen): number {
	let trocas = 0
	andar(doc.children, no => {
		for (const campo of CAMPOS) {
			if (!(campo in no)) continue
			const antes = contar(campo, no[campo])
			const novo = trocar(campo, no[campo])
			if (novo !== undefined) {
				no[campo] = novo
				trocas += antes
			}
		}
	})
	return trocas
}

export function sobrasNoPen(doc: Pen): number {
	let sobras = 0
	andar(doc.children, no => {
		for (const campo of CAMPOS) if (campo in no) sobras += contar(campo, no[campo])
	})
	return sobras
}

export function gravarVariaveis(doc: Pen, modo: Modo): void {
	doc.variables ??= {}
	for (const d of [...TEXTO, ...ESPACO]) doc.variables[d.token] = { type: 'number', value: d[modo] }
}

/** O formato em que o Pen grava: JSON com 2 espaços, sem quebra de linha no fim. */
export const serializarPen = (doc: Pen) => JSON.stringify(doc, null, 2)
```

- [ ] **Step 4: Rodar e ver passar**

Run: `bun test scripts/escala/pen.test.ts && bun x biome check --diagnostic-level=error scripts/escala`
Expected: 5 pass. Se o teste de byte a byte falhar, **pare**: o formato de gravação do Pen não é o que o plano supõe. Compare o primeiro ponto de diferença (`cmp` entre o original e o `serializarPen`) e ajuste `serializarPen` até o teste passar, antes de seguir.

- [ ] **Step 5: Commit**

```bash
git add scripts/escala/pen.ts scripts/escala/pen.test.ts
git commit -m "feat(escala): tokenize the pen's fontSize, gap and padding, overrides included"
```

---

### Task 4: O CLI `bun escala`

**Files:**
- Create: `scripts/escala/run.ts`
- Test: `scripts/escala/run.test.ts`
- Modify: `package.json` (raiz), bloco `scripts`

**Interfaces:**
- Consumes: `tokenizarCss`, `sobrasNoCss`, `gravarBlocoDeTokens` (Task 2); `tokenizarPen`, `sobrasNoPen`, `gravarVariaveis`, `serializarPen`, `Pen` (Task 3)
- Produces:
  - `const ARQUIVOS_CSS: string[]` (os 8 caminhos da tabela de arquivos, a partir da raiz do repo)
  - `const TOKENS_CSS = 'packages/site/app/dwhub/tokens.css'`, `const PEN = 'design/dw-hub.pen'`
  - `function tokenizar(fs: Arquivos): Relatorio` e `function escalar(fs: Arquivos): Relatorio`, com `interface Arquivos { ler(p: string): string; gravar(p: string, c: string): void }` e `interface Relatorio { trocasCss: number; trocasPen: number }`. Recebem o sistema de arquivos por parâmetro para o teste usar um em memória.
  - `function penAberto(): boolean`: `pgrep -f "Pen.app/Contents/MacOS/Pen"`
  - CLI: `bun escala tokenizar` e `bun escala escalar`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// scripts/escala/run.test.ts
import { describe, expect, it } from 'bun:test'
import { ARQUIVOS_CSS, type Arquivos, escalar, PEN, TOKENS_CSS, tokenizar } from './run'

function memoria(): Arquivos & { dados: Map<string, string> } {
	const dados = new Map<string, string>([
		[PEN, JSON.stringify({ version: '2.19', variables: {}, children: [{ id: 'a', type: 'text', fontSize: 14 }] }, null, 2)],
		[TOKENS_CSS, ':root {\n\t--navy: #12284c;\n}\n'],
		...ARQUIVOS_CSS.map(p => [p, '.a {\n\tgap: 12px;\n}\n'] as [string, string]),
	])
	return { dados, ler: p => dados.get(p) ?? '', gravar: (p, c) => void dados.set(p, c) }
}

describe('escala · CLI', () => {
	it('tokenizar troca nos dois lados e grava os valores de hoje', () => {
		const fs = memoria()
		expect(tokenizar(fs)).toEqual({ trocasCss: ARQUIVOS_CSS.length, trocasPen: 1 })
		expect(fs.dados.get(ARQUIVOS_CSS[0] as string)).toContain('gap: var(--espaco-4);')
		expect(fs.dados.get(TOKENS_CSS)).toContain('--texto-3: 14px;')
		expect(JSON.parse(fs.dados.get(PEN) as string).variables['texto-3'].value).toBe(14)
	})

	it('escalar grava os valores novos nas variáveis, sem tocar nos CSS das telas', () => {
		const fs = memoria()
		tokenizar(fs)
		const tela = fs.dados.get(ARQUIVOS_CSS[0] as string)
		escalar(fs)
		expect(fs.dados.get(TOKENS_CSS)).toContain('--texto-3: 16px;')
		expect(JSON.parse(fs.dados.get(PEN) as string).variables['espaco-4'].value).toBe(9)
		expect(fs.dados.get(ARQUIVOS_CSS[0] as string)).toBe(tela)
	})

	it('escalar antes de tokenizar recusa e não grava nada', () => {
		const fs = memoria()
		const antes = new Map(fs.dados)
		expect(() => escalar(fs)).toThrow('rode `bun escala tokenizar` antes')
		expect(fs.dados).toEqual(antes)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun test scripts/escala/run.test.ts`
Expected: FAIL, `Cannot find module './run'`

- [ ] **Step 3: Implementar**

```ts
// scripts/escala/run.ts
// bun escala tokenizar   troca valor por token no pen e no CSS, com os valores de hoje (nada muda na tela)
// bun escala escalar     grava os valores novos da escala nas variáveis (pen e tokens.css)
//
// Os dois escrevem o design/dw-hub.pen, então recusam rodar com o app Pen aberto: o Pen só grava
// com Save manual e sobrescreveria o arquivo com o documento que tem em memória.
import { spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { gravarBlocoDeTokens, sobrasNoCss, tokenizarCss } from './css'
import { gravarVariaveis, type Pen, serializarPen, sobrasNoPen, tokenizarPen } from './pen'

export const PEN = 'design/dw-hub.pen'
export const TOKENS_CSS = 'packages/site/app/dwhub/tokens.css'
export const ARQUIVOS_CSS = [
	'packages/site/components/hub/catalogo.css',
	'packages/site/app/dwhub/(protegido)/hub.css',
	'packages/site/app/dwhub/login/login.css',
	'packages/site/app/dwhub/duas-etapas/duas-etapas.css',
	'packages/site/app/dwhub/recuperar-senha/recuperar-senha.css',
	'packages/site/app/dwhub/convite/[token]/convite.css',
	'packages/site/app/dwhub/sem-permissao/sem-permissao.css',
	'packages/site/app/dwhub/components/auth-layout.css',
]

export interface Arquivos {
	ler(caminho: string): string
	gravar(caminho: string, conteudo: string): void
}

export interface Relatorio {
	trocasCss: number
	trocasPen: number
}

export function tokenizar(fs: Arquivos): Relatorio {
	let trocasCss = 0
	for (const caminho of ARQUIVOS_CSS) {
		const { saida, trocas } = tokenizarCss(fs.ler(caminho))
		trocasCss += trocas
		fs.gravar(caminho, saida)
	}
	fs.gravar(TOKENS_CSS, gravarBlocoDeTokens(fs.ler(TOKENS_CSS), 'antes'))
	const pen = JSON.parse(fs.ler(PEN)) as Pen
	const trocasPen = tokenizarPen(pen)
	gravarVariaveis(pen, 'antes')
	fs.gravar(PEN, serializarPen(pen))
	return { trocasCss, trocasPen }
}

export function escalar(fs: Arquivos): Relatorio {
	const pen = JSON.parse(fs.ler(PEN)) as Pen
	const sobrasCss = ARQUIVOS_CSS.flatMap(caminho => sobrasNoCss(fs.ler(caminho)))
	if (!pen.variables?.['texto-1'] || sobrasNoPen(pen) > 0 || sobrasCss.length > 0)
		throw new Error('há valor solto da escala no pen ou no CSS: rode `bun escala tokenizar` antes')
	gravarVariaveis(pen, 'depois')
	fs.gravar(TOKENS_CSS, gravarBlocoDeTokens(fs.ler(TOKENS_CSS), 'depois'))
	fs.gravar(PEN, serializarPen(pen))
	return { trocasCss: 0, trocasPen: 0 }
}

export function penAberto(): boolean {
	return spawnSync('pgrep', ['-f', 'Pen.app/Contents/MacOS/Pen']).status === 0
}

if (import.meta.main) {
	const comando = Bun.argv[2]
	const acoes = { tokenizar, escalar } as const
	if (comando !== 'tokenizar' && comando !== 'escalar') {
		console.error('uso: bun escala tokenizar | escalar')
		process.exit(2)
	}
	if (penAberto()) {
		console.error('O app Pen está aberto. Feche sem salvar (Cmd+Q, "Don\'t Save") e rode de novo.')
		process.exit(1)
	}
	const disco: Arquivos = { ler: p => readFileSync(p, 'utf8'), gravar: (p, c) => writeFileSync(p, c) }
	const relatorio = acoes[comando](disco)
	console.log(`${comando}: ${relatorio.trocasCss} trocas no CSS, ${relatorio.trocasPen} no pen`)
}
```

Em `package.json` (raiz), dentro de `"scripts"`, depois de `"fidelity:pen"`:

```json
		"fidelity:pen": "bun scripts/fidelity/pen.ts",
		"escala": "bun scripts/escala/run.ts"
```

- [ ] **Step 4: Rodar e ver passar**

Run: `bun test scripts/escala && bun x biome check --diagnostic-level=error scripts/escala package.json`
Expected: 15 pass (7 + 5 + 3), lint limpo.

- [ ] **Step 5: Commit**

```bash
git add scripts/escala/run.ts scripts/escala/run.test.ts package.json
git commit -m "feat(escala): bun escala tokenizar | escalar, refusing to run with the Pen app open"
```

---

### Task 5: O respiro do TSX passa pela escala

**Files:**
- Modify: `packages/site/components/hub/Tabela.tsx:24`
- Modify: `packages/site/components/hub/ListaDados.tsx:25`
- Modify: `packages/site/components/hub/dono/ColunaDoPedido.tsx:187`

**Interfaces:**
- Consumes: `espaco(px: number): string` de `@/lib/hub/escala` (Task 1)
- Produces: nada novo; as props `respiro` mantêm o tipo (px do desenho)

- [ ] **Step 1: Trocar as três linhas**

`Tabela.tsx`, importando `espaco` de `@/lib/hub/escala`:

```tsx
		<table className="dwhub-tabela" style={{ '--tabela-respiro': espaco(respiro) } as CSSProperties}>
```

`ListaDados.tsx`, mesma importação:

```tsx
			style={{ '--dado-respiro': espaco(respiro), '--dado-peso': peso } as CSSProperties}
```

`dono/ColunaDoPedido.tsx`, mesma importação:

```tsx
				<dl className="dwhub-lista dwhub-dados" style={{ '--dado-respiro': espaco(8) } as CSSProperties}>
```

Confira o tipo de `respiro` na `ListaDados` (`grep -n "respiro" packages/site/components/hub/ListaDados.tsx`). Se algum valor aceito lá não estiver na tabela de espaço (8, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 26, 28, 30 ou 32), `espaco()` lança erro. Nesse caso, pare e reporte o valor, sem inventar degrau.

- [ ] **Step 2: Verificar**

Run: `cd packages/site && bunx tsc --noEmit -p . && bun test app lib && cd ../.. && bun x biome check --diagnostic-level=error packages`
Expected: tsc limpo, testes do site passando, lint limpo.

- [ ] **Step 3: Commit**

```bash
git add packages/site/components/hub/Tabela.tsx packages/site/components/hub/ListaDados.tsx packages/site/components/hub/dono/ColunaDoPedido.tsx
git commit -m "feat(site): the table and data list breathing goes through the scale tokens"
```

---

### Task 6: Tokenizar de verdade, com a régua verde sem re-exportar

**Files:**
- Modify (pelo script): `design/dw-hub.pen`, `packages/site/app/dwhub/tokens.css`, os 8 CSS do Hub

**Interfaces:**
- Consumes: `bun escala tokenizar` (Task 4), `espaco()` já aplicado no TSX (Task 5)

- [ ] **Step 1: Pen fechado**

Run: `pgrep -fl "Pen.app/Contents/MacOS/Pen" || echo fechado`
Expected: `fechado`. Se aparecer processo, pedir ao Gabriel para fechar o Pen sem salvar e esperar.

- [ ] **Step 2: Rodar**

Run: `bun escala tokenizar`
Expected: algo como `tokenizar: ~420 trocas no CSS, ~6000 no pen`. Os números exatos vão para a mensagem de commit.

- [ ] **Step 3: Nada ficou solto**

Run:

```bash
bun -e "import {sobrasNoPen} from './scripts/escala/pen'; import {sobrasNoCss} from './scripts/escala/css'; import {ARQUIVOS_CSS,PEN} from './scripts/escala/run'; import {readFileSync} from 'node:fs'; console.log('pen', sobrasNoPen(JSON.parse(readFileSync(PEN,'utf8'))), 'css', ARQUIVOS_CSS.flatMap(p=>sobrasNoCss(readFileSync(p,'utf8'))).length)"
```

Expected: `pen 0 css 0`

- [ ] **Step 4: A régua não pode mudar**

Run, **sem re-exportar alvo nenhum**:

```bash
for g in acesso admin corretor correspondente titular perfil dono; do bun fidelity --group $g 2>&1 | grep -E "reprovando"; done
```

Expected: `0 reprovando` nos 7 grupos, com os mesmos números de antes. Se algum reprovar, a tokenização mudou algo visual: `git stash`, rode o grupo de novo para confirmar que no `main` passa, e investigue a tela antes de seguir. Não re-exporte alvo para "consertar".

- [ ] **Step 5: Commit**

```bash
git add design/dw-hub.pen packages/site/app/dwhub/tokens.css packages/site/components/hub/catalogo.css "packages/site/app/dwhub/(protegido)/hub.css" packages/site/app/dwhub/login/login.css packages/site/app/dwhub/duas-etapas/duas-etapas.css packages/site/app/dwhub/recuperar-senha/recuperar-senha.css "packages/site/app/dwhub/convite/[token]/convite.css" packages/site/app/dwhub/sem-permissao/sem-permissao.css packages/site/app/dwhub/components/auth-layout.css
git commit -m "refactor(hub): type and spacing as scale tokens in the pen and the CSS, same values"
```

---

### Task 7: Escalar e re-exportar os alvos

**Files:**
- Modify (pelo script): `design/dw-hub.pen` (variáveis), `packages/site/app/dwhub/tokens.css` (bloco)
- Modify (export): `design/telas/*.png`

- [ ] **Step 1: Escalar com o Pen fechado**

Run: `pgrep -fl "Pen.app/Contents/MacOS/Pen" || echo fechado; bun escala escalar`
Expected: `fechado`, depois `escalar: 0 trocas no CSS, 0 no pen`. Confira: `grep -n "texto-3" packages/site/app/dwhub/tokens.css` mostra `16px`.

- [ ] **Step 2: Abrir só o dw-hub.pen e conferir o documento carregado**

Run: `open -a Pen "design/dw-hub.pen"`, espere o app abrir e rode:

```bash
bun fidelity:pen node P4p8F --depth 0
```

Depois confirme pelo Pen que as variáveis carregadas são as novas. Com o MCP do Pen, em `execute` no `filePath` absoluto do `dw-hub.pen`:

```js
Print(GetVariables().variables["texto-3"].value, Get("INePv",{resolveVariables:true}).fontSize)
```

Expected: `16 29`. Se vier `14 26`, o Pen está com o documento velho em memória: feche sem salvar e abra de novo.

- [ ] **Step 3: Re-exportar os alvos de todos os grupos**

Run: `for g in acesso admin corretor correspondente titular perfil dono; do bun fidelity:pen export --group $g; done`
Expected: sem erro. `git status design/telas` mostra os PNGs alterados.

- [ ] **Step 4: Régua verde, novo contra novo**

Run: `for g in acesso admin corretor correspondente titular perfil dono; do bun fidelity --group $g 2>&1 | grep -E "reprovando|✗"; done`
Expected: `0 reprovando` nos 7 grupos. Tela que reprovar indica valor que ficou fora do token num dos lados (px no TSX, nó que o script não alcançou). Corrija na origem, pelo token, e rode de novo.

- [ ] **Step 5: Fechar o Pen sem salvar**

O `escalar` já gravou o arquivo. Um Save no app não tem o que acrescentar e pode reintroduzir estado de memória. Pedir ao Gabriel: Cmd+Q, "Don't Save".

- [ ] **Step 6: Commit**

```bash
git add design/dw-hub.pen packages/site/app/dwhub/tokens.css design/telas
git commit -m "feat(hub): the moderate scale, larger type and tighter spacing, pen targets re-exported"
```

---

### Task 8: Levantar e ajustar o que apertou

**Files:**
- Modify: o nó da tela no `design/dw-hub.pen` (pelo Pen) e o TSX da mesma tela, uma tela por commit

- [ ] **Step 1: Levantar os problemas no Pen**

Com o `dw-hub.pen` aberto sozinho no Pen, via MCP `execute` no `filePath` absoluto:

```js
const telas=Get((n,c)=>{if(c.parentCtx)return undefined;c.skipChildren();return n.type==="frame"&&!n.reusable?n.id:undefined});for(const t of telas){Get(t,(n,c)=>{if(c.problems)Print(t,"|",n.id,"|",n.name,"|",c.problems)},{resolveVariables:true})}
```

Texto que quebrou de linha (só `fixed-width` quebra; `auto` nunca quebra):

```js
const telas=Get((n,c)=>{if(c.parentCtx)return undefined;c.skipChildren();return n.type==="frame"&&!n.reusable?n.id:undefined});for(const t of telas){Get(t,(n,c)=>{if(n.type==="text"&&n.textGrowth==="fixed-width"&&c.bounds.height>1.6*n.fontSize)Print(t,"|",n.id,"|",JSON.stringify(n.content).slice(0,40),"|",Math.round(c.bounds.height),"px")},{resolveVariables:true})}
```

A lista traz texto que já quebrava de propósito (parágrafos). Fica para ajuste só o que quebrou num rótulo curto, cabeçalho de coluna ou selo. Compare com o PNG antigo em `git show main:design/telas/<id>.png`. A lista final vai para a descrição da PR.

- [ ] **Step 2: Para cada tela da lista, um ajuste**

Aumentar a largura fixa da coluna ou do bloco no pen (`Update(id,{width: N})`) e a mesma largura no TSX (`largura={N}` na `Coluna` da tela). N é um valor que já existe na escala de larguras do pen para aquela tela, nunca um número arbitrário, e o mesmo nos dois lados.

- [ ] **Step 3: Re-exportar só aquela tela e medir**

Run: `bun fidelity:pen export <id> && bun fidelity --pen <id>`
Expected: passa.

- [ ] **Step 4: Commit por tela**

```bash
git add design/dw-hub.pen design/telas/<id>.png packages/site/components/hub/<tela>.tsx
git commit -m "fix(hub): <tela> column fits the larger type"
```

Se a lista do Step 1 vier vazia, a task termina sem commit.

---

### Task 9: Fechamento

**Files:**
- Modify: `docs/ajustes-de-design-hub.md` (item Geral 1), só na cópia local, porque o arquivo não é versionado

- [ ] **Step 1: Verificação inteira**

Run:

```bash
bun test scripts/escala
(cd packages/site && bunx tsc --noEmit -p . && bun test app lib)
bun x biome check --diagnostic-level=error packages scripts
for g in acesso admin corretor correspondente titular perfil dono; do bun fidelity --group $g 2>&1 | grep reprovando; done
```

Expected: tudo passando, `0 reprovando` nos 7 grupos.

- [ ] **Step 2: Olhar três telas de verdade**

Abra no navegador (`bun dev` do site) a C01, a A09 e a B04 e compare com o print do alvo novo. Confirme que nada ficou cortado na largura de 1440px.

- [ ] **Step 3: Anotar no doc de ajustes e abrir a PR**

No `docs/ajustes-de-design-hub.md`, sob o item Geral 1: `**Feito na PR #N.** Escala moderada em tokens (texto-1…16, espaco-1…16), pen e CSS.`

```bash
git push -u origin feat/escala-hub
gh pr create --base main --title "feat(hub): type and spacing scale as tokens, larger type and tighter spacing"
```

O corpo da PR leva as trocas contadas na Task 6, a lista da Task 8 e a verificação do Step 1.
