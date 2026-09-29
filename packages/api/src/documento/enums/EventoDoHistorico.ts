/**
 * O que a B09 conta na linha do tempo de um documento (task 14). É a leitura da trilha
 * (`evento_auditoria`), não um estado: `objects/HistoricoDoDocumento.ts` diz qual ação vira qual.
 */
export enum EventoDoHistorico {
	/** O cliente mandou pelo app (onboarding). */
	ENVIADO_NO_APP = 'ENVIADO_NO_APP',
	/** O corretor anexou, e o documento foi para a revisão. */
	ANEXADO = 'ANEXADO',
	APROVADO = 'APROVADO',
	/** O correspondente devolveu, com o motivo. */
	CORRECAO_SOLICITADA = 'CORRECAO_SOLICITADA',
	/** O envio não terminou: recolhido pela rotina, ou descartado por um anexo novo. */
	ABANDONADO = 'ABANDONADO',
	ABERTO = 'ABERTO',
	BAIXADO = 'BAIXADO',
}
