import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DispositivoRepository,
	DrizzleDispositivoRepository,
	MockDispositivoRepository,
} from './repositories'
import { RegistrarDispositivo, RemoverDispositivo } from './usecases'

const usecases = [
	{ token: RegistrarDispositivo, instance: RegistrarDispositivo },
	{ token: RemoverDispositivo, instance: RemoverDispositivo },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: DispositivoRepository, instance: MockDispositivoRepository }, ...usecases],
	integration: [{ token: DispositivoRepository, instance: DrizzleDispositivoRepository }, ...usecases],
	real: [{ token: DispositivoRepository, instance: DrizzleDispositivoRepository }, ...usecases],
}
