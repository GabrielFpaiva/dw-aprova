import {
	AbrirArquivoDoDocumento,
	AprovarDocumento,
	BaixarDocumento,
	CancelarPedidoDeDocumento,
	ConfirmarAnexo,
	DevolverDocumento,
	HistoricoDosDocumentos,
	IniciarAnexo,
	IniciarAnexoPersonalizado,
	ListarDevolvidosDoCorretor,
	ListarDocumentosDoCliente,
	ListarEventos,
	ListarParaRevisao,
	ObterDocumento,
	PedirDocumentoPersonalizado,
	PedirLiberacaoDeAcesso,
} from '@documento/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** Rotas que o Hub chama. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/documentos', IniciarAnexo, {
		status: 201,
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			DOCUMENTO_JA_ANEXADO: 409,
			TIPO_NAO_EXIGIDO: 409,
			ARQUIVO_ACIMA_DO_LIMITE: 422,
		},
	})

	/**
	 * Task 89: o documento personalizado. `/documentos/personalizados` entra antes de `/documentos/:id`
	 * pelo mesmo motivo da revisão e dos devolvidos abaixo: o Hono casa na ordem de registro.
	 */
	rota.post('/documentos/personalizados', IniciarAnexoPersonalizado, {
		status: 201,
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO: 404,
			DOCUMENTO_JA_ANEXADO: 409,
			ARQUIVO_ACIMA_DO_LIMITE: 422,
		},
	})
	rota.post('/negociacoes/:negociacaoId/documentos-personalizados', PedirDocumentoPersonalizado, {
		status: 201,
		erros: { DOCUMENTO_NAO_ENCONTRADO: 404 },
	})
	/** Task 97: o pedido sem arquivo, cancelado por quem pediu ou pelo Gerente. */
	rota.delete('/documentos/personalizados/:id', CancelarPedidoDeDocumento, {
		erros: {
			DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO: 404,
			PEDIDO_DE_OUTRA_PESSOA: 403,
			PEDIDO_COM_ANEXO: 409,
		},
	})

	/**
	 * `/documentos/revisao` e `/documentos/devolvidos` entram antes de `/documentos/:id` de
	 * propósito. O Hono casa a primeira rota que bate com o caminho, na ordem em que foram
	 * registradas — invertido, `:id` bateria primeiro com "revisao" e "devolvidos", e a fila
	 * do correspondente responderia `DOCUMENTO_NAO_ENCONTRADO` para o "uuid" `revisao`. O
	 * teste de rota em `handlers/rotas.test.ts` prova a ordem certa.
	 */
	rota.get('/documentos/revisao', ListarParaRevisao)
	rota.get('/documentos/devolvidos', ListarDevolvidosDoCorretor)

	rota.get('/documentos/:id', ObterDocumento, {
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			ACESSO_AO_DOCUMENTO_EXPIRADO: 403,
		},
	})
	rota.post('/documentos/:id/confirmar', ConfirmarAnexo, {
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			DOCUMENTO_NAO_ENVIADO: 409,
			ARQUIVO_DO_DOCUMENTO_INVALIDO: 422,
		},
	})
	rota.post('/documentos/:id/aprovar', AprovarDocumento, {
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_DOCUMENTO_INVALIDA: 409,
		},
	})
	rota.post('/documentos/:id/devolver', DevolverDocumento, {
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_DOCUMENTO_INVALIDA: 409,
			MOTIVO_DE_DEVOLUCAO_OBRIGATORIO: 400,
		},
	})

	/**
	 * O visualizador da C03 e da B09: o arquivo para ler na tela. Registra a abertura; o PDF sai com a
	 * marca dela (task 34), e a imagem como veio.
	 */
	rota.get('/documentos/:id/arquivo', AbrirArquivoDoDocumento, {
		resposta: 'arquivo',
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			ACESSO_AO_DOCUMENTO_EXPIRADO: 403,
			ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO: 409,
			DOCUMENTO_NAO_CARIMBAVEL: 409,
		},
	})

	/** C07: o correspondente baixa o arquivo carimbado para mandar à Caixa. */
	rota.post('/documentos/:id/download', BaixarDocumento, {
		resposta: 'arquivo',
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			ACESSO_AO_DOCUMENTO_EXPIRADO: 403,
			FINALIDADE_EXIGE_DESCRICAO: 400,
			ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO: 409,
		},
	})

	/** A auditoria da C07 — só o administrador lê a finalidade declarada em cada download. */
	rota.get('/documentos/:id/eventos', ListarEventos, {
		erros: { DOCUMENTO_NAO_ENCONTRADO: 404 },
	})

	/**
	 * `GET /clientes/:id/documentos`, e não `/documentos?clienteId=`: a B09 é a ficha de um
	 * cliente, e mora aqui — não em `cliente/handlers` — porque o usecase e o schema de saída
	 * são deste módulo. Caminho de três segmentos, não colide com nenhuma rota acima.
	 */
	rota.get('/clientes/:id/documentos', ListarDocumentosDoCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	/** O "Ver histórico" da B09 (task 14): a linha do tempo dos documentos, no recorte da B09. */
	rota.get('/clientes/:id/documentos/historico', HistoricoDosDocumentos, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})

	/**
	 * O "Pedir ao admin" da B09: `PedirLiberacaoDeAcesso` é `AbrirSolicitacao` com o tipo
	 * fixo. A aprovação e a recusa continuam nas rotas de `solicitacao` que já existem —
	 * quem decide é o administrador, na fila dele, e não há por que ter uma segunda porta
	 * para a mesma decisão.
	 */
	rota.post('/negociacoes/:negociacaoId/liberacao-de-acesso', PedirLiberacaoDeAcesso, {
		status: 201,
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			NEGOCIACAO_NAO_ENCERRADA: 409,
			SOLICITACAO_PENDENTE_EXISTE: 409,
		},
	})
}
