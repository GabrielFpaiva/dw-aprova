import type { ItemDosMeusDocumentos } from '../api/tipos'
import type { TomDoDocumento } from '../ui/ItemDeDocumento'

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

const TOM: Record<ItemDosMeusDocumentos['situacao'], TomDoDocumento> = {
	FALTA: 'falta',
	DEVOLVIDO: 'devolvido',
	EM_REVISAO: 'revisao',
	APROVADO: 'aprovado',
}

/** A situação que o app não conhece (a API à frente) vira um texto neutro, nunca uma linha quebrada (revisar-pr §4). */
export const textoDaSituacao = (situacao: string): string =>
	TEXTO_DA_SITUACAO[situacao as ItemDosMeusDocumentos['situacao']] ?? 'Em andamento'

/** O tom da linha; a situação desconhecida fica com o de "em revisão", que não pede nada. */
export const tomDaSituacao = (situacao: string): TomDoDocumento =>
	TOM[situacao as ItemDosMeusDocumentos['situacao']] ?? 'revisao'

export type AcaoDoItem = 'ENVIAR' | 'ENVIAR_DE_NOVO' | 'CORRETOR' | 'REENVIAR'

/**
 * O que a linha oferece. O que falta ou voltou vai pelo app, a não ser que a API diga que vai pelo corretor
 * (`enviaPeloApp`, ruling I8: a identidade foi conferida pelo rosto contra aquele documento). Em revisão ou aprovado,
 * nada.
 *
 * Na consulta (sem negociação, task 119 C-C3) nada se envia por aqui nem se fala com o corretor: o devolvido reenvia pela
 * pré-aprovação (`REENVIAR`), e o resto não tem ação.
 */
export function acaoDoItem(item: ItemDosMeusDocumentos, consulta = false): AcaoDoItem | null {
	if (consulta) return item.situacao === 'DEVOLVIDO' ? 'REENVIAR' : null
	if (item.situacao !== 'FALTA' && item.situacao !== 'DEVOLVIDO') return null
	if (!item.enviaPeloApp) return 'CORRETOR'
	return item.situacao === 'DEVOLVIDO' ? 'ENVIAR_DE_NOVO' : 'ENVIAR'
}
