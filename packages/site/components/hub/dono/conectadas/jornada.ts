/** Os passos da jornada que a API devolve (PASSOS_DA_JORNADA) e o título que o pen dá a cada um. */
export type PassoDaJornada =
	| 'INTERESSE_RECEBIDO'
	| 'CONTATO_REALIZADO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'NEGOCIACAO_INICIADA'
	| 'FINANCIAMENTO'
	| 'CONTRATO_ASSINADO'
	| 'IMOVEL_ENTREGUE'

export const TITULO_DO_PASSO: Record<PassoDaJornada, string> = {
	INTERESSE_RECEBIDO: 'Interesse recebido',
	CONTATO_REALIZADO: 'Contato realizado',
	VISITA_AGENDADA: 'Visita agendada',
	UNIDADE_ESCOLHIDA: 'Cliente escolheu a unidade',
	NEGOCIACAO_INICIADA: 'Negociação iniciada',
	FINANCIAMENTO: 'Financiamento em andamento',
	CONTRATO_ASSINADO: 'Contrato assinado',
	IMOVEL_ENTREGUE: 'Imóvel entregue',
}
