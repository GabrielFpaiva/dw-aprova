import {
	ContasDeAcesso,
	DrizzleRegistroDeAcessoNegado,
	MockContasDeAcesso,
	MockRegistroDeAcessoNegado,
	RegistroDeAcessoNegado,
	SupabaseContasDeAcesso,
} from '@shared/auth'
import { Carimbador, MockCarimbador, PdfLibCarimbador } from '@shared/pdf'
import type { InstanceRegistry } from '@shared/types/Registry'
import { EmailProvider, MockEmailProvider, ResendEmailProvider } from './email'
import { DespachoDeNotificacoes } from './notificacao/despacho'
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
		{ token: Carimbador, instance: MockCarimbador },
		{ token: EmailProvider, instance: MockEmailProvider },
		{ token: RegistroDeAcessoNegado, instance: MockRegistroDeAcessoNegado },
		{ token: DespachoDeNotificacoes, instance: DespachoDeNotificacoes },
	],
	integration: [
		{ token: DocumentoStorage, instance: SupabaseDocumentoStorage },
		{ token: ContasDeAcesso, instance: SupabaseContasDeAcesso },
		{ token: Carimbador, instance: PdfLibCarimbador },
		{ token: EmailProvider, instance: MockEmailProvider },
		{ token: RegistroDeAcessoNegado, instance: DrizzleRegistroDeAcessoNegado },
		{ token: DespachoDeNotificacoes, instance: DespachoDeNotificacoes },
	],
	real: [
		{ token: DocumentoStorage, instance: SupabaseDocumentoStorage },
		{ token: ContasDeAcesso, instance: SupabaseContasDeAcesso },
		{ token: Carimbador, instance: PdfLibCarimbador },
		{ token: EmailProvider, instance: ResendEmailProvider },
		{ token: RegistroDeAcessoNegado, instance: DrizzleRegistroDeAcessoNegado },
		{ token: DespachoDeNotificacoes, instance: DespachoDeNotificacoes },
	],
}
