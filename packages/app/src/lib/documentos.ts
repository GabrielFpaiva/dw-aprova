import type { ItemDosMeusDocumentos } from '../api/tipos'

/**
 * O nome de cada tipo na 20.1. A lista vem da API, e o app só dá o nome: o que cada leva pede muda do lado de lá (a
 * #297, task 105, troca o extrato do informal pela certidão e pelo FGTS), e a tela não fixa tipo nenhum.
 */
const ROTULOS: Record<string, string> = {
	RG_CPF: 'Documento de identidade',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	CONTRACHEQUE: 'Contracheque',
	EXTRATO_BANCARIO: 'Extrato bancário',
	CERTIDAO_NASCIMENTO: 'Certidão de nascimento',
	CERTIDAO_ESTADO_CIVIL: 'Certidão de estado civil',
	FGTS: 'Extrato do FGTS',
	CARTEIRA_TRABALHO: 'Carteira de trabalho',
	IMPOSTO_RENDA: 'Declaração de imposto de renda',
	COMPROVANTE_RENDA: 'Comprovante de renda',
}

/** Tipo novo da API cai em "Documento" (Review Focus 4): nunca uma linha sem nome. */
export const rotuloDoTipo = (tipo: string): string => ROTULOS[tipo] ?? 'Documento'

/** Sem o motivo do revisor (spec da 31): o corretor explica. */
export const TEXTO_DA_SITUACAO: Record<ItemDosMeusDocumentos['situacao'], string> = {
	FALTA: 'Falta enviar',
	EM_REVISAO: 'Em revisão',
	APROVADO: 'Aprovado',
	DEVOLVIDO: 'Precisa enviar de novo',
}

export type AcaoDoItem = 'ENVIAR' | 'ENVIAR_DE_NOVO' | 'CORRETOR'

/**
 * O que a linha oferece. O que falta ou voltou vai pelo app, a não ser que a API diga que vai pelo corretor
 * (`enviaPeloApp`, ruling I8: a identidade foi conferida pelo rosto contra aquele documento). Em revisão ou aprovado,
 * nada.
 */
export function acaoDoItem(item: ItemDosMeusDocumentos): AcaoDoItem | null {
	if (item.situacao !== 'FALTA' && item.situacao !== 'DEVOLVIDO') return null
	if (!item.enviaPeloApp) return 'CORRETOR'
	return item.situacao === 'DEVOLVIDO' ? 'ENVIAR_DE_NOVO' : 'ENVIAR'
}
