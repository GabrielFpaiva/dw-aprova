import type { AuthenticatedUser } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido, SituacaoDoPedidoSchema, situacao } from './carregarPedido'

export const RetomarPedidoInputSchema = z.object({ id: z.uuid() })

/** O titular respondeu: o prazo volta a correr, empurrado pelo tempo em que ficou parado. */
@injectable()
export class RetomarPedido extends Handler<typeof RetomarPedidoInputSchema, typeof SituacaoDoPedidoSchema> {
	readonly name = 'retomar_pedido_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = RetomarPedidoInputSchema
	readonly outputSchema = SituacaoDoPedidoSchema

	constructor(private readonly pedidos: PedidoDoTitularRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.retomar(usuario.id)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: pedido.clienteId?.value ?? null,
				dados: {},
			})
			return situacao(pedido)
		})
	}
}
