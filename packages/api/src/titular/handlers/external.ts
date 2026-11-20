import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'
import { ObterMeuPedidoDeEliminacao, PedirEliminacaoDaConta } from '@titular/usecases'

/**
 * Rotas que o app do cliente chama, com o token curto da identificação. O titular só abre o pedido de exclusão da
 * conta (Apple 5.1.1(v)); os demais pedidos continuam sendo registrados pela equipe.
 */
export const rotasExternas: RouteRegistrar = rota => {
	rota.post('/titular/eliminacao', PedirEliminacaoDaConta, {
		status: 201,
		middlewares: [portaDoApp],
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	/** Leitura, sem `portaDoApp`, como `/interesse`. */
	rota.get('/titular/eliminacao', ObterMeuPedidoDeEliminacao)
}
