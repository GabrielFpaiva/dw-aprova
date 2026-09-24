// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { PedidoDoTitular } from '@titular/entities'
import { CanalResposta, EnvioResposta, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RespostaAoTitular } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { entregaPara, entregarResposta, RespostaEnviadaSchema } from './entregarResposta'

export const ResponderPedidoInputSchema = z.object({
	id: z.uuid(),
	texto: z.string().trim().min(1).max(5000),
	/** Obrigatório só quando o titular não tem e-mail: por onde a resposta chegou a ele. */
	canal: z.enum(CanalResposta).optional(),
})

/**
 * O "Enviar resposta" da `A16`. A resposta fica anexada ao pedido (P.O., 8.1) — é o texto do evento
 * `RESPONDIDO` — e sai por e-mail ao titular depois do commit.
 */
@injectable()
export class ResponderPedido extends Handler<
	typeof ResponderPedidoInputSchema,
	typeof RespostaEnviadaSchema
> {
	readonly name = 'responder_pedido_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = ResponderPedidoInputSchema
	readonly outputSchema = RespostaEnviadaSchema

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly clientes: ClienteRepository,
		private readonly resposta: RespostaAoTitular,
		private readonly copias: CopiaStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const { pedido, para } = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			const cliente = await this.clientes.findById(pedido.clienteId.value, tx)
			if (!cliente) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
			}

			pedido.responder(input.texto, entregaPara(cliente, input.canal), usuario.id)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: cliente.id.value,
				dados: { tipo: pedido.tipo, email: pedido.respostaEmail as string },
			})
			return { pedido, para: cliente.email }
		})

		if (pedido.respostaEmail !== EnvioResposta.PENDENTE || !para) {
			return { estado: pedido.estado, respostaEmail: pedido.respostaEmail as EnvioResposta }
		}
		const respostaEmail = await entregarResposta(
			this.pedidos,
			this.resposta,
			pedido.id.value,
			{ para, texto: input.texto },
			ctx,
			this.daCopia(pedido),
		)
		return { estado: pedido.estado, respostaEmail }
	}

	/** O `responder` da entidade já exigiu a cópia viva; aqui só se pega o que assinar. */
	private daCopia(pedido: PedidoDoTitular) {
		const viva = pedido.tipo === TipoPedido.COPIA ? pedido.copiaViva() : null
		return viva ? { copias: this.copias, viva } : undefined
	}
}
