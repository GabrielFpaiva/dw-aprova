import type { InstanceRegistry } from '@shared/types/Registry'
import { EnvioDeCodigo, EnvioDeCodigoPorEmail } from './envio'
import {
	DesafioRepository,
	DrizzleDesafioRepository,
	DrizzleSessaoRepository,
	MockDesafioRepository,
	MockSessaoRepository,
	SessaoRepository,
} from './repositories'
import { IdentificarCliente, VerificarCodigo } from './usecases'

/** As Tasks 8 e 9 acrescentam aqui o usecase de cada uma. */
const usecases: InstanceRegistry['real'] = [
	{ token: IdentificarCliente, instance: IdentificarCliente },
	{ token: VerificarCodigo, instance: VerificarCodigo },
]

const envio = { token: EnvioDeCodigo, instance: EnvioDeCodigoPorEmail }

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: DesafioRepository, instance: MockDesafioRepository },
		{ token: SessaoRepository, instance: MockSessaoRepository },
		envio,
		...usecases,
	],
	integration: [
		{ token: DesafioRepository, instance: DrizzleDesafioRepository },
		{ token: SessaoRepository, instance: DrizzleSessaoRepository },
		envio,
		...usecases,
	],
	real: [
		{ token: DesafioRepository, instance: DrizzleDesafioRepository },
		{ token: SessaoRepository, instance: DrizzleSessaoRepository },
		envio,
		...usecases,
	],
}
