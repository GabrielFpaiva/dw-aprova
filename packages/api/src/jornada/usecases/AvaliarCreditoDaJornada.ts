// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth/AuthErrors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito } from './AplicarResultadoDeCredito'

/** Sem entrada: de quem é a jornada vem do token, como em `ObterJornada`. */
export const AvaliarCreditoDaJornadaInputSchema = z.object({})

export const AvaliarCreditoDaJornadaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * A consulta de crédito do app, chamada logo depois de `IniciarJornada`.
 *
 * Fica fora do `IniciarJornada` de propósito, pelo mesmo motivo do `IdentificarCliente`: juntar
 * passos muda o contrato do agregado, e essa decisão é de quem constrói o app.
 *
 * Idempotente: jornada que já saiu de `CPF_INFORMADO` só devolve onde está, sem ir ao bureau.
 * O lead do bloqueio fica com o corretor do cliente, quando o link tinha código. Sem código, fica
 * sem responsável e segue a regra de hoje, até a distribuição automática da fase 2 de hub-sem-admin.
 *
 * Sem bureau configurado, devolve a jornada como está (`CPF_INFORMADO`, tela de análise), sem
 * consulta: é o app de antes da consulta existir. Gravar `FALHOU` aqui só encheria a fila da rotina.
 *
 * `somente-leitura`: as escritas e a auditoria são dos dois usecases de dentro, cada um com o seu evento.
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
		private readonly consultarCredito: ConsultarCredito,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
		private readonly bureau: ConsultaCreditoProvider,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		const jornada = await this.jornadas.findByClienteId(ctx.clienteId)
		const cliente = await this.clientes.findById(ctx.clienteId)
		if (!jornada || !cliente) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')

		if (jornada.estado !== EstadoJornada.CPF_INFORMADO || !this.bureau.configurado) {
			return { estado: jornada.estado, telaAtual: jornada.telaAtual(cliente.renda?.tipo ?? null) }
		}

		const consulta = await this.consultarCredito.execute({ cpf: cliente.cpf.value }, ctx)
		const aplicado = await this.aplicarResultado.execute(
			// o lead do Hub aprovado pelo app se libera em nome de quem declarou a autorização (#158)
			{ clienteId: ctx.clienteId, resultado: consulta.resultado, responsavelId: consulta.autorId },
			ctx,
		)
		return { estado: aplicado.estado, telaAtual: aplicado.telaAtual }
	}
}
