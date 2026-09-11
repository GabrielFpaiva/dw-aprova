export enum TipoSolicitacao {
	TROCA_DE_UNIDADE = 'TROCA_DE_UNIDADE',
	CANCELAMENTO = 'CANCELAMENTO',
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
