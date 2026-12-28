import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleTrafegoRepository, TrafegoRepository } from '@trafego/repositories'
import {
	DistribuicaoRepository,
	DrizzleEnvioDoLeadRepository,
	DrizzleLeadRepository,
	EnvioDoLeadRepository,
	LeadRepository,
	LeituraDoLeadAberto,
	MockEnvioDoLeadRepository,
	MockLeadRepository,
} from './repositories'
import {
	AbrirLead,
	AceitarLead,
	ApagarLeadSemContato,
	AvisarGerenteSemContato,
	CadastrarLeadPeloHub,
	CapturarLead,
	CobrarPrimeiroContato,
	DefinirPausaNaDistribuicao,
	DelegarTriagem,
	DevolverLeadAGerente,
	EncerrarSemPossibilidade,
	EnviarLead,
	EnviarLeadPelaDistribuicao,
	LerLeadAberto,
	LiberarContinuacao,
	ListarLeads,
	PausarPorFaltaDeResposta,
	RecusarLead,
	RegistrarContato,
	RetomarTriagem,
	TriarLead,
	VerDistribuicao,
	VincularLeadAoCliente,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	// a campanha do lead aberto (task 130.6): só leitura, Drizzle nos três modos
	{ token: TrafegoRepository, instance: DrizzleTrafegoRepository },
	{ token: AbrirLead, instance: AbrirLead },
	{ token: AceitarLead, instance: AceitarLead },
	{ token: ApagarLeadSemContato, instance: ApagarLeadSemContato },
	{ token: EnviarLead, instance: EnviarLead },
	{ token: RecusarLead, instance: RecusarLead },
	{ token: CadastrarLeadPeloHub, instance: CadastrarLeadPeloHub },
	{ token: CapturarLead, instance: CapturarLead },
	{ token: DelegarTriagem, instance: DelegarTriagem },
	{ token: EncerrarSemPossibilidade, instance: EncerrarSemPossibilidade },
	{ token: LiberarContinuacao, instance: LiberarContinuacao },
	{ token: ListarLeads, instance: ListarLeads },
	{ token: RegistrarContato, instance: RegistrarContato },
	{ token: RetomarTriagem, instance: RetomarTriagem },
	{ token: TriarLead, instance: TriarLead },
	{ token: VincularLeadAoCliente, instance: VincularLeadAoCliente },
	// a distribuição automática (08/12/2026, refeita em 21/12): consulta sobre a fila, só Drizzle nos três modos, como as rotinas
	{ token: DistribuicaoRepository, instance: DistribuicaoRepository },
	{ token: VerDistribuicao, instance: VerDistribuicao },
	{ token: DefinirPausaNaDistribuicao, instance: DefinirPausaNaDistribuicao },
	{ token: PausarPorFaltaDeResposta, instance: PausarPorFaltaDeResposta },
	{ token: EnviarLeadPelaDistribuicao, instance: EnviarLeadPelaDistribuicao },
	{ token: DevolverLeadAGerente, instance: DevolverLeadAGerente },
	{ token: CobrarPrimeiroContato, instance: CobrarPrimeiroContato },
	{ token: AvisarGerenteSemContato, instance: AvisarGerenteSemContato },
	// a folha do lead aberto (130.3): leitura de várias tabelas, só Drizzle nos três modos, como as do Hub
	{ token: LeituraDoLeadAberto, instance: LeituraDoLeadAberto },
	{ token: LerLeadAberto, instance: LerLeadAberto },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: LeadRepository, instance: MockLeadRepository },
		{ token: EnvioDoLeadRepository, instance: MockEnvioDoLeadRepository },
		...usecases,
	],
	integration: [
		{ token: LeadRepository, instance: DrizzleLeadRepository },
		{ token: EnvioDoLeadRepository, instance: DrizzleEnvioDoLeadRepository },
		...usecases,
	],
	real: [
		{ token: LeadRepository, instance: DrizzleLeadRepository },
		{ token: EnvioDoLeadRepository, instance: DrizzleEnvioDoLeadRepository },
		...usecases,
	],
}
