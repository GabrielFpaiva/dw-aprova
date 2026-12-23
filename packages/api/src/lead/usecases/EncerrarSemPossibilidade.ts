import { escopoDe } from '@cliente/objects'
import { EstadoLead } from '@lead/enums'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeadRepository } from '@lead/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EncerrarSemPossibilidadeInputSchema = z.object({
	id: z.uuid(),
})

export const EncerrarSemPossibilidadeOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/** A saída lateral do fluxo. Retomar depois é `RegistrarContato` para CONTATO_PENDENTE. */
@injectable()
export class EncerrarSemPossibilidade extends Handler<
	typeof EncerrarSemPossibilidadeInputSchema,
	typeof EncerrarSemPossibilidadeOutputSchema
> {
	readonly name = 'encerrar_sem_possibilidade'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = EncerrarSemPossibilidadeInputSchema
	readonly outputSchema = EncerrarSemPossibilidadeOutputSchema

	constructor(private readonly leadRepository: LeadRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			/** O escopo do lead é o do cliente dele: fora da carteira responde "não encontrado". */
			const lead = await this.leadRepository.findById(input.id, escopoDe(ctx.usuario!), transaction)
			if (!lead) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}

			lead.encerrarSemPossibilidade()
			await this.leadRepository.save(lead, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: { estado: lead.estado },
			})

			return { estado: lead.estado }
		})
	}
}
