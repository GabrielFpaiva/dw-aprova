import { DeclararMeuEstadoCivil, ObterMeusDados } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'
import { portaDoApp } from '@shared/http/middlewares/PortaDoApp'

/**
 * As rotas que o app do cliente chama (task 31): o Perfil. Singular, distinta do `/clientes` do Hub. A leitura não
 * tem `portaDoApp`, como `/negociacao`; a escrita tem, como as do `/jornada`.
 */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/cliente', ObterMeusDados, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })

	/** O estado civil pelo app (task 106, frente D): a 05B e a 20.1. Troca com o processo andando só pelo corretor. */
	rota.put('/cliente/estado-civil', DeclararMeuEstadoCivil, {
		middlewares: [portaDoApp],
		erros: { CLIENTE_NAO_ENCONTRADO: 404, ESTADO_CIVIL_JA_DECLARADO: 409 },
	})
}
