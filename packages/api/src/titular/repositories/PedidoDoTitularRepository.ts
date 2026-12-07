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

	/**
	 * Trava (`FOR UPDATE`) os pedidos do lead da captura, antes de quem vincula o lead ao cliente (task 75)
	 * travar o lead: a correção do contato do lead trava o pedido e depois o lead, e o vínculo tem de pegar os
	 * dois na mesma ordem. O mock não tem trava.
	 */
	async travarDoLead(_leadId: string, _tx: Transaction): Promise<void> {}

	/**
	 * Os pedidos do lead da captura passam ao cliente a que ele foi vinculado (task 75), na transação do
	 * vínculo. Devolve os ids que passaram. O titular muda só por aqui: o `save` não regrava o titular.
	 */
	abstract passarDoLeadAoCliente(leadId: string, clienteId: string, tx?: Transaction): Promise<string[]>

	/**
	 * Os pedidos ainda abertos do lead sem cliente, na ordem do id. Quem chama já os travou (`LeadRepository.travarParaApagar`):
	 * é a eliminação respondida que encerra as outras eliminações dele (D-35, P1 da #421).
	 */
	abstract abertosDoLead(leadId: string, tx?: Transaction): Promise<PedidoDoTitular[]>

	/** O histórico do pedido, na ordem em que aconteceu. */
	abstract eventos(pedidoId: string, tx?: Transaction): Promise<EventoGravado[]>
}
