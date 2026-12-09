import { chatLigado } from '@atendimento/ligado'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const SituacaoDoChatInputSchema = z.object({})
export const SituacaoDoChatOutputSchema = z.object({ ligado: z.boolean() })

/** Se o site e o app mostram a janela do chat (C-1). */
@injectable()
export class SituacaoDoChat extends Handler<
	typeof SituacaoDoChatInputSchema,
	typeof SituacaoDoChatOutputSchema
> {
	readonly name = 'situacao_do_chat'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = SituacaoDoChatInputSchema
	readonly outputSchema = SituacaoDoChatOutputSchema

	protected async handle(): Promise<this['output']> {
		return { ligado: chatLigado() }
	}
}
