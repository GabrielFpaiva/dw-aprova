export enum EtapaNegociacao {
	INICIADA = 'INICIADA',
	FINANCIAMENTO_EM_ANDAMENTO = 'FINANCIAMENTO_EM_ANDAMENTO',
	CONTRATO_ASSINADO = 'CONTRATO_ASSINADO',
	IMOVEL_ENTREGUE = 'IMOVEL_ENTREGUE',
	CANCELADA = 'CANCELADA',
}

/** O caminho feliz, em ordem. `CANCELADA` sai fora: ela não é a próxima de ninguém. */
export const ORDEM: readonly EtapaNegociacao[] = [
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
	EtapaNegociacao.CONTRATO_ASSINADO,
	EtapaNegociacao.IMOVEL_ENTREGUE,
]

export const ETAPAS_TERMINAIS: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.IMOVEL_ENTREGUE,
	EtapaNegociacao.CANCELADA,
])

export type MovimentoDeUnidade = 'RESERVAR' | 'VENDER' | 'LIBERAR'

/**
 * O que cada etapa faz com a unidade.
 *
 * A tabela mora aqui, e não espalhada em `if` dentro do usecase, porque é a amarração
 * entre dois agregados: a negociação decide **quando** a unidade se move, e a entidade
 * `Unidade` decide se aquela transição é legal. Etapa que não move estoque não aparece —
 * `FINANCIAMENTO_EM_ANDAMENTO` deixa a unidade onde ela já está.
 */
export const MOVIMENTO_DE_UNIDADE: Partial<Record<EtapaNegociacao, MovimentoDeUnidade>> = {
	[EtapaNegociacao.CONTRATO_ASSINADO]: 'RESERVAR',
	[EtapaNegociacao.IMOVEL_ENTREGUE]: 'VENDER',
	[EtapaNegociacao.CANCELADA]: 'LIBERAR',
}
