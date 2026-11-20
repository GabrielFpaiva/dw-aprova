import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoAppRepository, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AcolherPedidoDoAppInputSchema = z.object({ id: z.uuid() })
export const AcolherPedidoDoAppOutputSchema = z.object({ pedidoId: z.string() })

const DESCRICAO = 'Pedido de exclusão da conta e dos dados feito pelo titular dentro do app.'

/**
 * A equipe pega o pedido de exclusão que o cliente abriu no app e o torna um pedido do titular `ELIMINACAO` (canal
 * `APP`, registrado por quem acolheu). O prazo de 15 dias conta de quando o cliente pediu, e dali em diante é o fluxo
 * de sempre: confirmar identidade, analisar, responder ou recusar por motivo legal.
 *
 * A linha do pedido do app é travada, então dois acolhimentos simultâneos geram um pedido só; o segundo devolve o primeiro.
 */
@injectable()
export class AcolherPedidoDoApp extends Handler<
	typeof AcolherPedidoDoAppInputSchema,
	typeof AcolherPedidoDoAppOutputSchema
> {
	readonly name = 'acolher_pedido_do_app'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = AcolherPedidoDoAppInputSchema
	readonly outputSchema = AcolherPedidoDoAppOutputSchema

	constructor(
		private readonly doApp: PedidoDoAppRepository,
		private readonly pedidos: PedidoDoTitularRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario
		if (!usuario) throw new BaseError<AuthErrors>('NAO_AUTENTICADO')

		return this.withTransaction(ctx, async tx => {
			const doApp = await this.doApp.findByIdForUpdate(input.id, tx)
			if (!doApp) throw new BaseError<ApplicationErrors>('PEDIDO_DO_APP_NAO_ENCONTRADO', { id: input.id })

			const dados = { tipo: TipoPedido.ELIMINACAO, canal: CanalPedido.APP }
			if (doApp.pedidoId) {
				await this.auditar(tx, ctx, {
					entidade: 'pedido_titular',
					entidadeId: doApp.pedidoId,
					clienteId: doApp.clienteId,
					dados,
				})
				return { pedidoId: doApp.pedidoId }
			}

			const pedido = PedidoDoTitular.registrar({
				clienteId: doApp.clienteId,
				tipo: TipoPedido.ELIMINACAO,
				canal: CanalPedido.APP,
				descricao: DESCRICAO,
				recebidoEm: doApp.recebidoEm,
				registradoPor: usuario.id,
			})
			await this.pedidos.save(pedido, tx)
			await this.doApp.vincular(doApp.id, pedido.id.value, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: doApp.clienteId,
				dados,
			})
			return { pedidoId: pedido.id.value }
		})
	}
}
