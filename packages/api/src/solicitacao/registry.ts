import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleSolicitacaoRepository,
	MockSolicitacaoRepository,
	SolicitacaoRepository,
} from './repositories'
import {
	AbrirSolicitacao,
	AprovarSolicitacao,
	CancelarSolicitacao,
	ListarSolicitacoes,
	RecusarSolicitacao,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AbrirSolicitacao, instance: AbrirSolicitacao },
	{ token: AprovarSolicitacao, instance: AprovarSolicitacao },
	{ token: CancelarSolicitacao, instance: CancelarSolicitacao },
	{ token: ListarSolicitacoes, instance: ListarSolicitacoes },
	{ token: RecusarSolicitacao, instance: RecusarSolicitacao },
]

/** Só os tokens deste módulo; negociação, estoque e financiamento vêm dos registries de origem. */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: SolicitacaoRepository, instance: MockSolicitacaoRepository }, ...usecases],
	integration: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }, ...usecases],
	real: [{ token: SolicitacaoRepository, instance: DrizzleSolicitacaoRepository }, ...usecases],
}
