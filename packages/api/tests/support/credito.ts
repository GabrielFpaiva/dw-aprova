import { Relogio } from '@hub/objects'
import { ConsultaCreditoProvider, MockConsultaCreditoProvider } from '@shared/credito'
import type { InstanceRegistry } from '@shared/types/Registry'
import type { DependencyContainer, InjectionToken } from 'tsyringe-neo'

/** O bureau de mentira nos três modos, sem montar o `SHARED_REGISTRY` inteiro. */
export const BUREAU_MOCK_REGISTRY: InstanceRegistry = {
	mock: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
	integration: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
	real: [{ token: ConsultaCreditoProvider, instance: MockConsultaCreditoProvider }],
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
