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
	/**
	 * O que a API oferece além do que a etapa crua decide (`GET /hub/corretor/negociacoes/:id`). Hoje só
	 * `CADASTRAR_SIMULACAO` (task 66), com a regra do `RegistrarSimulacao`. Ausente na API de antes da
	 * task 66 e na leitura do Gerente: nenhum botão a mais.
	 */
	acoes?: readonly string[]
	/**
	 * Se a negociação tem a unidade de antes. Task 93 (reunião de 08/10): a nova não tem, e não há o que
	 * trocar. Ausente (a leitura que não diz): como antes.
	 */
	comUnidade?: boolean
	/**
	 * O que falta da primeira leva (`documentacaoQueFalta` da leitura, com `RENDA` na frente quando ela não
	 * foi declarada). Com o processo em `SIMULACAO`, desliga o aceite (task 45): a API recusa com
	 * `DOCUMENTACAO_INCOMPLETA`. Ausente: nada falta.
	 */
	documentacaoQueFalta?: readonly string[]
}

const ANTES_DO_CONTRATO: ReadonlySet<EtapaDaNegociacao> = new Set(['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO'])

/**
 * Os botões da B08 (fase 1E, decisão 13), pela etapa crua da negociação. Processo vivo esconde a
 * troca (`TROCA_COM_FINANCIAMENTO_VIVO`).
 *
 * "Documentação anexada" antes do contrato e sem processo vivo (o crédito não aprovado recomeça por
 * ela); "Cliente aceitou a simulação" com o processo em `SIMULACAO`, desligado enquanto falta documento
 * da primeira leva (task 45); "Registrar contrato assinado" com o processo em conformidade (`CONFORME`), a
 * etapa final. "Registrar entrega" com o contrato assinado (task 12 do backlog):
 * é o único passo comercial que sobrou (`PATCH /negociacoes/:id/etapa`). "Cadastrar simulação" (task
 * 66) não se deduz aqui: vem pronto da API, em `acoes`.
 */
/**
 * O painel do financiamento sem processo na leitura. Depois do contrato o processo em conformidade
 * segue na leitura, com o PDF da simulação (decisões da supertask de 29/09, item 4); estes textos
 * ficam para a negociação sem ele (a cancelada, ou uma antiga cujo processo não chegou à conformidade),
 * e dizem onde ela está, e não que o processo ainda não foi aberto.
 */
export function textoSemProcesso(etapa: EtapaDaNegociacao): string {
	return etapa === 'CONTRATO_ASSINADO'
		? 'Contrato assinado.'
		: etapa === 'IMOVEL_ENTREGUE'
			? 'Imóvel entregue.'
			: etapa === 'CANCELADA'
				? 'Negociação cancelada.'
				: 'O correspondente ainda não abriu o processo de financiamento.'
}

export function acoesDaNegociacao(leitura: LeituraParaAcoes): {
	trocar: EstadoDoBotao
	cancelar: EstadoDoBotao
	avisarDesistencia: boolean
	sinalizarDocumentacao: EstadoDoBotao
	aceitarSimulacao: EstadoDoBotao
	registrarContrato: boolean
	registrarEntrega: boolean
	cadastrarSimulacao: boolean
	baixarFormulario: boolean
	registrarEntrevista: boolean
	registrarAssinado: boolean
} {
	const antes = ANTES_DO_CONTRATO.has(leitura.etapa)
	/**
	 * O crédito não aprovado (task 65) encerra o processo e fica no painel só para o corretor ler o
	 * resultado: a troca volta a caber (`TROCA_COM_FINANCIAMENTO_VIVO` olha o processo vivo) — uma
	 * unidade mais barata é a saída natural do crédito recusado ou condicionado —, e a sinalização
	 * também (`SinalizarDocumentacaoAnexada` só recusa com um processo vivo): é por ela que um processo
	 * novo nasce na mesma negociação (review da #185). O `CONFORME` também é encerrado, mas é o fim do
	 * financiamento, e não um recomeço: conta como vivo aqui.
	 */
	const processoVivo =
		leitura.financiamento !== null && leitura.financiamento.etapa !== 'CREDITO_NAO_APROVADO'
	return {
		trocar: !antes || processoVivo || leitura.comUnidade === false ? 'oculto' : 'ligado',
		cancelar: !antes ? 'oculto' : 'ligado',
		avisarDesistencia: leitura.etapa === 'CONTRATO_ASSINADO',
		sinalizarDocumentacao: antes && !processoVivo ? 'ligado' : 'oculto',
		aceitarSimulacao:
			leitura.financiamento?.etapa !== 'SIMULACAO'
				? 'oculto'
				: (leitura.documentacaoQueFalta?.length ?? 0) > 0
					? 'desligado'
					: 'ligado',
		registrarContrato: antes && leitura.financiamento?.etapa === 'CONFORME',
		registrarEntrega: leitura.etapa === 'CONTRATO_ASSINADO',
		cadastrarSimulacao: leitura.acoes?.includes('CADASTRAR_SIMULACAO') ?? false,
		// A etapa de assinatura (task 03): também vêm prontos da API, pelos marcos do processo.
		baixarFormulario: leitura.acoes?.includes('BAIXAR_FORMULARIO') ?? false,
		registrarEntrevista: leitura.acoes?.includes('REGISTRAR_ENTREVISTA') ?? false,
		// O assinado com o PDF (task 88): a API oferece com o formulário liberado, até alguém registrar.
		registrarAssinado: leitura.acoes?.includes('REGISTRAR_ASSINADO') ?? false,
	}
}
