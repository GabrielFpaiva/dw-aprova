// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { CanalResposta, EnvioResposta, MotivoRecusa } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RespostaAoTitular } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { entregaPara, entregarResposta, envioDaResposta, RespostaEnviadaSchema } from './entregarResposta'
import { descartarCopia } from './montarCopia'

export const RecusarPedidoInputSchema = z.object({
	id: z.uuid(),
	motivo: z.enum(MotivoRecusa),
	/** Obrigatório: o motivo vai na resposta ao titular (P.O., 6.2), e sozinho ele é genérico. */
	complemento: z.string().trim().min(1).max(1000),
	texto: z.string().trim().min(1).max(5000),
	canal: z.enum(CanalResposta).optional(),
})

/** O "Recusar pedido" da `A16`. A resposta leva o motivo por extenso e o complemento. */
@injectable()
export class RecusarPedido extends Handler<typeof RecusarPedidoInputSchema, typeof RespostaEnviadaSchema> {
	readonly name = 'recusar_pedido_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = RecusarPedidoInputSchema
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

		const { pedido, para, descartada } = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			const cliente = await this.clientes.findById(pedido.clienteId.value, tx)
			if (!cliente) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
			}

			const descartada = pedido.recusar(
				input.motivo,
				input.complemento,
				input.texto,
				entregaPara(cliente, input.canal),
				usuario.id,
			)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: cliente.id.value,
				dados: { tipo: pedido.tipo, motivo: input.motivo, email: pedido.respostaEmail as string },
			})
			return { pedido, para: cliente.email, descartada }
		})

		// A cópia de um pedido recusado sai do bucket depois do commit. Dentro de uma transação de
		// fora, fica para a varredura de órfãos: o pedido já não aponta para ela.
		if (descartada && !ctx.tx) await descartarCopia(this.copias, [descartada.chavePdf, descartada.chaveZip])

		if (pedido.respostaEmail !== EnvioResposta.PENDENTE || !para) {
			return { estado: pedido.estado, respostaEmail: pedido.respostaEmail as EnvioResposta }
		}
		const respostaEmail = await entregarResposta(
			this.pedidos,
			this.resposta,
			pedido.id.value,
			{
				para,
				texto: input.texto,
				recusa: { motivo: input.motivo, complemento: input.complemento },
				idDoEnvio: envioDaResposta(pedido.id.value),
			},
			ctx,
		)
		return { estado: pedido.estado, respostaEmail }
	}
}
