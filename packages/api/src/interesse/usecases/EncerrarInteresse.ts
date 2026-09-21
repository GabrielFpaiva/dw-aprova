import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './AvancarInteresse'

export const EncerrarInteresseInputSchema = z.object({ id: z.uuid() })
export const EncerrarInteresseOutputSchema = z.object({ estado: z.enum(EstadoInteresse) })

/** O desfecho de quem não levou a unidade, marcado à mão pelo corretor. */
@injectable()
export class EncerrarInteresse extends Handler<
	typeof EncerrarInteresseInputSchema,
	typeof EncerrarInteresseOutputSchema
> {
	readonly name = 'encerrar_interesse'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.ADMIN_GERAL] as const
	readonly inputSchema = EncerrarInteresseInputSchema
	readonly outputSchema = EncerrarInteresseOutputSchema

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

			interesse.encerrar()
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
