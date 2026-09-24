// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { ApplicationErrors } from '@titular/errors'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { linksDaCopia } from './linksDaCopia'

export const RegistrarLinkCopiadoInputSchema = z.object({ id: z.uuid() })

export const LinksCopiadosSchema = z.object({ pdf: z.url(), zip: z.url(), validoAte: z.date() })

/**
 * O "Copiar link" da `A16`, para o titular sem e-mail: quem atende cola os links no WhatsApp ou lê
 * ao telefone cadastrado. As URLs voltam só nesta resposta; o histórico grava o canal (`LINK_COPIADO`),
 * nunca a URL.
 *
 * Titular com e-mail recebe os links pela resposta — copiar ali seria um caminho paralelo, fora do
 * contato cadastrado.
 */
@injectable()
export class RegistrarLinkCopiado extends Handler<
	typeof RegistrarLinkCopiadoInputSchema,
	typeof LinksCopiadosSchema
> {
	readonly name = 'registrar_link_copiado'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = RegistrarLinkCopiadoInputSchema
	readonly outputSchema = LinksCopiadosSchema

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly clientes: ClienteRepository,
		private readonly copias: CopiaStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()

		const viva = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			const cliente = await this.clientes.findById(pedido.clienteId.value, tx)
			if (!cliente) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
			}
			if (cliente.email) throw new BaseError<ApplicationErrors>('TITULAR_TEM_EMAIL', { id: input.id })

			pedido.registrarLinkCopiado(usuario.id, agora)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: cliente.id.value,
				dados: {},
			})
			return pedido.exigirCopiaViva(agora)
		})

		// Assinar é rede: fica fora da transação. Falhou, o botão pede de novo e o histórico ganha outra linha.
		return linksDaCopia(this.copias, viva, agora)
	}
}
