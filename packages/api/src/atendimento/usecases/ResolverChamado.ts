import type { ApplicationErrors } from '@atendimento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConversaRepository } from '@atendimento/repositories'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ResolverChamadoInputSchema = z.object({ conversaId: z.uuid() })
export const ResolverChamadoOutputSchema = z.object({
	/** `false`: a conversa já tinha saído da espera (a equipe respondeu, ou outra gerente tocou antes). */
	resolvido: z.boolean(),
})

/**
 * O "Já resolvi" da aba Duda (task 130.5, decisão do Gabriel em 27/12): a equipe atendeu por fora do Direct, e o Hub não
 * tem como saber. A conversa sai da espera; a Duda segue calada nela até o D-20.
 */
@injectable()
export class ResolverChamado extends Handler<
	typeof ResolverChamadoInputSchema,
	typeof ResolverChamadoOutputSchema
> {
	readonly name = 'resolver_chamado_da_duda'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = ResolverChamadoInputSchema
	readonly outputSchema = ResolverChamadoOutputSchema

	constructor(private readonly conversas: ConversaRepository) {
		super()
	}

	protected handle({ conversaId }: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const lida = await this.conversas.findById(conversaId, tx)
			const conversa = lida && (await this.conversas.findByContatoForUpdate(lida.canal, lida.contato, tx))
			if (!conversa) throw new BaseError<ApplicationErrors>('CONVERSA_NAO_ENCONTRADA')
			const resolvido = conversa.resolverChamado()
			if (resolvido) await this.conversas.save(conversa, tx)
			await this.auditar(tx, ctx, {
				entidade: 'conversa',
				entidadeId: conversaId,
				clienteId: null,
				dados: { resolvido },
			})
			return { resolvido }
		})
	}
}
