// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository } from '@lead/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CobrarPrimeiroContatoInputSchema = z.object({
	leadId: z.uuid(),
	clienteId: z.uuid().nullable(),
	envioId: z.uuid(),
	corretorId: z.uuid(),
	minutos: z.number().int().nonnegative(),
})

export const CobrarPrimeiroContatoOutputSchema = z.object({ cobrado: z.literal(true) })

/**
 * O corretor que aceitou o lead da distribuição e não registrou o primeiro contato no prazo (1 h do horário, proposta de
 * 08/12/2026) é cobrado pelo Hub. Uma vez: a data fica na passagem do lead. Só a rotina chama, com a linha travada.
 */
@injectable()
export class CobrarPrimeiroContato extends Handler<
	typeof CobrarPrimeiroContatoInputSchema,
	typeof CobrarPrimeiroContatoOutputSchema
> {
	readonly name = 'cobrar_primeiro_contato'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = CobrarPrimeiroContatoInputSchema
	readonly outputSchema = CobrarPrimeiroContatoOutputSchema

	constructor(private readonly distribuicao: DistribuicaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			await this.distribuicao.marcarCobrado(input.leadId, new Date(), tx)
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: input.leadId,
				clienteId: input.clienteId,
				dados: { envioId: input.envioId, corretorId: input.corretorId, minutos: input.minutos },
			})
			return { cobrado: true as const }
		})
	}
}
