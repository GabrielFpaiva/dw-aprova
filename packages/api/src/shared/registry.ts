import { ContasDeAcesso, MockContasDeAcesso, SupabaseContasDeAcesso } from '@shared/auth'
import type { InstanceRegistry } from '@shared/types/Registry'
import { EmailProvider, MockEmailProvider, ResendEmailProvider } from './email'
import { DocumentoStorage, MockDocumentoStorage, SupabaseDocumentoStorage } from './storage'

/**
 * O que é de infraestrutura e não pertence a um agregado só.
 *
 * `integration` usa a implementação real, como o registry da jornada faz com o Drizzle: o
 * modo existe justamente para exercitar o serviço de verdade.
 */
export const SHARED_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: DocumentoStorage, instance: MockDocumentoStorage },
		{ token: ContasDeAcesso, instance: MockContasDeAcesso },
		{ token: EmailProvider, instance: MockEmailProvider },
	],
	integration: [
		{ token: DocumentoStorage, instance: SupabaseDocumentoStorage },
		{ token: ContasDeAcesso, instance: SupabaseContasDeAcesso },
		{ token: EmailProvider, instance: MockEmailProvider },
	],
	real: [
		{ token: DocumentoStorage, instance: SupabaseDocumentoStorage },
		{ token: ContasDeAcesso, instance: SupabaseContasDeAcesso },
		{ token: EmailProvider, instance: ResendEmailProvider },
	],
}
