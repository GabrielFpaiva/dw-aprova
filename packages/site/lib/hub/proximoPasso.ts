import { acoesDaNegociacao, type EtapaDaNegociacao } from './acoesDaNegociacao'

/** O que a B16 precisa da negociação do corretor para dizer o próximo passo. */
export interface LeituraParaProximoPasso {
	etapa: EtapaDaNegociacao
	financiamento: {
		processoId: string
		etapa: string
		inconformidade: { retornoId: string; texto: string } | null
		/** A análise de crédito (task 65); a API de antes da task não manda. */
		credito?: { resultado: string; condicao: string | null } | null
	} | null
	documentacaoQueFalta: readonly string[]
	/**
	 * Tudo o que falta é da segunda leva (task 105), pela leva de cada tipo, que é regra da API (review do Codex na
	 * #297). A API de antes não manda.
	 */
	faltaSoASegundaLeva?: boolean
	/**
	 * O documento devolvido em aberto, com o nome e o motivo ("Extrato do FGTS: ilegível"). Pode ser
	 * da segunda leva, que o `documentacaoQueFalta` não conta.
	 */
	pendencia?: { texto: string } | null
}

export type ProximoPasso =
	| { tipo: 'ABRIR_NEGOCIACAO' }
	/** A renda define a primeira leva: sem ela, a sinalização recusa com `RENDA_NAO_DECLARADA`. */
	| { tipo: 'DECLARAR_RENDA' }
	/** Na assinatura, o estado civil decide a certidão: sem ele, o envio recusa (task 105). */
	| { tipo: 'DECLARAR_ESTADO_CIVIL' }
	/**
	 * `simulacaoPronta`: a simulação já chegou, e o documento é o que falta para o aceite. `segundaLeva`: tudo o que
	 * falta é da segunda leva, que o envio ao banco espera (task 105).
	 */
	| { tipo: 'ANEXAR_DOCUMENTOS'; faltam: readonly string[]; simulacaoPronta?: true; segundaLeva?: true }
	| { tipo: 'SINALIZAR' }
	| { tipo: 'CORRIGIR'; processoId: string; retornoId: string; texto: string }
	/** Um documento devolvido que não está no que falta para sinalizar: reanexar. */
	| { tipo: 'REANEXAR'; texto: string }
	/**
	 * A análise de crédito recusou ou condicionou (task 65): o processo encerrou e a negociação não. O
	 * corretor conversa com o cliente e segue pela negociação — trocar de unidade, cancelar ou sinalizar
	 * a documentação de novo, que abre um processo novo (review da #185).
	 */
	| { tipo: 'CREDITO_NAO_APROVADO'; resultado: string | null; condicao: string | null }
	| { tipo: 'ACEITAR_SIMULACAO'; processoId: string }
	| { tipo: 'REGISTRAR_CONTRATO'; processoId: string }
	/** Contrato assinado: falta o corretor confirmar a entrega (task 12 do backlog). */
	| { tipo: 'REGISTRAR_ENTREGA' }
	/** O fim da negociação: não sobra passo, e o card não oferece mais nada a registrar. */
	| { tipo: 'ENTREGUE' }
	| { tipo: 'ACOMPANHAR' }

/**
 * O próximo passo do corretor com este cliente (teste de 28/09): a B16 mostra ele no cabeçalho,
 * no botão verde e no card do resumo, no lugar do "Iniciar negociação" e do "Quem cuida".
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
	// O crédito não aprovado encerrou o processo (task 65): sem isto o card caía no "Com o correspondente",
	// de um processo que ninguém mais cuida (review da #185). Vem antes do que falta anexar: é a conversa
	// com o cliente que decide se um processo novo vale a pena.
	if (financiamento?.etapa === 'CREDITO_NAO_APROVADO')
		return {
			tipo: 'CREDITO_NAO_APROVADO',
			resultado: financiamento.credito?.resultado ?? null,
			condicao: financiamento.credito?.condicao ?? null,
		}
	// A API põe `RENDA` na frente do que falta: sem ela, o card dizia "Faltam: RENDA" e o botão abria
	// o anexo em vez do "Declarar renda" (anexo B, item 29). Só antes do contrato: a API conta o que
	// falta em qualquer etapa, e depois dele a renda não destrava nada (nem tira o "Registrar entrega").
	const antesDoContrato = leitura.etapa === 'INICIADA' || leitura.etapa === 'FINANCIAMENTO_EM_ANDAMENTO'
	if (antesDoContrato && leitura.documentacaoQueFalta.includes('RENDA')) return { tipo: 'DECLARAR_RENDA' }
	// Na assinatura, a API põe `ESTADO_CIVIL` na frente da segunda leva (task 105): é o que decide a certidão.
	if (antesDoContrato && leitura.documentacaoQueFalta.includes('ESTADO_CIVIL'))
		return { tipo: 'DECLARAR_ESTADO_CIVIL' }
	// Documento devolvido pelo correspondente no meio do financiamento: a API diz que falta, e o
	// corretor precisa reanexar em vez de esperar (review do Codex na #109).
	// Com a simulação já pronta, o card avisa que ela chegou (teste de 28/09).
	// Só antes do contrato: depois dele o processo em conformidade segue na leitura (decisões da
	// supertask de 29/09, item 4), e documento nenhum destrava mais nada.
	if (antesDoContrato && financiamento && leitura.documentacaoQueFalta.length > 0)
		return {
			tipo: 'ANEXAR_DOCUMENTOS',
			faltam: leitura.documentacaoQueFalta,
			...(financiamento.etapa === 'SIMULACAO' ? { simulacaoPronta: true as const } : {}),
			// pela leva do que falta, e não pela etapa: a renda trocada na assinatura abre vaga na primeira (#297)
			...(leitura.faltaSoASegundaLeva ? { segundaLeva: true as const } : {}),
		}
	// A devolução da segunda leva não entra no que falta, e o card ficava em "Com o correspondente"
	// (anexo B, item 30): com o processo aberto, a pendência também é passo do corretor.
	if (antesDoContrato && financiamento && leitura.pendencia)
		return { tipo: 'REANEXAR', texto: leitura.pendencia.texto }
	const acoes = acoesDaNegociacao(leitura)
	if (acoes.sinalizarDocumentacao !== 'oculto')
		return leitura.documentacaoQueFalta.length > 0
			? { tipo: 'ANEXAR_DOCUMENTOS', faltam: leitura.documentacaoQueFalta }
			: { tipo: 'SINALIZAR' }
	if (financiamento && acoes.aceitarSimulacao === 'ligado')
		return { tipo: 'ACEITAR_SIMULACAO', processoId: financiamento.processoId }
	if (financiamento && acoes.registrarContrato)
		return { tipo: 'REGISTRAR_CONTRATO', processoId: financiamento.processoId }
	if (acoes.registrarEntrega) return { tipo: 'REGISTRAR_ENTREGA' }
	return { tipo: 'ACOMPANHAR' }
}
