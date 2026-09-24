export enum ResultadoConsulta {
	LIBERADO = 'LIBERADO',
	BLOQUEADO = 'BLOQUEADO',
	/** O bureau não respondeu. Não é veredito: a rotina reconsulta. */
	FALHOU = 'FALHOU',
}
