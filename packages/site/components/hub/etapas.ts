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
	| 'INCONFORME'
	| 'CONFORME'
	| 'CONTRATO_ASSINADO'

export const ETAPA_CLIENTE: Record<EtapaCliente, { rotulo: string; tom: TomSelo }> = {
	SEM_NEGOCIACAO: { rotulo: 'Sem negociação', tom: 'neutro' },
	INTERESSE_RECEBIDO: { rotulo: 'Interesse recebido', tom: 'neutro' },
	VISITA_AGENDADA: { rotulo: 'Visita agendada', tom: 'warn' },
	UNIDADE_ESCOLHIDA: { rotulo: 'Escolheu a unidade', tom: 'info' },
	NEGOCIACAO_INICIADA: { rotulo: 'Negociação iniciada', tom: 'info' },
	FINANCIAMENTO: { rotulo: 'Financiamento', tom: 'info' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
	CONFORME: { rotulo: 'Em conformidade', tom: 'green' },
	CONTRATO_ASSINADO: { rotulo: 'Contrato assinado', tom: 'green' },
}

/**
 * Onde uma negociação ativa está, como a lista de negociações (A05) mostra: a `EtapaNegociacao`
 * aberta pelo que trava o próximo passo — uma solicitação pendente ou a `EtapaProcesso`.
 */
export type SituacaoNegociacao =
	| 'INICIADA'
	| 'DOCUMENTOS'
	| 'SIMULACAO'
	| 'AGUARDANDO_ASSINATURA'
	| 'FINANCIAMENTO'
	| 'INCONFORME'
	| 'CONFORME'
	| 'TROCA_SOLICITADA'
	| 'CANCELAMENTO_SOLICITADO'
	| 'CONTRATO_ASSINADO'
	| 'ENTREGUE'
	| 'CANCELADA'

export const SITUACAO_NEGOCIACAO: Record<SituacaoNegociacao, { rotulo: string; tom: TomSelo }> = {
	INICIADA: { rotulo: 'Negociação iniciada', tom: 'info' },
	DOCUMENTOS: { rotulo: 'Documentos', tom: 'warn' },
	SIMULACAO: { rotulo: 'Simulação', tom: 'info' },
	AGUARDANDO_ASSINATURA: { rotulo: 'Aguardando assinatura', tom: 'warn' },
	FINANCIAMENTO: { rotulo: 'Financiamento', tom: 'info' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
	CONFORME: { rotulo: 'Em conformidade', tom: 'green' },
	TROCA_SOLICITADA: { rotulo: 'Troca solicitada', tom: 'warn' },
	CANCELAMENTO_SOLICITADO: { rotulo: 'Cancelamento solicitado', tom: 'danger' },
	CONTRATO_ASSINADO: { rotulo: 'Contrato assinado', tom: 'green' },
	ENTREGUE: { rotulo: 'Imóvel entregue', tom: 'green' },
	CANCELADA: { rotulo: 'Cancelada', tom: 'neutro' },
}

/**
 * O rótulo da etapa no cabeçalho de uma tela de detalhe (A04, A06, B08). O pen escreve o nome curto
 * nas listas (A03, A05, B04: "Financiamento") e o longo no cabeçalho, onde há espaço ("Financiamento
 * em andamento"). O tom é o mesmo; só o texto muda. "Não conforme" é o curto de "Não está em
 * conformidade" (teste de 28/09: o longo cortava a coluna).
 */
export function rotuloNoCabecalho(
	chave: string,
	selo: { rotulo: string; tom: TomSelo },
): { rotulo: string; tom: TomSelo } {
	const longo = NO_CABECALHO[chave]
	return longo ? { ...selo, rotulo: longo } : selo
}

/** Os nomes que não cabem na coluna de etapa das listas e vêm por extenso no cabeçalho. */
const NO_CABECALHO: Record<string, string> = {
	FINANCIAMENTO: 'Financiamento em andamento',
	INCONFORME: 'Não está em conformidade',
}

/**
 * A etapa de um processo de financiamento (A07): a `EtapaProcesso` da API, mais `AGUARDANDO_TROCA`,
 * que não é etapa do processo — é ele parado porque a negociação tem uma troca pendente. A etapa
 * final é a conformidade: em conformidade ou não.
 */
export type EtapaBancaria =
	| 'DOCUMENTOS_RECEBIDOS'
	| 'SIMULACAO'
	| 'AGUARDANDO_ASSINATURA'
	| 'DOCUMENTACAO_ENVIADA'
	| 'EM_ANALISE'
	| 'INCONFORME'
	| 'CONFORME'
	| 'CANCELADO'
	| 'AGUARDANDO_TROCA'

export const ETAPA_BANCARIA: Record<EtapaBancaria, { rotulo: string; tom: TomSelo }> = {
	DOCUMENTOS_RECEBIDOS: { rotulo: 'Documentos', tom: 'neutro' },
	SIMULACAO: { rotulo: 'Simulação', tom: 'info' },
	AGUARDANDO_ASSINATURA: { rotulo: 'Aguardando assinatura', tom: 'warn' },
	DOCUMENTACAO_ENVIADA: { rotulo: 'Enviado', tom: 'info' },
	EM_ANALISE: { rotulo: 'Em análise', tom: 'info' },
	INCONFORME: { rotulo: 'Não conforme', tom: 'danger' },
	CONFORME: { rotulo: 'Em conformidade', tom: 'green' },
	CANCELADO: { rotulo: 'Cancelado', tom: 'neutro' },
	AGUARDANDO_TROCA: { rotulo: 'Aguardando troca', tom: 'warn' },
}
