/**
 * O processo bancário (spec `2026-09-17-financiamento-caixa-design.md`, reescrita em 23/09):
 *
 * DOCUMENTOS_RECEBIDOS → SIMULACAO → AGUARDANDO_ASSINATURA → DOCUMENTACAO_ENVIADA → EM_ANALISE → CONFORME
 *                                                                        EM_ANALISE ⇄ INCONFORME
 *
 * A etapa final é a conformidade dos documentos: "em conformidade" (`CONFORME`, encerra, pronto
 * para assinar) ou "não está em conformidade" (`INCONFORME`, volta para correção e reenvio). Não
 * depende de banco. A assinatura é do lado comercial (a negociação).
 */
export enum EtapaProcesso {
	DOCUMENTOS_RECEBIDOS = 'DOCUMENTOS_RECEBIDOS',
	SIMULACAO = 'SIMULACAO',
	/** O cliente aceitou a simulação; o formulário é assinado em papel e volta ao correspondente. */
	AGUARDANDO_ASSINATURA = 'AGUARDANDO_ASSINATURA',
	DOCUMENTACAO_ENVIADA = 'DOCUMENTACAO_ENVIADA',
	EM_ANALISE = 'EM_ANALISE',
	/**
	 * Não está em conformidade: o correspondente corrige e reenvia (volta a `EM_ANALISE`). Quando a
	 * correção é do corretor, a inconformidade vira pendência dele.
	 */
	INCONFORME = 'INCONFORME',
	/** Em conformidade. Encerra o processo. */
	CONFORME = 'CONFORME',
	/**
	 * A negociação foi cancelada com o processo vivo. Não é resposta do banco: nenhuma etapa avança
	 * para cá (`TRANSICOES`), só `ProcessoCaixa.cancelar`, que `CancelarNegociacao` chama.
	 */
	CANCELADO = 'CANCELADO',
}

/** O resultado da conferência: em conformidade ou não. São dois (entrevista de 23/09). */
export enum TipoRetorno {
	CONFORMIDADE = 'CONFORMIDADE',
	INCONFORMIDADE = 'INCONFORMIDADE',
}

/** O que o app mostra do financiamento. */
export enum SituacaoNoApp {
	EM_ANDAMENTO = 'EM_ANDAMENTO',
	AGUARDANDO_ASSINATURA = 'AGUARDANDO_ASSINATURA',
	INCONFORME = 'INCONFORME',
	CONFORME = 'CONFORME',
	CANCELADO = 'CANCELADO',
}

export const ETAPAS_ENCERRADAS_PROCESSO = new Set([EtapaProcesso.CONFORME, EtapaProcesso.CANCELADO])

export const SITUACAO_NO_APP: Record<EtapaProcesso, SituacaoNoApp> = {
	DOCUMENTOS_RECEBIDOS: SituacaoNoApp.EM_ANDAMENTO,
	SIMULACAO: SituacaoNoApp.EM_ANDAMENTO,
	AGUARDANDO_ASSINATURA: SituacaoNoApp.AGUARDANDO_ASSINATURA,
	DOCUMENTACAO_ENVIADA: SituacaoNoApp.EM_ANDAMENTO,
	EM_ANALISE: SituacaoNoApp.EM_ANDAMENTO,
	INCONFORME: SituacaoNoApp.INCONFORME,
	CONFORME: SituacaoNoApp.CONFORME,
	/**
	 * Inalcançável pelo app: `findAtivoDoCliente` só olha negociação ativa, e o cancelamento nasce
	 * junto com a negociação cancelada. Está aqui porque o mapa é exaustivo.
	 */
	CANCELADO: SituacaoNoApp.CANCELADO,
}
