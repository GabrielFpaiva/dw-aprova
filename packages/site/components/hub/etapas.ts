import type { TomSelo } from './Selo'

/**
 * A etapa comercial mais recente de um cliente, como a carteira (A03) mostra. Não é um enum da
 * API: é a leitura combinada de `EstadoInteresse`, `EtapaNegociacao` e `EtapaProcesso`, do mais
 * avançado para trás. Quem liga a tela à API faz essa redução; a tela só pinta.
 */
export type EtapaCliente =
	| 'SEM_NEGOCIACAO'
	| 'INTERESSE_RECEBIDO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'NEGOCIACAO_INICIADA'
	| 'FINANCIAMENTO'
	| 'PENDENCIA'
	| 'CONTRATO_ASSINADO'

export const ETAPA_CLIENTE: Record<EtapaCliente, { rotulo: string; tom: TomSelo }> = {
	SEM_NEGOCIACAO: { rotulo: 'Sem negociação', tom: 'neutro' },
	INTERESSE_RECEBIDO: { rotulo: 'Interesse recebido', tom: 'neutro' },
	VISITA_AGENDADA: { rotulo: 'Visita agendada', tom: 'warn' },
	UNIDADE_ESCOLHIDA: { rotulo: 'Escolheu a unidade', tom: 'info' },
	NEGOCIACAO_INICIADA: { rotulo: 'Negociação iniciada', tom: 'info' },
	FINANCIAMENTO: { rotulo: 'Financiamento', tom: 'info' },
	PENDENCIA: { rotulo: 'Pendência', tom: 'danger' },
	CONTRATO_ASSINADO: { rotulo: 'Contrato assinado', tom: 'green' },
}

/**
 * Onde uma negociação ativa está, como a lista de negociações (A05) mostra: a `EtapaNegociacao`
 * aberta pelo que trava o próximo passo — uma solicitação pendente ou a `EtapaProcesso` da Caixa.
 */
export type SituacaoNegociacao =
	| 'INICIADA'
	| 'DOCUMENTOS'
	| 'SIMULACAO_CAIXA'
	| 'FINANCIAMENTO'
	| 'PENDENCIA_CAIXA'
	| 'TROCA_SOLICITADA'
	| 'CONTRATO_ASSINADO'

export const SITUACAO_NEGOCIACAO: Record<SituacaoNegociacao, { rotulo: string; tom: TomSelo }> = {
	INICIADA: { rotulo: 'Negociação iniciada', tom: 'info' },
	DOCUMENTOS: { rotulo: 'Documentos', tom: 'warn' },
	SIMULACAO_CAIXA: { rotulo: 'Simulação Caixa', tom: 'info' },
	FINANCIAMENTO: { rotulo: 'Financiamento', tom: 'info' },
	PENDENCIA_CAIXA: { rotulo: 'Pendência Caixa', tom: 'danger' },
	TROCA_SOLICITADA: { rotulo: 'Troca solicitada', tom: 'warn' },
	CONTRATO_ASSINADO: { rotulo: 'Contrato assinado', tom: 'green' },
}
