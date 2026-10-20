import type { InstanceRegistry } from '@shared/types/Registry'
import { LimiteDeIdentificacao } from './objects'
import { ClienteRepository, DrizzleClienteRepository, MockClienteRepository } from './repositories'
import {
	CadastrarCliente,
	DeclararEstadoCivil,
	DeclararRenda,
	EditarContatoDoCliente,
	ListarClientes,
	ObterCliente,
	ObterMeusDados,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: CadastrarCliente, instance: CadastrarCliente },
	{ token: DeclararEstadoCivil, instance: DeclararEstadoCivil },
	{ token: DeclararRenda, instance: DeclararRenda },
	{ token: EditarContatoDoCliente, instance: EditarContatoDoCliente },
	{ token: ListarClientes, instance: ListarClientes },
	{ token: ObterCliente, instance: ObterCliente },
	{ token: ObterMeusDados, instance: ObterMeusDados },
	// em memória e singleton no container: o atrito da identificação do app (task 52, camada 2)
	{ token: LimiteDeIdentificacao, instance: LimiteDeIdentificacao },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ClienteRepository, instance: MockClienteRepository }, ...usecases],
	integration: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
	real: [{ token: ClienteRepository, instance: DrizzleClienteRepository }, ...usecases],
}
