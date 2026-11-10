import { EstadoCivil } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DeclararEstadoCivilInputSchema = z.object({
	id: z.uuid(),
	estadoCivil: z.enum(EstadoCivil),
})

export const DeclararEstadoCivilOutputSchema = z.object({ estadoCivil: z.enum(EstadoCivil) })

/**
 * O corretor declara ou troca o estado civil de um cliente da carteira dele (task 105): é ele que decide
 * a certidão da segunda leva, e o envio ao banco recusa sem ele. É o caminho de quem entrou pelo app, por
 * lead ou antes da task 57, que o cadastro não perguntou. Espelho do `DeclararRenda`: fora da carteira
 * responde igual a não existir, e o Gerente lê, não escreve.
 */
@injectable()
export class DeclararEstadoCivil extends Handler<
	typeof DeclararEstadoCivilInputSchema,
	typeof DeclararEstadoCivilOutputSchema
> {
	readonly name = 'declarar_estado_civil'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = DeclararEstadoCivilInputSchema
	readonly outputSchema = DeclararEstadoCivilOutputSchema

	constructor(private readonly clientes: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(input.id, tx)
			if (
				!cliente ||
				!alcanca(escopoDe(ctx.usuario as AuthenticatedUser), cliente.corretorId?.value ?? null)
			) {
				throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
			}

			const { de, para } = cliente.declararEstadoCivil(input.estadoCivil)
			await this.clientes.save(cliente, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: cliente.id.value,
				clienteId: cliente.id.value,
				dados: { de, para },
			})
			return { estadoCivil: para }
		})
	}
}
