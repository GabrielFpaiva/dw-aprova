import { escopoDe } from '@cliente/objects'
import { PreferenciaAndar } from '@estoque/enums'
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
			/** Task 93: o interesse novo tem o empreendimento e a preferência; a unidade só o de antes. */
			empreendimentoId: z.string().nullable(),
			preferenciaAndar: z.enum(PreferenciaAndar).nullable(),
			unidadeId: z.string().nullable(),
			corretorId: z.string().nullable(),
			estado: z.enum(EstadoInteresse),
			observacao: z.string().nullable(),
		}),
	),
})

/** A fila da tela 24 do Hub. O corretor vê a própria; o Gerente vê tudo (hub sem admin). */
@injectable()
export class ListarInteresses extends Handler<
	typeof ListarInteressesInputSchema,
	typeof ListarInteressesOutputSchema
> {
	readonly name = 'listar_interesses'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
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
				...interesse.alvo,
				corretorId: interesse.corretorId?.value ?? null,
				estado: interesse.estado,
				observacao: interesse.observacao,
			})),
		}
	}
}
