import type { Transaction } from '@shared/types/UnitOfWork'
import type { PedidoDoTitular } from '@titular/entities'
import type { TipoEventoPedido } from '@titular/enums'

/** Uma linha do histórico já gravada — é o que os testes dos usecases conferem. */
export interface EventoGravado {
	id: string
	tipo: TipoEventoPedido
	/** Nulo só em `COPIA_EXPIRADA`, gravado pela rotina. */
	autorId: string | null
	texto: string | null
	dados: Record<string, unknown>
	em: Date
}

export abstract class PedidoDoTitularRepository {
	abstract findById(id: string, tx?: Transaction): Promise<PedidoDoTitular | null>

	/** Serializa as ações sobre o mesmo pedido até o commit: duas respostas não podem sair juntas. */
	findByIdForUpdate(id: string, tx: Transaction): Promise<PedidoDoTitular | null> {
		return this.findById(id, tx)
	}

	/**
	 * Grava o pedido e insere os eventos novos do histórico, na mesma transação, e esquece os
	 * eventos da entidade — salvar de novo não os duplica.
	 */
	abstract save(pedido: PedidoDoTitular, tx?: Transaction): Promise<void>

	/** O histórico do pedido, na ordem em que aconteceu. */
	abstract eventos(pedidoId: string, tx?: Transaction): Promise<EventoGravado[]>
}
