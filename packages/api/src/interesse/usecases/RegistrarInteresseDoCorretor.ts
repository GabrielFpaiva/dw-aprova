import type { ApplicationErrors as ClienteErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UnidadeRepository } from '@estoque/repositories'
import { Interesse } from '@interesse/entities'
import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const RegistrarInteresseDoCorretorInputSchema = z.object({
	clienteId: z.uuid(),
	unidadeId: z.uuid(),
	observacao: z.string().max(500).nullish(),
})

export const RegistrarInteresseDoCorretorOutputSchema = z.object({
	id: z.string(),
})

/**
 * O `Tenho interesse` feito pelo corretor, no Hub (lacuna 3 da spec, fechada em 28/09). O cliente
 * cadastrado no Hub não tem o app aberto, e sem interesse não há negociação.
 *
 * Mesmas regras do `RegistrarInteresse` do app: a unidade tem de estar no estoque e num
 * empreendimento publicado (pré-lançamento não se negocia; decisões da supertask de 29/09, item 3), não é bloqueada,
 * e o índice parcial arbitra o interesse repetido. O que muda é quem fala pelo cliente: o corretor,
 * só na própria carteira. Cliente de outra carteira responde como inexistente.
 */
@injectable()
export class RegistrarInteresseDoCorretor extends Handler<
	typeof RegistrarInteresseDoCorretorInputSchema,
	typeof RegistrarInteresseDoCorretorOutputSchema
> {
	readonly name = 'registrar_interesse_do_corretor'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = RegistrarInteresseDoCorretorInputSchema
	readonly outputSchema = RegistrarInteresseDoCorretorOutputSchema

	constructor(
		private readonly interesses: InteresseRepository,
		private readonly clientes: ClienteRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const cliente = await this.clientes.findById(input.clienteId, transaction)
			if (
				!cliente ||
				!alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null)
			) {
				throw new BaseError<ClienteErrors>('CLIENTE_NAO_ENCONTRADO', { id: input.clienteId })
			}

			const unidade = await this.unidades.findAVenda(input.unidadeId, transaction)
			if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
				throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId: input.unidadeId })
			}

			const interesse = Interesse.criar({
				clienteId: cliente.id.value,
				unidadeId: input.unidadeId,
				corretorId: (ctx.usuario as AuthenticatedUser).id,
				observacao: input.observacao ?? null,
			})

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
