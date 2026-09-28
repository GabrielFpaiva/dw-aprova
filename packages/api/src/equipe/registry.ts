import type { InstanceRegistry } from '@shared/types/Registry'
import {
	CarteiraDoCorretor,
	ConviteRepository,
	DrizzleCarteiraDoCorretor,
	DrizzleConviteRepository,
	DrizzleProcessosDoCorrespondente,
	DrizzleRedistribuicaoRepository,
	DrizzleUsuarioRepository,
	MockCarteiraDoCorretor,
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
	EscolherCorretor,
	ListarEquipe,
	RedistribuirProcessos,
	ReenviarConvite,
	TransferirCarteira,
} from './usecases'

const usecases = [
	AceitarConvite,
	ConvidarUsuario,
	DefinirDisponibilidade,
	DesativarUsuario,
	EditarPermissoes,
	EscolherCorrespondente,
	EscolherCorretor,
	ListarEquipe,
	RedistribuirProcessos,
	ReenviarConvite,
	TransferirCarteira,
].map(instance => ({ token: instance, instance }))

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: UsuarioRepository, instance: MockUsuarioRepository },
		{ token: ConviteRepository, instance: MockConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: MockProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: MockRedistribuicaoRepository },
		{ token: CarteiraDoCorretor, instance: MockCarteiraDoCorretor },
		...usecases,
	],
	integration: [
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
		{ token: CarteiraDoCorretor, instance: DrizzleCarteiraDoCorretor },
		...usecases,
	],
	real: [
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
		{ token: CarteiraDoCorretor, instance: DrizzleCarteiraDoCorretor },
		...usecases,
	],
}
