// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VisaoGeralDonoInputSchema = z.object({})

const PedidoSchema = z.object({
	id: z.string(),
	titular: z.string().nullable(),
	ehLead: z.boolean(),
	tipo: z.string(),
	canal: z.string(),
	recebidoEm: z.date(),
	diasRestantes: z.number().nullable(),
	pausado: z.boolean(),
	estado: z.string(),
	respostaEmail: z.unknown().nullable(),
})

export const VisaoGeralDonoOutputSchema = z.object({
	equipe: z.object({
		corretoresAtivos: z.number(),
		correspondentesAtivos: z.number(),
		convitesPendentes: z.number(),
	}),
	liberacoes: z.array(
		z.object({
			id: z.string(),
			negociacaoId: z.string(),
			cliente: z.string(),
			solicitante: z.string(),
			motivo: z.string(),
			criadaEm: z.date(),
		}),
	),
	desistencias: z.array(
		z.object({
			negociacaoId: z.string(),
			cliente: z.string(),
			corretor: z.string(),
			motivo: z.string(),
			avisadaEm: z.date(),
		}),
	),
	pedidosDoTitular: z.array(PedidoSchema),
})

/**
 * A visão geral do Dono (spec do Hub sem admin, "Telas › Dono"; fase 2D): equipe, liberações de
 * acesso pendentes, avisos de desistência e pedidos do titular vencendo. Substitui a A01 quando a
 * tela for desenhada no pen; a `VisaoGeralAdmin` sai na 2E.
 */
@injectable()
export class VisaoGeralDono extends Handler<
	typeof VisaoGeralDonoInputSchema,
	typeof VisaoGeralDonoOutputSchema
> {
	readonly name = 'hub_visao_geral_dono'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.DONO] as const
	readonly inputSchema = VisaoGeralDonoInputSchema
	readonly outputSchema = VisaoGeralDonoOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(): Promise<this['output']> {
		return this.leituras.visaoGeralDoDono(this.relogio.agora())
	}
}
