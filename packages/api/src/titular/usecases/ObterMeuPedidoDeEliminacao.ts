import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { SituacaoNoApp, situacaoNoApp } from './PedirEliminacaoDaConta'

export const ObterMeuPedidoDeEliminacaoInputSchema = z.object({})
export const ObterMeuPedidoDeEliminacaoOutputSchema = z.object({
	pedido: z
		.object({ pedidoId: z.string(), situacao: SituacaoNoApp, recebidoEm: z.date(), venceEm: z.date() })
		.nullable(),
})

/** O estado do pedido de exclusão do próprio cliente, para o Perfil. Só a situação: nenhum texto da equipe. */
@injectable()
export class ObterMeuPedidoDeEliminacao extends Handler<
	typeof ObterMeuPedidoDeEliminacaoInputSchema,
	typeof ObterMeuPedidoDeEliminacaoOutputSchema
> {
	readonly name = 'obter_meu_pedido_de_eliminacao'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ObterMeuPedidoDeEliminacaoInputSchema
	readonly outputSchema = ObterMeuPedidoDeEliminacaoOutputSchema

	constructor(private readonly pedidos: PedidoDoTitularRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const pedido = await this.pedidos.ultimoDeEliminacaoDoCliente(ctx.clienteId, ctx.tx)
		return {
			pedido: pedido && {
				pedidoId: pedido.id.value,
				situacao: situacaoNoApp(pedido),
				recebidoEm: pedido.recebidoEm,
				venceEm: pedido.venceEm,
			},
		}
	}
}
