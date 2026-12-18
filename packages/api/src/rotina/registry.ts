import { DrizzleFollowUpRepository, FollowUpRepository } from '@followup/repositories'
import { Relogio, RelogioDoSistema } from '@hub/objects'
import { EsteiraRepository } from '@lead/repositories'
import { DrizzleRegrasOperacionais, RegrasOperacionais } from '@regra/repositories'
import type { InstanceRegistry } from '@shared/types/Registry'
import { Candidatos, DrizzleCandidatos } from './repositories'
import {
	AvisarFollowUpDoDia,
	EnviarLembreteDeVisita,
	RecolherAnexoAbandonado,
	ReconsultarCreditoPendente,
	RodarEsteira,
	RodarLembretes,
	RodarReenvio,
	RodarRotinaDiaria,
	SinalizarClienteSemContato,
	SinalizarProcessoParado,
} from './usecases'

/**
 * Drizzle nos três modos, como `hub/registry.ts`: a detecção é consulta sobre a auditoria, que só
 * existe no Postgres. O e-mail sai pelo despacho em uso (`definirDespacho`), não por injeção.
 */
const instancias: InstanceRegistry['mock'] = [
	{ token: RegrasOperacionais, instance: DrizzleRegrasOperacionais },
	{ token: Candidatos, instance: DrizzleCandidatos },
	{ token: Relogio, instance: RelogioDoSistema },
	{ token: FollowUpRepository, instance: DrizzleFollowUpRepository },
	{ token: AvisarFollowUpDoDia, instance: AvisarFollowUpDoDia },
	{ token: SinalizarProcessoParado, instance: SinalizarProcessoParado },
	{ token: SinalizarClienteSemContato, instance: SinalizarClienteSemContato },
	{ token: RecolherAnexoAbandonado, instance: RecolherAnexoAbandonado },
	{ token: EnviarLembreteDeVisita, instance: EnviarLembreteDeVisita },
	{ token: RodarLembretes, instance: RodarLembretes },
	{ token: ReconsultarCreditoPendente, instance: ReconsultarCreditoPendente },
	{ token: RodarRotinaDiaria, instance: RodarRotinaDiaria },
	{ token: RodarReenvio, instance: RodarReenvio },
	{ token: EsteiraRepository, instance: EsteiraRepository },
	{ token: RodarEsteira, instance: RodarEsteira },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
