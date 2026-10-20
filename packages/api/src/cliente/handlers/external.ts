import { ObterMeusDados } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * A rota que o app do cliente chama (task 31): o Perfil. Singular, distinta do `/clientes` do Hub. Leitura, sem
 * `portaDoApp`, como `/negociacao`.
 */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/cliente', ObterMeusDados, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
}
