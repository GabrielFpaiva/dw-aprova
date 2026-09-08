import type { InstanceRegistry } from '@shared/types/Registry'
import { ClienteRepository, DrizzleClienteRepository, MockClienteRepository } from './repositories'

const usecases: InstanceRegistry['mock'] = []

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ClienteRepository, instance: MockClienteRepository }, ...usecases],
	integration: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
	real: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
}
