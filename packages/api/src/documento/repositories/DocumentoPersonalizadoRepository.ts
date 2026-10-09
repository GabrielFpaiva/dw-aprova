import type { DocumentoPersonalizado } from '@documento/entities'
import type { Transaction } from '@shared/types/UnitOfWork'

/** As vagas dos documentos personalizados (task 89). Imutáveis: insere e lê, sem update. */
export abstract class DocumentoPersonalizadoRepository {
	abstract insert(vaga: DocumentoPersonalizado, tx?: Transaction): Promise<void>

	abstract findById(id: string, tx?: Transaction): Promise<DocumentoPersonalizado | null>

	/** As vagas do cliente, em todas as negociações, da mais antiga para a mais nova. */
	abstract findDoCliente(clienteId: string, tx?: Transaction): Promise<DocumentoPersonalizado[]>
}
