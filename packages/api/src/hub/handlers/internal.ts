import {
	CarteiraDeClientes,
	DetalheDaNegociacao,
	DetalheDoCliente,
	DetalheDoProcesso,
	FilaDeLeads,
	FilaDeProcessos,
	ListaDeNegociacoes,
	VisaoGeralAdmin,
} from '@hub/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** As leituras das telas do administrador (A01–A12). Todas GET, todas `somente-leitura`. */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/hub/admin/visao-geral', VisaoGeralAdmin)
	rota.get('/hub/admin/leads', FilaDeLeads)
	rota.get('/hub/admin/clientes', CarteiraDeClientes)
	rota.get('/hub/admin/clientes/:id', DetalheDoCliente, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	rota.get('/hub/admin/negociacoes', ListaDeNegociacoes)
	rota.get('/hub/admin/negociacoes/:id', DetalheDaNegociacao, { erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 } })
	rota.get('/hub/admin/financiamentos', FilaDeProcessos)
	rota.get('/hub/admin/financiamentos/:id', DetalheDoProcesso, { erros: { PROCESSO_NAO_ENCONTRADO: 404 } })
}
