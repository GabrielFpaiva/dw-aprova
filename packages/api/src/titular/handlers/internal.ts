import type { RouteRegistrar } from '@shared/http/App'
import {
	AcolherPedidoDoApp,
	ComentarPedido,
	ConfirmarIdentidade,
	CorrigirDados,
	GerarCopiaDosDados,
	IniciarAnalise,
	ListarPedidosDoApp,
	PausarPedido,
	RecusarPedido,
	ReenviarLinkDaCopia,
	ReenviarResposta,
	RegistrarLinkCopiado,
	RegistrarPedido,
	ResponderPedido,
	RetomarPedido,
} from '@titular/usecases'

/** Os erros que toda ação sobre um pedido existente pode dar. */
const DO_PEDIDO = {
	PEDIDO_NAO_ENCONTRADO: 404,
	PEDIDO_EM_ESTADO_INVALIDO: 409,
	TEXTO_OBRIGATORIO: 422,
	/** O lead sem cliente titular foi apagado (D-35): o pedido encerrado ficou, sem ninguém a quem mandar a cópia. */
	TITULAR_APAGADO: 409,
} as const

/** Os erros das ações que tocam a cópia dos dados (entrega 2). */
const DA_COPIA = {
	COPIA_EM_PEDIDO_DE_OUTRO_TIPO: 409,
	COPIA_NAO_GERADA: 409,
	COPIA_EXPIRADA: 409,
	COPIA_GRANDE_DEMAIS: 422,
} as const

/**
 * Rotas que o Hub chama, só de quem atende o titular (`QUEM_ATENDE_O_TITULAR`). Não há rota externa: o titular não abre pedido
 * pelo app nem pelo site — quem registra é a DW (P.O., 1.1). As leituras da `A15`/`A16` estão em
 * `hub/handlers`.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/titular/pedidos', RegistrarPedido, {
		status: 201,
		erros: {
			CLIENTE_NAO_ENCONTRADO: 404,
			LEAD_NAO_ENCONTRADO: 404,
			RECEBIDO_EM_NO_FUTURO: 422,
			TEXTO_OBRIGATORIO: 422,
		},
	})
	rota.get('/titular/pedidos-do-app', ListarPedidosDoApp)
	rota.post('/titular/pedidos-do-app/:id/acolhimento', AcolherPedidoDoApp, {
		erros: { PEDIDO_DO_APP_NAO_ENCONTRADO: 404 },
	})
	rota.post('/titular/pedidos/:id/identidade', ConfirmarIdentidade, { erros: DO_PEDIDO })
	rota.post('/titular/pedidos/:id/analise', IniciarAnalise, { erros: DO_PEDIDO })
	rota.post('/titular/pedidos/:id/pausa', PausarPedido, { erros: DO_PEDIDO })
	rota.post('/titular/pedidos/:id/retomada', RetomarPedido, { erros: DO_PEDIDO })
	rota.post('/titular/pedidos/:id/comentarios', ComentarPedido, { erros: DO_PEDIDO })
	rota.post('/titular/pedidos/:id/correcao', CorrigirDados, {
		erros: {
			...DO_PEDIDO,
			CLIENTE_NAO_ENCONTRADO: 404,
			LEAD_NAO_ENCONTRADO: 404,
			CORRECAO_EM_PEDIDO_DE_OUTRO_TIPO: 409,
			CORRECAO_SEM_CAMPOS: 422,
			/** O lead da captura (task 75): só nome e WhatsApp, e o WhatsApp de outro lead é outra pessoa a vincular. */
			CAMPO_FORA_DO_LEAD: 422,
			TELEFONE_DE_OUTRO_LEAD: 409,
		},
	})
	rota.post('/titular/pedidos/:id/resposta', ResponderPedido, {
		erros: {
			...DO_PEDIDO,
			...DA_COPIA,
			CLIENTE_NAO_ENCONTRADO: 404,
			RESPOSTA_SEM_CANAL: 422,
			RESPOSTA_SEM_NOME_DO_BANCO: 422,
			OUTRO_PEDIDO_ABERTO: 409,
		},
	})
	rota.post('/titular/pedidos/:id/recusa', RecusarPedido, {
		erros: {
			...DO_PEDIDO,
			CLIENTE_NAO_ENCONTRADO: 404,
			RECUSA_SEM_IDENTIDADE_EXIGE_MOTIVO: 409,
			RESPOSTA_SEM_CANAL: 422,
		},
	})
	rota.post('/titular/pedidos/:id/reenvio', ReenviarResposta, {
		erros: {
			...DO_PEDIDO,
			...DA_COPIA,
			CLIENTE_NAO_ENCONTRADO: 404,
			REENVIO_SEM_FALHA: 409,
			TITULAR_SEM_EMAIL: 422,
		},
	})
	rota.post('/titular/pedidos/:id/copia', GerarCopiaDosDados, {
		status: 201,
		erros: { ...DO_PEDIDO, ...DA_COPIA, CLIENTE_NAO_ENCONTRADO: 404 },
	})
	rota.post('/titular/pedidos/:id/copia/reenvio', ReenviarLinkDaCopia, {
		erros: { ...DO_PEDIDO, ...DA_COPIA, CLIENTE_NAO_ENCONTRADO: 404, TITULAR_SEM_EMAIL: 422 },
	})
	rota.post('/titular/pedidos/:id/copia/links', RegistrarLinkCopiado, {
		erros: { ...DO_PEDIDO, ...DA_COPIA, CLIENTE_NAO_ENCONTRADO: 404, TITULAR_TEM_EMAIL: 422 },
	})
}
