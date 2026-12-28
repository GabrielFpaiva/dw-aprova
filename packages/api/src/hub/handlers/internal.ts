import * as leituras from '@hub/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * As leituras das telas do Hub. Todas GET, todas `somente-leitura`. O prefixo `/hub/admin` ficou do
 * admin que o Gerente substituiu; a A03 serve o Gerente e o correspondente, que recebe o recorte dele pela
 * mesma rota, e a A07 é só do correspondente.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.get('/hub/gerente/visao-geral', leituras.VisaoGeralGerente)
	// A02 do Gerente (task 53): a fila de leads de todos os corretores, só leitura.
	rota.get('/hub/gerente/leads', leituras.LeadsDoGerente)
	// Task 73: metas e desempenho dos corretores no mês. Rota nova, sem o apelido `/hub/dono`.
	rota.get('/hub/gerente/desempenho', leituras.DesempenhoDosCorretores)
	// Task 130.1: a esteira de leads.
	rota.get('/hub/gerente/esteira', leituras.EsteiraDoGerente)
	// Task 130.5: a aba Duda. As ações dela são do `atendimento`.
	rota.get('/hub/gerente/duda', leituras.DudaDoGerente)
	// Task 59: os caminhos de antes de `DONO` virar `GERENTE`, só pelo deploy em que a Vercel e o Render
	// sobem em momentos diferentes (o site velho contra a API nova). Saem na PR seguinte.
	rota.get('/hub/dono/visao-geral', leituras.VisaoGeralGerente)
	rota.get('/hub/dono/leads', leituras.LeadsDoGerente)
	rota.get('/hub/admin/clientes', leituras.CarteiraDeClientes)
	// Antes de `/:id`: senão "por-cpf" seria lido como o id de um cliente.
	rota.get('/hub/admin/clientes/por-cpf', leituras.ClientePorCpf, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	rota.get('/hub/admin/clientes/:id', leituras.DetalheDoCliente, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
	// As abas do cliente (D05 e B16): o corretor lê as do cliente da carteira dele.
	rota.get('/hub/admin/clientes/:id/interesses', leituras.InteressesDoCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/admin/clientes/:id/visitas', leituras.VisitasDoCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/admin/clientes/:id/historico', leituras.HistoricoDoCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/admin/negociacoes/:id', leituras.DetalheDaNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	// As abas da negociação (B08): o corretor lê as da negociação dele.
	rota.get('/hub/admin/negociacoes/:id/visitas', leituras.VisitasDaNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	rota.get('/hub/admin/negociacoes/:id/historico', leituras.HistoricoDaNegociacao, {
		erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 },
	})
	rota.get('/hub/admin/financiamentos', leituras.FilaDeProcessos)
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
	// C04 pelo corretor (task 66): o processo de uma negociação da carteira dele.
	rota.get('/hub/corretor/processos/:id/simulacao', leituras.SimulacaoDoCorretor, {
		erros: { PROCESSO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/correspondente/visao-geral', leituras.VisaoGeralCorrespondente)
	// Task 62: os leads cuja triagem o Gerente delegou a ele, no painel da C01.
	rota.get('/hub/correspondente/triagens', leituras.TriagensDoCorrespondente)
	rota.get('/hub/correspondente/processos/:id', leituras.ProcessoDoCorrespondente, {
		erros: { PROCESSO_NAO_ENCONTRADO: 404 },
	})
	// Task 19: a aba Histórico da C02, do correspondente com o processo atribuído.
	rota.get('/hub/correspondente/processos/:id/historico', leituras.HistoricoDoProcesso, {
		erros: { PROCESSO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/correspondente/documentos/:id', leituras.DocumentoEmRevisao, {
		erros: { DOCUMENTO_NAO_ENCONTRADO: 404 },
	})
	rota.get('/hub/correspondente/disponibilidade', leituras.MinhaDisponibilidade)
	// Task 69: a fila de quem registra o financeiro (Gerente e financeiro). Fora de `/hub` como as rotas
	// do módulo (`/negociacoes/:id/financeiro…`), que ela lista.
	rota.get('/financeiros', leituras.FilaDoFinanceiro)
	// G01: a busca da navbar, dos três papéis; cada um recebe o recorte dele.
	rota.get('/hub/busca', leituras.BuscaGlobal)
}
