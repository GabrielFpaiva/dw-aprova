// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DecidirInputSchema = z.object({ id: z.uuid() })
export const AprovarSolicitacaoOutputSchema = z.object({
	estado: z.enum(EstadoSolicitacao),
	etapa: z.enum(EtapaNegociacao),
})

/**
 * A solicitação daquele id, ou 404.
 *
 * Não filtra por pendente: quem recusa uma solicitação já decidida precisa ouvir
 * `SOLICITACAO_JA_DECIDIDA`, que a entidade levanta, e não "não encontrada" — são erros
 * diferentes e a tela do administrador diz coisas diferentes para cada um.
 */
export async function carregarSolicitacao(
	solicitacoes: SolicitacaoRepository,
	id: string,
	tx: Transaction,
): Promise<Solicitacao> {
	const solicitacao = await solicitacoes.findById(id, tx)
	if (!solicitacao) {
		throw new BaseError<ApplicationErrors>('SOLICITACAO_NAO_ENCONTRADA', { id })
	}
	return solicitacao
}

/**
 * Devolve ao estoque a unidade que a troca havia pré-bloqueado.
 *
 * Recusa e cancelamento fazem exatamente isto; aprovar não faz, porque lá a unidade nova é
 * justamente a que fica. Esquecer esta chamada num dos dois caminhos deixaria apartamento
 * preso por uma solicitação já morta — que é o risco assumido ao pré-bloquear.
 */
export async function devolverUnidadeNova(
	unidades: UnidadeRepository,
	solicitacao: Solicitacao,
	usuarioId: string,
	tx: Transaction,
): Promise<void> {
	if (!solicitacao.unidadeNovaId) return

	const nova = await unidades.findById(solicitacao.unidadeNovaId.value, tx)
	if (!nova) return

	await moverUnidade(
		unidades,
		nova,
		u => u.cancelarNegociacao(),
		{ usuarioId, motivo: 'troca não efetivada' },
		tx,
	)
}

/**
 * A decisão das telas 35 e 36.
 *
 * Aprovar a troca não pode falhar por estoque: a unidade nova já está bloqueada desde a
 * abertura. O que acontece aqui é devolver a antiga e reapontar a negociação, na mesma
 * transação — a troca atômica que o backlog de infra exige.
 */
@injectable()
export class AprovarSolicitacao extends Handler<
	typeof DecidirInputSchema,
	typeof AprovarSolicitacaoOutputSchema
> {
	readonly name = 'aprovar_solicitacao'
	/** Decisão comercial, mesmo quando move unidade. O de imóveis cuida do estoque. */
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DecidirInputSchema
	readonly outputSchema = AprovarSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const solicitacao = await carregarSolicitacao(this.solicitacoes, input.id, transaction)

			/**
			 * O administrador geral alcança tudo, então aqui é `findById` e não o alcance por
			 * carteira — a fila desta tela não é de ninguém em particular.
			 */
			const negociacao = await this.negociacoes.findById(solicitacao.negociacaoId.value, transaction)
			if (!negociacao) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA', {
					id: solicitacao.negociacaoId.value,
				})
			}

			/** A decisão primeiro: se já foi decidida, nenhuma unidade se move. */
			solicitacao.aprovar(usuario.id)

			const atual = await this.unidades.findById(negociacao.unidadeId.value, transaction)
			if (!atual) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: negociacao.unidadeId.value,
				})
			}

			if (solicitacao.tipo === TipoSolicitacao.TROCA_DE_UNIDADE) {
				await moverUnidade(
					this.unidades,
					atual,
					u => u.cancelarNegociacao(),
					{ usuarioId: usuario.id, motivo: 'troca aprovada' },
					transaction,
				)
				negociacao.trocarUnidade((solicitacao.unidadeNovaId as { value: string }).value)
			} else {
				/** O motivo do cancelamento é o que o corretor escreveu ao pedir. */
				negociacao.cancelar(solicitacao.motivo)
				await moverUnidade(
					this.unidades,
					atual,
					u => u.cancelarNegociacao(),
					{ usuarioId: usuario.id, motivo: 'cancelamento aprovado' },
					transaction,
				)
			}

			await this.negociacoes.save(negociacao, transaction)
			await this.solicitacoes.save(solicitacao, transaction)

			return { estado: solicitacao.estado, etapa: negociacao.etapa }
		})
	}
}
