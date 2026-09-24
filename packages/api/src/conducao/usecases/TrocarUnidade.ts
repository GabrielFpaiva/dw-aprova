import type { ApplicationErrors } from '@conducao/errors'
import { exigirSemPedidoAntigo } from '@conducao/objects'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { exigirSemFinanciamentoVivo } from '@financiamento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { exigirEtapaQueAdmiteTroca, moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const TrocarUnidadeInputSchema = z.object({
	id: z.uuid(),
	unidadeNovaId: z.uuid(),
	/** Decisão 8: sem limite de valor, empreendimento ou número de trocas, mas sempre com motivo. */
	motivo: z.string().trim().min(1).max(500),
})

export const TrocarUnidadeOutputSchema = z.object({ unidadeId: z.string() })

/**
 * A troca de unidade como ação direta do corretor, na carteira dele (decisão 2 da spec
 * `2026-09-23-hub-sem-admin-design.md`). É o que `AbrirSolicitacao` + `AprovarSolicitacao` faziam
 * em duas transações, agora numa só: nada fica pré-bloqueado esperando decisão.
 *
 * Trocar de unidade não aprova o crédito para ela (decisão 8): com processo vivo a troca é
 * recusada, e a análise do banco continua valendo para a unidade nova.
 */
@injectable()
export class TrocarUnidade extends Handler<
	typeof TrocarUnidadeInputSchema,
	typeof TrocarUnidadeOutputSchema
> {
	readonly name = 'trocar_unidade'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = TrocarUnidadeInputSchema
	readonly outputSchema = TrocarUnidadeOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
		private readonly processos: ProcessoCaixaRepository,
		private readonly solicitacoes: SolicitacaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/**
			 * Leitura travada: a troca grava a negociação logo abaixo, e sem a trava decidiria em cima
			 * de uma etapa que o financiamento pode mudar no meio do caminho. Não trava processo, então
			 * não entra no ciclo de travas do financiamento (processo → negociação).
			 */
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.id,
				usuario,
				transaction,
				true,
			)
			if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}
			exigirEtapaQueAdmiteTroca(negociacao.etapa)
			await exigirSemPedidoAntigo(this.solicitacoes, negociacao.id.value, transaction)
			await exigirSemFinanciamentoVivo(this.processos, negociacao.id.value, transaction)

			const unidadeDe = negociacao.unidadeId.value
			if (input.unidadeNovaId === unidadeDe) {
				throw new BaseError<ApplicationErrors>('TROCA_PELA_MESMA_UNIDADE', {
					unidadeNovaId: input.unidadeNovaId,
				})
			}

			const nova = await this.unidades.findById(input.unidadeNovaId, transaction)
			if (!nova || nova.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: input.unidadeNovaId })
			}
			const atual = await this.unidades.findById(unidadeDe, transaction)
			if (!atual) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: unidadeDe })
			}

			const movimento = { usuarioId: usuario.id, motivo: 'troca de unidade' }
			/**
			 * A nova primeiro: o compare-and-set dela é quem decide a corrida por uma unidade livre
			 * (`TrocarUnidade.corrida.test.ts`), antes de qualquer outra escrita desta transação.
			 */
			await moverUnidade(this.unidades, nova, u => u.entrarEmNegociacao(), movimento, transaction)
			await moverUnidade(this.unidades, atual, u => u.cancelarNegociacao(), movimento, transaction)
			negociacao.trocarUnidade(nova.id.value)
			await this.negociacoes.save(negociacao, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { unidadeDe, unidadePara: nova.id.value, motivo: input.motivo },
			})

			return { unidadeId: negociacao.unidadeId.value }
		})
	}
}
