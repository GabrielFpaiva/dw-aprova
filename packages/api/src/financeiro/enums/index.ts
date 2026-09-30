/**
 * O pós-conformidade de uma negociação (decisão 10 da supertask de 29/09, task 68):
 *
 * AGUARDANDO_PREFEITURA → PREFEITURA_PAGOU → NOTA_EMITIDA → PAGAMENTO_EFETUADO → ENCERRADO
 *
 * Um caminho só, sem volta nem pulo. Nasce `AGUARDANDO_PREFEITURA` quando o processo da negociação
 * chega a `CONFORME` (`RegistrarRetorno`).
 */
export enum EtapaFinanceiro {
	AGUARDANDO_PREFEITURA = 'AGUARDANDO_PREFEITURA',
	PREFEITURA_PAGOU = 'PREFEITURA_PAGOU',
	/** Com número, data e valor da nota. O PDF dela entra na task 69. */
	NOTA_EMITIDA = 'NOTA_EMITIDA',
	/** Com data, valor e forma do pagamento. */
	PAGAMENTO_EFETUADO = 'PAGAMENTO_EFETUADO',
	ENCERRADO = 'ENCERRADO',
}

/** Em ordem: a próxima de cada etapa é a seguinte da lista. */
export const ORDEM_DO_FINANCEIRO: readonly EtapaFinanceiro[] = [
	EtapaFinanceiro.AGUARDANDO_PREFEITURA,
	EtapaFinanceiro.PREFEITURA_PAGOU,
	EtapaFinanceiro.NOTA_EMITIDA,
	EtapaFinanceiro.PAGAMENTO_EFETUADO,
	EtapaFinanceiro.ENCERRADO,
]

/** Como o pagamento chegou. Lista fechada (Claude): cresce quando aparecer uma forma que não cabe. */
export enum FormaDePagamento {
	PIX = 'PIX',
	TRANSFERENCIA = 'TRANSFERENCIA',
	BOLETO = 'BOLETO',
	CHEQUE = 'CHEQUE',
}
