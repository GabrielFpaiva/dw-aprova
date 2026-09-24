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
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { MontadorDaCopia } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDaCopia, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { linksDaCopia } from './linksDaCopia'
import { descartarCopia, montarESubirCopia, type OficinaDaCopia } from './montarCopia'

export const RegistrarLinkCopiadoInputSchema = z.object({ id: z.uuid() })

export const LinksCopiadosSchema = z.object({ pdf: z.url(), zip: z.url(), validoAte: z.date() })

/**
 * O "Copiar link" da `A16`, para o titular sem e-mail: quem atende cola os links no WhatsApp ou lê
 * ao telefone cadastrado. As URLs voltam só nesta resposta; o histórico grava o canal (`LINK_COPIADO`),
 * nunca a URL.
 *
 * Titular com e-mail recebe os links pela resposta — copiar ali seria um caminho paralelo, fora do
 * contato cadastrado.
 *
 * Cópia vencida, ou que vence antes das 72 h do link, é gerada de novo antes de assinar (os passos
 * do `GerarCopiaDosDados`): o link copiado nunca sai mais curto do que o prometido.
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

		// Confere antes do passo caro; a transação de baixo confere de novo, com o pedido travado.
		const alvo = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			const cliente = await this.clientes.findById(pedido.clienteId.value, tx)
			if (!cliente) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId.value })
			}
			if (cliente.email) throw new BaseError<ApplicationErrors>('TITULAR_TEM_EMAIL', { id: input.id })
			if (!pedido.copiaPrecisaRenovar(agora)) return null
			pedido.exigirQuePodeGerarCopia(agora)
			return { id: pedido.id.value, clienteId: pedido.clienteId.value }
		})
		const nova = alvo ? await montarESubirCopia(this.oficina, alvo, agora) : null

		let viva: CopiaDoPedido
		let substituida: { chavePdf: string; chaveZip: string } | null = null
		try {
			;({ viva, substituida } = await this.withTransaction(ctx, async tx => {
				const pedido = await carregarPedido(this.pedidos, input.id, tx)
				const substituida = nova ? pedido.registrarCopia(nova, usuario.id, agora) : null
				pedido.registrarLinkCopiado(usuario.id, agora)
				await this.pedidos.save(pedido, tx)
				await this.auditar(tx, ctx, {
					entidade: 'pedido_titular',
					entidadeId: pedido.id.value,
					clienteId: pedido.clienteId.value,
					dados: {},
				})
				return { viva: pedido.exigirCopiaViva(agora), substituida }
			}))
		} catch (erro) {
			if (nova) await descartarCopia(this.copias, [nova.chavePdf, nova.chaveZip])
			throw erro
		}
		if (substituida) await descartarCopia(this.copias, [substituida.chavePdf, substituida.chaveZip])

		// Assinar é rede: fica fora da transação. Falhou, o botão pede de novo e o histórico ganha outra linha.
		return linksDaCopia(this.copias, viva, agora)
	}
}
