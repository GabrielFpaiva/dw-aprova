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

const CAMPOS = ['fontSize', 'gap', 'padding'] as const
type Campo = (typeof CAMPOS)[number]

const tabelaDo = (campo: Campo) => (campo === 'fontSize' ? DE_TEXTO : DE_ESPACO)

/** O que cada campo vira, ou `undefined` se fica como está. */
function trocar(campo: Campo, valor: unknown): unknown {
	const tabela = tabelaDo(campo)
	if (typeof valor === 'number') return tabela.get(valor)
	if (campo === 'padding' && Array.isArray(valor) && valor.some(v => typeof v === 'number' && tabela.has(v)))
		return valor.map(v => (typeof v === 'number' ? (tabela.get(v) ?? v) : v))
	return undefined
}

function contar(campo: Campo, valor: unknown): number {
	const tabela = tabelaDo(campo)
	const itens = Array.isArray(valor) && campo === 'padding' ? valor : [valor]
	return itens.filter(v => typeof v === 'number' && tabela.has(v)).length
}

export function tokenizarPen(doc: Pen): number {
	let trocas = 0
	andar(doc.children, no => {
		for (const campo of CAMPOS) {
			if (!(campo in no)) continue
			const novo = trocar(campo, no[campo])
			if (novo === undefined) continue
			trocas += contar(campo, no[campo])
			no[campo] = novo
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
