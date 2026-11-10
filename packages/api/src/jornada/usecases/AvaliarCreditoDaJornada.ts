// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { telaNoApp } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth/AuthErrors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LiberarJornadaSemConsulta } from './LiberarJornadaSemConsulta'

/** Sem entrada: de quem é a jornada vem do token, como em `ObterJornada`. */
export const AvaliarCreditoDaJornadaInputSchema = z.object({})

export const AvaliarCreditoDaJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * O passo de crédito do app (`POST /jornada/credito`), chamado na 05 logo depois de a jornada nascer
 * na verificação do código (`VerificarCodigo`, task 29, frente 3).
 *
 * **Sem o Serasa** (task 58, decisão 2 da supertask de 29/09): a jornada sai de `CPF_INFORMADO`
 * direto para `PODE_CONTINUAR` (`liberadaSemConsulta`), sem ir ao bureau, mesmo com ele configurado.
 * A rota e o contrato ficam para o app que já a chama; a análise de crédito volta como etapa do
 * processo, feita por gente (task 65). O `ConsultarCredito` segue no código, sem chamador.
 *
 * Idempotente: jornada que já saiu de `CPF_INFORMADO` só devolve onde está, sem gravar nada. A
 * bloqueada pelo bureau antes da task 58 (`BLOQUEADO_CORRETOR`) continua saindo só pelo corretor, no
 * lead (`LiberarContinuacao`): a liberação dela tem motivo e autor.
 *
 * `somente-leitura` porque a rota é pública com o token do app e o evento é append-only (review da
 * #177): a passagem e o evento dela são do `LiberarJornadaSemConsulta`, que trava a jornada. Dois
 * toques ao mesmo tempo: o segundo recebe `TRANSICAO_INVALIDA` dele e devolve a jornada já liberada.
 */
@injectable()
export class AvaliarCreditoDaJornada extends Handler<
	typeof AvaliarCreditoDaJornadaInputSchema,
	typeof AvaliarCreditoDaJornadaOutputSchema
> {
	readonly name = 'avaliar_credito_da_jornada'
	readonly auditoria = 'somente-leitura'
	/** Exige o token curto do app, e quem cobra é o `handle`, como em `ObterJornada`. */
	override readonly publico = true
	readonly inputSchema = AvaliarCreditoDaJornadaInputSchema
	readonly outputSchema = AvaliarCreditoDaJornadaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly liberar: LiberarJornadaSemConsulta,
		private readonly provaDeVida: ProvaDeVidaProvider,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		if ((await this.jornadas.findByClienteId(clienteId))?.estado === EstadoJornada.CPF_INFORMADO) {
			try {
				await this.liberar.execute({ clienteId }, ctx)
			} catch (erro) {
				// outro toque liberou antes: a jornada já saiu de `CPF_INFORMADO`, e a leitura abaixo diz onde
				if (!(erro instanceof BaseError && erro.code === 'TRANSICAO_INVALIDA')) throw erro
			}
		}

		const jornada = await this.jornadas.findByClienteId(clienteId)
		const cliente = await this.clientes.findById(clienteId)
		if (!jornada || !cliente) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
		return { estado: jornada.estado, telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, cliente) }
	}
}
