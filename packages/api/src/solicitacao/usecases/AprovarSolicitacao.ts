// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { prazosVigentes } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import type { Solicitacao } from '@solicitacao/entities'
import { EstadoSolicitacao, TipoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors, DomainErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConcessoesDeAcesso, SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DecidirInputSchema = z.object({ id: z.uuid() })
export const AprovarSolicitacaoOutputSchema = z.object({
	estado: z.enum(EstadoSolicitacao),
	etapa: z.enum(EtapaNegociacao),
})

/**
 * Depois de `CONTRATO_ASSINADO`, o contrato é de um imóvel específico: trocar deixa de ser
 * "mudar de ideia antes de assinar" e vira, na prática, cancelar um contrato e abrir outra
 * negociação — decisão do Gabriel, 11/09.
 */
const ETAPAS_QUE_ADMITEM_TROCA: ReadonlySet<EtapaNegociacao> = new Set([
	EtapaNegociacao.INICIADA,
	EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
])

/**
 * Chamada tanto na abertura quanto na aprovação: a etapa pode avançar entre as duas, e sem
 * checar de novo aqui a aprovação levaria `atual.vender()`/`reservar()` a recusar a transição
 * depois de a unidade nova já estar reapontada — a venda ficaria travada, sem rota nenhuma
 * para destravar além de cancelar.
 */
export function exigirEtapaQueAdmiteTroca(etapa: EtapaNegociacao): void {
	if (!ETAPAS_QUE_ADMITEM_TROCA.has(etapa)) {
		throw new BaseError<ApplicationErrors>('ETAPA_NAO_ADMITE_TROCA', { etapa })
	}
}

/**
 * A troca não passa por cima de um financiamento de pé.
 *
 * `TROCA_DE_UNIDADE` é permitida em `FINANCIAMENTO_EM_ANDAMENTO`, e a etapa sozinha não diz
 * se existe processo aberto: depois de uma recusa da Caixa a negociação continua ali, e a
 * troca é justamente a saída prevista. O que não pode é trocar com o processo vivo — o
 * protocolo, a simulação e o contrato emitido são do imóvel antigo, e a assinatura bancária
 * reservaria o novo como se o contrato fosse dele.
 *
 * Cobrada na abertura, para não prender a unidade nova por um pedido que não vai ser
 * aprovado, e de novo na aprovação, porque o processo pode nascer entre as duas.
 */
export async function exigirSemFinanciamentoVivo(
	processos: ProcessoCaixaRepository,
	negociacaoId: string,
	tx: Transaction,
): Promise<void> {
	if (await processos.findVivoDaNegociacao(negociacaoId, tx)) {
		throw new BaseError<ApplicationErrors>('TROCA_COM_FINANCIAMENTO_VIVO', { negociacaoId })
	}
}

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
	const solicitacao = await solicitacoes.findByIdForUpdate(id, tx)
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
 *
 * A unidade referenciada não existir é corrupção, não um caminho normal: há FK para
 * `unidade`. Devolver em silêncio aqui seria exatamente o "apartamento preso sem erro
 * nenhum" que este helper existe para evitar — então levanta, não engole.
 */
export async function devolverUnidadeNova(
	unidades: UnidadeRepository,
	solicitacao: Solicitacao,
	usuarioId: string,
	tx: Transaction,
): Promise<void> {
	if (!solicitacao.unidadeNovaId) return

	const nova = await unidades.findById(solicitacao.unidadeNovaId.value, tx)
	if (!nova) {
		throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
			unidadeId: solicitacao.unidadeNovaId.value,
			motivo: 'unidade da troca não encontrada ao devolver',
		})
	}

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
	readonly auditoria = 'registra'
	/** Decisão comercial, mesmo quando move unidade. O de imóveis cuida do estoque. */
	override readonly papeis = [Papel.ADMIN_GERAL] as const
	readonly inputSchema = DecidirInputSchema
	readonly outputSchema = AprovarSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly unidades: UnidadeRepository,
		private readonly concessoes: ConcessoesDeAcesso,
		private readonly processos: ProcessoCaixaRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const solicitacao = await carregarSolicitacao(this.solicitacoes, input.id, transaction)

			/**
			 * O administrador geral alcança tudo, então aqui não é o alcance por carteira — a
			 * fila desta tela não é de ninguém em particular. Mas é leitura travada: a troca e o
			 * cancelamento gravam a negociação logo abaixo, e sem a trava decidiriam em cima de
			 * uma etapa que o financiamento pode ter mudado no meio do caminho. A liberação não
			 * grava a negociação e paga a trava à toa — é uma linha, e uma leitura só é mais
			 * simples do que dois caminhos de leitura nesta tela.
			 */
			const negociacao = await this.negociacoes.findByIdTravada(solicitacao.negociacaoId.value, transaction)
			if (!negociacao) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCONTRADA', {
					id: solicitacao.negociacaoId.value,
				})
			}

			const ehLiberacao = solicitacao.tipo === TipoSolicitacao.LIBERACAO_DE_ACESSO

			/**
			 * Uma negociação encerrada (entregue ou já cancelada) não tem mais onde mover
			 * unidade nenhuma: a atual já saiu do fluxo normal (`VENDIDA`, ou devolvida por um
			 * cancelamento anterior), e `cancelarNegociacao()` recusaria a transição — sem esta
			 * checagem isso vira 500 em vez do 409 que é. A liberação é o oposto: só existe
			 * porque a negociação está encerrada, então esta checagem não vale para ela — e
			 * não há como ela deixar de valer entre a abertura e agora, já que `AbrirSolicitacao`
			 * já exigiu o encerramento antes de criar a linha.
			 */
			if (!ehLiberacao && !negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}

			/** A etapa pode ter avançado entre a abertura e esta decisão — checa de novo. */
			if (solicitacao.tipo === TipoSolicitacao.TROCA_DE_UNIDADE) {
				exigirEtapaQueAdmiteTroca(negociacao.etapa)
				await exigirSemFinanciamentoVivo(this.processos, negociacao.id.value, transaction)
			}

			/** A decisão depois das checagens acima: se já foi decidida, nenhuma unidade se move. */
			solicitacao.aprovar(usuario.id)

			/**
			 * A liberação não mexe em unidade nenhuma — ela existe justamente porque a venda já
			 * terminou. O que ela grava é a concessão, na mesma transação da decisão: é o que
			 * fecha o "escreveu e nunca leu" — sem isto a liberação seria aprovada e o corretor
			 * continuaria sem alcançar nada.
			 */
			if (ehLiberacao) {
				await this.concessoes.conceder(
					{
						negociacaoId: solicitacao.negociacaoId.value,
						concedidoA: solicitacao.solicitanteId.value,
						concedidoPor: usuario.id,
						motivo: solicitacao.motivo,
					},
					transaction,
				)
				await this.solicitacoes.save(solicitacao, transaction)

				await this.auditar(transaction, ctx, {
					entidade: 'solicitacao',
					entidadeId: solicitacao.id.value,
					clienteId: negociacao.clienteId.value,
					dados: { tipo: solicitacao.tipo, estado: solicitacao.estado },
				})
				return { estado: solicitacao.estado, etapa: negociacao.etapa }
			}

			const atual = await this.unidades.findById(negociacao.unidadeId.value, transaction)
			if (!atual) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: negociacao.unidadeId.value,
				})
			}

			if (solicitacao.tipo === TipoSolicitacao.TROCA_DE_UNIDADE) {
				if (!solicitacao.unidadeNovaId) {
					throw new BaseError<DomainErrors>('SOLICITACAO_CORROMPIDA', {
						id: solicitacao.id.value,
						motivo: 'troca aprovada sem unidade nova',
					})
				}

				await moverUnidade(
					this.unidades,
					atual,
					u => u.cancelarNegociacao(),
					{ usuarioId: usuario.id, motivo: 'troca aprovada' },
					transaction,
				)
				negociacao.trocarUnidade(solicitacao.unidadeNovaId.value)
			} else {
				/**
				 * O motivo do cancelamento é o que o corretor escreveu ao pedir. O prazo de acesso é o
				 * da `G05` que vale agora: fica gravado na negociação.
				 */
				const { acessoAposFimDias } = await prazosVigentes(transaction)
				negociacao.cancelar(solicitacao.motivo, acessoAposFimDias)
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

			await this.auditar(transaction, ctx, {
				entidade: 'solicitacao',
				entidadeId: solicitacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { tipo: solicitacao.tipo, estado: solicitacao.estado },
			})
			return { estado: solicitacao.estado, etapa: negociacao.etapa }
		})
	}
}
