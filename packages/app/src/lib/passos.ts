import type { Jornada } from '../api/tipos'

/** Os documentos de renda que a entrada pede, cada um na sua tela: contracheque na 05C, extrato na 05D (#297). */
export type DocumentoDaRenda = 'CONTRACHEQUE' | 'EXTRATO_BANCARIO'

export type PassoDosDocumentos = 'devolvidos' | DocumentoDaRenda | 'comprovante' | 'resumo'

/** A ordem do desenho (#306): com as duas rendas, a 05C e depois a 05D. */
const ORDEM_DA_RENDA: readonly DocumentoDaRenda[] = ['CONTRACHEQUE', 'EXTRATO_BANCARIO']

/** Quantos de cada a entrada pede, como no desenho ("Seus dois últimos contracheques", "Seu extrato bancário"). */
const QUANTIDADE: Record<DocumentoDaRenda, number> = { CONTRACHEQUE: 2, EXTRATO_BANCARIO: 1 }

const COM_CARTEIRA = new Set(['FORMAL', 'FORMAL_E_INFORMAL'])
const SEM_CARTEIRA = new Set(['INFORMAL', 'FORMAL_E_INFORMAL'])

/**
 * O que falta da renda, por tipo. A API de antes do `faltamDaRenda` só tem o contador, que é o dos contracheques
 * (frente 2).
 */
function faltam(j: Jornada): { tipo: string; faltam: number }[] {
	if (j.faltamDaRenda) return j.faltamDaRenda
	const n = j.documentosExigidos - j.documentosEnviados
	return n > 0 ? [{ tipo: 'CONTRACHEQUE', faltam: n }] : []
}

const faltamDo = (j: Jornada, tipo: DocumentoDaRenda) => faltam(j).find(f => f.tipo === tipo)?.faltam ?? 0

/**
 * O passo dentro dos documentos, pelos campos do `GET /jornada` (spec da frente 4: a API diz a tela, o app escolhe o
 * passo dentro dela): os devolvidos (05I), a renda que falta (05C ou 05D), o comprovante (05E) e o resumo (05F).
 */
export function passoDosDocumentos(j: Jornada): PassoDosDocumentos {
	if ((j.devolvidos ?? []).length > 0) return 'devolvidos'
	const daRenda = ORDEM_DA_RENDA.find(tipo => faltamDo(j, tipo) > 0)
	if (daRenda) return daRenda
	if (!j.comprovanteEnviado) return 'comprovante'
	return 'resumo'
}

/** A barra "N de M enviados": a identidade (já confirmada), a renda da entrada e o comprovante. */
export function progressoDosDocumentos(j: Jornada): { enviados: number; total: number } {
	const faltamDaRenda = faltam(j).reduce((soma, f) => soma + f.faltam, 0)
	return {
		enviados: 1 + Math.max(j.documentosExigidos - faltamDaRenda, 0) + (j.comprovanteEnviado ? 1 : 0),
		total: j.documentosExigidos + 2,
	}
}

const NOME_DAS_VAGAS: Record<DocumentoDaRenda, string[]> = {
	CONTRACHEQUE: ['Contracheque mais recente', 'Contracheque anterior'],
	EXTRATO_BANCARIO: ['Extrato bancário'],
}

/** As vagas da 05C ou da 05D: as primeiras vão como enviadas, as que faltam como "Enviar". */
export function vagasDaRenda(tipo: DocumentoDaRenda, j: Jornada): { nome: string; enviado: boolean }[] {
	const enviados = QUANTIDADE[tipo] - faltamDo(j, tipo)
	return NOME_DAS_VAGAS[tipo].map((nome, i) => ({ nome, enviado: i < enviados }))
}

/**
 * Os documentos de renda desta renda, na ordem do desenho. O extrato só entra quando a entrada o pede: antes da #297 o
 * informal não manda documento de renda (`documentosExigidos` não conta extrato nenhum).
 */
export function rendaDaJornada(j: Jornada): DocumentoDaRenda[] {
	const comCarteira = Boolean(j.tipoRenda && COM_CARTEIRA.has(j.tipoRenda))
	const contracheques = comCarteira ? QUANTIDADE.CONTRACHEQUE : 0
	const extrato =
		Boolean(j.tipoRenda && SEM_CARTEIRA.has(j.tipoRenda)) &&
		(faltamDo(j, 'EXTRATO_BANCARIO') > 0 || j.documentosExigidos > contracheques)
	return ORDEM_DA_RENDA.filter(t => (t === 'CONTRACHEQUE' ? comCarteira : extrato))
}

/**
 * A seta dentro dos documentos: o passo de antes, na ordem 05B → renda → 05E → 05F. O comprovante já enviado não se
 * manda de novo, então o resumo volta à última renda (ou à 05B, sem documento de renda), como o comprovante.
 */
export function anteriorDosDocumentos(
	passo: Exclude<PassoDosDocumentos, 'devolvidos'>,
	j: Jornada,
): 'renda' | DocumentoDaRenda {
	const renda = rendaDaJornada(j)
	const ate = passo === 'comprovante' || passo === 'resumo' ? renda.length : renda.indexOf(passo)
	return renda[ate - 1] ?? 'renda'
}

export type LinhaDoResumo = { nome: string; situacao: string; icone: 'identidade' | 'documento' | 'casa' }

/** As linhas da 05F (`IZFI6`; sem carteira, `toWmL`). */
export function linhasDoResumo(j: Jornada): LinhaDoResumo[] {
	const renda = rendaDaJornada(j)
	return [
		{ nome: 'Documento de identidade', situacao: 'Confirmado', icone: 'identidade' },
		...(renda.includes('CONTRACHEQUE')
			? [
					{
						nome: 'Contracheques',
						situacao: `${QUANTIDADE.CONTRACHEQUE} enviados`,
						icone: 'documento' as const,
					},
				]
			: []),
		...(renda.includes('EXTRATO_BANCARIO')
			? [{ nome: 'Extrato bancário', situacao: 'Enviado', icone: 'documento' as const }]
			: []),
		{ nome: 'Comprovante de residência', situacao: 'Enviado', icone: 'casa' },
	]
}
