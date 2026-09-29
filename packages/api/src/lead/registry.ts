import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleLeadRepository, LeadRepository, MockLeadRepository } from './repositories'
import {
	AbrirLead,
	CadastrarLeadPeloHub,
	EncerrarSemPossibilidade,
	LiberarContinuacao,
	ListarLeads,
	RegistrarContato,
	TentarCreditoDoLead,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AbrirLead, instance: AbrirLead },
	{ token: CadastrarLeadPeloHub, instance: CadastrarLeadPeloHub },
	{ token: EncerrarSemPossibilidade, instance: EncerrarSemPossibilidade },
	{ token: LiberarContinuacao, instance: LiberarContinuacao },
	{ token: ListarLeads, instance: ListarLeads },
	{ token: RegistrarContato, instance: RegistrarContato },
	{ token: TentarCreditoDoLead, instance: TentarCreditoDoLead },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: LeadRepository, instance: MockLeadRepository }, ...usecases],
	integration: [{ token: LeadRepository, instance: DrizzleLeadRepository }, ...usecases],
	real: [{ token: LeadRepository, instance: DrizzleLeadRepository }, ...usecases],
}
