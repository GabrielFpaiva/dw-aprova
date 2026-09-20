export enum EstadoVisita {
	AGENDADA = 'AGENDADA',
	REALIZADA = 'REALIZADA',
	NAO_COMPARECEU = 'NAO_COMPARECEU',
	CANCELADA = 'CANCELADA',
}

/**
 * Os três desfechos. Todos exigem `encerradaEm`, como `restore()` cobra — visita terminal
 * sem data de encerramento é linha que nenhuma transição desta entidade produz.
 */
export const ESTADOS_TERMINAIS: ReadonlySet<EstadoVisita> = new Set([
	EstadoVisita.REALIZADA,
	EstadoVisita.NAO_COMPARECEU,
	EstadoVisita.CANCELADA,
])
