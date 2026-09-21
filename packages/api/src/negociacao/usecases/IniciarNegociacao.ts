// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorrespondente } from '@equipe/usecases'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import type { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import { carregarNoAlcance } from '@interesse/usecases'
import { Negociacao } from '@negociacao/entities'
import type { ApplicationErrors } from '@negociacao/errors'
import { moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarNegociacaoInputSchema = z.object({ interesseId: z.uuid() })
export const IniciarNegociacaoOutputSchema = z.object({
	id: z.string(),
	correspondenteId: z.string().nullable(),
})

/**
 * O momento em que o imóvel sai do estoque.
 *
 * Tudo numa transação: mover a unidade, criar a negociação, escolher o correspondente,
 * converter o interesse de origem e encerrar os concorrentes. Se qualquer passo falhar, a
 * unidade não pode ficar bloqueada por uma venda que não existe.
 */
@injectable()
export class IniciarNegociacao extends Handler<
	typeof IniciarNegociacaoInputSchema,
	typeof IniciarNegociacaoOutputSchema
> {
	readonly name = 'iniciar_negociacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = IniciarNegociacaoInputSchema
	readonly outputSchema = IniciarNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly interesses: InteresseRepository,
		private readonly unidades: UnidadeRepository,
		private readonly escolherCorrespondente: EscolherCorrespondente,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(this.interesses, input.interesseId, usuario, transaction)

			/**
			 * Iniciar antes de o cliente escolher tiraria a unidade do estoque por um interesse
			 * que ninguém confirmou — e a fila do corretor esvaziaria sozinha.
			 */
			if (interesse.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
				throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ESTA_PRONTO', {
					estado: interesse.estado,
				})
			}

			const unidade = await this.unidades.findById(interesse.unidadeId.value, transaction)
			if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', {
					unidadeId: interesse.unidadeId.value,
				})
			}

			await moverUnidade(
				this.unidades,
				unidade,
				u => u.entrarEmNegociacao(),
				{ usuarioId: usuario.id, motivo: 'negociação iniciada' },
				transaction,
			)

			const correspondenteId = await this.correspondente({ ...ctx, tx: transaction })

			const negociacao = Negociacao.criar({
				clienteId: interesse.clienteId.value,
				unidadeId: interesse.unidadeId.value,
				// Dono do interesse, não de quem chama: para o ADMIN_GERAL (escopo TODOS) os dois divergem, e é o corretor da carteira quem precisa continuar vendo a negociação.
				corretorId: interesse.corretorId?.value ?? usuario.id,
				interesseId: interesse.id.value,
				correspondenteId,
			})

			/**
			 * As consultas acima não decidem corrida: dois corretores leem "disponível" antes
			 * de qualquer um gravar. Quem arbitra são os índices únicos parciais, e a derrota
			 * de cada um tem a sua própria resposta de negócio — não um 500.
			 */
			try {
				await this.negociacoes.save(negociacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('UNIDADE_JA_EM_NEGOCIACAO')
				}
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('CLIENTE_JA_NEGOCIA')
				}
				throw erro
			}

			interesse.converter()
			await this.interesses.save(interesse, transaction)

			await this.encerrarConcorrentes(interesse, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { unidadeId: negociacao.unidadeId.value, correspondenteId },
			})

			return { id: negociacao.id.value, correspondenteId }
		})
	}

	/**
	 * `SEM_CORRESPONDENTE_DISPONIVEL` é estado real, não exceção esquecida: a negociação
	 * segue sem atribuição e entra na fila de decisão do administrador. Qualquer outro erro
	 * sobe e derruba a transação — se o `EscolherCorrespondente` quebrou por outro motivo,
	 * gravar a venda sem dono esconderia o defeito.
	 */
	private async correspondente(ctx: ExecutionContext): Promise<string | null> {
		const resultado = await tryCatchAsync(() => this.escolherCorrespondente.execute({}, ctx))

		/**
		 * Narrow por `data`, não por `error`: o discriminante `null` de `TryCatchResult`
		 * fica no lado de `data` no caminho feliz, e `error: unknown` não é literal o
		 * bastante para o TypeScript eliminar o outro ramo checando o `error`.
		 */
		if (resultado.data === null) {
			if (resultado.error instanceof BaseError && resultado.error.code === 'SEM_CORRESPONDENTE_DISPONIVEL') {
				return null
			}
			throw resultado.error
		}

		return resultado.data.correspondenteId
	}

	/**
	 * Os dois lados, decididos em 10/09: os outros interesses do mesmo cliente, porque ele
	 * escolheu esta unidade, e os interesses de outros clientes nesta unidade, porque ela
	 * saiu do estoque. O `Map` desduplica quem aparece nas duas listas.
	 */
	private async encerrarConcorrentes(origem: Interesse, tx: Transaction): Promise<void> {
		const doCliente = await this.interesses.findVivosDoCliente(origem.clienteId.value, tx)
		const daUnidade = await this.interesses.findVivosDaUnidade(origem.unidadeId.value, tx)

		const concorrentes = new Map<string, Interesse>()
		for (const outro of [...doCliente, ...daUnidade]) {
			if (outro.id.value !== origem.id.value) concorrentes.set(outro.id.value, outro)
		}

		for (const outro of concorrentes.values()) {
			outro.encerrar()
			await this.interesses.save(outro, tx)
		}
	}
}
