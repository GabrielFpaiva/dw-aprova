import { TipoRenda } from '@cliente/enums'
import { MAIOR_RENDA_EM_CENTAVOS, RendaDeclarada } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { ACEITAM_RENDA, EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors, DomainErrors } from '@jornada/errors'
import { telaNoApp } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const InformarRendaInputSchema = z.object({
	tipo: z.enum(TipoRenda),
	valorMensalCentavos: z.number().int().positive().max(MAIOR_RENDA_EM_CENTAVOS).optional(),
})
export const InformarRendaOutputSchema = z.object({
	estado: z.enum(EstadoJornada),
	telaAtual: z.enum(TelaId),
})

/**
 * A 05B · Tipo de renda (task 29, frente 4): o cliente declara a renda. A renda é do cliente
 * (`Cliente.declararRenda`, spec de 28/09) e a jornada só guarda o passo, dado uma vez, saindo de
 * `IDENTIDADE_CONFIRMADA`. Depois disso e antes da análise, a troca só muda o cliente: o `enviarParaAnalise` lê a
 * renda de agora (plano P2). Travas: o cliente e depois a jornada.
 */
@injectable()
export class InformarRenda extends Handler<
	typeof InformarRendaInputSchema,
	typeof InformarRendaOutputSchema
> {
	readonly name = 'informar_renda'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = InformarRendaInputSchema
	readonly outputSchema = InformarRendaOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly provaDeVida: ProvaDeVidaProvider,
	) {
		super()
	}

	protected handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		return this.withTransaction(ctx, async tx => {
			const cliente = await this.clientes.findByIdForUpdate(clienteId, tx)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!cliente || !jornada) throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
			if (!ACEITAM_RENDA.has(jornada.estado))
				throw new BaseError<DomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })

			const { de, para } = cliente.declararRenda(
				RendaDeclarada.criar({ tipo: input.tipo, valorMensalCentavos: input.valorMensalCentavos ?? null }),
			)
			if (jornada.estado === EstadoJornada.IDENTIDADE_CONFIRMADA) jornada.rendaInformada(input.tipo)
			await this.clientes.save(cliente, tx)
			await this.jornadas.save(jornada, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: clienteId,
				clienteId,
				dados: { de, para },
			})
			// a tela de toda resposta do app: sem nome ou telefone, a do contato (task 119, D-2)
			return { estado: jornada.estado, telaAtual: telaNoApp(jornada, this.provaDeVida.configurado, cliente) }
		})
	}
}
