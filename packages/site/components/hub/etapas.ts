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
