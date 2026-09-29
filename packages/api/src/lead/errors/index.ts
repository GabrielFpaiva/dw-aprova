export type DomainErrors = 'TRANSICAO_INVALIDA' | 'MOTIVO_OBRIGATORIO' | 'LIBERACAO_EXIGE_MOTIVO'

export type ApplicationErrors =
	| 'LEAD_NAO_ENCONTRADO'
	| 'LEAD_JA_ABERTO'
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'JORNADA_NAO_BLOQUEADA'
	| 'JORNADA_NAO_ENCONTRADA'
	/** O cliente já tem negociação viva: lead para ele travaria a venda em andamento. */
	| 'CLIENTE_EM_NEGOCIACAO'
	/** O "Tentar de novo" sem consulta pendente: ela já respondeu, ou o lead não está mais vivo. */
	| 'CONSULTA_NAO_PENDENTE'
	/** Sem bureau configurado não há consulta a repetir: a liberação manual é o caminho. */
	| 'BUREAU_NAO_CONFIGURADO'
