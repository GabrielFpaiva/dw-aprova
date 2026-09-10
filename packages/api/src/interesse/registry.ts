import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleInteresseRepository, InteresseRepository, MockInteresseRepository } from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: InteresseRepository, instance: MockInteresseRepository }],
	integration: [{ token: InteresseRepository, instance: DrizzleInteresseRepository }],
	real: [{ token: InteresseRepository, instance: DrizzleInteresseRepository }],
}
