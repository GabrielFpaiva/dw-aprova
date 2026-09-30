// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthErrors } from '@shared/auth'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RegistrarInteresseInputSchema = z.object({
	unidadeId: z.uuid(),
	observacao: z.string().max(500).nullish(),
})

export const RegistrarInteresseOutputSchema = z.object({
	id: z.string(),
})

/**
 * `Tenho interesse`, do app.
 *
 * Não bloqueia a unidade — é a regra que separa interesse de negociação. Exige, sim, que ela
 * esteja no estoque: interesse em imóvel já negociado vira fila que o corretor não tem como
 * atender. E que o empreendimento esteja publicado (`findAVenda`): é o que o app mostra, e pela API
 * dava para registrar interesse no que o Gerente ocultou (decisões da supertask de 29/09, item 10).
 */
@injectable()
export class RegistrarInteresse extends Handler<
	typeof RegistrarInteresseInputSchema,
	typeof RegistrarInteresseOutputSchema
> {
	readonly name = 'registrar_interesse'
	readonly auditoria = 'registra'
	/** Público no sentido de não exigir conta: o cliente não tem uma, tem o token curto. */
	override readonly publico = true
	readonly inputSchema = RegistrarInteresseInputSchema
	readonly outputSchema = RegistrarInteresseOutputSchema

	constructor(
		private readonly interesses: InteresseRepository,
		private readonly clientes: ClienteRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		return this.withTransaction(ctx, async transaction => {
			const lido = await this.clientes.findById(ctx.clienteId as string, transaction)
			/**
			 * Sem corretor, o cliente pode estar ganhando um agora (`IdentificarCliente`), e o interesse
			 * copiaria o `null` depois de a atribuição já ter levado os filhos: ficaria sem dono (review
			 * da #84). Relido com a linha travada, ele espera a atribuição ou é esperado por ela. Só nesse
			 * caso: com corretor, a trava do cliente antes da do corretor (trigger da 0038) cruzaria com a
			 * transferência de carteira, que trava na ordem inversa.
			 */
			const cliente =
				lido && !lido.corretorId
					? await this.clientes.findByIdCompartilhado(lido.id.value, transaction)
					: lido
			if (!cliente) {
				throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'cliente do token não existe' })
			}

			const unidade = await this.unidades.findAVenda(input.unidadeId, transaction)
			if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: input.unidadeId })
			}

			const interesse = Interesse.criar({
				clienteId: cliente.id.value,
				unidadeId: input.unidadeId,
				/** Copiado agora, e não relido depois: a fila diz quem atendeu, não quem atenderia hoje. */
				corretorId: cliente.corretorId?.value ?? null,
				observacao: input.observacao ?? null,
			})

			/**
			 * A consulta acima não decide corrida: dois toques no botão leem "não existe" antes
			 * de qualquer um gravar. Quem arbitra é o índice parcial, e a derrota dele é a mesma
			 * resposta de negócio — não um 500.
			 */
			try {
				await this.interesses.save(interesse, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.INTERESSE_CLIENTE_UNIDADE_ATIVO_UNICO)) {
					throw new BaseError<ApplicationErrors>('INTERESSE_JA_REGISTRADO')
				}
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'interesse',
				entidadeId: interesse.id.value,
				clienteId: interesse.clienteId.value,
				dados: { unidadeId: input.unidadeId, estado: interesse.estado },
			})

			return { id: interesse.id.value }
		})
	}
}
