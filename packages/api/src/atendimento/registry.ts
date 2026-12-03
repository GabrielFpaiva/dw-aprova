import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ConversaRepository,
	DrizzleConversaRepository,
	DrizzleMensagemRepository,
	MensagemRepository,
	MockConversaRepository,
	MockMensagemRepository,
} from './repositories'
import { ReceberMensagem } from './usecases'

const usecases = [{ token: ReceberMensagem, instance: ReceberMensagem }]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: ConversaRepository, instance: MockConversaRepository },
		{ token: MensagemRepository, instance: MockMensagemRepository },
		...usecases,
	],
	integration: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		...usecases,
	],
	real: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		...usecases,
	],
}
