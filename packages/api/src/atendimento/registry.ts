import type { InstanceRegistry } from '@shared/types/Registry'
import {
	ConversaRepository,
	DrizzleConversaRepository,
	DrizzleMensagemRepository,
	GraphInstagramMessenger,
	InstagramMessenger,
	MensagemRepository,
	MockConversaRepository,
	MockInstagramMessenger,
	MockMensagemRepository,
} from './repositories'
import { EnviarMensagem, ReceberMensagem } from './usecases'

const usecases = [
	{ token: ReceberMensagem, instance: ReceberMensagem },
	{ token: EnviarMensagem, instance: EnviarMensagem },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: ConversaRepository, instance: MockConversaRepository },
		{ token: MensagemRepository, instance: MockMensagemRepository },
		{ token: InstagramMessenger, instance: MockInstagramMessenger },
		...usecases,
	],
	integration: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		{ token: InstagramMessenger, instance: MockInstagramMessenger },
		...usecases,
	],
	real: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		{ token: InstagramMessenger, instance: GraphInstagramMessenger },
		...usecases,
	],
}
