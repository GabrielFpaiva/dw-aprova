import { Relogio, RelogioDoSistema } from '@hub/objects'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleFollowUpRepository,
	DrizzleLeiturasDoFollowUp,
	FollowUpRepository,
	LeiturasDoFollowUp,
	MockFollowUpRepository,
} from './repositories'
import { ListarFollowUps, RegistrarContatoDoFollowUp } from './usecases'

/**
 * Só os tokens deste módulo. Quem agenda (a análise de crédito do financiamento, o cancelamento da
 * condução) pede o `FollowUpRepository` daqui — no teste, passando os registries juntos ao `TestBed`; em
 * produção, pelo `src/index.ts`. As leituras (`LeiturasDoFollowUp`) são Drizzle nos três modos, como as do
 * Hub: são consultas sobre outras tabelas.
 */
const usecases: InstanceRegistry['mock'] = [
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: LeiturasDoFollowUp, instance: DrizzleLeiturasDoFollowUp },
	{ token: ListarFollowUps, instance: ListarFollowUps },
	{ token: RegistrarContatoDoFollowUp, instance: RegistrarContatoDoFollowUp },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: FollowUpRepository, instance: MockFollowUpRepository }, ...usecases],
	integration: [{ token: FollowUpRepository, instance: DrizzleFollowUpRepository }, ...usecases],
	real: [{ token: FollowUpRepository, instance: DrizzleFollowUpRepository }, ...usecases],
}
