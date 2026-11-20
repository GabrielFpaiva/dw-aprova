import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DispositivoDaEquipeRepository,
	DispositivoRepository,
	DrizzleDispositivoDaEquipeRepository,
	DrizzleDispositivoRepository,
	MockDispositivoDaEquipeRepository,
	MockDispositivoRepository,
} from './repositories'
import {
	RegistrarDispositivo,
	RegistrarDispositivoDaEquipe,
	RemoverDispositivo,
	RemoverDispositivoDaEquipe,
} from './usecases'

const usecases = [
	{ token: RegistrarDispositivo, instance: RegistrarDispositivo },
	{ token: RemoverDispositivo, instance: RemoverDispositivo },
	{ token: RegistrarDispositivoDaEquipe, instance: RegistrarDispositivoDaEquipe },
	{ token: RemoverDispositivoDaEquipe, instance: RemoverDispositivoDaEquipe },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: DispositivoRepository, instance: MockDispositivoRepository },
		{ token: DispositivoDaEquipeRepository, instance: MockDispositivoDaEquipeRepository },
		...usecases,
	],
	integration: [
		{ token: DispositivoRepository, instance: DrizzleDispositivoRepository },
		{ token: DispositivoDaEquipeRepository, instance: DrizzleDispositivoDaEquipeRepository },
		...usecases,
	],
	real: [
		{ token: DispositivoRepository, instance: DrizzleDispositivoRepository },
		{ token: DispositivoDaEquipeRepository, instance: DrizzleDispositivoDaEquipeRepository },
		...usecases,
	],
}
