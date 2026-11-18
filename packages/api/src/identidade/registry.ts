import type { InstanceRegistry } from '@shared/types/Registry'
import { RegistrarIdentidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: RegistrarIdentidade, instance: RegistrarIdentidade }]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
