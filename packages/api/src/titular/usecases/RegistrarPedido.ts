// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { PedidoDoTitular } from '@titular/entities'
import { CanalPedido, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { TextoSchema } from './carregarPedido'

export const RegistrarPedidoInputSchema = z
	.object({
		/** O titular: o cliente, ou o lead da página de captura sem cliente (task 75) — um dos dois. */
		clienteId: z.uuid().optional(),
		leadId: z.uuid().optional(),
		tipo: z.enum(TipoPedido),
		canal: z.enum(CanalPedido),
		descricao: TextoSchema,
		/** Quando o titular pediu, que é quando o prazo começa. Ausente, é agora. */
		recebidoEm: z.coerce.date().optional(),
	})
	.refine(v => (v.clienteId === undefined) !== (v.leadId === undefined), {
		message: 'Informe o cliente ou o lead, um dos dois.',
		path: ['clienteId'],
	})

export const RegistrarPedidoOutputSchema = z.object({ pedidoId: z.string(), venceEm: z.date() })

/**
 * O "Registrar pedido" da `A15`. Só a DW registra: o titular pede por WhatsApp, e-mail ou telefone,
 * e quem atende o titular lança aqui (P.O., 1.1 e 1.2). Cliente e lead são titulares; a equipe não.
 *
 * O lead da página de captura, que ainda não tem cliente, é titular por conta própria (task 75): deixou nome
 * e WhatsApp. Ele é lido travado (`FOR UPDATE`), então um vínculo ao cliente em curso termina antes; se o
 * lead já tem cliente (a busca estava velha), o pedido é do cliente — onde os dados da pessoa estão agora.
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
		private readonly leads: LeadRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()

		return this.withTransaction(ctx, async tx => {
			const titular = await this.titular(input, tx)

			const pedido = PedidoDoTitular.registrar(
				{
					...titular,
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
				clienteId: titular.clienteId,
				dados: {
					tipo: input.tipo,
					canal: input.canal,
					...(titular.leadId ? { leadId: titular.leadId } : {}),
				},
			})

			return { pedidoId: pedido.id.value, venceEm: pedido.venceEm }
		})
	}

	private async titular(
		input: this['input'],
		tx: Transaction,
	): Promise<{ clienteId: string; leadId: null } | { clienteId: null; leadId: string }> {
		if (input.leadId) {
			const lead = await this.leads.findById(input.leadId, { tipo: 'TODOS' }, tx)
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO', { id: input.leadId })
			return lead.clienteId
				? { clienteId: lead.clienteId.value, leadId: null }
				: { clienteId: null, leadId: lead.id.value }
		}
		const clienteId = input.clienteId as string
		const cliente = await this.clientes.findById(clienteId, tx)
		if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: clienteId })
		return { clienteId, leadId: null }
	}
}
