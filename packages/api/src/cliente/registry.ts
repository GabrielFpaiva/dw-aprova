import type { InstanceRegistry } from '@shared/types/Registry'
import { ClienteRepository, DrizzleClienteRepository, MockClienteRepository } from './repositories'
import { IdentificarCliente } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: IdentificarCliente, instance: IdentificarCliente }]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ClienteRepository, instance: MockClienteRepository }, ...usecases],
	integration: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
	real: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
}
