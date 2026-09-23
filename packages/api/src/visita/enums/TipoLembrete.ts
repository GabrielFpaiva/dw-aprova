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
 * a visita, o segundo de a rotina ter terminado de processar o aviso. Nenhum volta atrás.
 *
 * `ENVIANDO` é o estado de trabalho, e existe por uma razão só: push não tem desfazer, então o
 * consumidor precisa tomar a linha para si **antes** de chamar o transporte. Se ele marcasse
 * direto como `ENVIADO`, uma queda entre a marcação e o envio perderia o aviso em silêncio —
 * a linha estaria fechada e a mensagem nunca teria saído. Com `ENVIANDO` e um prazo, a rodada
 * seguinte reconhece o abandonado e tenta de novo.
 */
export enum EstadoLembrete {
	PENDENTE = 'PENDENTE',
	ENVIANDO = 'ENVIANDO',
	CANCELADO = 'CANCELADO',
	ENVIADO = 'ENVIADO',
}
