import { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'

/**
 * Os documentos chegam em duas levas (ata de 22/09): a primeira antes da análise de crédito, a segunda
 * depois, junto com os formulários. Spec `2026-09-28-documentos-em-duas-levas-design.md`, revista pela
 * `2026-10-19-task-105-levas-e-aprovacao-dos-documentos-design.md`.
 */
export type Leva = 'PRIMEIRA' | 'SEGUNDA'

export interface Exigencia {
	tipo: TipoDocumento
	quantidade: number
}

/** O que do cliente decide as levas: a renda (contracheque, extrato e FGTS) e o estado civil (a certidão). */
export interface PerfilDoCliente {
	renda: TipoRenda | null
	estadoCivil: EstadoCivil | null
}

const FORMAL: ReadonlySet<TipoRenda> = new Set([TipoRenda.FORMAL, TipoRenda.FORMAL_E_INFORMAL])
const INFORMAL: ReadonlySet<TipoRenda> = new Set([TipoRenda.INFORMAL, TipoRenda.FORMAL_E_INFORMAL])

/**
 * A certidão que a segunda leva pede (task 105). A união estável pede a de nascimento: o estado civil
 * legal segue solteiro, e a declaração da união, quando o banco pedir, vai como documento personalizado.
 */
export function certidaoDo(estadoCivil: EstadoCivil): TipoDocumento {
	return estadoCivil === EstadoCivil.SOLTEIRO || estadoCivil === EstadoCivil.UNIAO_ESTAVEL
		? TipoDocumento.CERTIDAO_NASCIMENTO
		: TipoDocumento.CERTIDAO_ESTADO_CIVIL
}

/**
 * O que a leva pede para este cliente (task 105, 19/10, que revê a task 57). A primeira: identidade,
 * residência, os dois contracheques de quem tem carteira assinada e o extrato de quem tem renda informal.
 * A segunda: a certidão do estado civil e o FGTS de quem tem carteira assinada. Sem renda declarada, a
 * primeira sai sem documento de renda; sem estado civil, a segunda sai sem certidão: quem chama decide o
 * que fazer com o dado pendente.
 */
export function exigencias(leva: Leva, perfil: PerfilDoCliente): Exigencia[] {
	const { renda, estadoCivil } = perfil
	const formal = renda !== null && FORMAL.has(renda)
	if (leva === 'PRIMEIRA') {
		return [
			{ tipo: TipoDocumento.RG_CPF, quantidade: 1 },
			{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, quantidade: 1 },
			...(formal ? [{ tipo: TipoDocumento.CONTRACHEQUE, quantidade: 2 }] : []),
			...(renda && INFORMAL.has(renda) ? [{ tipo: TipoDocumento.EXTRATO_BANCARIO, quantidade: 1 }] : []),
		]
	}
	return [
		...(estadoCivil ? [{ tipo: certidaoDo(estadoCivil), quantidade: 1 }] : []),
		...(formal ? [{ tipo: TipoDocumento.FGTS, quantidade: 1 }] : []),
	]
}

/** O que tem passo próprio na entrada do app: a identidade (no celular) e o comprovante de residência (a 05E). */
const PASSO_PROPRIO_NA_ENTRADA: ReadonlySet<TipoDocumento> = new Set([
	TipoDocumento.RG_CPF,
	TipoDocumento.COMPROVANTE_RESIDENCIA,
])

/**
 * A renda que a entrada do app pede: tudo da primeira leva menos o que tem passo próprio. Com a task 105, os
 * contracheques de quem tem carteira assinada e o extrato de quem tem renda informal, sem lista copiada (o Gabriel,
 * sobre a #297, em 20/10).
 */
export function rendaDaEntrada(primeiraLeva: readonly Exigencia[]): Exigencia[] {
	return primeiraLeva.filter(e => !PASSO_PROPRIO_NA_ENTRADA.has(e.tipo))
}

/**
 * Quantos documentos de renda o app pede na entrada (task 29, frente 2): os da primeira leva (`rendaDaEntrada`), a
 * mesma régua do Hub. Formal, 2; informal, 1 (o extrato); as duas, 3; sem renda, nenhum. O estado civil não muda a
 * primeira leva.
 */
export function documentosDeRendaNaEntrada(renda: TipoRenda | null): number {
	return rendaDaEntrada(exigencias('PRIMEIRA', { renda, estadoCivil: null })).reduce(
		(soma, e) => soma + e.quantidade,
		0,
	)
}

/** O maior número que uma jornada pode ter contado: o limite do `restore` da `Jornada`. */
export const MAXIMO_DE_DOCUMENTOS_NA_ENTRADA = Math.max(
	...Object.values(TipoRenda).map(documentosDeRendaNaEntrada),
)

const LEVA: Partial<Record<TipoDocumento, Leva>> = {
	[TipoDocumento.RG_CPF]: 'PRIMEIRA',
	[TipoDocumento.COMPROVANTE_RESIDENCIA]: 'PRIMEIRA',
	[TipoDocumento.CONTRACHEQUE]: 'PRIMEIRA',
	[TipoDocumento.EXTRATO_BANCARIO]: 'PRIMEIRA',
	[TipoDocumento.CERTIDAO_NASCIMENTO]: 'SEGUNDA',
	[TipoDocumento.CERTIDAO_ESTADO_CIVIL]: 'SEGUNDA',
	[TipoDocumento.FGTS]: 'SEGUNDA',
}

/**
 * Nenhum tipo pertence às duas levas. `null` é tipo fora da regra: carteira de trabalho ("quando
 * aplicável", 23/09), imposto de renda, comprovante de renda genérico e o personalizado (task 89).
 */
export function levaDo(tipo: TipoDocumento): Leva | null {
	return LEVA[tipo] ?? null
}

/**
 * Se tudo o que falta é da segunda leva (review do Codex na #297): o próximo passo do corretor fala dela por isto, e
 * não pela etapa. Recebe o que a leitura devolve, com `RENDA` e `ESTADO_CIVIL`, que não são de leva nenhuma.
 */
export function soDaSegundaLeva(faltam: readonly string[]): boolean {
	return faltam.length > 0 && faltam.every(t => levaDo(t as TipoDocumento) === 'SEGUNDA')
}

/**
 * Os tipos que aparecem e não contam, mas se anexam: a carteira de trabalho ("quando aplicável",
 * 23/09). FGTS e as certidões foram opcionais da task 57 até a 105, que os pôs na segunda leva. Imposto
 * de renda e o comprovante de renda genérico continuam recusados no anexo.
 */
const OPCIONAIS: ReadonlySet<TipoDocumento> = new Set([TipoDocumento.CARTEIRA_TRABALHO])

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

/** "Aprovado" é o arquivo que o correspondente conferiu (task 105). Não volta atrás (`Documento`). */
const APROVADO: ReadonlySet<SituacaoDocumento> = new Set([SituacaoDocumento.APROVADO])

/**
 * Quanto falta de cada exigência, contando os documentos nas `situacoes`. Contam os da própria
 * negociação e os do onboarding (`negociacaoId` nulo), que são do mesmo cliente e chegaram antes de
 * existir negociação. De negociação anterior do cliente, não: a leva é desta venda.
 *
 * Recebe os documentos, e não um repositório: a regra é leitura pura, e o teste não precisa de banco.
 */
function faltamNas(
	situacoes: ReadonlySet<SituacaoDocumento>,
	exigidas: readonly Exigencia[],
	documentos: readonly Documento[],
	negociacaoId: string,
): { tipo: TipoDocumento; faltam: number }[] {
	const contados = new Map<TipoDocumento, number>()
	for (const d of documentos) {
		if (!situacoes.has(d.situacao)) continue
		if (d.negociacaoId !== null && d.negociacaoId.value !== negociacaoId) continue
		contados.set(d.tipo, (contados.get(d.tipo) ?? 0) + 1)
	}
	return exigidas
		.map(e => ({ tipo: e.tipo, faltam: Math.max(e.quantidade - (contados.get(e.tipo) ?? 0), 0) }))
		.filter(f => f.faltam > 0)
}

/** Quanto falta chegar de cada exigência: o que ninguém recusou conta, revisado ou não. */
export function oQueFalta(
	exigidas: readonly Exigencia[],
	documentos: readonly Documento[],
	negociacaoId: string,
): { tipo: TipoDocumento; faltam: number }[] {
	return faltamNas(CHEGOU, exigidas, documentos, negociacaoId)
}

/**
 * Quanto falta aprovar de cada exigência (task 105): só o aprovado conta. É a trava da análise de
 * crédito, do aceite e do envio ao banco; a sinalização segue com `oQueFalta`, porque o correspondente
 * só recebe o processo depois dela.
 */
export function oQueFaltaAprovar(
	exigidas: readonly Exigencia[],
	documentos: readonly Documento[],
	negociacaoId: string,
): { tipo: TipoDocumento; faltam: number }[] {
	return faltamNas(APROVADO, exigidas, documentos, negociacaoId)
}

/** Se a segunda leva chegou inteira (task 03): o envio ao banco espera por ela. */
export function segundaLevaCompleta(
	perfil: PerfilDoCliente,
	documentos: readonly Documento[],
	negociacaoId: string,
): boolean {
	return oQueFalta(exigencias('SEGUNDA', perfil), documentos, negociacaoId).length === 0
}

/**
 * Os tipos que ainda faltam para a negociação andar, um por item ainda que faltem dois. `chegados`: quantos de cada
 * tipo ninguém recusou. `RENDA` vem primeiro sem a renda declarada; na assinatura entra a segunda leva, com
 * `ESTADO_CIVIL` antes quando não foi declarado.
 */
export function tiposQueFaltam(
	perfil: PerfilDoCliente,
	chegados: ReadonlyMap<string, number>,
	naAssinatura: boolean,
): string[] {
	const documentos = [
		...exigencias('PRIMEIRA', perfil),
		...(naAssinatura ? exigencias('SEGUNDA', perfil) : []),
	]
		.filter(e => (chegados.get(e.tipo) ?? 0) < e.quantidade)
		.map(e => e.tipo as string)
	return [
		...(perfil.renda === null ? ['RENDA'] : []),
		...(naAssinatura && perfil.estadoCivil === null ? ['ESTADO_CIVIL'] : []),
		...documentos,
	]
}
