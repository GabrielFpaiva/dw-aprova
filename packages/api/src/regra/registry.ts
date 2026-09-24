import { DrizzleLimiteDoBucket, LimiteDoBucket, MockLimiteDoBucket } from '@shared/storage'
import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleRegrasOperacionais, RegrasOperacionais } from './repositories'
import { EditarRegrasOperacionais, VerRegrasOperacionais } from './usecases'

/**
 * Drizzle nos três modos, como `rotina/registry.ts`: a regra só existe no Postgres. O limite do
 * bucket é SQL na mesma transação e se pula sozinho sem o schema `storage`; o mock só no modo
 * `mock`, e os testes que precisam dele o registram por cima.
 */
const comuns: InstanceRegistry['mock'] = [
	{ token: RegrasOperacionais, instance: DrizzleRegrasOperacionais },
	{ token: VerRegrasOperacionais, instance: VerRegrasOperacionais },
	{ token: EditarRegrasOperacionais, instance: EditarRegrasOperacionais },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [...comuns, { token: LimiteDoBucket, instance: MockLimiteDoBucket }],
	integration: [...comuns, { token: LimiteDoBucket, instance: DrizzleLimiteDoBucket }],
	real: [...comuns, { token: LimiteDoBucket, instance: DrizzleLimiteDoBucket }],
}
