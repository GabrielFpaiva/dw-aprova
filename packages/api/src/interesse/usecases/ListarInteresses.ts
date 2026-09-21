import { escopoDe } from '@cliente/objects'
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { PaginaSchema } from '@shared/objects'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ListarInteressesInputSchema = PaginaSchema
export const ListarInteressesOutputSchema = z.object({
	interesses: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			unidadeId: z.string(),
			corretorId: z.string().nullable(),
			estado: z.enum(EstadoInteresse),
			observacao: z.string().nullable(),
		}),
	),
})

/** A fila da tela 24 do Hub. O corretor vê a própria; o administrador geral vê tudo. */
@injectable()
export class ListarInteresses extends Handler<
	typeof ListarInteressesInputSchema,
	typeof ListarInteressesOutputSchema
> {
	readonly name = 'listar_interesses'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = ListarInteressesInputSchema
	readonly outputSchema = ListarInteressesOutputSchema

	constructor(private readonly interesses: InteresseRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const escopo = escopoDe(ctx.usuario as AuthenticatedUser)
		const encontrados = await this.interesses.findMany(escopo, input, ctx.tx)

		return {
			interesses: encontrados.map(interesse => ({
				id: interesse.id.value,
				clienteId: interesse.clienteId.value,
				unidadeId: interesse.unidadeId.value,
				corretorId: interesse.corretorId?.value ?? null,
				estado: interesse.estado,
				observacao: interesse.observacao,
			})),
		}
	}
}
