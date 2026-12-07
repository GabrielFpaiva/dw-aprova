import type { ApplicationErrors } from '@atendimento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConversaRepository, MensagemRepository } from '@atendimento/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ApagarMensagensAntigasInputSchema = z.object({ conversaId: z.uuid(), antesDe: z.coerce.date() })
export const ApagarMensagensAntigasOutputSchema = z.object({
	apagadas: z.number().int(),
	conversaApagada: z.boolean(),
})

/**
 * Apaga de vez as mensagens de uma conversa que passaram da guarda (D-9, `limiteDaGuarda`). Quando a última sai, a conversa
 * inteira sai junto, com a qualificação, o contato e o id do Instagram (D-32, decisão do Gabriel em 04/12); o lead no Hub
 * continua. A rotina das 8 h chama uma vez por conversa, e o evento diz quantas saíram, sem o texto.
 *
 * A conversa é travada antes de contar o que sobrou: a mensagem que o webhook está gravando entra na conta, e a que chega
 * depois espera e abre outra conversa (`ReceberMensagem.abrirTravada`).
 */
@injectable()
export class ApagarMensagensAntigas extends Handler<
	typeof ApagarMensagensAntigasInputSchema,
	typeof ApagarMensagensAntigasOutputSchema
> {
	readonly name = 'apagar_mensagens_antigas'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = ApagarMensagensAntigasInputSchema
	readonly outputSchema = ApagarMensagensAntigasOutputSchema

	constructor(
		private readonly conversas: ConversaRepository,
		private readonly mensagens: MensagemRepository,
	) {
		super()
	}

	protected handle({ conversaId, antesDe }: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const lida = await this.conversas.findById(conversaId, tx)
			if (lida) await this.conversas.findByContatoForUpdate(lida.canal, lida.contato, tx)
			const apagadas = await this.mensagens.apagarAntesDe(conversaId, antesDe, tx)
			// duas rotinas ao mesmo tempo: a outra apagou entre a lista e aqui
			if (apagadas === 0) throw new BaseError<ApplicationErrors>('MENSAGENS_JA_APAGADAS')
			const conversaApagada = (await this.mensagens.recentes(conversaId, 1, tx)).length === 0
			if (conversaApagada) await this.conversas.apagar(conversaId, tx)
			await this.auditar(tx, ctx, {
				entidade: 'conversa',
				entidadeId: conversaId,
				clienteId: null,
				dados: {
					apagadas,
					antesDe: antesDe.toISOString(),
					...(conversaApagada ? { conversaApagada: true as const } : {}),
				},
			})
			return { apagadas, conversaApagada }
		})
	}
}
