import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { PedidoDoTitular } from '@titular/entities'
import { EstadoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import type { PedidoDoTitularRepository } from '@titular/repositories'
import { z } from 'zod'

/** Trava o pedido até o commit: duas ações simultâneas não decidem o mesmo pedido. */
export async function carregarPedido(
	pedidos: PedidoDoTitularRepository,
	id: string,
	tx: Transaction,
): Promise<PedidoDoTitular> {
	const pedido = await pedidos.findByIdForUpdate(id, tx)
	if (!pedido) throw new BaseError<ApplicationErrors>('PEDIDO_NAO_ENCONTRADO', { id })
	return pedido
}

/** O que toda ação sobre o pedido devolve: onde ele ficou e quando vence. */
export const SituacaoDoPedidoSchema = z.object({ estado: z.enum(EstadoPedido), venceEm: z.date() })

export const situacao = (pedido: PedidoDoTitular) => ({ estado: pedido.estado, venceEm: pedido.venceEm })

/** Descrição, comentário e pausa: texto livre do atendimento, que vive no histórico do pedido. */
export const TextoSchema = z.string().trim().min(1).max(2000)
