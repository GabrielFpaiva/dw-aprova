import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleLembreteRepository,
	DrizzleVisitaRepository,
	LembreteRepository,
	MockLembreteRepository,
	MockVisitaRepository,
	VisitaRepository,
} from './repositories'
import {
	AgendarVisita,
	CancelarVisita,
	ListarVisitas,
	ReagendarVisita,
	RegistrarDesfecho,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AgendarVisita, instance: AgendarVisita },
	{ token: CancelarVisita, instance: CancelarVisita },
	{ token: ListarVisitas, instance: ListarVisitas },
	{ token: ReagendarVisita, instance: ReagendarVisita },
	{ token: RegistrarDesfecho, instance: RegistrarDesfecho },
]

/**
 * Só os tokens deste módulo. `InteresseRepository` é registrado pelo registry de origem —
 * em produção pelo `src/index.ts`, no teste passando os dois registries ao `TestBed`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: VisitaRepository, instance: MockVisitaRepository },
		{ token: LembreteRepository, instance: MockLembreteRepository },
		...usecases,
	],
	integration: [
		{ token: VisitaRepository, instance: DrizzleVisitaRepository },
		{ token: LembreteRepository, instance: DrizzleLembreteRepository },
		...usecases,
	],
	real: [
		{ token: VisitaRepository, instance: DrizzleVisitaRepository },
		{ token: LembreteRepository, instance: DrizzleLembreteRepository },
		...usecases,
	],
}
