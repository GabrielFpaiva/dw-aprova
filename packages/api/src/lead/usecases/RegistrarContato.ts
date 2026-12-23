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

export const RegistrarContatoInputSchema = z.object({
	id: z.uuid(),
	estado: z.enum(EstadoLead),
})

export const RegistrarContatoOutputSchema = z.object({
	estado: z.enum(EstadoLead),
})

/**
 * Recebe o estado de destino em vez de "avançar um passo": a fila da tela B02 não é uma
 * esteira, e é a entidade que diz se aquele salto é legítimo. É também por aqui que um lead
 * sai de SEM_POSSIBILIDADE de volta para CONTATO_PENDENTE — retomar não é usecase próprio.
 */
@injectable()
export class RegistrarContato extends Handler<
	typeof RegistrarContatoInputSchema,
	typeof RegistrarContatoOutputSchema
> {
	readonly name = 'registrar_contato'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = RegistrarContatoInputSchema
	readonly outputSchema = RegistrarContatoOutputSchema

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

			lead.registrarContato(input.estado)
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
