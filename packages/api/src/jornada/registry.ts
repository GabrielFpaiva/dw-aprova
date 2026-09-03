import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleJornadaRepository, JornadaRepository, MockJornadaRepository } from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: JornadaRepository, instance: MockJornadaRepository }],
	integration: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }],
	real: [{ token: JornadaRepository, instance: DrizzleJornadaRepository }],
}
