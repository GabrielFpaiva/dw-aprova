// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { EstadoPedido, type MotivoRecusa, TipoEventoPedido, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RespostaAoTitular } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { entregarResposta, RespostaEnviadaSchema } from './entregarResposta'

export const ReenviarRespostaInputSchema = z.object({ id: z.uuid() })

/**
 * O "Reenviar" do selo "envio falhou" na `A16`. Manda de novo o mesmo texto que ficou anexado ao
 * pedido — ele é lido do histórico, não digitado outra vez.
 */
@injectable()
export class ReenviarResposta extends Handler<
	typeof ReenviarRespostaInputSchema,
	typeof RespostaEnviadaSchema
> {
	readonly name = 'reenviar_resposta_ao_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = ReenviarRespostaInputSchema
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

		const { pedido, viva, envio } = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.registrarReenvio(usuario.id)
			/**
			 * Só a resposta de um pedido de cópia leva links; sem cópia viva, o caminho é o "Reenviar
			 * link". A recusa de um pedido de cópia sai **sem** links, e tem de sair mesmo que a cópia
			 * tenha vencido — exigir a cópia ali travaria a recusa que o titular nunca recebeu.
			 */
			const leva = pedido.tipo === TipoPedido.COPIA && pedido.estado === EstadoPedido.RESPONDIDO
			const viva = leva ? pedido.exigirCopiaViva() : null

			const cliente = await this.clientes.findById(pedido.clienteId.value, tx)
			if (!cliente?.email) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
			}
			const eventos = await this.pedidos.eventos(pedido.id.value, tx)
			const enviada = eventos.findLast(
				e => e.tipo === TipoEventoPedido.RESPONDIDO || e.tipo === TipoEventoPedido.RECUSADO,
			)
			if (!enviada?.texto) throw new BaseError<ApplicationErrors>('PEDIDO_NAO_ENCONTRADO', { id: input.id })

			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: cliente.id.value,
				dados: {},
			})

			const { motivo, complemento } = enviada.dados as { motivo?: MotivoRecusa; complemento?: string }
			const recusa = motivo && complemento ? { motivo, complemento } : undefined
			return { pedido, viva, envio: { para: cliente.email, texto: enviada.texto, recusa } }
		})

		const copia = viva ? { copias: this.copias, viva } : undefined
		const respostaEmail = await entregarResposta(
			this.pedidos,
			this.resposta,
			pedido.id.value,
			envio,
			ctx,
			copia,
		)
		return { estado: pedido.estado, respostaEmail }
	}
}
