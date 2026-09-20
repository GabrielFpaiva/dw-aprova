import type { ApplicationErrors } from '@equipe/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import type { AuthErrors } from '@shared/auth'
import { Papel } from '@shared/auth'
import { BooleanoSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DefinirDisponibilidadeInputSchema = z.object({
	id: z.uuid(),
	disponivel: BooleanoSchema,
})

export const DefinirDisponibilidadeOutputSchema = z.object({
	id: z.string(),
	disponivel: z.boolean(),
})

/**
 * Liga e desliga alguém do rodízio do correspondente.
 *
 * Os dois papéis chegam aqui, e cada um alcança coisas diferentes: o correspondente mexe no
 * próprio registro — é ele quem sabe que saiu de férias — e o administrador mexe no de
 * qualquer um. A checagem compara `ctx.usuario.id` com o `:id` da rota, porque `papeis`
 * sozinho não distingue "o próprio" de "o de outra pessoa".
 */
@injectable()
export class DefinirDisponibilidade extends Handler<
	typeof DefinirDisponibilidadeInputSchema,
	typeof DefinirDisponibilidadeOutputSchema
> {
	readonly name = 'definir_disponibilidade'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = DefinirDisponibilidadeInputSchema
	readonly outputSchema = DefinirDisponibilidadeOutputSchema

	constructor(private readonly usuarioRepository: UsuarioRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const quem = ctx.usuario!
			if (quem.papel !== Papel.ADMIN_GERAL && quem.id !== input.id) {
				throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { usecase: this.name })
			}

			const alvo = await this.usuarioRepository.findById(input.id, transaction)
			if (!alvo) {
				throw new BaseError<ApplicationErrors>('USUARIO_NAO_ENCONTRADO')
			}

			/** Recusa quando o papel não é correspondente — ver a nota na entidade. */
			alvo.definirDisponibilidade(input.disponivel)
			await this.usuarioRepository.save(alvo, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'usuario',
				entidadeId: alvo.id.value,
				clienteId: null,
				dados: { disponivel: alvo.disponivel },
			})

			return { id: alvo.id.value, disponivel: alvo.disponivel }
		})
	}
}
