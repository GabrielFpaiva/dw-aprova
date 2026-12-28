import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleTrafegoRepository, TrafegoRepository } from '@trafego/repositories'
import { Relogio, RelogioDoSistema } from './objects'
import { DrizzleLeiturasDoHub, LeiturasDoHub } from './repositories'
import * as leituras from './usecases'

const instancias: InstanceRegistry['mock'] = [
	// O lado de leitura é a consulta: Drizzle nos três modos (ver LeiturasDoHub).
	{ token: LeiturasDoHub, instance: DrizzleLeiturasDoHub },
	{ token: Relogio, instance: RelogioDoSistema },
	// a coluna Tráfego da esteira (task 130.6)
	{ token: TrafegoRepository, instance: DrizzleTrafegoRepository },
	{ token: leituras.VisaoGeralGerente, instance: leituras.VisaoGeralGerente },
	{ token: leituras.LeadsDoGerente, instance: leituras.LeadsDoGerente },
	{ token: leituras.DesempenhoDosCorretores, instance: leituras.DesempenhoDosCorretores },
	{ token: leituras.DudaDoGerente, instance: leituras.DudaDoGerente },
	{ token: leituras.EsteiraDoGerente, instance: leituras.EsteiraDoGerente },
	{ token: leituras.TriagensDoCorrespondente, instance: leituras.TriagensDoCorrespondente },
	{ token: leituras.CarteiraDoCorretor, instance: leituras.CarteiraDoCorretor },
	{ token: leituras.InteressesDoCorretor, instance: leituras.InteressesDoCorretor },
	{ token: leituras.LeadsDoCorretor, instance: leituras.LeadsDoCorretor },
	{ token: leituras.NegociacaoDoCorretor, instance: leituras.NegociacaoDoCorretor },
	{ token: leituras.SimulacaoDoCorretor, instance: leituras.SimulacaoDoCorretor },
	{ token: leituras.NovaNegociacao, instance: leituras.NovaNegociacao },
	{ token: leituras.VisaoGeralCorretor, instance: leituras.VisaoGeralCorretor },
	{ token: leituras.CarteiraDeClientes, instance: leituras.CarteiraDeClientes },
	{ token: leituras.DetalheDoCliente, instance: leituras.DetalheDoCliente },
	{ token: leituras.InteressesDoCliente, instance: leituras.InteressesDoCliente },
	{ token: leituras.VisitasDoCliente, instance: leituras.VisitasDoCliente },
	{ token: leituras.HistoricoDoCliente, instance: leituras.HistoricoDoCliente },
	{ token: leituras.VisitasDaNegociacao, instance: leituras.VisitasDaNegociacao },
	{ token: leituras.HistoricoDaNegociacao, instance: leituras.HistoricoDaNegociacao },
	{ token: leituras.HistoricoDoProcesso, instance: leituras.HistoricoDoProcesso },
	{ token: leituras.ClientePorCpf, instance: leituras.ClientePorCpf },
	{ token: leituras.DetalheDaNegociacao, instance: leituras.DetalheDaNegociacao },
	{ token: leituras.FilaDeProcessos, instance: leituras.FilaDeProcessos },
	{ token: leituras.FilaDoFinanceiro, instance: leituras.FilaDoFinanceiro },
	{ token: leituras.EstoquePorEmpreendimento, instance: leituras.EstoquePorEmpreendimento },
	{ token: leituras.UnidadesDoEmpreendimento, instance: leituras.UnidadesDoEmpreendimento },
	{ token: leituras.EquipeComCarga, instance: leituras.EquipeComCarga },
	{ token: leituras.TrilhaDeAuditoria, instance: leituras.TrilhaDeAuditoria },
	{ token: leituras.VisaoGeralCorrespondente, instance: leituras.VisaoGeralCorrespondente },
	{ token: leituras.ProcessoDoCorrespondente, instance: leituras.ProcessoDoCorrespondente },
	{ token: leituras.DocumentoEmRevisao, instance: leituras.DocumentoEmRevisao },
	{ token: leituras.MinhaDisponibilidade, instance: leituras.MinhaDisponibilidade },
	{ token: leituras.FilaDePedidosDoTitular, instance: leituras.FilaDePedidosDoTitular },
	{ token: leituras.TitularesParaPedido, instance: leituras.TitularesParaPedido },
	{ token: leituras.DetalheDoPedidoDoTitular, instance: leituras.DetalheDoPedidoDoTitular },
	{ token: leituras.BuscaGlobal, instance: leituras.BuscaGlobal },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
