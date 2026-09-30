// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CopiaStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { ApplicationErrors } from '@titular/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarPedido } from './carregarPedido'
import { descartarCopia } from './montarCopia'

export const ExpirarCopiaDoTitularInputSchema = z.object({ pedidoId: z.uuid(), agora: z.coerce.date() })

export const ExpirarCopiaDoTitularOutputSchema = z.object({ expirada: z.literal(true) })

/**
 * A rotina diária tira do pedido a cópia que passou de `GUARDA_DA_COPIA_DIAS` e apaga os dois
 * arquivos do bucket. O evento `COPIA_EXPIRADA` fica sem autor: quem expira é o relógio.
 *
 * Apaga **depois** do commit: o pedido deixa de apontar para a cópia primeiro, e o arquivo que a
 * remoção não conseguir apagar vira órfão — a varredura de órfãos o recolhe na rodada seguinte.
 * O contrário (apagar e o commit falhar) deixaria o pedido apontando para arquivo que não existe.
 */
@injectable()
export class ExpirarCopiaDoTitular extends Handler<
	typeof ExpirarCopiaDoTitularInputSchema,
	typeof ExpirarCopiaDoTitularOutputSchema
> {
	readonly name = 'expirar_copia_do_titular'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = ExpirarCopiaDoTitularInputSchema
	readonly outputSchema = ExpirarCopiaDoTitularOutputSchema

	constructor(
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly copias: CopiaStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const chaves = await this.withTransaction(ctx, async tx => {
			const pedido = await carregarPedido(this.pedidos, input.pedidoId, tx)
			const chaves = pedido.expirarCopia(input.agora)
			/**
			 * Outra execução chegou antes, ou a cópia foi gerada de novo depois da listagem. Não há o
			 * que registrar, e o `Handler` recusa um `registra` que termina sem evento — então o pulo
			 * é um erro com código próprio, que a rotina conta em `pulados`, como o `JA_SINALIZADO`.
			 */
			if (!chaves) {
				throw new BaseError<ApplicationErrors>('COPIA_JA_EXPIRADA', { id: input.pedidoId })
			}
			await this.pedidos.save(pedido, tx)
			await this.auditar(tx, ctx, {
				entidade: 'pedido_titular',
				entidadeId: pedido.id.value,
				clienteId: pedido.clienteId?.value ?? null,
				dados: {},
			})
			return chaves
		})
		await descartarCopia(this.copias, [chaves.chavePdf, chaves.chaveZip])
		return { expirada: true as const }
	}
}
