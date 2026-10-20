import {
	CadastrarCliente,
	DeclararEstadoCivil,
	DeclararRenda,
	EditarContatoDoCliente,
	ListarClientes,
	ObterCliente,
} from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * Rotas que o Hub chama. `POST /clientes` é o cadastro manual (botão `Novo cliente`); o app
 * continua entrando por `POST /clientes/identificacao`, em `external.ts`.
 *
 * O CPF repetido responde 409 com o alcance de quem cadastra: `CLIENTE_JA_CADASTRADO` leva o
 * `clienteId` no corpo; `CLIENTE_FORA_DA_CARTEIRA` não leva nada além do código.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/clientes', CadastrarCliente, {
		status: 201,
		erros: {
			CLIENTE_JA_CADASTRADO: 409,
			CLIENTE_FORA_DA_CARTEIRA: 409,
		},
	})
	rota.get('/clientes', ListarClientes)
	rota.get('/clientes/:id', ObterCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	/** A renda declarada, que a checklist de documentos usa (spec 2026-09-28). Só o corretor da carteira. */
	rota.put('/clientes/:id/renda', DeclararRenda, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	/** O estado civil, que decide a certidão da segunda leva (task 105). Só o corretor da carteira, como a renda. */
	rota.put('/clientes/:id/estado-civil', DeclararEstadoCivil, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	/** O e-mail e o telefone pelo Hub (task 29). Mudar o e-mail derruba as sessões do app. */
	rota.patch('/clientes/:id/contato', EditarContatoDoCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404, TELEFONE_DE_OUTRO_LEAD: 409 },
	})
}
