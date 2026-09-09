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
import {
	AceitarConvite,
	ConvidarUsuario,
	DefinirDisponibilidade,
	DesativarUsuario,
	EditarPermissoes,
	EscolherCorrespondente,
	ListarEquipe,
	RedistribuirProcessos,
} from './usecases'

const usecases = [
	AceitarConvite,
	ConvidarUsuario,
	DefinirDisponibilidade,
	DesativarUsuario,
	EditarPermissoes,
	EscolherCorrespondente,
	ListarEquipe,
	RedistribuirProcessos,
].map(instance => ({ token: instance, instance }))

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: UsuarioRepository, instance: MockUsuarioRepository },
		{ token: ConviteRepository, instance: MockConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: MockProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: MockRedistribuicaoRepository },
		...usecases,
	],
	integration: [
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
		...usecases,
	],
	real: [
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
		...usecases,
	],
}
