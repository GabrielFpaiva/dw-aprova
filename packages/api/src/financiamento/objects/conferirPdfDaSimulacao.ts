import type { DocumentoStorage, StorageErrors } from '@shared/storage'
import { TETO_DE_ARQUIVO_BYTES } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import { ehChaveDoPdfDoProcesso, type PdfDaSimulacao } from '../entities'
import type { ApplicationErrors } from '../errors'

const ASSINATURA_DO_PDF = new TextEncoder().encode('%PDF-')

/**
 * A conferência do arquivo antes de ler (passo 3) e de salvar (passo 5), na ordem:
 *
 * 1. a chave é deste processo — é o que impede o PDF subido no processo do cliente A de parar na
 *    simulação do cliente B, mesmo que alguém mande a chave de outro processo à mão;
 * 2. o objeto existe no storage;
 * 3. o tipo guardado é `application/pdf` e o tamanho cabe no teto técnico — o limite da G05 é
 *    conferido no passo 1, como no anexo de documento, para quem subiu dentro dele não ser
 *    reprovado se ele baixar depois;
 * 4. os bytes começam por `%PDF-`: o tipo é só o que o navegador declarou.
 *
 * Baixa o arquivo inteiro (até o teto), fora de transação: é chamada de rede.
 */
export async function conferirPdfDaSimulacao(
	storage: DocumentoStorage,
	processoId: string,
	chave: string,
): Promise<{ bytes: Uint8Array; pdf: PdfDaSimulacao }> {
	if (!ehChaveDoPdfDoProcesso(chave, processoId))
		throw new BaseError<ApplicationErrors>('PDF_INVALIDO', { processoId, motivo: 'chave' })
	let arquivo: { bytes: Uint8Array; contentType: string }
	try {
		arquivo = await storage.baixar(chave)
	} catch (erro) {
		if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO')
			throw new BaseError<ApplicationErrors>('PDF_NAO_ENVIADO', { processoId })
		throw erro
	}
	const { bytes, contentType } = arquivo
	if (
		contentType !== 'application/pdf' ||
		bytes.byteLength === 0 ||
		bytes.byteLength > TETO_DE_ARQUIVO_BYTES ||
		!ASSINATURA_DO_PDF.every((b, i) => bytes[i] === b)
	)
		throw new BaseError<ApplicationErrors>('PDF_INVALIDO', { processoId, motivo: 'arquivo' })
	return { bytes, pdf: { chave, tipo: 'application/pdf', tamanhoBytes: bytes.byteLength } }
}
