import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzlePreAnaliseRepository, MockPreAnaliseRepository, PreAnaliseRepository } from './repositories'

/** Só o repositório: quem reavalia é a escrita de cada módulo, pela `reavaliarPreAnalise` (task 106.5, E1). */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: PreAnaliseRepository, instance: MockPreAnaliseRepository }],
	integration: [{ token: PreAnaliseRepository, instance: DrizzlePreAnaliseRepository }],
	real: [{ token: PreAnaliseRepository, instance: DrizzlePreAnaliseRepository }],
}
