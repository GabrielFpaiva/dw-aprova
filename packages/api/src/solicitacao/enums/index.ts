export enum TipoSolicitacao {
	TROCA_DE_UNIDADE = 'TROCA_DE_UNIDADE',
	CANCELAMENTO = 'CANCELAMENTO',
	/**
	 * O "Pedir ao admin" da B09: o acesso do corretor àquele processo já expirou, e ele
	 * pede de volta. Reusa esta fila em vez de abrir uma segunda — o mesmo valor que a
	 * migration 0010 já soma ao enum do Postgres.
	 */
	LIBERACAO_DE_ACESSO = 'LIBERACAO_DE_ACESSO',
}

export enum EstadoSolicitacao {
	PENDENTE = 'PENDENTE',
	APROVADA = 'APROVADA',
	RECUSADA = 'RECUSADA',
	/** Desistência do próprio solicitante, sem passar pelo administrador. */
	CANCELADA = 'CANCELADA',
}

export const ESTADOS_DECIDIDOS: ReadonlySet<EstadoSolicitacao> = new Set([
	EstadoSolicitacao.APROVADA,
	EstadoSolicitacao.RECUSADA,
	EstadoSolicitacao.CANCELADA,
])
