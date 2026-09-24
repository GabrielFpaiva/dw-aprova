export enum EtapaProcesso {
	DOCUMENTOS_RECEBIDOS = 'DOCUMENTOS_RECEBIDOS',
	SIMULACAO = 'SIMULACAO',
	DOCUMENTACAO_ENVIADA = 'DOCUMENTACAO_ENVIADA',
	EM_ANALISE = 'EM_ANALISE',
	PENDENCIA = 'PENDENCIA',
	APROVADO = 'APROVADO',
	CONTRATO_EMITIDO = 'CONTRATO_EMITIDO',
	CONTRATO_ASSINADO = 'CONTRATO_ASSINADO',
	RECUSADO = 'RECUSADO',
	/**
	 * O cliente desistiu e a negociação foi cancelada com o processo ainda na Caixa. Não é resposta
	 * do banco: nenhuma etapa avança para cá pelo fluxo do correspondente (`TRANSICOES`), só
	 * `ProcessoCaixa.registrarDesistencia`, que `CancelarNegociacao` chama na mesma transação.
	 */
	DESISTENCIA = 'DESISTENCIA',
}
export enum TipoRetorno {
	EXIGENCIA = 'EXIGENCIA',
	APROVACAO = 'APROVACAO',
	RECUSA = 'RECUSA',
	CONTRATO_EMITIDO = 'CONTRATO_EMITIDO',
}
export enum SituacaoNoApp {
	EM_ANDAMENTO = 'EM_ANDAMENTO',
	PENDENCIA = 'PENDENCIA',
	APROVADO = 'APROVADO',
	CONTRATO = 'CONTRATO',
	RECUSADO = 'RECUSADO',
}
export const ETAPAS_ENCERRADAS_PROCESSO = new Set([
	EtapaProcesso.CONTRATO_ASSINADO,
	EtapaProcesso.RECUSADO,
	EtapaProcesso.DESISTENCIA,
])
export const SITUACAO_NO_APP: Record<EtapaProcesso, SituacaoNoApp> = {
	DOCUMENTOS_RECEBIDOS: SituacaoNoApp.EM_ANDAMENTO,
	SIMULACAO: SituacaoNoApp.EM_ANDAMENTO,
	DOCUMENTACAO_ENVIADA: SituacaoNoApp.EM_ANDAMENTO,
	EM_ANALISE: SituacaoNoApp.EM_ANDAMENTO,
	PENDENCIA: SituacaoNoApp.PENDENCIA,
	APROVADO: SituacaoNoApp.APROVADO,
	CONTRATO_EMITIDO: SituacaoNoApp.CONTRATO,
	CONTRATO_ASSINADO: SituacaoNoApp.CONTRATO,
	RECUSADO: SituacaoNoApp.RECUSADO,
	/**
	 * Inalcançável pelo app: `findAtivoDoCliente` só olha negociação ativa, e a desistência nasce
	 * junto com a negociação cancelada. Está aqui porque o mapa é exaustivo; "recusado" é o
	 * encerrado sem contrato que o contrato do app já conhece.
	 */
	DESISTENCIA: SituacaoNoApp.RECUSADO,
}
export const ETAPA_DO_RETORNO: Record<TipoRetorno, EtapaProcesso> = {
	EXIGENCIA: EtapaProcesso.PENDENCIA,
	APROVACAO: EtapaProcesso.APROVADO,
	RECUSA: EtapaProcesso.RECUSADO,
	CONTRATO_EMITIDO: EtapaProcesso.CONTRATO_EMITIDO,
}
