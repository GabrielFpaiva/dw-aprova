import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSessaoDeIdentidadeRepository,
	MockSessaoDeIdentidadeRepository,
	SessaoDeIdentidadeRepository,
} from './repositories'
import { AbrirSessaoDeIdentidade } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AbrirSessaoDeIdentidade, instance: AbrirSessaoDeIdentidade },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SessaoDeIdentidadeRepository, instance: MockSessaoDeIdentidadeRepository }, ...usecases],
	integration: [
		{ token: SessaoDeIdentidadeRepository, instance: DrizzleSessaoDeIdentidadeRepository },
		...usecases,
	],
	real: [{ token: SessaoDeIdentidadeRepository, instance: DrizzleSessaoDeIdentidadeRepository }, ...usecases],
}
