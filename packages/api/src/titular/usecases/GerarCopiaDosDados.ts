import type { AuthenticatedUser } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Carimbador } from '@shared/pdf'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage, DocumentoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { MontadorDaCopia } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeiturasDaCopia, PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { descartarCopia, montarESubirCopia, type OficinaDaCopia } from './montarCopia'

export const GerarCopiaDosDadosInputSchema = z.object({ id: z.uuid() })

/** A cópia como a `A16` mostra: quando foi gerada, até quando vale, e o tamanho — nunca o link. */
export const CopiaGeradaSchema = z.object({
	geradaEm: z.date(),
	expiraEm: z.date(),
	secoes: z.number().int(),
	arquivos: z.number().int(),
	/** Documentos que não entraram no `.zip`; o `dados.pdf` diz quais e por quê. */
	faltaram: z.number().int(),
	bytes: z.number().int(),
	/**
	 * A cópia de antes não saiu do bucket agora: os links dela continuam valendo até a limpeza
	 * diária, que a apaga como órfã. A tela avisa, porque o painel prometeu que eles deixariam de valer.
	 */
	linksAntigosValendo: z.boolean(),
})

/**
 * O "Gerar cópia" da `A16`, num pedido `COPIA` em análise (ou respondido, com a cópia vencida).
 *
 * A ordem é a da spec: confere o pedido, monta e sobe **fora de transação**, e só então registra
 * numa transação curta. Se o registro falhar, o que subiu é removido; a cópia que esta substitui
 * sai do bucket depois do commit.
 */
@injectable()
export class GerarCopiaDosDados extends Handler<
	typeof GerarCopiaDosDadosInputSchema,
	typeof CopiaGeradaSchema
> {
	readonly name = 'gerar_copia_do_titular'
	readonly auditoria = 'registra'
	override readonly papeis = QUEM_ATENDE_O_TITULAR
	readonly inputSchema = GerarCopiaDosDadosInputSchema
	readonly outputSchema = CopiaGeradaSchema

	private readonly oficina: OficinaDaCopia

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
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

		// Recusa antes do passo caro; a transação de baixo confere de novo, com o pedido travado.
		const alvo = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.id, tx)
			pedido.exigirQuePodeGerarCopia(agora)
			return { id: pedido.id.value, clienteId: pedido.clienteId.value }
		})

		const gerada = await montarESubirCopia(this.oficina, alvo, agora)

		let substituida: { chavePdf: string; chaveZip: string } | null
		let copia: { geradaEm: Date; expiraEm: Date }
		try {
			;({ substituida, copia } = await this.withTransaction(ctx, async tx => {
				const pedido = await carregarPedido(this.pedidos, input.id, tx)
				const substituida = pedido.registrarCopia(gerada, usuario.id, agora)
				await this.pedidos.save(pedido, tx)
				await this.auditar(tx, ctx, {
					entidade: 'pedido_titular',
					entidadeId: pedido.id.value,
					clienteId: pedido.clienteId.value,
					dados: { secoes: gerada.secoes, arquivos: gerada.arquivos, faltaram: gerada.faltaram },
				})
				return { substituida, copia: pedido.copiaViva(agora) as { geradaEm: Date; expiraEm: Date } }
			}))
		} catch (erro) {
			await descartarCopia(this.copias, [gerada.chavePdf, gerada.chaveZip])
			throw erro
		}

		const antigaRemovida = substituida
			? await descartarCopia(this.copias, [substituida.chavePdf, substituida.chaveZip])
			: true
		return {
			geradaEm: copia.geradaEm,
			expiraEm: copia.expiraEm,
			secoes: gerada.secoes,
			arquivos: gerada.arquivos,
			faltaram: gerada.faltaram,
			bytes: gerada.bytes,
			linksAntigosValendo: !antigaRemovida,
		}
	}
}
