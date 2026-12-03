import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ConversaRepository,
	DrizzleConversaRepository,
	DrizzleMensagemRepository,
	MensagemRepository,
	MockConversaRepository,
	MockMensagemRepository,
} from './repositories'

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: ConversaRepository, instance: MockConversaRepository },
		{ token: MensagemRepository, instance: MockMensagemRepository },
	],
	integration: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
	],
	real: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
	],
}
