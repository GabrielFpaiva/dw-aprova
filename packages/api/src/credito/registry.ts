import { Relogio, RelogioDoSistema } from '@hub/objects'
import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ConsultaSerasaRepository,
	DrizzleConsultaSerasaRepository,
	MockConsultaSerasaRepository,
} from './repositories'
import { ConsultarCredito } from './usecases'

/** O provider do bureau não mora aqui: é infraestrutura, registrada no `SHARED_REGISTRY`. */
const usecases: InstanceRegistry['mock'] = [
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: ConsultarCredito, instance: ConsultarCredito },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConsultaSerasaRepository, instance: MockConsultaSerasaRepository }, ...usecases],
	integration: [{ token: ConsultaSerasaRepository, instance: DrizzleConsultaSerasaRepository }, ...usecases],
	real: [{ token: ConsultaSerasaRepository, instance: DrizzleConsultaSerasaRepository }, ...usecases],
}
