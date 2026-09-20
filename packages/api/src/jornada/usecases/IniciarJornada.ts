import { Jornada } from '@jornada/entities'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarJornadaInputSchema = z.object({
	clienteId: z.uuid(),
})

export const IniciarJornadaOutputSchema = z.object({
	jornadaId: z.string(),
})

@injectable()
export class IniciarJornada extends Handler<
	typeof IniciarJornadaInputSchema,
	typeof IniciarJornadaOutputSchema
> {
	readonly name = 'iniciar_jornada'
	readonly auditoria = 'registra'
	/** Roda antes de existir conta: o cliente só informa o CPF no app. */
	override readonly publico = true
	readonly inputSchema = IniciarJornadaInputSchema
	readonly outputSchema = IniciarJornadaOutputSchema

	constructor(private readonly jornadaRepository: JornadaRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async transaction => {
			const existente = await this.jornadaRepository.findByClienteId(input.clienteId, transaction)

			if (existente) {
				throw new BaseError<ApplicationErrors>('JORNADA_JA_INICIADA')
			}

			const jornada = Jornada.create({ clienteId: input.clienteId })

			// A consulta acima resolve o caso comum com a mensagem certa, mas não decide
			// corrida: duas requisições leem "não existe" antes de qualquer uma gravar. Quem
			// arbitra é o índice único, e a derrota dele é a mesma resposta de negócio — não
			// um 500. Este endpoint é público e é o primeiro toque do app; duplo toque no
			// botão já reproduz.
			try {
				await this.jornadaRepository.save(jornada, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.JORNADA_CLIENTE_UNICO)) {
					throw new BaseError<ApplicationErrors>('JORNADA_JA_INICIADA')
				}
				throw erro
			}

			await this.auditar(transaction, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId: input.clienteId,
				dados: {},
			})

			return { jornadaId: jornada.id.value }
		})
	}
}
