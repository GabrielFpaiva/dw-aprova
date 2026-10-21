import { EstadoCivil } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const GravarEstadoCivilDoClienteInputSchema = z.object({ estadoCivil: z.enum(EstadoCivil) })
export const GravarEstadoCivilDoClienteOutputSchema = z.object({ estadoCivil: z.enum(EstadoCivil) })

/**
 * A gravação do `DeclararMeuEstadoCivil` (task 106), que só a chama com o estado civil diferente do de agora. Fica
 * à parte porque o `Handler` cobra um evento de todo usecase que registra: o PUT igual da 05B não deixa rastro, e
 * quem decide isso é o coordenador (o mesmo desenho do `RodarLembretes` com o `EnviarLembreteDeVisita`). O nome
 * é o da ação do corretor, `declarar_estado_civil`: a A12 lê as duas com o mesmo título, e o autor diz quem foi.
 * Roda dentro da transação do coordenador (`ctx.tx`), que já travou o cliente.
 */
@injectable()
export class GravarEstadoCivilDoCliente extends Handler<
	typeof GravarEstadoCivilDoClienteInputSchema,
	typeof GravarEstadoCivilDoClienteOutputSchema
> {
	readonly name = 'declarar_estado_civil'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = GravarEstadoCivilDoClienteInputSchema
	readonly outputSchema = GravarEstadoCivilDoClienteOutputSchema

	constructor(private readonly clientes: ClienteRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')

			const { de, para } = cliente.declararEstadoCivil(input.estadoCivil)
			await this.clientes.save(cliente, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: clienteId,
				clienteId,
				dados: { de, para },
			})
			return { estadoCivil: para }
		})
	}
}
