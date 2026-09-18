import { alcanca, type ContextoDoDocumento } from '@documento/objects'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { Negociacao } from '@negociacao/entities'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { carregarNegociacaoNoAlcance } from '@negociacao/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { Solicitacao } from '@solicitacao/entities'
import { TipoSolicitacao } from '@solicitacao/enums'
import type { ApplicationErrors } from '@solicitacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { exigirEtapaQueAdmiteTroca } from './AprovarSolicitacao'

export const AbrirSolicitacaoInputSchema = z
	.object({
		negociacaoId: z.uuid(),
		tipo: z.enum(TipoSolicitacao),
		motivo: z.string().trim().min(1).max(500),
		unidadeNovaId: z.uuid().nullish(),
	})
	/**
	 * As duas metades de uma regra só: `unidadeNovaId` só faz sentido junto de
	 * `TROCA_DE_UNIDADE`. Sem isto, troca sem unidade nova respondia `UNIDADE_INDISPONIVEL`
	 * — erro de estoque para o que é, na verdade, entrada incompleta — e cancelamento (ou
	 * liberação) com `unidadeNovaId` preenchido era descartado calado em vez de rejeitado.
	 */
	.superRefine((data, ctx) => {
		if (data.tipo === TipoSolicitacao.TROCA_DE_UNIDADE && !data.unidadeNovaId) {
			ctx.addIssue({
				code: 'custom',
				path: ['unidadeNovaId'],
				message: 'troca exige unidadeNovaId',
			})
		}
		if (data.tipo !== TipoSolicitacao.TROCA_DE_UNIDADE && data.unidadeNovaId) {
			ctx.addIssue({
				code: 'custom',
				path: ['unidadeNovaId'],
				message: `${data.tipo} não admite unidadeNovaId`,
			})
		}
	})

export const AbrirSolicitacaoOutputSchema = z.object({ id: z.string() })

/**
 * A liberação só é legítima quando o acesso já expirou de verdade: negociação aberta, ou
 * encerrada há menos de `DIAS_DE_ACESSO_APOS_ENCERRAMENTO`, são a mesma recusa.
 *
 * Chama `alcanca` em vez de reescrever a conta dos 30 dias — é a pergunta que a leitura já
 * responde, e duas contas iguais escritas em dois lugares são como elas divergem na primeira
 * mudança de regra. O contexto aqui é o mínimo que `doCorretor` precisa: sem negociação
 * fechada não há concessão para checar, e `temConcessaoViva: false` é de propósito — este
 * usecase pergunta "o prazo comum já venceu?", não "existe uma exceção viva?".
 */
function exigirAcessoJaExpirado(usuario: AuthenticatedUser, negociacao: Negociacao): void {
	const contexto: ContextoDoDocumento = {
		clienteId: negociacao.clienteId.value,
		negociacaoEncerradaEm: negociacao.encerradaEm,
		corretorDaNegociacaoId: negociacao.corretorId.value,
		correspondenteDaNegociacaoId: negociacao.correspondenteId?.value ?? null,
		corretorDaCarteiraId: null,
		temConcessaoViva: false,
	}

	const motivo = alcanca(usuario, contexto)
	if (motivo.alcanca || motivo.porque !== 'PRAZO_EXPIRADO') {
		throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCERRADA', { etapa: negociacao.etapa })
	}
}

/**
 * O pedido do corretor, das telas 32 e 33.
 *
 * **A troca pré-bloqueia a unidade nova**, decidido em 10/09: ao abrir, ela entra em
 * `EM_NEGOCIACAO`, e por isso aprovar depois nunca falha por estoque. O custo é duas
 * unidades presas enquanto o administrador não decide — o índice único parcial de
 * `negociacao_id` impede empilhar pedidos, o de `unidade_nova_id` impede dois corretores
 * pré-bloquearem a mesma unidade, e `CancelarSolicitacao` é a saída sem passar pelo admin.
 */
@injectable()
export class AbrirSolicitacao extends Handler<
	typeof AbrirSolicitacaoInputSchema,
	typeof AbrirSolicitacaoOutputSchema
> {
	readonly name = 'abrir_solicitacao'
	/** Quem pede é quem conduz a venda. O administrador decide, e decidir é outro usecase. */
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AbrirSolicitacaoInputSchema
	readonly outputSchema = AbrirSolicitacaoOutputSchema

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
			const negociacao = await carregarNegociacaoNoAlcance(
				this.negociacoes,
				input.negociacaoId,
				usuario,
				transaction,
			)

			const ehLiberacao = input.tipo === TipoSolicitacao.LIBERACAO_DE_ACESSO

			if (ehLiberacao) {
				/** A negociação aberta, ou dentro do prazo, é o oposto do que este pedido existe para consertar. */
				exigirAcessoJaExpirado(usuario, negociacao)
			} else if (!negociacao.estaAtiva) {
				throw new BaseError<ApplicationErrors>('NEGOCIACAO_ENCERRADA', { etapa: negociacao.etapa })
			}

			/**
			 * A consulta resolve o caso comum com a mensagem certa; o `catch` lá embaixo é quem
			 * decide a corrida. Mesmo par consulta-e-índice do `IniciarJornada` — e é ele que
			 * faz este caminho funcionar contra o mock, que não tem índice nenhum.
			 */
			if (await this.solicitacoes.findPendenteDaNegociacao(negociacao.id.value, transaction)) {
				throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
			}

			const ehTroca = input.tipo === TipoSolicitacao.TROCA_DE_UNIDADE
			const unidadeNovaId = ehTroca ? (input.unidadeNovaId ?? null) : null

			if (ehTroca) {
				/**
				 * Falha cedo, antes de tocar no estoque: prender a unidade nova por uma troca
				 * que nunca poderia ser aprovada é o mesmo problema que o pré-bloqueio existe
				 * para evitar, só que causado por nós.
				 */
				exigirEtapaQueAdmiteTroca(negociacao.etapa)

				if (!unidadeNovaId) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
						motivo: 'troca sem unidade nova',
					})
				}
				if (unidadeNovaId === negociacao.unidadeId.value) {
					throw new BaseError<ApplicationErrors>('TROCA_PELA_MESMA_UNIDADE', { unidadeNovaId })
				}

				const nova = await this.unidades.findById(unidadeNovaId, transaction)
				if (!nova || nova.estado !== EstadoUnidade.DISPONIVEL) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: unidadeNovaId })
				}

				await moverUnidade(
					this.unidades,
					nova,
					u => u.entrarEmNegociacao(),
					{ usuarioId: usuario.id, motivo: 'troca solicitada' },
					transaction,
				)
			}

			const solicitacao = Solicitacao.criar({
				negociacaoId: negociacao.id.value,
				tipo: input.tipo,
				solicitanteId: usuario.id,
				motivo: input.motivo,
				unidadeNovaId,
			})

			try {
				await this.solicitacoes.save(solicitacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA)) {
					throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
				}
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SOLICITACAO_UNIDADE_NOVA_PENDENTE_UNICA)) {
					throw new BaseError<ApplicationErrors>('UNIDADE_JA_EM_NEGOCIACAO', { unidadeNovaId })
				}
				throw erro
			}

			return { id: solicitacao.id.value }
		})
	}
}
