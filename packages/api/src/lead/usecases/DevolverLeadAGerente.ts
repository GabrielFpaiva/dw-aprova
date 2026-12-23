// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository, EnvioDoLeadRepository } from '@lead/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { encerrarEnvioDoDesativado } from './encerrarEnvioDoDesativado'

export const DevolverLeadAGerenteInputSchema = z.object({
	leadId: z.uuid(),
	clienteId: z.uuid().nullable(),
	tentativas: z.number().int().nonnegative(),
	encerrarEnvioId: z.uuid().nullable(),
})

export const DevolverLeadAGerenteOutputSchema = z.object({ devolvido: z.literal(true) })

/**
 * A distribuição tentou os corretores e ninguém aceitou (08/12/2026), ou não havia ninguém recebendo leads por
 * `semNinguemMinutos` (21/12; `tentativas` 0): o lead volta à gerente, com aviso. Ele nunca saiu da fila dela; o que
 * muda é que a distribuição para de tentar, e a gerente manda à mão a quem quiser.
 *
 * Só a rotina chama (`RodarDistribuicao`), na transação em que travou o lead.
 */
@injectable()
export class DevolverLeadAGerente extends Handler<
	typeof DevolverLeadAGerenteInputSchema,
	typeof DevolverLeadAGerenteOutputSchema
> {
	readonly name = 'devolver_lead_a_gerente'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = DevolverLeadAGerenteInputSchema
	readonly outputSchema = DevolverLeadAGerenteOutputSchema

	constructor(
		private readonly envios: EnvioDoLeadRepository,
		private readonly distribuicao: DistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const agora = new Date()
			const encerrado = await encerrarEnvioDoDesativado(input.encerrarEnvioId, agora, this.envios, tx)
			await this.distribuicao.encerrar(input.leadId, 'DEVOLVIDO', null, agora, tx)
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: input.leadId,
				clienteId: input.clienteId,
				dados: { tentativas: input.tentativas, ...(encerrado ? { encerrado } : {}) },
			})
			return { devolvido: true as const }
		})
	}
}
