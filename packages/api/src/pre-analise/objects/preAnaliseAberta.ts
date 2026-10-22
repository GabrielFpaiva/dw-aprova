/**
 * O que decide se a pré-análise do cliente está aberta (E-4). Quem lê estes fatos é só `fatosDaPreAnalise`.
 */
export interface FatosDaPreAnalise {
	/** Algum documento do onboarding (sem negociação, origem app) aguardando revisão. */
	documentoAguardando: boolean
	/** A negociação ativa do cliente já tem correspondente: os documentos são dele por ela, sem alcance duplo. */
	negociacaoComCorrespondente: boolean
	/** O cliente tem processo aberto (vivo): a análise segue no processo. */
	processoAberto: boolean
	jornadaRecusada: boolean
}

/** Aberta se e só se há documento aguardando, sem negociação com correspondente, sem processo e sem recusa (E-4). */
export function preAnaliseAberta(fatos: FatosDaPreAnalise): boolean {
	return (
		fatos.documentoAguardando &&
		!fatos.negociacaoComCorrespondente &&
		!fatos.processoAberto &&
		!fatos.jornadaRecusada
	)
}

export type DecisaoDaPreAnalise =
	| 'ABRIR'
	| 'REABRIR_COM_O_MESMO'
	| 'REABRIR_ESCOLHENDO'
	| 'ATRIBUIR_ORFA'
	| 'ENCERRAR'
	| 'NADA'

/**
 * O que a reavaliação faz com a pré-análise gravada, dado o predicado (`deveEstarAberta`) e se o correspondente que
 * ela tinha segue na fila (ativo, disponível e correspondente, a régua da sinalização).
 *
 * - Sem linha e o predicado verdadeiro, abre (E-4, E-13); sem linha e falso, nada: não se grava pré-análise que nunca
 *   abriu.
 * - Aberta com correspondente e o predicado verdadeiro, nada.
 * - Aberta órfã e o predicado verdadeiro, tenta dar dono (E-3: a atribuição é tentada de novo a cada reavaliação; a
 *   E-3b só acrescenta a entrada no rodízio). Sem ninguém disponível, segue órfã.
 * - Encerrada e o predicado verdadeiro, reabre com o mesmo se ele segue na fila; senão (ou se ela encerrou órfã),
 *   escolhe de novo.
 */
export function decidirPreAnalise(
	atual: { aberta: boolean; correspondenteId: string | null } | null,
	deveEstarAberta: boolean,
	oMesmoSegue: boolean,
): DecisaoDaPreAnalise {
	if (atual === null) return deveEstarAberta ? 'ABRIR' : 'NADA'
	if (atual.aberta) {
		if (!deveEstarAberta) return 'ENCERRAR'
		return atual.correspondenteId === null ? 'ATRIBUIR_ORFA' : 'NADA'
	}
	if (!deveEstarAberta) return 'NADA'
	return atual.correspondenteId !== null && oMesmoSegue ? 'REABRIR_COM_O_MESMO' : 'REABRIR_ESCOLHENDO'
}
