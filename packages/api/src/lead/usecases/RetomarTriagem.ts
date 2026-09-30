import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RetomarTriagemInputSchema = z.object({
	id: z.uuid(),
})

export const RetomarTriagemOutputSchema = z.object({
	correspondenteId: z.string(),
})

/**
 * O Gerente pega de volta a triagem que delegou (task 62). Sem delegação — a A02 aberta antes de o
 * correspondente triar, ou de outra aba retomar — responde 409 `TRIAGEM_NAO_DELEGADA` sem gravar nada,
 * como as transições que chegam segundas; a A02 relê a fila e diz o que houve.
 */
@injectable()
export class RetomarTriagem extends Handler<
	typeof RetomarTriagemInputSchema,
	typeof RetomarTriagemOutputSchema
> {
	readonly name = 'retomar_triagem'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = RetomarTriagemInputSchema
	readonly outputSchema = RetomarTriagemOutputSchema

	constructor(private readonly leadRepository: LeadRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const lead = await this.leadRepository.findById(input.id, { tipo: 'TODOS' }, transaction)
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')

			const correspondenteId = lead.triagemDelegadaA?.value ?? ''
			lead.retomarTriagem()

			await this.leadRepository.salvarTriagem(lead, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: { correspondenteId },
			})
			return { correspondenteId }
		})
	}
}
