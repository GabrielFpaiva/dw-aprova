export enum TipoLembrete {
	CONFIRMACAO = 'CONFIRMACAO',
	LEMBRETE_24H = 'LEMBRETE_24H',
	LEMBRETE_2H = 'LEMBRETE_2H',
	AVISO_ALTERACAO = 'AVISO_ALTERACAO',
	AVISO_CANCELAMENTO = 'AVISO_CANCELAMENTO',
}

/**
 * A fila não tem `ENVIADO`: o consumidor dela — a task de auditoria e notificações — ainda
 * não existe, e o vocabulário de quem envia é dele. Estado novo é `ALTER TYPE`; coluna
 * errada é migration de correção mais um usecase que já gravava nela.
 */
export enum EstadoLembrete {
	PENDENTE = 'PENDENTE',
	CANCELADO = 'CANCELADO',
}
