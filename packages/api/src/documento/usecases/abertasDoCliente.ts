import type { Documento } from '@documento/entities'
import type { DocumentoRepository } from '@documento/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * As devoluções do cliente que nenhum reenvio fechou, com o recorte do cliente inteiro (as negociações que aparecem
 * nos documentos dele e o onboarding): o mesmo pareamento da fila de correções. Usado pela B09 e pelo app (task 31).
 */
export async function abertasDoCliente(
	documentos: DocumentoRepository,
	clienteId: string,
	doCliente: readonly Documento[],
	tx?: Transaction,
): Promise<Set<string>> {
	const negociacaoIds = [...new Set(doCliente.flatMap(d => (d.negociacaoId ? [d.negociacaoId.value] : [])))]
	const abertas = await documentos.findDevolvidosEmAberto(
		{ negociacaoIds, clienteIdsDoOnboarding: [clienteId] },
		{ limite: doCliente.length || 1, offset: 0 },
		tx,
	)
	return new Set(abertas.map(d => d.id.value))
}
