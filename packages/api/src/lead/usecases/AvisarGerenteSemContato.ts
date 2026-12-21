// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository } from '@lead/repositories'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvisarGerenteSemContatoInputSchema = z.object({
	leadId: z.uuid(),
	clienteId: z.uuid().nullable(),
	envioId: z.uuid(),
	corretorId: z.uuid(),
	corretorNome: z.string(),
	minutos: z.number().int().nonnegative(),
})

export const AvisarGerenteSemContatoOutputSchema = z.object({ avisada: z.literal(true) })

/**
 * O lead da distribuição aceito e ainda sem primeiro contato no prazo maior (3 h do horário, proposta de 08/12/2026): a
 * gerente é avisada e decide se passa a outro — pelo envio de sempre, que serve à redistribuição. A distribuição não troca o
 * corretor sozinha depois do aceite. Uma vez; com o aviso, a cobrança do lead acaba.
 */
@injectable()
export class AvisarGerenteSemContato extends Handler<
	typeof AvisarGerenteSemContatoInputSchema,
	typeof AvisarGerenteSemContatoOutputSchema
> {
	readonly name = 'avisar_gerente_sem_contato'
	readonly auditoria = 'registra'
	override readonly sistema = true
	readonly inputSchema = AvisarGerenteSemContatoInputSchema
	readonly outputSchema = AvisarGerenteSemContatoOutputSchema

	constructor(private readonly distribuicao: DistribuicaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			await this.distribuicao.marcarGerenteAvisada(input.leadId, new Date(), tx)
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: input.leadId,
				clienteId: input.clienteId,
				dados: {
					envioId: input.envioId,
					corretorId: input.corretorId,
					corretorNome: input.corretorNome,
					minutos: input.minutos,
				},
			})
			return { avisada: true as const }
		})
	}
}
