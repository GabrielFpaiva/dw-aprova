import { TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import { alcanca, escopoDe, MAIOR_RENDA_EM_CENTAVOS, RendaDeclarada } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const DeclararRendaInputSchema = z.object({
	id: z.uuid(),
	tipo: z.enum(TipoRenda),
	/** Renda mensal bruta somada, em centavos. Opcional: o tipo sozinho já decide a checklist. */
	valorMensalCentavos: z.number().int().positive().max(MAIOR_RENDA_EM_CENTAVOS).optional(),
})

export const DeclararRendaOutputSchema = z.object({
	renda: z.object({ tipo: z.enum(TipoRenda), valorMensalCentavos: z.number().nullable() }),
})

/**
 * O corretor declara ou troca a renda de um cliente da carteira dele (spec
 * `2026-09-28-documentos-em-duas-levas-design.md`). É o caminho de quem cadastrou sem saber a
 * renda: a sinalização da primeira leva recusa enquanto ela faltar.
 *
 * Fora da carteira responde igual a não existir, como `ObterCliente`, para não confirmar a um
 * corretor estranho que aquele CPF é cliente de outro. O Gerente lê a renda, não escreve.
 */
@injectable()
export class DeclararRenda extends Handler<
	typeof DeclararRendaInputSchema,
	typeof DeclararRendaOutputSchema
> {
	readonly name = 'declarar_renda'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = DeclararRendaInputSchema
	readonly outputSchema = DeclararRendaOutputSchema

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

			const { de, para } = cliente.declararRenda(
				RendaDeclarada.criar({ tipo: input.tipo, valorMensalCentavos: input.valorMensalCentavos ?? null }),
			)
			await this.clientes.save(cliente, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: cliente.id.value,
				clienteId: cliente.id.value,
				dados: { de, para },
			})
			return { renda: para }
		})
	}
}
