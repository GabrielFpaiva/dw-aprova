// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DespachoDeNotificacoes } from '@shared/notificacao/despacho'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RodarReenvioInputSchema = z.object({})
export const RodarReenvioOutputSchema = z.object({ reenviados: z.number() })

/**
 * A cada 15 minutos (`pg_cron`, `*\/15 * * * *`): tenta de novo os e-mails que ficaram para trás.
 * `somente-leitura` pelo mesmo motivo do despacho — muda o estado da entrega, não o do negócio.
 */
@injectable()
export class RodarReenvio extends Handler<typeof RodarReenvioInputSchema, typeof RodarReenvioOutputSchema> {
	readonly name = 'rodar_reenvio'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = RodarReenvioInputSchema
	readonly outputSchema = RodarReenvioOutputSchema

	constructor(
		private readonly despacho: DespachoDeNotificacoes,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected async handle(): Promise<this['output']> {
		return { reenviados: await this.despacho.reenviar(this.relogio.agora()) }
	}
}
