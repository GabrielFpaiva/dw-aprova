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
import type { CopiaDoPedido } from '@titular/entities'
import { EnvioResposta, EstadoPedido } from '@titular/enums'
import type { ApplicationErrors, DomainErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { MontadorDaCopia, RespostaAoTitular, TEXTO_DO_REENVIO_DO_LINK } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDaCopia, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { emailAtual } from './entregarResposta'
import { linksDaCopia } from './linksDaCopia'
import { descartarCopia, montarESubirCopia, type OficinaDaCopia } from './montarCopia'

export const ReenviarLinkDaCopiaInputSchema = z.object({ id: z.uuid() })

export const LinkReenviadoSchema = z.object({
	/** A cópia tinha vencido e foi gerada de novo antes de mandar. */
	regerada: z.boolean(),
	expiraEm: z.date(),
	envio: z.enum([EnvioResposta.ENVIADO, EnvioResposta.FALHOU, EnvioResposta.PENDENTE]),
})

/**
 * O "Reenviar link" da `A16`, num pedido de cópia já respondido: o titular perdeu o e-mail, ou o
 * link de 72 h passou. Cópia viva ganha URLs novas; cópia vencida, ou que vence antes das 72 h do
 * link, é gerada de novo (os passos do `GerarCopiaDosDados`) e só então vai o e-mail.
 *
 * O resultado do envio não mexe em `respostaEmail`: aquilo é da resposta, que chegou. Falhou aqui,
 * o administrador tenta de novo pelo mesmo botão.
 */
@injectable()
export class ReenviarLinkDaCopia extends Handler<
	typeof ReenviarLinkDaCopiaInputSchema,
	typeof LinkReenviadoSchema
> {
	readonly name = 'reenviar_link_da_copia'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = ReenviarLinkDaCopiaInputSchema
	readonly outputSchema = LinkReenviadoSchema

	private readonly oficina: OficinaDaCopia

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly clientes: ClienteRepository,
		private readonly resposta: RespostaAoTitular,
		leituras: LeiturasDaCopia,
		montador: MontadorDaCopia,
		documentos: DocumentoStorage,
		carimbador: Carimbador,
		private readonly copias: CopiaStorage,
	) {
		super()
		this.oficina = { leituras, montador, documentos, carimbador, copias }
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const agora = new Date()

		// Confere tudo antes do passo caro; a transação de baixo confere de novo, com o pedido travado.
		const alvo = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			if (pedido.estado !== EstadoPedido.RESPONDIDO) {
				throw new BaseError<DomainErrors>('PEDIDO_EM_ESTADO_INVALIDO', {
					id: input.id,
					estado: pedido.estado,
				})
			}
			const cliente = await this.clientes.findById(pedido.clienteId.value, tx)
			if (!cliente) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
			}
			if (!cliente.email) throw new BaseError<ApplicationErrors>('TITULAR_SEM_EMAIL', { id: input.id })
			// Vencida, ou vence antes das 72 h do link: gera de novo, para o link sair inteiro.
			const renovar = !pedido.copiaViva(agora) || pedido.copiaPrecisaRenovar(agora)
			if (renovar) pedido.exigirQuePodeGerarCopia(agora)
			return {
				id: pedido.id.value,
				clienteId: pedido.clienteId.value,
				renovar,
			}
		})

		const gerada = alvo.renovar ? await montarESubirCopia(this.oficina, alvo, agora) : null

		let viva: CopiaDoPedido
		let para: string
		let substituida: { chavePdf: string; chaveZip: string } | null = null
		try {
			;({ viva, para, substituida } = await this.withTransaction(ctx, async tx => {
				const pedido = await carregarPedido(this.pedidos, input.id, tx)
				// Relido aqui, depois da geração: o e-mail pode ter sido corrigido enquanto ela rodava.
				const para = await emailAtual(this.clientes, pedido.clienteId.value, tx)
				const substituida = gerada ? pedido.registrarCopia(gerada, usuario.id, agora) : null
				if (gerada) await this.pedidos.save(pedido, tx)
				return { viva: pedido.exigirCopiaViva(agora), para, substituida }
			}))
		} catch (erro) {
			if (gerada) await descartarCopia(this.copias, [gerada.chavePdf, gerada.chaveZip])
			throw erro
		}
		if (substituida) await descartarCopia(this.copias, [substituida.chavePdf, substituida.chaveZip])

		/**
		 * O reenvio só entra no histórico depois do envio, com o resultado: antes, um e-mail que não
		 * saía ficava registrado como "link reenviado", e cada nova tentativa somava outro (review do
		 * Codex no #74). É o mesmo modelo da resposta, que grava `FALHOU` quando o e-mail não chega.
		 */
		const envio = await this.mandar(input.id, para, viva, ctx)
		await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.registrarLinkReenviado(usuario.id, envio, agora)
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: pedido.clienteId.value,
				dados: { regerada: gerada !== null, envio },
			})
		})

		return { regerada: gerada !== null, expiraEm: viva.expiraEm, envio }
	}

	/** Fora de transação, e nunca lança: o resultado é o que o histórico grava logo depois. */
	private async mandar(
		pedidoId: string,
		para: string,
		viva: CopiaDoPedido,
		ctx: ExecutionContext,
	): Promise<z.infer<typeof LinkReenviadoSchema>['envio']> {
		if (ctx.tx) return EnvioResposta.PENDENTE
		try {
			const links = await linksDaCopia(this.copias, viva)
			return await this.resposta.enviar({
				para,
				texto: TEXTO_DO_REENVIO_DO_LINK,
				links,
				idDoEnvio: `titular/${pedidoId}/reenvio-de-link`,
			})
		} catch {
			return EnvioResposta.FALHOU
		}
	}
}
