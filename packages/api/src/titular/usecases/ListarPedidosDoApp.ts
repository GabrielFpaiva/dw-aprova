import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoAppRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarPedidosDoAppInputSchema = z.object({})
export const ListarPedidosDoAppOutputSchema = z.object({
	pedidos: z.array(z.object({ id: z.string(), clienteId: z.string(), recebidoEm: z.date() })),
})

/** Os pedidos de exclusão que o cliente abriu no app e que esperam a equipe acolher, do mais antigo ao mais novo. */
@injectable()
export class ListarPedidosDoApp extends Handler<
	typeof ListarPedidosDoAppInputSchema,
	typeof ListarPedidosDoAppOutputSchema
> {
	readonly name = 'listar_pedidos_do_app'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = ListarPedidosDoAppInputSchema
	readonly outputSchema = ListarPedidosDoAppOutputSchema

	constructor(private readonly doApp: PedidoDoAppRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const pedidos = await this.doApp.naoAcolhidos(ctx.tx)
		return { pedidos: pedidos.map(({ id, clienteId, recebidoEm }) => ({ id, clienteId, recebidoEm })) }
	}
}
