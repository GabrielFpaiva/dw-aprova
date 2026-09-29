import { escopoDe } from '@cliente/objects'
import type { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AvancarInteresseInputSchema = z.object({
	id: z.uuid(),
	/**
	 * A etapa que a tela mostrava. Com ela, o clique numa aba velha recusa em vez de avançar de
	 * novo (anexo B, item 21). Opcional: sem ela, avança da etapa em que o interesse estiver.
	 */
	de: z.enum(EstadoInteresse).optional(),
})
export const AvancarInteresseOutputSchema = z.object({ estado: z.enum(EstadoInteresse) })

/**
 * Carrega o interesse **já filtrado pelo alcance de quem pediu**.
 *
 * Fora do alcance responde `INTERESSE_NAO_ENCONTRADO`, e não `NAO_AUTORIZADO`, de propósito:
 * 403 confirmaria a existência daquele id para quem não devia enxergá-lo, e a fila de um
 * corretor não é assunto de outro.
 *
 * Exportada porque `EncerrarInteresse` faz exatamente a mesma pergunta — copiar o `if`
 * garantiria que os dois divergissem na primeira mudança de regra.
 *
 * Com `tx`, trava a linha até o commit (review da #133): quem carrega aqui vai mudar a etapa, e a
 * etapa conferida só vale travada. `travar: false` é para quem trava depois, numa ordem própria
 * (`IniciarNegociacao`, que serializa pela unidade antes).
 */
export async function carregarNoAlcance(
	interesses: InteresseRepository,
	id: string,
	usuario: AuthenticatedUser,
	tx?: Transaction,
	{ travar = true }: { travar?: boolean } = {},
): Promise<Interesse> {
	const interesse =
		tx && travar ? await interesses.findByIdTravado(id, tx) : await interesses.findById(id, tx)
	const escopo = escopoDe(usuario)

	if (!interesse || escopo.tipo === 'NENHUM') {
		throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO', { id })
	}

	/** O correspondente entra depois que a venda começa: fila de interesse não é dele. */
	if (escopo.tipo === 'ATRIBUIDOS') {
		throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO', { id })
	}

	if (escopo.tipo === 'CARTEIRA') {
		/**
		 * O dono é o corretor gravado no interesse. Reler a carteira do cliente daria outra
		 * resposta depois de uma redistribuição, e quem atendeu perderia acesso ao próprio
		 * histórico no meio do atendimento.
		 */
		if (interesse.corretorId?.value !== escopo.corretorId) {
			throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO', { id })
		}
	}

	return interesse
}

@injectable()
export class AvancarInteresse extends Handler<
	typeof AvancarInteresseInputSchema,
	typeof AvancarInteresseOutputSchema
> {
	readonly name = 'avancar_interesse'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = AvancarInteresseInputSchema
	readonly outputSchema = AvancarInteresseOutputSchema

	constructor(private readonly interesses: InteresseRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const interesse = await carregarNoAlcance(
				this.interesses,
				input.id,
				ctx.usuario as AuthenticatedUser,
				transaction,
			)

			if (input.de && interesse.estado !== input.de) {
				throw new BaseError<ApplicationErrors>('INTERESSE_MUDOU_DE_ETAPA', {
					esperado: input.de,
					estado: interesse.estado,
				})
			}

			interesse.atender()
			await this.interesses.save(interesse, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'interesse',
				entidadeId: interesse.id.value,
				clienteId: interesse.clienteId.value,
				dados: { unidadeId: interesse.unidadeId.value, estado: interesse.estado },
			})

			return { estado: interesse.estado }
		})
	}
}
