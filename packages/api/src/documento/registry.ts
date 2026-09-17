import type { InstanceRegistry } from '@shared/types/Registry'
import {
	DocumentoRepository,
	DrizzleDocumentoRepository,
	DrizzleEventoDocumentoRepository,
	EventoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from './repositories'
import {
	AprovarDocumento,
	ConfirmarAnexo,
	DevolverDocumento,
	IniciarAnexo,
	ListarDevolvidosDoCorretor,
	ListarDocumentosDoCliente,
	ListarParaRevisao,
	ObterDocumento,
} from './usecases'

const usecases: InstanceRegistry['mock'] = [
	{ token: AprovarDocumento, instance: AprovarDocumento },
	{ token: ConfirmarAnexo, instance: ConfirmarAnexo },
	{ token: DevolverDocumento, instance: DevolverDocumento },
	{ token: IniciarAnexo, instance: IniciarAnexo },
	{ token: ListarDevolvidosDoCorretor, instance: ListarDevolvidosDoCorretor },
	{ token: ListarDocumentosDoCliente, instance: ListarDocumentosDoCliente },
	{ token: ListarParaRevisao, instance: ListarParaRevisao },
	{ token: ObterDocumento, instance: ObterDocumento },
]

/**
 * Só os tokens deste módulo. `NegociacaoRepository` vem do registry de negociação,
 * `ClienteRepository` do registry de cliente e `DocumentoStorage` do `SHARED_REGISTRY` — no
 * teste, passando todos ao `TestBed`; em produção, pelo `src/index.ts`.
 */
export const INSTANCE_REGISTRY: InstanceRegistry = {
	mock: [
		{ token: DocumentoRepository, instance: MockDocumentoRepository },
		{ token: EventoDocumentoRepository, instance: MockEventoDocumentoRepository },
		...usecases,
	],
	integration: [
		{ token: DocumentoRepository, instance: DrizzleDocumentoRepository },
		{ token: EventoDocumentoRepository, instance: DrizzleEventoDocumentoRepository },
		...usecases,
	],
	real: [
		{ token: DocumentoRepository, instance: DrizzleDocumentoRepository },
		{ token: EventoDocumentoRepository, instance: DrizzleEventoDocumentoRepository },
		...usecases,
	],
}
