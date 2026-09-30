export enum EstadoLead {
	NOVO = 'NOVO',
	CONTATO_PENDENTE = 'CONTATO_PENDENTE',
	CONTATO_REALIZADO = 'CONTATO_REALIZADO',
	EM_AVALIACAO = 'EM_AVALIACAO',
	RECUPERADO = 'RECUPERADO',
	SEM_POSSIBILIDADE = 'SEM_POSSIBILIDADE',
}

/**
 * Os estados em que o lead está na fila do Gerente (A02): o `SEM_POSSIBILIDADE` sai dela, e o corretor o
 * reabre na B02. Com a outra metade da régua — sem negociação viva —, é o que diz se o lead pode ser
 * enviado a um corretor e se o envio pode ser aceito (task 63).
 */
export const ESTADOS_NA_FILA_DO_GERENTE = [
	'NOVO',
	'CONTATO_PENDENTE',
	'CONTATO_REALIZADO',
	'EM_AVALIACAO',
	'RECUPERADO',
] as const satisfies readonly `${EstadoLead}`[]
