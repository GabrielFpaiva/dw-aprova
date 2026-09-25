import * as leituras from '@hub/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * As leituras das telas do administrador (A01–A12) e do correspondente (C01–C07). Todas GET,
 * todas `somente-leitura`. A03 e A07 servem os dois papéis: o correspondente recebe o recorte
 * dele pela mesma rota.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/hub/admin/visao-geral', leituras.VisaoGeralAdmin)
	/** A do Dono (fase 2D). A de cima sai na 2E, com a A01. */
	rota.get('/hub/dono/visao-geral', leituras.VisaoGeralDono)
	rota.get('/hub/admin/leads', leituras.FilaDeLeads)
	rota.get('/hub/admin/clientes', leituras.CarteiraDeClientes)
	// Antes de `/:id`: senão "por-cpf" seria lido como o id de um cliente.
	rota.get('/hub/admin/clientes/por-cpf', leituras.ClientePorCpf, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	rota.get('/hub/admin/clientes/:id', leituras.DetalheDoCliente, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	rota.get('/hub/admin/negociacoes', leituras.ListaDeNegociacoes)
	rota.get('/hub/admin/negociacoes/:id', leituras.DetalheDaNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	rota.get('/hub/admin/financiamentos', leituras.FilaDeProcessos)
	rota.get('/hub/admin/financiamentos/:id', leituras.DetalheDoProcesso, {
		erros: { PROCESSO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/admin/imoveis', leituras.EstoquePorEmpreendimento)
	rota.get('/hub/admin/imoveis/:empreendimentoId', leituras.UnidadesDoEmpreendimento, {
		erros: { EMPREENDIMENTO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/admin/equipe', leituras.EquipeComCarga)
	rota.get('/hub/admin/auditoria', leituras.TrilhaDeAuditoria)
	/** `/titulares` antes de `/:id`, senão "titulares" seria lido como um id. */
	rota.get('/hub/admin/pedidos-do-titular', leituras.FilaDePedidosDoTitular)
	rota.get('/hub/admin/pedidos-do-titular/titulares', leituras.TitularesParaPedido)
	rota.get('/hub/admin/pedidos-do-titular/:id', leituras.DetalheDoPedidoDoTitular, {
		erros: { PEDIDO_NAO_ENCONTRADO: 404 },
	})

	rota.get('/hub/corretor/visao-geral', leituras.VisaoGeralCorretor)
	rota.get('/hub/corretor/leads', leituras.LeadsDoCorretor)
	rota.get('/hub/corretor/clientes', leituras.CarteiraDoCorretor)
	rota.get('/hub/corretor/interesses', leituras.InteressesDoCorretor)
	rota.get('/hub/corretor/negociacao/nova', leituras.NovaNegociacao, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/corretor/negociacoes/:id', leituras.NegociacaoDoCorretor, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	rota.get('/hub/correspondente/visao-geral', leituras.VisaoGeralCorrespondente)
	rota.get('/hub/correspondente/processos/:id', leituras.ProcessoDoCorrespondente, {
		erros: { PROCESSO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/correspondente/documentos/:id', leituras.DocumentoEmRevisao, {
		erros: { DOCUMENTO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/correspondente/disponibilidade', leituras.MinhaDisponibilidade)
}
