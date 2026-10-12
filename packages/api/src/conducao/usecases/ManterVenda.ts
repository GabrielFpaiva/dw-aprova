import type { ApplicationErrors } from '@conducao/errors'
import { PAPEL_DO_GERENTE } from '@conducao/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisosDeDesistencia } from '@conducao/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ManterVendaInputSchema = z.object({
	id: z.uuid(),
	/** "O que foi combinado": obrigatório, como o motivo do cancelamento (decisão de 12/10). */
	motivo: z.string().trim().min(1).max(500),
})

export const ManterVendaOutputSchema = z.object({ negociacaoId: z.string() })

/**
 * Task 35 (decidida pelo Gerente em 12/10): depois do aviso de desistência (`AvisarDesistencia`), o Gerente
 * conversa com o cliente e mantém a venda, com o que foi combinado. Fica na trilha, sem estado novo: a
 * decisão 7a segue (é aviso, não solicitação). O aviso sai da A01, o corretor é avisado de que a venda
 * segue (`vendaMantida`), e um aviso novo dele volta a valer.
 */
@injectable()
export class ManterVenda extends Handler<typeof ManterVendaInputSchema, typeof ManterVendaOutputSchema> {
	readonly name = 'manter_venda'
	readonly auditoria = 'registra'
	override readonly papeis = [PAPEL_DO_GERENTE] as const
	readonly inputSchema = ManterVendaInputSchema
	readonly outputSchema = ManterVendaOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly avisos: AvisosDeDesistencia,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/** Sem trava: manter a venda não grava a negociação, só a trilha. */
			const negociacao = await carregarNegociacaoNoAlcance(this.negociacoes, input.id, usuario, transaction)
			if (negociacao.etapa !== EtapaNegociacao.CONTRATO_ASSINADO) {
				throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_MANTER_VENDA', { etapa: negociacao.etapa })
			}
			if (!(await this.avisos.pendente(negociacao.id.value, transaction))) {
				throw new BaseError<ApplicationErrors>('SEM_AVISO_DE_DESISTENCIA', { id: negociacao.id.value })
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
