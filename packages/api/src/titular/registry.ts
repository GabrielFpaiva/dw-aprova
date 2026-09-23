import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DrizzlePedidoDoTitularRepository,
	MockPedidoDoTitularRepository,
	PedidoDoTitularRepository,
} from './repositories'

const usecases: InstanceRegistry['mock'] = []

/** Só os tokens deste módulo; cliente, negociação e e-mail vêm dos registries de origem. */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: PedidoDoTitularRepository, instance: MockPedidoDoTitularRepository }, ...usecases],
	integration: [
		{ token: PedidoDoTitularRepository, instance: DrizzlePedidoDoTitularRepository },
		...usecases,
	],
	real: [{ token: PedidoDoTitularRepository, instance: DrizzlePedidoDoTitularRepository }, ...usecases],
}
