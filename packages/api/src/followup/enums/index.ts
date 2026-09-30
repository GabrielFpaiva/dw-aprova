/**
 * Por que o cliente entrou no follow-up mensal (decisão 13 da supertask de 29/09, task 71). Espelho de
 * `motivo_follow_up` no schema, na mesma ordem.
 */
export enum MotivoDoFollowUp {
	/** A análise de crédito voltou `RECUSADO` (task 65). */
	CREDITO_RECUSADO = 'CREDITO_RECUSADO',
	/** A análise de crédito voltou `CONDICIONADO` (task 65); a condição mora no processo. */
	CREDITO_CONDICIONADO = 'CREDITO_CONDICIONADO',
	/** O cancelamento da negociação marcado como desistência pelo valor da parcela. */
	DESISTENCIA_PELA_PARCELA = 'DESISTENCIA_PELA_PARCELA',
}

export enum EstadoDoFollowUp {
	ATIVO = 'ATIVO',
	ENCERRADO = 'ENCERRADO',
}

/** Como o follow-up acabou. Espelho de `encerramento_follow_up`. */
export enum EncerramentoDoFollowUp {
	/** O cliente não quer mais: o corretor encerra. */
	SEM_INTERESSE = 'SEM_INTERESSE',
	/** O cliente voltou a negociar — dito pelo corretor, ou visto pela API (processo ou negociação nova). */
	RETOMOU = 'RETOMOU',
}

/** O que o corretor registra no contato: o próximo em 30 dias, ou o fim. */
export enum DesfechoDoContato {
	PROXIMO = 'PROXIMO',
	SEM_INTERESSE = 'SEM_INTERESSE',
	RETOMOU = 'RETOMOU',
}
