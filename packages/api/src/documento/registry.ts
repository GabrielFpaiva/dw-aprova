import type { InstanceRegistry } from '@shared/types/Registry'
import { DocumentoRepository, DrizzleDocumentoRepository, MockDocumentoRepository } from './repositories'
import { ConfirmarAnexo, IniciarAnexo } from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: ConfirmarAnexo, instance: ConfirmarAnexo },
	{ token: IniciarAnexo, instance: IniciarAnexo },
]

/**
 * Só os tokens deste módulo. `NegociacaoRepository` vem do registry de negociação,
 * `ClienteRepository` do registry de cliente e `DocumentoStorage` do `SHARED_REGISTRY` — no
 * teste, passando todos ao `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [{ token: DocumentoRepository, instance: MockDocumentoRepository }, ...usecases],
	integration: [{ token: DocumentoRepository, instance: DrizzleDocumentoRepository }, ...usecases],
	real: [{ token: DocumentoRepository, instance: DrizzleDocumentoRepository }, ...usecases],
}
