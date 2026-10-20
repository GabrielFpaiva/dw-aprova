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
 * O que a leva pede para esta renda. Desde a reunião da noite de 29/09 (task 57), FGTS e as duas
 * certidões não são mais pedidos: a segunda leva só pede o extrato de quem tem renda informal, e
 * para a renda formal ela é vazia. Sem renda declarada, a primeira leva sai sem contracheque e a
 * segunda sai vazia: quem chama decide o que fazer com a renda pendente.
 */
export function exigencias(leva: Leva, renda: TipoRenda | null): Exigencia[] {
	if (leva === 'PRIMEIRA') {
		return [
			{ tipo: TipoDocumento.RG_CPF, quantidade: 1 },
			{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, quantidade: 1 },
			...(renda && FORMAL.has(renda) ? [{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }] : []),
		]
	}
	return renda && INFORMAL.has(renda) ? [{ tipo: TipoDocumento.EXTRATO_BANCARIO, quantidade: 1 }] : []
}

/** O que tem passo próprio na entrada do app: a identidade (pela Didit) e o comprovante de residência (a 05E). */
const PASSO_PROPRIO_NA_ENTRADA: ReadonlySet<TipoDocumento> = new Set([
	TipoDocumento.RG_CPF,
	TipoDocumento.COMPROVANTE_RESIDENCIA,
])

/**
 * A renda que a entrada do app pede: tudo da primeira leva menos o que tem passo próprio. Hoje, os contracheques;
 * quando a primeira leva pedir o extrato do informal (task 105), ele entra sozinho, sem lista copiada (o Gabriel, sobre
 * a #297, em 20/10).
 */
export function rendaDaEntrada(primeiraLeva: readonly Exigencia[]): Exigencia[] {
	return primeiraLeva.filter(e => !PASSO_PROPRIO_NA_ENTRADA.has(e.tipo))
}

/**
 * Quantos documentos de renda o app pede na entrada (task 29, frente 2): os da primeira leva (`rendaDaEntrada`), a
 * mesma régua do Hub. Hoje, formal e as duas rendas, 2; informal e sem renda, nenhum.
 */
export function documentosDeRendaNaEntrada(renda: TipoRenda | null): number {
	return rendaDaEntrada(exigencias('PRIMEIRA', renda)).reduce((soma, e) => soma + e.quantidade, 0)
}

/** O maior número que uma jornada pode ter contado: o limite do `restore` da `Jornada`. */
export const MAXIMO_DE_DOCUMENTOS_NA_ENTRADA = Math.max(
	...Object.values(TipoRenda).map(documentosDeRendaNaEntrada),
)

const LEVA: Partial<Record<TipoDocumento, Leva>> = {
	[TipoDocumento.RG_CPF]: 'PRIMEIRA',
	[TipoDocumento.COMPROVANTE_RESIDENCIA]: 'PRIMEIRA',
	[TipoDocumento.CONTRACHEQUE]: 'PRIMEIRA',
	[TipoDocumento.EXTRATO_BANCARIO]: 'SEGUNDA',
}

/**
 * Nenhum tipo pertence às duas levas. `null` é tipo fora da regra: carteira de trabalho ("quando
 * aplicável", 23/09), imposto de renda, comprovante de renda genérico e, desde a noite de 29/09
 * (task 57), FGTS e as certidões de nascimento e de estado civil. Aparece, não conta.
 */
export function levaDo(tipo: TipoDocumento): Leva | null {
	return LEVA[tipo] ?? null
}

/**
 * Os tipos que aparecem e não contam, mas se anexam: a carteira de trabalho ("quando aplicável",
 * 23/09) e, desde a noite de 29/09 (task 57), FGTS e as duas certidões. Imposto de renda e o
 * comprovante de renda genérico continuam recusados no anexo.
 */
const OPCIONAIS: ReadonlySet<TipoDocumento> = new Set([
	TipoDocumento.CARTEIRA_TRABALHO,
	TipoDocumento.FGTS,
	TipoDocumento.CERTIDAO_NASCIMENTO,
	TipoDocumento.CERTIDAO_ESTADO_CIVIL,
])

/** Os opcionais: não contam em leva nenhuma, mas se anexam (e a devolução deles se corrige). */
export function ehOpcional(tipo: TipoDocumento): boolean {
	return OPCIONAIS.has(tipo)
}

/** O que o corretor pode anexar: o que alguma leva pede e os opcionais. */
export function aceitaAnexo(tipo: TipoDocumento): boolean {
	return levaDo(tipo) !== null || ehOpcional(tipo)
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

/**
 * Para a task 03: o envio ao banco só sai com a segunda leva completa. Para a renda formal (e a não
 * declarada) a segunda leva é vazia e está completa sem nenhum documento (task 57).
 */
export function segundaLevaCompleta(
	renda: TipoRenda | null,
	documentos: readonly Documento[],
	negociacaoId: string,
): boolean {
	return oQueFalta(exigencias('SEGUNDA', renda), documentos, negociacaoId).length === 0
}
