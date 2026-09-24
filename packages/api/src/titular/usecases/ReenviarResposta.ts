// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Carimbador } from '@shared/pdf'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage, DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { CopiaDoPedido, PedidoDoTitular } from '@titular/entities'
import { EstadoPedido, type MotivoRecusa, TipoEventoPedido, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { MontadorDaCopia, type Resposta, RespostaAoTitular } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDaCopia, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { emailAtual, entregarResposta, envioDaResposta, RespostaEnviadaSchema } from './entregarResposta'
import { descartarCopia, montarESubirCopia, type OficinaDaCopia } from './montarCopia'

/** Só a resposta de um pedido de cópia leva links; a recusa sai sem eles. */
const levaLinks = (pedido: PedidoDoTitular) =>
	pedido.tipo === TipoPedido.COPIA && pedido.estado === EstadoPedido.RESPONDIDO

export const ReenviarRespostaInputSchema = z.object({ id: z.uuid() })

/**
 * O "Reenviar" do selo "envio falhou" na `A16`. Manda de novo o mesmo texto que ficou anexado ao
 * pedido — ele é lido do histórico, não digitado outra vez.
 *
 * A resposta de um pedido de cópia leva links, e a cópia pode ter vencido enquanto o envio estava
 * falho: aí ela é gerada de novo antes, como no "Reenviar link" — sem isso a A16 não teria saída.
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
		leituras: LeiturasDaCopia,
		montador: MontadorDaCopia,
		documentos: DocumentoStorage,
		carimbador: Carimbador,
	) {
		super()
		this.oficina = { leituras, montador, documentos, carimbador, copias }
	}

	private readonly oficina: OficinaDaCopia

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()

		// Confere o reenvio antes do passo caro; a transação de baixo confere de novo, travada.
		const alvo = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.registrarReenvio(usuario.id, agora)
			// Vencida ou perto de vencer: o link de 72 h não pode sair mais curto (`copiaPrecisaRenovar`).
			return levaLinks(pedido) && (!pedido.copiaViva(agora) || pedido.copiaPrecisaRenovar(agora))
				? { id: pedido.id.value, clienteId: pedido.clienteId.value }
				: null
		})
		const nova = alvo ? await montarESubirCopia(this.oficina, alvo, agora) : null

		let resultado: {
			pedido: PedidoDoTitular
			viva: CopiaDoPedido | null
			substituida: { chavePdf: string; chaveZip: string } | null
			envio: Resposta
		}
		try {
			resultado = await this.withTransaction(ctx, async tx => {
				const pedido = await carregarPedido(this.pedidos, input.id, tx)
				const substituida = nova ? pedido.registrarCopia(nova, usuario.id, agora) : null
				pedido.registrarReenvio(usuario.id, agora)
				const viva = levaLinks(pedido) ? pedido.exigirCopiaViva(agora) : null
				// Relido depois da geração: o e-mail pode ter sido corrigido enquanto ela rodava.
				const para = await emailAtual(this.clientes, pedido.clienteId.value, tx)
				const eventos = await this.pedidos.eventos(pedido.id.value, tx)
				const enviada = eventos.findLast(
					e => e.tipo === TipoEventoPedido.RESPONDIDO || e.tipo === TipoEventoPedido.RECUSADO,
				)
				if (!enviada?.texto) throw new BaseError<ApplicationErrors>('PEDIDO_NAO_ENCONTRADO', { id: input.id })

				await this.pedidos.save(pedido, tx)
				await this.auditar(tx, ctx, {
					entidade: 'pedido_titular',
					entidadeId: pedido.id.value,
					clienteId: pedido.clienteId.value,
					dados: {},
				})

				const { motivo, complemento } = enviada.dados as { motivo?: MotivoRecusa; complemento?: string }
				const recusa = motivo && complemento ? { motivo, complemento } : undefined
				// O mesmo envio lógico da resposta: se a primeira tentativa chegou tarde, esta não duplica.
				const idDoEnvio = envioDaResposta(pedido.id.value)
				return { pedido, viva, substituida, envio: { para, texto: enviada.texto, recusa, idDoEnvio } }
			})
		} catch (erro) {
			if (nova) await descartarCopia(this.copias, [nova.chavePdf, nova.chaveZip])
			throw erro
		}
		const { pedido, viva, substituida, envio } = resultado
		if (substituida) await descartarCopia(this.copias, [substituida.chavePdf, substituida.chaveZip])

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
