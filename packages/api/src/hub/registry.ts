import type { InstanceRegistry } from '@shared/types/Registry'
import { Relogio, RelogioDoSistema } from './objects'
import { DrizzleLeiturasDoHub, LeiturasDoHub } from './repositories'
import { VisaoGeralAdmin } from './usecases'

const instancias: InstanceRegistry['mock'] = [
	// O lado de leitura é a consulta: Drizzle nos três modos (ver LeiturasDoHub).
	{ token: LeiturasDoHub, instance: DrizzleLeiturasDoHub },
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: VisaoGeralAdmin, instance: VisaoGeralAdmin },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
