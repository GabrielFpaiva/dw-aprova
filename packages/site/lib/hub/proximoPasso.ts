import { acoesDaNegociacao, type EtapaDaNegociacao } from './acoesDaNegociacao'

/** O que a B16 precisa da negociação do corretor para dizer o próximo passo. */
export interface LeituraParaProximoPasso {
	etapa: EtapaDaNegociacao
	financiamento: {
		processoId: string
		etapa: string
		inconformidade: { retornoId: string; texto: string } | null
	} | null
	documentacaoQueFalta: readonly string[]
}

export type ProximoPasso =
	| { tipo: 'ABRIR_NEGOCIACAO' }
	/** `simulacaoPronta`: a simulação já chegou, e o documento é o que falta para o aceite. */
	| { tipo: 'ANEXAR_DOCUMENTOS'; faltam: readonly string[]; simulacaoPronta?: true }
	| { tipo: 'SINALIZAR' }
	| { tipo: 'CORRIGIR'; processoId: string; retornoId: string; texto: string }
	| { tipo: 'ACEITAR_SIMULACAO'; processoId: string }
	| { tipo: 'REGISTRAR_CONTRATO'; processoId: string }
	/** Contrato assinado: falta o corretor confirmar a entrega (task 12 do backlog). */
	| { tipo: 'REGISTRAR_ENTREGA' }
	/** O fim da negociação: não sobra passo, e o card não oferece mais nada a registrar. */
	| { tipo: 'ENTREGUE' }
	| { tipo: 'ACOMPANHAR' }

/**
 * O próximo passo do corretor com este cliente (teste de 28/09): a B16 mostra ele no cabeçalho,
 * no botão verde e no card do resumo, no lugar do "Abrir negociação" e do "Quem cuida".
 *
 * A ordem é a de urgência: a correção que o correspondente pediu trava o processo; depois o que
 * faz o processo nascer (documentos, sinalização); depois os marcos do corretor (aceite, contrato,
 * entrega). Sem nada dele, é acompanhar.
 */
export function proximoPasso(leitura: LeituraParaProximoPasso | null): ProximoPasso {
	if (!leitura) return { tipo: 'ABRIR_NEGOCIACAO' }
	if (leitura.etapa === 'IMOVEL_ENTREGUE') return { tipo: 'ENTREGUE' }
	const { financiamento } = leitura
	if (financiamento?.inconformidade)
		return {
			tipo: 'CORRIGIR',
			processoId: financiamento.processoId,
			retornoId: financiamento.inconformidade.retornoId,
			texto: financiamento.inconformidade.texto,
		}
	// Documento devolvido pelo correspondente no meio do financiamento: a API diz que falta, e o
	// corretor precisa reanexar em vez de esperar (review do Codex na #109).
	// Com a simulação já pronta, o card avisa que ela chegou (teste de 28/09).
	if (financiamento && leitura.documentacaoQueFalta.length > 0)
		return {
			tipo: 'ANEXAR_DOCUMENTOS',
			faltam: leitura.documentacaoQueFalta,
			...(financiamento.etapa === 'SIMULACAO' ? { simulacaoPronta: true as const } : {}),
		}
	const acoes = acoesDaNegociacao(leitura)
	if (acoes.sinalizarDocumentacao !== 'oculto')
		return leitura.documentacaoQueFalta.length > 0
			? { tipo: 'ANEXAR_DOCUMENTOS', faltam: leitura.documentacaoQueFalta }
			: { tipo: 'SINALIZAR' }
	if (financiamento && acoes.aceitarSimulacao)
		return { tipo: 'ACEITAR_SIMULACAO', processoId: financiamento.processoId }
	if (financiamento && acoes.registrarContrato)
		return { tipo: 'REGISTRAR_CONTRATO', processoId: financiamento.processoId }
	if (acoes.registrarEntrega) return { tipo: 'REGISTRAR_ENTREGA' }
	return { tipo: 'ACOMPANHAR' }
}
