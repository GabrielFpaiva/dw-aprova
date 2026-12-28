import type { ApplicationErrors } from '@atendimento/errors'
import { atendimentoLigado } from '@atendimento/ligado'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ChaveDaDuda } from '@atendimento/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** O id fixo do evento: a chave é uma linha só, e a auditoria pede um uuid (como a `REGRA_OPERACIONAL_ID`). */
export const CHAVE_DA_DUDA_ID = '00000000-0000-4000-8000-000000001305'

export const MudarChaveDaDudaInputSchema = z.object({ ligada: z.boolean() })
export const MudarChaveDaDudaOutputSchema = z.object({ ligada: z.boolean() })

/**
 * Liga e desliga a Duda no Direct pela aba dela (task 130.5), sem deploy: vale na mensagem seguinte e na resposta que a IA
 * ainda está pensando. Com a variável do servidor desligada, recusa: a chave ligada na tela diria o que não é.
 */
@injectable()
export class MudarChaveDaDuda extends Handler<
	typeof MudarChaveDaDudaInputSchema,
	typeof MudarChaveDaDudaOutputSchema
> {
	readonly name = 'mudar_chave_da_duda'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = MudarChaveDaDudaInputSchema
	readonly outputSchema = MudarChaveDaDudaOutputSchema

	constructor(private readonly chave: ChaveDaDuda) {
		super()
	}

	protected async handle({ ligada }: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!atendimentoLigado()) throw new BaseError<ApplicationErrors>('ATENDIMENTO_DESLIGADO')
		return this.withTransaction(ctx, async tx => {
			await this.chave.mudar(ligada, ctx.usuario!.id, tx)
			await this.auditar(tx, ctx, {
				entidade: 'chave_da_duda',
				entidadeId: CHAVE_DA_DUDA_ID,
				clienteId: null,
				dados: { ligada },
			})
			return { ligada }
		})
	}
}
