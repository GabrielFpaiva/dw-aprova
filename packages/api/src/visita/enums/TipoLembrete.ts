export enum TipoLembrete {
	CONFIRMACAO = 'CONFIRMACAO',
	LEMBRETE_24H = 'LEMBRETE_24H',
	LEMBRETE_2H = 'LEMBRETE_2H',
	AVISO_ALTERACAO = 'AVISO_ALTERACAO',
	AVISO_CANCELAMENTO = 'AVISO_CANCELAMENTO',
}

/**
 * `ENVIADO` nasceu com o consumidor da fila, em 23/09. A versão original não o tinha porque
 * quem escreveu a fila não era quem enviava — o vocabulário de quem envia é de quem envia.
 *
 * `CANCELADO` e `ENVIADO` são os dois fins possíveis: o primeiro vem de remarcar ou cancelar
 * a visita, o segundo de a rotina ter processado o aviso. Nenhum volta para `PENDENTE`.
 */
export enum EstadoLembrete {
	PENDENTE = 'PENDENTE',
	CANCELADO = 'CANCELADO',
	ENVIADO = 'ENVIADO',
}
