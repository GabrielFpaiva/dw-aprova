import type { AuthenticatedUser } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido, SituacaoDoPedidoSchema, situacao, TextoSchema } from './carregarPedido'

export const PausarPedidoInputSchema = z.object({ id: z.uuid(), texto: TextoSchema })

/** O prazo para enquanto a DW espera o titular (P.O., 3.2). O texto diz o que se espera dele. */
@injectable()
export class PausarPedido extends Handler<typeof PausarPedidoInputSchema, typeof SituacaoDoPedidoSchema> {
	readonly name = 'pausar_pedido_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = PausarPedidoInputSchema
	readonly outputSchema = SituacaoDoPedidoSchema

	constructor(private readonly pedidos: PedidoDoTitularRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.pausar(input.texto, usuario.id)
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
