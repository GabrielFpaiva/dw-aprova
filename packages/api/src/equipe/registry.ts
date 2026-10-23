import { INSTANCE_REGISTRY as PRE_ANALISE_REGISTRY } from '@pre-analise/registry'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	CarteiraDoCorretor,
	ConviteRepository,
	DrizzleCarteiraDoCorretor,
	DrizzleConviteRepository,
	DrizzleProcessosDoCorrespondente,
	DrizzleRedistribuicaoRepository,
	DrizzleTriagensDelegadas,
	DrizzleUsuarioRepository,
	MockCarteiraDoCorretor,
	MockConviteRepository,
	MockProcessosDoCorrespondente,
	MockRedistribuicaoRepository,
	MockTriagensDelegadas,
	MockUsuarioRepository,
	ProcessosDoCorrespondente,
	RedistribuicaoRepository,
	TriagensDelegadas,
	UsuarioRepository,
} from './repositories'
import {
	AceitarConvite,
	ConvidarUsuario,
	CorretorDoLink,
	DefinirDisponibilidade,
	DesativarUsuario,
	EditarPermissoes,
	EscolherCorrespondente,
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
	CorretorDoLink,
	ListarEquipe,
	RedistribuirProcessos,
	ReenviarConvite,
	TransferirCarteira,
].map(instance => ({ token: instance, instance }))

/**
 * `PreAnaliseRepository` (task 106.5) entra junto, como no `documento/registry.ts`: a escolha do correspondente soma as
 * pré-análises abertas à carga (E-6), e a saída do correspondente deixa as dele sem dono (E-11). Quem monta o módulo de
 * equipe não precisa lembrar de montar o de pré-análise; sem ele, o token abstrato resolveria uma instância vazia.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		...PRE_ANALISE_REGISTRY.mock,
		{ token: UsuarioRepository, instance: MockUsuarioRepository },
		{ token: ConviteRepository, instance: MockConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: MockProcessosDoCorrespondente },
		{ token: TriagensDelegadas, instance: MockTriagensDelegadas },
		{ token: RedistribuicaoRepository, instance: MockRedistribuicaoRepository },
		{ token: CarteiraDoCorretor, instance: MockCarteiraDoCorretor },
		...usecases,
	],
	integration: [
		...PRE_ANALISE_REGISTRY.integration,
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: TriagensDelegadas, instance: DrizzleTriagensDelegadas },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
		{ token: CarteiraDoCorretor, instance: DrizzleCarteiraDoCorretor },
		...usecases,
	],
	real: [
		...PRE_ANALISE_REGISTRY.real,
		{ token: UsuarioRepository, instance: DrizzleUsuarioRepository },
		{ token: ConviteRepository, instance: DrizzleConviteRepository },
		{ token: ProcessosDoCorrespondente, instance: DrizzleProcessosDoCorrespondente },
		{ token: TriagensDelegadas, instance: DrizzleTriagensDelegadas },
		{ token: RedistribuicaoRepository, instance: DrizzleRedistribuicaoRepository },
		{ token: CarteiraDoCorretor, instance: DrizzleCarteiraDoCorretor },
		...usecases,
	],
}
