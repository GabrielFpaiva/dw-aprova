import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleLeituraDaNegociacaoNoApp,
	DrizzleNegociacaoRepository,
	LeituraDaNegociacaoNoApp,
	MockLeituraDaNegociacaoNoApp,
	MockNegociacaoRepository,
	NegociacaoRepository,
} from './repositories'
import {
	AbrirNegociacaoDireta,
	AvancarEtapa,
	IniciarNegociacao,
	ListarNegociacoes,
	ObterMinhaNegociacao,
	ObterNegociacao,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AvancarEtapa, instance: AvancarEtapa },
	{ token: AbrirNegociacaoDireta, instance: AbrirNegociacaoDireta },
	{ token: IniciarNegociacao, instance: IniciarNegociacao },
	{ token: ListarNegociacoes, instance: ListarNegociacoes },
	{ token: ObterMinhaNegociacao, instance: ObterMinhaNegociacao },
	{ token: ObterNegociacao, instance: ObterNegociacao },
]

/**
 * Só os tokens deste módulo. `InteresseRepository` e `UnidadeRepository` vêm dos registries de
 * origem — no teste, passando todos ao `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: NegociacaoRepository, instance: MockNegociacaoRepository },
		{ token: LeituraDaNegociacaoNoApp, instance: MockLeituraDaNegociacaoNoApp },
		...usecases,
	],
	integration: [
		{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository },
		{ token: LeituraDaNegociacaoNoApp, instance: DrizzleLeituraDaNegociacaoNoApp },
		...usecases,
	],
	real: [
		{ token: NegociacaoRepository, instance: DrizzleNegociacaoRepository },
		{ token: LeituraDaNegociacaoNoApp, instance: DrizzleLeituraDaNegociacaoNoApp },
		...usecases,
	],
}
