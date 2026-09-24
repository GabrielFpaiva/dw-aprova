import type { Negociacao } from '@negociacao/entities'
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
import { ConcessoesDeAcesso, SolicitacaoRepository } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Só a liberação de acesso. Troca de unidade e cancelamento deixaram de ser pedido na fase 1A
 * da spec `2026-09-23-hub-sem-admin-design.md`: o corretor faz direto (`@conducao/usecases`).
 * O enum `TipoSolicitacao` mantém os três valores — há linhas decididas no banco, e
 * `Solicitacao.restore` valida contra ele —, mas a entrada só aceita este.
 */
export const AbrirSolicitacaoInputSchema = z.object({
	negociacaoId: z.uuid(),
	tipo: z.literal(TipoSolicitacao.LIBERACAO_DE_ACESSO),
	motivo: z.string().trim().min(1).max(500),
})

export const AbrirSolicitacaoOutputSchema = z.object({ id: z.string() })

/**
 * A liberação só é legítima quando o acesso já expirou de verdade: negociação aberta, ou
 * encerrada há menos que o prazo comum, são a mesma recusa.
 *
 * Pergunta a `ConcessoesDeAcesso`, o port que `documento` implementa, em vez de recomputar a
 * conta do prazo de acesso aqui — é a mesma pergunta que a leitura de documento já responde
 * (`alcanca`, do lado de `documento`), e duas contas iguais escritas em dois módulos são
 * como elas divergem na primeira mudança de regra.
 */
async function exigirAcessoJaExpirado(
	concessoes: ConcessoesDeAcesso,
	negociacao: Negociacao,
	usuarioId: string,
): Promise<void> {
	const expirou = await concessoes.prazoComumExpirou(negociacao, usuarioId)
	if (!expirou) {
		throw new BaseError<ApplicationErrors>('NEGOCIACAO_NAO_ENCERRADA', { etapa: negociacao.etapa })
	}
}

/**
 * O "Pedir ao admin" da B09: o acesso do corretor aos documentos daquela negociação expirou, e
 * ele pede de volta. É a única solicitação que sobra no sistema (decisão 12).
 */
@injectable()
export class AbrirSolicitacao extends Handler<
	typeof AbrirSolicitacaoInputSchema,
	typeof AbrirSolicitacaoOutputSchema
> {
	readonly name = 'abrir_solicitacao'
	readonly auditoria = 'registra'
	/** Quem perdeu o acesso é quem pede. O administrador decide, e decidir é outro usecase. */
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AbrirSolicitacaoInputSchema
	readonly outputSchema = AbrirSolicitacaoOutputSchema

	constructor(
		private readonly solicitacoes: SolicitacaoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly concessoes: ConcessoesDeAcesso,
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

			/** A negociação aberta, ou dentro do prazo, é o oposto do que este pedido existe para consertar. */
			await exigirAcessoJaExpirado(this.concessoes, negociacao, usuario.id)

			/**
			 * A consulta resolve o caso comum com a mensagem certa; o `catch` lá embaixo é quem
			 * decide a corrida. Mesmo par consulta-e-índice do `IniciarJornada` — e é ele que
			 * faz este caminho funcionar contra o mock, que não tem índice nenhum.
			 */
			if (await this.solicitacoes.findPendenteDaNegociacao(negociacao.id.value, transaction)) {
				throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
			}

			const solicitacao = Solicitacao.criar({
				negociacaoId: negociacao.id.value,
				tipo: input.tipo,
				solicitanteId: usuario.id,
				motivo: input.motivo,
				unidadeNovaId: null,
			})

			try {
				await this.solicitacoes.save(solicitacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.SOLICITACAO_NEGOCIACAO_PENDENTE_UNICA)) {
					throw new BaseError<ApplicationErrors>('SOLICITACAO_PENDENTE_EXISTE')
				}
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'solicitacao',
				entidadeId: solicitacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { tipo: solicitacao.tipo, estado: solicitacao.estado },
			})

			return { id: solicitacao.id.value }
		})
	}
}
