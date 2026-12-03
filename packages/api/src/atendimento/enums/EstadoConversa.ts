/** Os estados da conversa (spec do atendimento, "Módulo"). O bot só fala em `QUALIFICANDO` e `ENTREGUE`. */
export enum EstadoConversa {
	QUALIFICANDO = 'QUALIFICANDO',
	/** O lead foi criado. */
	ENTREGUE = 'ENTREGUE',
	/** Curiosidade (D-14): sem lead. */
	BARRADA = 'BARRADA',
	/** Alguém da DW entrou, ou a pessoa pediu. O bot volta pelo D-20. */
	COM_PESSOA = 'COM_PESSOA',
	/** Sem interesse. Volta ao bot quando a pessoa escreve de novo (Gabriel, 03/12). */
	ENCERRADA = 'ENCERRADA',
}
