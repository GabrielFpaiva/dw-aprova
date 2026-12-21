import type { InstanceRegistry } from '@shared/types/Registry'
import {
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
	CadastrarLeadPeloHub,
	CapturarLead,
	DelegarTriagem,
	EncerrarSemPossibilidade,
	EnviarLead,
	LerLeadAberto,
	LiberarContinuacao,
	ListarLeads,
	RecusarLead,
	RegistrarContato,
	RetomarTriagem,
	TriarLead,
	VincularLeadAoCliente,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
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
