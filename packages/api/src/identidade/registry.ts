import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSessaoDeIdentidadeRepository,
	MockSessaoDeIdentidadeRepository,
	SessaoDeIdentidadeRepository,
} from './repositories'
import {
	AbrirSessaoDeIdentidade,
	AplicarDecisaoDaIdentidade,
	ConferirSessoesDeIdentidade,
	ConsultarSessaoDeIdentidade,
	ReceberAvisoDaDidit,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AbrirSessaoDeIdentidade, instance: AbrirSessaoDeIdentidade },
	{ token: AplicarDecisaoDaIdentidade, instance: AplicarDecisaoDaIdentidade },
	{ token: ConsultarSessaoDeIdentidade, instance: ConsultarSessaoDeIdentidade },
	{ token: ConferirSessoesDeIdentidade, instance: ConferirSessoesDeIdentidade },
	{ token: ReceberAvisoDaDidit, instance: ReceberAvisoDaDidit },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SessaoDeIdentidadeRepository, instance: MockSessaoDeIdentidadeRepository }, ...usecases],
	integration: [
		{ token: SessaoDeIdentidadeRepository, instance: DrizzleSessaoDeIdentidadeRepository },
		...usecases,
	],
	real: [{ token: SessaoDeIdentidadeRepository, instance: DrizzleSessaoDeIdentidadeRepository }, ...usecases],
}
