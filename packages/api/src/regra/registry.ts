import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleRegrasOperacionais, RegrasOperacionais } from './repositories'
import { EditarRegrasOperacionais, VerRegrasOperacionais } from './usecases'

/** Drizzle nos três modos, como `rotina/registry.ts`: a regra só existe no Postgres. */
const instancias: InstanceRegistry['mock'] = [
	{ token: RegrasOperacionais, instance: DrizzleRegrasOperacionais },
	{ token: VerRegrasOperacionais, instance: VerRegrasOperacionais },
	{ token: EditarRegrasOperacionais, instance: EditarRegrasOperacionais },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
