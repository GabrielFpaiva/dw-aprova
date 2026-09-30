import type { InstanceRegistry } from '@shared/types/Registry'
import { AnotacaoRepository, DrizzleAnotacaoRepository, MockAnotacaoRepository } from './repositories'
import { AnotarEtapa } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: AnotarEtapa, instance: AnotarEtapa }]

/**
 * Só os tokens deste módulo. `NegociacaoRepository` vem do registry de origem — no teste, passando
 * os dois ao `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: AnotacaoRepository, instance: MockAnotacaoRepository }, ...usecases],
	integration: [{ token: AnotacaoRepository, instance: DrizzleAnotacaoRepository }, ...usecases],
	real: [{ token: AnotacaoRepository, instance: DrizzleAnotacaoRepository }, ...usecases],
}
