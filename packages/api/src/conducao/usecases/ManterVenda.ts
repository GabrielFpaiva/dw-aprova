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
	/**
	 * O aviso que o Gerente leu na A06 (`avisoDeDesistencia.id`). Outro aviso pendente na hora de gravar é
	 * `AVISO_DE_DESISTENCIA_MUDOU`: o "manter" não trata o que ninguém leu (review da #250).
	 */
	avisoId: z.uuid(),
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
			/**
			 * Com trava (review da #250, seção 1 da `revisar-pr`, #133): manter a venda só grava a trilha, mas a
			 * decisão vale para a etapa e o aviso de agora. O `CancelarNegociacao` trava a mesma linha, então o
			 * cancelamento em curso termina antes, e a etapa e o aviso são conferidos depois da trava; dois
			 * Gerentes juntos também se enfileiram, e o segundo encontra o aviso já tratado. Só esta trava, sem
			 * outra depois: não há ordem a respeitar com o processo nem com o cliente.
			 */
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (negociacao.etapa !== EtapaNegociacao.CONTRATO_ASSINADO) {
				throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_MANTER_VENDA', { etapa: negociacao.etapa })
			}
			const pendente = await this.avisos.pendente(negociacao.id.value, transaction)
			if (!pendente) {
				throw new BaseError<ApplicationErrors>('SEM_AVISO_DE_DESISTENCIA', { id: negociacao.id.value })
			}
			if (pendente.id !== input.avisoId) {
				throw new BaseError<ApplicationErrors>('AVISO_DE_DESISTENCIA_MUDOU', {
					id: negociacao.id.value,
					avisoId: input.avisoId,
				})
			}

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { etapa: negociacao.etapa, motivo: input.motivo, avisoId: pendente.id },
			})

			return { negociacaoId: negociacao.id.value }
		})
	}
}
