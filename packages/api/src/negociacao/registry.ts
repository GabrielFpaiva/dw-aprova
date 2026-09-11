import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleNegociacaoRepository, MockNegociacaoRepository, NegociacaoRepository } from './repositories'
import { IniciarNegociacao } from './usecases'

const usecases: InstanceRegistry['mock'] = [{ token: IniciarNegociacao, instance: IniciarNegociacao }]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: NegociacaoRepository, instance: MockNegociacaoRepository }, ...usecases],
	integration: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }, ...usecases],
	real: [{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository }, ...usecases],
}
