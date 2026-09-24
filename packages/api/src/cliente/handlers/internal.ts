import { CadastrarCliente, ListarClientes, ObterCliente } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * Rotas que o Hub chama. `POST /clientes` é o cadastro manual (botão `Novo cliente`); o app
 * continua entrando por `POST /clientes/identificacao`, em `external.ts`.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/clientes', CadastrarCliente, {
		status: 201,
		erros: {
			CLIENTE_JA_CADASTRADO: 409,
			CORRETOR_INVALIDO: 422,
			CORRETOR_DE_OUTRA_CARTEIRA: 403,
			CONSENTIMENTO_OBRIGATORIO: 422,
		},
	})
	rota.get('/clientes', ListarClientes)
	rota.get('/clientes/:id', ObterCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
}
