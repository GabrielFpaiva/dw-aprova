/**
 * O processo bancário (spec `2026-09-17-financiamento-caixa-design.md`, reescrita em 23/09):
 *
 * DOCUMENTOS_RECEBIDOS → ANALISE_CREDITO → SIMULACAO → AGUARDANDO_ASSINATURA → DOCUMENTACAO_ENVIADA → EM_ANALISE → CONFORME
 *          ↘ CREDITO_NAO_APROVADO                                                   EM_ANALISE ⇄ INCONFORME
 *
 * A análise de crédito (task 65, decisão 7 da reunião de 29/09) vem entre os documentos e a
 * simulação: Gerente ou correspondente registram o resultado. Aprovado (30% ou 25%) leva a
 * `ANALISE_CREDITO`, de onde a simulação segue; recusado ou condicionado encerra o processo em
 * `CREDITO_NAO_APROVADO`.
 *
 * A etapa final é a conformidade dos documentos: "em conformidade" (`CONFORME`, encerra, pronto
 * para assinar) ou "não está em conformidade" (`INCONFORME`, volta para correção e reenvio). Não
 * depende de banco. A assinatura é do lado comercial (a negociação).
 */
export enum EtapaProcesso {
	DOCUMENTOS_RECEBIDOS = 'DOCUMENTOS_RECEBIDOS',
	/** O crédito foi analisado e aprovado: a simulação é o próximo passo. */
	ANALISE_CREDITO = 'ANALISE_CREDITO',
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
	/**
	 * A análise de crédito recusou ou condicionou. Encerra o processo; a negociação continua, e o
	 * corretor decide com o cliente (o follow-up mensal é a task 71). Um processo novo pode ser aberto
	 * depois, como depois de um cancelamento.
	 */
	CREDITO_NAO_APROVADO = 'CREDITO_NAO_APROVADO',
}

/**
 * O resultado da análise de crédito (decisão 7 da reunião de 29/09). `APROVADO_30` e `APROVADO_25` são
 * o percentual do imóvel que o banco financia (Gabriel). Condicionado leva a condição em texto.
 */
export enum ResultadoAnaliseCredito {
	APROVADO_30 = 'APROVADO_30',
	APROVADO_25 = 'APROVADO_25',
	RECUSADO = 'RECUSADO',
	CONDICIONADO = 'CONDICIONADO',
}

/** Os resultados que deixam o processo seguir para a simulação. */
export const RESULTADOS_QUE_APROVAM: ReadonlySet<ResultadoAnaliseCredito> = new Set([
	ResultadoAnaliseCredito.APROVADO_30,
	ResultadoAnaliseCredito.APROVADO_25,
])

/** O resultado da conferência: em conformidade ou não. São dois (entrevista de 23/09). */
export enum TipoRetorno {
	CONFORMIDADE = 'CONFORMIDADE',
	INCONFORMIDADE = 'INCONFORMIDADE',
}

/**
 * O banco que analisa o processo (task 33, decidida pelo Gabriel em 12/10). Gravado no envio, quando os
 * documentos saem da DW para ele. Lista fechada: texto livre aceitaria "caixa", "CEF" e "Caixa Econômica",
 * e a resposta ao titular sairia com o que foi digitado. O `CHECK` do banco (`processo_caixa_banco_check`)
 * é escrito a partir desta lista.
 */
export enum Banco {
	CAIXA = 'CAIXA',
	BANCO_DO_BRASIL = 'BANCO_DO_BRASIL',
	BRADESCO = 'BRADESCO',
	ITAU = 'ITAU',
	SANTANDER = 'SANTANDER',
}

/** O nome por extenso, como o titular lê na resposta e o correspondente escolhe no envio. */
export const NOME_DO_BANCO: Record<Banco, string> = {
	[Banco.CAIXA]: 'Caixa Econômica Federal',
	[Banco.BANCO_DO_BRASIL]: 'Banco do Brasil',
	[Banco.BRADESCO]: 'Bradesco',
	[Banco.ITAU]: 'Itaú Unibanco',
	[Banco.SANTANDER]: 'Santander',
}

/** O que o app mostra do financiamento. */
export enum SituacaoNoApp {
	EM_ANDAMENTO = 'EM_ANDAMENTO',
	AGUARDANDO_ASSINATURA = 'AGUARDANDO_ASSINATURA',
	INCONFORME = 'INCONFORME',
	CONFORME = 'CONFORME',
	CANCELADO = 'CANCELADO',
}

export const ETAPAS_ENCERRADAS_PROCESSO = new Set([
	EtapaProcesso.CONFORME,
	EtapaProcesso.CANCELADO,
	EtapaProcesso.CREDITO_NAO_APROVADO,
])

export const SITUACAO_NO_APP: Record<EtapaProcesso, SituacaoNoApp> = {
	DOCUMENTOS_RECEBIDOS: SituacaoNoApp.EM_ANDAMENTO,
	ANALISE_CREDITO: SituacaoNoApp.EM_ANDAMENTO,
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
	/**
	 * O app não fala do crédito: quem conversa com o cliente sobre a recusa ou a condição é o
	 * corretor. Na prática nem chega aqui — o crédito vem antes da simulação, e sem simulação o app lê
	 * `EM_ANDAMENTO` (`ObterMeuFinanciamento`).
	 */
	CREDITO_NAO_APROVADO: SituacaoNoApp.EM_ANDAMENTO,
}
