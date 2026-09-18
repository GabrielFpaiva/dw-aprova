import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleLembreteRepository,
	DrizzleVisitaRepository,
	LembreteRepository,
	MockLembreteRepository,
	MockVisitaRepository,
	VisitaRepository,
} from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: VisitaRepository, instance: MockVisitaRepository },
		{ token: LembreteRepository, instance: MockLembreteRepository },
	],
	integration: [
		{ token: VisitaRepository, instance: DrizzleVisitaRepository },
		{ token: LembreteRepository, instance: DrizzleLembreteRepository },
	],
	real: [
		{ token: VisitaRepository, instance: DrizzleVisitaRepository },
		{ token: LembreteRepository, instance: DrizzleLembreteRepository },
	],
}
