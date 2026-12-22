import type { RouteRegistrar } from '@shared/http/App'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	BaixarAssinado,
	BaixarFormulario,
	BaixarPdfDaSimulacao,
	BaixarPrintDaAnalise,
	IniciarAssinado,
	IniciarFormulario,
	IniciarPdfDaSimulacao,
	IniciarPrintDaAnalise,
	LerPdfDaSimulacao,
	LiberarFormulario,
	ListarPendencias,
	ListarProcessos,
	ObterProcesso,
	RefazerSimulacao,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarAssinadoRecebido,
	RegistrarContratoAssinado,
	RegistrarEntrevistaDaRendaInformal,
	RegistrarEnvioACaixa,
	RegistrarProtocoloDoEnvio,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from '../usecases'
export const ERROS_FINANCIAMENTO = {
	PROCESSO_NAO_ENCONTRADO: 404,
	NEGOCIACAO_NAO_ENCONTRADA: 404,
	RETORNO_NAO_ENCONTRADO: 404,
	PROCESSO_JA_ABERTO: 409,
	PROTOCOLO_JA_USADO: 409,
	PENDENCIA_JA_RESOLVIDA: 409,
	CORRECAO_EM_ABERTO: 409,
	NEGOCIACAO_ENCERRADA: 409,
	NEGOCIACAO_SEM_CORRESPONDENTE: 409,
	USE_A_SINALIZACAO: 409,
	TRANSICAO_DE_PROCESSO_INVALIDA: 422,
	PROCESSO_CORROMPIDO: 422,
	// a data do envio à Caixa (task 40): a tela confere antes, e a API pela mesma regra
	ENVIADO_EM_NO_FUTURO: 422,
	ENVIADO_EM_INVALIDO: 422,
	SIMULACAO_INVALIDA: 422,
	ANALISE_DE_CREDITO_INVALIDA: 422,
	RETORNO_NAO_ADMITE_RESOLUCAO: 422,
	TRANSICAO_DE_NEGOCIACAO_INVALIDA: 422,
	TRANSICAO_DE_UNIDADE_INVALIDA: 422,
	/** A venda do contrato com a unidade de valor 0 (review da #188): o Gerente corrige o valor. */
	VENDA_INVALIDA: 422,
	UNIDADE_INDISPONIVEL: 409,
	EMPREENDIMENTO_SEM_VALOR: 409,
	PDF_INVALIDO: 422,
	PDF_NAO_RECONHECIDO: 422,
	PDF_NAO_ENVIADO: 409,
	PDF_JA_USADO: 409,
	ARQUIVO_ACIMA_DO_LIMITE: 422,
	PDF_DA_SIMULACAO_INEXISTENTE: 404,
	ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO: 409,
	// A etapa de assinatura (task 03).
	ASSINADO_NAO_RECEBIDO: 409,
	SIMULACAO_NAO_REFEITA: 409,
	SEGUNDA_LEVA_INCOMPLETA: 409,
	// O aceite espera a primeira leva (task 45).
	DOCUMENTACAO_INCOMPLETA: 409,
	RENDA_NAO_DECLARADA: 409,
	// A análise, o aceite e o envio esperam a leva aprovada e o envio, o estado civil (task 105).
	DOCUMENTOS_NAO_APROVADOS: 409,
	ESTADO_CIVIL_NAO_DECLARADO: 409,
	FORMULARIO_NAO_LIBERADO: 409,
	FORMULARIO_NAO_ENVIADO: 409,
	MARCO_JA_REGISTRADO: 409,
	/** O protocolo do envio feito por fora (revisão da #441): completar pede o envio, e o protocolo vai de 1 a 200. */
	PROCESSO_SEM_ENVIO: 409,
	PROTOCOLO_INVALIDO: 422,
	FORMULARIO_INVALIDO: 422,
	ENTREVISTA_SO_RENDA_INFORMAL: 422,
	FORMULARIO_INEXISTENTE: 404,
	// O print da análise de crédito (task 96).
	PRINT_INVALIDO: 422,
	PRINT_NAO_ENVIADO: 409,
	PRINT_INEXISTENTE: 404,
	ASSINADO_SEM_ARQUIVO: 422,
	ASSINADO_INEXISTENTE: 404,
}
export const rotasInternas: RouteRegistrar = rota => {
	const opcoes = { erros: ERROS_FINANCIAMENTO }
	rota.post('/processos-caixa', AbrirProcessoCaixa, { ...opcoes, status: 201 })
	rota.get('/processos-caixa', ListarProcessos, opcoes)
	rota.get('/processos-caixa/pendencias', ListarPendencias, opcoes)
	rota.get('/processos-caixa/:id', ObterProcesso, opcoes)
	/** A análise de crédito (task 65): Gerente ou correspondente, com os documentos recebidos. */
	rota.post('/processos-caixa/:id/analise-de-credito', RegistrarAnaliseDeCredito, opcoes)
	/**
	 * O print da análise (task 96), em dois passos como o formulário: a URL de envio antes do registro,
	 * e o download depois, que deixa evento (POST, como os outros arquivos do processo).
	 */
	rota.post('/processos-caixa/:id/analise-de-credito/print/envio', IniciarPrintDaAnalise, {
		...opcoes,
		status: 201,
	})
	rota.post('/processos-caixa/:id/analise-de-credito/print', BaixarPrintDaAnalise, {
		...opcoes,
		resposta: 'arquivo',
	})
	/** Os passos 1 e 3 da C04: a URL de envio do PDF do simulador e a leitura dos campos dele. */
	rota.post('/processos-caixa/:id/simulacoes/pdf', IniciarPdfDaSimulacao, { ...opcoes, status: 201 })
	rota.post('/processos-caixa/:id/simulacoes/pdf/leitura', LerPdfDaSimulacao, opcoes)
	rota.post('/processos-caixa/:id/simulacoes', RegistrarSimulacao, { ...opcoes, status: 201 })
	rota.post('/processos-caixa/:id/envio', RegistrarEnvioACaixa, opcoes)
	/** O protocolo do envio que a gerente registrou por fora, sem ele (revisão da #441). */
	rota.post('/processos-caixa/:id/envio/protocolo', RegistrarProtocoloDoEnvio, opcoes)
	rota.patch('/processos-caixa/:id/etapa', AvancarEtapaBancaria, opcoes)
	rota.post('/processos-caixa/:id/retornos', RegistrarRetorno, { ...opcoes, status: 201 })
	rota.patch('/processos-caixa/:id/retornos/:retornoId/resolucao', ResolverPendencia, opcoes)
	rota.post('/processos-caixa/:id/aceite', RegistrarAceiteDaSimulacao, opcoes)
	// O "Refazer simulação" da C02 (task 87): volta à simulação depois do aceite, com motivo.
	rota.post('/processos-caixa/:id/simulacao/refazer', RefazerSimulacao, opcoes)
	/**
	 * Os marcos da etapa de assinatura (task 03). O formulário sobe em dois passos, como o PDF da
	 * simulação: a URL de envio, e depois a liberação com a chave. O assinado o correspondente só
	 * registra; o corretor registra subindo o PDF assinado, nos mesmos dois passos (task 88).
	 */
	rota.post('/processos-caixa/:id/formulario/envio', IniciarFormulario, { ...opcoes, status: 201 })
	rota.post('/processos-caixa/:id/formulario', LiberarFormulario, opcoes)
	rota.post('/processos-caixa/:id/formulario/arquivo', BaixarFormulario, { ...opcoes, resposta: 'arquivo' })
	rota.post('/processos-caixa/:id/entrevista', RegistrarEntrevistaDaRendaInformal, opcoes)
	rota.post('/processos-caixa/:id/assinado/envio', IniciarAssinado, { ...opcoes, status: 201 })
	rota.post('/processos-caixa/:id/assinado-recebido', RegistrarAssinadoRecebido, opcoes)
	rota.post('/processos-caixa/:id/assinado/arquivo', BaixarAssinado, { ...opcoes, resposta: 'arquivo' })
	rota.post('/processos-caixa/:id/contrato-assinado', RegistrarContratoAssinado, opcoes)
	/**
	 * O PDF da simulação. **Não** é o `/documentos/:id/download` do C07: sem finalidade e sem carimbo,
	 * de propósito (ver `BaixarPdfDaSimulacao`). POST, como o do C07, porque deixa evento.
	 */
	rota.post('/simulacoes/:id/pdf', BaixarPdfDaSimulacao, { ...opcoes, resposta: 'arquivo' })
}
