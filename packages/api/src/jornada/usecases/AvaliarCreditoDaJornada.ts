// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth/AuthErrors'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/** Sem entrada: de quem é a jornada vem do token, como em `ObterJornada`. */
export const AvaliarCreditoDaJornadaInputSchema = z.object({})

export const AvaliarCreditoDaJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * O passo de crédito do app, chamado logo depois de `IniciarJornada` (`POST /jornada/credito`).
 *
 * **Sem o Serasa** (task 58, decisão 2 da supertask de 29/09): a jornada sai de `CPF_INFORMADO`
 * direto para `PODE_CONTINUAR` (`liberadaSemConsulta`), sem ir ao bureau, mesmo com ele configurado.
 * A rota e o contrato ficam para o app que já a chama; a análise de crédito volta como etapa do
 * processo, feita por gente (task 65). O `ConsultarCredito` segue no código, sem chamador.
 *
 * Idempotente: jornada que já saiu de `CPF_INFORMADO` só devolve onde está. A bloqueada pelo bureau
 * antes da task 58 (`BLOQUEADO_CORRETOR`) continua saindo só pelo corretor, no lead
 * (`LiberarContinuacao`): a liberação dela tem motivo e autor.
 *
 * A trava da jornada (`FOR UPDATE`) enfileira dois toques simultâneos: o segundo vê a jornada já
 * liberada e não a grava de novo; o evento dele diz `de` igual a `para`.
 */
@injectable()
export class AvaliarCreditoDaJornada extends Handler<
	typeof AvaliarCreditoDaJornadaInputSchema,
	typeof AvaliarCreditoDaJornadaOutputSchema
> {
	readonly name = 'avaliar_credito_da_jornada'
	readonly auditoria = 'registra'
	/** Exige o token curto do app, e quem cobra é o `handle`, como em `ObterJornada`. */
	override readonly publico = true
	readonly inputSchema = AvaliarCreditoDaJornadaInputSchema
	readonly outputSchema = AvaliarCreditoDaJornadaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		return this.withTransaction(ctx, async tx => {
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			const cliente = await this.clientes.findById(clienteId, tx)
			if (!jornada || !cliente) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')

			const de = jornada.estado
			if (de === EstadoJornada.CPF_INFORMADO) {
				jornada.liberadaSemConsulta()
				await this.jornadas.save(jornada, tx)
			}
			// Toda chamada deixa rastro, como o `IdentificarCliente`: `de` igual a `para` é a repetida.
			await this.auditar(tx, ctx, {
				entidade: 'jornada',
				entidadeId: jornada.id.value,
				clienteId,
				dados: { de, para: jornada.estado },
			})

			return { estado: jornada.estado, telaAtual: jornada.telaAtual(cliente.renda?.tipo ?? null) }
		})
	}
}
