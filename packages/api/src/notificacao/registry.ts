import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzleNotificacaoRepository,
	DrizzlePreferenciaRepository,
	NotificacaoRepository,
	PreferenciaRepository,
} from './repositories'
import {
	EditarPreferencias,
	ListarNotificacoes,
	MarcarNotificacaoComoLida,
	MarcarTodasComoLidas,
	VerPreferencias,
} from './usecases'

/**
 * Drizzle nos três modos, como `hub/registry.ts`: a central é preenchida pelo gancho da
 * auditoria, que grava no Postgres — um Mock nunca teria o que mostrar.
 */
const instancias: InstanceRegistry['mock'] = [
	{ token: NotificacaoRepository, instance: DrizzleNotificacaoRepository },
	{ token: PreferenciaRepository, instance: DrizzlePreferenciaRepository },
	{ token: ListarNotificacoes, instance: ListarNotificacoes },
	{ token: MarcarNotificacaoComoLida, instance: MarcarNotificacaoComoLida },
	{ token: MarcarTodasComoLidas, instance: MarcarTodasComoLidas },
	{ token: VerPreferencias, instance: VerPreferencias },
	{ token: EditarPreferencias, instance: EditarPreferencias },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: instancias,
	integration: instancias,
	real: instancias,
}
