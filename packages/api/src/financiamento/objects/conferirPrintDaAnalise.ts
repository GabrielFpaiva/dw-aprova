import type { DocumentoStorage, StorageErrors } from '@shared/storage'
import { TETO_DE_ARQUIVO_BYTES } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import { ehChaveDoPrintDoProcesso, type PrintDaAnalise, TIPOS_DO_PRINT } from '../entities'
import type { ApplicationErrors } from '../errors'

/**
 * A conferência do print da análise de crédito antes de gravá-lo (task 96), na ordem do
 * `conferirFormulario`: a chave é deste processo, o arquivo chegou ao storage, e o que está lá é imagem
 * ou PDF, não vazio, dentro do teto e com a extensão da chave. Só metadados: o arquivo não é lido, e a
 * declaração do navegador não basta para dizer que subiu. O tipo gravado é o do storage.
 *
 * Chamada de rede, fora de transação.
 */
export async function conferirPrintDaAnalise(
	storage: DocumentoStorage,
	processoId: string,
	chave: string,
): Promise<PrintDaAnalise> {
	if (!ehChaveDoPrintDoProcesso(chave, processoId))
		throw new BaseError<ApplicationErrors>('PRINT_INVALIDO', { processoId, motivo: 'chave' })
	let metadados: { tamanhoBytes: number; contentType: string }
	try {
		metadados = await storage.metadados(chave)
	} catch (erro) {
		if (erro instanceof BaseError && (erro as BaseError<StorageErrors>).code === 'ARQUIVO_NAO_ENCONTRADO')
			throw new BaseError<ApplicationErrors>('PRINT_NAO_ENVIADO', { processoId })
		throw erro
	}
	const extensao = TIPOS_DO_PRINT[metadados.contentType]
	if (
		!extensao ||
		!chave.endsWith(`.${extensao}`) ||
		metadados.tamanhoBytes <= 0 ||
		metadados.tamanhoBytes > TETO_DE_ARQUIVO_BYTES
	)
		throw new BaseError<ApplicationErrors>('PRINT_INVALIDO', { processoId, motivo: 'arquivo' })
	return { chave, contentType: metadados.contentType }
}
