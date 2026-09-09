import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ConviteRepository,
	DrizzleConviteRepository,
	DrizzleProcessosDoCorrespondente,
	DrizzleRedistribuicaoRepository,
	DrizzleUsuarioRepository,
	MockConviteRepository,
	MockProcessosDoCorrespondente,
	MockRedistribuicaoRepository,
	MockUsuarioRepository,
	ProcessosDoCorrespondente,
	RedistribuicaoRepository,
	UsuarioRepository,
} from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: UsuarioRepository, instance: MockUsuarioRepository },
		{ token: ConviteRepository, instance: MockConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: MockProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: MockRedistribuicaoRepository },
	],
	integration: [
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
	],
	real: [
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
	],
}
