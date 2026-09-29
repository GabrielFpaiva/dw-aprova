// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { ESTADOS_DA_FILA_DO_CORRETOR, LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const LeadsDoCorretorInputSchema = z.object({
	estado: z.enum(ESTADOS_DA_FILA_DO_CORRETOR).optional(),
})

const contagem = z.object({
	TODOS: z.number(),
	...Object.fromEntries(ESTADOS_DA_FILA_DO_CORRETOR.map(e => [e, z.number()])),
} as Record<'TODOS' | (typeof ESTADOS_DA_FILA_DO_CORRETOR)[number], z.ZodNumber>)

export const LeadsDoCorretorOutputSchema = z.object({
	contagem,
	leads: z.array(
		z.object({
			id: z.string(),
			clienteId: z.string(),
			cliente: z.string(),
			cpf: z.string(),
			motivoDoBloqueio: z.string().nullable(),
			esperandoDesdeEm: z.date(),
			estado: z.enum(ESTADOS_DA_FILA_DO_CORRETOR),
			origem: z.string().nullable(),
			observacao: z.string().nullable(),
			podeLiberar: z.boolean(),
			proximoContato: z.enum(ESTADOS_DA_FILA_DO_CORRETOR).nullable(),
			creditoPendente: z.boolean(),
		}),
	),
})

/**
 * B02 · Corretor — meus leads: a fila da carteira dele. É a A02 sem os indicadores da operação
 * inteira e com a aba `SEM_POSSIBILIDADE`, que o corretor usa para reabrir o que ele encerrou.
 */
@injectable()
export class LeadsDoCorretor extends Handler<
	typeof LeadsDoCorretorInputSchema,
	typeof LeadsDoCorretorOutputSchema
> {
	readonly name = 'hub_leads_do_corretor'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR] as const
	readonly inputSchema = LeadsDoCorretorInputSchema
	readonly outputSchema = LeadsDoCorretorOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly bureau: ConsultaCreditoProvider,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const lidos = await this.leituras.leadsDoCorretor(ctx.usuario!.id, input.estado)
		if (this.bureau.configurado) return lidos
		/**
		 * Bureau desligado depois do cadastro (review da #158): a consulta pendente nunca responde, e o
		 * "Tentar de novo" só recusaria. A linha oferece a liberação, que o `LiberarContinuacao` aceita.
		 */
		return {
			...lidos,
			leads: lidos.leads.map(l =>
				l.creditoPendente ? { ...l, creditoPendente: false, podeLiberar: true } : l,
			),
		}
	}
}
