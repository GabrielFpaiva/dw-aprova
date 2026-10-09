import type { DocumentoPersonalizado } from '@documento/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * As vagas dos documentos personalizados (task 89). Imutáveis: insere e lê, sem update. A única saída é o
 * cancelamento do pedido sem arquivo (task 97), que apaga a vaga: nenhum documento aponta para ela.
 */
export abstract class DocumentoPersonalizadoRepository {
	abstract insert(vaga: DocumentoPersonalizado, tx?: Transaction): Promise<void>

	abstract findById(id: string, tx?: Transaction): Promise<DocumentoPersonalizado | null>

	/** As vagas do cliente, em todas as negociações, da mais antiga para a mais nova. */
	abstract findDoCliente(clienteId: string, tx?: Transaction): Promise<DocumentoPersonalizado[]>

	/** O pedido cancelado (task 97). A FK de `documento.personalizado_id` recusa apagar vaga com arquivo. */
	abstract delete(id: string, tx?: Transaction): Promise<void>
}
