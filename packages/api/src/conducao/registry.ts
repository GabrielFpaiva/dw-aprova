import type { InstanceRegistry } from '@shared/types/Registry'
import { AvisarDesistencia, CancelarNegociacao, TrocarUnidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvisarDesistencia, instance: AvisarDesistencia },
	{ token: CancelarNegociacao, instance: CancelarNegociacao },
	{ token: TrocarUnidade, instance: TrocarUnidade },
]

/**
 * Só os usecases: `conducao` não tem repositório próprio. Negociação, estoque, financiamento e
 * solicitação vêm dos registries de origem — no teste, passando todos ao `TestBed`; em produção,
 * pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
