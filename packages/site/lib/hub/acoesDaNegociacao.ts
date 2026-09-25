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
}

const ANTES_DO_CONTRATO: ReadonlySet<EtapaDaNegociacao> = new Set(['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO'])

/**
 * Os botões da B08 (fase 1E, decisão 13), pela etapa crua da negociação. Processo vivo esconde a
 * troca (`TROCA_COM_FINANCIAMENTO_VIVO`).
 *
 * Os dois da 1D (fase 1E-b): "Documentação anexada" antes do contrato e sem processo vivo;
 * "Registrar contrato assinado" com o processo em `CONTRATO_EMITIDO`, de onde `ProcessoCaixa` admite
 * `CONTRATO_ASSINADO`.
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
	return {
		trocar: !antes || leitura.financiamento !== null ? 'oculto' : 'ligado',
		cancelar: !antes ? 'oculto' : 'ligado',
		avisarDesistencia: leitura.etapa === 'CONTRATO_ASSINADO',
		sinalizarDocumentacao: antes && leitura.financiamento === null ? 'ligado' : 'oculto',
		registrarContrato: leitura.financiamento?.etapa === 'CONTRATO_EMITIDO',
	}
}
