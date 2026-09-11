import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSolicitacaoRepository,
	MockSolicitacaoRepository,
	SolicitacaoRepository,
} from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SolicitacaoRepository, instance: MockSolicitacaoRepository }],
	integration: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }],
	real: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }],
}
