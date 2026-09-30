// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: token de DI — o import precisa existir em runtime (ver CLAUDE.md)
import { LeiturasDoHub } from '@hub/repositories'
import { Papel } from '@shared/auth/Papel'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const VisaoGeralGerenteInputSchema = z.object({})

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

export const VisaoGeralGerenteOutputSchema = z.object({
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
 * A visão geral do Gerente (spec do Hub sem admin, "Telas › Gerente"; fase 2D): equipe, liberações de
 * acesso pendentes, avisos de desistência e pedidos do titular vencendo. Substitui a A01 quando a
 * tela for desenhada no pen; a `VisaoGeralAdmin` sai na 2E.
 */
@injectable()
export class VisaoGeralGerente extends Handler<
	typeof VisaoGeralGerenteInputSchema,
	typeof VisaoGeralGerenteOutputSchema
> {
	readonly name = 'hub_visao_geral_gerente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = VisaoGeralGerenteInputSchema
	readonly outputSchema = VisaoGeralGerenteOutputSchema

	constructor(
		private readonly leituras: LeiturasDoHub,
		private readonly relogio: Relogio,
	) {
		super()
	}

	protected handle(): Promise<this['output']> {
		return this.leituras.visaoGeralDoGerente(this.relogio.agora())
	}
}
