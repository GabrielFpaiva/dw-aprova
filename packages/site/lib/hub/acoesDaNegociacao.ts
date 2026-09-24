export type EtapaDaNegociacao =
	| 'INICIADA'
	| 'FINANCIAMENTO_EM_ANDAMENTO'
	| 'CONTRATO_ASSINADO'
	| 'IMOVEL_ENTREGUE'
	| 'CANCELADA'
export type EstadoDoBotao = 'ligado' | 'desligado' | 'oculto'

export interface LeituraParaAcoes {
	etapa: EtapaDaNegociacao
	financiamento: { etapa: string } | null
	solicitacao: { tipo: string } | null
}

const ANTES_DO_CONTRATO: ReadonlySet<EtapaDaNegociacao> = new Set(['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO'])

/**
 * Os botões da B08 (fase 1E, decisão 13). A etapa é a crua: a `situacao` derivada esconde a etapa
 * quando há pedido antigo. Pedido antigo pendente desliga troca e cancelamento, que o domínio
 * recusaria (`PEDIDO_ANTIGO_PENDENTE`); processo vivo esconde a troca
 * (`TROCA_COM_FINANCIAMENTO_VIVO`).
 *
 * Os dois da 1D (fase 1E-b): "Documentação anexada" antes do contrato e sem processo vivo — a
 * sinalização não olha pedido antigo, então não desliga por ele —; "Registrar contrato assinado" com
 * o processo em `CONTRATO_EMITIDO`, de onde `ProcessoCaixa` admite `CONTRATO_ASSINADO`.
 */
/**
 * O painel do financiamento sem processo vivo. Registrar o contrato encerra o processo e a leitura
 * volta sem financiamento: dali em diante o painel diz onde a negociação está, e não que o processo
 * ainda não foi aberto.
 */
export function textoSemProcesso(etapa: EtapaDaNegociacao): string {
	return etapa === 'CONTRATO_ASSINADO'
		? 'Contrato assinado.'
		: etapa === 'IMOVEL_ENTREGUE'
			? 'Imóvel entregue.'
			: etapa === 'CANCELADA'
				? 'Negociação cancelada.'
				: 'O correspondente ainda não abriu o processo na Caixa.'
}

export function acoesDaNegociacao(leitura: LeituraParaAcoes): {
	trocar: EstadoDoBotao
	cancelar: EstadoDoBotao
	avisarDesistencia: boolean
	sinalizarDocumentacao: EstadoDoBotao
	registrarContrato: boolean
} {
	const antes = ANTES_DO_CONTRATO.has(leitura.etapa)
	const pedido = leitura.solicitacao !== null
	return {
		trocar: !antes || leitura.financiamento !== null ? 'oculto' : pedido ? 'desligado' : 'ligado',
		cancelar: !antes ? 'oculto' : pedido ? 'desligado' : 'ligado',
		avisarDesistencia: leitura.etapa === 'CONTRATO_ASSINADO',
		sinalizarDocumentacao: antes && leitura.financiamento === null ? 'ligado' : 'oculto',
		registrarContrato: leitura.financiamento?.etapa === 'CONTRATO_EMITIDO',
	}
}
