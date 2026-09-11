import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleNegociacaoRepository, MockNegociacaoRepository, NegociacaoRepository } from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: NegociacaoRepository, instance: MockNegociacaoRepository }],
	integration: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }],
	real: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }],
}
