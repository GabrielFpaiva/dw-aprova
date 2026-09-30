import { EstadoJornada } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const LiberarJornadaSemConsultaInputSchema = z.object({ clienteId: z.uuid() })
export const LiberarJornadaSemConsultaOutputSchema = z.object({ estado: z.enum(EstadoJornada) })

/**
 * A passagem `CPF_INFORMADO` → `PODE_CONTINUAR` sem consulta de crédito (task 58), com o seu evento.
 * Só o `AvaliarCreditoDaJornada` a chama, e só quando a jornada está em `CPF_INFORMADO`.
 *
 * À parte daquele porque ele é idempotente e a rota é pública com o token do app: chamada que não
 * muda nada não pode gravar evento (append-only; review da #177), e um usecase `registra` sempre
 * grava. Aqui toda execução que termina mudou a jornada. Com a jornada travada (`FOR UPDATE`), quem
 * chega segundo a vê já liberada, e `liberadaSemConsulta()` recusa com `TRANSICAO_INVALIDA`, sem
 * gravar nada: quem chama devolve onde a jornada está.
 *
 * `publico` porque não tem rota: quem autoriza é quem chama, como no `IniciarJornada`.
 */
@injectable()
export class LiberarJornadaSemConsulta extends Handler<
	typeof LiberarJornadaSemConsultaInputSchema,
	typeof LiberarJornadaSemConsultaOutputSchema
> {
	readonly name = 'liberar_jornada_sem_consulta'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = LiberarJornadaSemConsultaInputSchema
	readonly outputSchema = LiberarJornadaSemConsultaOutputSchema

	constructor(private readonly jornadas: JornadaRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const jornada = await this.jornadas.findByClienteIdForUpdate(input.clienteId, tx)
			if (!jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')

			const de = jornada.estado
			jornada.liberadaSemConsulta()
			await this.jornadas.save(jornada, tx)
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId: input.clienteId,
				dados: { de, para: jornada.estado },
			})
			return { estado: jornada.estado }
		})
	}
}
