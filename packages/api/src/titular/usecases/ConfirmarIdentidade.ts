import type { AuthenticatedUser } from '@shared/auth'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { MeioConfirmacao } from '@titular/enums'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido, SituacaoDoPedidoSchema, situacao } from './carregarPedido'

export const ConfirmarIdentidadeInputSchema = z.object({ id: z.uuid(), meio: z.enum(MeioConfirmacao) })

/** Como a identidade foi conferida: contato cadastrado ou documento conferido (P.O., 1.3). Sem
 * isso não se responde nem se executa nada. */
@injectable()
export class ConfirmarIdentidade extends Handler<
	typeof ConfirmarIdentidadeInputSchema,
	typeof SituacaoDoPedidoSchema
> {
	readonly name = 'confirmar_identidade_do_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = ConfirmarIdentidadeInputSchema
	readonly outputSchema = SituacaoDoPedidoSchema

	constructor(private readonly pedidos: PedidoDoTitularRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.confirmarIdentidade(input.meio, usuario.id)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: pedido.clienteId?.value ?? null,
				dados: { meio: input.meio },
			})
			return situacao(pedido)
		})
	}
}
