import { ListarEmpreendimentos, ListarUnidades, ObterEmpreendimento } from '@estoque/usecases'
import type { RouteRegistrar } from '@shared/http/App'

export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/empreendimentos', ListarEmpreendimentos)
	rota.get('/empreendimentos/:id', ObterEmpreendimento, { erros: { EMPREENDIMENTO_NAO_ENCONTRADO: 404 } })
	rota.get('/empreendimentos/:empreendimentoId/unidades', ListarUnidades, {
		erros: { EMPREENDIMENTO_NAO_ENCONTRADO: 404 },
	})
}
