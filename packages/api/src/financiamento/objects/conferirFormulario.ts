import type { DocumentoStorage, StorageErrors } from '@shared/storage'
import { TETO_DE_ARQUIVO_BYTES } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import { ehChaveDoFormularioDoProcesso } from '../entities'
import type { ApplicationErrors, DomainErrors } from '../errors'

/**
 * A conferência do formulário antes de liberá-lo (task 03), na ordem do `conferirPdfDaSimulacao`:
 * a chave é deste processo, o arquivo chegou ao storage, e o que está lá é PDF dentro do teto. Só
 * metadados: o formulário não é lido, e a declaração do navegador não basta para dizer que subiu (o
 * mesmo buraco que `verificarArquivoEnviado` fecha no `documento`).
 *
 * Chamada de rede, fora de transação.
 */
export async function conferirFormulario(storage: DocumentoStorage, processoId: string, chave: string) {
	if (!ehChaveDoFormularioDoProcesso(chave, processoId))
		throw new BaseError<DomainErrors>('FORMULARIO_INVALIDO', { processoId, motivo: 'chave' })
	let metadados: { tamanhoBytes: number; contentType: string }
	try {
		metadados = await storage.metadados(chave)
	} catch (erro) {
		if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO')
			throw new BaseError<ApplicationErrors>('FORMULARIO_NAO_ENVIADO', { processoId })
		throw erro
	}
	if (
		metadados.contentType !== 'application/pdf' ||
		metadados.tamanhoBytes <= 0 ||
		metadados.tamanhoBytes > TETO_DE_ARQUIVO_BYTES
	)
		throw new BaseError<DomainErrors>('FORMULARIO_INVALIDO', { processoId, motivo: 'arquivo' })
}
