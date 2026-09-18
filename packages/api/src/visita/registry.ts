import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleVisitaRepository, MockVisitaRepository, VisitaRepository } from './repositories'

/**
 * Só os tokens deste módulo. `InteresseRepository` é registrado pelo registry de origem —
 * em produção pelo `src/index.ts`, no teste passando os dois registries ao `TestBed`.
 * Registrar de novo aqui criaria uma segunda implementação do mesmo token.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: VisitaRepository, instance: MockVisitaRepository }],
	integration: [{ token: VisitaRepository, instance: DrizzleVisitaRepository }],
	real: [{ token: VisitaRepository, instance: DrizzleVisitaRepository }],
}
