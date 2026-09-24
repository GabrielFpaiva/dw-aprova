// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { TextoSchema } from './carregarPedido'

export const RegistrarPedidoInputSchema = z.object({
	clienteId: z.uuid(),
	tipo: z.enum(TipoPedido),
	canal: z.enum(CanalPedido),
	descricao: TextoSchema,
	/** Quando o titular pediu, que é quando o prazo começa. Ausente, é agora. */
	recebidoEm: z.coerce.date().optional(),
})

export const RegistrarPedidoOutputSchema = z.object({ pedidoId: z.string(), venceEm: z.date() })

/**
 * O "Registrar pedido" da `A15`. Só a DW registra: o titular pede por WhatsApp, e-mail ou telefone,
 * e quem atende o titular lança aqui (P.O., 1.1 e 1.2). Cliente e lead são titulares; a equipe não.
 */
@injectable()
export class RegistrarPedido extends Handler<
	typeof RegistrarPedidoInputSchema,
	typeof RegistrarPedidoOutputSchema
> {
	readonly name = 'registrar_pedido_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = RegistrarPedidoInputSchema
	readonly outputSchema = RegistrarPedidoOutputSchema

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()

		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findById(input.clienteId, tx)
			if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.clienteId })

			const pedido = PedidoDoTitular.registrar(
				{
					clienteId: input.clienteId,
					tipo: input.tipo,
					canal: input.canal,
					descricao: input.descricao,
					recebidoEm: input.recebidoEm ?? agora,
					registradoPor: usuario.id,
				},
				agora,
			)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: input.clienteId,
				dados: { tipo: input.tipo, canal: input.canal },
			})

			return { pedidoId: pedido.id.value, venceEm: pedido.venceEm }
		})
	}
}
