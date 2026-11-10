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
	/**
	 * A jornada está em EM_ANALISE: o cliente já enviou. Não entra no predicado; só decide se a pré-análise **nasce**
	 * (`decidirPreAnalise`, E-4: nasce no primeiro envio).
	 */
	jornadaEmAnalise: boolean
}

/**
 * Aberta se e só se há documento aguardando, sem negociação com correspondente, sem processo e sem recusa (E-4). A
 * jornada em EM_ANALISE não entra: a linha que já existe reabre e encerra por isto em qualquer estado da jornada.
 */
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
 * O que a reavaliação faz com a pré-análise gravada, dado o predicado (`deveEstarAberta`), se o correspondente que
 * ela tinha segue na fila (ativo, disponível e correspondente, a régua da sinalização) e se a jornada está em
 * EM_ANALISE.
 *
 * - Sem linha, abre só com o predicado verdadeiro **e** a jornada em EM_ANALISE: a pré-análise nasce no primeiro
 *   envio (E-4). O RG que a identidade deixa aguardando antes do envio não dá alcance ao correspondente (LGPD). O
 *   cliente que já estava em EM_ANALISE no deploy ganha a linha na próxima escrita (E-13). Em qualquer outro caso,
 *   nada: não se grava pré-análise que nunca abriu.
 * - Aberta com correspondente e o predicado verdadeiro, nada.
 * - Aberta órfã e o predicado verdadeiro, tenta dar dono (E-3: a atribuição é tentada de novo a cada reavaliação; a
 *   E-3b acrescenta a atribuição à mão pelo Gerente). Sem ninguém disponível, segue órfã.
 * - Encerrada e o predicado verdadeiro, reabre com o mesmo se ele segue na fila; senão (ou se ela encerrou órfã),
 *   escolhe de novo.
 */
export function decidirPreAnalise(
	atual: { aberta: boolean; correspondenteId: string | null } | null,
	deveEstarAberta: boolean,
	oMesmoSegue: boolean,
	jornadaEmAnalise: boolean,
): DecisaoDaPreAnalise {
	if (atual === null) return deveEstarAberta && jornadaEmAnalise ? 'ABRIR' : 'NADA'
	if (atual.aberta) {
		if (!deveEstarAberta) return 'ENCERRAR'
		return atual.correspondenteId === null ? 'ATRIBUIR_ORFA' : 'NADA'
	}
	if (!deveEstarAberta) return 'NADA'
	return atual.correspondenteId !== null && oMesmoSegue ? 'REABRIR_COM_O_MESMO' : 'REABRIR_ESCOLHENDO'
}
