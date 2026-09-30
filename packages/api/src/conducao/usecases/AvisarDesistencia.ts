import type { ApplicationErrors } from '@conducao/errors'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvisarDesistenciaInputSchema = z.object({
	id: z.uuid(),
	motivo: z.string().trim().min(1).max(500),
})

export const AvisarDesistenciaOutputSchema = z.object({ negociacaoId: z.string() })

/**
 * Decisão 7a da spec `2026-09-23-hub-sem-admin-design.md`: depois do contrato assinado o corretor
 * não cancela — avisa o Gerente de que o cliente quer desistir, com o motivo, e o Gerente cancela direto
 * (`CancelarNegociacao`). É aviso, não solicitação: não há fila, estado nem aprovação. O que fica
 * é o evento de auditoria, e dele sai a notificação aos donos (aos administradores gerais, na
 * fase 1), que abre a negociação.
 */
@injectable()
export class AvisarDesistencia extends Handler<
	typeof AvisarDesistenciaInputSchema,
	typeof AvisarDesistenciaOutputSchema
> {
	readonly name = 'avisar_desistencia'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AvisarDesistenciaInputSchema
	readonly outputSchema = AvisarDesistenciaOutputSchema

	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/** Sem trava: o aviso não grava a negociação. */
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)
			if (negociacao.etapa !== EtapaNegociacao.CONTRATO_ASSINADO) {
				throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA', {
					etapa: negociacao.etapa,
				})
			}

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { etapa: negociacao.etapa, motivo: input.motivo },
			})

			return { negociacaoId: negociacao.id.value }
		})
	}
}
