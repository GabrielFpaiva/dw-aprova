import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzlePreAnaliseRepository, MockPreAnaliseRepository, PreAnaliseRepository } from './repositories'
import { AtribuirPreAnalise } from './usecases'

/**
 * O repositório e a atribuição do Gerente (E-3b). Quem reavalia é a escrita de cada módulo, pela
 * `reavaliarPreAnalise` (task 106.5, E1).
 */
const usecases: InstanceRegistry['mock'] = [{ token: AtribuirPreAnalise, instance: AtribuirPreAnalise }]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: PreAnaliseRepository, instance: MockPreAnaliseRepository }, ...usecases],
	integration: [{ token: PreAnaliseRepository, instance: DrizzlePreAnaliseRepository }, ...usecases],
	real: [{ token: PreAnaliseRepository, instance: DrizzlePreAnaliseRepository }, ...usecases],
}
