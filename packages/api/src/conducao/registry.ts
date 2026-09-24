import type { InstanceRegistry } from '@shared/types/Registry'
import {
	AvisarDesistencia,
	CancelarNegociacao,
	SinalizarDocumentacaoAnexada,
	TrocarUnidade,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvisarDesistencia, instance: AvisarDesistencia },
	{ token: CancelarNegociacao, instance: CancelarNegociacao },
	{ token: SinalizarDocumentacaoAnexada, instance: SinalizarDocumentacaoAnexada },
	{ token: TrocarUnidade, instance: TrocarUnidade },
]

/**
 * Só os usecases: `conducao` não tem repositório próprio. Negociação, estoque, financiamento,
 * solicitação, documento e equipe vêm dos registries de origem — no teste, passando todos ao
 * `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: usecases,
	integration: usecases,
	real: usecases,
}
