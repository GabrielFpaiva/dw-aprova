import { Relogio } from '@hub/objects'
import {
	ConsultaCreditoNaoConfigurada,
	ConsultaCreditoProvider,
	MockConsultaCreditoProvider,
} from '@shared/credito'
import type { InstanceRegistry } from '@shared/types/Registry'
import type { DependencyContainer, InjectionToken } from 'tsyringe-neo'

/** O bureau de mentira nos três modos, sem montar o `SHARED_REGISTRY` inteiro. */
export const BUREAU_MOCK_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
	integration: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
	real: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
}

/**
 * Produção sem a credencial do Serasa, nos três modos: o Hub e o app se comportam como antes da
 * consulta existir.
 */
export const BUREAU_NAO_CONFIGURADO_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConsultaCreditoProvider, instance: ConsultaCreditoNaoConfigurada }],
	integration: [{ token: ConsultaCreditoProvider, instance: ConsultaCreditoNaoConfigurada }],
	real: [{ token: ConsultaCreditoProvider, instance: ConsultaCreditoNaoConfigurada }],
}

/** Um relógio que o teste empurra. Registrado por cima do `RelogioDoSistema` do container. */
export function relogioControlavel(container: DependencyContainer, inicio: Date) {
	const estado = { agora: inicio }
	container.register(Relogio as unknown as InjectionToken<Relogio>, {
		useValue: { agora: () => estado.agora },
	})
	return {
		avancar(ms: number) {
			estado.agora = new Date(estado.agora.getTime() + ms)
		},
		get agora() {
			return estado.agora
		},
	}
}
