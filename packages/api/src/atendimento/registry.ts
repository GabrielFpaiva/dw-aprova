import type { InstanceRegistry } from '@shared/types/Registry'
import { Atendente } from './Atendente'
import { AvisoAoResponsavel } from './AvisoAoResponsavel'
import {
	ChaveDaDuda,
	ClaudeLlm,
	ConversaRepository,
	DrizzleChaveDaDuda,
	DrizzleConversaRepository,
	DrizzleMensagemRepository,
	GraphInstagramMessenger,
	InstagramMessenger,
	Llm,
	MensagemRepository,
	MockChaveDaDuda,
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
	MudarChaveDaDuda,
	ReceberMensagem,
	ResolverChamado,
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
	{ token: MudarChaveDaDuda, instance: MudarChaveDaDuda },
	{ token: ResolverChamado, instance: ResolverChamado },
	{ token: Atendente, instance: Atendente },
	{ token: AvisoAoResponsavel, instance: AvisoAoResponsavel },
]

export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: ChaveDaDuda, instance: MockChaveDaDuda },
		{ token: ConversaRepository, instance: MockConversaRepository },
		{ token: MensagemRepository, instance: MockMensagemRepository },
		{ token: InstagramMessenger, instance: MockInstagramMessenger },
		{ token: Llm, instance: MockLlm },
		...usecases,
	],
	integration: [
		{ token: ChaveDaDuda, instance: DrizzleChaveDaDuda },
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		{ token: InstagramMessenger, instance: MockInstagramMessenger },
		{ token: Llm, instance: MockLlm },
		...usecases,
	],
	real: [
		{ token: ChaveDaDuda, instance: DrizzleChaveDaDuda },
		{ token: ConversaRepository, instance: DrizzleConversaRepository },
		{ token: MensagemRepository, instance: DrizzleMensagemRepository },
		{ token: InstagramMessenger, instance: GraphInstagramMessenger },
		{ token: Llm, instance: ClaudeLlm },
		...usecases,
	],
}
