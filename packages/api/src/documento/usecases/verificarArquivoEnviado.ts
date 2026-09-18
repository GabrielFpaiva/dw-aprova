import type { Documento } from '@documento/entities'
import type { ApplicationErrors } from '@documento/errors'
import type { DocumentoStorage } from '@shared/storage'
import { ArquivoDocumentoSchema } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'

/** Lê só metadados; a declaração do navegador não comprova o arquivo armazenado. */
export async function verificarArquivoEnviado(
	storage: DocumentoStorage,
	documento: Documento,
): Promise<void> {
	let metadados: Awaited<ReturnType<DocumentoStorage['metadados']>>
	try {
		metadados = await storage.metadados(documento.chave)
	} catch (erro) {
		if (erro instanceof BaseError && erro.code === 'ARQUIVO_NAO_ENCONTRADO') {
			throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENVIADO', { id: documento.id.value })
		}
		throw erro
	}
	const normalizar = (tipo: string) => (tipo === 'image/jpg' ? 'image/jpeg' : tipo)
	if (
		!ArquivoDocumentoSchema.safeParse({ nomeArquivo: documento.nomeArquivo, ...metadados }).success ||
		metadados.tamanhoBytes !== documento.tamanhoBytes ||
		normalizar(metadados.contentType) !== normalizar(documento.contentType)
	) {
		throw new BaseError<ApplicationErrors>('ARQUIVO_DO_DOCUMENTO_INVALIDO', { id: documento.id.value })
	}
}
