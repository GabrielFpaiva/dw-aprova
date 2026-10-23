// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const NovaNegociacaoInputSchema = z.object({ clienteId: z.uuid() })

export const NovaNegociacaoOutputSchema = z.object({
	clienteId: z.string(),
	cliente: z.string(),
	/** O cliente do app ainda não passou da pré-aprovação (task 29, frente 4; plano P5). */
	preAprovacaoPendente: z.boolean(),
	opcoes: z.array(
		z.object({
			interesseId: z.string(),
			/** Task 93: sem unidade, a preferência de andar e o valor do empreendimento. */
			unidadeId: z.string().nullable(),
			preferenciaAndar: z.string().nullable(),
			unidade: z.string(),
			andar: z.number().nullable(),
			quartos: z.number().nullable(),
			metragem: z.string().nullable(),
			valor: z.string().nullable(),
			disponivel: z.boolean(),
			motivo: z.string().nullable(),
		}),
	),
})

/**
 * B07 · Corretor — iniciar negociação: as unidades em que o cliente manifestou interesse.
 *
 * Cliente de outra carteira responde `CLIENTE_NAO_ENCONTRADO`, e não "sem permissão": 403
 * confirmaria a existência daquele id para quem não devia enxergá-lo.
 */
@injectable()
export class NovaNegociacao extends Handler<
	typeof NovaNegociacaoInputSchema,
	typeof NovaNegociacaoOutputSchema
> {
	readonly name = 'hub_nova_negociacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = NovaNegociacaoInputSchema
	readonly outputSchema = NovaNegociacaoOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly provaDeVida: ProvaDeVidaProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lida = await this.leituras.novaNegociacao(
			ctx.usuario!.papel === Papel.CORRETOR ? ctx.usuario!.id : undefined,
			input.clienteId,
			this.provaDeVida.configurado,
		)
		if (!lida) throw new BaseError('CLIENTE_NAO_ENCONTRADO')
		return lida
	}
}
