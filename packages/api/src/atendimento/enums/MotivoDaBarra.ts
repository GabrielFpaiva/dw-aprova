/**
 * Só curiosidade barra (D-14). Renda acima do teto, restrição no nome, renda baixa, falta de FGTS e autônomo não
 * barram: viram lead, e por isso não existem aqui.
 */
export enum MotivoDaBarra {
	SO_OLHANDO = 'SO_OLHANDO',
	SEM_PLANO_EM_12_MESES = 'SEM_PLANO_EM_12_MESES',
	/** Não respondeu a qualificação depois de duas tentativas. */
	SEM_RESPOSTA_DA_QUALIFICACAO = 'SEM_RESPOSTA_DA_QUALIFICACAO',
}
