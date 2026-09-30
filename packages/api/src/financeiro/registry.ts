import type { InstanceRegistry } from '@shared/types/Registry'
import { DrizzleFinanceiroRepository, FinanceiroRepository, MockFinanceiroRepository } from './repositories'
import {
	EncerrarFinanceiro,
	ObterFinanceiro,
	RegistrarNotaEmitida,
	RegistrarPagamento,
	RegistrarPagamentoDaPrefeitura,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: ObterFinanceiro, instance: ObterFinanceiro },
	{ token: RegistrarPagamentoDaPrefeitura, instance: RegistrarPagamentoDaPrefeitura },
	{ token: RegistrarNotaEmitida, instance: RegistrarNotaEmitida },
	{ token: RegistrarPagamento, instance: RegistrarPagamento },
	{ token: EncerrarFinanceiro, instance: EncerrarFinanceiro },
]

/**
 * Só os tokens deste módulo. `NegociacaoRepository` vem do registry de origem; e o `RegistrarRetorno`
 * do financiamento, que abre o registro na conformidade, pede o `FinanceiroRepository` daqui — no
 * teste, passando os registries juntos ao `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: FinanceiroRepository, instance: MockFinanceiroRepository }, ...usecases],
	integration: [{ token: FinanceiroRepository, instance: DrizzleFinanceiroRepository }, ...usecases],
	real: [{ token: FinanceiroRepository, instance: DrizzleFinanceiroRepository }, ...usecases],
}
