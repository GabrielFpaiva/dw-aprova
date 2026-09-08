import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleLeadRepository, LeadRepository, MockLeadRepository } from './repositories'
import { AbrirLead } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: AbrirLead, instance: AbrirLead }]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: LeadRepository, instance: MockLeadRepository }, ...usecases],
	integration: [{ token: LeadRepository, instance: DrizzleLeadRepository }, ...usecases],
	real: [{ token: LeadRepository, instance: DrizzleLeadRepository }, ...usecases],
}
