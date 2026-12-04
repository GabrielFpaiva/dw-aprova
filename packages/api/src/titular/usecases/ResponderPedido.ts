// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Carimbador } from '@shared/pdf'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage, DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { PedidoDoTitular } from '@titular/entities'
import { CanalResposta, EnvioResposta, EstadoPedido, TipoPedido } from '@titular/enums'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { faltaNomearOBanco, MontadorDaCopia, RespostaAoTitular } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDaCopia, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import {
	emailDoTitular,
	entregaPara,
	entregarResposta,
	envioDaResposta,
	RespostaEnviadaSchema,
} from './entregarResposta'
import { descartarCopia, montarESubirCopia, type OficinaDaCopia } from './montarCopia'

/**
 * A cópia que não aguenta o link da resposta (`copiaPrecisaRenovar`: vencida, ou vence antes das
 * 72 h): o titular clicaria num link mais curto que o prometido, ou num arquivo apagado. Aí a
 * resposta gera a cópia de novo antes de sair.
 */
function copiaPertoDeExpirar(pedido: PedidoDoTitular, agora: Date): boolean {
	if (pedido.tipo !== TipoPedido.COPIA || pedido.estado !== EstadoPedido.EM_ANALISE) return false
	return pedido.copiaPrecisaRenovar(agora)
}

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
		leituras: LeiturasDaCopia,
		montador: MontadorDaCopia,
		documentos: DocumentoStorage,
		carimbador: Carimbador,
		private readonly leads: LeadRepository,
	) {
		super()
		this.oficina = { leituras, montador, documentos, carimbador, copias }
	}

	private readonly oficina: OficinaDaCopia

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// A sugestão de "com quem compartilhamos" chega com o lugar do banco em aberto (decisão 12).
		if (faltaNomearOBanco(input.texto)) {
			throw new BaseError<ApplicationErrors>('RESPOSTA_SEM_NOME_DO_BANCO', { id: input.id })
		}
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()

		// A cópia perto de expirar é gerada de novo antes, fora de transação, como no "Gerar cópia".
		const renovar = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			return copiaPertoDeExpirar(pedido, agora) ? { id: pedido.id.value, titular: pedido.titular } : null
		})
		const nova = renovar ? await montarESubirCopia(this.oficina, renovar, agora) : null

		let resultado: {
			pedido: PedidoDoTitular
			para: string | null
			substituida: { chavePdf: string; chaveZip: string } | null
		}
		try {
			resultado = await this.withTransaction(ctx, async tx => {
				const pedido = await carregarPedido(this.pedidos, input.id, tx)
				const email = await emailDoTitular(this.clientes, pedido, tx)

				const substituida =
					nova && copiaPertoDeExpirar(pedido, agora) ? pedido.registrarCopia(nova, usuario.id, agora) : null
				pedido.responder(input.texto, entregaPara(email, input.canal, pedido.id.value), usuario.id, agora)
				await this.pedidos.save(pedido, tx)
				const leadApagado = await this.apagarOLead(pedido, agora, tx)
				await this.auditar(tx, ctx, {
					entidade: 'pedido_titular',
					entidadeId: pedido.id.value,
					clienteId: pedido.clienteId?.value ?? null,
					dados: {
						tipo: pedido.tipo,
						email: pedido.respostaEmail as string,
						...(leadApagado ? { leadApagado: true as const } : {}),
					},
				})
				return { pedido, para: email, substituida }
			})
		} catch (erro) {
			if (nova) await descartarCopia(this.copias, [nova.chavePdf, nova.chaveZip])
			throw erro
		}
		const { pedido, para, substituida } = resultado
		if (substituida) await descartarCopia(this.copias, [substituida.chavePdf, substituida.chaveZip])
		// Gerada e não usada: outra ação renovou a cópia entre a leitura e a transação.
		if (nova && pedido.copiaViva(agora)?.chavePdf !== nova.chavePdf) {
			await descartarCopia(this.copias, [nova.chavePdf, nova.chaveZip])
		}

		if (pedido.respostaEmail !== EnvioResposta.PENDENTE || !para) {
			return { estado: pedido.estado, respostaEmail: pedido.respostaEmail as EnvioResposta }
		}
		const respostaEmail = await entregarResposta(
			this.pedidos,
			this.resposta,
			pedido.id.value,
			{ para, texto: input.texto, idDoEnvio: envioDaResposta(pedido.id.value) },
			ctx,
			this.daCopia(pedido),
		)
		return { estado: pedido.estado, respostaEmail }
	}

	/**
	 * D-35, item 7: a eliminação aceita de um lead sem cliente apaga o lead na mesma transação, com as conversas da Duda, os
	 * envios e as notificações dele (`LeadRepository.apagarSemCliente`). Os pedidos dele ficam sem titular, e o pedido só fica
	 * assim encerrado: com outro em aberto, a resposta é recusada até esse outro terminar. Quem tem cliente não sai por aqui.
	 */
	private async apagarOLead(pedido: PedidoDoTitular, agora: Date, tx: Transaction): Promise<boolean> {
		if (pedido.tipo !== TipoPedido.ELIMINACAO || !pedido.leadId) return false
		const leadId = pedido.leadId.value
		const situacao = await this.leads.travarParaApagar(leadId, agora, tx)
		if (!situacao || situacao.comCliente) return false
		if (situacao.pedidosAbertos > 0) {
			throw new BaseError<ApplicationErrors>('OUTRO_PEDIDO_ABERTO', {
				id: pedido.id.value,
				abertos: situacao.pedidosAbertos,
			})
		}
		await this.leads.apagarSemCliente(leadId, agora, tx)
		return true
	}

	/** O `responder` da entidade já exigiu a cópia viva; aqui só se pega o que assinar. */
	private daCopia(pedido: PedidoDoTitular) {
		const viva = pedido.tipo === TipoPedido.COPIA ? pedido.copiaViva() : null
		return viva ? { copias: this.copias, viva } : undefined
	}
}
