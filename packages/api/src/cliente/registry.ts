import type { InstanceRegistry } from '@shared/types/Registry'
import { ClienteRepository, DrizzleClienteRepository, MockClienteRepository } from './repositories'
import { IdentificarCliente, ListarClientes, ObterCliente } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: IdentificarCliente, instance: IdentificarCliente },
	{ token: ListarClientes, instance: ListarClientes },
	{ token: ObterCliente, instance: ObterCliente },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ClienteRepository, instance: MockClienteRepository }, ...usecases],
	integration: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
	real: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
}
