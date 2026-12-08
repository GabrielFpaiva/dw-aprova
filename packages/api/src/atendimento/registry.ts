import type { InstanceRegistry } from '@shared/types/Registry'
import { Atendente } from './Atendente'
import { AvisoAoResponsavel } from './AvisoAoResponsavel'
import {
	ClaudeLlm,
	ConversaRepository,
	DrizzleConversaRepository,
	DrizzleMensagemRepository,
	GraphInstagramMessenger,
	InstagramMessenger,
	Llm,
	MensagemRepository,
	MockConversaRepository,
	MockInstagramMessenger,
	MockLlm,
	MockMensagemRepository,
} from './repositories'
import {
	ApagarMensagensAntigas,
	ConversarNoChat,
	EntregarLead,
	EnviarMensagem,
	ReceberMensagem,
	Responder,
	SituacaoDoChat,
} from './usecases'

const usecases = [
	{ token: ReceberMensagem, instance: ReceberMensagem },
	{ token: EnviarMensagem, instance: EnviarMensagem },
	{ token: Responder, instance: Responder },
	{ token: EntregarLead, instance: EntregarLead },
	{ token: ApagarMensagensAntigas, instance: ApagarMensagensAntigas },
	{ token: ConversarNoChat, instance: ConversarNoChat },
	{ token: SituacaoDoChat, instance: SituacaoDoChat },
	{ token: Atendente, instance: Atendente },
	{ token: AvisoAoResponsavel, instance: AvisoAoResponsavel },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: ConversaRepository, instance: MockConversaRepository },
		{ token: MensagemRepository, instance: MockMensagemRepository },
		{ token: InstagramMessenger, instance: MockInstagramMessenger },
		{ token: Llm, instance: MockLlm },
		...usecases,
	],
	integration: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		{ token: InstagramMessenger, instance: MockInstagramMessenger },
		{ token: Llm, instance: MockLlm },
		...usecases,
	],
	real: [
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		{ token: InstagramMessenger, instance: GraphInstagramMessenger },
		{ token: Llm, instance: ClaudeLlm },
		...usecases,
	],
}
