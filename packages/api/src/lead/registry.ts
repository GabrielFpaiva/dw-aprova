import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleEnvioDoLeadRepository,
	DrizzleLeadRepository,
	EnvioDoLeadRepository,
	EsteiraRepository,
	LeadRepository,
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
	DefinirEsteira,
	DefinirRecebimentoDeLeads,
	DelegarTriagem,
	DevolverLeadAGerente,
	EncerrarSemPossibilidade,
	EnviarLead,
	EnviarLeadPelaEsteira,
	LiberarContinuacao,
	ListarLeads,
	RecusarLead,
	RegistrarContato,
	RetomarTriagem,
	TriarLead,
	VerEsteira,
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
	// a esteira automática (08/12/2026): consulta sobre a fila, só Drizzle nos três modos, como as rotinas
	{ token: EsteiraRepository, instance: EsteiraRepository },
	{ token: VerEsteira, instance: VerEsteira },
	{ token: DefinirEsteira, instance: DefinirEsteira },
	{ token: DefinirRecebimentoDeLeads, instance: DefinirRecebimentoDeLeads },
	{ token: EnviarLeadPelaEsteira, instance: EnviarLeadPelaEsteira },
	{ token: DevolverLeadAGerente, instance: DevolverLeadAGerente },
	{ token: CobrarPrimeiroContato, instance: CobrarPrimeiroContato },
	{ token: AvisarGerenteSemContato, instance: AvisarGerenteSemContato },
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
