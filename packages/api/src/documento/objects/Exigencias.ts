import { TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'

/**
 * Os documentos chegam em duas levas (ata de 22/09): a primeira antes da simulação, a segunda depois,
 * junto com os formulários. Spec `2026-09-28-documentos-em-duas-levas-design.md`.
 */
export type Leva = 'PRIMEIRA' | 'SEGUNDA'

export interface Exigencia {
	tipo: TipoDocumento
	quantidade: number
}

const FORMAL: ReadonlySet<TipoRenda> = new Set([TipoRenda.FORMAL, TipoRenda.FORMAL_E_INFORMAL])
const INFORMAL: ReadonlySet<TipoRenda> = new Set([TipoRenda.INFORMAL, TipoRenda.FORMAL_E_INFORMAL])

/**
 * O que a leva pede para esta renda. As duas certidões são pedidas sempre (22/09). Sem renda
 * declarada, a primeira leva sai sem contracheque: quem chama decide o que fazer com a renda pendente.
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

/**
 * Nenhum tipo pertence às duas levas. `null` é tipo fora da regra: carteira de trabalho ("quando
 * aplicável", 23/09), imposto de renda e comprovante de renda genérico. Aparece, não conta.
 */
export function levaDo(tipo: TipoDocumento): Leva | null {
	return LEVA[tipo] ?? null
}

/**
 * "Chegou" é o arquivo que ninguém recusou. `ENVIANDO` ainda não chegou; `DEVOLVIDO` e `ABANDONADO`
 * não ocupam a vaga do tipo.
 */
const CHEGOU: ReadonlySet<SituacaoDocumento> = new Set([
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
])

/**
 * Quanto falta de cada exigência. Contam os documentos da própria negociação e os do onboarding
 * (`negociacaoId` nulo), que são do mesmo cliente e chegaram antes de existir negociação. De
 * negociação anterior do cliente, não: a leva é desta venda.
 *
 * Recebe os documentos, e não um repositório: a regra é leitura pura, e o teste não precisa de banco.
 */
export function oQueFalta(
	exigidas: readonly Exigencia[],
	documentos: readonly Documento[],
	negociacaoId: string,
): { tipo: TipoDocumento; faltam: number }[] {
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

/** Para a task 03: o envio ao banco só sai com a segunda leva completa. */
export function segundaLevaCompleta(
	renda: TipoRenda | null,
	documentos: readonly Documento[],
	negociacaoId: string,
): boolean {
	return oQueFalta(exigencias('SEGUNDA', renda), documentos, negociacaoId).length === 0
}
