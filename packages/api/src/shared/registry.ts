import type { InstanceRegistry } from '@shared/types/Registry'
import { DocumentoStorage, MockDocumentoStorage, SupabaseDocumentoStorage } from './storage'

/**
 * O que é de infraestrutura e não pertence a um agregado só.
 *
 * `integration` usa a implementação real, como o registry da jornada faz com o Drizzle: o
 * modo existe justamente para exercitar o serviço de verdade.
 */
export const SHARED_REGISTRY: InstanceRegistry = {
	mock: [{ token: DocumentoStorage, instance: MockDocumentoStorage }],
	integration: [{ token: DocumentoStorage, instance: SupabaseDocumentoStorage }],
	real: [{ token: DocumentoStorage, instance: SupabaseDocumentoStorage }],
}
